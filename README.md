# FileBase

Fast, offline-safe Windows desktop ledger built with **Electron + React + Tailwind CSS** that stores all transactions directly in a **Google Sheet** via **Google Sheets API v4** — zero SQL databases.

## Key Features

- **Direct Google Sheets API v4 Storage** — creates a formatted `Business Ledger` sheet (`A:I`: `ID | Date | Customer Name | Item Name | Quantity | Unit Price | Total Price | Notes | Updated At`) or connects to any existing Sheet URL/ID.
- **OAuth 2.0 Desktop Loopback Sign-In** — temporary `127.0.0.1` loopback redirect with PKCE (`S256`) and CSRF `state` validation. Credentials and refresh tokens are encrypted via Electron `safeStorage` (Windows DPAPI) strictly in the main process.
- **Offline Safety Cache (`cache.json`)** — instant reads, optimistic UI updates, coalesced offline sync queue, and automatic background sync when internet connectivity returns.
- **Excel-Speed Quick-Add Bar** — always visible at the top with autocomplete for Customer and Item names, live total calculation, and `Enter` batch entry (clears Item/Qty/Price/Notes while keeping Date & Customer and refocusing Item).
- **Excel-Like Ledger Table** — newest-first sorting, instant search (`Ctrl+F`), date range filters (All / Today / This Week / This Month / Custom), customer filter dropdown, inline row editing (`Enter` save / `Escape` cancel), delete confirmation, and sticky bottom totals.
- **Customer Summary Tab** — groups transactions by customer with transaction count, total quantity, total amount, and last transaction date. Clicking any customer filters the ledger view.
- **Excel / CSV Migration (`xlsx` SheetJS)** — import `.xlsx`, `.xls`, or `.csv` files with automatic header detection, Excel serial & DD/MM/YYYY date parsing, and batch `values.append`.
- **QoL Controls** — INR (`₹`) / USD (`$`) currency toggle, `=E*F` formula vs numeric total column toggle, Light/Dark mode toggle, CSV backup export, and keyboard shortcuts (`Ctrl+N`, `Ctrl+F`, `Ctrl+S`).

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Run in development mode (Vite + Electron)
npm run dev

# 3. Run unit & integration tests (offline queue, Sheets mock, Excel import, safeStorage)
npm run test:core

# 4. Build standalone Windows .exe installer (NSIS -> release/FileBase-Setup-1.0.0.exe)
npm run dist:win
```

See [GOOGLE_OAUTH_SETUP.md](./GOOGLE_OAUTH_SETUP.md) for step-by-step instructions to create a free Google Cloud OAuth 2.0 **Desktop App** Client ID and enable the Google Sheets API.

## Project Structure

```text
FileBase/
├── build/                          # Generated app icons (icon.ico, icon.png)
├── electron/
│   ├── main.cjs                    # BrowserWindow, lifecycle, IPC handlers
│   ├── preload.cjs                 # Secure contextBridge API (window.filebase)
│   └── services/
│       ├── constants.cjs           # Headers, URL parser, formula-injection guard
│       ├── secureStore.cjs         # safeStorage encrypted credentials + settings.json
│       ├── cacheStore.cjs          # cache.json mirror + coalesced offline queue
│       ├── googleAuth.cjs          # OAuth 2.0 loopback flow (PKCE + state)
│       ├── sheetsService.cjs       # Google Sheets API v4 CRUD + formatting
│       ├── syncEngine.cjs          # Serialized sync runner, offline retry, backoff
│       └── excelImporter.cjs       # SheetJS (.xlsx/.xls/.csv) parser & mapping
├── scripts/
│   └── generate-icons.mjs          # Pure-Node PNG + multi-size ICO icon generator
├── src/
│   ├── components/                 # HeaderBar, QuickAddBar, FilterBar, LedgerTable,
│   │                               # SummaryFooter, CustomerSummaryView, ImportModal,
│   │                               # SettingsModal, OnboardingModal, AutocompleteInput, ToastHost
│   ├── utils/format.ts             # Currency/date formatters & customer aggregation
│   ├── types.ts                    # Shared TypeScript interfaces
│   ├── index.css                   # Tailwind v4 design tokens (light/dark)
│   ├── main.tsx                    # React entrypoint
│   └── App.tsx                     # Root state, IPC sync, shortcuts
├── tests/
│   └── core.test.mjs               # Node test suite for main-process services
├── GOOGLE_OAUTH_SETUP.md
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```
