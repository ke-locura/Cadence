# Product Route Map

Phase: 0, proposal only. None of these routes exist. No route was created,
moved, or renamed.

Companion documents: `PRODUCT_FLOW_AUDIT.md`, `WORKSPACE_ARCHITECTURE.md`,
`NAVIGATION_DATA_SAFETY.md`, and `docs/adr/ADR-001` through `ADR-003`.

## 1. Route Principles

**Canonical project identity is the project id.** `projectSchema` in
`src/lib/project/types.ts` has `id` and `title` and no field between them. There
is no slug column today, so making a slug canonical would mean inventing an
identity the database does not have. The id is already the IndexedDB primary key
and is already the route token.

**Ids versus slugs.** Ids are canonical and appear in URLs. Slugs, if ever added,
are display-only and must never be resolved as identity. This matters because
seeded sample projects in `src/lib/data/sample-projects.ts` carry hand-written
ids that look like slugs (`the-last-broadcast`). That resemblance is
coincidental. Real projects get `crypto.randomUUID()` from `src/lib/util/id.ts`.

**Projects own documents.** `Project.documentId` points at the `documents` row.
The document has no independent route. A document is always reached through its
project.

**Workspace routes own their section.** Each writing section is addressable, so
the URL is the single source of truth for which section is open. The
`workspaces.activeView` column becomes a resume hint, not an authority.

**Deep-link stability.** A URL containing a project id must stay valid for the
life of that project. Renaming a project must not change its URL, which is the
core reason ids rather than titles or slugs are canonical.

**Browser-history expectations.** Every section change pushes a history entry, so
back moves between sections before leaving the project. This is a deliberate
change from today, where sections push nothing and back exits the project
outright.

**Back-navigation behavior.** Back is ordinary browser back. It must never be
intercepted except by an explicit unsaved-changes guard, and that guard must use
the same code path as the in-app "Back to projects" control.

**Route-level error handling.** Every project route validates the id, loads
metadata, and confirms the requested workspace matches `projectType`. Failure
produces a typed error with a message and a way out, never a blank screen.

**Missing-project behavior.** An unknown id renders a "project not found" screen
with a link to the library. It must not redirect silently to another project, and
must not mount an empty editor.

## 2. Current-to-Future Route Mapping

```text
Current Route            Current Purpose                  Future Route                             Migration Method        Compatibility Needed
=======================  ===============================  =======================================  ======================  ====================
/                        Project library plus particles   /projects                                Move, redirect / to it  Yes, permanent redirect
/new                     Standalone create page           /projects/new                            Move, redirect          Yes, temporary redirect
/projects/[projectId]    Entire workspace, all sections   /project/[projectId]                     Split into layout       Yes, see below
  view=script            Bound script editor              /project/[projectId]/screenplay          New child route         n/a, not addressable today
  view=outline           Outline panel                    /project/[projectId]/screenplay/outline  New child route         n/a
  view=characters        Character inspector              /project/[projectId]/screenplay/characters  New child route      n/a
  view=locations         Location inspector               /project/[projectId]/screenplay/locations   New child route      n/a
  view=notes             Notes inspector                  /project/[projectId]/screenplay/notes    New child route         n/a
  view=history           Revision history                 /project/[projectId]/screenplay/revisions   New child route      n/a
  view=statistics        Statistics panel                 /project/[projectId]/screenplay/stats    New child route         n/a
(none)                   n/a                              /project/[projectId]/novel               Create from scratch     No
(none)                   n/a                              /project/[projectId]/storybook           Create from scratch     No
(none)                   n/a                              /project/[projectId]/settings            Create from scratch     No
```

### The legacy deep link

```text
Current Route                   Used By                          Future Route                     Migration Method
==============================  ===============================  ===============================  ==========================
/projects/the-last-broadcast    comfort.e2e.ts:4                 /project/the-last-broadcast      Compatibility redirect,
                                editor.e2e.ts:47,635,679,746     then resolver picks the          then update the suites
                                history-stress.e2e.ts            project's default section        once the new URL passes
```

`the-last-broadcast` is the literal `id` of a seeded sample, so it needs no slug
resolution. Only the path shape changes, from `/projects/` to `/project/`.

Note the singular-versus-plural collision this creates: `/projects` is the
library and `/project/[projectId]` is one project. That is the shape the brief
proposes and it reads clearly in a browser, but it is one character away from a
different meaning. An implementation phase should add a redirect from
`/projects/[projectId]` to `/project/[projectId]` and keep it, because users will
type and bookmark both.

## 3. Route Responsibility Matrix

