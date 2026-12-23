'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const { google } = require('googleapis');
const { GOOGLE_SCOPES } = require('./constants.cjs');

const AUTH_TIMEOUT_MS = 3 * 60 * 1000;

/**
 * Loads optional app-bundled Google Desktop OAuth credentials so end-users
 * can sign in with 1 click without creating their own Google Cloud project.
 * Reads either build/runtime env vars or gitignored `electron/oauth.defaults.json`.
 */
function loadBundledOAuthDefaults() {
  const envId = String(process.env.FILEBASE_GOOGLE_CLIENT_ID || '').trim();
  const envSecret = String(process.env.FILEBASE_GOOGLE_CLIENT_SECRET || '').trim();
  if (envId && envSecret) {
    return { clientId: envId, clientSecret: envSecret };
  }

  try {
    const defaultsPath = path.join(__dirname, '..', 'oauth.defaults.json');
    if (fs.existsSync(defaultsPath)) {
      const parsed = JSON.parse(fs.readFileSync(defaultsPath, 'utf8'));
      const clientId = String(parsed?.clientId || '').trim();
      const clientSecret = String(parsed?.clientSecret || '').trim();
      if (
        clientId &&
        clientSecret &&
        !clientId.startsWith('YOUR_') &&
        !clientSecret.startsWith('YOUR_')
      ) {
        return { clientId, clientSecret };
      }
    }
  } catch {
    // Ignore malformed optional defaults file
  }
  return null;
}

