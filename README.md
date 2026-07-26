# Cadence

Cadence is an open-source, local-first screenplay editor with industry-standard formatting, local persistence, interchange, and export.

Cadence has exactly two project types: Screenplay, which ships today, and Novel, which is being built. Article, poetry, storybook, and other general-writing modes are intentionally outside the product surface. See `docs/adr/ADR-004-SUPPORTED-PROJECT-TYPES.md`.

## Core architecture

- A single Zod-validated `ScriptDocument` is the canonical screenplay.
- Screenplay scenes, characters, locations, outlines, and statistics are derived from that document rather than maintained as competing copies.
- Projects, screenplay content, recovery snapshots, notes, comments, and writing sessions are stored locally in IndexedDB through Dexie.
- The editor, pagination, print preview, and PDF export share the same screenplay layout measurements.

## Development

Install dependencies and start the local development server:

```sh
npm install
npm run dev
```

Quality checks:

```sh
npm run check
npm run lint
npm run test:unit -- --run
npm run test:e2e
npm run build
```

The application does not require an account or network connection for screenplay editing and local autosave.
