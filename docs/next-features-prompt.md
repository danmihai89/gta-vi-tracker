# Follow-up implementation prompt for GPT 6.3 Astra on Max

Use the text below as the next implementation request in the GTA VI Tracker checkout.

---

Extend my existing **GTA VI Tracker** with the nine features below. Implement and verify the working application in this repository. Keep my current progress and the existing storage system intact throughout every update. Work in English. Make routine implementation decisions independently. If a data source is incomplete, ship the supported functionality, label its limits and identify exactly what could not be verified.

## Start with the existing tracker

Read the repository instructions, `README.md`, the current source, build script, guide notes and tests. Inspect Git status and preserve unrelated changes. Record the current revision, baseline test results and a copy of the pre-update standalone file outside the repository for upgrade tests. Use only a temporary test browser profile. Leave my real browser data alone.

The existing app runs by double-clicking `index.html`. It already has chapter and overall progress, mission walkthroughs, a heist map, missable detection with manual corrections, at-risk deadlines, personalized suggestions, cutoff warnings, multiple playthroughs and chapter reports. Reuse these features. Edit the sources under `src/` and regenerate the bundle with `node build.mjs`. Run `node --test tests/*.test.mjs` and the offline browser checks described in the README.

## Compatibility and privacy requirements

- Keep plain HTML, CSS and JavaScript with all assets embedded in one offline HTML file. Preserve the restrictive network policy and direct `file://` operation. No accounts, hosting, remote map tiles, telemetry, runtime APIs, service workers or CDNs. No publishing or cloud sync.
- Keep IndexedDB database `gta-vi-offline-checklist` **at version 1**, object store `progress`, every existing ID, unprefixed primary checks and `edition` flag. Preserve `@active`, `@name/<id>`, `@review/<entry-id>`, `@run/<id>/` and the current semantics of `runKey`. No migrations, store clears, database deletion, alternate storage backends or destructive resets.
- Scope new records to the active playthrough using new noncolliding keys in the same store. Keep categories independent. Never overwrite another playthrough or an unknown key. Keep all existing settings, reviews and hidden edition entries through reloads and updates. Preserve session-only operation and export when local storage fails.
- Keep the `vi-tracker` JSON backup format at version 1. Support existing backups with or without `review`. Use optional, validated fields for new data. Explain restore behavior for any missing field before replacement. Avoid silently deleting personal notes, discovered codes or other new records when importing an earlier backup. Validate first, show a preview with the destination playthrough, and apply approved changes atomically. Provide a cancel path. Do not copy records or history between playthroughs by accident.
- Keep mission titles, categories and short timing cues visible. Require an explicit, individually labeled **Spoiler** disclosure for walkthroughs, codes, plot, secret objectives, rewards and outcomes. Protect previews, search matches, tooltips, map captions, screen-reader labels, notifications, reports, history and undo messages. Keep spoilers closed on load, playthrough change and navigation. Never turn discovering a pin or completing an entry into an implicit spoiler reveal.
- Retain the dark Material 3 design and the compact checklist. Group new features into a small number of useful views with links from related missions, pins and reports. Support phone and desktop layouts, keyboard navigation, visible focus, touch input, accessible dialogs and reduced motion. Provide a clear way back to the original row, preserving relevant filters.

## Implement these features

### 1. Safe and keypad directory

Build on `src/places.json`, location IDs, the existing map and access guidance. Add search and filters for location, area, type, status and code availability. Distinguish published combinations, variable codes, unknown codes and sites without a keypad. Let me enter, edit and remove my own **in-game** discoveries per playthrough, retaining leading zeros. Show my value and any source value separately inside the spoiler disclosure. A nearby code is only a possible match. Link each result to the correct pin and any verified related mission. Maintain independent visited, solved and code-recorded states where relevant.

### 2. Collectibles map

Reuse the embedded map and controls. Add collectible layers with stable IDs, verified coordinates, regional and category filters, found and remaining counts, hide-found behavior and a keyboard-accessible list. Let me jump from a row to a pin and back. Keep approximate or unmapped records clearly labeled. Persist progress by playthrough, avoid double counting existing pickups, and support dense clusters without losing individual entries.

### 3. Separate in-game 100% checklist

Research the requirements for the applicable edition and version using primary sources or reliable documented guides. Show required thresholds, actual counts, optional activities and remaining tasks. Reuse existing checks only for verified mappings. Allow manual tracking for criteria the app cannot infer. Keep this view separate from the existing guide percentage and map totals. Use the label “official” only for confirmed official criteria. If the weighting is unknown, show verified requirement counts and identify the gap. Never present an invented score as the game's percentage.

