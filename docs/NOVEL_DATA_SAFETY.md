# Novel Mode Data Safety

Status: proposal, awaiting approval. Nothing here is implemented.

The writer's manuscript is sacred. This document states the guarantees Novel
mode must make, the mechanisms that deliver them, and the tests that prove it.

## 1. Inherited principles

Screenplay mode's `EditorSession` already implements the discipline this
document formalises, and it is better than most commercial products. Novel mode
inherits it rather than reinventing it:

1. Never claim a save that has not committed. `saveStatus` only becomes `saved`
   after the IndexedDB transaction resolves.
2. Snapshot before any destructive operation, and abandon the operation if the
   snapshot fails. `importInterchange` already returns an explicit failure
   saying the recovery snapshot could not be saved and the screenplay is
   unchanged, rather than proceeding.
3. Roll back in memory when a save fails. `insertSceneDraftPreview` restores the
   previous document, resets the word baseline, and forces an editor reload.
4. Keep a single in-flight save: one promise, with a re-entrant tail call when a
   change arrives mid-save, so writes never interleave.
5. Make disposal wait for the in-flight write, so a late `put()` can never
   resurrect a deleted project.

These five rules are non-negotiable in Novel mode.

## 2. Autosave states

The brief requires seven explicit states. Screenplay currently has four:
`unsaved`, `saving`, `saved`, and `error`.

```text
type SaveState =
  | 'clean'       no unsaved changes
  | 'dirty'       edits pending, save scheduled
  | 'saving'      transaction in flight
  | 'saved'       transaction committed, set only after commit
  | 'failed'      write failed, changes retained in memory
  | 'recovering'  reading a last-known-good copy after corruption
  | 'conflicted'  reserved, only reachable if cloud sync ships
```

`clean` and `saved` are distinguished so the UI can say "no changes" on open
without implying a write just happened.

`conflicted` is defined but unreachable today, because there is no cloud sync,
as recorded in `NOVEL_AUDIT.md` section 4.4. It is declared so the state
machine does not need reshaping later, and it must not be surfaced in the UI
until sync exists.

Screenplay's four states will be widened to this union in Phase 1 as a
mechanical, behaviour-preserving change, so both modes share one vocabulary.

## 3. Migration safety

Dexie goes to version 5, additively, with two changes: new Novel tables, which
are empty on upgrade and therefore zero risk, and a backfill of `projectType`
of `'screenplay'` onto every existing `projects` row.

The rules are:

- No destructive migration ever runs without preserving the prior
  representation. Before the v5 upgrade writes anything, it exports the current
  `projects` table to a `migrationBackups` row keyed by schema version.
- Migrations are idempotent, so re-running produces the same result.
- An interrupted migration must leave the database either wholly at v4 or
  wholly at v5, never in between. Dexie's upgrade transaction provides this,
  and the test suite must prove it by aborting mid-upgrade.
- Reading a row whose `schemaVersion` is newer than the running app is a
  refusal, not a guess. The project opens read-only with a clear message,
  because silently down-converting risks discarding fields the newer version
  wrote.

## 4. Snapshot strategy

Screenplay snapshots store the whole document every 40 revisions. For a
120,000-word novel this is expensive in both storage and time.

Two candidates were considered, both viable. The first is per-scene snapshots,
which are cheap and frequent and match the per-scene document boundary, but
make whole-book restore a multi-row transaction that must be all or nothing.
The second is whole-book snapshots at a longer interval plus per-scene
snapshots on demand, which simplifies restore but produces larger writes and
coarser recovery granularity.

The recommendation is per-scene snapshots with a manifest. A snapshot row
records the scope, being `scene`, `chapter`, or `project`, and a project-scope
snapshot stores a manifest of the scene snapshot ids that compose it. Restore
runs as one Dexie transaction over the manifest, and if any row is missing the
restore is refused rather than partially applied.

This is flagged in `NOVEL_AUDIT.md` section 8 as needing an explicit decision,
because it is the largest irreversible design choice in the plan.

### Revision record

Every revision carries what the brief requires:

```text
{ id, projectId, parentRevisionId, scope, createdAt,
  trigger:  'manual' | 'import' | 'destructive-edit' | 'migration'
          | 'restore' | 'pre-export' | 'pre-generated-draft',
  summary, contentHash, schemaVersion, data }
```

`contentHash` is computed over the canonical serialisation, so corruption is
detectable and a restore can verify it produced what it intended.

Revisions are persisted rather than held in memory only, and the metadata log
is append-only. Deleting a revision is an explicit, confirmed user action and is
never treated optimistically.

Snapshots are created for manual saves, major imports, large destructive edits,
project migration, restores, pre-export transformations, and before an accepted
generated draft.

## 5. Trash and recovery

Deleting a chapter or scene moves it to a `trash` table with its full payload,
its parent references, and its `order`, so restoring returns it to its original
position rather than the end. Permanent deletion is a separate, confirmed
action.

Deleting a story bible entry that is referenced by scenes shows what will break
before the deletion, listing the referring scenes. References are never
silently nulled.

## 6. Corruption handling

- Every read from IndexedDB is parsed with Zod at the boundary, so a parse
  failure is a detected corruption rather than a crash.
- On corruption, enter `recovering`, load the most recent snapshot that both
  parses and matches its `contentHash`, then tell the writer plainly what was
  recovered and what was lost. Screenplay already does a version of this,
  reporting that it recovered the latest valid local copy.
- Never silently substitute an empty document for a corrupt one.

## 7. Import and export validation

Import reuses the `.cadence` defences already built and proven in
`src/lib/cadence-file/`: bounded compressed bytes, bounded entry count, bounded
per-entry bytes, bounded id lengths and collection counts, strict Zod schemas
rejecting unknown keys, atomic writes, and a deterministic zip epoch. Novel adds
its own entries and limits to the same table rather than building a second
archive path.

Export validation must never silently omit content. Before writing a file,
validate missing chapters, empty required metadata, broken image references,
invalid internal links, duplicate identifiers, unsupported fonts, EPUB
structure, table of contents, page numbering, chapter order, and front and back
matter order. Failures are surfaced as actionable warnings naming the offending
entity.

Export is verified by round trip where the format permits it: export, reimport,
then assert that scene count, chapter count, word count, and stable ids all
match.

## 8. Required tests

Persistence must be proven across:

- Refresh mid-edit.
- Simulated crash, killing between `dirty` and `saved`.
- App restart.
- Project close and reopen.
- Offline editing.
- A failed transaction, where a rejecting write leaves the state `failed` and
  retains the changes.
- An interrupted migration, where aborting mid-upgrade leaves the database
  wholly at v4 or wholly at v5.
- Restore at scene, chapter, and project scope.
- Trash restore returning an item to its original position.

The final persistence and export tests use the real pipeline, with no mocks.

## 9. Honesty constraints

The brief is explicit, and the audit confirms the current state supports the
claim: Cadence today is genuinely local-first. There is no authentication, no
cloud persistence, and no server-side storage, only orphaned Drizzle
scaffolding with a placeholder table.

Therefore:

- Do not describe data as encrypted unless it is.
- Do not describe data as excluded from model training unless the
  implementation guarantees it.
- If any generative feature sends text to a remote service, say so plainly in
  Settings and in privacy documentation, naming what is sent.
- If cloud sync is ever added, every local-only claim in the UI and the
  documentation must be revisited in the same change.
