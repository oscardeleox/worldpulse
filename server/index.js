/**
 * WorldPulse Backend Server
 *
 * Express API that serves Mapbox configuration, handles authentication,
 * and proxies geolocated tweet searches to the Twitter/X API v2.
 * Falls back to curated mock data when no API token is configured.
 */

require('dotenv').config()
const express = require('express')
const cors = require('cors')
const axios = require('axios')

const app = express()
const PORT = process.env.PORT || 3001

app.use(cors())
app.use(express.json())

// ---------------------------------------------------------------------------
// Auth — validates site password
// ---------------------------------------------------------------------------
app.post('/api/auth', (req, res) => {
  const { password } = req.body
  const sitePassword = process.env.SITE_PASSWORD
  if (!sitePassword) {
    return res.json({ ok: true })
  }
  if (password === sitePassword) {
    return res.json({ ok: true })
  }
  res.status(401).json({ ok: false, error: 'Incorrect password' })
})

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
/** Converts a time window preset (e.g. "24H") into an RFC 3339 start_time for the Twitter API */
function buildStartTime(timeWindow) {
  const hours = { '1H': 1, '3H': 3, '24H': 24, '7D': 168 }
  const h = hours[timeWindow] ?? 1
  const d = new Date(Date.now() - h * 60 * 60 * 1000)
  // Twitter requires RFC 3339 and at least 10 seconds in the past
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** Clamps a numeric value between min and max (used for bounding box validation) */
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
// Mock data — fixed, stable dataset of location-specific tweets.
// Positions never change; createdAt is a fixed offset from request time so
// relative timestamps are always consistent.
// ---------------------------------------------------------------------------

// Each entry: [lon, lat, ageMinutes, authorId, text]
const FIXED_TWEETS = [
  // ── Cuba (Havana) ──────────────────────────────────────────────────────
  [-82.380, 23.120,  45, 'habanero_real',
   'No hay pan en ninguna bodega del municipio. Tercera semana consecutiva sin harina. This is getting worse by the day.'],
  [-82.335, 23.150, 120, 'cubaverdad_',
   'Blackout since 6am, still no power. The generator at the hospital is barely holding on. Cuba 2024 reality.'],
  [-82.410, 23.090, 300, 'habana_streets',
   'Longest line I have seen at the pharmacy. People waiting since dawn for basic antibiotics that might not even arrive.'],
  [-82.300, 23.175, 720, 'malecon_nights',
   'Reggaeton blasting from the Malecon tonight. People find ways to celebrate regardless. La vida sigue.'],
  [-82.450, 23.130, 1680,'cubalibre_hoy',
   'Government says the economic situation will improve next quarter. People here have stopped listening to those promises.'],

  // ── Iran (Tehran) ──────────────────────────────────────────────────────
  [51.420, 35.700,  60, 'tehran_pulse',
   'Dollar hit 60,000 tomans today. My salary is worth half what it was two years ago. How are people surviving?'],
  [51.350, 35.720, 180, 'iran_now_',
   'Police presence heavy around Enghelab Square again. Something is being planned for this evening.'],
  [51.400, 35.660, 420, 'iranian_voice',
   'University professor dismissed today for spreading anti-revolutionary ideas. He was just teaching economics.'],
  [51.440, 35.735,1080, 'azadi_daily',
   'Woman detained near Vanak metro for hijab violation. These scenes are becoming routine across the city.'],
  [51.365, 35.680, 2160,'irannews_live',
   'Power cuts extended to 8 hours per day in residential areas. Winter is coming and the situation is dire.'],

  // ── Israel (Tel Aviv / Jerusalem) ──────────────────────────────────────
  [34.780, 32.080,  30, 'tel_aviv_live',
   'Sirens again in the north. Grabbed the kids and ran to the shelter. This is just our Tuesday now.'],
  [35.215, 31.770, 150, 'jerusalem_now',
   'Protest in Jerusalem growing — families of hostages demanding the government act faster. Hundreds in the streets.'],
  [34.800, 32.050, 360, 'tlv_daily',
   'Restaurant on Dizengoff reopened today. Small act of normalcy. Owner said we will not let fear close us down.'],
  [35.200, 31.790, 840, 'il_politics',
   'Knesset vote today on reserve duty extension. Soldiers deployed for months watching the debate from the front lines.'],
  [34.750, 32.100,1800, 'mideast_watch',
   'Aid convoy blocked again at the northern crossing. The humanitarian situation is critical and deteriorating on both sides.'],

  // ── USA — New York ─────────────────────────────────────────────────────
  [-73.980, 40.750,  20, 'nyc_dispatch',
   'Times Square packed for the rally tonight. Seeing this kind of energy makes you believe in something again.'],
  [-74.010, 40.700,  90, 'manhattan_real',
   'MTA delays on every single line this morning. When will the city actually commit to fixing this subway?'],
  [-73.960, 40.680, 240, 'brooklyn_feed',
   'Brooklyn prices are insane. $3,400 for a 1BR in Crown Heights. This city is becoming for the wealthy only.'],
  [-74.000, 40.730, 540, 'nyc_transit_now',
   'Congestion pricing finally going into effect next month. Midtown traffic might actually become bearable for once.'],
  [-73.940, 40.720,1320, 'queens_local',
   'Election season fever hitting NYC hard. Campaign signs on every corner in Queens. Democracy doing its thing.'],

  // ── USA — Los Angeles ──────────────────────────────────────────────────
  [-118.240, 34.060,  40, 'la_weather_real',
   'Red flag warning extended through Sunday. Air quality in the Valley is brutal right now. Stay inside if you can.'],
  [-118.280, 34.040, 120, 'la_traffic_now',
   '405 completely stopped from the 10 to the 101. Classic LA. Two hours to go eight miles this morning.'],
  [-118.200, 34.070, 300, 'hollywood_buzz',
   'Golden Globes nominees announced. Hollywood energy is back — the whole town feels electric this week.'],
  [-118.320, 34.020, 780, 'venice_local',
   'Another coffee shop closing on Abbot Kinney. Rent keeps rising and the neighborhood loses a little more character.'],
  [-118.180, 34.090,1860, 'socal_updates',
   'Wildfire smoke visible over the hills this morning. Been a devastating fire season for Southern California.'],

  // ── Ukraine (Kyiv + east) ──────────────────────────────────────────────
  [30.520, 50.450,  15, 'kyiv_resilient',
   'Air raid alert active across half the country. Running to the shelter has become muscle memory at this point.'],
  [30.550, 50.470, 120, 'ukraine_together',
   'Volunteer centre in Kyiv packed today — people bringing warm clothes for soldiers heading east. Incredible solidarity.'],
  [36.230, 49.980, 360, 'kharkiv_voice',
   'Kharkiv shelled again overnight. Residential building hit. No deaths reported — the city is exhausted but standing.'],
  [30.500, 50.430, 960, 'kyiv_daily_',
   'Power grid attacked yesterday. Running on a generator now. We adapt. Ukraine adapts. We always have.'],
  [32.060, 49.430,2280, 'ukraine_land',
   'Farmers in central Ukraine harvesting under difficult conditions. Supply lines disrupted but the harvest goes on.'],

  // ── China (Beijing) ────────────────────────────────────────────────────
  [116.400, 39.910,  60, 'beijing_biz',
   'New AI chip export restrictions from the US dominating business news here. Industry scrambling for alternatives.'],
  [116.360, 39.930, 180, 'china_economy_',
   'Another property developer in default. Third one this month. The real estate crisis is far from resolved.'],
  [116.420, 39.880, 480, 'bjing_city',
   'New subway line opens in Chaoyang district today. Beijings infrastructure expansion never stops — impressive scale.'],
  [116.380, 39.920,1200, 'beijing_air',
   'Pollution index hit 178 AQI today. Back to mask season in the capital. Some things never really changed.'],
  [116.440, 39.890,2520, 'cn_techscene',
   'Tech conference in Zhongguancun showcasing domestic AI models. The competition with the West is accelerating fast.'],
]

/**
 * Returns all fixed tweets whose coordinates fall within the bounding box,
 * filtered to those within the requested time window.
 * createdAt is derived from the fixed ageMinutes so relative timestamps
 * are always stable across re-renders.
 */
function generateMockTweets(west, south, east, north, timeWindow, startTime, endTime) {
  const w = Number(west)
  const s = Number(south)
  const e = Number(east)
  const n = Number(north)
  const now = Date.now()

  let minAge = 0
  let maxAge

  if (startTime && endTime) {
    // Custom range: startTime is the older bound, endTime is the newer bound
    maxAge = (now - new Date(startTime).getTime()) / 60000
    minAge = (now - new Date(endTime).getTime()) / 60000
  } else {
    const hours = { '1H': 1, '3H': 3, '24H': 24, '7D': 168 }
    maxAge = (hours[timeWindow] ?? 1) * 60
  }

  const features = FIXED_TWEETS
    .filter(([lon, lat, ageMinutes]) =>
      lon >= w && lon <= e &&
      lat >= s && lat <= n &&
      ageMinutes >= minAge && ageMinutes <= maxAge
    )
    .map(([lon, lat, ageMinutes, authorId, text], idx) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        id: `mock_${authorId}_${idx}`,
        text,
        authorId,
        createdAt: new Date(now - ageMinutes * 60 * 1000).toISOString(),
        placeId: null,
      },
    }))

  return features
}

