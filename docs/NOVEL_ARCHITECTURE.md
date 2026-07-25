# Novel Mode Proposed Architecture

Status: proposal, awaiting approval. Nothing here is implemented.
Companion documents: `NOVEL_AUDIT.md`, `NOVEL_DATA_SAFETY.md`, and `adr/`.

## 1. The one decision everything else follows from

A novel's manuscript is stored as one document per scene, not one document per
book.

The audit measured whole-document derivation at 392 ms on a 122-page
screenplay, recorded in `NOVEL_AUDIT.md` section 4.3. A 120,000-word novel is
roughly four times that. Screenplay mode survives this because its derived
values are lazy and its documents are script-sized. Novel mode cannot, because
the brief requires 120,000 words, 100 chapters, and 300 scenes to stay
responsive while typing.

Splitting at the scene boundary gives us, in one move:

- Editing cost proportional to one scene rather than the book.
- A natural ProseMirror document boundary, so no 120,000-word DOM.
- Cheap per-scene snapshots.
- Reordering that touches an index and never prose.
- Whole-book export by streaming scenes in order.

The cost is that whole-book operations such as search, word count, and export
must explicitly gather scenes. That is the right trade, because those are
deliberate and occasional actions while typing is continuous.

## 2. Layering

```text
  UI              src/routes/novel/**, src/lib/components/novel/**
                  Svelte 5 runes. Presentation and interaction only.
                     |  calls use cases, reads view models
                     v
  APPLICATION     src/lib/novel/app/**
                  NovelSession, use cases, commands, queries.
                  Owns autosave, snapshots, restore, orchestration.
                     |  depends on domain types and repository interfaces
                     v
  DOMAIN          src/lib/novel/domain/**
                  Zod schemas, invariants, pure transformations.
                  Zero imports from app, infra, or Svelte.
                     ^
                     |  implements the interfaces domain and app declare
  INFRASTRUCTURE  src/lib/novel/infra/**
                  Dexie repositories, importers, exporters, archive adapters.
```

Dependencies point inward. The UI never touches Dexie. Exporters consume the
canonical model and never read the DOM.

Proposed file layout:

```text
src/lib/novel/
  domain/
    ids.ts                stable id branded types
    project.ts            NovelProject, metadata
    manuscript.ts         Part, Chapter, Scene: structure, not prose
    prose.ts              ProseDocument, the per-scene rich text payload
    story-bible.ts        StoryBibleEntry, relations
    board.ts              Board, BoardNode, Connection
    research.ts           ResearchItem
    timeline.ts           TimelineEvent, Plotline
    publishing.ts         book structure and formatting settings
    ordering.ts           pure reorder and move functions
    word-count.ts         the one word counter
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
    prose-bridge.ts       projection between ProseMirror and ProseDocument
```

## 3. Domain model

Every entity carries a stable id. Nothing is ever identified by array index,
title, or board position.

```text
NovelProject
  id, schemaVersion, projectType: 'novel'
  title, subtitle, author, language, seriesId
  metadata, publishingSettings, goals
  createdAt, updatedAt
```

The heavy collections, meaning manuscript, boards, story bible, research,
timeline, and revisions, are not embedded in the project row. They live in
their own Dexie tables keyed by `projectId`. Embedding them would rewrite the
entire novel on every keystroke, which is precisely the failure section 1
exists to avoid.

### Manuscript: structure and prose are separate rows

```text
Chapter  { id, projectId, partId, order, title, subtitle, status,
           notes, createdAt, updatedAt }

Scene    { id, projectId, chapterId, order,
           planning fields edited on cards and in the outline:
           title, synopsis, purpose, conflict, outcome,
           viewpointCharacterId, characterIds[], locationIds[],
           timelineEventIds[], plotlineIds[], status, labels[], notes,
           a link to prose rather than the prose itself:
           proseDocumentId,
           wordCount, createdAt, updatedAt }

ProseDocument { id, projectId, sceneId, content: ProseNode, revision,
                updatedAt }
```

This split makes the brief's rule that planning must guide writing without
replacing it structural rather than merely conventional. A scene card edit
writes a `Scene` row. Typing writes a `ProseDocument` row. Reordering writes an
`order` field. No operation on planning data can ever touch prose bytes.

`wordCount` is denormalised onto `Scene` deliberately, because the outline, the
progress view, and chapter totals all need it, and recomputing it from prose
would defeat section 1. It is written by exactly one owner, named in section 5,
whenever prose is saved.

### Ordering

`order` is a sparse integer with gaps of 1000. Inserting between two scenes
picks the midpoint and touches one row. When gaps are exhausted, a single
explicit renumbering pass rewrites the chapter. Fractional and string keys were
considered and rejected in `adr/0004-manuscript-ordering.md`.

## 4. Editor

No new editor framework. Novel extends the existing Tiptap 3 and ProseMirror
foundation.

The screenplay schema is `doc > screenplayBlock+`, a flat run of typed blocks
with no marks. Prose needs paragraphs, emphasis, headings, block quotes, and
scene separators. These are different schemas, and that is correct, because
ProseMirror is designed for exactly this. What they share:

- The Tiptap `Editor` lifecycle and mounting pattern.
- `@tiptap/pm/history` wrapped as named commands.
- The projection strategy from canonical model to ProseMirror document, then
  back after editing.
- Selection reporting into the session.
- Keyboard shortcut infrastructure and paste handling.

