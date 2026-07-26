# Workspace Architecture

Phase: 0, proposal only. No module, directory, or component described here was
created. Directories marked "proposed" do not exist.

## 1. Workspace Shell

One shared shell serves every writing type. Today the equivalent is
`src/lib/components/workspace/WorkspaceShell.svelte`, 568 lines, which mounts the
screenplay editor and all seven panels directly.

The proposed shell owns:

```text
Concern                   Current equivalent                        Proposed change
========================  ========================================  =============================================
Global product navigation  layout/Sidebar.svelte, only on /          Available inside the workspace too
Project-level navigation   workspace/WorkspaceNavigation.svelte      Emits route links, not selectView() calls
Visible back navigation    workspace/WorkspaceHomeButton.svelte      Becomes an anchor with a real href
Project title              workspace/WorkspaceTopbar.svelte          Unchanged, plus explicit rename action
Writing-type indicator     does not exist                            New, reads Project.projectType
Save status                workspace/WorkspaceStatusBar.svelte       Unchanged, surfaced in the topbar too
Export access              components/editor/EditorToolbar.svelte    Reachable from the shell, not only the toolbar
Settings access            project/ProjectSettingsDialog.svelte      Becomes a route, /project/[id]/settings
Responsive behavior        components/layout/AppShell.svelte         Reused, drawer pattern already exists
```

The shell must **not** own document transformation, prose content, autosave
implementation, export generation, revision storage, or story-entity rules. It
holds one `EditorSession` and passes it down. Everything else stays where it
already lives.

## 2. Navigation Hierarchy

Three levels, never mixed in one control group.

```text
Level    Contains                                          Current home
=======  ================================================  =====================================
Global   Cadence home, Projects, New Project               layout/Sidebar.svelte
Project  Overview, Screenplay, Novel, Storybook, Settings  does not exist
Editor   Outline, scenes, characters, locations, notes,    workspace/WorkspaceNavigation.svelte
         revisions, statistics, formatting, export         (currently flattened into one row)
```

The defect this fixes: `WorkspaceNavigation.svelte` currently renders Script,
Outline, Characters, Locations, Notes, History and Statistics as one flat set.
Script is a writing surface; Statistics is a read-only report; Characters is a
story-entity list. Presenting them as peers is why the workspace has no sense of
place. Splitting them into project level and editor level is the structural fix,
and it also satisfies the constraint of at most five primary destinations per
level.

## 3. Writing-Type Separation

Shared, because they are genuinely format-independent:

- Project metadata: id, title, type, timestamps.
- Autosave status and the save-state vocabulary.
- Version history and snapshot mechanics.
- The export shell: format selection, validation display, progress, download.
- Project settings.
- Project-level navigation.
- The `.cadence` archive container.

Format-specific, and deliberately not unified:

```text
Screenplay                          Novel                        Storybook
==================================  ===========================  ==========================
scene model derived from headings   parts, chapters, scenes      pages and spreads
element types: action, character,   prose blocks with marks      image plus text regions
dialogue, parenthetical, transition
page-based pagination               word-count progress          fixed page count
dialogue and dual-dialogue rules    viewpoint and tense          reading age and layout
Fountain, FDX, PDF export           DOCX, EPUB, PDF export       PDF and image export
```

**An oversized universal document schema is rejected.** The repository provides
direct evidence against it. `scriptDocumentSchema` in
`src/lib/screenplay/schemas.ts` enforces its invariants in a `superRefine`:
unique element ids, unique positions, and scene-id integrity. Those guarantees
are what make screenplay data trustworthy, and they are meaningless for prose. A
shared schema would have to drop them, weakening a shipping product to serve one
that does not exist yet.

The screenplay document is also a flat, position-ordered element array where
scenes are derived rather than stored. A novel is a nested hierarchy where each
scene owns its own rich-text document. These are different shapes, not one shape
with different labels.

## 4. Proposed Module Boundaries

All directories below are **proposals**. Current state is stated for each.

