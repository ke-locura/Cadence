# ADR-002: Separate Writing Workspaces by Mode

Part of the product-flow rebuild series (`ADR-001` through `ADR-003`). Agrees
with, and does not supersede, the Novel domain series `0001` through `0006`.

## Status

Proposed. Phase 0 output. No workspace, module, or schema was created.

## Context

Cadence supports exactly one writing type today. Verified:

- `PROJECT_FORMATS` in `src/lib/project/types.ts` is `blank`, `feature`,
  `tv_episode`, `short_film`. All four are screenplay subtypes, and the file
  states in a comment that Cadence is a screenplay-only product.
- `WRITING_MODES` is `bound` and `cards`. Both render the same `ScriptDocument`.
  This is a view toggle, not a format choice.
- **`src/lib/novel/` does not exist.** Verified by directory listing. There are
  no novel schemas, services, stores, editors, or persistence modules.
- No third writing type exists or is approved. See ADR-004.
- No audio-to-script, translation, or paragraph-conversion feature exists.
  `scriptDocumentSchema` carries `language` and `direction` fields and there is
  an `rtlDocument` fixture, but no translation feature is built on them.

The screenplay document is a flat, position-ordered array of typed elements.
Scenes are not stored: `deriveScenes()` derives them by scanning for
`scene_heading` elements. `scriptDocumentSchema` enforces its invariants in a
`superRefine`: unique element ids, unique positions, scene-id integrity.

## Decision

Each writing type gets its own domain module, its own document schema, and its
own workspace routes. They share infrastructure, not schemas.

Shared:

- Project metadata, identity, and timestamps.
- The workspace shell, project navigation, and back navigation.
- Save-state vocabulary and the autosave contract.
- Snapshot and revision mechanics.
- The export shell: format selection, validation display, progress, download.
- The `.cadence` archive container.
- The Tiptap and ProseMirror editor **infrastructure**: editor lifecycle,
  `@tiptap/pm/history`, selection reporting, keyboard plumbing, paste handling.

Format-specific, never unified:

- Screenplay: element types, scene derivation, page-based pagination, dialogue
  and dual-dialogue rules, Fountain and FDX serialisation.
- Novel: parts, chapters, scenes, per-scene prose documents, word-count
  progress, DOCX and EPUB assembly.

Screenplay and Novel are the only two writing types Cadence supports. See
ADR-004.

## Alternatives Considered

**One universal document schema for all writing types.** Rejected, and the
repository provides the evidence. `scriptDocumentSchema`'s `superRefine`
guarantees are what make screenplay data trustworthy, and none of them are
meaningful for prose. A shared schema would have to drop or weaken them,
degrading a shipping product to serve one that does not exist yet. The shapes
also differ fundamentally: screenplay is a flat derived-scene array, a novel is a
nested hierarchy where each scene owns a document.

**One editor with a mode flag.** Rejected. The screenplay ProseMirror schema is
`doc > screenplayBlock+` with no marks, because a screenplay has no bold or
italic in its semantic model. Prose needs paragraphs, emphasis, headings, and
block quotes. A mode flag would make a screenplay document capable of
representing states the screenplay domain considers invalid.

**A second editor framework for prose.** Rejected. Tiptap 3 and ProseMirror are
already installed and already run a fully custom schema. Running a second schema
on the same engine is ordinary ProseMirror use, not a workaround. This matches
ADR `0003` in the Novel series.

**Extend `src/lib/screenplay/` to cover novels.** Rejected. It would couple two
products so that a screenplay change could break novels, and it contradicts the
freeze recorded in `docs/NOVEL_AUDIT.md` section 6.

## Consequences

Positive:

- Screenplay invariants stay tight and keep their meaning.
- Each type can evolve without regression risk to the others.
- The five-primary-destination constraint is satisfiable per type, because each
  type defines its own sections.
- Shared infrastructure is genuinely shared, so autosave, snapshots and the
  export shell are written once.

Negative:

- Some concepts appear more than once. "Scene" means different things in
  screenplay and novel, and both need word counting. Accepted: they are
  different things, and a premature shared abstraction would couple two
  products.
- Cross-cutting changes must be applied per type. Mitigated by the ownership map
  in `WORKSPACE_ARCHITECTURE.md` section 4.
- `src/lib/workspace/schema.ts` currently imports `deriveScenes` and
  `CARD_STATUSES` from `$lib/screenplay`. That coupling must be removed before
  the workspace record can describe anything other than a screenplay. It is a
  prerequisite, not a cleanup.

## Migration Notes

**The novel architecture must be created, not connected.** This is the single
most important statement in this ADR. `src/lib/novel/` does not exist. There is
no novel schema to import, no repository to wire, no editor to mount, and no
test to extend. Any phase plan that says "connect the existing novel modules" is
describing something that is not in the repository.

Creating novel support means, at minimum:

1. A domain module with Zod schemas for project, chapter, scene, and prose.
2. New Dexie tables and a version bump.
3. A second ProseMirror schema plus its projection to and from the canonical
   model.
4. Export paths that consume the canonical model rather than the DOM.
5. A test suite covering all of the above.

Design proposals for this work already exist in `docs/NOVEL_ARCHITECTURE.md` and
ADRs `0001` through `0006`. They are proposals. No code implements them, and the
measurement that ADR `0002` was made conditional on has not been run.

No further writing type is approved. Per ADR-004, adding one requires explicit
product approval and the workspace that makes it real, and it must not appear in
production navigation until it exists, per the dead-control policy.

## Test Impact

- No existing test changes. Screenplay tests stay where they are and keep
  passing: 320 tests across 42 files at this commit.
- New per-type test suites are additive.
- A navigation-registry test should assert that every rendered primary
  destination resolves to a real route with content, so an unimplemented writing
  type can never be shown as available.
- The node and browser Vitest split in `vite.config.ts` is reused: pure domain
  logic in the node project, anything touching IndexedDB or the DOM in the
  browser project.
