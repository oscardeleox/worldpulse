import { useEffect, useRef, useState, useCallback } from 'react'
import mapboxgl from 'mapbox-gl'
import axios from 'axios'
import 'mapbox-gl/dist/mapbox-gl.css'
import './App.css'

/** Available time window presets for the tweet filter toolbar */
const TIME_WINDOWS = ['1H', '3H', '24H', '7D']

/** Map style options with Mapbox style URLs and fog configurations */
const MAP_STYLES = [
  { id: 'dark',      label: 'Dark',      url: 'mapbox://styles/mapbox/dark-v11' },
  { id: 'light',     label: 'Light',     url: 'mapbox://styles/mapbox/light-v11' },
  { id: 'satellite', label: 'Satellite', url: 'mapbox://styles/mapbox/satellite-streets-v12' },
  { id: 'streets',   label: 'Streets',   url: 'mapbox://styles/mapbox/streets-v12' },
]

const FOG_BY_STYLE = {
  dark:      { color: 'rgb(10, 15, 30)',   'high-color': 'rgb(20, 30, 60)',   'horizon-blend': 0.02, 'space-color': 'rgb(5, 8, 20)',    'star-intensity': 0.6 },
  light:     { color: 'rgb(225, 230, 240)','high-color': 'rgb(185, 200, 225)','horizon-blend': 0.02, 'space-color': 'rgb(155, 170, 195)','star-intensity': 0.15 },
  satellite: { color: 'rgb(10, 15, 30)',   'high-color': 'rgb(20, 30, 60)',   'horizon-blend': 0.02, 'space-color': 'rgb(5, 8, 20)',    'star-intensity': 0.6 },
  streets:   { color: 'rgb(210, 215, 225)','high-color': 'rgb(170, 185, 215)','horizon-blend': 0.02, 'space-color': 'rgb(140, 155, 185)','star-intensity': 0.12 },
}

/** Debounce delay (ms) before fetching tweets after map movement */
const DEBOUNCE_MS = 600

/** Topic filter tabs — mirrors X's Explore categories */
const TOPICS = [
  { id: 'all',            label: 'All' },
  { id: 'for-you',        label: 'For You' },
  { id: 'trending',       label: 'Trending' },
  { id: 'news',           label: 'News' },
  { id: 'sports',         label: 'Sports' },
  { id: 'entertainment',  label: 'Entertainment' },
  { id: 'technology',     label: 'Technology' },
]

const TOPIC_KEYWORDS = {
  'for-you': ['breaking', 'just in', 'live', 'update', 'happening', 'viral', 'thread', 'opinion', 'story', 'report', 'watch', 'listen', 'read', 'icymi'],
  trending: ['trending', 'viral', 'breaking', '#', 'everyone', 'million', 'billion', 'record', 'history', 'first ever', 'biggest', 'shocking', 'unbelievable', 'unprecedented'],
  news: ['breaking', 'election', 'president', 'government', 'minister', 'parliament', 'crisis', 'war', 'conflict', 'bomb', 'missile', 'protest', 'rally', 'police', 'arrest', 'sanction', 'treaty', 'summit', 'united nations', 'humanitarian', 'refugee', 'evacuate', 'ceasefire', 'troops', 'military', 'drone', 'attack', 'report', 'journalist', 'investigation'],
  sports: ['goal', 'match', 'game', 'score', 'win', 'loss', 'champion', 'league', 'playoff', 'season', 'player', 'coach', 'team', 'stadium', 'derby', 'cup', 'world cup', 'olympics', 'bundesliga', 'yankees', 'corinthians', 'hertha', 'matchday', 'halftime', 'injury', 'transfer', 'football', 'soccer', 'basketball', 'tennis', 'cricket'],
  entertainment: ['movie', 'film', 'series', 'album', 'concert', 'music', 'singer', 'actor', 'actress', 'award', 'grammy', 'oscar', 'emmy', 'golden globe', 'netflix', 'streaming', 'premiere', 'box office', 'celebrity', 'hollywood', 'bollywood', 'k-pop', 'afrobeats', 'opera', 'theatre', 'festival', 'sold out', 'nightlife', 'berghain', 'art show', 'gallery', 'mural', 'poetry'],
  technology: ['ai', 'artificial intelligence', 'startup', 'tech', 'software', 'hardware', 'crypto', 'bitcoin', 'blockchain', 'fintech', 'unicorn', 'ipo', 'silicon valley', 'app', 'launch', 'developer', 'code', 'data', 'cloud', 'cybersecurity', 'hack', 'robot', 'autonomous', 'electric vehicle', 'ev', 'spacex', 'nasa', 'satellite', 'quantum', '5g', 'chip', 'semiconductor'],
}

