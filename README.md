# FileBase

Fast, offline-ready Windows desktop business ledger built with **Electron + React + Tailwind CSS + Framer Motion** that stores all transactions directly in **Google Sheets** via **Google Sheets API v4** — zero SQL databases.

## Key Features

- **Consumer-Ready Google Sign-Up / Sign-In:** One-click Google OAuth 2.0 loopback flow (PKCE `S256` + CSRF `state`). New users grant Drive permission and get a formatted `Business Ledger` sheet automatically created in their Drive — or can link an existing Google Sheet URL/ID. Tokens stay strictly in Electron's main process encrypted with OS `safeStorage`.
- **Direct Google Sheets Sync (Monthly Tabs + 3-Way Merge):**
  - Automatically organizes transactions into monthly tabs (e.g., `january2026`, `july2026`) plus a `Customers` tab for addresses, reference persons, pending amounts, and extra advances.
  - Supports both **Clinic Register** (Excel-style grouped visit layout with `=SUM` totals) and **Flat Table** (`A:I`) layouts.
  - **Offline Safety Cache (`cache.json`)** with optimistic updates, queued offline edits, automatic reconnect retry (`waiting` backoff), and **3-way merge** conflict protection so concurrent edits in FileBase and Google Sheets are both preserved.
- **Fast Multi-View Ledger:**
  - Switch between **Ledger**, **Monthly**, and **Customers** views from the left stacked sidebar.
  - Flexible grouping modes: **Fully Grouped** (Date → Customer → Items), **Datewise**, **Customerwise**, and **Flat**.
  - **Spotlight Search (`Ctrl+K`)** with debounced instant filtering, grouped rich rows, filter chips, recent searches, and keyboard navigation.
- **Multi-Item Customer Entry & Profiles:**
  - Popup **New Entry** modal supporting multiple line items per customer visit, address tags, reference person (with one-click **Swap** & bulk learn), pending dues, extra advance, and visit notes.
- **Smart Excel / CSV Import (`xlsx` SheetJS):**
  - Auto-detects multi-tab workbooks, banner-offset headers, merged/grouped clinic registers, Indian currency/unit formats, addresses, pending/extra balances, and side notes. Optional Gemini AI mapping helper.
- **Mass Delete with Backup:** Delete by Month, by Patient/Customer, or All Data — with one-click CSV backup export before deleting.
- **iOS / macOS Sonoma Frosted-Glass UI:** Smooth spring animations (`framer-motion` with `prefers-reduced-motion` support), Light/Dark themes, INR (`₹`) / USD (`$`) toggle, and a **Keyboard Shortcuts** reference inside Settings.

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Run in development mode (Vite + Electron)
npm run dev

# 3. Run unit & integration tests (20 tests: 3-way merge, sync engine, importer, Sheets, safeStorage)
npm run test:core

# 4. Build standalone Windows .exe installer (NSIS -> release/FileBase-Setup-1.0.0.exe)
npm run dist:win
```

## Distributing to End Users

1. Configure your Google Cloud OAuth 2.0 **Desktop App** Client ID and enable **Google Sheets API** + **Google Drive API** (see [GOOGLE_OAUTH_SETUP.md](./GOOGLE_OAUTH_SETUP.md)).
2. Place your credentials in `electron/oauth.defaults.json` (gitignored — copy from [electron/oauth.defaults.example.json](./electron/oauth.defaults.example.json)) or pass `FILEBASE_GOOGLE_CLIENT_ID` / `FILEBASE_GOOGLE_CLIENT_SECRET` at build/run time.
3. In **Google Cloud Console → OAuth consent screen**, publish the app to **In production** (otherwise only listed test users can sign in — normal users will see `Error 403: access_denied`).
4. Run `npm run dist:win` and share `release/FileBase-Setup-1.0.0.exe`.
5. Never commit `electron/oauth.defaults.json`, `.env`, or `cache.json`.

## Project Structure

```text
FileBase/
├── build/                          # Generated app icons (icon.ico, icon.png)
├── electron/
│   ├── main.cjs                    # BrowserWindow, lifecycle, IPC handlers
│   ├── preload.cjs                 # Secure contextBridge API (window.filebase)
│   ├── oauth.defaults.example.json # Template for bundled Desktop OAuth credentials
│   └── services/
│       ├── constants.cjs           # Headers, tab naming, URL parser, formula guard
│       ├── secureStore.cjs         # safeStorage encrypted credentials + settings.json
│       ├── cacheStore.cjs          # cache.json mirror, baseRecords, offline queue
│       ├── googleAuth.cjs          # OAuth 2.0 loopback flow (PKCE + state)
│       ├── sheetsService.cjs       # Google Sheets API v4 monthly tab & Customers sync
│       ├── syncEngine.cjs          # 3-way merge, timeout guard, waiting/retry backoff
│       ├── excelImporter.cjs       # SheetJS (.xlsx/.xls/.csv) smart parser
│       └── groupedLedgerParser.cjs # Clinic/grouped bill parser & balance extractor
├── scripts/
│   └── generate-icons.mjs          # PNG + multi-size ICO icon generator
├── src/
│   ├── components/
│   │   ├── auth/                   # AuthLayout, AuthScreen, LoginView, SignUpView, FormFields
│   │   ├── Sidebar.tsx             # Stacked iOS/Sonoma left sidebar + SyncButton
│   │   ├── FilterBar.tsx           # iOS search pill, date range, CustomerDropdown, Expand
│   │   ├── LedgerTable.tsx         # Grouped/flat ledger table + progressive windowing
│   │   ├── AddEntryModal.tsx       # Multi-item customer entry sheet
│   │   ├── CustomerProfileModal.tsx# Address, reference swap, pending/extra balance
│   │   ├── BulkDeleteModal.tsx     # Mass delete (month / patient / all) with CSV backup
│   │   ├── ImportModal.tsx         # Smart Excel / CSV import sheet
│   │   ├── SettingsModal.tsx       # Account, Sheet link, preferences, cache, shortcuts
│   │   ├── SpotlightSearchModal.tsx# Ctrl+K iOS Spotlight search
│   │   └── SheetFrame.tsx          # Shared drag-to-dismiss iOS sheet wrapper
│   ├── utils/
│   │   ├── format.ts               # Currency/date formatters & customer aggregation
│   │   └── motion.ts               # Reusable framer-motion spring presets
│   ├── types.ts                    # Shared TypeScript interfaces
│   ├── index.css                   # Tailwind v4 design tokens & glass styling
│   ├── main.tsx                    # React entrypoint + Plus Jakarta Sans font
│   └── App.tsx                     # Root state, IPC sync, search index, shortcuts
└── tests/
    └── core.test.mjs               # Node test suite (20/20 passing)
```
