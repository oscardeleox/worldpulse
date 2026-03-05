import { useEffect, useRef, useState, useCallback } from 'react'
import mapboxgl from 'mapbox-gl'
import axios from 'axios'
import 'mapbox-gl/dist/mapbox-gl.css'
import './App.css'

const TIME_WINDOWS = ['1H', '3H', '24H', '7D']
const DEBOUNCE_MS = 600

// ---------------------------------------------------------------------------
// Planet configs
// ---------------------------------------------------------------------------
const PLANETS = {
  earth: {
    label: 'Earth',
    accent: '#1d9bf0',
    fog: {
      color: 'rgb(10, 15, 30)',
      'high-color': 'rgb(20, 30, 60)',
      'horizon-blend': 0.02,
      'space-color': 'rgb(5, 8, 20)',
      'star-intensity': 0.6,
    },
    tweets: null, // uses API
  },
  mars: {
    label: 'Mars',
    accent: '#e85d2a',
    fog: {
      color: 'rgb(50, 20, 10)',
      'high-color': 'rgb(120, 50, 20)',
      'horizon-blend': 0.04,
      'space-color': 'rgb(15, 5, 5)',
      'star-intensity': 0.4,
    },
    tweets: [
      [-82.4, 23.1, 20, 'olympus_base', 'Dust storm warning lifted for Olympus Mons sector. Visibility back to 2km. Time to resume exterior construction on Hab Module 7.'],
      [51.4, 35.7, 45, 'mars_miner_1', 'Hit a massive iron oxide vein in Shaft 14 today. The colony needs this for the new dome. Feels good to be useful out here.'],
      [34.8, 32.1, 90, 'valles_daily', 'Sunrise over Valles Marineris never gets old. Three years here and I still stop to watch every sol.'],
      [-74.0, 40.7, 30, 'ares_city_news', 'Water recycler in Ares City North went down again. Third time this quarter. We need Earth to send parts not promises.'],
      [30.5, 50.5, 60, 'red_planet_life', 'First baby born on Mars this sol. 3.2kg under 0.38g. Mother and child doing well. History was made today.'],
      [-118.3, 34.0, 120, 'hellas_farms', 'Hydroponic bay 12 just produced the first Martian strawberries. They taste incredible. Farming on Mars is actually working.'],
      [116.4, 39.9, 180, 'phobos_watch', 'Phobos transit visible tonight from the eastern domes. Set your alarms — it only takes 25 seconds to cross the sky.'],
      [-73.9, 40.7, 240, 'mars_engineer', 'Solar panel efficiency down 15% from the dust. Cleaning bots can not keep up. Anyone in Sector 9 want to volunteer?'],
      [35.2, 31.8, 300, 'colony_health', 'Bone density scans came back. Low gravity is taking a toll. New exercise protocols mandatory for all residents starting next sol.'],
      [51.3, 35.7, 420, 'jezero_science', 'Core sample from Jezero Crater showing microfossil candidates. Lab is buzzing. If confirmed this changes everything.'],
      [-82.3, 23.2, 540, 'mars_transit', 'Rover shuttle between Olympus and Tharsis stations delayed again. The suspension on these things was not built for this terrain.'],
      [30.6, 50.4, 720, 'red_dispatch', 'Comms delay to Earth is 14 minutes today. Called my mom — 28 minute round trip for a conversation. You get used to it.'],
      [116.4, 39.9, 960, 'martian_times', 'Terraforming committee voted to accelerate the atmospheric seeding program. Results in our lifetime? Optimistic but possible.'],
      [-118.2, 34.1, 1200, 'dust_devil_dan', 'Caught a 200 meter dust devil on camera near Gale Crater today. These things would rip an Earth tent apart.'],
      [34.8, 32.0, 1680, 'mars_politics', 'Colony governance vote next week. Independence from Earth Space Agency is on the ballot. Things are getting interesting.'],
    ],
  },
  moon: {
    label: 'Moon',
    accent: '#a0a8b4',
    fog: {
      color: 'rgb(20, 20, 25)',
      'high-color': 'rgb(40, 40, 50)',
      'horizon-blend': 0.01,
      'space-color': 'rgb(2, 2, 5)',
      'star-intensity': 0.9,
    },
    tweets: [
      [-74.0, 40.7, 15, 'tranquility_hq', 'Earthrise from the observation deck tonight. Full blue marble hanging in the black. Twelve people watching in complete silence.'],
      [51.4, 35.7, 30, 'lunar_miner', 'Helium-3 extraction hit a new daily record. Reactor team says we have enough to power the base for six months.'],
      [-82.4, 23.1, 60, 'moonbase_alpha', 'Low gravity basketball tournament in Dome C this evening. The dunks are absolutely ridiculous at one-sixth G.'],
      [34.8, 32.1, 90, 'shackleton_base', 'Ice mining operations in Shackleton Crater running smoothly. The water situation is finally stable for the first time.'],
      [116.4, 39.9, 120, 'lunar_labs', 'New telescopes on the far side are operational. Zero atmosphere means zero distortion. The images are unreal.'],
      [30.5, 50.5, 180, 'moon_dispatch', 'Supply pod from Earth arrived ahead of schedule. Fresh coffee beans. You do not understand what this means to people here.'],
      [-118.3, 34.0, 240, 'regolith_daily', 'Regolith 3D printer just fabricated a full habitat wall in 18 hours. Building on the Moon is getting faster every month.'],
      [-73.9, 40.7, 360, 'lunar_express', 'Maglev rail between Copernicus Station and Aristarchus Outpost now operational. Twenty minute trip across 300km. The future is here.'],
      [35.2, 31.8, 480, 'selene_science', 'Seismograph picked up another moonquake. Magnitude 2.1. Gentle rocking in the sleeping pods. You learn to sleep through them.'],
      [51.3, 35.7, 720, 'moon_gardens', 'Greenhouse module 3 is producing lettuce faster than we can eat it. Never thought I would get tired of fresh salad on the Moon.'],
      [-82.3, 23.2, 960, 'armstrong_city', 'Tourism pod landed with 8 visitors from Earth today. Their faces when they took the first bouncing steps — priceless every time.'],
      [116.4, 39.9, 1200, 'far_side_ops', 'Radio silence on the far side is profound. No signals from Earth. Just you and the cosmos. Best and worst part of being here.'],
      [30.6, 50.4, 1680, 'lunar_politics', 'Lunar Council debating expansion of the south pole mining zone. Environmental concerns about preserving the permanently shadowed craters.'],
      [-118.2, 34.1, 2100, 'moon_history', 'Walked past the preserved Apollo 11 landing site today. Buzz Aldrin footprints still there. No wind to erase them. Ever.'],
      [-74.0, 40.8, 2520, 'earth_watcher', 'Hurricane visible from up here. Massive spiral covering half the Atlantic. Perspective from the Moon makes you feel very small.'],
    ],
  },
}

