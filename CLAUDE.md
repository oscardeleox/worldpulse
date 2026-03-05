# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Backend (port 3001)
cd server && npm install
cd server && npm run dev        # node --watch index.js

# Frontend (port 5173)
cd client && npm install
cd client && npm run dev        # vite dev server with /api proxy to :3001
cd client && npm run build      # production build
```

Both processes must run simultaneously during development.

## Environment

Copy `server/.env.example` to `server/.env` and fill in:
- `MAPBOX_TOKEN` — Mapbox public token (serves to client via `/api/config`)
- `X_BEARER_TOKEN` — Twitter/X API v2 Bearer Token

## Architecture

```
worldpulse/
├── client/              # Vite + React SPA
│   ├── vite.config.js   # proxies /api → localhost:3001
│   └── src/
│       ├── main.jsx     # React entry point
│       ├── App.jsx      # entire frontend: map init, data fetching, UI
│       └── App.css      # dark-theme styles + Mapbox popup overrides
└── server/
    └── index.js         # Express: /api/config + /api/tweets
```

### Data flow

1. `App.jsx` mounts → fetches `/api/config` to get `MAPBOX_TOKEN` → initialises Mapbox GL globe
2. On `style.load` and every `moveend` (debounced 600 ms) → calls `/api/tweets` with the current map bounding box and selected time window
3. Server hits Twitter API v2 `tweets/search/recent` using `has:geo bounding_box:[W S E N]` + `start_time`
4. Server transforms the response: uses `geo.coordinates` when available, falls back to the centroid of the place's bounding box
5. Client receives GeoJSON `Feature[]` → updates the `tweets` GeoJSON source → Mapbox re-renders clusters and dots

### Key Mapbox patterns

- Source ID: `tweets` (GeoJSON, `cluster: true`)
- Layers: `clusters` (circles) → `cluster-count` (symbol) → `unclustered-point` (circles)
- Globe projection with fog/stars via `map.setFog()`
- Cluster click → `getClusterExpansionZoom` + `easeTo`
- Individual tweet click → `mapboxgl.Popup` with escaped HTML

### State in App.jsx

| State | Purpose |
|---|---|
| `timeWindow` | Active filter (`1H`/`3H`/`24H`/`7D`) |
| `loading` | Shows "Fetching…" in topbar |
| `error` | Surface API/network errors in topbar |
| `tweetCount` | Displays count of features returned |

`timeWindowRef` mirrors `timeWindow` so the debounced map event listener always reads the current value without re-registering on every change.
