# Product Flow Audit

Phase: 0, audit only. No production behavior was changed.
Date: 2026-07-26
Commit audited: `5462905`

Every claim below is grounded in a named file. Where something does not exist,
that absence is stated explicitly rather than glossed over.

## 1. Executive Summary

Cadence is a local-first screenplay editor. It is a single-page SvelteKit
application with four route files, no server, no authentication, and no network
persistence. Everything a writer creates lives in IndexedDB through Dexie.

The current homepage `/` is the project library. It lists projects read from
IndexedDB, offers search, a New Project action, and an "Open .cadence" file
import. It is not a marketing page.

Users reach the editor in exactly one way: by navigating to
`/projects/[projectId]`. That route mounts `WorkspaceShell`, which contains the
entire writing product.

The application is **mixed, leaning document-centric**. A `Project` row exists
and is canonical for metadata, but the route hierarchy stops at the project. All
seven writing sections live inside one route as component state, so the product
behaves as though the project _is_ the document.

The largest structural risks in rebuilding the flow are:

1. **Workspace sections are not routes.** `WORKSPACE_VIEWS` in
   `src/lib/workspace/schema.ts` defines seven views that are switched by
   `workspace.selectView()` in `WorkspaceNavigation.svelte` and persisted to the
   Dexie `workspaces` table. The URL never changes. Making them routes changes
   where that state lives and how browser history behaves.
2. **The project id is the URL token, and there is no slug field.**
   `projectSchema` in `src/lib/project/types.ts` has `id` and `title` and nothing
   between them. Real projects get `crypto.randomUUID()` from
   `src/lib/util/id.ts`. Sample projects in `src/lib/data/sample-projects.ts`
   have hand-written ids that look like slugs, which is the only reason
   `/projects/the-last-broadcast` resolves.
3. **There are no load functions.** No `+page.ts`, `+layout.ts`,
   `+page.server.ts`, or `+server.ts` exists anywhere in `src/routes`. All data
   loading is client-side `onMount`. A route-based rebuild has no existing
   loading layer to extend.
4. **One `EditorSession` owns the open project.** Autosave, snapshots, restore,
   import and session tracking are all inside
   `src/lib/stores/editor-store.svelte.ts`. It is constructed in the route
   component. Any route split risks remounting or duplicating it.

## 2. Current Route Inventory

```text
Route                     File                                      Purpose                                      Status  Data Source                Tests                        Migration Risk
========================  ========================================  ===========================================  ======  =========================  ===========================  ==============
(layout)                  src/routes/+layout.svelte                 Global CSS imports, favicon, meta            Active  none                       indirect (all e2e)           Low
/                         src/routes/+page.svelte                   Project library, search, import, particles   Active  listStoredProjects, Dexie  comfort.e2e, editor.e2e      Medium
/new                      src/routes/new/+page.svelte               Standalone create-project page               Active  CreateProjectDialog        none directly                Low
/projects/[projectId]     src/routes/projects/[projectId]/+page.sv  Entire writing workspace, all seven views    Active  loadWorkspaceData, Dexie   all three e2e suites         Critical
```

Notes on the inventory:

- There are no API routes, no server routes, and no load functions. Verified by
  searching `src/routes` for `+page.ts`, `+layout.ts`, `+page.server.ts` and
  `+server.ts`: none exist.
- There is no `svelte.config.js`. SvelteKit is configured inline in
  `vite.config.ts` through the `sveltekit()` plugin, including
  `compilerOptions.runes` forced true for all non-`node_modules` files.
- No route is Dead, Placeholder, or Test-only. All four are Active.
- `/new` and `/` both mount `CreateProjectDialog`, which is duplicated intent
  rather than a dead control. Recorded as product debt in section 11.

### Routes that do not exist

Recorded because their absence is architecturally meaningful:

