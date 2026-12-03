# Cambrio: project structure

Read the [repository instructions](../AGENTS.md) for the shared OneDrive `WORKFLOW.md` and the required start, verification, publication and context-update steps.

## Purpose

The multiplayer memory-card game, including the client, authoritative server and hosted API.

## Canonical workspace

Use the existing real project directory for this device:

| Device | Canonical project |
|---|---|
| Windows | `%USERPROFILE%/Desktop/Projects/Cambrio` |
| Mac | `~/Code/Projects/Cambrio` |

Windows uses one real Desktop Projects folder. The Mac uses its real local Projects folder outside its iCloud-synced Desktop. These are actual folders, not project shortcuts. `OLD_Projects` inside each Projects directory retains older projects.

Fetch the existing origin and compare its intended shared branch before work. Preserve dirty or divergent work before updating. Reuse this checkout for future iterations; do not create Desktop demo, mobile, refinement or release copies. Keep temporary isolation under a separate local worktree location and retire it after preserving useful work.

## Folder map

| Folder | Contents |
|---|---|
| `src/client/` | React interface, client state and interaction code. |
| `src/server/` | Authoritative game server and realtime transport. |
| `src/shared/` | Shared rules and types. |
| `public/` | Published static assets. |
| `api/` | Hosted API entry points. |
| `tests/` | Automated unit and browser verification. |
| `scripts/` | Runtime smoke checks and audit helpers. |
| `docs/` | Game specification, design system, test matrix and this map. |
| `supabase/` | Versioned database definitions; applying changes is a separate operation. |

Preserve these framework paths and asset URLs. Organize new files within the appropriate existing category; update imports and validate if a runtime path must change.

## Commands

Use Node.js 22+ and npm 10+. Run `npm run dev` for local development. `npm run check` runs lint, type checking, tests and the production build. Read [TEST_MATRIX.md](TEST_MATRIX.md) for browser and release coverage.

Use synthetic/local fixtures for write tests. Hosted checks may require separate configuration; do not infer a successful deployment or multiplayer acceptance from a documentation update.

## Shared context

Read the shared OneDrive `Downloads/AI_Brain/START_HERE.md`, then `Projects/Cambrio/CONTEXT.md`. Keep current changes, checks, commit and remaining work there. The repository documents how the code works; the shared context records the current cross-device handoff.

Original supplied material belongs in the brain's project `Assets/Originals` category when appropriate; optimized runtime assets stay in this repository. Store review packages under `Reviews` and source notes under `Notes/Sources`. Keep credentials, private operational data and dependencies device-local.

## History/recovery

Git records committed source history. Device-local `Code/Archive` and `Code/Organization_Backups` hold verified recovery packages and move receipts; consult the shared project context for the exact current receipt. `OLD_Projects` holds older projects and is not another active clone. Do not delete unique files or history merely because their folder name looks old.
