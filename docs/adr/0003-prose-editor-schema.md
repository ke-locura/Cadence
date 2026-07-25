# ADR-0003: Extend ProseMirror with a prose schema, and do not add an editor framework

Status: proposed
Date: 2026-07-25

## Context

Cadence uses Tiptap 3, through `@tiptap/core` and `@tiptap/pm`, with a fully
custom ProseMirror schema in `src/lib/screenplay/screenplay-extension.ts`:

- `ScreenplayDocument` is the `topNode`, with content `screenplayBlock+`.
- `ScreenplayBlock` is one block per element, carrying an `elementType`
  attribute.
- `ScreenplayText` and `ScreenplayHardBreak` complete the schema.
- History uses `@tiptap/pm/history`, wrapped as `undoScreenplay` and
  `redoScreenplay`.

This schema is a flat run of typed blocks with no marks, because a screenplay
has no bold or italic in its semantic model. Long-form prose needs paragraphs,
emphasis and strong marks, headings, block quotes, and scene separators.

The brief forbids introducing a second rich-text editor framework, and forbids
replacing the existing editor without explicit approval.

## Decision

Add a second ProseMirror schema, not a second editor framework.

`src/lib/novel/editor/prose-schema.ts` defines the long-form prose schema, and
`src/lib/novel/editor/prose-bridge.ts` defines its projection to and from
`ProseDocument`. Both use the Tiptap 3 and `@tiptap/pm` packages already
installed. No new dependency is added.

## Rationale

Two schemas on one engine is exactly what ProseMirror is designed for. A schema
is data describing permitted document structure, and running two of them in one
application is ordinary use rather than a workaround.

The alternative, generalising `screenplayBlock` to also carry prose marks,
would weaken the screenplay schema's guarantees to serve a product it does not
belong to, and would make a screenplay document capable of representing states
the screenplay domain considers invalid.

What is genuinely shared is the infrastructure, and that is where reuse
belongs:

- The Tiptap `Editor` lifecycle and mounting.
- `@tiptap/pm/history` wrapped as named commands.
- The projection strategy from canonical model to ProseMirror document and back.
- Selection reporting into the session.
- Keyboard shortcut infrastructure and paste sanitisation.

The brief's requirement to reuse the document model, commands, history,
selection handling, keyboard infrastructure, and serialization pipeline is
satisfied at the infrastructure level, which is the level where reuse is safe.
Sharing the schema would not be reuse; it would be coupling.

## Consequences

Positive:

- No new dependency, no second engine, and no bundle growth.
- The screenplay schema and its invariants are untouched.
- Paste handling, smart quotes, and clean plain-text paste are solved once at
  the infrastructure level and configured per schema.

Negative:

- Roughly 300 lines of new schema and bridge code that structurally resembles
  `screenplay-extension.ts` without importing it. This is intentional
  duplication of shape rather than of logic, because the two schemas describe
  different documents and will diverge further rather than converge.
- Two schemas must both be kept working when Tiptap majors upgrade. This is
  covered by each domain's own test suite.

## Notes on the existing editor's limitations for prose

Recorded here as the brief requires, since these are the reasons a new schema
is needed rather than an extension of the old one:

1. Content of `screenplayBlock+` permits only screenplay block types.
2. There is no mark support at all, so no emphasis, strong, or any inline
   formatting.
3. Element type is a block attribute driven by screenplay keyboard cycling,
   where Enter moves from action to character to dialogue, which is wrong for
   prose.
4. The flat structure has no notion of headings or block quotes.

None of these are defects. They are correct for a screenplay, and that is the
point: the screenplay schema should stay correct for screenplays.