- No `/projects` route. The library is at `/`.
- No `/project/[projectId]` route. The current segment is plural, `/projects/`.
- No per-section routes. The seven workspace views are not addressable.
- No `/projects/new`, no `/projects/trash`, no settings route.
- No novel, storybook, or any non-screenplay route.

## 3. Current User Journey

```text
Journey                          Classification         Evidence
===============================  =====================  =================================================
Landing on /                     Functional             +page.svelte onMount -> hydrateProjects()
Viewing project cards            Functional             ProjectGrid -> ProjectCard, canonical Project
Opening an existing project      Functional             openProject() -> goto /projects/[projectId]
Creating a project               Functional             CreateProjectDialog -> createProjectWithDocument
Entering the screenplay editor   Functional             WorkspaceShell mounts ScreenplayEditor
Returning to the previous page   Partially functional   see below
Switching writing formats        Not implemented        only screenplay exists
Saving work                      Functional             EditorSession autosave, 800ms debounce
Reopening saved work             Functional             loadWorkspaceData + clampWorkspaceRecord
Exporting work                   Functional             PDF, Fountain, FDX, plain text, .cadence
```

**Returning to the previous page is classified Partially functional**, and the
reason matters for this rebuild:

- A visible exit does exist. `WorkspaceHomeButton.svelte` renders a button
  labelled "Back to projects", so no screen is a dead end.
- However it is a `<button>` with an `onclick` prop, not an anchor. It does not
  produce a normal link, cannot be opened in a new tab, and offers no href to
  middle-click.
- Browser back does not move between workspace sections, because switching from
  Script to History to Statistics never pushes a history entry. Pressing back
  from any section leaves the project entirely. This is the single behavior most
  likely to surprise a user today.

**Switching writing formats is Not implemented.** `WRITING_MODES` in
`src/lib/project/types.ts` is `['bound', 'cards']`. Both are screenplay views of
the same `ScriptDocument`. This is a view toggle, not a format choice.

## 4. Current Project Model

Canonical model: `projectSchema` in `src/lib/project/types.ts`.

```text
Field                     Type                          Notes
========================  ============================  ==============================================
id                        string, min 1                 Route token. crypto.randomUUID() when created
title                     string, min 1                 Display name. Also written into title page
format                    blank|feature|tv_episode|short_film   Screenplay subtype only
status                    draft|in-revision|complete    Editorial status
writingMode               bound|cards                   Screenplay view preference, defaults bound
createdAt                 ISO datetime
updatedAt                 ISO datetime                  Sort key on the library screen
lastOpenedAt              ISO datetime, nullable        Written by touchProjectOpened
documentId                string, min 1                 Reference to the documents table
pageCount                 number, int, non-negative     Denormalised from statistics
estimatedRuntimeMinutes   number, non-negative          Denormalised from statistics
```

Findings:

- **There is no slug field and no owner field.** Identity is `id` alone.
- **There is no `projectType` discriminator.** `format` carries screenplay
  subtypes only, and `src/lib/project/types.ts` states in a comment that Cadence
  is a screenplay-only product where every format is a screenplay sub-type.
- **There is no `lastRoute` field.** Last location is stored separately in the
  `workspaces` table as `activeView`, `activeSceneId`, `activeElementId`,
  `boundScrollTop` and `cardScrollTop`.
- **There is no `archivedAt` or `deletedAt`.** There is no trash. Deletion is
  immediate.
- **Project identity is stable across reloads.** `id` is the IndexedDB primary
  key and is never regenerated on load. `duplicateProjectWithDocument` in
  `src/lib/stores/project-store.ts` mints a new id, which is correct.
- **Ids are canonical; slugs do not exist.** The apparent slug in
  `/projects/the-last-broadcast` is the literal `id` of a seeded sample in
  `src/lib/data/sample-projects.ts`.

Project data reaches the UI through `listStoredProjects()` and
`loadWorkspaceData()` in `src/lib/stores/project-store.ts`, both called from
`onMount` in route components. Both Zod-parse rows at the boundary and skip rows
that fail, so one corrupt legacy row cannot hide the whole library.

