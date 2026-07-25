# ADR-0002: The manuscript is stored one document per scene

**Status:** Proposed
**Date:** 2026-07-25

## Context

The brief requires a novel of 120,000 words, 100 chapters, and 300 scenes to stay
responsive, and explicitly forbids rendering the whole book as one uncontrolled
DOM document.

The audit measured the existing screenplay pipeline on a 122-page fixture:

```
scene/outline/location/statistics derivation: 392.98 ms
```

In `EditorSession` these derivations are `$derived` over `this.document`, which
is reassigned on **every keystroke**. Screenplay survives this because Svelte's
`$derived` is lazy — the cost is only paid when a panel reads the value — and
because screenplays are script-sized. A 120k-word novel is roughly four times the
fixture. Any Novel panel that reads a whole-book derivation while the writer
types would stall typing for over a second.

## Decision

Manuscript prose is stored as **one `ProseDocument` row per scene**.

`Scene` holds structure and planning metadata plus a `proseDocumentId` reference
and a denormalised `wordCount`. It does not hold prose.

One ProseMirror editor instance is mounted at a time, bound to one scene.

## Rationale

Scene is the right boundary. It is the unit the writer already thinks in, the
unit the outline and board manipulate, and the unit small enough that reparsing
and re-deriving it is imperceptible. Chapter would be 3–5× larger for no
structural gain; paragraph would make ordering and selection needlessly complex.

The split also makes three other requirements fall out for free:

- **Reordering never rewrites prose.** It writes an `order` integer.
- **Snapshots are cheap**, so they can be frequent.
- **Planning and prose are structurally separated**, satisfying the brief's rule
  that planning must guide writing without replacing it.

`wordCount` is denormalised onto `Scene` because the outline, progress view, and
chapter totals all need it, and recomputing it from prose would reintroduce the
whole-book cost. It has exactly one writer: `domain/word-count.ts`, called when
prose is saved.

## Consequences

**Positive**

- Editing cost is proportional to one scene, independent of book length.
- No 120k-word DOM.
- Cheap per-scene snapshots and per-scene restore.

**Negative**

- Whole-book operations must explicitly gather scenes. Search, whole-book word
  count, and export each need a deliberate gather step. Accepted: these are
  occasional actions, unlike typing.
- Cross-scene undo does not work by default. Undo is per-scene, which matches
  writer expectation, but "undo the reorder I just did" must be handled by the
  application layer rather than ProseMirror history.
- Continuous reading across a chapter requires mounting the current scene as
  editable and rendering neighbours as static prose.
- `wordCount` can drift if anything writes prose without going through the
  session. Enforced by single ownership and asserted by the stress test.

## Alternatives rejected

- **One flat element array for the whole novel** (the screenplay shape) —
  the 392 ms problem, four times over.
- **Embedding prose in the `Scene` row** — every planning edit would rewrite
  prose bytes, and every outline query would load the entire manuscript.
- **Chapter-level documents** — 3–5× larger edit unit with no benefit; a long
  chapter would still stutter.
