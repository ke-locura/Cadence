# Navigation Data Safety

Phase: 0, proposal only. No navigation, persistence, or save behavior was
changed.

The writer's work is sacred. This document states how a route rebuild avoids
losing it.

## 1. Data-Loss Threat Model

```text
Threat                                Present risk today                         Risk introduced by the rebuild
====================================  =========================================  =========================================
Navigating away during autosave       Low. One route, few exits. saveNow()       High. Every section change becomes a
                                      resolves only after the transaction         navigation. Without a flush, an 800ms
                                      commits                                     debounce window can be discarded
Route remount destroying editor       None. Session lives for the whole route     Critical. A layout split can remount
state                                                                             the page component per section
Project id changes                    None. id is the primary key and is never    Low, provided no phase regenerates ids
                                      regenerated on load
Slug changes                          Not applicable. No slug field exists        Low, provided slugs stay display-only
Browser refresh                       Handled. clampWorkspaceRecord restores      Medium. The URL becomes authoritative,
                                      view, scene, element and scroll             so a stale URL must be clamped too
Old bookmarks                         Not applicable. Routes have not moved       High. /projects/[id] must keep working
Failed redirects                      Not applicable                              Medium. A redirect that runs mid-save
                                                                                  could abandon a write
Test fixture mismatch                 None                                        High. Three E2E suites deep-link to
                                                                                  /projects/the-last-broadcast
Local storage key changes             Not applicable. No localStorage is used     None
IndexedDB schema changes              Stable at version 4                         High. projectType and any stored route
                                                                                  need a version bump and a backfill
Same project in two tabs              Real today and unmitigated. Two             Unchanged, but more reachable as
                                      EditorSessions would write the same rows    deep links multiply
Malformed project ids                 Handled. Empty id yields an error screen    Medium. New routes must validate too
Switching writing types               Not applicable. Only screenplay exists      Medium. Must never mutate projectType
```

The two-tab hazard deserves emphasis because it exists **now**. Nothing in
`EditorSession` or the Dexie layer detects a second session on the same project.
Both tabs would autosave the same `documents` row, and the last write would win.
No test covers it. Making projects more deep-linkable makes this easier to hit.

## 2. Safe Navigation Rules

1. **Flush before transition, do not block.** On any in-app navigation away from
   a writing surface, call `EditorSession.saveNow()` and await it. It already
   cancels the pending debounce timer, coalesces with an in-flight write, and
   resolves only after the transaction commits.
2. **Block only on genuine failure.** If `saveStatus` is `error` after the flush,
   block the navigation and offer Retry and Export a local copy. A slow save is
   not a failure and must not block.
3. **Pending-save indication.** The status bar already distinguishes unsaved,
   saving, saved and error. Navigation must not report success while a write is
   outstanding.
4. **Editor teardown.** `EditorSession.dispose()` cancels timers and awaits the
   in-flight write specifically so a late `put()` cannot resurrect deleted data.
   It also deliberately discards changes that have not started saving, so
   `dispose()` must only be called after a successful flush, and never on a
   section change.
5. **One session per project, owned by the project layout.** Child routes must
   never construct a session. This is the single most important rule in this
   document: it is what makes section navigation free of data risk.
6. **Browser back uses the same path.** The unsaved-changes guard must be shared
   between the in-app control and `beforeNavigate`, not duplicated.
7. **Recovery after failed navigation.** If navigation is blocked, the writer
   stays exactly where they were with their content intact and an actionable
   message. The URL must not have changed.

## 3. Identifier Migration Rules

1. **No silent project id regeneration.** No migration may mint a new id for an
   existing project. `duplicateProjectWithDocument` mints a new id, which is
   correct, and is the only place that may.
2. **No document orphaning.** `Project.documentId` must continue to resolve.
   Any migration touching either table runs in one Dexie transaction.
3. **Legacy slug mappings.** None are required. `the-last-broadcast` is an id,
   not a slug, so the compatibility redirect is a path change only.
