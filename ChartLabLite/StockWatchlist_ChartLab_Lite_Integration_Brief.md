# StockWatchlist × ChartLab Lite
## Coding-agent integration specification — V1.0

**Chart component:** ChartLab Lite V0.2  
**Source package:** `ChartLab_Lite_V0.2.zip` (15 December 2026)  
**Task:** Integrate the existing chart viewer into StockWatchlist without rebuilding the charting engine or disrupting existing watchlist functionality.

---

## 1. Objective and non-negotiable requirements

Use ChartLab Lite as the reusable chart viewer for StockWatchlist. A user should be able to select a ticker in StockWatchlist and open its chart immediately, without entering Alpaca credentials again. The chart should remain open for independent study, even when the watchlist selection changes or the watchlist is refreshed.

**Preserve the exact ChartLab Lite V0.2 appearance and behaviour.** Presentation is as important as functionality. Do not introduce a new charting library, redesign the interface, alter indicator calculations, or refactor unrelated StockWatchlist code. Make only changes needed for this integration.

Retain:

- Full-viewport chart with no redundant header, footer, sidebar or unused space; one compact top control bar.
- Existing left-hand vertical drawing toolbar, including trendlines, horizontal/vertical lines, rectangles, buy/sell markers, magnet snapping, erase, undo/redo and editable drawing properties. Use the supplied `drawing-tools.js` module; no separate third-party drawing library was identified in the source package.
- Ticker, optional date, previous/next day, Load, 1 min, 5 min and Daily controls, Indicators dropdown/settings, Fit, Stats, full screen and chart settings.
- 9 EMA, 20 EMA and VWAP enabled by default (VWAP is intraday only). Preserve optional 50 EMA, 200 EMA and Volume MA20, adjustable periods, existing styles/colours and all three custom indicator modules: RangePlot, TrendLockProPlus Final and TrendStructure Baseline Final V4.
- Existing themes, horizontal/vertical panning, zoom, price-scale manipulation, volume panel resizing, extended-hours shading and local drawing persistence.
- V0.2 compact OHLCV readout on the upper chart information row, left-aligned; data-source label on the right. Candle statistics update on hover; Stats hides only the readout. Do not reinstate the floating statistics box.

Do not add replay, Signal Lab, paper trading, scanner panels or company information to the chart viewer.

## 2. Recommended integration design

```text
StockWatchlist UI  ── selected ticker/date ──>  Chart viewer tab
      │                                            │
      └──────────── Shared market-data service <───┘
                           │
                    Cache / rate limits
                           │
                     Alpaca market data
```

**Preferred initial delivery:** add a clearly identifiable chart action to each StockWatchlist row (or reuse its existing chart action), opening a dedicated full-size browser tab. Preserve all other row actions and interactions. Do not fetch on hover. Do not close or change a chart tab when the originating watchlist row changes. A same-origin embedded panel can be added later if requested; it should use the same chart component and data service, not a separate implementation.

For the new tab, prefer a minimal same-origin host page containing a full-viewport iframe for ChartLab Lite. The host page can establish the shared data-provider callback before requesting a chart, without needing `window.opener`. It should have no visible extra toolbar or margins. Serve it and the chart under the same origin (scheme, host and port). A wrapper is a proposed integration mechanism, not an existing V0.2 file.

**First inspect StockWatchlist:** locate its actual chart action, technology stack, deployment model, market-data fetching/cache, credential management, existing routes and API restrictions. Reuse what exists. StockWatchlist's source code has not been supplied with this specification; do not assume any particular framework, backend, or service method names. Adapt the examples below to the actual application.

## 3. Install ChartLab Lite as a self-contained module

Extract the ZIP and copy the `ChartLabLite/` runtime directory into an appropriate static-assets directory, for example `/charts/`. Retain relative paths and do not merge its CSS into the watchlist's global stylesheet.

```text
/charts/
  chart.html
  chart.css
  chart-engine.js
  drawing-tools.js
  indicator-engine.js
  indicators/
    rangeplot.js
    trendlockproplus.js
    trendstructure.js
```

