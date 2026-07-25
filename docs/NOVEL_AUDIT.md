# Novel Mode Phase 0 Repository Audit

Date: 2026-07-25
Baseline commit: `86a24b6`
Status: Phase 0 complete, awaiting approval. No implementation has begun.

## 1. Verified stack

Read from `package.json`, `vite.config.ts`, and `tsconfig.json`. Every version
below is confirmed from the manifest, not assumed.

- Framework: SvelteKit `2.63`, adapter-node.
- UI runtime: Svelte `5.56`, with runes forced on for all non-`node_modules`
  files in `vite.config.ts`.
- Styling: Tailwind CSS v4 via `@tailwindcss/vite`, plus six hand-written
  token and theme CSS files.
- Language: TypeScript `6.0.3`.
- Editor engine: Tiptap 3 and ProseMirror (`@tiptap/core`, `@tiptap/pm`).
  Exactly one editor framework is installed.
- Validation: Zod `4.4.3`.
- Local persistence: Dexie `4.4.4` over IndexedDB.
- Archive and export: `fflate` for zip, `pdf-lib` with `@pdf-lib/fontkit` for
  PDF.
- Unit and integration tests: Vitest `4.1.8` with two projects. The `client`
  project runs real Chromium through the Playwright provider over
  `*.svelte.test.ts`; the `server` project runs node over `*.test.ts`.
- End to end: Playwright `1.60`, with `@axe-core/playwright` for accessibility.

Consequence for Novel mode: Svelte 5 runes and Tiptap 3 are settled. The Novel
editor must extend the existing ProseMirror foundation, and no second editor
framework may be introduced.

## 2. Test baseline

Run on the audit commit before any change:

```text
npx vitest --run
Test Files  41 passed (41)
      Tests  277 passed (277)
   Duration  27.74s
```

The unit and integration suites are green, and this is the regression floor
Novel mode must not lower.

The Playwright suite is not fully green. It was run separately, after the first
draft of this audit claimed a green baseline on the strength of `vitest` alone:

```text
npx playwright test
15 passed
 1 failed  history-stress.e2e.ts:281
           persists and restores revision history through a real
           70-plus-page project
```

The failure is pre-existing and unrelated to Novel work. It was reproduced on
the unmodified audit commit. In `exportFromFileMenu`, the File menu's export
item cannot be clicked because a History panel control intercepts the pointer:

```text
<button class="history__delete"> from <div class="shell__body"> subtree
intercepts pointer events
```

The test leaves the History view through `openScript()` before exporting, but
the history panel remains hit-testable while the File dropdown is open, so the
delete button sits over the menu item. This is a layering and teardown race in
the workspace shell, not a data-safety fault: no screenplay content is lost,
and the same export succeeds when driven by hand.

It is recorded here as a known defect rather than fixed inside an unrelated
commit. It should be fixed on its own, with the fix asserted by this same test.
Until then, Screenplay regression runs are compared against 15 passed and 1
failed rather than against a fully green suite.

The performance regression suite already reports its own budget on a fixture of
927 elements, 80 scenes, 30 characters, and 122 script pages:

```text
scene/outline/location/statistics derivation: 392.98 ms
deterministic pagination:                      77.23 ms
canonical editor projection round-trip:        11.41 ms
Fountain/FDX/plain-text export preparation:    15.91 ms
```

The 392 ms derivation figure is the single most important performance fact in
this audit. See section 4.3.

## 3. What currently exists

### 3.1 Canonical document model in `src/lib/screenplay/`

54 files, the largest and most mature subsystem. `ScriptDocument` is:

```text
ScriptDocument
  id, projectId, title, schemaVersion, revision
  elements: readonly ScreenplayElement[]      flat, position ordered
  createdAt, updatedAt, language, direction, metadata
```

The critical structural fact is that the document is a flat, position-indexed
array of typed elements. There is no nesting. Scenes are not stored: they are
derived at read time by `deriveScenes()`, which scans for `scene_heading`
elements and groups the run of elements after each one. Scene identity comes
from the heading element's `sceneId`. `scriptDocumentSchema` enforces global
invariants in a `superRefine`: unique element ids, unique positions, and
scene-id integrity.

