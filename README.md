# FRIENDS TRIP EXPENSE MANAGER

A full-stack, mobile-friendly **Progressive Web App (PWA)** for **7 friends** to track, manage, calculate, and settle trip-related payments and expenses in Indian Rupees (`₹`).

Built with **React 19 + TypeScript + Vite 8** (with `@vitejs/plugin-legacy` for older Android WebViews & iOS Safari), backed by a **Node.js 24 HTTP API** and a normalized **SQLite3** database (`node:sqlite`), with automatic **IndexedDB / memory** fallback, **Manager PIN access control**, **dark mode**, and lazy-loaded **PDF / Excel** report exports.

---

## Key Features

- **Group Members (7 Editable Friends)**
  - Default members: `Saptarsi (Me)`, `Ankan`, `Krisanu`, `Aman`, `Sagnik`, `Arnab`, `Akash` — all names editable anytime.
- **Trip Budget & Separate Pool Collections**
  - **Hotel Collection – Krisanu** (Manager: Krisanu, 3 Days): `₹3,000`/person × 7 = **₹21,000**
  - **Car Collection – Saptarsi** (Manager: Saptarsi, 4 Days): `₹2,000`/person × 7 = **₹14,000**
  - **Total Trip Budget**: **₹35,000** (`₹5,000`/person)
  - Hotel and Car collections are strictly separated, with one-tap **Pay** and **Mark All Paid** actions.
- **Mobile-First UX & Dark Mode**
  - Sticky mobile summary bar (`Total`, `Paid`, `Due`), `44px+` touch targets, stacked card layouts on small screens, and **System / Light / Dark** theme support (`color-scheme: light dark`).
  - Loading skeletons, *"Server waking up, retrying..."* cold-start status, and explicit Retry error screen so numbers never silently default to `₹0`.
- **Individual Payment Tracking Table**
  - Inline-editable `Hotel Paid` and `Car Paid` cells with automatic `Hotel Due`, `Car Due`, `Total Paid`, `Total Due`, and `Status` (`Paid`, `Partially Paid`, `Pending`) recalculation.
- **Who Paid Whom?, Warnings & Payment History**
  - Records friend-to-friend transfers without double-counting them as trip expenses.
  - Inline confirmation warnings for duplicate entries or payments exceeding remaining due.
  - Filterable by Member, Payment Manager, Purpose, Cash/Online mode, Date, and Paid/Pending status.
- **Cash & Online Payment Tracker**
  - Tracks Cash and Online (`UPI` + `Bank`) totals received by Krisanu and Saptarsi, remaining Cash in hand, Online balances, and Pending collections.
- **Expense Management & Only Saptarsi Personal Expenses**
  - Add, edit, and delete actual Hotel/Car expenses, plus **Only Saptarsi — Overall Trip Expenses** (private personal-only tracker not split with the group).
- **Settlement, UPI Deep Links & WhatsApp Share**
  - Supports **Budget Mode** (`₹5,000`/person) and **Actual Split Mode** (`Total Actual Expenses ÷ 7`) with minimized settlement transfers.
  - Includes **UPI Pay** (`upi://pay`) links, one-tap copy, and **WhatsApp** personal balance summary sharing for every friend.
- **Undo, Audit Log & Lazy-Loaded PDF/Excel Exports**
  - **Undo** button for recent manager edits and persistent SQLite `audit_log` (`/api/audit`) tracking who changed what and when.
  - Lazy-loads `jspdf` (`NotoSans-Regular.ttf` for `₹`) and `xlsx` only when exporting any of the 7 reports.
- **PWA, Offline Read-Only View & Diagnostics**
  - Installable via `manifest.webmanifest` and `sw.js` (Network-First for HTML & `/api/state`, caching the latest read-only snapshot with a `"Last updated at..."` label).
  - Hidden **`/diagnostics`** page (also linked from the footer) displaying browser UA, storage support (`IndexedDB`, `localStorage`, memory fallback), API latency, SQLite table counts, and last sync time.

---

## Tech Stack

- **Frontend**: React 19, TypeScript (strict), Vite 8 + `@vitejs/plugin-legacy`, `fflate`, Lucide Icons, lazy-loaded `jspdf` + `jspdf-autotable` + `xlsx`
- **Backend**: Node.js 24 (`node:http`, `node:crypto`, `node:sqlite`)
- **Database**: SQLite3 (`data/trip.sqlite3`) with additive migrations (`server/migrations.js`) and tables:
  - `trip_config`, `members`, `transactions`, `expenses`, `personal_expenses`, `audit_log`, `schema_migrations`
- **Testing**: Vitest 5 + TypeScript (`tsc --noEmit`) + DB verification (`scripts/verify-db.mjs`)

---

## Local Setup

### Prerequisites
- **Node.js `>= 24.0.0`** (required for built-in `node:sqlite`)

### 1. Install & Configure
```bash
npm install
```
Copy `.env.example` to `.env` (never commit `.env`):
```env
NODE_ENV=development
PORT=3000
SAPTARSI_PIN=1111
KRISANU_PIN=2222
SESSION_SECRET=change-this-local-secret
DB_PATH=./data/trip.sqlite3
```

### 2. Run
- **Development**: `npm run dev`
- **Production build & serve**: `npm run build && npm start`

### 3. Verify & Database Backup Checks
```bash
npm run typecheck
npm test
npm run verify:db
```
- Automatic pre-migration SQLite backups are stored in `data/backups/`.
- You can download a portable JSON snapshot anytime via **Settle & Reports → Download Full Backup (.json)**.

---

## How to Test on an Older Phone or In-App Browser

1. **Same Wi-Fi LAN test**: Run `npm run build && npm start`, find your PC's local IP (e.g. `http://192.168.1.x:3000`), and open it on an older Android phone (Android 7+/Chrome WebView) or iPhone (iOS 12+ Safari).
2. **In-app / Private Browser test**: Paste the live Render link inside a WhatsApp chat or open in Safari Private / Chrome Incognito to verify read-only mode works even when `IndexedDB` or `localStorage` is restricted (falls back to memory cleanly).
3. **Share-link decompression test**: Tap **Share** on a modern device, send the `#trip=gz...` link to an older phone without `DecompressionStream`, and confirm balances load via the bundled `fflate` fallback.
4. **Diagnostics screenshot**: Visit **`/diagnostics`** (or tap **Diagnostics** in the app footer) on the phone to inspect `API Status`, `Storage Support`, `Platform Capabilities`, and `Last Sync` time.

---

## Deploy on Render (Free Plan)

1. Push to GitHub — [render.yaml](./render.yaml) and [.node-version](./.node-version) (`24.20.0`) handle build & start commands.
2. In **Render Dashboard → Environment**, set:
   - `SAPTARSI_PIN`
   - `KRISANU_PIN`
   - `SESSION_SECRET` (auto-generated by Blueprint)