The viewer loads ECharts 5.6.0 from its existing CDN script reference. Ensure that the deployed site's CSP and network settings allow that script, or serve the same verified library version locally if needed. Retain the indicator script registration order in `chart.html`. The archive also contains `README.txt`, `INTEGRATION.md`, `INDICATOR-DEVELOPMENT.md`, `indicator-manifest.json`, `prepare-indicators.mjs`, `test-indicators.mjs`, `signal-sources.js` and an example indicator. Keep development files in source control; they are not needed by the production viewer. If changing the indicator list, run `node prepare-indicators.mjs` to regenerate script registration and the manifest.

## 4. Opening a chart

### Supported V0.2 URL parameters (existing)

```text
/charts/chart.html?ticker=RIVN
/charts/chart.html?ticker=RIVN&date=2026-12-11
/charts/chart.html?ticker=RIVN&interval=5m
/charts/chart.html?ticker=RIVN&interval=1d
```

| Parameter | Contract |
|---|---|
| `ticker` (alias `symbol`) | US stock ticker; uppercased; required to auto-load |
| `date` | `YYYY-MM-DD`; optional; defaults to today's US Eastern calendar date |
| `interval` | `1m` (default), `5m`, `1d` |
| `theme` | `classic`, `paper`, `minimal`, `dark`, `tv` |
| `stats=0` | Hide inline candle readout |
| `demo=1` | Synthetic data for testing; never represent as real market data |

A raw URL with ticker auto-loads immediately, using the built-in provider unless a host provider has already been attached. V0.2 standalone credentials are in-memory only, so raw URL navigation to a fresh tab does **not** by itself satisfy the zero-credential-prompt requirement. Use the wrapper/provider flow below for StockWatchlist integration.

### Suggested new-tab action in StockWatchlist (adapt to actual routing)

```js
function openStockChart(ticker, date, interval = '1m') {
  // Example route for the NEW host page, not chart.html itself.
  const url = new URL('/stock-chart.html', location.origin);
  url.searchParams.set('ticker', ticker);
  if (date) url.searchParams.set('date', date);
  url.searchParams.set('interval', interval);
  window.open(url.href, '_blank', 'noopener');
}
```

Invoke directly from a user click to avoid popup blocking. Validate incoming parameters, and use the actual deployment base path if the app is hosted in a subdirectory. Leave the date absent for today's ET date; do not derive it from the UK/browser local date. Do not silently substitute a previous trading session for weekends or holidays. Historical context may still be displayed; make the requested date and available bars clear.

## 5. Use the existing ChartLab Lite JavaScript API

The following methods are implemented in V0.2, verified against `chart-engine.js`:

| Method | Behaviour |
|---|---|
| `setDataProvider(fn)` | Installs a host callback for ticker/date/range/feed/interval loads; supersedes built-in Alpaca fetching. `null` restores built-in provider. |
| `load(ticker, date?, interval?)` | Loads the requested data; resolves to `true`/`false`. Omitted date uses ET today; interval defaults to `1m`. |
| `setBars({ticker,date,interval,bars,source})` | Draws supplied bars directly; returns input bar count. Validates, sorts and deduplicates; rejects future dates relative to selection. Does not install a provider for later requests. |
| `getState()` | Returns `{ticker,date,interval,barCount,source}` for the loaded/visible dataset. `barCount` reflects current visible bars, not necessarily all downloaded bars. |
| `setCredentials({keyId,secretKey})` | Fills standalone in-memory credential inputs. **Not recommended for integration.** |

### Wire the provider before first load

Use a blank iframe URL (no ticker or demo parameter) so the viewer does not attempt an initial unauthenticated Alpaca request. Register the iframe load listener before assigning its `src`. Access `contentWindow.ChartLabLite` after scripts initialize. Example for the **new** host page:

```html
<style>
  html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; }
  #stockChart { width: 100%; height: 100%; border: 0; display: block; }
</style>
<iframe id="stockChart" title="Stock chart" allowfullscreen></iframe>
```

