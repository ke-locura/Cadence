# ADR-0006: Novel mode ships behind a build-time feature flag

Status: proposed
Date: 2026-07-25

## Context

Novel mode is a large, multi-phase addition to a shipping product. Screenplay
mode has 277 passing tests and holds real users' work in local IndexedDB.

The repository currently has no feature-flag system, as the audit found. One
must be introduced, and its design determines how safely Novel can be developed
in the open.

## Decision

A single build-time flag, `PUBLIC_CADENCE_NOVEL`, defaulting to off.

It gates:

- The "New Novel" option in project creation.
- The `/novel/[projectId]` route.
- Novel entries in the command palette and navigation.

It does not gate:

- The Dexie v5 migration.
- Novel Zod schemas.
- Novel repository code.
- Novel tests.

## Rationale

Gating the migration would be actively dangerous. A user who runs a flag-on
build and creates a novel, then runs a flag-off build, would open a database at
v5 with an app expecting v4. Migrations must be unconditional and forward-only,
so the database schema is identical in both builds and only the surface
differs.

Build-time rather than runtime keeps unshipped UI out of the production bundle
while the work is in progress. A runtime flag would ship incomplete Novel UI to
every user and rely on a boolean to hide it.

Tests run with the flag on, so Novel is fully exercised in CI regardless of the
shipping default. The Screenplay regression suite runs in both states, which is
what proves the flag does not leak.

## Consequences

Positive:

- Novel can be developed on the main line in small commits without exposing
  unfinished features.
- Screenplay users see no change until Novel is genuinely done.
- The brief's rule against unfinished placeholder features is satisfiable while
  still committing incrementally.

Negative:

- Two build configurations must be kept working. This is mitigated by running
  the Screenplay regression suite in both.
- A build-time flag cannot be toggled for a subset of users, so there is no
  gradual rollout. Acceptable, because Cadence is a local-first desktop-style
  app with no server-side user segmentation to roll out with.

Removal:

When Novel reaches the definition of done, the flag is deleted in a single
commit that removes the conditionals rather than flipping the default. A
permanently true flag is dead code, and dead code is what this repository is
notably free of.
