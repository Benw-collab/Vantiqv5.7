# VANTIQ 5.7

Educational multi-asset paper-trading simulator. It is not a broker and does not place real trades.

## Files

- `index.html` — app interface and chart rendering
- `market-engine.js` — paper accounts, market sessions, simulated quotes, order execution, and Coinbase WebSocket feed
- `manifest.webmanifest` — installable web app metadata
- `sw.js` — offline app-shell service worker
- `icon.svg` — app icon used by the manifest and service worker

## Deploy

Upload all five files to the same folder in your GitHub Pages repository. Keep the filenames unchanged. `README.md` is documentation and is not required for the app to run. A separate cover photo is not required by the current app shell.

After publishing, open the site once while online. If an older installed copy remains visible, close it and refresh the hosted page so the updated service worker can activate.

## VANTIQ 5.7 updates

- Appearance themes and custom accent color, saved on the device
- New paper accounts start with $2,500
- New York time session display for US stocks and ETFs, including pre-market, regular, and after-hours periods
- Major NYSE holidays are recognized by the simplified exchange calendar
- Automatic public Coinbase Advanced Trade ticker connection for supported crypto pairs, with simulated fallback
- Premarket high/low, prior-day high/low, VWAP, and current-session high/low reference levels on stock/ETF charts
- Persistent price annotations, attributed to the paper account that created them; only that account can remove its annotations

## Important limitations

- Stocks, ETFs, forex, futures, and other non-crypto quotes are simulated; the Coinbase feed is for supported crypto pairs only.
- Premarket and other chart reference levels are calculated from the app's available candle history. For simulated instruments, they are simulated levels, not exchange-sourced data.
- Accounts, appearance settings, and annotations are stored in the browser's local storage. They do not sync across devices or provide secure multi-user authentication. Annotation ownership is enforced between paper accounts in the same browser profile, not across a cloud-hosted user system.
- The exchange calendar covers major NYSE holidays but is not a full official calendar of every early close or exceptional closure.