## 5. Current Writing-Type Support

### Screenplay

```text
UI exists              yes    WorkspaceShell and 14 workspace components
Route exists           yes    /projects/[projectId]
Data model exists      yes    scriptDocumentSchema, src/lib/screenplay/schemas.ts
Editor schema exists   yes    src/lib/screenplay/screenplay-extension.ts, Tiptap 3
Persistence exists     yes    Dexie documents, snapshots, workspaces, entities tables
Tests exist            yes    54 files under src/lib/screenplay plus three e2e suites
Export exists          yes    PDF, Fountain, FDX, plain text, JSON, .cadence archive
Maturity               Production
```

### Novel

```text
UI exists              no
Route exists           no
Data model exists      no
Editor schema exists   no
Persistence exists     no
Tests exist            no
Export exists          no
Maturity               Planned but nonexistent
```

**`src/lib/novel/` does not exist.** Verified by directory listing. There are no
novel schemas, services, stores, editors, or persistence modules anywhere in the
repository. The only novel artefacts are design documents written in an earlier
phase: `docs/NOVEL_AUDIT.md`, `docs/NOVEL_ARCHITECTURE.md`,
`docs/NOVEL_DATA_SAFETY.md`, and `docs/adr/0001` through `0006`. Those are
proposals. No code implements them.

Any later phase that introduces novel support must create the domain, the
persistence, the editor schema, and the tests from scratch. There is nothing to
connect to.

### Storybook

```text
Maturity               Not an approved project type
```

No storybook route, model, component, or test exists. It briefly appeared as a
third value in the `projectType` union during this audit and was removed once
product confirmed it was never approved. See ADR-004, which also records why no
persisted record can carry the value.

### Audio-to-script

```text
Maturity               Planned but nonexistent
```

No audio capture, transcription, or speech module exists. No audio dependency is
present in `package.json`.

### Translation and localisation

```text
Maturity               Partially present as data, absent as a feature
```

`scriptDocumentSchema` carries `language` and `direction`, and
`TEXT_DIRECTIONS` supports right-to-left. `src/lib/screenplay/fixtures.ts`
exports an `rtlDocument` fixture. There is no translation feature, no locale
switcher, and no localised UI copy. `docs/SCREENPLAY_PRODUCT_CONSOLIDATION.md`
records that the dashboard previously promised translation that was not
implemented.

### Paragraph-to-screenplay conversion

```text
Maturity               Adjacent capability exists, named differently
```

There is no paragraph-to-screenplay converter. The closest implemented feature
is `src/lib/scene-draft/`, which builds a structured context for one scene and
returns a preview that the writer must explicitly insert. It is gated behind
`insertSceneDraftPreview` in `EditorSession`, which verifies the document has not
drifted, takes a snapshot, and rolls back in memory if the save fails.

### Other writing modes found

`WRITING_MODES` of `bound` and `cards` are screenplay view preferences, not
writing types. `PROJECT_FORMATS` of `blank`, `feature`, `tv_episode` and
`short_film` are screenplay subtypes. Neither constitutes a second writing type.

## 6. Current Editor Architecture

Verified behavior:

- **Framework**: Tiptap 3 over ProseMirror, via `@tiptap/core` and `@tiptap/pm`.
  Exactly one editor framework is installed.
- **Schema ownership**: `src/lib/screenplay/screenplay-extension.ts` defines a
  fully custom ProseMirror schema: `ScreenplayDocument` as `topNode` with content
  `screenplayBlock+`, plus `ScreenplayBlock`, `ScreenplayText` and
  `ScreenplayHardBreak`. There are no marks.
- **Canonical model**: `ScriptDocument` is a flat, position-ordered array of
  typed elements. Scenes are not stored; they are derived by `deriveScenes()`
  scanning for `scene_heading` elements.
