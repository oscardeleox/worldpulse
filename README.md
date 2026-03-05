# WorldPulse

**Real-time geolocated tweet visualization on an interactive 3D globe.**

WorldPulse plots live X/Twitter posts on a Mapbox GL globe, letting you explore what the world is saying — right where they're saying it. Zoom into any region, filter by time window, and click clusters to dive into local conversations.

## Screenshots

| Globe View | Cluster Drill-Down | Tweet Popup |
|---|---|---|
| Dark-themed 3D globe with glowing tweet clusters | Click a cluster to expand and see individual posts | Tap a dot to read the full tweet with engagement stats |

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, Mapbox GL JS (globe projection) |
| Backend | Express.js (dev), Vercel Serverless Functions (prod) |
| Data | Twitter/X API v2 — Recent Search with `has:geo` |
| Deployment | Vercel (auto-deploys from `main`) |

## Features

- Interactive 3D globe with smooth rotation and zoom
- Real-time geolocated tweet clustering with animated glows
- Time window filters: 1H, 3H, 24H, 7D, and custom date ranges
- Location search powered by Mapbox Geocoding
- Click clusters to see all tweets in a sidebar panel
- Click individual dots for tweet popup cards with engagement stats
- Password-protected access for private demos
- Graceful fallback to curated mock data when no API token is set

## Getting Started

### Prerequisites

- Node.js 18+
- A [Mapbox](https://mapbox.com) account (free tier works)
- A [Twitter/X API v2](https://developer.twitter.com) Bearer Token (optional — mock data works without it)

### Installation

```bash
git clone https://github.com/your-username/worldpulse.git
cd worldpulse
```

### Environment Variables

Create `server/.env` (copy from `server/.env.example`):

```env
MAPBOX_TOKEN=your_mapbox_public_token
X_BEARER_TOKEN=your_twitter_api_v2_bearer_token
SITE_PASSWORD=your_optional_site_password
```

| Variable | Required | Description |
|---|---|---|
| `MAPBOX_TOKEN` | Yes | Mapbox public access token for map rendering |
| `X_BEARER_TOKEN` | No | Twitter/X API v2 Bearer Token for live tweets |
| `SITE_PASSWORD` | No | Password to protect the app (leave empty for open access) |

### Run Locally

```bash
# Terminal 1 — Backend (port 3001)
cd server && npm install && npm run dev

# Terminal 2 — Frontend (port 5173)
cd client && npm install && npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

### Deploy to Vercel

Push to GitHub and import the repo in [Vercel](https://vercel.com). Add the environment variables in the Vercel dashboard. The app auto-deploys on every push to `main`.

## Architecture

```
worldpulse/
├── client/              # Vite + React SPA
│   └── src/
│       ├── App.jsx      # Entire frontend: map, UI, data fetching
│       └── App.css      # Dark theme + Mapbox popup overrides
├── server/
│   └── index.js         # Express API for local development
├── api/                 # Vercel serverless functions (production)
│   ├── auth.js          # Password authentication
│   ├── config.js        # Mapbox token delivery
│   └── tweets.js        # Tweet search + mock fallback
└── vercel.json          # Build & routing configuration
```

### Data Flow

1. Frontend loads → fetches Mapbox token from `/api/config` → initialises globe
2. On every map movement (debounced 600ms) → calls `/api/tweets` with bounding box + time window
3. Backend queries Twitter API v2 with `has:geo bounding_box:[W S E N]`
4. Response is transformed to GeoJSON → rendered as clusters and dots on the map

### API Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `/api/config` | GET | Returns the Mapbox public token |
| `/api/tweets` | GET | Fetches geolocated tweets for the current viewport |
| `/api/auth` | POST | Validates the site password |

#### GET `/api/tweets` Parameters

| Param | Description |
|---|---|
| `west`, `south`, `east`, `north` | Bounding box coordinates |
| `timeWindow` | One of `1H`, `3H`, `24H`, `7D` |
| `startTime`, `endTime` | Optional custom date range (ISO 8601) |

## Vision

WorldPulse is building toward becoming the **definitive spatial layer for X/Twitter** — a real-time geographic intelligence platform that transforms how people discover, analyze, and understand global conversations.

### Product Roadmap

- **Sentiment analysis** — Color-code tweets by sentiment using NLP
- **Trending topics by region** — Surface what's trending in each geographic area
- **Historical playback** — Scrub through time to watch stories unfold geographically
- **Multi-platform support** — Aggregate posts from Bluesky, Mastodon, and Threads
- **Alerts & monitoring** — Geographic watchpoints that notify on activity spikes
- **Embeddable widget** — Let newsrooms embed WorldPulse maps in their coverage
- **Enterprise API** — Programmatic access for researchers, journalists, and analysts

## License

[MIT](./LICENSE)
