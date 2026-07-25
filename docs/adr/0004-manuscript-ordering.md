# ADR-0004: Sparse integer ordering with explicit renumbering

Status: proposed
Date: 2026-07-25

## Context

Chapters and scenes are ordered, are reorderable by drag and drop, and must
satisfy the brief's rule that reordering a scene changes its structural order
without rewriting its prose.

ADR-0002 already guarantees prose is untouched, since prose lives in a separate
row. The remaining question is how `order` is represented so a drag writes as
few rows as possible.

Candidates:

1. Dense integers, meaning 0, 1, 2 and so on, where a move rewrites every
   subsequent row.
2. Fractional or floating point, where a move writes one row, but repeated
   midpoint insertion exhausts float precision after roughly 50 inserts in one
   gap, and the failure is silent and corrupting.
3. Fractional indexing with string keys, in the LexoRank style, which is one
   row per move and unbounded, but produces keys that grow without limit and
   are hard to read, sort correctly across locales, and debug.
4. Sparse integers with gaps and explicit renumbering.

## Decision

Option 4. `order` is an integer. New items are spaced 1000 apart. Inserting
between two neighbours takes the midpoint. When a gap is exhausted, a single
explicit renumbering pass rewrites that chapter's scenes back to even spacing.

## Rationale

Sparse integers give the common case of one row written per drag, with none of
the silent precision failure that fractional ordering carries. A gap of 1000
permits roughly ten successive midpoint insertions at the same point before
renumbering, which is far beyond normal use, and renumbering a single chapter
is a bounded write over a handful of rows.

The critical property over floats is that exhaustion is detectable and
recoverable, because comparing whether the gap between neighbours has closed is
an exact integer test. Float precision loss is neither detectable nor
recoverable.

String keys were rejected on ergonomics. They make every debugging session,
test fixture, and database inspection harder, in exchange for avoiding a
renumbering pass that is cheap and rare at novel scale. LexoRank earns its
complexity in multi-user real-time collaboration, and Cadence is local-first
and single-writer.

## Consequences

Positive:

- A drag writes one row.
- Order is readable in tests and in the database.
- Exhaustion is exactly detectable, and renumbering is deterministic.
- Ordering logic is pure, in `domain/ordering.ts`, and unit-testable without a
  database.

Negative:

- Renumbering occasionally writes a whole chapter's scenes. This is bounded and
  rare.
- Renumbering must be transactional, because a partial renumber would produce
  duplicate `order` values. It runs in one Dexie transaction and is tested for
  interruption.

Invariants to test:

- `order` is unique within a parent.
- Reordering never changes any `proseDocumentId` or any prose row's
  `updatedAt`.
- Renumbering preserves the exact visible sequence.
- An interrupted renumber leaves the previous ordering wholly intact.