```js
// In the host page, after the iframe element exists:
// Import/initialize the ACTUAL StockWatchlist data service first.
const params = new URLSearchParams(location.search);
const ticker = params.get('ticker') || params.get('symbol');
const date = params.get('date') || undefined;
const interval = params.get('interval') || '1m';
const frame = document.getElementById('stockChart');

frame.addEventListener('load', async () => {
  const chart = frame.contentWindow.ChartLabLite;
  if (!chart) {
    // Use the application's actual error handling; report initialization failure.
    throw new Error('ChartLab Lite did not initialize.');
  }
  chart.setDataProvider(async (request) => {
    // PLACEHOLDER: replace with the actual existing service adapter.
    // This service should share caching and keep secrets server-side.
    const bars = await watchlistDataService.getBars(request);
    return { bars, source: `StockWatchlist · ${request.feed.toUpperCase()}` };
  });
  if (ticker) {
    const ok = await chart.load(ticker, date, interval);
    if (!ok) {
      // Report load failure using the host's existing error handling.
      // The viewer also shows errors; never silently switch data providers.
    }
  }
});
frame.src = '/charts/chart.html'; // adjust to deployed base path
```

This example assumes the service returns a bar array; adapt if it returns an object. The callback must return an array or `{bars, source}`. Do not copy the placeholder service name into production without implementing it. If forwarding `theme` or `stats` parameters, add only those non-loading parameters to the iframe URL. The viewer API is same-origin; do not attempt direct cross-origin iframe access. A cross-origin secure bridge is not included and is outside this initial task.

**Optional cached-data shortcut:** once the provider is installed, use `chart.setBars({ticker, date, interval: '1m', bars: cachedBars, source: 'StockWatchlist · SIP'})` instead of the initial `load()` only if the cache fully satisfies the current request, including history, feed and freshness. Do not call both for the same initial display. All subsequent chart controls must still work through the provider.

## 6. Market-data contract and API-call management

The callback receives the following exact request fields from V0.2:

```js
{ ticker, date, interval, range, feed }
```

- `interval`: `1m`, `5m` or `1d`; Alpaca equivalents `1Min`, `5Min`, `1Day` if needed.
- `range`: intraday `1d` or `5d` (default); Daily `3mo`, `6mo`, `12mo` (default). Note: `range: '1d'` means one day of intraday history, while `interval: '1d'` means daily candles.
- `feed`: `sip` (default) or `iex`. Keep feed identity and provenance correct; do not substitute IEX for SIP silently or mix feeds.
- `date`: requested final US Eastern calendar date. Use America/New_York timezone, including daylight saving time. Intraday coverage is 04:00–20:00 ET, subject to available data and the selected range. Include adequate earlier candles for indicator warm-up; do not include bars after the requested date. Daily candles must represent the correct ET trading session. Do not label UTC midnight as the requested ET day without checking the conversion.

Accepted bar formats:

```js
// Normalized: time is Unix SECONDS or ISO timestamp, NOT milliseconds.
{ time: 1797348600, open: 2.10, high: 2.15, low: 2.08,
  close: 2.13, volume: 12500, vwap: 2.12 }

// Alpaca-style record (timestamp example is illustrative):
{ t: '2026-12-15T15:30:00Z', o: 2.10, h: 2.15, l: 2.08,
  c: 2.13, v: 12500, vw: 2.12 }
```

Return real bars of the requested timeframe, with finite OHLCV, nonnegative volume, valid high/low and correctly aligned timestamps. VWAP is optional but provide it when available. Do not fabricate candles or pad illiquid gaps. Preserve adjusted/unadjusted policy consistently with the watchlist and include it in the cache key where applicable. Sort/deduplicate at the service boundary; the viewer also sorts and deduplicates.

**Caching and limits:**

