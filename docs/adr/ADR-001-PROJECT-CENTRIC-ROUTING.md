# ADR-001: Adopt Project-Centric Routing

Numbering note: this file belongs to the product-flow rebuild series
(`ADR-001` through `ADR-003`). The earlier `0001` through `0006` files in this
directory belong to the Novel domain design and are a separate series. The two
are cross-referenced where they interact.

## Status

Proposed. Phase 0 output. No route was created, moved, or renamed.

## Context

Cadence has four route files, verified in `src/routes`:

```text
/                      src/routes/+page.svelte                    project library
/new                   src/routes/new/+page.svelte                create page
/projects/[projectId]  src/routes/projects/[projectId]/+page.svelte  entire workspace
(layout)               src/routes/+layout.svelte                  global CSS only
```

There are no load functions and no API routes. No `+page.ts`, `+layout.ts`,
`+page.server.ts`, or `+server.ts` exists anywhere. All loading is client-side
`onMount`.

The whole writing product lives in one route. `WORKSPACE_VIEWS` in
`src/lib/workspace/schema.ts` defines seven sections (script, outline,
characters, locations, notes, history, statistics). They are switched by
`workspace.selectView()` in `WorkspaceNavigation.svelte` and persisted to the
Dexie `workspaces` table as `activeView`. The URL never changes, so:

- No section is deep-linkable or shareable.
- Browser back exits the project rather than returning to the previous section.
- Section state has two homes once any route work begins.

On identity, `projectSchema` in `src/lib/project/types.ts` has `id` and `title`
and nothing between them. There is no slug field, no owner field, and no
`projectType`. Real projects receive `crypto.randomUUID()` from
`src/lib/util/id.ts`. Seeded samples in `src/lib/data/sample-projects.ts` carry
hand-written ids that resemble slugs, which is the only reason
`/projects/the-last-broadcast` resolves.

## Decision

Adopt `/project/[projectId]/...` as the canonical structure, with the project id
as canonical identity.

```text
/projects                                  project library
/projects/new                              create a project
/project/[projectId]                       resolves to the project's default section
/project/[projectId]/screenplay            screenplay workspace
/project/[projectId]/screenplay/<section>  addressable screenplay sections
/project/[projectId]/novel                 novel workspace, does not exist yet
/project/[projectId]/storybook             storybook workspace, does not exist yet
/project/[projectId]/settings              project settings
```

The URL becomes the single source of truth for which project, which writing
type, and which section is open. `workspaces.activeView` is demoted to a resume
hint, consulted only when `/project/[projectId]` is opened with no section.

## Alternatives Considered

**Keep one route and encode sections in query parameters.** Rejected. It would
make sections linkable, but query parameters are the wrong home for primary
navigation state, and it leaves the two-sources-of-truth problem intact because
`activeView` would still be persisted and consulted.

**Keep `/projects/[projectId]` and nest sections under it.** This is a smaller
change and was seriously considered. Rejected because the plural segment then
serves two meanings, a collection at `/projects` and a single item at
`/projects/[id]`, and because the brief specifies the singular form. A redirect
covers the cost.

**Make slugs canonical.** Rejected on evidence. There is no slug field to make
canonical, so it would mean inventing an identity the database does not have.
Slugs also derive from titles, and titles change: `updateProjectSettings` in
`EditorSession` renames a project freely. A title-derived URL would break every
existing bookmark on rename, which is precisely the failure ids prevent.

**Document-centric routing at `/document/[documentId]`.** Rejected. Documents are
owned by projects through `Project.documentId`, and a project will hold many
documents once novels exist. Routing to the document would invert the ownership
the data model already expresses.

## Consequences

Positive:

- Sections become deep-linkable, shareable, and bookmarkable.
- Browser back moves between sections, which is what users expect.
- Renaming a project cannot break its URL.
- Route-level loading and error states become possible for the first time, since
  the repository currently has none.
- Writing types get a natural place to diverge without a mode flag.

Negative:

- Every section change becomes a navigation, so autosave flushing on transition
  moves from a rare concern to a routine one. `NAVIGATION_DATA_SAFETY.md`
  section 2 governs this.
- `EditorSession` must be hoisted from the route component to a project layout,
  or a section change would remount and discard it.
- `workspaceRecordSchema` is `.strict()` and version-pinned, so demoting
  `activeView` requires bumping `WORKSPACE_SCHEMA_VERSION`. Older builds then
  fall back to defaults for last position.
- More route files to keep tested. Mitigated by a registry-driven navigation test
  that asserts every rendered destination resolves.

## Migration Notes

1. Add `projectType` to `projectSchema` with a Dexie v5 backfill to
   `'screenplay'` before any route work. Without a discriminator, a route cannot
   validate that a project belongs in the workspace being requested.
2. Land the `/projects/[projectId]` compatibility redirect **before** moving
   anything, so existing bookmarks and the three E2E suites keep working. See
   ADR-003.
3. Hoist `EditorSession` to the project layout before introducing section routes.
4. Any route carrying a scene id must pass through `clampWorkspaceRecord`, which
   already validates scene and element references against the live document.
   Bypassing it would resurrect the class of stale-reference bug that function
   exists to prevent.
5. Do not regenerate project ids. `duplicateProjectWithDocument` is the only
   place that may mint a new one.

## Test Impact

- Three E2E suites deep-link to `/projects/the-last-broadcast`:
  `comfort.e2e.ts:4`, `editor.e2e.ts:47,635,679,746`, and
  `history-stress.e2e.ts`. They are migrated, never deleted. The redirect keeps
  them green through the transition, and they are repointed only after the new
  routes pass independently.
- `src/lib/stores/workspace-store.svelte.test.ts` and
  `src/lib/workspace/schema.test.ts` cover view selection and record clamping.
  Both need extension when the URL becomes authoritative, not replacement.
- New tests required: route resolution, default-section resolution, wrong-type
  correction, invalid id handling, and a registry-completeness test.
- `history-stress.e2e.ts:281` carries a pre-existing, unrelated failure recorded
  in `PRODUCT_FLOW_AUDIT.md` section 9. It must not be attributed to this work.