### 4. Trophies and achievements

Add a platform and edition aware tracker with progress, filters, manual unlocks and links to relevant missions, collectibles and deadlines. Support hidden achievements with spoiler-safe placeholder names and explicitly gated details. Distinguish automatic evidence from user-confirmed unlocks. Separate base-game, online-only and additional content where documented. Never require a platform sign-in.

### 5. Crime and relationship tracker

Provide a manual journal for relevant in-game events, contacts, decisions and follow-up opportunities. Link entries to existing missions and deadlines when documented. Support corrections, filters and per-playthrough summaries. Separate recorded observations from guide estimates. Keep narrative consequences behind spoilers. Do not invent relationship scores, crime thresholds or effects that cannot be verified.

### 6. Heist planner

Let me build and reorder a plan from existing locations. Include prerequisites, required gear, preparation tasks, map links, completion stages, expected and actual takes, costs and a computed net total where amounts are known. Allow multiple runs at repeatable locations. Keep planned, visited and completed states distinct. Gate combinations, loot details, outcomes and approaches behind **Spoiler**. Label approximate distances and estimates accurately. Never claim real road routing from straight-line pin distances.

### 7. Personal notes and bookmarks

Let me bookmark missions, map locations and collectibles. Add editable plain-text notes, a saved-items view, filters and direct navigation back to the source entry. Notes may contain spoilers. Hide their text until I deliberately open them and exclude them from general search previews. Render all user text safely, validate reasonable size limits, preserve line breaks and support export, import and reversible removal.

### 8. Progress history and undo

Keep a bounded, timestamped history for each playthrough. Record user actions and sufficient previous state for reliable undo, including unchecking, manual corrections and edits to new data. Keep sensitive content out of history summaries. Undo only the intended action on the intended playthrough. Detect subsequent conflicting edits, especially across tabs. Define a safe boundary for imports and avoid applying stale history after a restore. Recompute reports, recommendations, totals and warnings after an undo. Never record derived recalculations as new user actions.

### 9. In-game save-slot reminders

Extend the existing warning flow. Let me record a manual game save's slot label, chapter, last mission and time, and associate it with upcoming deadlines or major choices. Remind me to use a separate slot before a cutoff. Surface the latest relevant recorded save when reviewing a possible miss. Allow updating or dismissing reminders without checking missions. Distinguish a recorded game save from the tracker's JSON backup. The app cannot inspect, create, restore or guarantee the contents of a game save.

## Evidence and delivery

Use reliable, traceable sources for new data. Keep dated source and license information with the project, document transformations and identify uncertain or edition-specific facts. Prefer existing assets and data. Avoid fabricated locations, codes, achievements, conditions and totals. Research may happen during development. The shipped app must work fully offline.

Deliver the work in independently testable increments. Start with backward-compatibility fixtures and the shared save helpers, then implement the features in cohesive groups. Add focused regression tests for each group. Keep the existing planner and checklist working at each step.

Before finishing, verify all of the following.

- Open the previous HTML in an isolated offline browser, seed checks, map pins, edition flags, reviews, two named playthroughs and an unknown key, then replace the file at the same path. Verify every record after upgrade, reload and playthrough switching.
- Test legacy and extended backup round trips, cancellation, invalid files, aborted transactions, unavailable IndexedDB and concurrent tabs. Confirm the original database version and object store, stable IDs, playthrough isolation and preservation of unknown data.
- Exercise each new workflow end to end, including leading-zero combinations, edition filters, independent percentages, repeated heists, manual decisions, note escaping, history conflicts and slot reminders. Confirm that undo recomputes dependent views correctly.
- Check keyboard and touch interactions at phone and desktop widths. Confirm clean startup, no external requests, no unexpected spoiler text before disclosure and no layout overflow with long names or notes.
- Update the README, source credits, test instructions and troubleshooting guidance. Rebuild the standalone file, rerun the full suite, inspect the final diff and run `git diff --check`. Leave out personal data, temporary fixtures, local dependencies and screenshots.

Return a concise summary of what works, exact tests run, backup compatibility evidence, data limitations and any genuinely unfinished items. Do not claim physical-device tests or live game verification without performing them. Leave the changes ready for review unless I explicitly request a commit or push in this session.
