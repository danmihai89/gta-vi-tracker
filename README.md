# GTA VI Tracker

An unofficial, offline checklist and guide for Grand Theft Auto VI. Track missions, see what might expire next, and review missed opportunities without opening a walkthrough. The tracker runs from one HTML file, with a dark Material 3 interface, an embedded map and local saves.

**[Open the tracker](https://danmihai89.github.io/gta-vi-tracker/)** · [Step-by-step guide](GETTING-STARTED.md) · [Standalone HTML](https://github.com/danmihai89/gta-vi-tracker/releases/download/v1.0/index.html) · [Home server ZIP](https://github.com/danmihai89/gta-vi-tracker/releases/download/v1.0/gta-vi-tracker-1.0-server.zip)

[Update safely](#update-without-losing-progress) · [Review missed missions](#find-and-correct-missed-missions) · [Back up a playthrough](#backups-and-device-transfers)

## Start playing

For quick access, [open the latest stable version on GitHub Pages](https://danmihai89.github.io/gta-vi-tracker/) and start at step 3. Your progress stays in this browser, separate from the downloaded file and home server. Use a [JSON backup](#backups-and-device-transfers) to move a playthrough.

For offline access, start at step 1.

1. Download **index.html** from the [1.0 release](https://github.com/danmihai89/gta-vi-tracker/releases/tag/v1.0) and save it in a folder you plan to keep. If you already have the source code, use the included [`index.html`](index.html).
2. Open it in a modern browser with JavaScript enabled. The file includes the guide, map, artwork, font, styles and scripts. You can disconnect from the internet before opening it.
3. Check the storage indicator. **Saved locally** means the browser can use IndexedDB. If you see **Session only**, export your progress before closing the page.
4. Open **Settings & backups** with the gear. Enable **Include Ultimate Edition content** if it applies to this playthrough.
5. Choose **Prologue** or a chapter. Check the missions you have finished, then open **View plan** to see what the tracker recommends next.

No account, server, installation or build is required to play. For live progress across devices, see [Home server setup](#home-server-setup). The tracker uses your check marks and cannot read or modify a GTA VI save, console account or in-game clock.

The address after `#` tracks your current view, such as `#missions/3` or `#map/collectibles`. Refresh or bookmark the page to return to that view. Browser Back and Forward move between views. Filters, search terms and the selected map pin can appear in the address. Spoilers and dialogs stay closed on reload. Opening `index.html` without a fragment resumes the chapter suggested by your progress.

## Players and save locations

Open the person icon in the header or **Settings & backups → Switch or manage players**. Create, select or rename a player. Each player has independent [playthroughs](#multiple-playthroughs), including progress, notes, settings and undo history. Existing browser saves belong to **Player 1**. Renaming a player preserves their playthroughs.

**Settings & backups → Save progress in** selects a location for this browser. Each location has a separate player list. Switching leaves both sets of saves intact. The browser remembers the last location and selected player when site preferences are available. An open tab keeps its own selection.

| Location | Where the data lives | How to use it |
| --- | --- | --- |
| **This browser** (default) | IndexedDB on the current device and origin | Open the standalone file, serve it statically, or use the home server in browser mode. No save requests are sent. |
| **Home server** | One SQLite file on your server | Start the service below. On each device choose **Home server**, then select the same player and playthrough. |

**Moving existing progress** — Open the original file in the browser that has your saves and [export a JSON backup](#backups-and-device-transfers) for each playthrough. Open the hosted tracker, choose **Home server**, create or select the destination player and import each backup into a separate playthrough. Check the destination and preview before confirming. You can transfer back the same way. The standalone file and a web address have separate browser storage, even on the same computer. Nothing uploads automatically when you switch.

## Home server setup

The client stays a single HTML file. The optional [Node.js service](server.mjs) serves that file, writes progress and sends live updates. Static hosting alone supports browser saves.

1. Extract the [home server ZIP](https://github.com/danmihai89/gta-vi-tracker/releases/download/v1.0/gta-vi-tracker-1.0-server.zip) into a private directory on the server. Keep `index.html`, `server.mjs` and `src/` together. Use **Node.js 24 LTS** or later. No npm install or build is needed. The [setup guide](GETTING-STARTED.md#start-a-home-server-with-nodejs) also covers Windows PowerShell.
2. In that directory, run the following command on Linux or macOS. Replace the example address with the server's own LAN address.

   ```sh
   HOST=192.168.1.50 PORT=8080 node server.mjs
   ```

3. Keep the process running. Open `http://192.168.1.50:8080/` on each device using your server's address. Choose **Settings & backups → Save progress in → Home server** and select the same player and playthrough. Check a mission on one device and watch the other update without reloading. Wait for **On server** before closing the page.

**Use a trusted private network.** Anyone who can reach the service can read and edit all profiles, including notes. Profiles have no passwords and plain HTTP traffic is unencrypted. Restrict access with your firewall. Avoid port forwarding and public static hosting of the project directory or save file. For authentication and TLS, put the service behind an authenticated HTTPS reverse proxy.

- **Address.** Running `node server.mjs` alone binds to `127.0.0.1:8080`. By default the service accepts IP addresses and localhost. For a hostname or reverse proxy, set `PUBLIC_ORIGIN` to the browser's scheme, host and port, such as `https://tracker.home.arpa`. Forward the original Host and Origin headers and disable buffering for the event stream.
- **File.** The default is `data/tracker.sqlite` relative to the working directory. Use `SAVE_FILE=/absolute/path/tracker.sqlite` to keep it on persistent local storage outside the release folder. Run one server process per file. The server limits a player save and each request to 80 MB. Keep enough free space for SQLite journals.
- **Updates and recovery.** Stop the service and copy the database to a safe place before replacing application files. Keep the same save path, restart the service and reload each device. To restore a full backup, stop the service, preserve the current database, then put the backup at the configured path. JSON exports cover individual playthroughs and exclude history.
- **Live updates.** Wait for **Saving…** to finish before closing the page. A version check prevents a stale edit from replacing newer progress in the same profile. If two devices edit simultaneously, review the refreshed progress and retry any rejected changes. Keep any editor draft until you verify the save.
- **Connection loss.** The tracker reconnects automatically and reloads changed progress. Failed edits are not queued for offline replay. If a write was unconfirmed, check the latest progress before retrying. Browser saves stay separate. If the hosted page opens but the save service is unavailable, choose **Retry** or **Use browser saves**.

### Use an existing nginx address

For an existing URL such as `http://192.168.1.11/gta-6-tracker/`, start the Node.js service on the nginx host.

```sh
PUBLIC_ORIGIN=http://192.168.1.11 node server.mjs
```

Add the [nginx location blocks](docs/nginx-gta-6-tracker.conf) inside the existing site's `server` block. Replace any previous location for this path. Keep the trailing slash on `proxy_pass` so nginx forwards the tracker directory to the root of the Node.js service. If nginx runs in a separate container, use the Node.js service address reachable from that container instead of `127.0.0.1`.

Validate the nginx configuration with `nginx -t`, then reload nginx and reopen the same URL. **Home server** should be available in Settings. Opening `http://192.168.1.11/gta-6-tracker/api/players` should return a JSON player list. An HTML page or a 404 there indicates the request is still handled outside the tracker service.

## Update without losing progress

**Keep your browser profile and the path to `index.html` the same whenever possible.** Browsers treat storage for local files differently. Renaming a folder, using a different browser or opening the file through a preview app can make an existing save appear empty.

1. In the current tracker, export a JSON backup for **each** playthrough. Keep those files outside the project folder.
2. Wait for **Saved locally** and close the old tracker tabs.
3. Replace `index.html` in place with the updated file. If you use Git, update the same working copy. A build writes only the HTML bundle.
4. Reopen the file in the same browser profile. Check the selected playthrough, edition, mission count and a map check. If a save looks empty, see [Troubleshooting](#troubleshooting) before making changes.

Existing single-playthrough saves appear under **Playthrough 1**. The first playthrough still uses the original database, store, version and check-mark keys. No conversion or reset is required. An earlier version of the app may clear newer playthrough data when it restores a backup. Use the updated tracker for imports.

## Missions and progress

- **Missions** shows one chapter at a time. On a narrow screen, swipe the chapter cards sideways. The colored bars show checked entries out of the total for that chapter.
- Select a circle or its mission title to check or uncheck it. **Hide completed** removes checked rows from the current list. It does not erase any marks.
- Use **Story**, **Side missions** or **Missable** to narrow the list. Searching a title looks across chapters. Clear the query to return to the selected chapter.
- Choose **Spoiler** on an individual row to reveal the objective, walkthrough and available map links. Choose it again to close the guide. Mission titles, categories and brief timing cues stay visible. Search ignores hidden instructions.
- **Overall progress** counts each enabled story task, side mission and pickup once. The missable count overlaps these categories. Only a check mark contributes to completion. The percentage reaches 100% only when every enabled checklist entry is checked.

The checklist measures the guide's coverage. Rockstar's in-game percentage uses its own criteria. Some entries depend on choices, and some side missions continue beyond the chapter where their story line begins.

### Catch up on missions

Check a story mission after skipping earlier checks and **Catch up on missions** opens before anything is saved. The review uses your full playthrough, even when a search or filter hides some rows.

1. Review the preselected story missions across earlier chapters and the current chapter. Parallel missions can be played in a different order, so uncheck any you haven't finished. Side jobs and missables are never preselected.
2. Check any **Missables** you completed through this mission, including pickups during it. On a phone, switch between **Story** and **Missables**. Already completed missables are read-only. Only the ones you select lose their prior manual decisions.
3. Choose **Mark … complete** to save the current mission and your selections together. The count includes the current mission. **This mission only** ignores all other selections. **Cancel** or Escape leaves the checklist unchanged.

**Tracker → History → Undo** reverses the whole update, including prior manual decisions. Unchecking a mission individually still changes only that entry. Checking off a side job, a pickup or a map location never fills in the story.

### Included content

| Checklist or map | Standard | With Ultimate Edition |
| --- | ---: | ---: |
| Story tasks | 118 | 118 |
| Side missions | 102 | 103 |
| Pickups and reminders | 33 | 34 |
| **Total checklist entries** | **253** | **255** |
| Missables across those entries | 72 | 73 |
| Separate heist map locations | 803 | 804 |

The tracker covers the prologue and five chapters. Turning edition content off hides its rows and removes them from totals. Their check marks and review decisions remain saved.

## Plan your next session

Open the recommendation below **Overall progress**. On a phone, tap the recommendation or its arrow. **What to do next** prioritizes deadlines tied to the next story mission, then other at-risk and available entries. Select a suggestion to jump to its checklist row with the walkthrough closed.

The planner uses your furthest checked story entry in the guide's suggested order. It estimates the next main mission and keeps earlier unchecked tasks visible in chapter reports. Checking map locations does not advance the story. Parallel missions can appear in a different order in the game.

### At-risk items and warnings

1. Open **Missables → At risk** before starting a story mission. Look for timing cues such as *Before* and *During*. Some timed opportunities have no known closing mission. Follow the in-game call, message or hourglass prompt.
2. Select an amber reminder on a mission to see unfinished tasks linked to it. Use **Return to** to get back to the mission.
3. Make a separate manual save in the game before a **Point of no return**. The tracker warns when you try to check off a cutoff or a mission with an unresolved pre-mission deadline. It also checks earlier unresolved story windows at chapter cutoffs.
4. Choose **Review first** to leave the dialog and inspect the linked reminders, or **Cancel** to leave the mission unchecked. **Mark complete** records the current mission. When the same dialog offers [catch-up](#catch-up-on-missions), review the selected entries or choose **This mission only**. In-mission pickups also have inline reminders.

A warning cannot interrupt the game. Check the plan **before** playing the mission. An **Estimated window** is a recommended time to act, and actual availability may differ.

### Find and correct missed missions

Open **Missables → Missed** to review possible and confirmed misses across all chapters. Select **Side missions**, **Story** or **Pickups** to narrow the results. A missed row explains the relevant checkpoint when one is known.

| Status | Meaning |
| --- | --- |
| Upcoming | The tracker has yet to see the relevant story progress or prerequisite. |
| Available | Your recorded progress suggests the opportunity may be open. |
| At risk | A deadline is close on the suggested route, or a timed opportunity may be active. |
| Possibly missed | A linked mission or chapter checkpoint has passed, or the parent job appears missed. Check your game to verify. |
| Confirmed missed | You explicitly recorded a miss in this playthrough. |
| Completed | You checked the entry. |

For example, if you check a story deadline while a linked side mission is still unchecked, the side mission can appear under **Possibly missed**. Unchecking the deadline recalculates the result using your other check marks. Guide order alone cannot confirm a miss.

Tap an unfinished entry's status to choose **Still available**, **Confirm missed** or **Automatic**. A manual decision stays in effect until you change it or check the entry. If you completed the mission in the game and forgot to record it, simply check it. Unchecking it later resumes automatic tracking. Corrections can change which suggestions and warnings appear.

### Chapter reports

Choose **Chapter report** next to the planner, then pick the prologue or a chapter. The report shows progress for each category and three lists. Select a nonempty list to inspect its entries. Use **Clear** to return to the full chapter.

- **Completed** counts checked entries.
- **Remaining** includes available, at-risk and upcoming tasks, plus other unfinished work.
- **Missed** separates possible and confirmed misses. A missed item contributes no completion credit.

These three counts add up to the chapter total. Reports use the whole chosen chapter, independent of the current search or filters.

## Map, directory and collectibles

**Map** has three views. Search by visible location name, area or type. Choose a list row to center its pin, then use **Back to selected row** to return to the list. Use **Next nearby** to cycle through close markers. Every entry remains available in the keyboard list, including markers on the same spot. Drag, pinch or scroll to navigate, or use the zoom, center and fit controls.

- **Heist map** keeps the original location checks. A check records a visit. It never advances a mission, completes a planned run or certifies that a robbery met all in-game objectives.
- **Safes & keypads** covers the 374 safe and 19 door records. Combine area, type, status and code filters. Mark a visit with the circle and use **Mark solved** separately. Open **Spoiler** to compare guide information with your own in-game discovery. Enter 1–16 digits, including leading zeros. Save again to edit, or choose **Remove**. A nearby combination is only a possible match. Sites marked **No keypad** have no code field.
- **Collectibles** includes cards, flamingos, underwater discoveries, meteorites, doubloons, street art, messages in bottles and selected guide pickups. Filter by region and layer. **Hide found** leaves the found and remaining totals intact. The 24 guide pickups share their original check marks, including three cards at the motel. Other pins have independent marks. An approximate pin identifies a search area. Five records outside the embedded map are list-only.

The collectible list counts tracked entries, including alternative pickup opportunities. It cannot certify unique inventory or complete card sets. The [data notes](docs/data-sources.md) explain coverage and source discrepancies. No roads, routes or travel times are calculated.

## Tracker

Use **Tracker** in the top navigation. A mission or map row’s three-dot menu gives quick access to related actions. **Back to previous list** restores the original filters after following a link. Chapter reports also link to the in-game list, awards and journal.

- **In-game 100%** shows 35 documented requirements, counts and remaining work for the console release. Compare with **Progress → Stats → 100% Completion** after the story. The final mission, flamingo marks and underwater finds supply evidence. Edit a value to override it, even with zero. Remove the manual value to resume counting checks. Enter other counts from the game, including complete card sets and fully completed jobs. This view never adds to the guide percentage or estimates a weighted game score.
- **Awards** tracks the 55 documented base-game awards separately for PS5 and Xbox Series X|S. Choose a platform and filter by status, PS5 trophy tier or Xbox Gamerscore. **Supporting evidence** comes from a related check or count. Only **Confirm unlock** records an unlock. Select it again to correct a mistake. Hidden names and all objectives require an individual **Spoiler** action. No account is involved.
- **Saved** collects bookmarks and notes across the guide and both kinds of map pins. Use the bookmark button or a row’s menu. Notes are plain text up to 4,000 characters, including line breaks. Choose **Spoiler** to read, edit or remove a note. Removing a bookmark leaves its note intact. Search excludes notes.
- **Journal** records crime, contact, relationship and decision observations. Keep contact names, details and follow-ups inside the editor. Filter by type, linked mission or pending follow-up. Guide deadlines are contextual links. The journal calculates no relationship score or criminal profile.
- **Heist plan** lets you add a location more than once, order runs with the arrows and track planned, preparing, visited and completed stages. Use the editor for prerequisites, gear, preparation and amounts. Open the separate site guide for published access information and estimates. Net is actual take minus costs. Blank means unknown, while zero is a known amount. Plan totals require known inputs for every listed run. Hiding Ultimate content preserves its records.
- **Save slots** records a label, chapter, last mission, local time and optional checkpoint for a manual save you made in the game. Record a slot or dismiss its reminder from a warning without completing the mission. Reviewing a possible miss shows the latest matching record. Re-enable dismissed reminders in **Save slots**. The tracker cannot inspect, create, restore or guarantee a game save.
- **History** retains the latest 40 actions for this playthrough, including edits, removals and manual decisions. Undo more recent edits to the same item first. Unrelated actions can be undone separately. Checking a missable and clearing its manual decision form one action. Reports, warnings and suggestions recalculate on undo. History follows the selected save location and resets after a successful import.

In browser mode, keep a single editing tab open per playthrough. If another tab changes that playthrough, the tracker rejects a stale edit, undo or restore. Check the refreshed data and retry. Copy any draft left in an editor before reopening it. Journal entries, save records and heist runs each have a 500-record limit per playthrough.

## Multiple playthroughs

Open the playthrough name or person icon in the header. Each playthrough has its own checks, settings, decisions, saved items, journal, plan, slot reminders and history.

- Enter a unique name and choose **Start new** for an empty playthrough. This leaves your existing progress in place.
- Select a playthrough to switch to it. The list shows each one's completion count. The tracker remembers the most recently selected playthrough when you reopen the file.
- Edit **Rename current playthrough** and choose **Rename**. The name is a label, so renaming keeps all data attached to the same playthrough.

Use separate playthroughs to follow different in-game saves. Creating one here has no effect on the game itself. Avoid editing a playthrough while someone is restoring it.

## Backups and device transfers

A backup covers **one active playthrough**. It contains checks, edition, manual decisions and all personal record groups. **The JSON file is plain text and may contain spoilers and private notes.** Store it somewhere safe. The playthrough name helps identify the downloaded file. Importing keeps the destination playthrough's name.

1. Select the playthrough and open **Settings & backups → Export backup**. Save the JSON file. Repeat for each playthrough.
2. To move to a different device, copy the HTML file and the JSON backups. Opening only the HTML file transfers the app and guide.
3. Open the tracker on the destination. Create a fresh playthrough to keep any existing progress separate, or select the one you want to replace.
4. Choose **Import backup** and select a UTF-8 JSON file. Check the destination name, check counts, edition and list of groups that will be replaced or kept. Choose **Replace progress** or **Cancel**. Keep the page open until **Backup restored** appears. If you interrupt a restore, check the current totals before trying again.

The tracker validates the file before previewing it. **Cancel** changes nothing. A confirmed restore replaces the selected playthrough’s checks, edition and manual decisions atomically. An absent review field restores automatic decisions. Each included record group replaces the matching group in full, even when empty. A missing group stays untouched. This preserves personal records when importing earlier version 1 backups. Review the preview before importing over an existing run, especially if the file comes from a different one. A successful import clears only that destination’s undo history. Unknown local keys and other playthroughs stay intact. In Session only mode changes live in memory until you export.

## Keyboard controls

| Key | Action |
| --- | --- |
| `/` | Focus mission or map search when outside a text field or dialog |
| `Tab` / `Shift+Tab` | Move between controls |
| `Space` | Toggle a focused checkbox or activate a button |
| `Enter` | Activate a focused button or submit a playthrough name |
| `Esc` | Dismiss an open dialog |
| Arrow keys, `+` / `-` | Pan and zoom when the map has focus |

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Progress looks empty after an update | Check the active playthrough, browser profile, file location and edition. Try the original path and browser before importing a backup. Avoid clearing site data. |
| **Session only** appears | The browser blocked or lost local storage. Export each playthrough while the page is open. Try a regular browser window that allows IndexedDB, then import your backup. |
| A backup is rejected | Choose a tracker JSON export with supported IDs and version. Keep the original file. Malformed files, duplicate checks and conflicting decisions are rejected. |
| A save conflicts with another tab | Close other editing tabs and inspect the latest values. Copy a draft before leaving its editor. Reopen the backup preview if a restore was refused. |
| An interrupted write is pending | Export the last readable progress, restore browser write access and reopen the same file. Pending actions are checked against the original playthrough and prior values before being applied. |
| An unsupported local record or history blocks editing | Export the readable progress and keep the original browser data. Use a separate playthrough to verify a backup. The tracker will not overwrite a value it cannot interpret. |
| An export reports duplicate heist positions | The exported copy uses the order displayed in the plan, including hidden edition entries. The original local records are unchanged. |
| A download is marked as a recovery copy | The local data exceeds the import limit. The export keeps every readable record. Keep the original file safe. A group with more than 500 journal entries, heists or save slots must be reduced to the limit in a separate copy before import. |
| A collectible seems missing | Check region, layer, edition and Hide found. Use the list for overlapping or unmapped entries. Card pins are location records, not a unique inventory count. |
| A note or discovery disappeared | Check the active playthrough and edition. Look for its removal in History. Importing a backup containing an empty group replaces that group. |
| A mission is missing | Clear the search and filters, turn off **Hide completed**, check the chapter and verify your edition. |
| A deadline looks wrong | Check your story marks and in-game prompts. Use the status menu to correct an individual entry. |
| The file opens as text or a preview | Save it as `index.html` and use a browser that runs JavaScript from local files. |

Private browsing may erase data when the session ends, even when saving works during that session. Browser data can also be removed by storage cleanup. Keep regular JSON backups.

## Development

The application is plain HTML, CSS and JavaScript. The distribution file is generated. Edit the sources and rebuild `index.html` before committing. The build and unit tests use Node.js built-ins. Development was checked with Node.js 24 and offline desktop Chrome, including narrow viewport simulations.

| Path | Purpose |
| --- | --- |
| [`src/layout.html`](src/layout.html) and [`src/style.css`](src/style.css) | Page structure, dialogs, icons and responsive styles |
| [`src/app.js`](src/app.js) | Checklist, filters, progress, spoiler rendering and startup |
| [`src/model.js`](src/model.js) | Planning rules, reports, progress arithmetic and backup validation |
| [`src/planner.js`](src/planner.js) | Recommendations, status review, cutoff warnings and reports |
| [`src/players.js`](src/players.js) and [`src/sync.js`](src/sync.js) | Profile selection, save locations, live updates and conflict recovery |
| [`server.mjs`](server.mjs), [`src/domain.js`](src/domain.js) and [`src/server-edits.js`](src/server-edits.js) | Optional HTTP service, shared data definitions and server validation |
| [`src/saves.js`](src/saves.js) | IndexedDB, playthroughs, import and export |
| [`src/records.js`](src/records.js) | Record validation, restore edits, history and undo rules |
| [`src/tracking.js`](src/tracking.js) and [`src/catalog.json`](src/catalog.json) | Evidence rules, game criteria, platform awards and collectible pins |
| [`src/tools.js`](src/tools.js) and [`src/logbook.js`](src/logbook.js) | Navigation, personal records, editors, heist plan and save reminders |
| [`src/map.js`](src/map.js) | Interactive map, pins, location filters and access details |
| [`src/guide.json`](src/guide.json) and [`src/places.json`](src/places.json) | Guide records and location data, including spoilers |
| [`src/assets/`](src/assets/) and [`build.mjs`](build.mjs) | Embedded artwork, font, license and standalone build |
| [`tests/`](tests/) | Data, model, compatibility and browser checks |

### Build and test

Run from the repository root.

```sh
node build.mjs
node --test tests/*.test.mjs
git diff --check
```

The [original browser checks](tests/offline.mjs), [feature checks](tests/features.mjs) and [audit regressions](tests/audit.mjs) use Playwright Core and a local Chromium-based browser. Set `PLAYWRIGHT_PATH` to the installed package directory or install it in a separate tools directory as shown below. This setup is only for developers. The standalone tracker needs neither npm nor network access.

```sh
tools_dir="$(mktemp -d)"
npm install --prefix "$tools_dir" playwright-core
export PLAYWRIGHT_PATH="$tools_dir/node_modules/playwright-core"
export CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
node tests/offline.mjs
node tests/features.mjs
node tests/audit.mjs
node tests/sync.mjs
QA_SUBPATH=1 node tests/sync.mjs
```

Adjust `CHROME_PATH` for your platform. Before rebuilding, copy the current HTML outside the repository. Set `PREVIOUS_HTML` to that copy for the two upgrade suites. They open a temporary file with synthetic progress and replace it at the same path. Set `QA_SHOTS` to an existing directory to capture screenshots. The first three scripts use isolated offline browser contexts. [Sync checks](tests/sync.mjs) use two isolated browsers and a disposable loopback service. The server tests also require permission to listen on loopback.

The full upgrade fixture needs an earlier build with playthrough support. The feature suite compares the entire seeded store and original IDs after replacement, reload and playthrough switching. It checks legacy and extended restores, transaction failures, unavailable storage, conflicting tabs, manual overrides, undo, all nine workflows, keyboard navigation and touch emulation at 320 and 390 CSS pixels. The audit suite adds interrupted edits, incompatible local records, recovery exports, filtered lists, keyboard focus, map navigation and spoiler controls.

The build normalizes text line endings and computes the content security policy hash from the final embedded script. Rebuild after changing source files or embedded data. Editing the script directly in the generated HTML will prevent it from running.

### Publish the website

Attach the tested standalone `index.html` to the release before publishing it as stable and marking it **Latest**. The [Pages workflow](.github/workflows/pages.yml) publishes only that asset from the latest stable release. Pushes to `main`, drafts and pre-releases leave the site unchanged. To redeploy the latest release, choose **Actions → Publish stable tracker to Pages → Run workflow** on `main`.

### Storage compatibility

The original player’s IndexedDB database remains `gta-vi-offline-checklist`, version `1`, with the `progress` object store. The primary playthrough keeps the original unprefixed entry IDs and `edition` flag. Additional playthroughs use `@run/<id>/` prefixes in that store. `@name/<id>` and `@active` identify playthroughs. `@review/<entry-id>` stores a manual status within each playthrough.

The local player directory uses `@player/<id>` keys in the original database. Additional players have separate databases named `gta-vi-offline-checklist-<id>`. Selection preferences use `vi-tracker:` keys in localStorage. Server playthrough selection stays on each device.

Keep all existing entry IDs stable. Preserve unknown keys during imports. The portable format is `vi-tracker` version `1`, with `done`, `ultimate`, `savedAt` and an optional `review` object. Optional `records` groups carry the new data. They are `notes`, `bookmarks`, `codes`, `solved`, `found`, `requirements`, `awards`, `settings`, `journal`, `heists`, `slots` and `dismissed`. Each uses an ID-keyed object. Local keys use `runKey` with `@tracker/v1/<group>/<id>`, `@tracker/history` and short-lived `@tracker/pending/<token>` entries. No history, pending edits or switchable run IDs enter exports. Older builds may ignore added groups or reject large backups. Import into the updated build. Never ship test progress in the bundle. The standalone page blocks network connections and embeds local assets as data URLs. Only the server response enables same-origin connections for the API and server-sent events.

## Sources and acknowledgments

See the [dated sources, license and data transformations](docs/data-sources.md) for the completion requirements, awards, collectible layers and limitations. The project includes adapted location data from [Open GTA 6 Map by fbritoferreira](https://github.com/fbritoferreira/gta6) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The bundled guide credits [GTABase](https://www.gtabase.com/), [PowerPyx](https://www.powerpyx.com/) and [GTA Wiki](https://gta.fandom.com/) for mission, chapter, weapon and robbery information. The coverage reflects the guide compiled in December 2026. Timing windows and codes may vary with choices, game updates and new discoveries.

The map credits [gta6.gg](https://gta6.gg/map), [GTAVIMap by Jean Ropke](https://jeanropke.github.io/GTAVIMap/) and [GTADB.org](https://gtadb.org/) and its contributors. The bundled attribution identifies [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tiles were assembled and compressed, and pins were filtered, labeled and matched to missions. See **Guide notes & sources** in the app for the included credits.

Roboto Flex is bundled under the [SIL Open Font License 1.1](src/assets/OFL.txt). Game imagery, names and trademarks belong to their respective owners. This is an independent fan project.
