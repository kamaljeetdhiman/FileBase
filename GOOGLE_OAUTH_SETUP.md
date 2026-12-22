# Google Cloud OAuth 2.0 Setup Guide (Free — No Billing Required)

FileBase stores every transaction directly in a Google Sheet inside your Google Drive using the official **Google Sheets API v4**. Creating your own Desktop App OAuth 2.0 Client ID is completely **free** and does **not** require a credit card or billing account.

Follow these steps once (takes about 3–4 minutes):

---

## Step 1: Create a Google Cloud Project

1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Sign in with the Google account you want to use with FileBase.
3. Click the project dropdown in the top bar (next to "Google Cloud") → **New Project**.
4. Name it **`FileBase Ledger`** (or any name you like) → click **Create**.
5. Wait a few seconds, then select **`FileBase Ledger`** from the project dropdown.

> No billing account is needed. Both the Google Sheets API and OAuth 2.0 Desktop credentials work on the free tier.

---

## Step 2: Enable the Google Sheets API

1. In the left navigation menu, go to **APIs & Services → Library**.
2. Search for **`Google Sheets API`**.
3. Click **Google Sheets API** → click **Enable**.

*(Optional: you do **not** need the Google Drive API — FileBase uses the Sheets API v4 directly for creating, connecting, reading, appending, updating, and deleting rows.)*

---

## Step 3: Configure the OAuth Consent Screen

1. In the left navigation menu, go to **APIs & Services → OAuth consent screen** (or **Google Auth Platform → Overview** in the newer console UI).
2. Click **Get Started** (or choose **External** → **Create**).
3. Fill in the required fields:
   - **App name:** `FileBase`
   - **User support email:** your Gmail address
   - **Developer contact email:** your Gmail address
4. **Audience:** Choose **External** (for personal `@gmail.com` accounts) or **Internal** (if you use Google Workspace).
5. **Test Users (important for External apps in Testing mode!):**
   - Go to **Audience** (or scroll to **Test users** on the consent screen).
   - Click **+ Add Users** and add your own Gmail address (and any staff member's Gmail who will use FileBase).
   - Save.
6. **Scopes (Data Access):**
   - Add `https://www.googleapis.com/auth/spreadsheets` (See, edit, create, and delete your Google Sheets spreadsheets)
   - Plus standard `openid` and `email` scopes (FileBase requests these during login so it can display which account is signed in).

> **Tip about Testing mode:** In Google Cloud's **Testing** mode, refresh tokens for External apps expire after **7 days**. To stay signed in indefinitely without re-authenticating every week, you can either click **Publish App** under **Audience** (you'll see a harmless "Google hasn't verified this app" screen once during login — click *Advanced → Go to FileBase (unsafe)* for your own personal app), or simply sign in again when FileBase shows **Reconnect Google**.

---

## Step 4: Create a Desktop App OAuth 2.0 Client ID

1. Go to **APIs & Services → Credentials** (or **Google Auth Platform → Clients**).
2. Click **+ Create Credentials → OAuth client ID** (or **Create client**).
3. Set **Application type** to **`Desktop app`**.
4. Name it **`FileBase Windows Desktop`**.
5. Click **Create**.
6. A dialog will show your:
   - **Client ID** (looks like `1234567890-abcdefg.apps.googleusercontent.com`)
   - **Client Secret** (looks like `GOCSPX-...`)
7. Copy both values (you can also click **Download JSON** for safekeeping).

> **Do NOT choose "Web application".** Choosing **`Desktop app`** automatically authorizes loopback redirects (`http://127.0.0.1:<port>/oauth2callback`), so FileBase needs zero manual redirect URI configuration and no public server.

---

## Step 5: Connect FileBase

1. Launch **FileBase**.
2. On the **Welcome to FileBase** screen (or inside **Settings** gear icon):
   - Paste your **Client ID** and **Client Secret**.
   - Click **Sign in with Google**.
3. Your default web browser opens Google's sign-in page. Select your account and grant access to Google Sheets.
4. Once the browser shows **"Connected to FileBase"**, close the tab and return to the app.
5. Choose either:
   - **Create New Ledger Sheet** — creates a formatted **`Business Ledger`** spreadsheet in your Drive with header row `ID | Date | Customer Name | Item Name | Quantity | Unit Price | Total Price | Notes | Updated At`, **OR**
   - **Connect Existing Sheet** — paste the URL or Spreadsheet ID of an existing Google Sheet.

Your credentials and refresh token are encrypted locally using Electron `safeStorage` (Windows DPAPI) and stored inside Electron's user data folder (`%APPDATA%\filebase\credentials.enc`). They are never exposed to the React UI or written in plaintext.

---

## Troubleshooting

- **Error 403 (`access_denied`): "Access blocked: FileBase has not completed the Google verification process"** → Open [Google Auth Platform → Audience](https://console.cloud.google.com/auth/audience) (or **APIs & Services → OAuth consent screen**), scroll to **Test users**, click **+ Add users**, add the exact Gmail address you are signing in with, click **Save**, wait ~30 seconds, and try again.
- **Error 403 (`org_internal`)** → Your OAuth consent screen **Audience** was set to *Internal*. Switch it to *External* and add your Gmail address under **Test users**.
- **Error 403: "Google Sheets API has not been used in project ... before or it is disabled"** → Enable **Google Sheets API** in [API Library](https://console.cloud.google.com/apis/library/sheets.googleapis.com) and wait 30–60 seconds.
- **Lost connection / offline?** → Keep entering transactions normally! FileBase saves everything immediately to `cache.json` and auto-syncs to Google Sheets once internet returns.
