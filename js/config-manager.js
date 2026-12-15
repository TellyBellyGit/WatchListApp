// ============================================================================
// CONFIG MANAGER — Stores Finnhub API key in localStorage (never in source code)
// ============================================================================
// Firebase is always configured via firebase-config.js (project-level).
// The Finnhub API key is stored per-browser, per-device and never touches a server.
// To use across devices, enter the same Finnhub key on each device.
// ============================================================================

const ConfigManager = {
  _STORAGE_KEY: 'stockwatchlist_config',

  // ---- Get current config ----
  get() {
    try {
      const raw = localStorage.getItem(this._STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  // ---- Save config ----
  save(config) {
    localStorage.setItem(this._STORAGE_KEY, JSON.stringify(config));
  },

  // ---- Clear config ----
  clear() {
    localStorage.removeItem(this._STORAGE_KEY);
  },

  // ---- Check if Finnhub key is configured ----
  hasFinnhubKey() {
    const config = this.get();
    if (config && config.finnhubKey && config.finnhubKey !== 'YOUR_FINNHUB_API_KEY_HERE') return true;
    // Fallback to global var for local dev with config.js
    if (typeof FINNHUB_API_KEY !== 'undefined' && FINNHUB_API_KEY && FINNHUB_API_KEY !== 'YOUR_FINNHUB_API_KEY_HERE') return true;
    return false;
  },

  // ---- Get Finnhub key (tries localStorage first, then global var) ----
  getFinnhubKey() {
    const config = this.get();
    if (config && config.finnhubKey) return config.finnhubKey;
    // Fallback to global var for local dev with config.js
    if (typeof FINNHUB_API_KEY !== 'undefined' && FINNHUB_API_KEY !== 'YOUR_FINNHUB_API_KEY_HERE') {
      return FINNHUB_API_KEY;
    }
    return null;
  },

  // ---- Save Finnhub key ----
  saveFinnhubKey(key) {
    const config = this.get() || {};
    config.finnhubKey = key;
    this.save(config);
  },

  // ---- Check if Alpha Vantage key is configured ----
  hasAlphaVantageKey() {
    const config = this.get();
    if (config && config.alphaVantageKey && config.alphaVantageKey !== 'YOUR_ALPHA_VANTAGE_API_KEY_HERE') return true;
    // Fallback to global var for local dev with config.js
    if (typeof ALPHA_VANTAGE_API_KEY !== 'undefined' && ALPHA_VANTAGE_API_KEY && ALPHA_VANTAGE_API_KEY !== 'YOUR_ALPHA_VANTAGE_API_KEY_HERE') return true;
    return false;
  },

  // ---- Get Alpha Vantage key (tries localStorage first, then global var) ----
  getAlphaVantageKey() {
    const config = this.get();
    if (config && config.alphaVantageKey) return config.alphaVantageKey;
    // Fallback to global var for local dev with config.js
    if (typeof ALPHA_VANTAGE_API_KEY !== 'undefined' && ALPHA_VANTAGE_API_KEY !== 'YOUR_ALPHA_VANTAGE_API_KEY_HERE') {
      return ALPHA_VANTAGE_API_KEY;
    }
    return null;
  },

  // ---- Save Alpha Vantage key ----
  saveAlphaVantageKey(key) {
    const config = this.get() || {};
    config.alphaVantageKey = key;
    this.save(config);
  },

  // ---- Check if Alpaca credentials are configured ----
  hasAlpacaKey() {
    const config = this.get();
    if (config && config.alpacaKeyId && config.alpacaSecretKey &&
      config.alpacaKeyId !== 'YOUR_ALPACA_KEY_ID' && config.alpacaSecretKey !== 'YOUR_ALPACA_SECRET_KEY') {
      return true;
    }
    // Fallback to global vars for local dev with config.js
    if (typeof ALPACA_KEY_ID !== 'undefined' && typeof ALPACA_SECRET_KEY !== 'undefined' &&
      ALPACA_KEY_ID && ALPACA_SECRET_KEY &&
      ALPACA_KEY_ID !== 'YOUR_ALPACA_KEY_ID' && ALPACA_SECRET_KEY !== 'YOUR_ALPACA_SECRET_KEY') {
      return true;
    }
    return false;
  },

  // ---- Get Alpaca credentials (tries localStorage first, then global vars) ----
  getAlpacaKey() {
    const config = this.get();
    if (config && config.alpacaKeyId && config.alpacaSecretKey) {
      return { keyId: config.alpacaKeyId, secretKey: config.alpacaSecretKey };
    }
    // Fallback to global vars for local dev with config.js
    if (typeof ALPACA_KEY_ID !== 'undefined' && typeof ALPACA_SECRET_KEY !== 'undefined' &&
      ALPACA_KEY_ID && ALPACA_SECRET_KEY) {
      return { keyId: ALPACA_KEY_ID, secretKey: ALPACA_SECRET_KEY };
    }
    return null;
  },

  // ---- Save Alpaca credentials ----
  saveAlpacaKey(keyId, secretKey) {
    const config = this.get() || {};
    config.alpacaKeyId = keyId;
    config.alpacaSecretKey = secretKey;
    this.save(config);
  }
};
