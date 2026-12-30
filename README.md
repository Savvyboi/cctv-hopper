# CCTV Hopper

A privacy-first, client-side collaborative web application for mapping publicly visible surveillance cameras (`man_made=surveillance`) directly to [OpenStreetMap](https://www.openstreetmap.org/).

## Privacy Guarantees

- **Zero backend** — runs entirely in the browser as a static bundle; no custom API servers or proxy services.
- **Zero analytics & zero tracking** — no telemetry, no third-party trackers, and no crash reporters.
- **Zero cookies** — authentication uses browser-side OAuth 2.0 PKCE without tracking cookies.
- **Manual-only geolocation** — your location is never requested automatically on page load.
- **Local-only coordinate search** — jumping to coordinates is parsed strictly on-device with zero external geocoding calls.
- **Strict Content Security Policy (CSP)** — `index.html` and production builds enforce a locked-down CSP restricting scripts, styles, fonts, images, workers, and network connections to self and required OSM/OpenFreeMap origins only.

## Tech Stack

- **Build & UI:** Vite, React 19, TypeScript (`strict`), Tailwind CSS v4
- **Mapping & Geospatial:** MapLibre GL JS, OpenFreeMap vector tiles, Turf.js
- **OpenStreetMap Auth:** `osm-auth` v4 (OAuth 2.0 PKCE)
- **State Management:** Zustand
- **Testing:** Vitest, React Testing Library, jsdom

## Local Development

### 1. Install dependencies

```bash
npm install
```

On Windows PowerShell (where execution policies may block `npm`/`npx` scripts), use `npm.cmd` and `npx.cmd`:

```powershell
npm.cmd install
```

### 2. Configure environment variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

```env
VITE_OSM_API_URL=https://master.apis.dev.openstreetmap.org
VITE_OVERPASS_URL=https://overpass-api.de/api/interpreter
VITE_OSM_CLIENT_ID=
VITE_OSM_REDIRECT_URI=http://127.0.0.1:5173/callback
```

### 3. Run commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server (relaxes CSP only in dev for HMR preambles & WebSockets) |
| `npm run typecheck` | Run strict TypeScript typechecking (`tsc --noEmit`) |
| `npm run test` | Run Vitest unit & component tests once |
| `npm run build` | Build the strict static production bundle to `dist/` |

*(Use `npm.cmd run ...` on Windows PowerShell.)*

## Registering an OpenStreetMap OAuth 2.0 App (Dev Sandbox First)

Always test writes against the OSM development sandbox (`https://master.apis.dev.openstreetmap.org`) before configuring production OpenStreetMap.

1. Create or log into an account at [https://master.apis.dev.openstreetmap.org](https://master.apis.dev.openstreetmap.org).
2. Open your **User page** → **My Settings** → **OAuth 2 applications** → **Register new application**.
3. Give the app a name (e.g. `CCTV Hopper Dev`).
4. **Keep `Confidential application?` unchecked** (required for browser-based public clients using PKCE).
5. Enable the following **scopes**:
   - `read_prefs`
   - `write_api`
6. Set the **Redirect URI**:
   - OpenStreetMap requires `https://` for redirect URIs **except** for `http://127.0.0.1`.
   - Use `http://127.0.0.1:5173/` or `http://127.0.0.1:5173/callback` when testing single-page OAuth locally (note: `http://localhost:5173/...` is not accepted as a non-HTTPS exception by OSM).
   - Update `VITE_OSM_REDIRECT_URI` in `.env` to match the registered URI exactly.
7. Save the application and copy the generated **Client ID** into `VITE_OSM_CLIENT_ID` in your `.env` file.

## Static Deployment

`vite.config.ts` sets `base: './'`, so `npm run build` outputs a fully portable `dist/` directory using relative `./assets/` paths. You can host `dist/` directly on:

- **GitHub Pages**
- **Cloudflare Pages**
- **IPFS** (or any static file server / CDN)

During development, an inline Vite plugin (`apply: 'serve'`) relaxes `script-src` (`'unsafe-inline'`) and `connect-src` (`ws: wss:`) for HMR only. Neither `index.html` nor the production `dist/index.html` is modified, keeping the strict CSP intact.

> **Tip:** Browsers ignore `frame-ancestors` inside `<meta>` CSP tags. If your static host supports custom HTTP headers, configure `frame-ancestors 'none'` (or equivalent framing protection) at the server/edge level.

## Privacy & Contributor Guidelines

- Map **publicly accessible spaces only** (streets, sidewalks, transit stations, public squares, building exteriors facing public areas).
- **Do not** map cameras inside military facilities, diplomatic compounds, or private residential interiors.
- Verify OSM tags and field-of-view direction before submitting edits, and avoid uploading any personally identifying notes in changeset comments.