- **Command system**: Tiptap commands `setScreenplayBlockType`,
  `applyScreenplayElement`, `splitScreenplayBlock`, `cycleScreenplayBlockType`.
- **Keyboard and smart Enter/Tab**: `src/lib/screenplay/keyboard.ts` provides
  `nextElementTypeOnEnter`, `cycleElementType` and `ELEMENT_SHORTCUTS`.
- **Scene handling**: `src/lib/screenplay/scene-ops.ts`, 686 lines, including
  deletion tombstones for recovery.
- **Character autocomplete**: `src/lib/screenplay/suggestions.ts` with
  `CharacterSuggestionMenu.svelte`, `SceneHeadingSuggestionMenu.svelte`,
  `TransitionSuggestionMenu.svelte`.
- **Autosave**: owned by `EditorSession`. 800ms debounce, single in-flight
  promise, re-entrant tail call when a change lands mid-save.
- **Undo and redo**: `@tiptap/pm/history`, wrapped as `undoScreenplay` and
  `redoScreenplay`, exposed through the `EditorBridge` interface.
- **Focus mode**: `src/lib/components/editor/FocusMode.svelte`.
- **Pagination**: `src/lib/screenplay/pagination.ts`, deterministic, 499 lines.
- **Import and export**: Fountain, FDX, plain text, JSON, PDF via `pdf-lib`, and
  the `.cadence` zip archive via `fflate`.
- **Offline behavior**: the application is offline by construction. There is no
  network call in the writing path.
- **State ownership**: `EditorSession` owns the document and derives every panel
  view through `$derived`. `WorkspaceState` in
  `src/lib/stores/workspace-store.svelte.ts` owns UI state only.
- **Component boundaries**: `ScreenplayEditor.svelte` holds Tiptap and registers
  an `EditorBridge` with the session. The session never imports Tiptap types
  beyond `JSONContent`.

Intended but not verified: nothing in this section is aspirational. Every item
above is implemented and covered by tests.

Known limitation relevant to the rebuild: whole-document derivation
(`deriveScenes`, `deriveOutline`, `deriveLocations`, `computeDocumentStatistics`)
measures 392.98ms on a 122-page fixture, reported by
`src/lib/screenplay/performance-regression.test.ts`. These are `$derived` over a
document reassigned on every keystroke, and are affordable today only because
Svelte's `$derived` is lazy.

## 7. Current Navigation Architecture

```text
Control                        File                              Behavior                         Status
=============================  ================================  ===============================  ======
Sidebar Projects link          layout/Sidebar.svelte             anchor href to /                 Active
Sidebar New Project link       layout/Sidebar.svelte             anchor href to /new              Active
Topbar menu button             layout/Topbar.svelte              opens AppShell drawer            Active
Topbar New Project button      layout/Topbar.svelte              opens CreateProjectDialog        Active
Project card open              dashboard/ProjectCard.svelte      goto /projects/[projectId]       Active
Recent project row             dashboard/RecentProjects.svelte   goto /projects/[projectId]       Active
Open .cadence button           routes/+page.svelte               file picker, then import         Active
Workspace back to projects     workspace/WorkspaceHomeButton     button onclick, not an anchor    Active
Workspace section tabs         workspace/WorkspaceNavigation     workspace.selectView(), no URL   Active
```

Findings:

- **No breadcrumbs exist** anywhere in the repository.
- **No dead navigation controls were found.** Every rendered navigation control
  has a handler and a destination.
- **Programmatic route changes** all go through `goto(resolve(...))`, mostly
  wrapped in `runViewTransition` from `src/lib/util/view-transitions.ts`.
- **Browser-history assumptions**: the application assumes history is only ever
  the four routes. Because the seven workspace sections do not push history,
  back from any section exits the project rather than returning to the previous
  section.
- **Trapped screens**: none. `WorkspaceShell` always renders
  `WorkspaceHomeButton`, so every workspace screen has a product-level exit. The
  exit is a button rather than a link, which is a quality issue rather than a
  trap.

