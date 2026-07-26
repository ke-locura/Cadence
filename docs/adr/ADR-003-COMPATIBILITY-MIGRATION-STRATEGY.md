# ADR-003: Preserve Legacy Routes During Migration

Part of the product-flow rebuild series (`ADR-001` through `ADR-003`).

## Status

Proposed. Phase 0 output. No redirect, route, or test was created or modified.

## Context

ADR-001 proposes moving the workspace from `/projects/[projectId]` to
`/project/[projectId]/...`. Three end-to-end suites deep-link to the current
path, verified by grep:

```text
src/routes/projects/comfort.e2e.ts        line 4, SEEDED_PROJECT_PATH
src/routes/projects/editor.e2e.ts         lines 47, 635, 679, 746
src/routes/projects/history-stress.e2e.ts via the same seeded project
```

All three use `/projects/the-last-broadcast`. That string is the literal `id` of
a sample defined in `src/lib/data/sample-projects.ts`. Navigating to a sample id
that is not yet in IndexedDB triggers `seedSampleProject()` in
`src/lib/stores/project-store.ts`, which creates the project and its document on
demand. This is how the suites work on a clean install.

These three suites are the **only** end-to-end coverage of the editor,
accessibility, and revision history. Breaking them removes the safety net at the
moment it is most needed.

Users may also hold bookmarks. Since `Project.id` is the only identity a URL can
carry, and there is no slug fallback, a broken path shape means a project a user
cannot reach by link.

## Decision

Add a compatibility redirect at `/projects/[projectId]` that preserves the id and
forwards to `/project/[projectId]`, which then resolves to the project's default
section.

The redirect lands **before** any route moves. Sequence:

1. Add the redirect while `/projects/[projectId]` is still the real route. It is
   a no-op at this point.
2. Introduce the new routes. The redirect becomes live. The three E2E suites are
   **not touched** and keep passing through the redirect.
3. Once the new routes pass on their own, repoint the suites to canonical URLs,
   in a commit that changes only test files.
4. Retire the redirect only when every condition below is met.

## Alternatives Considered

**Route alias.** Rejected. SvelteKit has no first-class alias, so it would mean
duplicating the page component. Two mounts of `WorkspaceShell` would have to be
kept in step, and each would construct its own `EditorSession`, which is exactly
the duplicate-owner problem the rebuild exists to remove.

**Update the tests and delete the old route in one commit.** Rejected. It
violates the instruction not to delete or weaken tests, breaks user bookmarks
with no grace period, and makes any failure ambiguous between the route change
and the test change.

**Fixture mapping in tests only.** Rejected. It would keep the suites green while
leaving real bookmarks broken, which optimises for the build rather than the
user.

**A temporary slug-to-id resolver.** Rejected because it solves a problem that
does not exist. There are no slugs. `the-last-broadcast` is already an id, so
only the path shape changes.

**Keep both paths permanently.** Rejected for the project route, since two
canonical URLs for one resource is exactly the duplication this rebuild removes.
Accepted for `/` to `/projects`, because the root is a URL people type.

## Consequences

Positive:

- No test is deleted or weakened at any point.
- Old bookmarks keep working through at least one release.
- Route moves and test changes land in separate commits, so a failure is always
  attributable to one change.
- Rollback is deleting one route file.

Negative:

- Two paths resolve to one project during the window, which must be documented so
  nobody treats the legacy path as canonical.
- The redirect is code that exists only to be deleted. Mitigated by explicit
  removal conditions.
- A redirect that runs while a save is in flight could abandon a write. Governed
  by `NAVIGATION_DATA_SAFETY.md` section 2: a redirect may only run before a
  session exists, or after `saveNow()` resolves. In practice the legacy redirect
  runs before any editor mounts, so the risk is theoretical.

## Removal Conditions

The `/projects/[projectId]` redirect may be removed only when **all** are true:

1. `/project/[projectId]` and every screenplay section route exist and pass.
2. All three E2E suites are repointed and green, excluding the pre-existing
   `history-stress.e2e.ts:281` failure.
3. At least one release has shipped with both paths working.
4. `grep -r "/projects/" src --include=*.svelte --include=*.ts` returns no
   production reference to the legacy shape.

The `/` to `/projects` redirect is **permanent** and has no removal condition.

## Project Data Stability

The redirect changes a URL, never a record. Specifically:

- No project id is regenerated. Ids are IndexedDB primary keys and are stable
  across reloads today.
- `Project.documentId` is untouched, so no document is orphaned.
- The Dexie database name stays `cadence` and no table key changes.
- `seedSampleProject()` keeps working, because it keys on the id, not the path.

## Rollback Behavior

```text
Change                       Rollback                              Data at risk
===========================  ====================================  ============
Add legacy redirect          Delete the route file                 None
Introduce new routes         Revert; the legacy route still works  None
Repoint E2E suites           Revert the test files                 None
Remove legacy redirect       Restore the route file                None
```

Every step is a code-only change. No step writes to IndexedDB, so no step can
lose a writer's work.

## Test Impact

- Three suites are migrated, never deleted. Their fixture dependency is
  `sampleProjects` in `src/lib/data/sample-projects.ts`, which is unchanged.
- One new E2E test is required: the legacy path resolves to the project with its
  id intact.
- `history-stress.e2e.ts:281` fails today at `exportFromFileMenu`, because a
  `history__delete` button intercepts pointer events over the File menu's export
  item. It was reproduced on an unmodified baseline and is recorded in
  `PRODUCT_FLOW_AUDIT.md` section 9. It must not be counted as a migration
  regression, and it should be fixed on its own with that test as the assertion.
