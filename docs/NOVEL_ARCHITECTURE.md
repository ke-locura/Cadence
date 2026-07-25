# Novel Mode — Proposed Architecture

**Status:** Proposal. Awaiting approval. Nothing here is implemented.
**Companion documents:** [NOVEL_AUDIT.md](NOVEL_AUDIT.md), [NOVEL_DATA_SAFETY.md](NOVEL_DATA_SAFETY.md), [adr/](adr/)

---

## 1. The one decision everything else follows from

**A novel's manuscript is stored as one document per scene, not one document per book.**

The audit measured whole-document derivation at 392 ms on a 122-page screenplay
([NOVEL_AUDIT.md §4.3](NOVEL_AUDIT.md)). A 120,000-word novel is roughly four
times that. Screenplay mode survives this because its derived values are lazy and
its documents are script-sized. Novel mode cannot: the brief requires 120k words,
100 chapters, and 300 scenes to stay responsive while typing.

Splitting at the scene boundary gives us, in one move:

- Editing cost proportional to **one scene**, not the book
- A natural ProseMirror document boundary (no 120k-word DOM)
- Cheap per-scene snapshots
- Reordering that touches an index, never prose
- Whole-book export by streaming scenes in order

The cost is that whole-book operations (search, word count, export) must
explicitly gather scenes. That is the right trade: those are deliberate,
occasional actions; typing is continuous.

## 2. Layering

```
  UI              src/routes/novel/**, src/lib/components/novel/**
                  Svelte 5 runes. Presentation and interaction only.
                     │  calls use cases, reads view models
                     ▼
  APPLICATION     src/lib/novel/app/**
                  NovelSession, use cases, commands, queries.
                  Owns autosave, snapshots, restore, orchestration.
                     │  depends on domain types + repository interfaces
                     ▼
  DOMAIN          src/lib/novel/domain/**
                  Zod schemas, invariants, pure transformations.
                  Zero imports from app, infra, or Svelte.
                     ▲
                     │  implements the interfaces domain/app declare
  INFRASTRUCTURE  src/lib/novel/infra/**
                  Dexie repositories, importers, exporters, archive adapters.
```

Dependencies point inward. The UI never touches Dexie. Exporters consume the
canonical model and never read the DOM.

### Proposed file layout

```
src/lib/novel/
  domain/
    ids.ts                stable-id branded types
    project.ts            NovelProject, metadata
    manuscript.ts         Part, Chapter, Scene (structure, not prose)
    prose.ts              ProseDocument — the per-scene rich-text payload
    story-bible.ts        StoryBibleEntry, relations
    board.ts              Board, BoardNode, Connection
    research.ts           ResearchItem
    timeline.ts           TimelineEvent, Plotline
    publishing.ts         book structure + formatting settings
    ordering.ts           pure reorder/move functions
    word-count.ts         the ONE word counter
    continuity.ts         structural continuity rules
  app/
    novel-session.svelte.ts   the single owner of an open novel
    autosave.ts
    snapshots.ts
    trash.ts
    search.ts
  infra/
    repositories/*.ts     Dexie adapters
    export/{docx,epub,pdf,markdown,text}.ts
    import/*.ts
  editor/
    prose-schema.ts       ProseMirror schema for long-form prose
    prose-bridge.ts       ProseMirror ↔ ProseDocument projection
```

## 3. Domain model

Every entity carries a stable id. Nothing is ever identified by array index,
title, or board position.

```ts
NovelProject
  id, schemaVersion, projectType: 'novel'
  title, subtitle, author, language, seriesId
  metadata, publishingSettings, goals
  createdAt, updatedAt
```

The heavy collections — manuscript, boards, story bible, research, timeline,
revisions — are **not** embedded in the project row. They live in their own
Dexie tables keyed by `projectId`. Embedding them would rewrite the entire novel
on every keystroke, which is precisely the failure §1 exists to avoid.

### Manuscript: structure and prose are separate rows