- Reuse the watchlist's existing data service and cache, avoiding duplicate downloads. Cache by ticker, interval, date/coverage, feed, and adjustment policy. Only reuse data when coverage and freshness are sufficient; a short scanner sample is not automatically enough for the chart.
- Deduplicate concurrent equivalent requests and share cache across tabs if the architecture permits (e.g. existing backend cache). A separate tab's in-memory JavaScript cache is not shared automatically.
- Preserve the existing application/API budget and rate-limiting rules. Account for pagination; do not introduce polling, hover-triggered downloads, unconditional retries or extra provider subscriptions. Indicator toggles/settings and drawings must not initiate market-data requests.
- The V0.2 built-in Alpaca provider uses a 16-minute SIP safety cutoff. The **host callback bypasses that fetcher and its cutoff/cache**, so the shared service must enforce the appropriate entitlement and cutoff itself. IEX is single-venue data, not consolidated SIP. Do not advertise delayed data as real-time. Use a stable, truthful source label (e.g. `StockWatchlist · SIP`) because drawing scope depends on it; show delay/freshness separately if necessary.
- Prefer historical cache reuse. For today's chart, honor a reasonable existing freshness policy and allow deliberate refresh. The provider API does not convey a separate force-refresh flag; if required to distinguish a manual Load from a cached interval switch, add a narrowly scoped, documented integration extension, not a rewrite.
- `load()` returns false while busy; `setBars()` throws while busy. If a host-controlled chart is reused for rapid ticker changes, serialize/coalesce requests so the latest intended ticker is eventually loaded; do not allow stale responses to overwrite newer selections. In separate independent chart tabs, use shared request deduplication instead.
- Handle empty data, holidays, no trading, authentication/entitlement failure, rate limits, offline/CDN failure and malformed bars visibly. No silent demo fallback, uncontrolled retry or false success.

## 7. Alpaca credential ownership and security

**One credential owner: StockWatchlist's market-data service.** ChartLab Lite must not require separate credential entry, storage or authentication in integrated mode. Reuse the watchlist's existing authorised session to call its market-data service. Prefer a protected server-side endpoint; store Alpaca secrets in server-side environment variables or a secret manager, not in deployed assets. The endpoint validates the request, enforces entitlement/rate limits, and returns only candles and non-sensitive source metadata. Use HTTPS and the existing authentication/authorization scheme.

If StockWatchlist is currently browser-only, inspect its actual credential mechanism first. A public static app cannot safely conceal long-lived secrets in JavaScript, localStorage, build-time frontend environment variables or an iframe. Use an existing secure backend or propose a minimal authenticated market-data proxy for approval. Do not silently weaken credential handling, hard-code secrets, or invent a deployed backend. A private local/browser-only mode, if explicitly accepted, is a separate security trade-off, not the preferred hosted integration.

Never transmit API keys or secrets in query strings, iframe URLs, logs, source control, publicly served config files, or `postMessage` payloads. Do not call `setCredentials()` in the normal integration path. Do not expose the provider's key in error text or responses. Keep the provider installed for all subsequent loads; on failure, report the error rather than falling back to direct browser Alpaca requests. In integrated mode, consider hiding/disabling only the standalone Alpaca connection section of settings using a narrowly scoped host-mode option, while leaving appearance, history, feed and indicator settings intact. This would be a new optional integration change; preserve standalone V0.2 behaviour.

## 8. Drawings and settings compatibility

The existing drawing module uses browser localStorage key `alpaca_echarts_drawings_v1`. The viewer scopes drawings by source, ticker and interval (not date). Preserve this behaviour; test that drawings remain associated with the correct ticker/source/timeframe and persist after reopening. Do not clear or migrate existing records without approval. Same-origin deployments may share the storage key with other ChartLab versions; use a consistent external source label and verify no collisions. Independent open tabs can have stale local drawing snapshots; test simultaneous edits and avoid claiming cross-tab synchronization unless implemented and verified. If needed, propose a minimal conflict-safe persistence change separately.

## 9. Implementation sequence

