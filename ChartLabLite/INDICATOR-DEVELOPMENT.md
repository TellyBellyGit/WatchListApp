# ChartLab indicator modules — interface v1

Applies to ChartLab V0.22.4. Give this document and `examples/sma-demo.js` to a developer or coding AI when commissioning an indicator. Existing files in `indicators/` are additional reference examples. The core platform need not be changed for a compatible price/volume overlay.

## Install, update, disable, remove

1. Put a trusted, self-contained classic JavaScript file in `indicators/`. Use a lowercase filename with letters, digits, hyphens or underscores (e.g. `atr-expansion.js`). Do not place configs, credentials, backup scripts, example files or dependencies there. All top-level `.js` files in this directory are considered for public deployment. Non-JS files and subdirectories are ignored. Keep private data outside this directory.
2. Run `Deploy.bat`. The existing build discovers, validates and copies modules, writes `indicator-manifest.json`, and regenerates only the marked indicator script block in `chart.html` and the hosted index. No manual HTML or manifest edits. Hash-versioned URLs change when the module content changes, helping prevent stale cached scripts.
3. Refresh ChartLab. The new indicator appears in the existing Indicators dialog and quick visibility menu. New modules should default to `enabled:false`, so installation need not alter the appearance of existing charts.
4. To update, replace that one file, keeping its unique ID and filename stable, increment its independent version, and redeploy. To disable, use the existing visibility switch. To remove, move its file out of `indicators/` and redeploy. Keep a previous copy outside the folder for rollback.
5. For local HTML use without deploying, run `Prepare_Indicators.bat` first. This runs the same validation and rebuilds the local script list. No Firebase connection is required. The example module is outside `indicators/` and not deployed unless you explicitly copy it there.

The existing three indicators retain their established load order (RangePlot, TrendLockProPlus, TrendStructure); additional modules load in alphabetical filename order. TrendStructure relies on TrendLock's prior chart series for visual arrow stacking. Do not rename the existing modules casually. Signal Lab discovers signal-capable modules automatically in V0.22.4. Existing TrendLockProPlus and TrendStructure are supported by compatibility adapters; their original files are unchanged. Other indicators can remain visual-only or declare the optional signal contract below.

## Registration contract

Use a self-contained classic script wrapped in an IIFE, `(function(global){ 'use strict'; ... })(window);`. Do not use ES module imports, top-level DOM operations, fetch, dynamic scripts, external dependencies or Node APIs. Register exactly one module per file via `global.AlpacaIndicators.register(module)`.

Required fields:

| Field | Contract |
|---|---|
| `id` | Unique stable lower-case identifier (`[a-z][a-z0-9_-]*`). |
| `name` | Human-readable display name. |
| `description` | Brief explanation of the calculation and any retrospective presentation. |
| `version` | Non-empty independent version string, recommended; legacy modules without this field are supported. |
| `defaults` | Object of default parameter values; must contain boolean `enabled`. |
| `groups` | Array of `{name,fields:[...]}`. Include an `enabled` boolean field. |
| `calculate(bars, settings, context)` | Synchronous deterministic calculation; return any result understood by `present`. Do not mutate inputs. |
| `present(result, settings, context)` | Synchronous ECharts presentation object described below. |

### Settings

Each field is `{key,label,type,...}`. The key must exist in defaults and appear at most once in groups. The engine generates controls automatically. Types: `boolean`, `number`, `range`, `select`, `text`, `color`. Numeric fields can define finite `min`, `max`, positive `step`; select fields use `options:[{value:'value',label:'Display label'}]` with string values. `requires` names a boolean setting that must be enabled for a control to be editable. Optional `help` is tooltip text; range fields can use `lowLabel`, `highLabel`. All values used by calculate/present should be defined in defaults.

### Calculation

`bars` is an ordered array of the actual loaded, session-filtered candles, not chart padding. Each has `time` (Unix seconds), `dateET` (YYYY-MM-DD), `timeET` (HH:mm:ss), `open`, `high`, `low`, `close`, `volume`. The host may include additional fields; do not depend on undocumented fields. `context.interval` is `1m`, `5m` or `1d`. During replay, bars contain only revealed candles. Handle short or sparse histories and day boundaries as appropriate. Use only information available at that bar for actionable signals. No future data for trade decisions. Retrospective *visual* marks must be explicitly described and kept separate from causal signals. No network or persistent state; calculate from inputs, including when replay moves backward or parameters change.

