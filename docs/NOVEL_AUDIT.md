# Novel Mode — Phase 0 Repository Audit

**Date:** 2026-07-25
**Baseline commit:** `86a24b6`
**Status:** Phase 0 complete, awaiting approval. No implementation has begun.

---

## 1. Verified stack

Read from `package.json`, `vite.config.ts`, `tsconfig.json`. Every version below is
confirmed from the lockfile-backed manifest, not assumed.

| Concern                | Actual                                                                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Framework              | SvelteKit `2.63`, adapter-node                                                                                                      |
| UI runtime             | Svelte `5.56` — **runes forced on** for all non-`node_modules` files (`vite.config.ts`)                                             |
| Styling                | Tailwind CSS `v4` via `@tailwindcss/vite`, plus six hand-written token/theme CSS files                                              |
| Language               | TypeScript `6.0.3`                                                                                                                  |
| Editor engine          | **TipTap 3 / ProseMirror** (`@tiptap/core`, `@tiptap/pm`) — exactly one editor framework                                            |
| Validation             | Zod `4.4.3`                                                                                                                         |
| Local persistence      | Dexie `4.4.4` (IndexedDB)                                                                                                           |
| Archive / export       | `fflate` (zip), `pdf-lib` + `@pdf-lib/fontkit` (PDF)                                                                                |
| Unit/integration tests | Vitest `4.1.8`, two projects: `client` (real Chromium via Playwright provider, `*.svelte.test.ts`) and `server` (node, `*.test.ts`) |
| E2E                    | Playwright `1.60`, with `@axe-core/playwright` for accessibility                                                                    |

**Consequence for Novel mode:** Svelte 5 runes and TipTap 3 are settled. The
Novel editor must extend the existing ProseMirror foundation. No second editor
framework may be introduced.

## 2. Test baseline

Run on the audit commit before any change:

```
npx vitest --run
Test Files  41 passed (41)
      Tests  277 passed (277)
   Duration  27.74s
```

Green. This is the regression floor Novel mode must not lower. The performance
regression suite already reports its own budget on a 927-element / 80-scene /
122-page fixture:

```
scene/outline/location/statistics derivation: 392.98 ms
deterministic pagination:                      77.23 ms
canonical editor projection round-trip:        11.41 ms
Fountain/FDX/plain-text export preparation:    15.91 ms
```

The 392 ms derivation figure is the single most important performance fact in
this audit — see §7.

## 3. What currently exists

### 3.1 Canonical document model — `src/lib/screenplay/`

54 files, the largest and most mature subsystem. `ScriptDocument` is:

```
ScriptDocument
  id, projectId, title, schemaVersion, revision
  elements: readonly ScreenplayElement[]   ← FLAT, position-ordered
  createdAt, updatedAt, language, direction, metadata
```

The critical structural fact: **the document is a flat, position-indexed array
of typed elements.** There is no nesting. Scenes are _not stored_ — they are
derived at read time by `deriveScenes()` scanning for `scene_heading` elements
and grouping the run of elements after each one. Scene identity comes from the
heading element's `sceneId`. `scriptDocumentSchema` enforces global invariants
in a `superRefine`: unique element ids, unique positions, scene-id integrity.

Everything else in `screenplay/` is a pure function over that model: pagination,
statistics, search, serializers (Fountain / FDX / plain text / JSON), scene ops,
keyboard mapping, suggestions. This layer is well-factored, exhaustively tested,
and UI-free.

### 3.2 Editor — `src/lib/screenplay/screenplay-extension.ts` (477 lines)

A custom ProseMirror schema, not a use of TipTap StarterKit:

- `ScreenplayDocument` — `topNode`, content `screenplayBlock+`
- `ScreenplayBlock` — one block per screenplay element, carries `elementType`
- `ScreenplayText`, `ScreenplayHardBreak`
- History via `@tiptap/pm/history` wrapped in named commands
  (`undoScreenplay` / `redoScreenplay`)
- Element-type cycling, Enter-key type transitions, shortcut table

