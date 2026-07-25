# ADR-0001: Novel mode lives alongside Screenplay, not inside it

**Status:** Proposed
**Date:** 2026-07-25

## Context

Cadence is today a screenplay-only product. `src/lib/project/types.ts` states it
outright: "Cadence is a screenplay-only product: every format here is a
screenplay sub-type." `PROJECT_FORMATS` is screenplay formats, `WRITING_MODES` is
`bound | cards`, and `CADENCE_PROJECT_TYPE` is the literal `'screenplay'`.

Screenplay mode ships, has 277 passing tests, and must not regress.

Three options were considered:

1. **Generalise the screenplay model** so `ScriptDocument` serves both.
2. **Add Novel as a parallel domain** under a project-type discriminator.
3. **Build Novel as a separate application.**

## Decision

Option 2. Novel mode is a parallel domain under `src/lib/novel/`, selected by a
`projectType: 'screenplay' | 'novel'` discriminator on `Project`.

`src/lib/screenplay/` is frozen with respect to Novel work: Novel does not import
from it and does not modify it.

## Rationale

Option 1 fails on structure. A screenplay is a flat, position-ordered element
array where scenes are _derived_ by scanning for headings. A novel is a nested
hierarchy of parts, chapters, and scenes, where each scene owns a rich-text
document. Forcing one model to serve both would mean either loading a novel's
entire prose into one flat array — the exact 392 ms derivation problem measured
in the audit — or weakening `scriptDocumentSchema`'s invariants, which are what
make screenplay data trustworthy.

Option 3 discards everything worth keeping: the Dexie layer, the `.cadence`
archive with its zip-bomb defences, the UI component library, the design tokens,
the test infrastructure, and `EditorSession`'s data-safety discipline.

Option 2 shares infrastructure and separates domains. A change to screenplay
pagination cannot break a novel. A change to novel chapter ordering cannot break
a screenplay.

## Consequences

**Positive**

- Screenplay mode is protected by construction, not by care.
- Each domain's invariants stay tight and meaningful.
- Shared infrastructure (`util/`, `components/ui/`, Dexie, styles, tokens) is
  genuinely shared.

**Negative**

- Some concepts appear twice — "scene" means different things in each domain,
  and both need word counting. This is accepted: they are genuinely different
  things, and a premature shared abstraction would couple two products.
- Cross-cutting changes (a new export format, a save-state change) must be made
  in two places. Acceptable, and made explicit by the ownership map in
  [NOVEL_ARCHITECTURE.md §5](../NOVEL_ARCHITECTURE.md).

**Required work**

- `projectType` on `Project`, with a Dexie v5 backfill to `'screenplay'`.
- `CADENCE_PROJECT_TYPE` becomes a union; existing screenplay archives must
  continue to import byte-identically.
- A Screenplay regression suite lands **before** any Novel feature.
