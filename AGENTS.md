# Cambrio project instructions

<!-- AI_BRAIN_STANDARD:BEGIN -->
## Shared AI context

The maintained project context is `Projects/cambrio/CONTEXT.md` inside the shared AI brain.

- Windows brain: `%USERPROFILE%\OneDrive\Downloads\AI_Brain`
- Mac brain: `~/Library/CloudStorage/OneDrive-Personal/Downloads/AI_Brain`
- Windows checkout: `%USERPROFILE%\Desktop\Projects\cambrio`
- Mac checkout: `~/Code/Projects/cambrio`

Before work, read the brain's `START_HERE.md`, `WORKFLOW.md`, and only the relevant project `CONTEXT.md`. Use this existing checkout. Inspect branch, status and remotes; preserve local changes, fetch the existing origin, and reconcile the intended shared branch before editing. Do not create another permanent clone or dated project folder for an iteration.

After meaningful work, run the required and relevant checks, commit and push reviewed source under the current authorization, and update the shared project context with the date/device, verified result, branch/commit, checks, remaining work and next step. Verify the receiving computer before reporting synchronization. Keep notes concise and distinguish attempted, pending and completed work. Repository handoffs and dated reports retain technical history; current session status belongs in the OneDrive brain.

Keep credentials, private operational records, dependencies and running state local. If the brain is unavailable, preserve local source and report the blocked context update; do not create another authoritative brain. Existing project safeguards and build requirements below still apply.
<!-- AI_BRAIN_STANDARD:END -->

Read `README.md`, `docs/GAME_SPEC.md`, `docs/DESIGN_SYSTEM.md` and the relevant coverage in `docs/TEST_MATRIX.md` before changing application behavior. Preserve the authoritative server and viewer-specific state boundaries. Use local synthetic fixtures for write tests and protect existing player data and credentials.

`npm run check` covers lint, types, regression tests and the production build. Run the relevant browser/runtime checks for behavior changes. Keep existing framework and asset paths stable.