/** Filters tweet features by topic keywords or a custom keyword string. */
function filterByTopic(features, topic) {
  if (topic === 'all') return features
  const keywords = TOPIC_KEYWORDS[topic]
  if (keywords) {
    return features.filter((f) => {
      const text = (f.properties?.text || '').toLowerCase()
      return keywords.some((kw) => text.includes(kw))
    })
  }
  // Custom topic — use the topic id itself as a keyword
  const kw = topic.toLowerCase()
  return features.filter((f) => {
    const text = (f.properties?.text || '').toLowerCase()
    return text.includes(kw)
  })
}

// ---------------------------------------------------------------------------
// Icons — SVG icon components used across the UI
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

const LayersIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
    <path d="M11.99 18.54l-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27-7.38 5.74zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16z" />
  </svg>
)

const ChevronIcon = ({ open }) => (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"
    style={{ transition: 'transform 0.2s', transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}>
    <path d="M12 15.7L5.6 9.3l1.4-1.4L12 12.9l5-5 1.4 1.4z" />
  </svg>
)

// ---------------------------------------------------------------------------
// Helpers — utility functions for avatar generation, formatting, and display
// ---------------------------------------------------------------------------

/** Gradient pairs used to generate unique avatar backgrounds per user */
const AVATAR_GRADIENTS = [
  ['#1d9bf0', '#0057b8'],
  ['#00ba7c', '#00695c'],
  ['#ff7a00', '#c62828'],
  ['#f91880', '#6a1b9a'],
  ['#7856ff', '#1565c0'],
  ['#ffd400', '#e65100'],
]

/** Produces a deterministic 32-bit hash for a string (used for avatar color selection) */
function hashStr(s) {
  let h = 0
  for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) & 0xffffffff
  return h
}

/** Returns a CSS gradient string for a user's avatar based on their author ID */
function avatarGradient(authorId) {
  const [a, b] = AVATAR_GRADIENTS[Math.abs(hashStr(authorId)) % AVATAR_GRADIENTS.length]
  return `linear-gradient(135deg, ${a}, ${b})`
}

/** Extracts the first letter of an author ID for use as an avatar initial */
function avatarLetter(authorId) {
  return (authorId || 'U')[0].toUpperCase()
}

/** Generates deterministic fake engagement stats (likes/retweets) for display */
function fakeStats(authorId, text) {
  const h = hashStr(String(authorId) + String(text))
  const likes = 12 + Math.abs(h) % 3200
  const retweets = 1 + Math.abs(h >> 6) % 800
  return { likes, retweets }
}

/** Formats a number with K suffix for thousands (e.g. 1200 → "1.2K") */
function formatNum(n) {
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K'
  return String(n)
}

/** Creates a debounced version of a function that delays execution by ms */
function debounce(fn, ms) {
  let timer
  return (...args) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), ms)
  }
}

/** Converts an ISO timestamp to a relative time string (e.g. "5m", "2h", "3d") */
function timeAgo(iso) {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  return `${Math.floor(h / 24)}d`
}

/** Escapes HTML special characters to prevent XSS in popup content */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// ---------------------------------------------------------------------------
// Map source / layer helpers — Mapbox GL source and layer configuration
// ---------------------------------------------------------------------------
const SOURCE_ID = 'tweets'
const CLUSTER_LAYER = 'clusters'
const CLUSTER_COUNT_LAYER = 'cluster-count'
const UNCLUSTERED_LAYER = 'unclustered-point'

/**
 * Registers the GeoJSON tweet source and all map layers (cluster glows,
 * cluster circles, cluster counts, individual point glows, and tweet dots).
 */