app.get('/api/tweets', async (req, res) => {
  const { west, south, east, north, timeWindow = '1H', startTime, endTime } = req.query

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
    const tweets = generateMockTweets(...bbox, timeWindow, startTime, endTime)
    return res.json({ tweets, meta: { result_count: tweets.length, mock: true } })
  }

  const query = `has:geo bounding_box:[${bbox.join(' ')}] -is:retweet lang:en`

  // Use custom range if both startTime and endTime are provided
  const apiStartTime = startTime || buildStartTime(timeWindow)
  const apiParams = {
    query,
    'tweet.fields': 'geo,created_at,author_id,text',
    expansions: 'geo.place_id',
    'place.fields': 'geo,name,country,place_type',
    start_time: apiStartTime,
    max_results: 100,
  }
  if (endTime) apiParams.end_time = endTime

  try {
    const response = await axios.get(
      'https://api.twitter.com/2/tweets/search/recent',
      {
        headers: {
          Authorization: `Bearer ${process.env.X_BEARER_TOKEN}`,
        },
        params: apiParams,
      }
    )

    const tweets = transformResponse(response.data)
    res.json({ tweets, meta: response.data.meta })
  } catch {
    const tweets = generateMockTweets(...bbox, timeWindow, startTime, endTime)
    res.json({ tweets, meta: { result_count: tweets.length, mock: true } })
  }
})

app.listen(PORT)
