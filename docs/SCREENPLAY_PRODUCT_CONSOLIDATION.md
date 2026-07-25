# Screenplay Product Consolidation

Status: implemented and verified against the automated acceptance journey.

This is a controlled consolidation of the existing local-first application. It
does not replace Cadence's screenplay engine or introduce a second screenplay
model.

## 1. Verified audit findings

### Product surface

- The dashboard, empty states, project cards, `/new` route, and creation dialog
  are already worded for screenplays.
- Project creation asks for a title, optional author, and either Direct Bound
  Script or Scene Cards. Both choices already create the same blank
  `ScriptDocument` and store the choice on the project.
- The active format enum and templates contain only screenplay subtypes:
  `blank`, `feature`, `tv_episode`, and `short_film`.
- No novel, storybook, stage-play, article, poetry, chapter, manuscript, or EPUB
  route exists. Legacy `/demo` and `/demo/playwright` starter routes are still
  directly accessible and must be removed with their demo test.
- The stock Svelte starter README is unfinished product documentation and must
  be replaced.
- The dashboard describes a blank screenplay as a feature, and its metadata
  promises translation even though translation is not implemented.

The Scene Card creation choice is currently incomplete: the selected value is
stored, but `WorkspaceShell` always mounts the Bound Script editor and
`WorkspaceState` never reads or persists the choice.

### Canonical screenplay and editor

The canonical screenplay is the Zod-validated `ScriptDocument` in
`src/lib/screenplay/schemas.ts`:

```text
IndexedDB documents row
  `-- ScriptDocument.elements[]                 canonical screenplay
       |-- Bound Script editor                  Tiptap projection
       |-- Scene Card editor                    active range projection
       |-- outline/characters/locations/stats   derived projections
       `-- pagination/PDF/Fountain/FDX           canonical consumers
```

- `elements[]` is the only ordered content source.
- Scenes are contiguous ranges beginning at scene-heading boundaries and are
  derived by `deriveScenes()`; the unused `Scene` schema is not a second store.
- Characters and locations are derived from cues and headings.
- `EditorSession` owns the open canonical document, autosave, recovery
  snapshots, writing sessions, imports, exports, and derived panels.
- Pagination, preview, editor geometry, and PDF already share the Letter layout
  constants. Smart Enter/Tab, autocomplete, undo/redo, fixed screenplay
  columns, MORE/CONT'D, Fountain, FDX, Unicode PDF, and comments already work
  and must remain intact.

Scene Cards edit outline metadata only. Bound Script is the only interface that
edits screenplay body blocks.

### Persistence and compatibility

- Dexie v2 stores projects, documents, snapshots, sessions, project notes, and
  comments. Workspace state is currently memory-only.
- Autosave is debounced by 800 ms and can recover a missing/corrupt canonical
  document from snapshots.
- `beforeunload` async persistence is best effort; `pagehide` and visibility
  flushes should supplement it without promising impossible last-keystroke
  guarantees.
- The active project schema has already removed legacy formats. A raw IndexedDB
  row containing `novel`, `storybook`, `stage_play`, or `general_writing` now
  makes strict parsing fail. Legacy records must be handled deterministically
  without deleting their data or hiding valid screenplay projects.
- Same-route navigation can reuse stale workspace state unless the previous
  session is disposed and the workspace shell is keyed by project ID.

### Import/export

- Fountain, FDX, plain text, JSON document backup, preview, and PDF are real
  implementations.
- The current JSON “Cadence Backup” contains only `ScriptDocument`; it is not a
  portable editable project and will be replaced by `.cadence`.
- Existing screenplay imports replace the open document after parsing but have
  no top-level byte limit, metadata preview, project-level transaction, or
  copy/replace workflow.
- No ZIP library, archive schema, migration registry, or archive security layer
  exists.
- FDX rejects DTD/entity declarations, but large interchange inputs still need
  byte limits. Heavy PDF/archive paths should be loaded on demand.

### Existing test baseline

Before consolidation work, the repository passes:

- Svelte/TypeScript diagnostics: 0 errors and 0 warnings
- Vitest: 25 files, 157 tests

The existing browser suite strongly covers Bound Script, but its dialog name is
out of date and it has no Scene Card, workspace, or native-project coverage.
The current long fixtures cover 101 pages and 36 scenes/12 characters, not the
required combined 120-page/80-scene/30-character workload.

## 2. Compatibility decisions

1. `ScriptDocument.elements[]` remains the only screenplay content model.
2. Bound Script edits screenplay elements. Scene Cards edit outline metadata on
   the linked heading. Both use the same stable scene ID, with no conversion,
   persisted card document, or parallel scene graph.
3. Existing screenplay projects missing new fields open in Bound Script with
   safe defaults.
