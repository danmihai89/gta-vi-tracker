# Getting started with GTA VI Tracker 1.0

[Open the latest stable tracker in your browser](https://danmihai89.github.io/gta-vi-tracker/) to [start tracking](#track-your-first-session) without a download. GitHub Pages saves progress in your browser. To move existing progress from the standalone file or home server, [use a JSON backup](#back-up-or-move-a-playthrough).

For offline use or a private home server, choose **one** download from the [1.0 release](https://github.com/danmihai89/gta-vi-tracker/releases/tag/v1.0) under **Assets**.

| If you want to… | Download | Follow |
| --- | --- | --- |
| Track progress offline in one browser | [index.html](https://github.com/danmihai89/gta-vi-tracker/releases/download/v1.0/index.html) | [Standalone setup](#open-the-standalone-html-page) |
| Share progress between devices at home | [gta-vi-tracker-1.0-server.zip](https://github.com/danmihai89/gta-vi-tracker/releases/download/v1.0/gta-vi-tracker-1.0-server.zip) | [Node.js setup](#start-a-home-server-with-nodejs) |

You mark progress yourself. The tracker cannot read or change your game saves. If you already use the tracker, [export a backup](#back-up-or-move-a-playthrough) before replacing files or switching devices.

## Open the standalone HTML page

1. Save `index.html` in a folder you plan to keep. The file includes the app, map and guide. You can disconnect from the internet now.
2. Double-click the file or choose **Open with** and select a current browser such as Chrome. Use a regular window with JavaScript enabled. If you see source text, check that the filename ends in `.html` and open it in the browser.
3. Check the save indicator. **Saved locally** means the browser can store progress. If you see **Session only**, export a backup before closing or reloading the page.
4. [Track your first session](#track-your-first-session). After **Saved locally** appears, reopen the same file in the same browser profile to check that your marks are still there.

The browser stores your progress separately from the HTML file. Copying the file alone leaves your progress behind. Moving it, clearing site data or changing browser profiles can make your saves unavailable.

## Start a home server with Node.js

**Use a trusted private network.** Anyone who can reach the server can read and edit all players' progress and notes. There are no passwords, and HTTP is unencrypted. Restrict access to your home network and keep port 8080 closed to the internet.

1. Install [Node.js 24 LTS or later](https://nodejs.org/en/download) on the computer that will stay on. Open Terminal or PowerShell and run `node --version` to check the installation.
2. Extract the server ZIP to a private, writable folder. Open a terminal in the folder containing `server.mjs`, `index.html` and `src/`. Keep them together. The ZIP is ready to run without an npm install or build.
3. Find the server computer's local IPv4 address in its network settings. Replace `192.168.1.50` below with that address. Run the command for your system.

   **Linux or macOS**

   ```sh
   HOST=192.168.1.50 PORT=8080 node server.mjs
   ```

   **Windows PowerShell**

   ```powershell
   $env:HOST = "192.168.1.50"
   $env:PORT = "8080"
   node .\server.mjs
   ```

   **Local test only** — In a fresh terminal in the same folder, run `node server.mjs` and open `http://127.0.0.1:8080/` on that computer. Press **Ctrl+C** to stop the test before starting the server for other devices.

4. Wait for **Tracker listening on** and keep the terminal open. On each device connected to your home network, open `http://192.168.1.50:8080/` using the address from step 3. If the page will not open, check the address, the running terminal and the server's firewall rules for your private network.
5. On **each device**, open the gear and select **Settings & backups → Save progress in → Home server**. The first visit defaults to **This browser**. If **Home server** is disabled, check that you opened the URL served by Node.js.
6. Use the same player and playthrough on both devices. A fresh server starts with **Player 1** and **Playthrough 1**. [Check a mission](#track-your-first-session) on one device, wait for **On server** and verify that the other device updates without reloading. To bring over existing browser progress, [import a backup](#back-up-or-move-a-playthrough).
7. To stop the server, wait for saves to finish and press **Ctrl+C** in its terminal. Restart it with the same command in the same folder. By default, the server creates `data/tracker.sqlite` there. Stop the server and back up that file outside the release folder before upgrading. Run only one server per database.

## Track your first session

1. Keep **Playthrough 1** or select the playthrough name in the header to start a new one. Use **Switch or manage players** for separate people. In **Settings & backups**, enable **Include Ultimate Edition content** if it applies.
2. Open **Missions** and choose **Prologue** or your current chapter. Select a mission title or its circle to mark it complete. If **Catch up on missions** appears, review earlier missions before confirming. Choose **Spoiler** only when you want the walkthrough.
3. Open **View plan** for the next suggested task. Check **Missables** before advancing the story, use **Map** to find locations and collectibles, and open **Tracker** for goals, awards and your journal.
4. Wait for **Saved locally** or **On server** before closing. If the connection drops, verify the latest marks after reconnecting. The server cannot replay unsaved offline edits.

## Back up or move a playthrough

1. In the original browser, select the player and playthrough. Choose **Settings & backups → Export backup**. Keep the JSON file private. Repeat for each playthrough.
2. Open the destination tracker and choose the intended save location and player. Switching locations never copies progress automatically.
3. Select the playthrough name, enter a new name and choose **Start new** to protect existing progress.
4. Open **Settings & backups → Import backup** and select the JSON file. Check the destination name and totals in the preview. Choose **Replace progress** only when they match. Wait for **Backup restored** and verify your marks before discarding any old copy.

See the [full 1.0 manual](https://github.com/danmihai89/gta-vi-tracker/blob/v1.0/README.md) for troubleshooting, safe upgrades, a custom database path and nginx setup.
