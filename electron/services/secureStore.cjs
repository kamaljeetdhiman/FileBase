'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_SETTINGS, buildSheetUrl } = require('./constants.cjs');

/**
 * Atomic JSON write helper to prevent corrupting local state on power loss / crash.
 */
function writeFileAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, data);
  fs.renameSync(tmpPath, filePath);
}

/**
 * Manages non-secret UI/app preferences (settings.json) and OS-encrypted
 * Google OAuth credentials/tokens (credentials.enc) via Electron safeStorage.
 *
 * Uses the async safeStorage API when available (required for Electron 46+)
 * and falls back to synchronous safeStorage on older Electron releases.
 */
class SecureStore {
  constructor({ userDataDir, safeStorage, hasBundledOAuth = false }) {
    this.userDataDir = userDataDir;
    this.safeStorage = safeStorage;
    this.hasBundledOAuth = Boolean(hasBundledOAuth);
    this.settingsPath = path.join(userDataDir, 'settings.json');
    this.credentialsPath = path.join(userDataDir, 'credentials.enc');
    this.settings = this._loadSettings();
    this._memoryCredentials = null;
    this._credentialsLoaded = false;
    this._encryptionAvailable = false;
  }

  _loadSettings() {
    try {
      if (fs.existsSync(this.settingsPath)) {
        const raw = fs.readFileSync(this.settingsPath, 'utf8');
        const parsed = JSON.parse(raw);
        return { ...DEFAULT_SETTINGS, ...parsed };
      }
    } catch {
      // Fall back to defaults if corrupted
    }
    return { ...DEFAULT_SETTINGS };
  }

  saveSettings(patch = {}) {
    this.settings = { ...this.settings, ...patch };
    writeFileAtomic(this.settingsPath, JSON.stringify(this.settings, null, 2));
    return this.getSettings();
  }

  getSettings() {
    return {
      ...this.settings,
      sheetUrl: buildSheetUrl(this.settings.sheetId, this.settings.numericSheetId),
    };
  }

  async checkEncryptionAvailable() {
    if (!this.safeStorage) {
      this._encryptionAvailable = false;
      return false;
    }
    if (typeof this.safeStorage.isAsyncEncryptionAvailable === 'function') {
      try {
        this._encryptionAvailable = await this.safeStorage.isAsyncEncryptionAvailable();
        return this._encryptionAvailable;
      } catch {
        // Fallback below
      }
    }
    if (typeof this.safeStorage.isEncryptionAvailable === 'function') {
      try {
        this._encryptionAvailable = Boolean(this.safeStorage.isEncryptionAvailable());
        return this._encryptionAvailable;
      } catch {
        this._encryptionAvailable = false;
        return false;
      }
    }
    this._encryptionAvailable = false;
    return false;
  }

  async _encrypt(plainText) {
    const available = await this.checkEncryptionAvailable();
    if (!available) {
      throw new Error(
        'OS credential encryption (Electron safeStorage) is unavailable on this system. Tokens cannot be persisted securely.',
      );
    }
    if (typeof this.safeStorage.encryptStringAsync === 'function') {
      return await this.safeStorage.encryptStringAsync(plainText);
    }
    return this.safeStorage.encryptString(plainText);
  }

  async _decrypt(buffer) {
    if (typeof this.safeStorage.decryptStringAsync === 'function') {
      const { result, shouldReEncrypt } = await this.safeStorage.decryptStringAsync(buffer);
      return { result, shouldReEncrypt: Boolean(shouldReEncrypt) };
    }
    return {
      result: this.safeStorage.decryptString(buffer),
      shouldReEncrypt: false,
    };
  }

  async loadCredentials() {
    if (this._credentialsLoaded) {
      return this._memoryCredentials ? { ...this._memoryCredentials } : {};
    }
    this._credentialsLoaded = true;
    await this.checkEncryptionAvailable();

    try {
      if (!fs.existsSync(this.credentialsPath)) {
        this._memoryCredentials = {};
        return {};
      }
      if (!this._encryptionAvailable) {
        this._memoryCredentials = {};
        return {};
      }
      const encrypted = fs.readFileSync(this.credentialsPath);
      const { result, shouldReEncrypt } = await this._decrypt(encrypted);
      const parsed = JSON.parse(result);
      this._memoryCredentials = parsed && typeof parsed === 'object' ? parsed : {};
      if (shouldReEncrypt) {
        await this.saveCredentials(this._memoryCredentials);
      }
      return { ...this._memoryCredentials };
    } catch {
      this._memoryCredentials = {};
      return {};
    }
  }

  async saveCredentials(patch = {}) {
    const current = await this.loadCredentials();
    const next = { ...current, ...patch };
    // Strip undefined fields so tokens can be removed cleanly with null
    for (const key of Object.keys(next)) {
      if (next[key] === undefined) delete next[key];
    }
    const serialized = JSON.stringify(next);
    const encrypted = await this._encrypt(serialized);
    writeFileAtomic(this.credentialsPath, encrypted);
    this._memoryCredentials = next;
    this._credentialsLoaded = true;
    return { ...next };
  }

  async clearTokens() {
    return this.saveCredentials({
      tokens: null,
      userEmail: null,
    });
  }

  async clearAllCredentials() {
    this._memoryCredentials = {};
    this._credentialsLoaded = true;
    if (fs.existsSync(this.credentialsPath)) {
      fs.unlinkSync(this.credentialsPath);
    }
  }

  /**
   * Returns a sanitized snapshot safe to send to the renderer process.
   * NEVER exposes clientSecret, access_token, or refresh_token.
   */
  async getPublicState() {
    const creds = await this.loadCredentials();
    const tokens = creds.tokens || null;
    const hasTokens = Boolean(tokens && (tokens.refresh_token || tokens.access_token));
    const hasCustomOAuth = Boolean(creds.clientId && creds.clientSecret);
    return {
      settings: this.getSettings(),
      auth: {
        encryptionAvailable: this._encryptionAvailable,
        hasBundledOAuth: this.hasBundledOAuth,
        hasOAuthConfig: this.hasBundledOAuth || hasCustomOAuth,
        hasClientId: Boolean(creds.clientId),
        clientId: creds.clientId || '',
        hasClientSecret: Boolean(creds.clientSecret),
        hasGeminiApiKey: Boolean(creds.geminiApiKey),
        isAuthenticated: hasTokens,
        hasRefreshToken: Boolean(tokens && tokens.refresh_token),
        userEmail: creds.userEmail || null,
      },
    };
  }
}

module.exports = { SecureStore, writeFileAtomic };