What Novel adds is `prose-schema.ts`, a ProseMirror schema for long-form prose,
and `prose-bridge.ts`, its projection. Roughly 300 lines, mirroring the shape
of `screenplay-extension.ts` without importing it. See
`adr/0003-prose-editor-schema.md`.

One editor instance is mounted at a time, bound to one scene. Navigating scenes
swaps the document. Chapter-continuous reading is a rendering concern, solved
by mounting the current scene as editable and its neighbours as static prose.

## 5. Ownership map

One responsibility, one owner. This list is the contract.

- Project load: `app/novel-session.svelte.ts`.
- Project save and autosave: `NovelSession`, the only writer.
- Snapshot creation: `app/snapshots.ts`.
- Restore: `app/snapshots.ts`.
- Trash and recovery: `app/trash.ts`.
- Manuscript ordering: `domain/ordering.ts`, pure.
- Word counting: `domain/word-count.ts`, the only word counter.
- Story bible relations: `domain/story-bible.ts`.
- Timeline validation: `domain/timeline.ts`.
- Continuity checks: `domain/continuity.ts`, pure and advisory only.
- Board persistence: `infra/repositories/boards.ts`.
- Search: `app/search.ts`.
- Import: `infra/import/*`.
- DOCX, EPUB, PDF, Markdown, and plain text export: one file each under
  `infra/export/`.
- The `.cadence` archive: the existing `src/lib/cadence-file/` service,
  extended.
- UI state such as view, zoom, and scroll: the `workspaces` table, as today.

`NovelSession` is the Novel counterpart to `EditorSession` and deliberately
copies its data-safety discipline: a single in-flight save promise, debounced
autosave, a snapshot before any destructive operation, and abandonment of the
operation if the recovery copy cannot be written.

It does not copy the shape of `EditorSession` that keeps one document in a
`$state` field. It holds manuscript structure reactively and loads prose per
scene.

## 6. Persistence

Dexie version 5, additive only. Existing tables keep their shape and every
existing row keeps working.

```text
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

The v5 migration also backfills `projectType` of `'screenplay'` onto every
existing `projects` row. Migration safety is covered in `NOVEL_DATA_SAFETY.md`
section 3.

## 7. Information architecture

Five areas with progressive disclosure, on one route `/novel/[projectId]` with
view switching, matching the pattern Screenplay already uses successfully.

The default writing screen is a manuscript tree on the left, the writing
surface in the centre, an optional context panel on the right, and a minimal
toolbar. Everything else stays hidden until asked for.

- Write: manuscript, chapter and scene navigation, focus mode, reference panel.
- Plan: board, structured outline, plotlines, timeline.
- Story: characters, locations, objects, lore, subplots, research, relations.
- Progress: goals, word counts, status, revisions, comments.
- Publish: book structure, front and back matter, formatting, preview, export.

## 8. Visual system boundary

The manuscript editor is sacred. No shader movement behind prose, no pointer
aura over editable text, no parallax, and no animation that shifts text, caret,
selection, or scroll.

Advanced effects are confined to home, the project browser, navigation, the
command palette, planning boards, cards, modals, and view transitions. Every
effect is feature-flagged, has a `prefers-reduced-motion` fallback, has a
static fallback, and has an explicit cleanup lifecycle. Prefer CSS before
Canvas, Canvas before WebGL, and WebGL only with measured justification.

Visual modules live in `src/lib/motion/` and import nothing from
`src/lib/novel/`. The dependency is one-directional and enforced by review.

## 9. Testing strategy

- Unit, in node: ordering, word count, relations, timeline, schema parsing,
  migrations, snapshot creation, restore, export transformations, board
  references, and trash. Pure domain and fast.
- Integration, in real Chromium against real IndexedDB as the repository
  already does: editor to repository, autosave, reopen, reordering, board to
  entity synchronisation, backlinks, import, restore, and each exporter.
- End to end, in Playwright: the full journey of create, plan, write, reorder,
  close, reopen, restore, and export, plus an axe-core pass.
- Regression: a suite asserting Screenplay behaviour is unchanged before and
  after every Novel change. This lands in Phase 1, before any Novel feature.
- Stress: a deterministic fixture of at least 120,000 words, 80 chapters, 250
  scenes, 100 bible entries, 200 relations, and 100 research items, driven
  through the real persistence and export pipelines. No mocks in the final
  persistence and export tests.

## 10. Explicitly rejected designs

- One flat element array in the `ScriptDocument` style for the whole novel.
  Rejected because of 392 ms derivation multiplied by four. See section 1.
- Embedding manuscript, bible, and boards inside the project row. Rejected
  because it rewrites the novel on every keystroke.
- Reusing `src/lib/screenplay/` types for prose. Rejected because it couples
  two products, so a screenplay change would break novels. Frozen by
  `NOVEL_AUDIT.md` section 6.
- A second rich-text editor framework. Forbidden by the brief and unnecessary,
  since ProseMirror handles both schemas.
- The board as primary navigation. A novel is linear. See
  `adr/0005-board-references-not-copies.md`.
- Board nodes storing entity content. Rejected because it creates two sources
  of truth. Nodes store position and display only.
- Automatic conversion of planning notes into prose. The brief forbids it.
  Generation stays explicit, previewed, and snapshotted.
- Fractional or string ordering keys. See `adr/0004-manuscript-ordering.md`.
- Building cloud sync now. No authentication exists, half-built sync is a
  data-loss risk, and it would make local-only claims untrue.
