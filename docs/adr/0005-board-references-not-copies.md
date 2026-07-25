# ADR-0005: Board nodes reference canonical entities and never copy content

Status: proposed
Date: 2026-07-25

## Context

The Plan area provides a Milanote-inspired freeform board holding scene cards,
chapter cards, character cards, location cards, research cards, notes, images,
links, checklists, and groups.

The obvious implementation, where a board node holds its own `title`, `text`,
and `imageUrl`, is what makes visual planning tools drift out of sync with the
work. A character renamed in the story bible still shows the old name on three
boards.

The brief is explicit that every linked card should reference a canonical
entity rather than copy its data, and lists duplicate information stored in
several places as a Milanote idea to reject.

## Decision

A board node stores presentation only:

```text
BoardNode {
  id, boardId,
  x, y, width, height, z,
  style,                              colour, collapsed, display variant
  ref: | { kind: 'scene',     sceneId }
       | { kind: 'chapter',   chapterId }
       | { kind: 'entry',     entryId }      story bible
       | { kind: 'research',  researchId }
       | { kind: 'board',     boardId }      nested board
       | { kind: 'note',      text }         scratch, owns its content
       | { kind: 'image',     assetId }
       | { kind: 'link',      url, title }
       | { kind: 'checklist', items }
}
```

Every `ref` except `note`, `link`, and `checklist` is a pointer, and the card
renders by resolving the pointer against the canonical entity at read time.

`note`, `link`, and `checklist` own their content because they have no
canonical entity behind them: they are board-native content. This is the
deliberate exception, and it is bounded to these three kinds.

## Rationale

Renaming a character in the story bible updates every card on every board,
because there is only one name. There is no sync step, no staleness, and no
reconciliation code, so the problem is removed rather than managed.

Position, size, and colour genuinely are board-local, because the same scene
may sit in two different places on two different boards, and that is correct.

## Consequences

Positive:

- One source of truth for entity content.
- No board-to-entity synchronisation logic to write, test, or debug.
- Deleting an entity is a single decision with visible consequences, rather
  than leaving copies scattered across boards.

Negative:

- Rendering a board requires resolving refs, so the board view must load the
  referenced entities. This is bounded by what is on the board, and the entity
  tables are small relative to prose.
- Dangling refs are possible when an entity is deleted. This is handled
  explicitly: deletion moves the entity to trash and warns which boards
  reference it, and a node whose target is missing renders as a visible missing
  reference placeholder that can be removed or restored. It is never silently
  dropped, because silently removing a card would destroy the writer's spatial
  arrangement.

Invariants to test:

- Renaming a story bible entry changes what every referencing card renders.
- Moving a card writes only board metadata, and touches no canonical entity
  row.
- Deleting an entity leaves a resolvable placeholder rather than a crash or a
  silent removal.
- Restoring an entity from trash restores its cards to their original
  positions.