function renderCallbackHtml({ success, title, message }) {
  const accent = success ? '#0F6B4E' : '#B91C1C';
  const bgTint = success ? '#E8F3EE' : '#FEF2F2';
  const icon = success ? '&#10003;' : '&#33;';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>FileBase — ${title}</title>
  <style>
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      background: #F4F6F5; color: #111816;
    }
    .card {
      background: #fff; border: 1px solid #DCE3E0; border-radius: 12px;
      padding: 36px 40px; max-width: 420px; text-align: center;
      box-shadow: 0 8px 30px rgba(17, 24, 22, 0.08);
    }
    .badge {
      width: 52px; height: 52px; border-radius: 14px; margin: 0 auto 18px;
      background: ${bgTint}; color: ${accent}; font-size: 26px; font-weight: 700;
      display: grid; place-items: center;
    }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p { font-size: 14px; line-height: 1.5; color: #4A5854; margin: 0 0 18px; }
    .hint { font-size: 12px; color: #687773; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${icon}</div>
    <h1>${title}</h1>
    <p>${message}</p>
    <div class="hint">You can close this browser tab and return to FileBase.</div>
  </div>
</body>
</html>`;
}

/**
 * Handles Google OAuth 2.0 Desktop App authentication using a temporary
 * loopback HTTP server (127.0.0.1:0) with PKCE (S256) and CSRF state validation.
 * Tokens and client credentials remain strictly inside Electron's main process.
 */
class GoogleAuthService {
  constructor({ secureStore, openExternal }) {
    this.secureStore = secureStore;
    this.openExternal = openExternal;
    this._activeServer = null;
    this._activeTimer = null;
    this._activeReject = null;
  }

  async saveClientCredentials({ clientId, clientSecret }) {
    const cleanId = String(clientId || '').trim();
    const cleanSecret = String(clientSecret || '').trim();
    if (!cleanId) {
      throw new Error('Google OAuth Client ID is required.');
    }
    const existing = await this.secureStore.loadCredentials();
    const secretToSave = cleanSecret || existing.clientSecret || '';
    if (!secretToSave) {
      throw new Error('Google OAuth Client Secret is required for Desktop App OAuth.');
    }
    // If the user switched to a different Client ID, drop stale tokens
    const clientChanged = existing.clientId && existing.clientId !== cleanId;
    await this.secureStore.saveCredentials({
      clientId: cleanId,
      clientSecret: secretToSave,
      tokens: clientChanged ? null : existing.tokens || null,
      userEmail: clientChanged ? null : existing.userEmail || null,
    });
    return this.secureStore.getPublicState();
  }

  async _resolveClientCredentials() {
    const creds = await this.secureStore.loadCredentials();
    if (creds.clientId && creds.clientSecret) {
      return {
        clientId: creds.clientId,
        clientSecret: creds.clientSecret,
        tokens: creds.tokens || null,
        userEmail: creds.userEmail || null,
      };
    }
    const bundled = loadBundledOAuthDefaults();
    if (bundled) {
      return {
        clientId: bundled.clientId,
        clientSecret: bundled.clientSecret,
        tokens: creds.tokens || null,
        userEmail: creds.userEmail || null,
      };
    }
    return {
      clientId: '',
      clientSecret: '',
      tokens: creds.tokens || null,
      userEmail: creds.userEmail || null,
    };
  }

  async getAuthorizedClient() {
    const creds = await this._resolveClientCredentials();
    if (!creds.clientId || !creds.clientSecret) {
      const err = new Error('Google OAuth Client ID and Secret are not configured.');
      err.code = 'MISSING_CREDENTIALS';
      throw err;
    }
    if (!creds.tokens || (!creds.tokens.refresh_token && !creds.tokens.access_token)) {
      const err = new Error('Please sign in with your Google account.');
      err.code = 'NOT_AUTHENTICATED';
      throw err;
    }

    const oauth2Client = new google.auth.OAuth2(creds.clientId, creds.clientSecret);
    oauth2Client.setCredentials(creds.tokens);

    // Automatically persist refreshed access/refresh tokens securely
    oauth2Client.on('tokens', async (newTokens) => {
      try {
        const latest = await this.secureStore.loadCredentials();
        const merged = {
          ...(latest.tokens || {}),
          ...newTokens,
          refresh_token: newTokens.refresh_token || (latest.tokens && latest.tokens.refresh_token),
        };
        await this.secureStore.saveCredentials({ tokens: merged });
      } catch {
        // Non-fatal; in-memory client still holds valid access token
      }
    });

    return oauth2Client;
  }

  cancelActiveSignIn() {
    if (this._activeTimer) {
      clearTimeout(this._activeTimer);
      this._activeTimer = null;
    }
    if (this._activeServer) {
      try {
        this._activeServer.close();
      } catch {
        // ignore
      }
      this._activeServer = null;
    }
    if (this._activeReject) {
      const reject = this._activeReject;
      this._activeReject = null;
      reject(new Error('Sign-in was cancelled.'));
    }
  }

  async signIn({ mode = 'signin', allowDriveEdit = true } = {}) {
    this.cancelActiveSignIn();

    const creds = await this._resolveClientCredentials();
    if (!creds.clientId || !creds.clientSecret) {
      throw new Error(
        'Enter your Google OAuth Client ID and Client Secret in Settings before signing in.',
      );
    }

    const requestedScopes = allowDriveEdit
      ? GOOGLE_SCOPES
      : GOOGLE_SCOPES.filter((s) => s !== 'https://www.googleapis.com/auth/drive.file');
    const oauthPrompt = mode === 'signup' ? 'consent select_account' : 'consent';

    const state = crypto.randomBytes(24).toString('hex');
    const tempClient = new google.auth.OAuth2(creds.clientId, creds.clientSecret);
    const { codeVerifier, codeChallenge } = await tempClient.generateCodeVerifierAsync();

    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, arg) => {
        if (settled) return;
        settled = true;
        if (this._activeTimer) {
          clearTimeout(this._activeTimer);
          this._activeTimer = null;
        }
        if (this._activeServer) {
          try {
            this._activeServer.close();
          } catch {
            // ignore
          }
          this._activeServer = null;
        }
        this._activeReject = null;
        fn(arg);
      };

      this._activeReject = (err) => finish(reject, err);

      const server = http.createServer(async (req, res) => {
        try {
          if (!req.url || !req.url.startsWith('/oauth2callback')) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('Not found');
            return;
          }

          const addr = server.address();
          const callbackUrl = new URL(req.url, `http://127.0.0.1:${addr.port}`);
          const errorParam = callbackUrl.searchParams.get('error');
          const returnedState = callbackUrl.searchParams.get('state');
          const code = callbackUrl.searchParams.get('code');

          if (errorParam) {
            const errorDescription = callbackUrl.searchParams.get('error_description') || '';
            let friendlyTitle = 'Sign-In Cancelled';
            let friendlyMessage = `Google returned: ${escapeHtml(errorParam)}`;
            let ipcMessage = `Google sign-in failed: ${errorParam}`;

            if (errorParam === 'access_denied') {
              friendlyTitle = 'Access Denied (Error 403)';
              friendlyMessage =
                'Your Google account is not yet allowed to access this OAuth app. Open Google Cloud Console → Google Auth Platform → Audience (or OAuth consent screen → Test users), add your Gmail address under Test users, save, and sign in again.';
              ipcMessage =
                'Google returned 403 access_denied. Add your Gmail under Test users in Google Cloud Console (Audience → Test users), save, wait ~30 seconds, then try signing in again.';
            } else if (errorParam === 'org_internal') {
              friendlyTitle = 'Internal App Only (Error 403)';
              friendlyMessage =
                'Your OAuth consent screen Audience is set to Internal. Switch it to External in Google Cloud Console → Audience, add your Gmail under Test users, and try again.';
              ipcMessage =
                'Google returned 403 org_internal. Change OAuth Audience from Internal to External in Google Cloud Console and add your Gmail as a Test user.';
            } else if (errorDescription) {
              friendlyMessage = `${escapeHtml(errorParam)}: ${escapeHtml(errorDescription)}`;
              ipcMessage = `Google sign-in failed (${errorParam}): ${errorDescription}`;
            }

            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              renderCallbackHtml({
                success: false,
                title: friendlyTitle,
                message: friendlyMessage,
              }),
            );
            finish(reject, new Error(ipcMessage));
            return;
          }

          if (!code || returnedState !== state) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              renderCallbackHtml({
                success: false,
                title: 'Invalid Response',
                message: 'Security state mismatch or missing authorization code.',
              }),
            );
            finish(reject, new Error('OAuth callback failed security validation.'));
            return;
          }

          const redirectUri = `http://127.0.0.1:${addr.port}/oauth2callback`;
          const oauth2Client = new google.auth.OAuth2(
            creds.clientId,
            creds.clientSecret,
            redirectUri,
          );

          const { tokens } = await oauth2Client.getToken({
            code,
            codeVerifier,
            redirect_uri: redirectUri,
          });
          oauth2Client.setCredentials(tokens);

          let userEmail = null;
          try {
            const oauth2Api = google.oauth2({ version: 'v2', auth: oauth2Client });
            const info = await oauth2Api.userinfo.get();
            userEmail = info.data && info.data.email ? info.data.email : null;
          } catch {
            // Optional nicety; proceed without email if userinfo fails
            if (tokens.id_token) {
              try {
                const payload = JSON.parse(
                  Buffer.from(tokens.id_token.split('.')[1], 'base64url').toString('utf8'),
                );
                userEmail = payload.email || null;
              } catch {
                // ignore
              }
            }
          }

          await this.secureStore.saveCredentials({
            tokens: {
              ...tokens,
              refresh_token: tokens.refresh_token || (creds.tokens && creds.tokens.refresh_token),
            },
            userEmail,
          });

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackHtml({
              success: true,
              title: 'Connected to FileBase',
              message: userEmail
                ? `Signed in as <strong>${escapeHtml(userEmail)}</strong>. Your Google Sheet sync is ready.`
                : 'Your Google account is now securely connected to FileBase.',
            }),
          );

          finish(resolve, await this.secureStore.getPublicState());
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackHtml({
              success: false,
              title: 'Sign-In Error',
              message: escapeHtml(err && err.message ? err.message : 'Token exchange failed.'),
            }),
          );
          finish(reject, err);
        }
      });

      this._activeServer = server;
      server.on('error', (err) => finish(reject, err));

      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const redirectUri = `http://127.0.0.1:${addr.port}/oauth2callback`;
        const authClient = new google.auth.OAuth2(
          creds.clientId,
          creds.clientSecret,
          redirectUri,
        );
        const authUrl = authClient.generateAuthUrl({
          access_type: 'offline',
          prompt: oauthPrompt,
          scope: requestedScopes,
          state,
          code_challenge: codeChallenge,
          code_challenge_method: 'S256',
          redirect_uri: redirectUri,
        });

        Promise.resolve(this.openExternal(authUrl)).catch((err) => {
          finish(reject, new Error(`Could not open browser: ${err.message}`));
        });
      });

      this._activeTimer = setTimeout(() => {
        finish(reject, new Error('Google sign-in timed out after 3 minutes. Please try again.'));
      }, AUTH_TIMEOUT_MS);
    });
  }

  async signOut() {
    this.cancelActiveSignIn();
    try {
      const creds = await this._resolveClientCredentials();
      const tokenToRevoke =
        creds.tokens && (creds.tokens.refresh_token || creds.tokens.access_token);
      if (tokenToRevoke && creds.clientId && creds.clientSecret) {
        const oauth2Client = new google.auth.OAuth2(creds.clientId, creds.clientSecret);
        await oauth2Client.revokeToken(tokenToRevoke);
      }
    } catch {
      // Offline or already revoked; clear locally anyway
    }
    await this.secureStore.clearTokens();
    return this.secureStore.getPublicState();
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

module.exports = { GoogleAuthService, renderCallbackHtml, loadBundledOAuthDefaults };