## 8. Current Data and Persistence Architecture

```text
Layer                Present  Detail
===================  =======  ====================================================
In-memory state      yes      EditorSession, WorkspaceState, Svelte 5 runes
Local storage        no       no localStorage or sessionStorage use in src/
IndexedDB via Dexie  yes      database "cadence", version 4, eight tables
Server database      no       drizzle.config.ts and postgres exist but are unused
Supabase             no       not a dependency
Filesystem mocks     no       none
Test fixtures        yes      screenplay/fixtures.ts, performance-fixture.ts, sample-projects.ts
```

Dexie tables, from `src/lib/db/cadence-db.ts`:

```text
Table       Key          Holds
==========  ===========  =========================================
projects    id           Project record
documents   id           whole ScriptDocument
snapshots   id           full document copies, revision history
sessions    id           writing sessions
notes       id           project notes
comments    id           threaded script comments
workspaces  projectId    UI state: view, zoom, scroll, collapse
entities    projectId    characters and locations
```

- **Autosave destination**: `documentsRepo.saveProjectAndDocument()`, one Dexie
  transaction writing both the project row and the document row.
- **Project loading**: `loadWorkspaceData()` parses the project and document,
  and on document corruption falls back to the newest valid snapshot, returning
  `recovered: true` so the UI can tell the writer.
- **Fallback data behavior**: navigating to a sample id that is not yet in
  IndexedDB seeds it through `seedSampleProject()`. This is how
  `/projects/the-last-broadcast` works on a clean install.

**What is at risk during route migration:**

1. The `workspaces` table is keyed by `projectId` and stores `activeView` as one
   of the seven `WORKSPACE_VIEWS`. If sections become routes, this column
   becomes either the source of the redirect target or dead weight. Changing its
   shape requires a Dexie version bump, and `workspaceRecordSchema` is `.strict()`
   so unknown keys are rejected outright.
2. `clampWorkspaceRecord()` validates `activeSceneId` and `activeElementId`
   against the live document and repairs stale references. Any route carrying a
   scene id must run through the same clamp or it will resurrect the class of bug
   that function exists to prevent.
3. `EditorSession` is constructed in the route component. If a layout/child route
   split causes it to remount, an in-flight autosave could be abandoned. Its
   `dispose()` awaits the in-flight write specifically so a late `put()` cannot
   resurrect deleted data, and that guarantee must survive the split.

## 9. Existing Test Coverage

Baseline at this commit: 320 unit and integration tests across 42 files, all
passing. Playwright: 15 passed, 1 failed, the failure pre-existing and unrelated
(see below).

```text
Test File                                          Type          Covered Behavior                       Route Dependency              Migration Impact
=================================================  ============  =====================================  ============================  ================
src/routes/projects/editor.e2e.ts                  E2E           Editor journey, export, find/replace   /projects/the-last-broadcast  High
src/routes/projects/comfort.e2e.ts                 E2E           Accessibility and comfort, axe         /projects/the-last-broadcast  High
src/routes/projects/history-stress.e2e.ts          E2E           Revision history at 70+ pages          /projects/the-last-broadcast  High
src/lib/db/persistence.svelte.test.ts              Integration   Create, save, reload, restore, delete  none                          Low
src/lib/db/comments.svelte.test.ts                 Integration   Comment persistence                    none                          Low
src/lib/db/scene-draft-insertion.svelte.test.ts    Integration   Draft insert, rollback on failure      none                          Low
src/lib/editor/interchange-import.svelte.test.ts   Integration   Import safety, snapshot abandonment    none                          Low
src/lib/editor/scene-ordering.svelte.test.ts       Integration   Scene reordering                       none                          Low
src/lib/cadence-file/service.svelte.test.ts        Integration   .cadence export and import             none                          Low
src/lib/stores/workspace-store.svelte.test.ts      Unit          Workspace view state                   none                          Medium
src/lib/workspace/schema.test.ts                   Unit          Workspace record clamping              none                          Medium
src/lib/motion/particles.test.ts                   Unit          Particle and shockwave physics         none                          None
src/lib/copy-quality.test.ts                       Unit          Docs and source copy style             none                          None
src/lib/screenplay/*.test.ts (29 files)            Unit          Screenplay domain                      none                          None
```