### Presentation

`context.pad` is the horizontal category-axis offset before the first real candle; add it to every real bar index used for coordinates. `context.theme` is the active theme object (e.g. `panel`, `text`, `muted`, `grid`, `ma`, `vw`, `vm`); use it for theme-aware colours. `context.priorSeries` is the array of already-built indicator series, available read-only for visual coordination. Return `{series:[],legend:[],statuses:[],colors:[],replaceEma9:false}` with only relevant fields. All fields are optional, but when present:

- `series`: ECharts series objects with a unique `id` (prefix with module ID), `name`, `type`; use the existing price grid (axes 0) or volume grid (axes 1), not a new grid. For precise pad alignment, existing custom series and the example show `api.coord([i+pad, price])`. Use `silent:true`, `clip:true` and modest z-order. Do not call setOption directly, manipulate DOM, add permanent rows or change chart layout. Extra lower indicator panes are not part of this interface yet.
- `legend`: Array of displayed series names. Keep them short.
- `statuses`: Array of `{text,color}` for concise chart subtitle status.
- `colors`: One item per real candle, CSS colour or null (no override). Later enabled modules may override earlier colours. Only return when candle recolouring is intended.
- `replaceEma9`: Set true only if intentionally replacing the host EMA 9 display.

The host retains theme, visibility, parameters, replay and annotation ownership. Use existing controls instead of creating a separate UI. Keep normal chart behaviour unchanged when disabled.

## Validation and safety

The build checks filenames, regular files, syntax, registration, duplicate module IDs, settings contracts, output shape and duplicate series IDs in synthetic one-minute smoke runs (1 and 240 bars, light and dark theme). Validation uses a limited Node VM for trusted scripts; it is **not a security sandbox**, and cannot certify correctness, real-data behaviour, all parameter combinations, ECharts render callbacks or absence of look-ahead bias. Never install scripts you do not trust: they execute with the same browser privileges as ChartLab and can access credentials while loaded. All discovered modules become publicly downloadable as part of Firebase Hosting; never embed API keys in them.

If validation fails, the deployment stops before replacing the existing hosting directory. Fix/remove the offending file and rerun. Test representative actual charts in light/dark themes, parameter changes, intervals and replay before relying on any new indicator. For local validation use `node prepare-indicators.mjs`; the installed Windows batch is equivalent.

## Optional Signal Lab contract (V0.22.4)

Add a `signalSource` property to the registered indicator module, e.g.:

```js
signalSource: {
  signals: [{id:'momentum', label:'Momentum confirmed', colour:'blue'}],
  extract(rows, bars, settings, context) {
    return rows.flatMap((r,index) => r.confirmed ? [{index,type:'momentum'}] : []);
  }
}
```

`signals` describes long-entry signal types, not drawing primitives. IDs must be unique in the indicator; `colour` is a human-readable colour name (e.g. green, grey, blue, magenta); `label` describes the meaning. `extract` receives the calculation results and same candle dataset, with the indicator's current settings. Return a synchronous array of `{index,type,structural?}` events. Index is the candle at whose CLOSE the signal is actually confirmed, never a retroactively painted candle. `type` must be a declared ID. Optional `structural` is a positive finite price observable by confirmation, or null/omitted if unavailable. The core merges same-candle selected events and allows any or all selected sources, colour or individual type selection. It uses the lowest available associated structural price for merged events. Visibility does not gate research; calculate/extract must not suppress signals because display is off.

Signal events must be causal: removing future candles must not change previously confirmed signals. Build checks a few prefixes of synthetic candles; this is not exhaustive verification. Never derive entries from retrospective markers or future data. `examples/blue-signal-demo.js` demonstrates the contract; copy it to `indicators/` only for testing. See `SIGNAL-RULE-DEVELOPMENT.md` for the rule contract.
