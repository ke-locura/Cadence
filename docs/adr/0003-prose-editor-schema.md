# ADR-0003: Extend ProseMirror with a prose schema; do not add an editor framework

**Status:** Proposed
**Date:** 2026-07-25

## Context

Cadence uses TipTap 3 (`@tiptap/core`, `@tiptap/pm`) with a fully custom
ProseMirror schema in `src/lib/screenplay/screenplay-extension.ts`:

- `ScreenplayDocument` — `topNode`, content `screenplayBlock+`
- `ScreenplayBlock` — one block per element, carrying an `elementType` attribute
- `ScreenplayText`, `ScreenplayHardBreak`
- History via `@tiptap/pm/history`, wrapped as `undoScreenplay` / `redoScreenplay`

This schema is a flat run of typed blocks with **no marks** — a screenplay has no
bold or italic in its semantic model. Long-form prose needs paragraphs, emphasis
and strong marks, headings, block quotes, and scene separators.

The brief forbids introducing a second rich-text editor framework, and forbids
replacing the existing editor without explicit approval.

## Decision

Add a **second ProseMirror schema**, not a second editor framework.

`src/lib/novel/editor/prose-schema.ts` defines the long-form prose schema.
`src/lib/novel/editor/prose-bridge.ts` defines its projection to and from
`ProseDocument`. Both use the TipTap 3 and `@tiptap/pm` packages already
installed. No new dependency.

## Rationale

Two schemas on one engine is exactly what ProseMirror is designed for. A schema
is data describing permitted document structure; running two of them in one
application is ordinary use, not a workaround.

The alternative — generalising `screenplayBlock` to also carry prose marks —
would weaken the screenplay schema's guarantees to serve a product it does not
belong to, and would make a screenplay document capable of representing states
the screenplay domain considers invalid.

What is genuinely shared is the _infrastructure_, and that is where reuse
belongs:

- TipTap `Editor` lifecycle and mounting
- `@tiptap/pm/history` wrapped as named commands
- The projection strategy: canonical model → PM doc → edit → canonical model
- Selection reporting into the session
- Keyboard-shortcut infrastructure and paste sanitisation

The brief's requirement to reuse "document model, commands, history, selection
handling, keyboard infrastructure, and serialization pipeline" is satisfied at
the infrastructure level, which is the level where reuse is safe. Sharing the
_schema_ would not be reuse; it would be coupling.

## Consequences

**Positive**

- No new dependency, no second engine, no bundle growth.
- Screenplay's schema and its invariants are untouched.
- Paste handling, smart quotes, and clean plain-text paste are solved once at the
  infrastructure level and configured per schema.

**Negative**

- Roughly 300 lines of new schema and bridge code that structurally resembles
  `screenplay-extension.ts` without importing it. This is intentional
  duplication of _shape_, not of logic — the two schemas describe different
  documents and will diverge further, not converge.
- Two schemas must both be kept working when TipTap majors upgrade. Covered by
  each domain's own test suite.

## Notes on the existing editor's limitations for prose

Recorded here as the brief requires, since these are the reasons a new schema is
needed rather than an extension of the old one:

1. `content: 'screenplayBlock+'` permits only screenplay block types.
2. No mark support at all — no emphasis, strong, or any inline formatting.
3. Element type is a _block attribute_ driven by screenplay keyboard cycling
   (Enter moves action → character → dialogue), which is wrong for prose.
4. The flat structure has no notion of headings or block quotes.

None of these are defects. They are correct for a screenplay, and that is the
point: the screenplay schema should stay correct for screenplays.
