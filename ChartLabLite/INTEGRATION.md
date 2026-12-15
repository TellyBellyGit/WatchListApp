# StockWatchlist integration

Keep ChartLab Lite as an independent folder in your app, e.g. `/charts/`.

## 1. Open by URL

```js
const url = new URL('./charts/chart.html', location.href);
url.searchParams.set('ticker', 'RIVN');
// Optional: url.searchParams.set('date', '2026-12-11');
// Optional: url.searchParams.set('interval', '5m');
window.open(url, '_blank', 'noopener');
```

Supported parameters: `ticker` (or `symbol`), `date` (`YYYY-MM-DD`, US Eastern),
`interval` (`1m`, `5m`, `1d`), `theme` (`classic`, `paper`, `minimal`, `dark`, `tv`),
`stats=0` to hide the inline OHLCV readout, `demo=1` for synthetic test data.
If date is omitted, today's US Eastern calendar date is used. Weekends are not
silently relabelled as the previous trading session. The original five-session history
may contain earlier sessions. URL auto-load requires credentials or a subsequent host
integration; on a new standalone tab without keys, enter/import them and press Load.

## 2. Embed in an iframe (same origin)

```html
<iframe id="stockChart" src="./charts/chart.html"
  style="width:100%;height:100%;border:0;display:block" allowfullscreen></iframe>
```

Give the iframe's parent a definite height. To avoid unnecessary downloads, supply the
existing candles or a host data-provider callback after the frame's load event.

```js
const frame = document.getElementById('stockChart');
// Run once the iframe has loaded:
const chart = frame.contentWindow.ChartLabLite;
chart.setBars({
  ticker: 'RIVN',
  date: '2026-12-11',
  interval: '1m',
  source: 'StockWatchlist',
  bars: existingCandles
});
```

The array accepts normalized `{time, open, high, low, close, volume, vwap?}`
with Unix **seconds** (or an ISO timestamp) or Alpaca `{t,o,h,l,c,v,vw?}` records.
Bars should be the requested interval, timestamped correctly, and may include prior
sessions for EMA warm-up. Future-dated bars relative to the selected date are rejected.
The chart sorts and deduplicates by time. Supply real, validated data from your app.

## 3. Use your watchlist's own data service

Provide a function that returns an array of bars or `{bars,source}`. This callback is
used for ticker loads, date navigation and interval switches instead of Alpaca calls.
The host owns the fetching, caching and credentials. Example (replace the placeholder
function with your application's existing service):

```js
chart.setDataProvider(async ({ ticker, date, interval, range, feed }) => {
  const bars = await watchlistDataService.getBars({ ticker, date, interval, range, feed });
  return { bars, source: 'StockWatchlist' };
});
await chart.load('RIVN', '2026-12-11', '1m');
```

`chart.load(ticker, date?, interval?)` returns a promise resolving to true/false.
`chart.setBars(...)` returns the number of supplied bars. `chart.getState()` reports the
loaded ticker, requested end date of the loaded dataset, interval, bar count and source.
`chart.setDataProvider(null)` restores the built-in Alpaca provider. For a private
same-origin app you may optionally use `chart.setCredentials({keyId,secretKey})`;
prefer the data-provider approach over giving browser code secrets. Do not pass keys
in URL parameters, public scripts or source control. All cross-window examples assume
same-origin access; cross-origin embedding requires an explicit secure bridge, not included.

## 4. Hosting

Deploy only `chart.html`, `chart.css`, `chart-engine.js`, `drawing-tools.js`,
`indicator-engine.js` and the trusted scripts in `indicators/`. The original ECharts CDN
reference remains. The other files are documentation and optional developer tooling.
To add indicators, run `node prepare-indicators.mjs` before copying the runtime files.