function getPlanetTweets(planet, west, south, east, north, timeWindow) {
  const cfg = PLANETS[planet]
  if (!cfg?.tweets) return null
  const hours = { '1H': 1, '3H': 3, '24H': 24, '7D': 168 }
  const maxAge = (hours[timeWindow] ?? 1) * 60
  const w = Number(west), s = Number(south), e = Number(east), n = Number(north)
  const now = Date.now()
  return cfg.tweets
    .filter(([lon, lat, age]) => lon >= w && lon <= e && lat >= s && lat <= n && age <= maxAge)
    .map(([lon, lat, age, authorId, text], idx) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        id: `${planet}_${authorId}_${idx}`,
        text,
        authorId,
        createdAt: new Date(now - age * 60 * 1000).toISOString(),
        placeId: null,
      },
    }))
}

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------
const XLogo = ({ size = 20 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-label="X">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.748l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
)

const HeartIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
    <path d="M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-1.243.07-2.349.78-2.91 1.91-.552 1.12-.633 2.78.479 4.82 1.074 1.97 3.257 4.27 7.129 6.61 3.87-2.34 6.052-4.64 7.126-6.61 1.111-2.04 1.03-3.7.477-4.82-.561-1.13-1.666-1.84-2.908-1.91zm4.187 7.69c-1.351 2.48-4.001 5.12-8.379 7.67l-.503.3-.504-.3c-4.379-2.55-7.029-5.19-8.382-7.67-1.36-2.5-1.41-4.86-.514-6.67.887-1.79 2.647-2.91 4.601-3.01 1.651-.09 3.368.56 4.798 2.01 1.429-1.45 3.146-2.1 4.796-2.01 1.954.1 3.714 1.22 4.601 3.01.896 1.81.846 4.17-.514 6.67z" />
  </svg>
)

const RetweetIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
    <path d="M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z" />
  </svg>
)

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
    <path d="M10.25 3.75c-3.59 0-6.5 2.91-6.5 6.5s2.91 6.5 6.5 6.5c1.795 0 3.419-.726 4.596-1.904 1.178-1.177 1.904-2.801 1.904-4.596 0-3.59-2.91-6.5-6.5-6.5zm-8.5 6.5c0-4.694 3.806-8.5 8.5-8.5s8.5 3.806 8.5 8.5c0 1.986-.682 3.815-1.814 5.262l4.276 4.276-1.414 1.414-4.276-4.276c-1.447 1.132-3.276 1.814-5.272 1.814-4.694 0-8.5-3.806-8.5-8.5z" />
  </svg>
)

const CalendarIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
    <path d="M7 2a1 1 0 0 1 1 1v1h8V3a1 1 0 1 1 2 0v1h1a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h1V3a1 1 0 0 1 1-1zM4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9H4zm0-2h16V7a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v1z" />
  </svg>
)

const ChevronIcon = ({ open }) => (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"
    style={{ transition: 'transform 0.2s', transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}>
    <path d="M12 15.7L5.6 9.3l1.4-1.4L12 12.9l5-5 1.4 1.4z" />
  </svg>
)

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const AVATAR_GRADIENTS = [
  ['#1d9bf0', '#0057b8'],
  ['#00ba7c', '#00695c'],
  ['#ff7a00', '#c62828'],
  ['#f91880', '#6a1b9a'],
  ['#7856ff', '#1565c0'],
  ['#ffd400', '#e65100'],
]

function hashStr(s) {
  let h = 0
  for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) & 0xffffffff
  return h
}

function avatarGradient(authorId) {
  const [a, b] = AVATAR_GRADIENTS[Math.abs(hashStr(authorId)) % AVATAR_GRADIENTS.length]
  return `linear-gradient(135deg, ${a}, ${b})`
}

function avatarLetter(authorId) {
  return (authorId || 'U')[0].toUpperCase()
}

function fakeStats(authorId, text) {
  const h = hashStr(String(authorId) + String(text))
  const likes = 12 + Math.abs(h) % 3200
  const retweets = 1 + Math.abs(h >> 6) % 800
  return { likes, retweets }
}

function formatNum(n) {
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K'
  return String(n)
}

function debounce(fn, ms) {
  let timer
  return (...args) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), ms)
  }
}

