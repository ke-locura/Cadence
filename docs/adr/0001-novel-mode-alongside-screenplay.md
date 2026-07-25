# ADR-0001: Novel mode lives alongside Screenplay, not inside it

Status: proposed
Date: 2026-07-25

## Context

Cadence is today a screenplay-only product. `src/lib/project/types.ts` states it
outright: Cadence is a screenplay-only product and every format there is a
screenplay sub-type. `PROJECT_FORMATS` holds screenplay formats, `WRITING_MODES`
holds `bound` and `cards`, and `CADENCE_PROJECT_TYPE` is the literal
`'screenplay'`.

Screenplay mode ships, has 277 passing tests, and must not regress.

Three options were considered:

1. Generalise the screenplay model so `ScriptDocument` serves both.
2. Add Novel as a parallel domain under a project-type discriminator.
3. Build Novel as a separate application.

## Decision

Option 2. Novel mode is a parallel domain under `src/lib/novel/`, selected by a
`projectType` discriminator of `'screenplay'` or `'novel'` on `Project`.

`src/lib/screenplay/` is frozen with respect to Novel work: Novel does not
import from it and does not modify it.

## Rationale

Option 1 fails on structure. A screenplay is a flat, position-ordered element
array where scenes are derived by scanning for headings. A novel is a nested
hierarchy of parts, chapters, and scenes, where each scene owns a rich-text
document. Forcing one model to serve both would mean either loading a novel's
entire prose into one flat array, which is the exact 392 ms derivation problem
measured in the audit, or weakening the invariants in `scriptDocumentSchema`,
which are what make screenplay data trustworthy.

Option 3 discards everything worth keeping: the Dexie layer, the `.cadence`
archive with its zip-bomb defences, the UI component library, the design
tokens, the test infrastructure, and the data-safety discipline in
`EditorSession`.

Option 2 shares infrastructure and separates domains. A change to screenplay
pagination cannot break a novel, and a change to novel chapter ordering cannot
break a screenplay.

## Consequences

Positive:

- Screenplay mode is protected by construction rather than by care.
- Each domain's invariants stay tight and meaningful.
- Shared infrastructure stays genuinely shared, covering `util/`,
  `components/ui/`, Dexie, styles, and tokens.

Negative:

- Some concepts appear twice. The word "scene" means different things in each
  domain, and both need word counting. This is accepted, because they are
  genuinely different things and a premature shared abstraction would couple
  two products.
- Cross-cutting changes such as a new export format or a save-state change must
  be made in two places. Acceptable, and made explicit by the ownership map in
  `NOVEL_ARCHITECTURE.md` section 5.

Required work:

- Add `projectType` to `Project`, with a Dexie v5 backfill to `'screenplay'`.
- Widen `CADENCE_PROJECT_TYPE` to a union, while existing screenplay archives
  continue to import identically.
- Land a Screenplay regression suite before any Novel feature.