function addTweetLayers(map) {
  map.addSource(SOURCE_ID, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: true,
    clusterMaxZoom: 14,
    clusterRadius: 50,
  })

  // Cluster radius steps: 1-5 → 20, 6-15 → 27.5, 16-30 → 35, 31+ → 42.5
  const clusterRadius = ['step', ['get', 'point_count'], 20, 6, 27.5, 16, 35, 31, 42.5]

  // Drop shadow — soft dark glow behind the glass bubble
  map.addLayer({
    id: 'cluster-shadow',
    type: 'circle',
    source: SOURCE_ID,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': 'rgba(0, 0, 0, 0.35)',
      'circle-radius': ['step', ['get', 'point_count'], 24, 6, 32, 16, 40, 31, 48],
      'circle-opacity': 0.6,
      'circle-blur': 0.8,
      'circle-translate': [0, 3],
    },
  })

  // Glass fill — translucent white disc
  map.addLayer({
    id: CLUSTER_LAYER,
    type: 'circle',
    source: SOURCE_ID,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': 'rgba(255, 255, 255, 0.15)',
      'circle-radius': clusterRadius,
      'circle-opacity': 1,
      'circle-stroke-width': 1,
      'circle-stroke-color': 'rgba(255, 255, 255, 0.35)',
    },
  })

  // Inner highlight — bright center for frosted glass depth
  map.addLayer({
    id: 'cluster-highlight',
    type: 'circle',
    source: SOURCE_ID,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': 'rgba(255, 255, 255, 0.08)',
      'circle-radius': ['step', ['get', 'point_count'], 14, 6, 19, 16, 25, 31, 30],
      'circle-opacity': 1,
      'circle-blur': 0.4,
    },
  })

  // Cluster count labels — white text with dark halo for text-shadow effect
  map.addLayer({
    id: CLUSTER_COUNT_LAYER,
    type: 'symbol',
    source: SOURCE_ID,
    filter: ['has', 'point_count'],
    layout: {
      'text-field': '{point_count_abbreviated}',
      'text-font': ['DIN Offc Pro Bold', 'Arial Unicode MS Bold'],
      'text-size': ['step', ['get', 'point_count'], 13, 6, 14, 16, 16, 31, 18],
    },
    paint: {
      'text-color': '#ffffff',
      'text-halo-color': 'rgba(0, 0, 0, 0.45)',
      'text-halo-width': 1.5,
      'text-halo-blur': 1,
    },
  })

  // Individual dot — soft white glow
  map.addLayer({
    id: 'point-glow',
    type: 'circle',
    source: SOURCE_ID,
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': 'rgba(255, 255, 255, 0.12)',
      'circle-radius': 16,
      'circle-opacity': 1,
      'circle-blur': 1,
    },
  })

  // Individual tweet dots — frosted glass style
  map.addLayer({
    id: UNCLUSTERED_LAYER,
    type: 'circle',
    source: SOURCE_ID,
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': 'rgba(255, 255, 255, 0.2)',
      'circle-radius': 7,
      'circle-stroke-width': 1,
      'circle-stroke-color': 'rgba(255, 255, 255, 0.4)',
      'circle-opacity': 1,
    },
  })
}

// ---------------------------------------------------------------------------
// Sidebar tweet card — renders an individual tweet in the sidebar panel
// ---------------------------------------------------------------------------

/** Displays a single tweet card in the sidebar with avatar, stats, and link to X */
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
// Login screen — password gate that protects the app from unauthorized access
// ---------------------------------------------------------------------------

/** Password authentication screen shown before the main app loads */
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
        <h1 className="login-title">World X</h1>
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
// App — root component that handles authentication state and routing
// ---------------------------------------------------------------------------

/**
 * Root component. Checks for an existing session in sessionStorage,
 * validates it against the backend, and renders either the login screen
 * or the authenticated map application.
 */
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