### The three E2E suites that deep-link to /projects/the-last-broadcast

Verified by grep. All three navigate to that exact URL:

- `src/routes/projects/comfort.e2e.ts` line 4, as `SEEDED_PROJECT_PATH`.
- `src/routes/projects/editor.e2e.ts` lines 47, 635, 679, 746.
- `src/routes/projects/history-stress.e2e.ts`, via the same seeded project.

**These must be migrated, not removed.** They are the only end-to-end coverage
of the editor, accessibility and revision history. The migration plan is in
`PRODUCT_ROUTE_MAP.md` section 6 and `docs/adr/ADR-003-COMPATIBILITY-MIGRATION-STRATEGY.md`.

### Pre-existing Playwright failure

`history-stress.e2e.ts:281` fails at `exportFromFileMenu`, because a
`history__delete` button intercepts pointer events over the File menu's export
item. This was reproduced on an unmodified baseline commit and is unrelated to
any current work. It is documented in `docs/NOVEL_AUDIT.md` section 2. It must
not be attributed to the route migration when it recurs.

## 10. Motion Layer Integration

The particle system is complete and must not be modified.

```text
Concern            Behavior
=================  ==========================================================
Mounted at         src/routes/+page.svelte, first child of <main class="page">
Stacking           .page is position relative with isolation isolate.
                   .page__layer wraps all real content at z-index 1.
                   The particle host is position absolute inset 0 at z-index 0.
Pointer strategy   Canvas is pointer-events none. One passive pointerdown
                   listener on window, so touch scrolling is never delayed.
Target filtering   isInteractiveTarget() rejects presses inside a, button,
                   input, textarea, select, label, summary, details,
                   contenteditable, role button/menuitem/menu/dialog/textbox,
                   and .ProseMirror. Also rejects non-primary pointers,
                   non-zero buttons, and presses made while text is selected.
Reduced motion     Loop never starts. Field renders once, statically.
                   Measured: zero animation frames scheduled in 500ms.
Lifecycle cleanup  Single $effect returns a teardown that cancels the frame,
                   disconnects the ResizeObserver, removes the pointerdown,
                   visibilitychange, reduced-motion and DPR listeners, and
                   empties the particle and wave arrays.
Route scope        Only /. Never mounted in the workspace, and never behind
                   the screenplay editor.
```

Assumptions the rebuild must preserve:

1. The component sizes itself from its **parent** through `getBoundingClientRect`
   and a `ResizeObserver`. Its parent must remain a positioned element with a
   real height. Moving the mount into a new layout requires re-establishing
   `position: relative` and a content layer above it.
2. Content must stay above the canvas. The `page__layer` wrapper exists for
   exactly this reason and is named in the non-negotiable rules.
3. The window-level `pointerdown` listener means any new interactive control
   added anywhere must be reachable by the selector in
   `INTERACTIVE_TARGET_SELECTOR`, or clicking it will also spawn a shockwave.
   New custom controls that are not native elements need an appropriate `role`.
4. It must never be mounted behind a writing surface.

No replacement is recommended.

## 11. Technical Debt and Product Debt

### Technical debt