Everything else in `screenplay/` is a pure function over that model:
pagination, statistics, search, serializers for Fountain, FDX, plain text and
JSON, scene operations, keyboard mapping, and suggestions. This layer is
well-factored, exhaustively tested, and free of UI code.

### 3.2 Editor in `src/lib/screenplay/screenplay-extension.ts`

477 lines defining a custom ProseMirror schema, not a use of Tiptap StarterKit:

- `ScreenplayDocument` is the `topNode`, with content `screenplayBlock+`.
- `ScreenplayBlock` is one block per screenplay element, carrying an
  `elementType` attribute.
- `ScreenplayText` and `ScreenplayHardBreak` complete the schema.
- History uses `@tiptap/pm/history`, wrapped in the named commands
  `undoScreenplay` and `redoScreenplay`.
- Element-type cycling, Enter-key type transitions, and a shortcut table.

The bridge between ProseMirror and the canonical model is
`proseMirrorToDocument()` and `proseMirrorToElements()`, a full projection
round trip measured at 11 ms on the large fixture.

Reusable for Novel: the document-to-ProseMirror projection strategy, the
history wrapper, keyboard infrastructure, selection reporting, and the pattern
of a block carrying a typed attribute. Not reusable: the schema itself, because
`screenplayBlock+` is a flat run of screenplay element types while prose needs
paragraphs, emphasis marks, headings, and block quotes.

### 3.3 State ownership in `src/lib/stores/editor-store.svelte.ts`

886 lines. `EditorSession` is the single owner of an open project. It holds the
canonical document, mediates every edit, derives all panel views through
`$derived`, and owns:

- Autosave, with an 800 ms debounce, a single in-flight promise, and a
  re-entrant tail call when a change lands mid-save.
- Snapshots, automatic every 40 revisions and manual as named drafts with
  colors.
- Restore, which always takes a "Before restore:" safety snapshot first.
- Import, which takes a "Before import - " snapshot and abandons the import if
  that snapshot fails.
- Find and replace, writing sessions delegated to `WritingSessionTracker`, and
  scene metadata.

This class is a genuine strength. Its data-safety discipline is better than
most commercial products: it refuses to perform a destructive operation when
the recovery copy could not be written. That principle must be carried into
Novel mode unchanged.

### 3.4 Persistence in `src/lib/db/`

Dexie, database `cadence`, currently at version 4, with eight tables:

- `projects`, keyed by `id`, holding the `Project` record.
- `documents`, keyed by `id`, holding a whole `ScriptDocument`.
- `snapshots`, keyed by `id`, holding full document copies as revision history.
- `sessions`, keyed by `id`, holding writing sessions.
- `notes`, keyed by `id`, holding project notes.
- `comments`, keyed by `id`, holding threaded script comments.
- `workspaces`, keyed by `projectId`, holding UI state such as view, zoom,
  scroll, and collapse.
- `entities`, keyed by `projectId`, holding characters and locations.

Repositories in `db/repositories/` are thin and typed. Every table has a Zod
validator registered in `validators`. Documents are stored whole, not per
scene.

### 3.5 The `.cadence` archive in `src/lib/cadence-file/`

A deterministic zip using a fixed 1980 epoch, with five entries:
`manifest.json`, `screenplay.json`, `entities.json`, `workspace.json`, and
`history.json`. Import is defended by explicit limits in
`CADENCE_ARCHIVE_LIMITS` covering compressed bytes, entry count, per-entry
bytes, id length, and element, character, and comment counts, which makes it
resistant to zip bombs and memory exhaustion. Writes are atomic through
`writeBundleAtomically`. Strict Zod schemas reject unknown keys.

`CADENCE_PROJECT_TYPE` is the hard-coded constant `'screenplay'`. This is the
exact seam where Novel must enter.

### 3.6 Routes

Only four exist: `/`, `/new`, `/projects/[projectId]`, and the root layout. The
project route loads a project, clamps its workspace record against the live
document, constructs `EditorSession` and `WorkspaceState`, then renders
`WorkspaceShell`. Navigation is view switching inside one route rather than
nested routing.