4. **Stable persistence keys.** The Dexie database name stays `cadence`. Table
   keys stay as they are: `projects.id`, `documents.id`, `workspaces.projectId`.
5. **Migration versioning.** Any schema change bumps the Dexie version and adds
   an upgrade function. `WORKSPACE_SCHEMA_VERSION` in
   `src/lib/workspace/schema.ts` bumps separately, and new fields need a
   `.default()` because `workspaceRecordSchema` is `.strict()` and would
   otherwise reject every row written by an older build.
6. **Rollback path.** Before any destructive migration, the prior representation
   is copied to a backup table keyed by schema version. An interrupted upgrade
   must leave the database wholly at the old version or wholly at the new one.

## 4. Compatibility Window

The `/projects/[projectId]` redirect stays until **all** of the following are
true:

1. `/project/[projectId]` and every screenplay section route exist and pass their
   own tests.
2. All three E2E suites have been repointed to the new URLs and are green,
   excluding the pre-existing `history-stress.e2e.ts:281` failure.
3. At least one release has shipped with both paths working, so existing
   bookmarks have had a chance to be re-saved.
4. No production source references the legacy path. Verified by grep.

Recommendation: keep the `/` to `/projects` redirect **permanently**, because the
root is a URL people type. Keep `/projects/[projectId]` for at least one release
beyond the conditions above, because it is the only URL shape users can currently
have bookmarked.

## 5. Test Requirements

Future tests, to be written in the phase that introduces each behavior. None
exist today.

```text
Test                                   Type         Asserts
=====================================  ===========  ===============================================
Legacy link redirect                   E2E          /projects/[id] lands on the project, id intact
Project id preservation                Integration  id is unchanged across migration and reopen
Unsaved navigation                     Integration  Section change flushes, content survives
Browser refresh                        E2E          Deep route restores the same section and scene
Back button                            E2E          Back moves between sections before exiting
Deep link                              E2E          A copied section URL opens that section
Invalid project                        E2E          Unknown id renders recovery UI, not an editor
Wrong writing type in URL              Integration  Redirects to the real type, projectType unchanged
Offline reopen                         Integration  Reopen with no network succeeds
Writing-type switching                 Integration  Never mutates projectType
Autosave during navigation             Integration  A rejecting write blocks navigation and reports
Two tabs on one project                Integration  Currently unmitigated. Test the chosen policy
```

The last row is a gap in today's coverage, not a regression introduced by the
rebuild. It should be given an explicit policy before deep links make it easier
to trigger.

## 6. Rollback Strategy

Each recommended phase is revertible without destroying user data.

```text
Phase                          Rollback                                        Data at risk
=============================  ==============================================  ==============================
1. projectType plus Dexie v5   Code revert is safe. The added column is        None. Backfilled to
                               ignored by the older build because              'screenplay'. Additive only
                               projectSchema does not use strict()
1. Legacy redirect             Delete the redirect route                        None
2. Route resolver              Pure function, no persistence. Delete it         None
3. Projects home move          Restore / as the library, keep the redirect      None. No schema change
4. Shell as layout             Revert to the single route component             None, provided dispose() is
                                                                                not called on section change
5. Section routes plus         Code revert is safe. Bumping                     Last-position only. A rolled
   WORKSPACE_SCHEMA_VERSION    WORKSPACE_SCHEMA_VERSION means the older build   back build resets view and
                               fails to parse newer rows and falls back to      scroll to defaults. Documents
                               defaults via clampWorkspaceRecord                are untouched
6. E2E migration               Revert the test files                            None
7. Novel from scratch          Additive. New tables and routes only             None
```

The one rollback with a visible cost is phase 5. Because
`workspaceRecordSchema` is `.strict()`, a build older than the bump cannot parse
rows written by a newer one, and `clampWorkspaceRecord` will silently fall back
to defaults. The writer keeps every word; they lose their last scroll position
and open section. That trade is acceptable, but it must be stated in the phase 5
change description rather than discovered.