```ts
Chapter  { id, projectId, partId, order, title, subtitle, status,
           notes, createdAt, updatedAt }

Scene    { id, projectId, chapterId, order,
           // planning — edited on cards and in the outline
           title, synopsis, purpose, conflict, outcome,
           viewpointCharacterId, characterIds[], locationIds[],
           timelineEventIds[], plotlineIds[], status, labels[], notes,
           // link to prose, NOT the prose itself
           proseDocumentId,
           wordCount, createdAt, updatedAt }

ProseDocument { id, projectId, sceneId, content: ProseNode, revision,
                updatedAt }
```

This split is the brief's "planning must guide writing without replacing it",
made structural. A scene card edit writes a `Scene` row. Typing writes a
`ProseDocument` row. Reordering writes an `order` field. **No operation on
planning data can ever touch prose bytes.**

`wordCount` is denormalised onto `Scene` deliberately — the outline, progress
view, and chapter totals all need it, and recomputing it from prose would defeat
§1. It is written by exactly one owner (§5) whenever prose is saved.

### Ordering

`order` is a sparse integer (gaps of 1000). Inserting between two scenes picks
the midpoint and touches one row. When gaps exhaust, a single explicit
renumbering pass rewrites the chapter. Fractional/string keys were considered and
rejected in [ADR-0004](adr/0004-manuscript-ordering.md).

## 4. Editor

**No new editor framework.** Novel extends the existing TipTap 3 / ProseMirror
foundation.

Screenplay's schema is `doc > screenplayBlock+` — a flat run of typed blocks with
no marks. Prose needs paragraphs, emphasis, headings, block quotes, and scene
separators. These are different schemas, and that is correct: ProseMirror is
designed for exactly this. What they **share**:

- The TipTap `Editor` lifecycle and mounting pattern
- `@tiptap/pm/history` wrapped as named commands
- The projection strategy: canonical model → PM doc → edit → canonical model
- Selection reporting into the session
- Keyboard-shortcut infrastructure and paste handling

What Novel adds: `prose-schema.ts` (a ProseMirror schema for long-form prose) and
`prose-bridge.ts` (its projection). Roughly 300 lines, mirroring the shape of
`screenplay-extension.ts` without importing it. See
[ADR-0003](adr/0003-prose-editor-schema.md).

One editor instance is mounted at a time, bound to one scene. Navigating scenes
swaps the document. Chapter-continuous reading is a rendering concern, solved by
mounting the current scene as editable and neighbours as static prose.

## 5. Ownership map

One responsibility, one owner. This table is the contract.

| Responsibility                      | Owner                                              |
| ----------------------------------- | -------------------------------------------------- |
| Project load                        | `app/novel-session.svelte.ts`                      |
| Project save / autosave             | `NovelSession` (the only writer)                   |
| Snapshot creation                   | `app/snapshots.ts`                                 |
| Restore                             | `app/snapshots.ts`                                 |
| Trash + recovery                    | `app/trash.ts`                                     |
| Manuscript ordering                 | `domain/ordering.ts` (pure)                        |
| Word counting                       | `domain/word-count.ts` — **the only word counter** |
| Story-bible relations               | `domain/story-bible.ts`                            |
| Timeline validation                 | `domain/timeline.ts`                               |
| Continuity checks                   | `domain/continuity.ts` (pure, advisory only)       |
| Board persistence                   | `infra/repositories/boards.ts`                     |
| Search                              | `app/search.ts`                                    |
| Import                              | `infra/import/*`                                   |
| DOCX / EPUB / PDF / MD / TXT export | one file each under `infra/export/`                |
| `.cadence` archive                  | existing `src/lib/cadence-file/` service, extended |
| UI state (view, zoom, scroll)       | `workspaces` table, as today                       |

`NovelSession` is the Novel counterpart to `EditorSession` and deliberately
copies its data-safety discipline: single in-flight save promise, debounced
autosave, snapshot-before-destructive-operation, and **abandon the operation if
the recovery copy cannot be written**.

It does **not** copy `EditorSession`'s "one document in a `$state` field"
shape — it holds manuscript _structure_ reactively and loads prose per scene.

## 6. Persistence

Dexie **version 5**, additive only. Existing tables keep their shape and every
existing row keeps working.

