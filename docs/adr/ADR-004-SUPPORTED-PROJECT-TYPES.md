# ADR-004: Cadence supports exactly two project types

```text
Status      Accepted
Date        2026-07-27
Supersedes  The three-value PROJECT_TYPES union introduced in the Phase 0 audit
```

## Context

The Phase 0 commit that introduced the `projectType` discriminator declared the
union as `screenplay | novel | storybook`. `storybook` was never an approved
product direction. It arrived as speculative headroom in a type definition and
then propagated into `PROJECT_TYPE_META`, the navigation registry, and two test
files.

Before removing it, the question that matters is whether any real user data
carries it. It does not, and the repository proves it:

- **No creation surface could produce it.** `CreateProjectDialog.svelte` never
  passes `projectType`, so `createProjectInputSchema` applies its
  `.default('screenplay')`. There is no other caller of
  `createProjectWithDocument` in `src/`.
- **No import path could produce it.** `src/lib/cadence-file/archive.ts` types
  the manifest field as the literal `'screenplay'` and
  `readCadenceArchive` rejects any archive whose header does not match
  `CADENCE_PROJECT_TYPE`.
- **No sample or migration could produce it.** `sampleProjects` carries no
  `projectType`, and the Dexie v5 upgrade backfills `'screenplay'` onto every
  pre-existing row.
- **The field is three commits old** and has never been on a released branch.

So the count of persisted `storybook` rows is not "probably zero", it is zero by
construction: no code path exists that can write the value.

## Decision

`PROJECT_TYPES` is `['screenplay', 'novel']`. Cadence offers exactly these two
writing types. A third type is added only with explicit product approval, and
only together with the workspace that makes it real.

`storybook` is removed from the discriminator, `PROJECT_TYPE_META`, the route
registry, the tests, and the product documentation.

## Compatibility path for a retired type

No conversion is performed, and none is needed. The behaviour is inherited from
how `projectSchema` already treats unreadable rows, and it is non-destructive by
construction:

1. `projectSchema.projectType` is `z.enum(PROJECT_TYPES)`. A value outside the
   union fails the parse; it is never coerced to a neighbouring type.
2. `listStoredProjects()` parses at the read boundary with `safeParse` and omits
   rows that fail, so one unreadable row cannot hide the rest of the library.
3. `loadWorkspaceData()` returns a load error for such a row instead of opening
   it as the wrong kind of project.
4. The IndexedDB record is never written back, so it stays byte-for-byte intact
   and a future version can still read or migrate it deliberately.

This is the same quarantine already used for retired `format` values, and it is
what makes removing a type from the union safe: the row survives, the guess does
not happen.

Pinned by `src/lib/project/project-type.test.ts` ("quarantines a retired type
instead of rewriting the row") and by
`src/lib/db/persistence.svelte.test.ts` ("quarantines a retired projectType
without rewriting the stored row"), which asserts against the real Dexie store.

## Consequences

- The New Project flow shows two choices: Screenplay and Novel.
- `workspaceRouteFor` can only ever produce `/project/[id]/screenplay` or
  `/project/[id]/novel`, both of which must exist before they are linked.
- Adding a type is a deliberate act: it requires a union change, a workspace,
  and a route, and the type test above fails until the decision is recorded.