```text
Item                                  Evidence                                      Impact
====================================  ============================================  ==================================
Workspace sections are not routes     WORKSPACE_VIEWS switched by selectView(),      Back button exits the project.
                                      persisted in workspaces.activeView            No deep links to any section.
No load functions anywhere            No +page.ts/+layout.ts/+page.server.ts         All loading is onMount. No
                                      in src/routes                                  route-level loading or errors.
EditorSession built in route          routes/projects/[projectId]/+page.svelte       A route split can remount it and
component                             constructs it inside loadProject()             abandon an in-flight autosave.
Duplicate create-project entry        /new and / both mount                          Two paths to one outcome, no
points                                CreateProjectDialog                            shared route state.
Back control is a button not a link   WorkspaceHomeButton.svelte renders <button>    Cannot open in a new tab, no
                                                                                     href, no middle-click.
Denormalised counts on Project        pageCount and estimatedRuntimeMinutes          Must be recomputed on any write
                                      written by EditorSession.saveNow()             path that bypasses the session.
Nine bare catch blocks                archive.ts:71,265,270; parser.ts:266;          Mostly legitimate parser
                                      view-transitions.ts:35 and others              fall-through. Three unreviewed.
Oversized components                  SceneCardBoard.svelte 1440 lines,              Hard to split safely when
                                      EditorToolbar 837, NotesInspector 812          sections become routes.
Unused server scaffolding             drizzle.config.ts, drizzle-orm, postgres,      Implies a backend that does not
                                      src/lib/server/db/schema.ts task table         exist. False ownership signal.
```

### Product debt

```text
Item                                  Evidence                                      Impact
====================================  ============================================  ==================================
Home screen purpose is implicit       / is titled "Projects" but is also the app     No distinct front door versus
                                      root and the import surface                    library concept.
No project type concept               projectSchema has format, not projectType.     A second writing type cannot be
                                      Comment states screenplay-only product         expressed at all.
Novel workspace absent                src/lib/novel/ does not exist                  Everything must be built.
Section navigation invisible in URL   selectView() changes no URL                    User cannot share or bookmark a
                                                                                     section. Refresh restores it only
                                                                                     via the workspaces table.
No trash or archive                   No deletedAt/archivedAt on Project.            Deletion is immediate and
                                      No trash table                                 unrecoverable at project level.
writingMode reads as a format         WRITING_MODES bound|cards sits beside          Suggests format choice where only
                                      PROJECT_FORMATS in the same schema             a view toggle exists.
```

## 12. Migration Blockers

### Critical

**B1. Workspace sections have no route representation.**

- Evidence: `WORKSPACE_VIEWS` in `src/lib/workspace/schema.ts`;
  `workspace.selectView()` in `WorkspaceNavigation.svelte`; `activeView`
  persisted in `workspaceRecordSchema`, which is `.strict()`.
- Affected: `WorkspaceShell.svelte`, `WorkspaceNavigation.svelte`,
  `workspace-store.svelte.ts`, `workspace/schema.ts`, `cadence-db.ts`.
- Failure mode: introducing per-section routes while `activeView` still drives
  rendering produces two sources of truth. The URL and the stored view disagree
  after a refresh, and the writer lands somewhere they did not ask for.
- Prerequisite: decide whether the URL or the `workspaces` row is authoritative,
  and make the other derive from it. Recommendation in
  `WORKSPACE_ARCHITECTURE.md` section 5: the URL is authoritative, and the stored
  value becomes a resume hint only.
- Recommended phase: 1.

**B2. There is no `projectType` discriminator.**

- Evidence: `projectSchema` in `src/lib/project/types.ts` has no such field.
- Affected: `project/types.ts`, `cadence-db.ts` (needs a version bump),
  `project-store.ts`, `cadence-file/schemas.ts` where `CADENCE_PROJECT_TYPE` is
  the hard-coded literal `'screenplay'`.
- Failure mode: `/project/[projectId]/novel` cannot be validated against
  anything, so a screenplay opened at a novel URL cannot be detected or
  redirected.
- Prerequisite: add `projectType`, backfill every existing row to `'screenplay'`
  in a Dexie v5 upgrade, and widen `CADENCE_PROJECT_TYPE` to a union while
  keeping existing archives importable.
- Recommended phase: 1.

### High

**B3. The three E2E suites deep-link to a route that will move.**