4. Legacy non-screenplay project rows remain in IndexedDB but are quarantined
   from the active screenplay dashboard instead of causing all project loading
   to fail. Their data is not deleted or silently converted.
5. Existing scene `status` (`draft | complete | removed`) keeps its production
   meaning. Additive `cardStatus` (`idea | draft | revised | complete`) tracks
   the Scene Card workflow and defaults safely for old headings.
6. What Happens reuses heading `summary`. Key Takeaways, card notes, and planned
   characters are outline-only heading metadata and never export as screenplay
   text.
7. Draft Scene is always manual. It creates a read-only preview, then appends
   validated Fountain body blocks to the linked Bound Script scene only after
   explicit insertion and a recovery snapshot.
8. Scene operations work on sorted heading-boundary ranges. They preserve
   preamble/title material, remap every owned identity when duplicating, and
   retain original IDs in a recent-delete tombstone so restore can reconnect
   comments.
9. ProseMirror history remains local to the mounted editor. Structural card
   actions receive explicit inverse/recovery behavior; cross-view undo is not
   claimed unless backed by session-level history.

## 3. Workspace architecture

Add a Dexie v3 `workspaces` table containing only resumable state:

```ts
interface WorkspaceRecord {
	projectId: string;
	schemaVersion: 1;
	writingMode: 'bound' | 'cards';
	activeSceneId: string | null;
	activeElementId: string | null;
	cursorOffset: number;
	zoom: number;
	inspectorOpen: boolean;
	activeView:
		'script' | 'outline' | 'characters' | 'locations' | 'notes' | 'history' | 'statistics';
	cardSegments: Record<string, string[]>;
	cardStatusFilter: 'idea' | 'draft' | 'revised' | 'complete' | null;
	collapsedSceneIds: string[];
	updatedAt: string;
}
```

The creation choice initializes the record. `Project.writingMode` is retained
for backward compatibility and dashboard metadata, while workspace state is
the resumable UI authority; mode changes update both atomically where
practical. Invalid scene, element, segment, and cursor references are clamped
or discarded, never allowed to crash the editor.

Do not persist dialogs, open menus, hover state, animation state, drag state, or
temporary focus state.

## 4. Scene Card implementation plan

- Keep pure `scene-ops.ts` helpers for scene ranges, add before/after, reorder,
  delete/restore, and append-only draft insertion.
- Mount no screenplay editor inside Scene Cards. Keep What Happens visible and
  the remaining outline metadata collapsed by default.
- Provide heading fields, planned characters, What Happens, Key Takeaways,
  card notes, status, Finish Scene, Draft Scene, next/before/after, move,
  outline-only duplicate, delete/restore, filters, collapse-completed, progress,
  and a Bound Script switch.
- Validate a prepared Fountain scene before preview. Preserve the exact
  slugline, reject unknown character cues and unsupported blocks, and keep
  continuity questions outside the screenplay document.
- Existing nonempty material before the first heading appears as opening
  material; it is never hidden or dropped. A new blank card project inserts its
  first heading before the blank starter action.

## 5. Native `.cadence` v1 archive

MIME type: `application/x-cadence-project`.

Use `fflate`, loaded dynamically. The v1 archive has an exact allowlist:

```text
manifest.json
screenplay.json
entities.json
workspace.json
history.json
```

There are no binary project assets in the current product, so v1 requires
`manifest.assets: []` and rejects asset entries rather than pretending to
support data that cannot be restored.

### Manifest

```ts
{
	format: 'cadence-project';
	formatVersion: 1;
	applicationVersion: string;
	projectId: string;
	projectType: 'screenplay';
	projectFormat: ProjectFormat;
	projectStatus: ProjectStatus;
	title: string;
	author: string | null;
	createdAt: ISODateTime;
	updatedAt: ISODateTime;
	exportedAt: ISODateTime;
	assets: [];
}
```

- `screenplay.json` is exactly the canonical `ScriptDocument`.
- `entities.json` contains the project note, comments, and validated
  character/location records. Explicit screenplay references are checked on
  import. The live editor continues to derive its catalogs from the canonical
  screenplay, while archive export reconciles stored rich entity details with
  the current cues and headings.
- `workspace.json` is the safe workspace record above.
- `history.json` contains supported snapshots and writing sessions; empty
  history is valid.

Format version, application version, and IndexedDB version remain separate.
A deterministic registry starts at archive format version 1. Future archive or
screenplay schema versions are rejected until an explicit migration exists.
The source archive is never mutated.

### Import pipeline and security

1. Enforce a 32 MiB compressed-file limit.
2. Inspect the ZIP central directory before decompression.
3. Require the exact five unique lowercase entries; reject absolute/drive paths,
   backslashes, control characters, empty/`.`/`..` segments, duplicates,
   unexpected HTML/scripts, unsupported compression, and all assets in v1.