1. Inspect StockWatchlist source and identify its actual existing data/credential architecture, chart action and deployment base path. Preserve a working baseline and report any missing dependencies or blockers.
2. Copy ChartLab Lite V0.2 intact, serve it from the same origin, and verify its demo mode in a real browser. Do not alter the indicator or drawing modules.
3. Reuse or adapt the central market-data service to the callback contract. Add tests for timeframe, coverage, timestamps, entitlement, cutoff, cache and errors. If secure credential access is not available, surface the blocker before introducing a new backend or insecure workaround.
4. Implement the minimal chart host page and the StockWatchlist chart action. Wire `setDataProvider()` before the first request. Verify manual ticker entry, date navigation and all three interval controls.
5. Test real market data, visual parity, drawing behaviour, persistence and API request counts. Fix only integration-related defects; explicitly document any justified viewer-side changes.
6. Deliver the updated StockWatchlist, version increment according to its conventions, list of changed files, deployment instructions, test results and any known limitations. Keep the original ChartLab Lite V0.2 and StockWatchlist baseline recoverable.

## 10. Acceptance tests — required before completion

| Test | Expected result |
|---|---|
| Click a ticker | Dedicated full-viewport chart tab opens for that ticker; no extra header or credentials prompt. |
| Omit date / supply historical date | ET today is used when absent; selected historical date is honoured; no look-ahead data. Test UK/ET date boundary and DST. |
| 1m → 5m → Daily | Correct interval, history and feed are requested; chart updates; no extra credential prompt. Daily has no intraday VWAP. |
| Manual ticker/date controls | Enter/Load and previous/next day work through the host provider; dates beyond ET today rejected. |
| Appearance | Compare against original Lite V0.2 at desktop and resized dimensions; no dead space; original fonts, colours, themes and controls preserved. |
| V0.2 OHLCV row | Hover updates upper-left inline readout; Stats hides readout; source remains right-aligned; no floating box. |
| Indicators | Defaults correct; standard periods and all custom settings work; compare results with V0.2 on identical bars. No extra fetches. |
| Drawing tools | Left rail; create, edit, snap, erase, undo/redo, zoom/pan; persist after closing/reopening; test ticker/source/timeframe isolation. |
| Credentials | No secrets in URL, frontend bundles, browser storage introduced by integration, logs or chart messages; no direct Alpaca call from viewer in integrated mode. |
| Cache and rate limits | Reuse sufficient cached bars; one fetch for duplicate concurrent requests where supported; no hover/polling requests; pagination and budget respected. |
| Feed and delay | SIP/IEX correctly identified; host enforces entitlement/cutoff; no mixed or falsely live data. |
| Failures | Empty response, holiday, invalid ticker, expired session, rate limit, offline and missing chart script produce clear errors; no demo substitution. |
| Tab independence | Refresh/select other watchlist stocks without changing existing chart tabs. Test concurrent chart requests and drawings. |
| Regression | Existing watchlist scanning, filtering, sorting, refresh, settings and other chart actions (where applicable) continue to work. Standalone Lite remains usable. |

## 11. Source evidence and known limitations

This brief is based on the actual `ChartLab_Lite_V0.2.zip`: `INTEGRATION.md`, `README.txt`, `chart.html`, `chart-engine.js`, `drawing-tools.js`, and the archive's runtime file list. The public methods and range values were checked against the implementation. The wrapper route, central credential service adapter, click action, security controls and acceptance tests are proposed integration requirements, not features already implemented in StockWatchlist.

The original Lite release passed syntax, indicator and browser control-flow tests with a stubbed ECharts API. Real ECharts rendering, pointer/drawing interactions, actual Alpaca connectivity and final visual fidelity were not verified in that environment. The coding agent must perform those real-browser tests. StockWatchlist's code, credential mechanism and deployment architecture were not available when this brief was prepared; inspect them before choosing implementation details.

**Definition of done:** one click from StockWatchlist opens a persistent, uncluttered ChartLab Lite chart, using centrally managed market data, with no duplicate credentials, no unnecessary API calls and no degradation of the existing chart or watchlist.
