require('dotenv').config()
const express = require('express')
const cors = require('cors')
const axios = require('axios')

const app = express()
const PORT = process.env.PORT || 3001

app.use(cors())
app.use(express.json())

// ---------------------------------------------------------------------------
// Config — exposes the public Mapbox token to the frontend without bundling
// it into client source code.
// ---------------------------------------------------------------------------
app.get('/api/config', (req, res) => {
  if (!process.env.MAPBOX_TOKEN) {
    return res.status(500).json({ error: 'MAPBOX_TOKEN not configured' })
  }
  res.json({ mapboxToken: process.env.MAPBOX_TOKEN })
})

// ---------------------------------------------------------------------------
// Tweets — searches Twitter/X API v2 for geolocated posts within the map
// bounding box and the chosen time window.
//
// Query params: west, south, east, north  (bounding box floats)
//               timeWindow  one of 1H | 3H | 24H | 7D
// ---------------------------------------------------------------------------
function buildStartTime(timeWindow) {
  const hours = { '1H': 1, '3H': 3, '24H': 24, '7D': 168 }
  const h = hours[timeWindow] ?? 1
  const d = new Date(Date.now() - h * 60 * 60 * 1000)
  // Twitter requires RFC 3339 and at least 10 seconds in the past
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number(value)))
}

/**
 * Converts the raw Twitter API v2 response into an array of GeoJSON-style
 * feature objects. Handles both exact coordinates (geo.coordinates) and
 * place centroids (via the places expansion).
 */
function transformResponse(data) {
  if (!data.data) return []

  const placesById = {}
  if (data.includes?.places) {
    for (const place of data.includes.places) {
      placesById[place.id] = place
    }
  }

  const features = []

  for (const tweet of data.data) {
    let coordinates = null

    // Prefer exact point coordinates
    if (tweet.geo?.coordinates?.type === 'Point') {
      coordinates = tweet.geo.coordinates.coordinates
    } else if (tweet.geo?.place_id) {
      const place = placesById[tweet.geo.place_id]
      if (place?.geo?.bbox) {
        // Use centroid of the bounding box
        const [w, s, e, n] = place.geo.bbox
        coordinates = [(w + e) / 2, (s + n) / 2]
      }
    }

    if (!coordinates) continue

    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates },
      properties: {
        id: tweet.id,
        text: tweet.text,
        authorId: tweet.author_id,
        createdAt: tweet.created_at,
        placeId: tweet.geo?.place_id ?? null,
      },
    })
  }

  return features
}

// ---------------------------------------------------------------------------
// Mock data — used when X_BEARER_TOKEN is absent or the API call fails.
// Generates realistic-looking tweets spread around the requested bounding box.
// ---------------------------------------------------------------------------
const MOCK_TEXTS = [
  "Beautiful morning here, the city is just waking up 🌅",
  "Traffic is insane on the main boulevard today, avoid if you can",
  "Just grabbed the best coffee at a little spot downtown — highly recommend",
  "Local farmers market is packed this weekend, so many fresh veggies!",
  "Thunderstorm rolling in from the west, skies look dramatic",
  "Street performers out in full force near the waterfront tonight",
  "Power outage on the east side — anyone else affected?",
  "The new mural on 5th is absolutely stunning, whoever painted it is talented",
  "Spotted a fox in the park this morning — nature is wild",
  "City council meeting tonight re: the new transit line. Come out and speak up!",
  "Restaurant week starts tomorrow, already have reservations at three places",
  "Kids are out of school today, playgrounds are absolutely chaotic rn",
  "Sunrise hike was worth every step this morning",
  "Road works have the high street down to one lane, major delays",
  "Local team won last night!! Streets are buzzing this morning",
]

const MOCK_USERS = [
  'urban_explorer_', 'daily_city_feed', 'morningcommuter', 'localwatch_',
  'neighborhoodpulse', 'citylife_now', 'streetlevel_', 'townhub_updates',
  'aroundthecorner_', 'quickcitynews', 'walkable_city', 'districts_',
]

