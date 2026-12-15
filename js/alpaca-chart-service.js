// ============================================================================
// ALPACA CHART DATA SERVICE — ChartLab Lite V0.2 data provider adapter
//
// Provides market data to ChartLab Lite via its setDataProvider() interface.
// Uses the existing Alpaca credentials managed by ConfigManager (localStorage).
// No credentials are exposed in URLs, query strings, or postMessage payloads.
// SIP feed only (no IEX fallback). Respects the free plan's 15-minute SIP cutoff.
// ============================================================================

const ALPACA_BASE = 'https://data.alpaca.markets/v2';

const INTERVAL_MAP = {
  '1m': '1Min',
  '5m': '5Min',
  '1d': '1Day',
};

const RANGE_DAYS = {
  '1d': 1,
  '5d': 7,
  '3mo': 90,
  '6mo': 180,
  '12mo': 365,
};

const barCache = new Map();
const CACHE_MAX_ENTRIES = 50;

// Invalidate any previously cached datasets that may have been truncated
// by the ET→UTC timestamp bug (candles stopping at 15:00 ET instead of 20:00 ET).
barCache.clear();
const INTRADAY_CACHE_TTL_MS = 60 * 1000;
const DAILY_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const inflight = new Map();

function getETDateString(ms) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

// Convert a wall-clock ET hour on a given date to the correct UTC timestamp.
// Uses the same iterative offset-correction algorithm as ChartLab Lite's
// chart-engine.js etDateTime(), correctly handling EST/EDT daylight saving.
const etPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function getEasternSessionInfo(unixSeconds) {
  const d = new Date(unixSeconds * 1000);
  const parts = etPartsFormatter.formatToParts(d);
  const getPart = (type) => parts.find((p) => p.type === type)?.value || '00';
  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const hour = parseInt(getPart('hour'), 10) % 24;
  const minute = parseInt(getPart('minute'), 10);
  const second = getPart('second');
  const totalMinutes = hour * 60 + minute;
  let session = 'AFTER-HOURS';
  if (totalMinutes >= 4 * 60 && totalMinutes < 9 * 60 + 30) {
    session = 'PRE-MARKET';
  } else if (totalMinutes >= 9 * 60 + 30 && totalMinutes < 16 * 60) {
    session = 'REGULAR';
  }
  const dateET = `${year}-${month}-${day}`;
  const timeET = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${second}`;
  return {
    dateET,
    timeET,
    timestampET: `${dateET} ${timeET} ET`,
    session,
  };
}

// Convert ET wall-clock hour to UTC timestamp via iterative offset correction.
// Matches ChartLab Lite's etDateTime(): misinterpret the wall-clock as UTC,
// convert back to ET to measure the offset, then add it back. Three iterations
// handles DST transition edge cases.
function etDateTime(day, hour = 0) {
  const target = Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
  let ms = target;
  for (let i = 0; i < 3; i++) {
    const p = getEasternSessionInfo(ms / 1000);
    const represented = Date.parse(`${p.dateET}T${p.timeET}Z`);
    ms += target - represented;
  }
  return new Date(ms);
}

function shiftDayBack(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function shiftDayForward(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function buildTimeRange(selectedDate, interval, range) {
  const daily = interval === '1d';
  const startDay = daily ? shiftDayBack(selectedDate, RANGE_DAYS[range] || 365) : shiftDayBack(selectedDate, range === '5d' ? 10 : 0);
  const startMs = etDateTime(startDay, daily ? 0 : 4).getTime();
  let endMs;
  if (daily) {
    endMs = etDateTime(shiftDayForward(selectedDate, 1), 0).getTime() - 1;
  } else {
    endMs = etDateTime(selectedDate, 20).getTime();
  }

  const nowMs = Date.now();
  const safeSipCutoffMs = nowMs - 16 * 60 * 1000;
  if (endMs > safeSipCutoffMs) {
    endMs = safeSipCutoffMs;
  }

  if (endMs <= startMs) {
    return null;
  }

  return { start: new Date(startMs).toISOString(), end: new Date(endMs).toISOString() };
}

function cacheKey(ticker, date, interval, range, feed) {
  return JSON.stringify([ticker, date, interval, range, feed, 'split']);
}

function cacheGet(key) {
  const entry = barCache.get(key);
  if (!entry) return null;
  const now = Date.now();
  const ttl = entry.interval === '1d' ? DAILY_CACHE_TTL_MS : INTRADAY_CACHE_TTL_MS;
  const isToday = entry.date === getETDateString(Date.now());
  if (isToday && now - entry.at > ttl) {
    barCache.delete(key);
    return null;
  }
  return entry;
}

function cacheSet(key, bars, interval, date) {
  if (barCache.size >= CACHE_MAX_ENTRIES) {
    const firstKey = barCache.keys().next().value;
    if (firstKey !== undefined) barCache.delete(firstKey);
  }
  barCache.set(key, { bars, at: Date.now(), interval, date });
}

async function fetchAlpacaBars({ ticker, date, interval, range, feed = 'sip' }) {
  const key = cacheKey(ticker, date, interval, range, feed);

  if (inflight.has(key)) {
    return inflight.get(key);
  }

  const cached = cacheGet(key);
  if (cached) {
    return { bars: cached.bars, source: 'StockWatchlist · SIP (cached)' };
  }

  const rangeObj = buildTimeRange(date, interval, range);
  if (!rangeObj) {
    return { bars: [], source: 'StockWatchlist · SIP' };
  }

  const timeframe = INTERVAL_MAP[interval] || '1Min';
  const url = new URL(`${ALPACA_BASE}/stocks/${encodeURIComponent(ticker)}/bars`);
  url.searchParams.set('timeframe', timeframe);
  url.searchParams.set('start', rangeObj.start);
  url.searchParams.set('end', rangeObj.end);
  url.searchParams.set('limit', '10000');
  url.searchParams.set('adjustment', 'split');
  url.searchParams.set('feed', feed);

  const configMgr = (typeof ConfigManager !== 'undefined' && ConfigManager.getAlpacaKey)
    ? ConfigManager
    : (window.ConfigManager && window.ConfigManager.getAlpacaKey ? window.ConfigManager : null);
  const creds = configMgr ? configMgr.getAlpacaKey() : null;
  if (!creds || !creds.keyId || !creds.secretKey) {
    throw new Error('Alpaca credentials not configured. Open Settings and enter your Alpaca Key ID and Secret Key.');
  }

  const promise = (async () => {
    let allRawBars = [];
    let pageToken = null;
    let pageCount = 0;

    do {
      pageCount++;
      const pageUrl = new URL(url.toString());
      if (pageToken) {
        pageUrl.searchParams.set('page_token', pageToken);
      }

      const response = await fetch(pageUrl.toString(), {
        method: 'GET',
        headers: {
          'APCA-API-KEY-ID': creds.keyId,
          'APCA-API-SECRET-KEY': creds.secretKey,
          'Accept': 'application/json',
        },
      });

      if (!response.ok) {
        let detail = '';
        try {
          const errJson = await response.json();
          detail = errJson.message || JSON.stringify(errJson);
        } catch (_) {
          detail = response.statusText;
        }
        if (response.status === 401 || response.status === 403) {
          throw new Error('Alpaca authentication or feed permission denied. Check your API key and secret.');
        }
        throw new Error(`Alpaca API error (${response.status}): ${detail}`);
      }

      const data = await response.json();
      const pageBars = Array.isArray(data.bars) ? data.bars : [];
      allRawBars = allRawBars.concat(pageBars);
      pageToken = data.next_page_token || null;
    } while (pageToken);

    const bars = allRawBars.map((b) => ({
      time: Math.floor(new Date(b.t).getTime() / 1000),
      open: Number(b.o),
      high: Number(b.h),
      low: Number(b.l),
      close: Number(b.c),
      volume: Number(b.v),
      vwap: b.vw ?? '',
    }));

    cacheSet(key, bars, interval, date);
    inflight.delete(key);
    return { bars, source: `StockWatchlist · SIP` };
  })();

  inflight.set(key, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(key);
  }
}

const AlpacaChartService = {
  async getBars(request) {
    const { ticker, date, interval, range, feed } = request;
    if (!ticker) {
      throw new Error('Missing ticker.');
    }
    const result = await fetchAlpacaBars({
      ticker: String(ticker).trim().toUpperCase(),
      date: date || undefined,
      interval: interval || '1m',
      range: range || (interval === '1d' ? '12mo' : '1d'),
      feed: feed || 'sip',
    });
    return result;
  },
};

window.AlpacaChartService = AlpacaChartService;