4. Enforce declared and actual output quotas: 32 entries, 96 MiB total,
   64 KiB manifest, 24 MiB screenplay, 16 MiB entities, 512 KiB workspace,
   and 64 MiB history.
5. Decode UTF-8 fatally, parse JSON independently, inspect the discriminator,
   reject wrong project type/future format, migrate in memory, then strictly
   validate all parts and references.
6. Produce an immutable preview with title, author, project type, last modified,
   format version, scene count, and asset count.
7. Import as Copy by default with a global ID map spanning the current document,
   historical snapshots, comments, note, sessions, and workspace anchors.
8. Replace Existing requires explicit confirmation and a real local target.
9. Revalidate transformed data and commit every related store in one Dexie
   transaction. A failure leaves the database unchanged.
10. Restore the saved mode and closest valid scene/cursor only after commit.

Archive limits also cap 100,000 screenplay elements, 200 snapshots, 10,000
sessions, and 20,000 comments. Interchange inputs receive a 24 MiB limit.

## 6. Delivery phases

1. Repair compatibility boundaries and metadata round trips; remove demo
   routes and stale/general product copy.
2. Add workspace schema/repository/persistence and mode switching.
3. Add pure scene operations and tests.
4. Add the focused Scene Card interface over the canonical document.
5. Add secure archive schemas, inspection, migrations, remapping, atomic service,
   preview, dashboard open, and grouped File menu.
6. Add progress details, lifecycle flushes, long fixtures, and failure messages.
7. Run TypeScript/Svelte checks, formatting/lint, unit/integration tests,
   production build, Playwright, and the full in-app browser smoke journey.

## 7. Verification targets

- Only screenplay creation and screenplay terminology remain visible.
- Bound Script and Scene Cards edit one stored `ScriptDocument` in both
  directions and preserve scene order.
- Extra cards remain one scene; splits happen only through confirmation.
- Autosave restores content, mode, active scene, safe cursor, zoom, and sidebar.
- `.cadence` round trips project, canonical screenplay, entities, workspace, and
  history offline; malicious/corrupt/future archives fail without partial writes.
- PDF, Fountain, and FDX regressions remain green.
- A combined fixture covers at least 120 pages, 80 scenes, 30 characters,
  Unicode, RTL, and long dialogue.
- The manual flow in the brief completes with no console errors or data loss.

## 8. Known intentional limits

- v1 archives contain no binary assets because Cadence has no supported asset
  producer or consumer yet.
- Collaboration remains local/sync-ready; no network account or live multiuser
  service is introduced.
- Cross-view ProseMirror undo history is not promised; canonical content and
  explicit structural recovery are.
- Browser-close persistence is best effort under platform lifecycle limits,
  backed by debounce, page-hide flushing, and snapshots.
- Web Workers will be added only if measurements show a justified bottleneck.

## 9. Implementation and verification outcome

The delivery phases above are complete. Cadence now exposes only screenplay
creation and the Bound Script/Scene Cards views over one `ScriptDocument`.
Workspace persistence uses IndexedDB schema v4 (`workspaces` plus rich archive
`entities`), and screenplay/project autosave is atomic. Derived progress
statistics are content-triggered and debounced; cursor changes do not paginate.
PDF, FDX, and `.cadence` implementation chunks are loaded on demand.

The native archive implementation enforces the v1 allowlist and size quotas,
strict UTF-8/JSON/Zod validation, reference integrity, global copy remapping,
explicit replace confirmation, and one-transaction writes. Tests cover rich
character/location round trips, history/workspace preservation, malicious and
corrupt input, ID collisions, and rollback including the entity table.

Final automated verification on 2026-07-23:

- `npm run check`: 0 errors and 0 warnings.
- `npm run lint`: Prettier and ESLint pass.
- Vitest: 32 files, 197 tests pass.
- Production build: passes with the Node adapter.
- Playwright: 7 scenarios pass in 35.8 seconds against the production build.
  The consolidated scenario performs the complete create/write/continue/split/
  reorder/switch/edit/reload/`.cadence` delete-and-restore/PDF/Fountain/FDX
  journey and rejects console and unexpected request errors.
- Feature-length fixture: 921 elements, 80 scenes, 30 characters, 122 script
  pages, Unicode/RTL text, and a 72-line dialogue block. Latest isolated timings
  were 326.83 ms for the deliberately exhaustive derivation batch, 80.07 ms for
  pagination, 11.74 ms for editor projection, and 9.36 ms for interchange
  preparation.

The product intentionally remains local-only. Live multiuser sync and binary
assets are not represented as working features. Browser/tab-close flushing is
best effort under browser lifecycle constraints, with debounced IndexedDB
autosave, explicit Save Now, snapshots, and portable `.cadence` recovery.
