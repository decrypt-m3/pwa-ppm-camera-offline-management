# PPM Camera Management System

**PPM Camera Management System** is an offline-capable web application built to streamline Planned Preventive Maintenance (PPM) camera cleaning across multiple stations. Designed for field technicians and maintenance supervisors, it replaces manual paperwork with a fast mobile checklist, automated WhatsApp reporting, and searchable maintenance records.

The application runs directly in your browser and stores all records locally on your device, allowing uninterrupted use in low-signal or offline environments.

---

## What the System Does

- **Centralized Camera Inventory:** Preloaded with **2,100 cameras across 10 stations** (`M`, `L`, `K`, `D`, `G`, `E`, `ESQ`, `ROAD#1`, `SSA`, and `D GATE`), including camera IDs and location descriptions—without storing sensitive network credentials.
- **Live Maintenance Dashboard:** Provides an immediate overview of total stations, registered cameras, cameras cleaned today, and saved maintenance reports.
- **Field Cleaning Checklist:** Allows technicians to pick one **or more stations** at once, search by camera number or location, select multiple units, and log the date of cleaning. Selecting several stations produces one combined report with a subtotal per station.
- **Cameras Without a Number:** In the checklist, pick a location (or type one), set how many, and tap Add. Counts for the same location add together, merge into that station's block when the station is in the report, and are included in totals, history and the dashboard.
- **Easy Navigation:** Tap the header, or use the floating ↑ button on the Dashboard and Checklist, to jump back to the top.
- **Instant WhatsApp Reporting:** Automatically formats completed cleaning sessions into standardized maintenance reports ready to copy or share directly via WhatsApp.
- **Searchable Cleaning History:** Maintains a log of past maintenance sessions. Filter by text or **date range**, re-copy old reports, **edit** a saved report (stations, cameras, date) or delete it.
- **PIN-Protected Administration & Backups:** Includes restricted access for adding/editing stations and cameras, exporting cleaning logs, and creating full system backups.

---

## How to Use the System

### 1. Install on Your Device (Recommended)

For the best experience in the field, install the app to your phone or tablet home screen:

- **iPhone / iPad (Safari):** Open the app link, tap the **Share** icon, and select **Add to Home Screen**.
- **Android (Chrome):** Open the app link, tap the browser menu (**⋮**), and select **Install app** or **Add to Home Screen**.

Once installed, the app works offline and opens like a native mobile application.

### 2. Review the Dashboard

When you open the app, the **Dashboard** displays:

- **Summary Counters:** Total stations, total cameras, cameras cleaned today, and total saved reports.
- **Station Shortcuts:** Quick-access tiles to jump straight into a specific station's camera list.
- **Recent Activity:** A snapshot of the latest logged cleaning sessions.

### 3. Log a Camera Cleaning Session

1. Open the **Checklist** view (or tap a station card on the Dashboard).
2. Select your **Station** and use the search bar to find specific camera numbers or locations.
3. Check the boxes next to the cameras that have been cleaned (or use bulk selection options for faster entry).
4. Confirm the **Cleaning Date** and proceed to generate your report.

### 4. Generate and Share a Report

1. Review the formatted maintenance summary generated from your selected cameras.
2. Tap **Copy report** or **Share** to send the update through WhatsApp and save the session to your local history.
    - _Note for iOS users:_ Tap **Copy report** and paste directly into your WhatsApp chat.

### 5. View Past Records & Export History

- Open **Cleaning history** to search previous logs by station, camera, or date, and re-copy older reports whenever needed.
- Use **Download history backup** to export your cleaning records as a JSON file for safe keeping or sharing with supervisors.

### 6. Manage Inventory & Full Backups (Admin)

- **Manage:** Add new stations, register additional cameras, or update existing camera details (PIN-protected).
- **Backup & restore:** Export a complete snapshot of your stations, cameras, and cleaning logs, restore from a previous backup file, or reset the database if required (PIN-protected).

---

## Data & Storage Best Practices

- **Device-Based Storage:** All stations, cameras, and cleaning logs are saved locally on your browser/device for speed and offline reliability.
- **Regular Backups:** Because data is stored on the device rather than a central cloud server, clearing your browser's site data will erase saved records. Export a **history backup** regularly and keep a **full backup** whenever you update station or camera inventories.