function timeAgo(iso) {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  return `${Math.floor(h / 24)}d`
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// ---------------------------------------------------------------------------
// Map source / layer helpers
// ---------------------------------------------------------------------------
const SOURCE_ID = 'tweets'
const CLUSTER_LAYER = 'clusters'
const CLUSTER_COUNT_LAYER = 'cluster-count'
const UNCLUSTERED_LAYER = 'unclustered-point'

function addTweetLayers(map) {
  map.addSource(SOURCE_ID, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: true,
    clusterMaxZoom: 14,
    clusterRadius: 50,
  })

  // Outer glow halo
  map.addLayer({
    id: 'cluster-glow-outer',
    type: 'circle',
    source: SOURCE_ID,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#1d9bf0',
      'circle-radius': ['step', ['get', 'point_count'], 42, 10, 58, 30, 74],
      'circle-opacity': 0.07,
      'circle-blur': 1,
    },
  })

  // Inner glow halo
  map.addLayer({
    id: 'cluster-glow-inner',
    type: 'circle',
    source: SOURCE_ID,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#1d9bf0',
      'circle-radius': ['step', ['get', 'point_count'], 30, 10, 44, 30, 58],
      'circle-opacity': 0.14,
      'circle-blur': 0.6,
    },
  })

  // Cluster circles
  map.addLayer({
    id: CLUSTER_LAYER,
    type: 'circle',
    source: SOURCE_ID,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#1d9bf0',
      'circle-radius': ['step', ['get', 'point_count'], 20, 10, 28, 30, 36],
      'circle-opacity': 1,
      'circle-stroke-width': 1.5,
      'circle-stroke-color': 'rgba(255,255,255,0.22)',
    },
  })

  // Cluster count labels
  map.addLayer({
    id: CLUSTER_COUNT_LAYER,
    type: 'symbol',
    source: SOURCE_ID,
    filter: ['has', 'point_count'],
    layout: {
      'text-field': '{point_count_abbreviated}',
      'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'],
      'text-size': 13,
    },
    paint: { 'text-color': '#ffffff' },
  })

  // Individual dot glow
  map.addLayer({
    id: 'point-glow',
    type: 'circle',
    source: SOURCE_ID,
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': '#1d9bf0',
      'circle-radius': 16,
      'circle-opacity': 0.12,
      'circle-blur': 1,
    },
  })

  // Individual tweet dots
  map.addLayer({
    id: UNCLUSTERED_LAYER,
    type: 'circle',
    source: SOURCE_ID,
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': '#1d9bf0',
      'circle-radius': 7,
      'circle-stroke-width': 2,
      'circle-stroke-color': 'rgba(255,255,255,0.3)',
      'circle-opacity': 1,
    },
  })
}

// ---------------------------------------------------------------------------
// Sidebar tweet card (React)
// ---------------------------------------------------------------------------
function SidebarTweetCard({ tweet, index }) {
  const { text, authorId, createdAt } = tweet
  const bg = avatarGradient(authorId)
  const letter = avatarLetter(authorId)
  const handle = String(authorId).toLowerCase().replace(/\s+/g, '_').replace(/_\d+$/, '')
  const displayName = handle.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  const { likes, retweets } = fakeStats(authorId, text)
  const searchUrl = `https://x.com/search?q=${encodeURIComponent((text || '').slice(0, 60))}`

  return (
    <article className="stc" style={{ animationDelay: `${index * 35}ms` }}>
      <div className="stc-header">
        <div className="stc-avatar" style={{ background: bg }}>{letter}</div>
        <div className="stc-user">
          <span className="stc-name">{displayName}</span>
          <span className="stc-handle">@{handle}</span>
        </div>
        <div className="stc-x-logo"><XLogo size={15} /></div>
      </div>
      <p className="stc-body">{text}</p>
      <div className="stc-footer">
        <span className="stc-stat stc-rt"><RetweetIcon />{formatNum(retweets)}</span>
        <span className="stc-stat stc-lk"><HeartIcon />{formatNum(likes)}</span>
        <span className="stc-age">{timeAgo(createdAt)}</span>
        <a className="stc-view" href={searchUrl} target="_blank" rel="noopener noreferrer">
          View on X
        </a>
      </div>
    </article>
  )
}