function seededRandom(seed) {
  // Simple deterministic pseudo-random based on a numeric seed
  const x = Math.sin(seed + 1) * 10000
  return x - Math.floor(x)
}

function generateMockTweets(west, south, east, north, timeWindow) {
  const hours = { '1H': 1, '3H': 3, '24H': 24, '7D': 168 }
  const windowMs = (hours[timeWindow] ?? 1) * 60 * 60 * 1000
  const centerLon = (Number(west) + Number(east)) / 2
  const centerLat = (Number(south) + Number(north)) / 2
  const spanLon = Math.min(Number(east) - Number(west), 2)
  const spanLat = Math.min(Number(north) - Number(south), 2)

  const count = 12
  const features = []

  for (let i = 0; i < count; i++) {
    const r1 = seededRandom(centerLon * 100 + i * 7.3)
    const r2 = seededRandom(centerLat * 100 + i * 13.7)
    const r3 = seededRandom(i * 31.1 + centerLon)
    const r4 = seededRandom(i * 17.9 + centerLat)
    const r5 = seededRandom(i * 5.3 + 42)

    const lon = centerLon + (r1 - 0.5) * spanLon * 0.9
    const lat = centerLat + (r2 - 0.5) * spanLat * 0.9

    const ageMs = r3 * windowMs
    const createdAt = new Date(Date.now() - ageMs).toISOString()

    const text = MOCK_TEXTS[Math.floor(r4 * MOCK_TEXTS.length)]
    const user = MOCK_USERS[Math.floor(r5 * MOCK_USERS.length)] + Math.floor(r1 * 999)

    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        id: `mock_${i}_${Date.now()}`,
        text,
        authorId: user,
        createdAt,
        placeId: null,
      },
    })
  }

  return features
}

app.get('/api/tweets', async (req, res) => {
  const { west, south, east, north, timeWindow = '1H' } = req.query

  if ([west, south, east, north].some((v) => v === undefined)) {
    return res.status(400).json({ error: 'Missing bounding box parameters' })
  }

  // Clamp to valid lon/lat ranges
  const bbox = [
    clamp(west, -180, 180).toFixed(4),
    clamp(south, -90, 90).toFixed(4),
    clamp(east, -180, 180).toFixed(4),
    clamp(north, -90, 90).toFixed(4),
  ]

  if (Number(bbox[0]) >= Number(bbox[2]) || Number(bbox[1]) >= Number(bbox[3])) {
    return res.json({ tweets: [] })
  }

  // Fall back to mock data if no token is configured
  if (!process.env.X_BEARER_TOKEN) {
    console.log('[/api/tweets] No X_BEARER_TOKEN — returning mock data')
    const tweets = generateMockTweets(...bbox, timeWindow)
    return res.json({ tweets, meta: { result_count: tweets.length, mock: true } })
  }

  const query = `has:geo bounding_box:[${bbox.join(' ')}] -is:retweet lang:en`

  try {
    const response = await axios.get(
      'https://api.twitter.com/2/tweets/search/recent',
      {
        headers: {
          Authorization: `Bearer ${process.env.X_BEARER_TOKEN}`,
        },
        params: {
          query,
          'tweet.fields': 'geo,created_at,author_id,text',
          expansions: 'geo.place_id',
          'place.fields': 'geo,name,country,place_type',
          start_time: buildStartTime(timeWindow),
          max_results: 100,
        },
      }
    )

    const tweets = transformResponse(response.data)
    res.json({ tweets, meta: response.data.meta })
  } catch (err) {
    const status = err.response?.status ?? 500
    const detail = err.response?.data ?? err.message
    console.error('[/api/tweets] Twitter API error:', status, detail, '— falling back to mock data')
    const tweets = generateMockTweets(...bbox, timeWindow)
    res.json({ tweets, meta: { result_count: tweets.length, mock: true } })
  }
})

app.listen(PORT, () => {
  console.log(`WorldPulse server running on http://localhost:${PORT}`)
})