### 3.7 Scene draft service in `src/lib/scene-draft/`

989 lines forming the existing optional-generation subsystem. It builds a
structured context from the scene, adjacent scenes, characters, and style
samples, returns a preview, and requires an explicit user action to insert.
`insertSceneDraftPreview()` verifies the document has not drifted using
`expectedRevision` and `expectedFingerprint`, takes a snapshot, and rolls the
document back in memory if the save fails. This is already the Copilot-actions
contract the brief describes, and Novel must reuse the pattern rather than
invent a parallel one.

## 4. Findings worth fixing

### 4.1 Duplicate `Project` model, active in production

Two incompatible `Project` types exist:

- `src/lib/project/types.ts` holds the canonical, persisted, Zod-validated
  record, with `format` drawn from `blank`, `feature`, `tv_episode`, and
  `short_film`.
- `src/lib/data/projects.ts` holds a display-shaped duplicate, with `format`
  drawn from `Screenplay`, `Feature`, `Short Film`, `TV Pilot`, and
  `Limited Series`, plus `estimatedRuntime` and `lastEdited` as preformatted
  strings.

The second is not dead code. It is imported by `ProjectCard.svelte`,
`ProjectGrid.svelte`, `RecentProjects.svelte`, and `src/routes/+page.svelte`,
with a translation table at `project-store.ts:274` mapping between the two.
Two `statusMeta` exports and two `StatusBadgeVariant` types exist.

The risk is that the dashboard renders a lossy projection of the real record.
Adding a `projectType` discriminator would mean adding it in two places unless
the duplication is fixed first. Recommendation: fix it first, as a small,
self-contained, independently valuable refactor.

### 4.2 `Project` has no type discriminator

`Project` cannot express "this is a novel". `projectSchema` hard-codes
screenplay formats, and `WRITING_MODES` of `bound` and `cards` is
screenplay-specific. A `projectType` field plus a Dexie v5 migration is the
foundational prerequisite for everything else.

### 4.3 Derivation costs 392 ms

`deriveScenes`, `deriveOutline`, `deriveLocations`, and
`computeDocumentStatistics` together take 392 ms on a 122-page screenplay. In
`EditorSession` these are `$derived`, so they recompute whenever
`this.document` is reassigned, which happens on every keystroke through
`onEditorUpdate`.

Screenplay mode gets away with this because Svelte's `$derived` is lazy: the
cost is only paid when a panel actually reads the value. A 120,000-word novel
is roughly four times that fixture. If a Novel panel reads a whole-book
derivation while the writer types, typing will stutter. This is the primary
technical reason the Novel manuscript must be split into per-scene documents
rather than one flat element array.

### 4.4 Orphaned server infrastructure

`drizzle-orm`, `drizzle-kit`, `postgres`, four `db:*` npm scripts, and
`drizzle.config.ts` all exist, but `src/lib/server/db/schema.ts` contains only
a placeholder `task` table with `id`, `title`, and `priority`. There is no
authentication, no cloud sync, and no server persistence. Cadence is purely
local-first today.

This matters for honesty: the brief forbids claiming data is local-only unless
the implementation guarantees it. Today it genuinely is, and Novel mode should
keep it that way rather than half-build a sync layer.

### 4.5 Unreviewed bare catch blocks

Nine bare `catch {` sites exist. Most are not silent failures in the dangerous
sense: they sit in parsers and zip readers where a throw legitimately means
malformed input and the code falls through to an error path. Three deserve a
second look during Phase 1: `archive.ts:265`, `archive.ts:270`, and
`view-transitions.ts:35`.

### 4.6 Oversized components

`SceneCardBoard.svelte` is 1,440 lines, by far the largest file in the
repository. It is also the closest existing analogue to the Novel planning
board, so it is both the best reference and a warning. `EditorToolbar` at 837
lines, `NotesInspector` at 812, and `HistoryPanel` at 731 are also large.

### 4.7 Autosave has four states where the brief requires seven

`SaveStatus` is `unsaved`, `saving`, `saved`, or `error`. Missing are the
distinction between `clean` and `dirty`, plus `recovering` and `conflicted`.