- Evidence: `/projects/the-last-broadcast` in `comfort.e2e.ts:4`,
  `editor.e2e.ts:47,635,679,746`, and `history-stress.e2e.ts`.
- Affected: all three suites, plus `sample-projects.ts` which supplies the id.
- Failure mode: moving the route in one commit breaks every end-to-end test at
  once, removing the safety net exactly when it is most needed.
- Prerequisite: a compatibility redirect from the legacy path, landing before
  the new routes are adopted by the tests. See ADR-003.
- Recommended phase: 1, before any route move.

**B4. `EditorSession` is constructed inside the route component.**

- Evidence: `src/routes/projects/[projectId]/+page.svelte`, `loadProject()`.
- Affected: that route file, `editor-store.svelte.ts`.
- Failure mode: a `+layout.svelte` plus child-route split remounts the page
  component on every section change, destroying and rebuilding the session, and
  discarding changes that had not started saving. `dispose()` deliberately
  discards those.
- Prerequisite: hoist session ownership to the project layout so child routes
  share one instance.
- Recommended phase: 3.

### Medium

**B5. `workspaceRecordSchema` is `.strict()` and version-pinned.**

- Evidence: `WORKSPACE_SCHEMA_VERSION = 1` and `.strict()` in
  `src/lib/workspace/schema.ts`.
- Failure mode: adding any field, such as a stored route, makes previously
  written rows fail to parse. `clampWorkspaceRecord` falls back to defaults on
  parse failure, so the writer silently loses their last position rather than
  crashing.
- Prerequisite: bump `WORKSPACE_SCHEMA_VERSION` and add the field with a
  `.default()` so old rows still parse.
- Recommended phase: 3.

**B6. Whole-document derivation costs 392.98ms on a 122-page script.**

- Evidence: `src/lib/screenplay/performance-regression.test.ts` output.
- Failure mode: a route-level load that eagerly reads derived values on every
  section navigation would make section switching visibly slow.
- Prerequisite: keep derivations lazy, and never read them in a layout that
  re-runs per section.
- Recommended phase: 3.

### Low

**B7. Unused Drizzle and Postgres scaffolding.**

- Evidence: `drizzle.config.ts`, four `db:*` scripts in `package.json`,
  `src/lib/server/db/schema.ts` containing only a placeholder `task` table.
- Failure mode: a future engineer assumes a server persistence layer exists and
  designs against it.
- Prerequisite: none. Removal is safe but independent.
- Recommended phase: any.

## 13. Recommended Implementation Order

Not implemented in this phase. Recommended sequence only.

1. **Identity and compatibility foundation.** Add `projectType` with a Dexie v5
   backfill. Add the legacy redirect for `/projects/[projectId]` so old links and
   the three E2E suites keep working before anything moves. Resolves B2 and B3.
2. **Stable project ids and the route resolver.** A pure, tested function that
   maps a project id plus a requested workspace to a valid canonical route, or to
   a typed error. No UI yet. Resolves part of B1.
3. **Projects home and creation.** Introduce `/projects` and `/projects/new`,
   keeping `/` as a redirect. Preserve the particle mount and its stacking layer
   when the library screen moves.
4. **Workspace shell as a layout.** Hoist `EditorSession` to the project layout
   so child routes share one instance. Resolves B4.
5. **Screenplay section routes.** Convert the seven `WORKSPACE_VIEWS` into child
   routes, making the URL authoritative and `activeView` a resume hint. Bump
   `WORKSPACE_SCHEMA_VERSION`. Resolves B1 and B5.
6. **E2E migration.** Point the three suites at the new canonical URLs once those
   URLs exist and pass. Only then consider retiring the compatibility redirect.
7. **Novel from scratch.** Domain, persistence, editor schema, tests. Nothing to
   connect to.
8. **Navigation safety and hardening.** Save-before-transition, unsaved-change
   protection, deep-link tests, offline reopen, and the accessibility pass.