/**
 * Main application component. Initialises the Mapbox GL globe, fetches
 * geolocated tweets from the backend API based on the visible map bounds
 * and selected time window, and renders the full UI (topbar, map, sidebar).
 */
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
  const [mapStyle, setMapStyle] = useState('dark')
  const [stylePickerOpen, setStylePickerOpen] = useState(false)
  const [activeTopic, setActiveTopic] = useState('all')
  const [customTopics, setCustomTopics] = useState([])
  const [topicInput, setTopicInput] = useState('')

  const timeWindowRef = useRef(timeWindow)
  useEffect(() => { timeWindowRef.current = timeWindow }, [timeWindow])

  const mapStyleRef = useRef(mapStyle)
  useEffect(() => { mapStyleRef.current = mapStyle }, [mapStyle])
  const lastGeojsonRef = useRef({ type: 'FeatureCollection', features: [] })

  const activeTopicRef = useRef(activeTopic)
  useEffect(() => { activeTopicRef.current = activeTopic }, [activeTopic])

  const customFromRef = useRef(customFrom)
  const customToRef = useRef(customTo)
  const customActiveRef = useRef(customActive)
  useEffect(() => { customFromRef.current = customFrom }, [customFrom])
  useEffect(() => { customToRef.current = customTo }, [customTo])
  useEffect(() => { customActiveRef.current = customActive }, [customActive])

  // ------------------------------------------------------------------
  // Fetch & update map source — queries the backend for tweets within
  // the current map viewport and updates the GeoJSON source
  // ------------------------------------------------------------------
  const fetchTweets = useCallback(async () => {
    if (!map.current) return
    const bounds = map.current.getBounds()
    setLoading(true)
    setError(null)
    try {
      const params = {
        west: bounds.getWest().toFixed(5),
        south: bounds.getSouth().toFixed(5),
        east: bounds.getEast().toFixed(5),
        north: bounds.getNorth().toFixed(5),
        timeWindow: timeWindowRef.current,
      }
      if (customActiveRef.current && customFromRef.current && customToRef.current) {
        params.startTime = new Date(customFromRef.current).toISOString()
        params.endTime = new Date(customToRef.current).toISOString()
      }
      const { data } = await axios.get('/api/tweets', { params })
      const geojson = { type: 'FeatureCollection', features: data.tweets ?? [] }
      lastGeojsonRef.current = geojson
      const filtered = filterByTopic(geojson.features, activeTopicRef.current)
      const filteredGeojson = { type: 'FeatureCollection', features: filtered }
      if (map.current.getSource(SOURCE_ID)) {
        map.current.getSource(SOURCE_ID).setData(filteredGeojson)
      }
      setTweetCount(filtered.length)
    } catch (err) {
      setError(err.response?.data?.error ?? 'Failed to load tweets')
    } finally {
      setLoading(false)
    }
  }, [])

  const debouncedFetch = useRef(debounce(fetchTweets, DEBOUNCE_MS))
  useEffect(() => { debouncedFetch.current = debounce(fetchTweets, DEBOUNCE_MS) }, [fetchTweets])

  // ------------------------------------------------------------------
  // Initialise map — fetches Mapbox token, creates the globe, registers
  // event listeners for clusters, popups, hover labels, and map movement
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
          closeOnClick: true,
          maxWidth: '340px',
          className: 'wp-popup',
        })

        map.current.on('style.load', () => {
          map.current.setProjection('globe')
          map.current.setFog(FOG_BY_STYLE[mapStyleRef.current] || FOG_BY_STYLE.dark)
          addTweetLayers(map.current)
          // Restore existing tweet data with topic filter applied, then fetch fresh
          if (lastGeojsonRef.current.features.length > 0 && map.current.getSource(SOURCE_ID)) {
            const filtered = filterByTopic(lastGeojsonRef.current.features, activeTopicRef.current)
            map.current.getSource(SOURCE_ID).setData({ type: 'FeatureCollection', features: filtered })
          }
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

  // Re-filter existing data when topic changes (no new fetch needed)
  useEffect(() => {
    if (!map.current?.getSource(SOURCE_ID)) return
    const filtered = filterByTopic(lastGeojsonRef.current.features, activeTopic)
    map.current.getSource(SOURCE_ID).setData({ type: 'FeatureCollection', features: filtered })
    setTweetCount(filtered.length)
  }, [activeTopic])

  /** Geocodes the search input via Mapbox and performs a cinematic flyTo.
   *  Uses Mapbox's built-in curve parameter to create a smooth zoom-out arc
   *  across the globe, then zooms into the destination — all in one animation. */
  const handleSearch = (e) => {
    e.preventDefault()
    const q = searchInput.trim()
    if (!q || !mapboxTokenRef.current || !map.current) return
    fetch(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json` +
      `?access_token=${mapboxTokenRef.current}&types=country,region,place,locality&limit=1`
    )
      .then((r) => r.json())
      .then((res) => {
        if (!res.features?.length) return
        const [lng, lat] = res.features[0].center
        const cur = map.current.getCenter()
        const dLng = Math.abs(cur.lng - lng)
        const dLat = Math.abs(cur.lat - lat)
        const dist = Math.sqrt(dLng * dLng + dLat * dLat)

        // Single flyTo call — curve controls the zoom-out arc height
        map.current.flyTo({
          center: [lng, lat],
          zoom: 5,
          speed: dist < 15 ? 1.2 : 0.8,
          curve: dist < 15 ? 1.2 : 1.5,
          essential: true,
        })
      })
      .catch(() => {})
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-icon"><XLogo size={22} /></span>
          <span className="brand-name">World X</span>
        </div>

        <form className="search-form" onSubmit={handleSearch}>
          <span className="search-icon"><SearchIcon /></span>
          <input
            className="search-input"
            type="text"
            placeholder="Search location…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onFocus={() => setSearchInput('')}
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
                popup.current?.remove()
                setSidebar((s) => ({ ...s, open: false }))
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
            <div className="custom-range-header">
              <span className="custom-range-title">Custom range</span>
              <button
                className="custom-range-close"
                onClick={() => setCustomRangeOpen(false)}
                aria-label="Close"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                  <path d="M10.59 12L4.54 5.96l1.42-1.42L12 10.59l6.04-6.05 1.42 1.42L13.41 12l6.05 6.04-1.42 1.42L12 13.41l-6.04 6.05-1.42-1.42L10.59 12z" />
                </svg>
              </button>
            </div>
            <div className="custom-range-fields">
              <label className="custom-range-label">
                <div className="custom-range-label-row">
                  <span className="custom-range-dot" />
                  <span>Start</span>
                </div>
                <input
                  type="datetime-local"
                  className="custom-range-input"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                />
              </label>
              <div className="custom-range-divider" />
              <label className="custom-range-label">
                <div className="custom-range-label-row">
                  <span className="custom-range-dot custom-range-dot--end" />
                  <span>End</span>
                </div>
                <input
                  type="datetime-local"
                  className="custom-range-input"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                />
              </label>
            </div>
            <div className="custom-range-actions">
              {customActive && (
                <button
                  className="custom-range-clear"
                  onClick={() => {
                    setCustomActive(false)
                    setCustomFrom('')
                    setCustomTo('')
                    setCustomRangeOpen(false)
                    popup.current?.remove()
                    setSidebar((s) => ({ ...s, open: false }))
                  }}
                >
                  Clear
                </button>
              )}
              <button
                className="custom-range-apply"
                disabled={!customFrom || !customTo}
                onClick={() => {
                  setCustomActive(true)
                  popup.current?.remove()
                  setSidebar((s) => ({ ...s, open: false }))
                }}
              >
                Apply
              </button>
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

      <nav className="topic-bar" aria-label="Topic filter">
        {TOPICS.map((t) => (
          <button
            key={t.id}
            className={`topic-btn ${activeTopic === t.id ? 'topic-btn--active' : ''}`}
            onClick={() => setActiveTopic(t.id)}
          >
            {t.label}
          </button>
        ))}
        {customTopics.map((ct) => (
          <button
            key={ct}
            className={`topic-btn topic-btn--custom ${activeTopic === ct ? 'topic-btn--active' : ''}`}
            onClick={() => setActiveTopic(ct)}
          >
            {ct}
            <span
              className="topic-btn-close"
              onClick={(e) => {
                e.stopPropagation()
                setCustomTopics((prev) => prev.filter((t) => t !== ct))
                if (activeTopic === ct) setActiveTopic('all')
              }}
            >
              &times;
            </span>
          </button>
        ))}
        <div className="topic-search-divider" />
        <form
          className="topic-input-form"
          onSubmit={(e) => {
            e.preventDefault()
            const val = topicInput.trim().toLowerCase()
            if (!val) return
            if (!customTopics.includes(val) && !TOPICS.some((t) => t.id === val)) {
              setCustomTopics((prev) => [...prev, val])
            }
            setActiveTopic(val)
            setTopicInput('')
          }}
        >
          <span className="topic-search-icon"><SearchIcon /></span>
          <input
            className="topic-input"
            type="text"
            placeholder="Search topics..."
            value={topicInput}
            onChange={(e) => setTopicInput(e.target.value)}
          />
        </form>
      </nav>

      <div className="map-wrap">
        <div ref={mapContainer} className="map-container" />

        {hoverLabel && (
          <div className="region-label" style={{ left: hoverLabel.x + 14, top: hoverLabel.y - 10 }}>
            {hoverLabel.name}
          </div>
        )}

        <div className="style-picker-wrap">
          <button
            className={`style-picker-btn ${stylePickerOpen ? 'style-picker-btn--open' : ''}`}
            onClick={() => setStylePickerOpen((v) => !v)}
            aria-label="Map style"
          >
            <LayersIcon />
          </button>
          {stylePickerOpen && (
            <div className="style-picker-menu">
              {MAP_STYLES.map((s) => (
                <button
                  key={s.id}
                  className={`style-picker-option ${mapStyle === s.id ? 'style-picker-option--active' : ''}`}
                  onClick={() => {
                    if (s.id !== mapStyle) {
                      setMapStyle(s.id)
                      map.current?.setStyle(s.url)
                    }
                    setStylePickerOpen(false)
                  }}
                >
                  <span className={`style-picker-swatch style-picker-swatch--${s.id}`} />
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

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
