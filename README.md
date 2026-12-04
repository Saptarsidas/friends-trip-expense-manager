# FRIENDS TRIP EXPENSE MANAGER

A full-stack, mobile-friendly web application for **7 friends** to track, manage, calculate, and settle trip-related payments and expenses in Indian Rupees (`₹`).

Built with **React + TypeScript + Vite**, backed by a **Node.js 24 HTTP API** and a normalized **SQLite3** database (`node:sqlite`), with automatic **IndexedDB** caching, **Manager PIN access control**, and **PDF / Excel** report exports.

---

## Key Features

- **Group Members (7 Editable Friends)**
  - Default members: `Saptarsi (Me)`, `Ankan`, `Krisanu`, `Aman`, `Sagnik`, `Arnab`, `Akash` — all names editable anytime.
- **Trip Budget & Separate Pool Collections**
  - **Hotel Collection – Krisanu** (Manager: Krisanu, 3 Days): `₹3,000`/person × 7 = **₹21,000**
  - **Car Collection – Saptarsi** (Manager: Saptarsi, 4 Days): `₹2,000`/person × 7 = **₹14,000**
  - **Total Trip Budget**: **₹35,000** (`₹5,000`/person)
  - Hotel and Car collections are strictly separated, with one-tap **Pay** and **Mark All Paid** actions.
- **Individual Payment Tracking Table**
  - Inline-editable `Hotel Paid` and `Car Paid` cells with automatic `Hotel Due`, `Car Due`, `Total Paid`, `Total Due`, and `Status` (`Paid`, `Partially Paid`, `Pending`) recalculation.
- **Who Paid Whom? & Payment History**
  - Records friend-to-friend transfers (with Sender, Receiver, Amount, Method `Cash`/`UPI`/`Bank`, Date, Purpose `Hotel`/`Car`/`Other`, optional Transaction ID, and Notes) without double-counting them as trip expenses.
  - Filterable by Member, Payment Manager, Purpose, Cash/Online mode, Date, and Paid/Pending status.
- **Cash & Online Payment Tracker**
  - Tracks Cash and Online (`UPI` + `Bank`) totals received by Krisanu and Saptarsi, remaining Cash in hand, Online balances, and Pending collections.
- **Expense Management**
  - Add, edit, and delete actual Hotel expenses (`Hotel booking`, `Room charges`, `Additional hotel charges`) and Car expenses (`Vehicle booking`, `Driver charges`, `Fuel`, `Parking`, `Toll charges`, `Other transport expenses`).
- **Automatic Balance Calculator & Settlement System**
  - Supports **Budget Mode** (`₹5,000`/person) and **Actual Split Mode** (`Total Actual Expenses ÷ 7`), calculates refunds for overpayments, and minimizes settlement transfers.
- **Only Saptarsi — Overall Trip Expenses**
  - Private personal-only expense tracker (`Food & Drinks`, `Shopping`, `Sightseeing & Tickets`, `Local Transport`, `Other Personal`) strictly for Saptarsi that never affects the 7-way group split.
- **Reports & Exports (PDF & Excel)**
  - Preview and export 7 reports (individually or all-in-one) as `.pdf` (bundled with `NotoSans-Regular.ttf` for native `₹` rendering) and `.xlsx`:
    1. Hotel Collection Report
    2. Car Collection Report
    3. Member-wise Payment Report
    4. Cash and Online Report
    5. Pending Payment Report
    6. Final Trip Settlement Report
    7. Only Saptarsi Overall Expenses Report
- **Manager-Only Editing + Public Read-Only Mode**
  - All friends can view live balances and export reports without signing in.
  - Only **Saptarsi** and **Krisanu** can sign in via secret PIN (`HttpOnly` HMAC-SHA256 signed cookie + rate limiting) to add, edit, or delete data.
- **Multi-Friend Live Sync & Share Links**
  - Auto-refreshes every 20s and on tab focus, retries transient cold starts, protects unsynced local IndexedDB data, and generates compressed `#trip=...` share links.

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite 6, Lucide Icons, `jspdf` + `jspdf-autotable`, `xlsx`
- **Backend**: Node.js 24 (`node:http`, `node:crypto`, `node:sqlite`)
- **Database**: SQLite3 (`data/trip.sqlite3`) with 5 relational tables:
  - `trip_config`
  - `members`
  - `transactions`
  - `expenses`
  - `personal_expenses`
- **Testing**: Vitest + TypeScript (`tsc --noEmit`)

---

## Local Setup

### Prerequisites
- **Node.js `>= 24.0.0`** (required for built-in `node:sqlite`)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` (`.env` is gitignored and never pushed to GitHub):
```env
NODE_ENV=development
PORT=3000
SAPTARSI_PIN=1111
KRISANU_PIN=2222
SESSION_SECRET=change-this-local-secret
DB_PATH=./data/trip.sqlite3
```

### 3. Run in development or production mode
- **Development** (Vite dev server + API server on `3001`):
  ```bash
  npm run dev
  ```
- **Production build & run** (serves built app + API on `http://localhost:3000`):
  ```bash
  npm run build
  npm start
  ```

### 4. Run tests & typecheck
```bash
npm run typecheck
npm test
```

---

## Deploy on Render (Free Plan)

This repository includes [render.yaml](./render.yaml) and [.node-version](./.node-version) (`24.20.0`).

1. Push to GitHub and create a **Blueprint** or **Web Service** on Render:
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `NODE_ENV=production node server/index.js`
   - **Health Check Path**: `/api/health`
2. In **Render Dashboard → Environment**, set your secret environment variables:
   - `SAPTARSI_PIN` — Saptarsi's secret Manager PIN
   - `KRISANU_PIN` — Krisanu's secret Manager PIN
   - `SESSION_SECRET` — strong random string (auto-generated when using `render.yaml`)

> **Note on Render Free Tier:** Free instances use an ephemeral filesystem that resets `data/trip.sqlite3` after ~15 minutes of inactivity or redeploys. When Saptarsi or Krisanu signs in, local IndexedDB data automatically re-syncs to SQLite3; you can also use the **Share** button (`#trip=...` URL) or **Manual Backup (.json)** anytime.
