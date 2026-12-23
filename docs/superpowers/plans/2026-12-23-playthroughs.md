# Playthrough planner implementation plan

**Goal** — Track missed opportunities, warn before deadlines, suggest what to do next, summarize each chapter and keep independent playthroughs.

**Architecture** — This update extends the offline tracker design in [the original specification](../specs/2026-12-20-tracker-design.md). The guide describes availability and timing. Pure JavaScript derives status, recommendations and reports from the active run. IndexedDB remains at version 1 with the same database, object store and original keys.

## Constraints and review
- Preserve every original ID, the edition flag, map checks, and version 1 JSON compatibility. Never clear the store to import a playthrough.
- Keep guidance offline, show titles and timing only until a spoiler button is opened, and avoid inferring definite misses from route order or timers.
- Verify with separate profiles, old data, interrupted imports, cross-chapter cutoffs, unknown keys and narrow layouts.

## Work
- [x] Add failing model tests for timing, corrections, ordering, reports and save isolation. Run with `node --test tests/*.test.mjs`.
- [x] Extend the guide and model. Keep the primary playthrough on unprefixed keys and isolate additional playthroughs in the same store. Verify old backups and re-run tests.
- [x] Add planner, report, warning, missable filters and playthrough controls to the existing HTML, CSS and JavaScript. Rebuild with `node build.mjs`.
- [x] Check the standalone file in an offline browser, including an upgrade from the previous build. Review the browser output and fix regressions.
- [x] Document workflows and backup limitations. Write the remaining-feature prompt and review the release files.

## Verification

- All 16 Node tests passed with both editions covered. Comparing the guide to the previous revision showed the existing 255 entries unchanged apart from timing metadata.
- Offline Chrome tests passed with both an empty profile and a simulated in-place upgrade from the previous bundle. The upgrade fixture used sample mission, map and edition keys. It preserved an unrelated key through a restore.
- The browser checks covered all five cutoffs, canceled and aborted imports, playthrough isolation, a full checklist, blocked storage, title escaping and layouts from 320 to 1440 pixels. These were desktop browser tests with simulated viewport sizes.