```[cite: 209]
## v20
Analytics uses saved local reports, with calendar periods (Monday-start week), custom range, station/location filter, CSV and WhatsApp summary. Coverage uses current numbered inventory; historical renames and duplicate names can affect coverage. Unnumbered entries count as occurrences only. Manage includes backup, restore and reset columns. Update checks use version.json and service-worker.js; increment both and the installed version label/repair cache name for subsequent releases. Cache repair does not clear IndexedDB. Back up before deployment. Device alerts require supported browser permission; no closed-app push service.

## v23
CRM-inspired horizontal dashboard, weekly activity, monthly station coverage and compact recent reports.

## v24
- Start cleaning moved directly below overview; full-width Material-colored dashboard headers.
- Notification permission status, test notification, visible errors, and retry of waiting-update alert after permission is granted.
- Device alerts are local service-worker notifications while the app checks for updates. No closed-app Web Push backend is included. iOS support depends on installed Home Screen app and OS/browser support.

## v25: swipe navigation and optional background Web Push
Swipe horizontally on noninteractive content on mobile. The existing tab order and Manage PIN are preserved; swipes away from an active cleaning selection are blocked. Tap navigation remains available.

### Background push setup (required before it works)
1. Create a Cloudflare Worker using `push-backend/worker.mjs`. Create a KV namespace and bind it as `SUBSCRIPTIONS`.
2. Generate VAPID keys locally using `npx web-push generate-vapid-keys`. Keep the private key secret. Generate a strong random admin token (e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Set Worker secret `ADMIN_TOKEN` and variable `VAPID_PUBLIC_KEY`. Deploy the Worker. Its allowed origin is the existing GitHub Pages origin; change it if hosting elsewhere.
3. Set `PPM_PUSH_URL` in `js/features/push.js` to the Worker HTTPS URL. In GitHub repository Settings > Secrets and variables > Actions, add variables `PUSH_URL`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` (a valid mailto: contact address), and secrets `PUSH_ADMIN_TOKEN` (same as Worker ADMIN_TOKEN), `VAPID_PRIVATE_KEY`. Never commit private keys or tokens.
4. Deploy v25. Open it once on each device, grant notification permission and choose Enable background alerts in the bell. Deploy a later version to test while the app is closed. The existing Pages Actions workflow sends push after successful deployment. Delivery depends on OS/browser/network; iOS requires installed Home Screen app on iOS 16.4+.
5. Only push subscription endpoints and encryption keys are stored online. Cleaning data stays local. Public subscription endpoint is intended for a small pilot; add rate limiting/abuse protection before wider use. Keep VAPID keys stable. Disable background alerts to unsubscribe. No live backend or device testing was performed in this package.

## v26
Configured public Worker URL in push.js and extended Material section styling to Clean, History, Analytics, Manage and Notifications. GitHub Actions variables and secrets must still be configured before sending push. Install v26 and enable background alerts before deploying v27 for a closed-app test. No device or live backend test performed.

## v27
Simplified notification dialog and Overview opt-in banner. Permission requests require a user tap; existing granted subscriptions are registered automatically on launch, reconnect and return to the app. Explicit opt-out persists locally. Blocked permissions require manual browser/device settings changes; PWAs cannot reliably launch native notification settings. Existing Worker and GitHub Actions configuration unchanged.

## v28
Compact notifications dialog; banner opens notification settings dialog and attempts registration; bounded push requests; remember confirmed subscription endpoint; remove test notification control; move cache repair to Manage > App maintenance.

## v29
- Compact history cards with independently scrollable camera lists and separate action rows.
- Edit-only horizontal selected-camera strip with quick removal, synchronized with the general checklist.
- WhatsApp station/location names use asterisk bold formatting, including analytics summaries.
- Analytics precedes Manage in desktop and mobile navigation; uppercase page titles on a complementary navy background.
- Cache version updated; existing push and database modules unchanged.

## v30
- Full-width page title bands.
- Separate station blocks and counts in scrollable history cards.
- Independent horizontal selected-camera rows per station when editing.

### v31
- Flush mobile page titles; darker blue-gray canvas and elevated cards.
- Swipe navigation no longer requires saving selections; normal navigation preserves in-memory checklist and history edits. Explicit cancel or starting another report can replace the draft.
- Direction-aware gestures preserve native horizontal station scrolling and admin access checks.

### v32
Non-blocking file-count update progress and notification-launch update prompt. Activation remains explicit to protect unsaved work.

## v33
- Compact notification center with bell progress ring, inline progress and outside-tap dismissal.

## v34
Notification panel displays file counts, elapsed time, approximate download ETA and browser activation status. Timing is stored locally for a completion message after a subsequent compatible update. No forced restart or database changes.

## v35
Full-width desktop layout, circular bell, notification replacement alerts and activation changes. Existing IndexedDB is unchanged. Android delivery depends on permission and push subscription.
```