```text
Module                   Exists  Responsibilities                          Allowed Imports              Forbidden Coupling
=======================  ======  ========================================  ===========================  ================================
src/lib/projects/        no      Project CRUD, listing, trash, duplication persistence, util            must not import screenplay or novel
src/lib/workspace/       yes     Workspace record schema and clamping      screenplay (today), util     should stop importing screenplay
src/lib/screenplay/      yes     Screenplay domain, editor schema, export  util only                    must not import novel or storybook
src/lib/novel/           no      Novel domain, editor schema, export       util, persistence            must not import screenplay
src/lib/storybook/       no      Storybook domain and export               util, persistence            must not import screenplay or novel
src/lib/persistence/     no      Dexie access, repositories, migrations    domain types only            must not import components
src/lib/navigation/      no      Route resolution, capability registry     projects, util               must not import Dexie directly
src/lib/motion/          yes     Particle physics, motion primitives       nothing from the domains     must not import project or editor state
```

Two notes on existing modules:

- `src/lib/workspace/schema.ts` currently imports `deriveScenes` and
  `CARD_STATUSES` from `$lib/screenplay`. That coupling is why the workspace
  record cannot describe a novel today. Untangling it is a prerequisite for a
  shared shell, not a cleanup nicety.
- `src/lib/db/` already plays the role proposed for `src/lib/persistence/`, with
  typed repositories in `src/lib/db/repositories/`. The proposal is a rename at
  most, and may not be worth doing.

Public API rule: each module exports through a single `index.ts`. Test boundary
rule: domain modules are tested in the node Vitest project; anything touching
IndexedDB or the DOM is tested in the browser project, matching the existing
split in `vite.config.ts`.

## 5. Workspace State Ownership

```text
State                             Owner                     Rationale
================================  ========================  =============================================
Current project id                URL                       Deep-linkable, survives refresh
Current writing type              URL, validated against    Must match Project.projectType or redirect
                                  the project record
Current section                   URL                       Today it is workspaces.activeView, which is
                                                            why back exits the project
Current scene, when deep-linked   URL                       Must be clamped against the live document
Project metadata                  Project repository        Single canonical record
Document content                  EditorSession             Already the single owner. Unchanged
Autosave state                    EditorSession             Already the single owner. Unchanged
Snapshots                         snapshots repository      Already the single owner. Unchanged
Zoom, scroll, collapsed scenes    workspaces table          Genuinely per-project UI preference
Open dropdown, hover, modal       Component local           Transient, never persisted, never in the URL
Inspector width                   Component local           Transient
```

**The authority change.** Today `workspaces.activeView` decides which section
renders. The proposal makes the URL decide, and demotes `activeView` to a resume
hint used only when the writer opens `/project/[projectId]` with no section. This
resolves the two-sources-of-truth blocker recorded as B1 in the audit.

**Primary document content is never held in route component state.** It is held
by `EditorSession`, which the project layout owns, so a section change cannot
destroy it. This is already true today within the single route, and the layout
split is what preserves it.

## 6. Empty, Loading, and Failure States

```text
Condition                          Behavior                                              Current equivalent
=================================  ====================================================  ===========================
Project not found                  Named error, link to Projects, no editor mounted      errorMessage in the route
Project exists, document missing   Recover from newest valid snapshot, tell the writer    loadWorkspaceData already
                                   what was recovered                                     returns recovered: true
No writing type selected           Redirect to the type's default section                does not exist
Unsupported writing type in URL    Redirect to the project's real type, never mutate      does not exist
                                   projectType
Failed persistence load            Retry action plus a route back. Technical detail       status error with retry
                                   only in development                                    exists in the route today
Offline reopen                     Normal path. The app has no network dependency         already true
Corrupted local data               Zod parse failure at the boundary is treated as        listStoredProjects skips
                                   corruption, not a crash. Never substitute an empty     unparseable rows today
                                   document
Legacy route visit                 Redirect preserving the project id                     does not exist
```

## 7. Navigation Escape Routes

Every workspace screen must provide:

1. **A visible return to Projects.** Present today as
   `WorkspaceHomeButton.svelte`, but it renders a `<button>` with an `onclick`
   prop. It should become an anchor with a real href so it can be opened in a new
   tab and middle-clicked.
2. **A visible return to Project Overview.** Does not exist today, because there
   is no overview.
3. **Browser-back compatibility.** Back must move between sections before leaving
   the project. This is the behavioral change that per-section routes buy.
4. **Unsaved-change protection.** Only where local persistence genuinely failed.
   A pending debounce is flushed rather than blocking, since
   `EditorSession.saveNow()` already resolves after the transaction commits.
5. **No dead-end editor screens.** Verified true today: `WorkspaceShell` always
   renders the home button. This property must not regress during the split.