The bridge between ProseMirror and the canonical model is
`proseMirrorToDocument()` / `proseMirrorToElements()` — a full projection round
trip measured at 11 ms on the large fixture.

**Reusable for Novel:** the document↔PM projection strategy, the history
wrapper, keyboard infrastructure, selection reporting, and the block-with-typed-
attribute pattern. **Not reusable:** the schema itself (`screenplayBlock+` is a
flat run of screenplay element types; prose needs paragraphs, emphasis marks,
headings, and block quotes).

### 3.3 State ownership — `src/lib/stores/editor-store.svelte.ts` (886 lines)

`EditorSession` is the single owner of an open project. It holds the canonical
document, mediates every edit, derives all panel views via `$derived`, and owns:

- **Autosave** — 800 ms debounce, single in-flight promise, re-entrant tail call
  when a change lands mid-save
- **Snapshots** — auto every 40 revisions, manual named drafts with colors
- **Restore** — always takes a "Before restore:" safety snapshot first
- **Import** — takes a "Before import - " snapshot and _abandons the import_ if
  that snapshot fails
- **Find/replace**, **writing sessions** (delegated to `WritingSessionTracker`),
  **scene metadata**

This class is a genuine strength. Its data-safety discipline is better than most
commercial products: it refuses to perform a destructive operation when the
recovery copy could not be written. That principle must be carried into Novel
mode verbatim.

### 3.4 Persistence — `src/lib/db/`

Dexie, database `cadence`, currently at **version 4**, eight tables:

| Table        | Key         | Holds                                   |
| ------------ | ----------- | --------------------------------------- |
| `projects`   | `id`        | `Project` record                        |
| `documents`  | `id`        | whole `ScriptDocument`                  |
| `snapshots`  | `id`        | full document copies = revision history |
| `sessions`   | `id`        | writing sessions                        |
| `notes`      | `id`        | project notes                           |
| `comments`   | `id`        | threaded script comments                |
| `workspaces` | `projectId` | UI state (view, zoom, scroll, collapse) |
| `entities`   | `projectId` | characters + locations                  |

Repositories in `db/repositories/` are thin and typed. Every table has a Zod
validator registered in `validators`. Documents are stored **whole**, not per
scene.

### 3.5 `.cadence` archive — `src/lib/cadence-file/`

A deterministic zip (fixed 1980 epoch) with five entries: `manifest.json`,
`screenplay.json`, `entities.json`, `workspace.json`, `history.json`. Import is
defended by explicit size limits (`CADENCE_ARCHIVE_LIMITS`) on compressed bytes,
entry count, per-entry bytes, id length, and element/character/comment counts —
zip-bomb and memory-exhaustion resistant. Writes are atomic
(`writeBundleAtomically`). Strict Zod schemas (`.strict()`) reject unknown keys.

`CADENCE_PROJECT_TYPE = 'screenplay'` is a hard-coded constant. This is the
exact seam where Novel must enter.

### 3.6 Routes

Only four: `/`, `/new`, `/projects/[projectId]`, plus the root layout. The
project route loads a project, clamps its workspace record against the live
document, constructs `EditorSession` + `WorkspaceState`, and renders
`WorkspaceShell`. Navigation is view-switching inside one route, not nested
routing.

### 3.7 Scene draft service — `src/lib/scene-draft/` (989 lines)

The existing optional-generation subsystem. It builds a structured context
(scene, adjacent scenes, characters, style samples), returns a _preview_, and
`insertSceneDraftPreview()` requires an explicit user action, verifies the
document has not drifted (`expectedRevision` + `expectedFingerprint`), takes a
snapshot, and **rolls the document back in memory if the save fails**. This is
already the "Copilot actions" contract the brief describes. Novel must reuse
this pattern rather than invent a parallel one.

## 4. Findings — problems worth fixing

### 4.1 Duplicate `Project` model (real, active)

There are **two incompatible `Project` types**:

