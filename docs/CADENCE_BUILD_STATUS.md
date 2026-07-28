# Cadence build status

Last updated: 2026-07-27

## Current vertical slice

The navigation repair is complete. Broader screenplay and novel feature work remains paused.

Completed:

- `/` is a real Home screen and no longer redirects to `/projects`.
- Global navigation exposes only Home (`/`) and Projects (`/projects`).
- Home uses a house icon, Projects uses a folder icon, New Screenplay uses a script icon,
  New Project uses a plus icon, and workspace return controls use an arrow-left icon.
- Visible global navigation is made from semantic links with URL-derived active state.
- `/projects/new?type=screenplay` is the canonical working creation route.
- Legacy `/new` redirects permanently to the canonical screenplay creation route.
- Home shows Continue only when a valid local screenplay exists.
- New Novel, route-based Import, Storybook, and other unfinished destinations are not exposed.
- Unknown icon names produce a visible fallback and a development console error.
- Project creation, reload, workspace return, browser history, keyboard navigation, and the
  mobile drawer are covered by production-preview browser tests.

## Verification

- `npm run check`: passed, 0 errors and 0 warnings.
- `npm run lint`: passed.
- `npm run test:unit -- --run`: passed, 45 files and 363 tests.
- `npm run build`: passed.
- Full Playwright production-preview run: passed, 30 tests.
- The Playwright run includes the real 70-plus-page history and export stress test.

The Codex in-app browser could not start because its connector was missing required sandbox
metadata. Manual-style route verification was therefore performed by Playwright against the
real production preview, with page and console errors treated as failures.

## Deferred work

- The Novel workspace and `/import` route are not implemented or visible.
- The larger screenplay-and-novel platform roadmap has not been started in this slice.
- Existing production bundle-size warnings remain and should be addressed in a performance
  slice, without mixing that work into navigation repair.
