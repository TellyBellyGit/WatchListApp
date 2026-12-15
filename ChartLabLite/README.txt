CHARTLAB LITE V0.2
Extracted from ChartLab V0.22.5 — 15 December 2026

START HERE
1. Extract the entire ZIP into a folder. Keep the files and indicators folder together.
2. Open chart.html in Chrome or Edge (internet access is needed for ECharts 5.6.0).
3. Click the gear at the top right, then Demo Data, to test the layout without Alpaca.
4. For real data, open the gear and enter Alpaca key ID and secret, or import a private
   JSON-style api-config.js / .json file. Close settings, type a ticker and press Enter
   or Load. Keys are kept in memory only. Do not publish key files.

INTERFACE
One compact top row: ticker, ET date, back/forward calendar day, Load, 1m/5m/Daily,
Indicators, Fit, Stats, full screen and settings. Chart fills the rest of the viewport.
V0.2: the floating stats box is replaced by a compact hover-sensitive OHLCV row
under the chart title, left-aligned on the data-source line. Stats hides just the
OHLCV readout; data source stays on the right. EMA/VWAP values and other box
statistics are no longer displayed. Indicator plots and calculations are unchanged.
The vertical left drawing rail uses the original drawing-tools.js from ChartLab:
cursor/pan, buy/sell arrows, horizontal/vertical lines, trendline, rectangle, magnet,
eraser, undo and redo. Double-click a drawing for its properties. Delete removes a
selected drawing. Drawings use the original browser-local storage key and are scoped
by ticker, data source and interval. A shared origin can share that storage with ChartLab.
9 and 20 EMA and VWAP are enabled initially; optional 50/200 EMA and volume MA are
available from Indicators. Custom indicators are initially off, just as in the original.
Indicator settings opens the standard periods and original custom parameter controls.
The five original visual themes, SVG/canvas renderers, draggable price scale, two-axis
pan, mouse-wheel zoom, resizable volume panel and extended-hours shading are retained.
Daily candles do not display intraday VWAP. Default history: five trading sessions or
12 months on Daily. SIP retains the original free-plan 16-minute safety cutoff.
No automatic polling; Load requests fresh data. Historical interval switches may use
session cache; current-date interval switches may use data cached for up to 60 seconds.

STOCKWATCHLIST INTEGRATION
See INTEGRATION.md. URL parameters, same-origin JavaScript API, host-provided bars,
and a host callback for data requests are supported. No private key is in the archive.
The StockWatchlist application itself has not been modified.

TESTING AND LIMITATIONS
Original indicator files and drawing-tools.js are byte-for-byte unchanged.
Indicator preparation, module smoke tests, discovery, duplicate rejection, adding and
removing modules passed. JavaScript syntax checks passed. Browser control-flow tests
passed with a stubbed ECharts API and inline local scripts. This was not a real rendering
or real pointer-interaction test: the environment could not fetch the ECharts CDN or
contact Alpaca. Real charts, drawing behaviour, credentials and visual fidelity must be
verified in your browser. The source archive did not include a separate third-party
drawing library beyond the existing drawing module on top of ECharts; that module was
retained rather than introducing an unverified dependency.

DEVELOPMENT
Add a trusted indicator script to indicators/ and run node prepare-indicators.mjs.
This regenerates the script list and manifest. No application rebuild is required.
Run node test-indicators.mjs to check module discovery and calculation/presentation smoke
tests. signal-sources.js is only used by the development validator, not loaded at runtime.
The original full ChartLab indicator-development document is included as a reference;
its Signal Lab, replay and Firebase deployment sections do not apply to Lite.