// ---------------------------------------------------------------------------
// Login screen
// ---------------------------------------------------------------------------
function LoginScreen({ onAuth }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const { data } = await axios.post('/api/auth', { password })
      if (data.ok) {
        sessionStorage.setItem('wp_auth', password)
        onAuth()
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-logo">
          <XLogo size={40} />
        </div>
        <h1 className="login-title">WorldPulse</h1>
        <p className="login-subtitle">Enter password to continue</p>
        <form className="login-form" onSubmit={handleSubmit}>
          <input
            className="login-input"
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
          />
          <button className="login-btn" type="submit" disabled={loading || !password}>
            {loading ? 'Verifying...' : 'Sign in'}
          </button>
          {error && <p className="login-error">{error}</p>}
        </form>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function App() {
  const [authed, setAuthed] = useState(() => !!sessionStorage.getItem('wp_auth'))
  const [authChecked, setAuthChecked] = useState(false)

  useEffect(() => {
    const stored = sessionStorage.getItem('wp_auth')
    if (!stored) {
      setAuthChecked(true)
      return
    }
    axios.post('/api/auth', { password: stored })
      .then(({ data }) => {
        if (data.ok) setAuthed(true)
        else sessionStorage.removeItem('wp_auth')
      })
      .catch(() => sessionStorage.removeItem('wp_auth'))
      .finally(() => setAuthChecked(true))
  }, [])

  if (!authChecked) return null
  if (!authed) return <LoginScreen onAuth={() => setAuthed(true)} />

  return <AuthedApp />
}

function AuthedApp() {
  const mapContainer = useRef(null)
  const map = useRef(null)
  const popup = useRef(null)
  const mapboxTokenRef = useRef(null)

  const [timeWindow, setTimeWindow] = useState('1H')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [tweetCount, setTweetCount] = useState(0)
  const [sidebar, setSidebar] = useState({ open: false, tweets: [], label: '' })
  const [hoverLabel, setHoverLabel] = useState(null)
  const [searchInput, setSearchInput] = useState('')
  const [customRangeOpen, setCustomRangeOpen] = useState(false)
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [customActive, setCustomActive] = useState(false)
  const [planet, setPlanet] = useState('earth')
  const [planetMenuOpen, setPlanetMenuOpen] = useState(false)

  const planetRef = useRef(planet)
  useEffect(() => { planetRef.current = planet }, [planet])

  const timeWindowRef = useRef(timeWindow)
  useEffect(() => { timeWindowRef.current = timeWindow }, [timeWindow])

  const customFromRef = useRef(customFrom)
  const customToRef = useRef(customTo)
  const customActiveRef = useRef(customActive)
  useEffect(() => { customFromRef.current = customFrom }, [customFrom])
  useEffect(() => { customToRef.current = customTo }, [customTo])
  useEffect(() => { customActiveRef.current = customActive }, [customActive])

  // ------------------------------------------------------------------
  // Fetch & update map source
  // ------------------------------------------------------------------
  const fetchTweets = useCallback(async () => {
    if (!map.current) return
    const bounds = map.current.getBounds()
    setLoading(true)
    setError(null)
    try {
      const w = bounds.getWest().toFixed(5)
      const s = bounds.getSouth().toFixed(5)
      const e = bounds.getEast().toFixed(5)
      const n = bounds.getNorth().toFixed(5)

      // For Mars/Moon, generate mock tweets client-side
      const planetTweets = getPlanetTweets(planetRef.current, w, s, e, n, timeWindowRef.current)
      if (planetTweets !== null) {
        const geojson = { type: 'FeatureCollection', features: planetTweets }
        if (map.current.getSource(SOURCE_ID)) {
          map.current.getSource(SOURCE_ID).setData(geojson)
        }
        setTweetCount(planetTweets.length)
        setLoading(false)
        return
      }

      const params = { west: w, south: s, east: e, north: n, timeWindow: timeWindowRef.current }
      if (customActiveRef.current && customFromRef.current && customToRef.current) {
        params.startTime = new Date(customFromRef.current).toISOString()
        params.endTime = new Date(customToRef.current).toISOString()
      }
      const { data } = await axios.get('/api/tweets', { params })
      const geojson = { type: 'FeatureCollection', features: data.tweets ?? [] }
      if (map.current.getSource(SOURCE_ID)) {
        map.current.getSource(SOURCE_ID).setData(geojson)
      }
      setTweetCount(data.tweets?.length ?? 0)
    } catch (err) {
      setError(err.response?.data?.error ?? 'Failed to load tweets')
    } finally {
      setLoading(false)
    }
  }, [])

  const debouncedFetch = useRef(debounce(fetchTweets, DEBOUNCE_MS))
  useEffect(() => { debouncedFetch.current = debounce(fetchTweets, DEBOUNCE_MS) }, [fetchTweets])

  // ------------------------------------------------------------------
  // Planet theme
  // ------------------------------------------------------------------
  function applyPlanetTheme(m, accent) {
    if (!m || !m.getLayer) return
    const layers = ['cluster-glow-outer', 'cluster-glow-inner', CLUSTER_LAYER, 'point-glow', UNCLUSTERED_LAYER]
    for (const id of layers) {
      if (m.getLayer(id)) m.setPaintProperty(id, 'circle-color', accent)
    }
  }

  useEffect(() => {
    if (!map.current?.isStyleLoaded()) return
    const cfg = PLANETS[planet] || PLANETS.earth
    map.current.setFog(cfg.fog)
    applyPlanetTheme(map.current, cfg.accent)
    fetchTweets()
  }, [planet, fetchTweets])

  // ------------------------------------------------------------------
  // Initialise map
  // ------------------------------------------------------------------
  useEffect(() => {
    let mounted = true

    async function init() {
      try {
        const { data } = await axios.get('/api/config')
        if (!mounted) return

        mapboxTokenRef.current = data.mapboxToken
        mapboxgl.accessToken = data.mapboxToken

        map.current = new mapboxgl.Map({
          container: mapContainer.current,
          style: 'mapbox://styles/mapbox/dark-v11',
          center: [12, 25],
          zoom: 2,
          projection: 'globe',
        })

        map.current.addControl(new mapboxgl.NavigationControl(), 'bottom-right')
        map.current.addControl(new mapboxgl.ScaleControl(), 'bottom-left')

        popup.current = new mapboxgl.Popup({
          closeButton: true,
          closeOnClick: false,
          maxWidth: '340px',
          className: 'wp-popup',
        })

        map.current.on('style.load', () => {
          const cfg = PLANETS[planetRef.current] || PLANETS.earth
          map.current.setFog(cfg.fog)
          addTweetLayers(map.current)
          applyPlanetTheme(map.current, cfg.accent)
          debouncedFetch.current()
        })

        map.current.on('moveend', () => debouncedFetch.current())

        // Country hover label
        map.current.on('mousemove', (e) => {
          const features = map.current.queryRenderedFeatures(e.point, { layers: ['country-label'] })
          if (features.length > 0) {
            const name = features[0].properties.name_en || features[0].properties.name
            if (name) {
              setHoverLabel({ name, x: e.originalEvent.clientX, y: e.originalEvent.clientY })
              return
            }
          }
          setHoverLabel(null)
        })
        map.current.on('mouseout', () => setHoverLabel(null))

        // Cluster click → sidebar
        map.current.on('click', CLUSTER_LAYER, (e) => {
          const features = map.current.queryRenderedFeatures(e.point, { layers: [CLUSTER_LAYER] })
          const feature = features[0]
          const clusterId = feature.properties.cluster_id
          const count = feature.properties.point_count
          map.current.getSource(SOURCE_ID).getClusterLeaves(
            clusterId, Math.min(count, 50), 0,
            (err, leaves) => {
              if (err) return
              setSidebar({
                open: true,
                tweets: leaves.map((l) => l.properties),
                label: `${count} post${count !== 1 ? 's' : ''} in this area`,
              })
            }
          )
        })

        // Individual tweet → popup
        map.current.on('click', UNCLUSTERED_LAYER, (e) => {
          const feature = e.features[0]
          const coords = feature.geometry.coordinates.slice()
          const { text, authorId, createdAt } = feature.properties

          const bg = avatarGradient(authorId)
          const letter = avatarLetter(authorId)
          const handle = String(authorId).toLowerCase().replace(/\s+/g, '_').replace(/_\d+$/, '')
          const displayName = handle.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
          const { likes, retweets } = fakeStats(authorId, text)
          const searchUrl = escapeHtml(
            `https://x.com/search?q=${encodeURIComponent((text || '').slice(0, 60))}`
          )

          popup.current
            .setLngLat(coords)
            .setHTML(`
              <div class="wp-tweet-card">
                <div class="wp-tweet-header">
                  <div class="wp-avatar" style="background:${escapeHtml(bg)}">${escapeHtml(letter)}</div>
                  <div class="wp-user-info">
                    <span class="wp-display-name">${escapeHtml(displayName)}</span>
                    <span class="wp-handle">@${escapeHtml(handle)}</span>
                  </div>
                  <div class="wp-x-badge">
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.748l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                    </svg>
                  </div>
                </div>
                <p class="wp-tweet-body">${escapeHtml(text)}</p>
                <div class="wp-tweet-stats">
                  <span class="wp-stat wp-stat-rt">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z"/></svg>
                    ${escapeHtml(formatNum(retweets))}
                  </span>
                  <span class="wp-stat wp-stat-lk">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-1.243.07-2.349.78-2.91 1.91-.552 1.12-.633 2.78.479 4.82 1.074 1.97 3.257 4.27 7.129 6.61 3.87-2.34 6.052-4.64 7.126-6.61 1.111-2.04 1.03-3.7.477-4.82-.561-1.13-1.666-1.84-2.908-1.91zm4.187 7.69c-1.351 2.48-4.001 5.12-8.379 7.67l-.503.3-.504-.3c-4.379-2.55-7.029-5.19-8.382-7.67-1.36-2.5-1.41-4.86-.514-6.67.887-1.79 2.647-2.91 4.601-3.01 1.651-.09 3.368.56 4.798 2.01 1.429-1.45 3.146-2.1 4.796-2.01 1.954.1 3.714 1.22 4.601 3.01.896 1.81.846 4.17-.514 6.67z"/></svg>
                    ${escapeHtml(formatNum(likes))}
                  </span>
                  <span class="wp-tweet-time">${escapeHtml(timeAgo(createdAt))}</span>
                </div>
                <a class="wp-view-btn" href="${searchUrl}" target="_blank" rel="noopener noreferrer">View on X</a>
              </div>
            `)
            .addTo(map.current)
        })

        map.current.on('mouseenter', CLUSTER_LAYER, () => { map.current.getCanvas().style.cursor = 'pointer' })
        map.current.on('mouseleave', CLUSTER_LAYER, () => { map.current.getCanvas().style.cursor = '' })
        map.current.on('mouseenter', UNCLUSTERED_LAYER, () => { map.current.getCanvas().style.cursor = 'pointer' })
        map.current.on('mouseleave', UNCLUSTERED_LAYER, () => { map.current.getCanvas().style.cursor = '' })
      } catch (err) {
        if (mounted) setError('Could not connect to server. Is the backend running?')
      }
    }

    init()
    return () => { mounted = false; map.current?.remove() }
  }, [])

  useEffect(() => {
    if (map.current?.isStyleLoaded()) fetchTweets()
  }, [timeWindow, customActive, customFrom, customTo, fetchTweets])

  // Location search via Mapbox Geocoding
  const handleSearch = (e) => {
    e.preventDefault()
    const q = searchInput.trim()
    if (!q || !mapboxTokenRef.current) return
    fetch(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json` +
      `?access_token=${mapboxTokenRef.current}&types=country,region,place,locality&limit=1`
    )
      .then((r) => r.json())
      .then((res) => {
        if (res.features?.length > 0) {
          const [lng, lat] = res.features[0].center
          map.current?.flyTo({ center: [lng, lat], zoom: 5, duration: 1800 })
        }
      })
      .catch(() => {})
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-icon"><XLogo size={22} /></span>
          <span className="brand-name">WorldPulse</span>
        </div>

        <div className="planet-selector">
          <button
            className="planet-toggle"
            onClick={() => setPlanetMenuOpen((v) => !v)}
            style={{ '--planet-accent': PLANETS[planet].accent }}
          >
            <span className={`planet-dot planet-dot--${planet}`} />
            <span>{PLANETS[planet].label}</span>
            <ChevronIcon open={planetMenuOpen} />
          </button>
          {planetMenuOpen && (
            <div className="planet-menu">
              {Object.entries(PLANETS).map(([key, cfg]) => (
                <button
                  key={key}
                  className={`planet-option ${planet === key ? 'planet-option--active' : ''}`}
                  onClick={() => { setPlanet(key); setPlanetMenuOpen(false) }}
                >
                  <span className={`planet-dot planet-dot--${key}`} />
                  <span>{cfg.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <form className="search-form" onSubmit={handleSearch}>
          <span className="search-icon"><SearchIcon /></span>
          <input
            className="search-input"
            type="text"
            placeholder="Search location…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </form>

        <nav className="time-filters" aria-label="Time window">
          {TIME_WINDOWS.map((tw) => (
            <button
              key={tw}
              className={`filter-btn ${timeWindow === tw && !customActive ? 'active' : ''}`}
              onClick={() => {
                setTimeWindow(tw)
                setCustomActive(false)
                setCustomRangeOpen(false)
              }}
            >
              {tw}
            </button>
          ))}
          <button
            className={`filter-btn filter-btn-custom ${customActive ? 'active' : ''}`}
            onClick={() => setCustomRangeOpen((v) => !v)}
          >
            <CalendarIcon />
            <span>Custom</span>
            <ChevronIcon open={customRangeOpen} />
          </button>
        </nav>

        {customRangeOpen && (
          <div className="custom-range-panel">
            <div className="custom-range-row">
              <label className="custom-range-label">
                <span>From</span>
                <input
                  type="datetime-local"
                  className="custom-range-input"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                />
              </label>
              <label className="custom-range-label">
                <span>To</span>
                <input
                  type="datetime-local"
                  className="custom-range-input"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                />
              </label>
              <button
                className="custom-range-apply"
                disabled={!customFrom || !customTo}
                onClick={() => setCustomActive(true)}
              >
                Apply
              </button>
              {customActive && (
                <button
                  className="custom-range-clear"
                  onClick={() => {
                    setCustomActive(false)
                    setCustomFrom('')
                    setCustomTo('')
                    setCustomRangeOpen(false)
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        <div className="topbar-status">
          {loading && (
            <span className="status-indicator loading">
              <span className="ld" /><span className="ld" /><span className="ld" />
            </span>
          )}
          {!loading && !error && (
            <span className="status-indicator">
              <span className="status-count">{tweetCount}</span>
              {' '}post{tweetCount !== 1 ? 's' : ''} in view
            </span>
          )}
          {error && <span className="status-indicator error">{error}</span>}
        </div>
      </header>

      <div className="map-wrap">
        <div ref={mapContainer} className="map-container" />

        {hoverLabel && (
          <div className="region-label" style={{ left: hoverLabel.x + 14, top: hoverLabel.y - 10 }}>
            {hoverLabel.name}
          </div>
        )}

        <aside className={`sidebar ${sidebar.open ? 'sidebar--open' : ''}`}>
          <div className="sidebar-head">
            <div className="sidebar-title">
              <XLogo size={15} />
              <span>{sidebar.label}</span>
            </div>
            <button
              className="sidebar-close"
              onClick={() => setSidebar((s) => ({ ...s, open: false }))}
              aria-label="Close panel"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                <path d="M10.59 12L4.54 5.96l1.42-1.42L12 10.59l6.04-6.05 1.42 1.42L13.41 12l6.05 6.04-1.42 1.42L12 13.41l-6.04 6.05-1.42-1.42L10.59 12z" />
              </svg>
            </button>
          </div>
          <div className="sidebar-body">
            {sidebar.tweets.map((tweet, i) => (
              <SidebarTweetCard key={i} tweet={tweet} index={i} />
            ))}
          </div>
        </aside>
      </div>
    </div>
  )
}
