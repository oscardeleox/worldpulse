# WorldPulse

A real-time world map that surfaces geolocated posts by region. Zoom into any area on the globe and see what people are posting about, filtered by a sliding time window.

## Features

- Interactive Mapbox globe — pan, zoom, and explore any region
- Time filter: **1H · 3H · 24H · 7D** — restricts results to posts created within the chosen window
- Clustered markers that expand as you zoom in
- Click any marker to read the post inline on the map

## Stack

| Layer    | Tech                        |
|----------|-----------------------------|
| Frontend | React 18, Vite, Mapbox GL JS |
| Backend  | Node.js, Express, Axios     |
| Data     | X (Twitter) API v2 — Recent Search with `has:geo` |

## Project Structure

```
worldpulse/
├── client/          # Vite + React frontend
│   ├── src/
│   │   ├── App.jsx  # Map, markers, time-filter logic
│   │   └── main.jsx
│   └── index.html
└── server/          # Express API
    ├── index.js     # /api/config + /api/tweets routes
    └── .env.example
```

## Setup

### 1. Clone & install

```bash
# Install server deps
cd server && npm install

# Install client deps
cd ../client && npm install
```

### 2. Configure environment

```bash
cp server/.env.example server/.env
```

Fill in `server/.env`:

- **MAPBOX_TOKEN** — get a free public token at [mapbox.com](https://mapbox.com)
- **X_BEARER_TOKEN** — get a Bearer Token from the [X Developer Portal](https://developer.twitter.com) (Essential access is sufficient)

### 3. Run

Open two terminals:

```bash
# Terminal 1 — backend (port 3001)
cd server && npm run dev

# Terminal 2 — frontend (port 5173)
cd client && npm run dev
```

Then open [http://localhost:5173](http://localhost:5173).

## API

### `GET /api/config`
Returns the Mapbox public token so it never ships in the client bundle.

### `GET /api/tweets`
Fetches geolocated posts for the current map viewport.

| Param        | Description                         |
|--------------|-------------------------------------|
| `west`       | Bounding box west longitude         |
| `south`      | Bounding box south latitude         |
| `east`       | Bounding box east longitude         |
| `north`      | Bounding box north latitude         |
| `timeWindow` | One of `1H`, `3H`, `24H`, `7D`      |

Returns `{ tweets: Feature[] }` — GeoJSON-compatible feature objects.