```
novelProjects     projectId
chapters          id, projectId, [projectId+partId], order
scenes            id, projectId, chapterId, [projectId+chapterId], order
proseDocuments    id, projectId, sceneId
storyBible        id, projectId, [projectId+type], name
boards            id, projectId, parentBoardId
research          id, projectId
timeline          id, projectId
novelSnapshots    id, projectId, scope, createdAt
trash             id, projectId, deletedAt
```

The v5 migration also backfills `projectType: 'screenplay'` onto every existing
`projects` row. Migration safety is covered in
[NOVEL_DATA_SAFETY.md §3](NOVEL_DATA_SAFETY.md).

## 7. Information architecture

Five areas, progressive disclosure, one route (`/novel/[projectId]`) with
view-switching — matching the pattern Screenplay already uses successfully.

Default writing screen: manuscript tree left, writing surface centre, optional
context panel right, minimal toolbar. Everything else hidden until asked for.

| Area         | Contains                                                            |
| ------------ | ------------------------------------------------------------------- |
| **Write**    | manuscript, chapter/scene nav, focus mode, reference panel          |
| **Plan**     | board, structured outline, plotlines, timeline                      |
| **Story**    | characters, locations, objects, lore, subplots, research, relations |
| **Progress** | goals, word counts, status, revisions, comments                     |
| **Publish**  | book structure, front/back matter, formatting, preview, export      |

## 8. Visual system boundary

The manuscript editor is sacred. No shader movement behind prose, no pointer
aura over editable text, no parallax, no animation that shifts text, caret,
selection, or scroll.

Advanced effects are confined to home, project browser, navigation, command
palette, planning boards, cards, modals, and view transitions. Every effect is
feature-flagged, has a `prefers-reduced-motion` fallback, a static fallback, and
an explicit cleanup lifecycle. CSS before Canvas; Canvas before WebGL; WebGL only
with measured justification.

Visual modules live in `src/lib/motion/` and import **nothing** from
`src/lib/novel/`. The dependency is one-directional and enforced by review.

## 9. Testing strategy

- **Unit** (node) — ordering, word count, relations, timeline, schema parsing,
  migrations, snapshot creation, restore, export transformations, board
  references, trash. Pure domain, fast.
- **Integration** (real Chromium + real IndexedDB, as the repo already does) —
  editor→repository, autosave, reopen, reordering, board↔entity sync, backlinks,
  import, restore, and each exporter.
- **E2E** (Playwright) — the full create→plan→write→reorder→close→reopen→
  restore→export journey, plus an axe-core pass.
- **Regression** — a suite asserting Screenplay behaviour is byte-identical
  before and after every Novel change. This lands in Phase 1, before any Novel
  feature.
- **Stress** — a deterministic fixture (≥120k words, ≥80 chapters, ≥250 scenes,
  ≥100 bible entries, ≥200 relations, ≥100 research items) driven through the
  **real** persistence and export pipelines. No mocks in the final persistence
  and export tests.

## 10. Explicitly rejected designs

| Rejected                                                          | Reason                                                                                                       |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| One `ScriptDocument`-style flat element array for the whole novel | 392 ms derivation × 4. §1.                                                                                   |
| Embedding manuscript/bible/boards inside the project row          | Rewrites the novel on every keystroke.                                                                       |
| Reusing `src/lib/screenplay/` types for prose                     | Couples two products; a screenplay change would break novels. Frozen by [NOVEL_AUDIT.md §6](NOVEL_AUDIT.md). |
| A second rich-text editor framework                               | Forbidden by the brief and unnecessary — ProseMirror handles both schemas.                                   |
| Board as the primary navigation                                   | A novel is linear. [ADR-0005](adr/0005-board-references-not-copies.md).                                      |
| Board nodes storing entity content                                | Two sources of truth. Nodes store position and display only.                                                 |
| Automatic planning-notes → prose conversion                       | The brief forbids it. Generation is explicit, previewed, and snapshotted.                                    |
| Fractional or string ordering keys                                | [ADR-0004](adr/0004-manuscript-ordering.md).                                                                 |
| Building cloud sync now                                           | No auth exists. Half-built sync is a data-loss risk and would make local-only claims untrue.                 |