```text
Route                                    Data Loaded                        Layout            Navigation Shown        Editor Mounted   Save Boundary        Error State              Empty State                    Allowed Writing Types
=======================================  =================================  ================  ======================  ===============  ===================  =======================  =============================  =====================
/projects                                Project metadata list only         Root              Global only             none             none                 Load failure with retry  First-run explainer plus       all
                                                                                                                                                                                     New Project
/projects/new                            none, form only                    Root              Global only             none             On submit only       Creation failure keeps   n/a                            all
                                                                                                                                        (atomic)             the entered title
/project/[projectId]                     Project metadata                   Project shell     Global plus project     none             none                 Not found, wrong type    Redirect to default section    all
/project/[projectId]/screenplay          Project plus ScriptDocument        Project shell     Global, project, editor  yes             EditorSession         Load failure, recovered  New blank screenplay           screenplay only
/project/[projectId]/screenplay/outline  Project plus derived outline       Project shell     Global, project, editor  no              EditorSession         Load failure             No scenes yet                  screenplay only
/project/[projectId]/screenplay/characters  Project plus entities           Project shell     Global, project, editor  no              EditorSession         Load failure             No characters yet              screenplay only
/project/[projectId]/screenplay/locations   Project plus derived locations  Project shell     Global, project, editor  no              EditorSession         Load failure             No locations yet               screenplay only
/project/[projectId]/screenplay/notes    Project plus notes and comments    Project shell     Global, project, editor  no              EditorSession         Load failure             No notes yet                   screenplay only
/project/[projectId]/screenplay/revisions   Project plus snapshots          Project shell     Global, project, editor  no              snapshots repository  Load failure             No snapshots yet               screenplay only
/project/[projectId]/screenplay/stats    Project plus statistics            Project shell     Global, project, editor  no              none, read only       Load failure             Nothing written yet            screenplay only
/project/[projectId]/novel               does not exist yet                 Project shell     Global, project, editor  future          future                future                   future                         novel only
/project/[projectId]/storybook           does not exist yet                 Project shell     Global, project, editor  future          future                future                   future                         storybook only
/project/[projectId]/settings            Project metadata only              Project shell     Global plus project     none             Explicit save        Load failure             n/a                            all
```

The important column is **Save Boundary**. One `EditorSession` is created by the
project shell layout and shared by every screenplay child route. Child routes
never create their own session and never write documents directly. This is what
prevents a section change from remounting the editor or splitting autosave
across owners.

## 4. Canonical URL Rules

1. **Project ids are canonical.** The id in the URL is the `Project.id` primary
   key. It is never regenerated for an existing project.
2. **Slugs are display-only.** No slug field exists today. If one is added it
   must never be used to resolve a project, because titles change and slugs
   collide.
3. **Editors must not rely on hard-coded sample slugs.** No production code may
   reference `the-last-broadcast` or any other sample id. Today none does: the
   ids live only in `src/lib/data/sample-projects.ts` and in the three E2E
   suites. That separation must be preserved.
4. **Stale URLs must fail safely.** An unknown project id renders a "not found"
   screen with a route back to the library. It never mounts an empty editor and
   never silently substitutes a different project.
5. **Redirects must preserve user work.** A redirect may only run before an
   editor session exists, or after `saveNow()` has resolved. A redirect must
   never interrupt an in-flight autosave.
6. **Query parameters must not hold primary document state.** Scene and chapter
   selection belong in the path when deep-linking is useful. Query parameters are
   limited to transient view options such as a search term. Document content is
   never in the URL.

## 5. Compatibility Plan

Chosen mechanism: **a redirect route that reuses the existing resolver**, which
is the least destructive option available given the repository as it stands.

Why this over the alternatives:

- **Route alias** is not supported by SvelteKit without duplicating the page, and
  duplication would mean two mounts of `WorkspaceShell` to keep in step.
- **Fixture mapping for tests only** would keep the suites green while leaving
  real user bookmarks broken. The audit records that ids are the only identity a
  bookmark can carry, so breaking them is a data-access regression.
- **A temporary slug-to-id resolver** solves a problem that does not exist. There
  are no slugs. `the-last-broadcast` is already an id.

The plan:

1. Add `/projects/[projectId]` as a redirect that preserves the id and forwards
   to `/project/[projectId]`, which then resolves to the default section. This
   lands **before** any route moves, so the three E2E suites keep passing
   unchanged through the transition.
2. Keep `/` redirecting to `/projects` permanently. The root is a URL users type.
3. Keep `/new` redirecting to `/projects/new` for one release.
4. Retire the `/projects/[projectId]` redirect only when the removal conditions
   in ADR-003 are all met.

## 6. Test Migration Map

```text
Test File                  Current URL                     Future URL                      Fixture Dependency           Helper Changes Required                Compatibility Keeps It Passing   Final Removal Condition
=========================  ==============================  ==============================  ===========================  =====================================  ===============================  ==========================
comfort.e2e.ts             /projects/the-last-broadcast    /project/the-last-broadcast     sampleProjects seed, id      SEEDED_PROJECT_PATH constant, line 4   Yes, via redirect                Updated and green on new URL
editor.e2e.ts              /projects/the-last-broadcast    /project/the-last-broadcast     sampleProjects seed, id      four page.goto calls at 47,635,679,746 Yes, via redirect                Updated and green on new URL
                           plus in-page view switching     plus /screenplay/... sections    none                         section helpers become navigations     Yes, views still switch in page  Section routes exist and pass
history-stress.e2e.ts      /projects/the-last-broadcast    /project/the-last-broadcast     sampleProjects seed, id      goto call plus history panel opening    Yes, via redirect                Updated and green on new URL
                           history via selectView          /screenplay/revisions            none                         expectHistory navigates instead        Yes                              Revisions route exists and passes
```

Sequencing rule: the redirect lands first and the suites are left untouched. Only
after the new routes exist and pass on their own are the suites repointed. The
suites are never edited in the same commit that moves a route, so a failure is
always attributable to one change.

`history-stress.e2e.ts` carries a pre-existing failure at line 281 unrelated to
routing, documented in `PRODUCT_FLOW_AUDIT.md` section 9. It must not be counted
as a migration regression.