- [src/lib/project/types.ts](src/lib/project/types.ts) — canonical, persisted,
  Zod-validated. `format: 'blank'|'feature'|'tv_episode'|'short_film'`.
- [src/lib/data/projects.ts](src/lib/data/projects.ts) — a display-shaped
  duplicate with `format: 'Screenplay'|'Feature'|'Short Film'|'TV Pilot'|'Limited Series'`,
  `estimatedRuntime: string`, `lastEdited: string`.

The second is **not dead code**. It is imported by
[ProjectCard.svelte](src/lib/components/dashboard/ProjectCard.svelte),
[ProjectGrid.svelte](src/lib/components/dashboard/ProjectGrid.svelte),
[RecentProjects.svelte](src/lib/components/dashboard/RecentProjects.svelte),
and [+page.svelte](src/routes/+page.svelte), with a translation table at
[project-store.ts:274](src/lib/stores/project-store.ts#L274) mapping between
them. Two `statusMeta` exports and two `StatusBadgeVariant` types exist.

**Risk:** the dashboard renders a lossy projection of the real record. Adding a
`projectType` discriminator means adding it in two places or fixing the
duplication first. **Recommendation: fix it first, before Novel work.** This is
a small, self-contained, independently valuable refactor.

### 4.2 `Project` has no type discriminator

`Project` cannot express "this is a novel". `projectSchema` hard-codes
screenplay formats, and `WRITING_MODES = ['bound','cards']` is screenplay-
specific. A `projectType` field plus a Dexie v5 migration is the foundational
prerequisite for everything else.

### 4.3 Derivation cost: 392 ms

`deriveScenes` / `deriveOutline` / `deriveLocations` / `computeDocumentStatistics`
take 392 ms on a 122-page screenplay. In `EditorSession` these are `$derived`,
so they recompute whenever `this.document` is reassigned — which is **on every
keystroke** (`onEditorUpdate` → `this.document = next`).

Screenplay mode gets away with this because Svelte's `$derived` is lazy: the cost
is only paid when a panel actually reads the value. But a 120,000-word novel is
roughly 4× that fixture. If a Novel panel reads a whole-book derivation while the
writer types, typing will stutter. **This is the primary technical reason the
Novel manuscript must be split into per-scene documents rather than one flat
element array.**

### 4.4 Orphaned server infrastructure

`drizzle-orm`, `drizzle-kit`, `postgres`, four `db:*` npm scripts, and
`drizzle.config.ts` exist, but `src/lib/server/db/schema.ts` contains only a
placeholder `task` table with `id`/`title`/`priority`. There is **no auth, no
cloud sync, no server persistence**. Cadence is purely local-first today.

This matters for honesty: the brief forbids claiming data is local-only unless
the implementation guarantees it. Today it genuinely is — and Novel mode should
keep it that way rather than half-build a sync layer.

### 4.5 Unreviewed `catch {}` blocks

Nine bare `catch {` sites. Not silent failures in the dangerous sense — most sit
in parsers and zip readers where a throw legitimately means "malformed input,
fall through to the error path". But three deserve a look during Phase 1:
[archive.ts:265](src/lib/cadence-file/archive.ts#L265),
[archive.ts:270](src/lib/cadence-file/archive.ts#L270),
[view-transitions.ts:35](src/lib/util/view-transitions.ts#L35).

### 4.6 Oversized components

[SceneCardBoard.svelte](src/lib/components/editor/SceneCardBoard.svelte) is
**1,440 lines** — by far the largest file in the repo. It is also the closest
existing analogue to the Novel planning board, so it is both the best reference
and a warning. `EditorToolbar` (837), `NotesInspector` (812), `HistoryPanel`
(731) are also large.

### 4.7 Autosave has four states, the brief requires seven

`SaveStatus = 'unsaved' | 'saving' | 'saved' | 'error'`. Missing: `clean` vs
`dirty` distinction, `recovering`, `conflicted`.

### 4.8 Clean bill of health

Worth stating explicitly, because it constrains what "cleanup" should mean:

- **Zero** occurrences of `: any`, `as any`, `@ts-ignore`, or `@ts-expect-error`
  in non-test source.
- No circular imports found.
- Every persisted table has a Zod validator.
- Test coverage is genuinely load-bearing, including a stress harness
  (`scripts/run-history-stress.mjs`) and an axe-core accessibility pass.

**This repository does not need rescuing.** The correct posture for Novel mode is
additive extension with two small targeted refactors (§4.1, §4.2), not
restructuring.

## 5. Milanote principles — adopted and rejected

Assessed from the product's public positioning. Principles only; no visual or
implementation copying.

**Adopted**

- Flexible boards as a _thinking_ surface, distinct from the writing surface
- Cards that reference canonical entities rather than copying their data
- Nested boards for decomposing a large story into sub-problems
- Drag-and-drop as the primary early-ideation gesture
- Visible relationships between ideas
- Research kept with its provenance (source, URL, access date)
- Optional templates, never enforced structure

**Rejected, with reasons**

| Rejected                                 | Why                                                                                                                                                                                          |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Infinite canvas as the _only_ navigation | A novel has an inherent linear order. Position-only navigation hides the manuscript hierarchy and makes "where am I in the book?" unanswerable. Board is one of five areas, never the spine. |
| Unbounded customisation                  | Every degree of freedom is a decision the writer makes instead of writing. Cadence constrains card types to those that map to canonical entities.                                            |
| Notes disconnected from entities         | A free-floating note that duplicates a character's name creates two truths. Every card either references a canonical entity or is explicitly a scratch note.                                 |
| Dashboard overload                       | Five calm areas with progressive disclosure, not a wall of widgets.                                                                                                                          |
| Same data stored in several places       | Board nodes store _position and display_, never content. Content lives in the canonical entity.                                                                                              |

## 6. What must remain isolated

Screenplay mode is a shipping product with 277 passing tests. The hard rules:

1. `src/lib/screenplay/` is **frozen** to Novel work. Novel must not import from
   it, and must not modify it.
2. `scriptDocumentSchema` and its `superRefine` invariants stay exactly as they
   are.
3. Dexie migrations are additive only. Existing tables keep their shape.
4. `CADENCE_PROJECT_TYPE = 'screenplay'` archives must continue to import
   byte-identically after Novel adds its own project type.
5. Genuinely shared infrastructure — `util/id`, `util/time`, `util/logging`,
   `components/ui/`, the Dexie connection, the style tokens — is shared. The
   _domain_ is not.

## 7. Recommended sequencing

Phase 0 is this document plus the architecture, data-safety, and ADR documents.
Nothing has been implemented.

The recommended Phase 1, in dependency order:

1. **Collapse the duplicate `Project` model** (§4.1) — small, independently
   valuable, and a prerequisite for a clean discriminator.
2. **Add `projectType` + Dexie v5 migration**, defaulting every existing row to
   `'screenplay'`. Regression tests proving Screenplay projects open unchanged.
3. **Add the Novel feature flag**, off by default.
4. **Canonical Novel schemas** (`src/lib/novel/`) with Zod, no UI.
5. **Repository interfaces** for the Novel tables.

Each step gets its own commit, its own tests, and a green `check` + `lint` +
`vitest` before the next begins.

## 8. Open questions requiring a decision

These change the work materially and are the user's call, not mine:

1. **Scope of the duplicate-`Project` cleanup (§4.1)** — fix before Novel, or
   accept the duplication and add `projectType` in both places?
2. **Snapshot storage for novels.** Screenplay snapshots store the _whole_
   document. A 120k-word novel snapshot is far larger, and the auto-snapshot
   interval is every 40 revisions. Per-scene snapshots are cheaper but make
   whole-book restore a multi-row transaction. This is the single biggest
   data-safety design decision — see `NOVEL_DATA_SAFETY.md` §4.
3. **Drizzle/postgres (§4.4)** — remove the dead server scaffolding, or keep it
   as the intended future sync seam?