### 4.8 Clean bill of health

Worth stating explicitly, because it constrains what cleanup should mean:

- Zero occurrences of `: any`, `as any`, `@ts-ignore`, or `@ts-expect-error` in
  non-test source.
- No circular imports found.
- Every persisted table has a Zod validator.
- Test coverage is genuinely load-bearing, including a stress harness in
  `scripts/run-history-stress.mjs` and an axe-core accessibility pass.
- A copy-quality test enforces house style across `src`, `docs`, and `static`:
  no literal em dashes or en dashes, and no decorative runs of five or more
  hyphens. All documentation must conform.

This repository does not need rescuing. The correct posture for Novel mode is
additive extension with two small targeted refactors, covered in 4.1 and 4.2,
rather than restructuring.

## 5. Milanote principles adopted and rejected

Assessed from the product's public positioning. Principles only, with no visual
or implementation copying.

Adopted:

- Flexible boards as a thinking surface, distinct from the writing surface.
- Cards that reference canonical entities rather than copying their data.
- Nested boards for decomposing a large story into sub-problems.
- Drag and drop as the primary early-ideation gesture.
- Visible relationships between ideas.
- Research kept with its provenance, meaning source, URL, and access date.
- Optional templates, never enforced structure.

Rejected, with reasons:

- An infinite canvas as the only navigation. A novel has an inherent linear
  order. Position-only navigation hides the manuscript hierarchy and makes the
  question "where am I in the book?" unanswerable. The board is one of five
  areas and never the spine.
- Unbounded customisation. Every degree of freedom is a decision the writer
  makes instead of writing. Cadence constrains card types to those that map to
  canonical entities.
- Notes disconnected from entities. A free-floating note that duplicates a
  character's name creates two truths. Every card either references a canonical
  entity or is explicitly a scratch note.
- Dashboard overload. Five calm areas with progressive disclosure, not a wall
  of widgets.
- The same data stored in several places. Board nodes store position and
  display only, never content. Content lives in the canonical entity.

## 6. What must remain isolated

Screenplay mode is a shipping product with 277 passing tests. The hard rules
are:

1. `src/lib/screenplay/` is frozen with respect to Novel work. Novel must not
   import from it and must not modify it.
2. `scriptDocumentSchema` and its `superRefine` invariants stay exactly as they
   are.
3. Dexie migrations are additive only. Existing tables keep their shape.
4. Archives written with `CADENCE_PROJECT_TYPE` of `'screenplay'` must continue
   to import identically after Novel adds its own project type.
5. Genuinely shared infrastructure is shared: `util/id`, `util/time`,
   `util/logging`, `components/ui/`, the Dexie connection, and the style
   tokens. The domain is not.

## 7. Recommended sequencing

Phase 0 is this document plus the architecture, data-safety, and ADR documents.
Nothing has been implemented.

The recommended Phase 1, in dependency order:

1. Collapse the duplicate `Project` model from 4.1. Small, independently
   valuable, and a prerequisite for a clean discriminator.
2. Add `projectType` and a Dexie v5 migration, defaulting every existing row to
   `'screenplay'`, with regression tests proving Screenplay projects open
   unchanged.
3. Add the Novel feature flag, off by default.
4. Add canonical Novel schemas under `src/lib/novel/` with Zod and no UI.
5. Add repository interfaces for the Novel tables.

Each step gets its own commit, its own tests, and a green `check`, `lint`, and
`vitest` run before the next begins.

## 8. Open questions requiring a decision

These change the work materially and are the product owner's call:

1. Scope of the duplicate `Project` cleanup from 4.1. Fix before Novel, or
   accept the duplication and add `projectType` in both places?
2. Snapshot storage for novels. Screenplay snapshots store the whole document,
   and the automatic interval is every 40 revisions. A 120,000-word novel
   snapshot is far larger. Per-scene snapshots are cheaper but make whole-book
   restore a multi-row transaction. This is the single biggest data-safety
   design decision. See `NOVEL_DATA_SAFETY.md` section 4.
3. The Drizzle and Postgres scaffolding from 4.4. Remove the dead server
   scaffolding, or keep it as the intended future sync seam?
