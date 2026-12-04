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
   - *Note for iOS users:* Tap **Copy report** and paste directly into your WhatsApp chat.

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
