import { useEffect, useRef, useState, useCallback } from 'react'
import mapboxgl from 'mapbox-gl'
import axios from 'axios'
import 'mapbox-gl/dist/mapbox-gl.css'
import './App.css'

const TIME_WINDOWS = ['1H', '3H', '24H', '7D']
const DEBOUNCE_MS = 600

// X logo SVG (official mark)
const XLogo = ({ size = 20 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-label="X">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.748l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
)

// Deterministic avatar color from authorId
const AVATAR_COLORS = ['#1d9bf0', '#00ba7c', '#ff7a00', '#f91880', '#7856ff', '#ffd400']
function avatarColor(authorId) {
  let hash = 0
  for (const c of (authorId || '')) hash = (hash * 31 + c.charCodeAt(0)) & 0xffffffff
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}
function avatarLetter(authorId) {
  return (authorId || 'U')[0].toUpperCase()
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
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
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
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

  // Cluster circles
  map.addLayer({
    id: CLUSTER_LAYER,
    type: 'circle',
    source: SOURCE_ID,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#1d9bf0',
      'circle-radius': ['step', ['get', 'point_count'], 18, 10, 26, 30, 34],
      'circle-opacity': 0.95,
      'circle-stroke-width': 2,
      'circle-stroke-color': 'rgba(255,255,255,0.15)',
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
      'circle-stroke-color': 'rgba(255,255,255,0.25)',
      'circle-opacity': 1,
    },
  })
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function App() {
  const mapContainer = useRef(null)
  const map = useRef(null)
  const popup = useRef(null)

  const [timeWindow, setTimeWindow] = useState('1H')
  const [selectedTweet, setSelectedTweet] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [tweetCount, setTweetCount] = useState(0)

  // Stable ref for timeWindow so event listeners stay current
  const timeWindowRef = useRef(timeWindow)
  useEffect(() => { timeWindowRef.current = timeWindow }, [timeWindow])

  // ------------------------------------------------------------------
  // Fetch & update map source
  // ------------------------------------------------------------------
  const fetchTweets = useCallback(async () => {
    if (!map.current) return
    const bounds = map.current.getBounds()

    setLoading(true)
    setError(null)
    try {
      const { data } = await axios.get('/api/tweets', {
        params: {
          west: bounds.getWest().toFixed(5),
          south: bounds.getSouth().toFixed(5),
          east: bounds.getEast().toFixed(5),
          north: bounds.getNorth().toFixed(5),
          timeWindow: timeWindowRef.current,
        },
      })

      const geojson = {
        type: 'FeatureCollection',
        features: data.tweets ?? [],
      }

      if (map.current.getSource(SOURCE_ID)) {
        map.current.getSource(SOURCE_ID).setData(geojson)
      }
      setTweetCount(data.tweets?.length ?? 0)
    } catch (err) {
      setError(err.response?.data?.error ?? 'Failed to load tweets')
    } finally {
      setLoading(false)
    }
  }, []) // intentionally empty — uses ref for timeWindow

  const debouncedFetch = useRef(debounce(fetchTweets, DEBOUNCE_MS))
  useEffect(() => {
    debouncedFetch.current = debounce(fetchTweets, DEBOUNCE_MS)
  }, [fetchTweets])

  // ------------------------------------------------------------------
  // Initialise map
  // ------------------------------------------------------------------
  useEffect(() => {
    let mounted = true

    async function init() {
      try {
        const { data } = await axios.get('/api/config')
        if (!mounted) return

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
          maxWidth: '320px',
          className: 'wp-popup',
        })

        map.current.on('style.load', () => {
          map.current.setFog({
            color: 'rgb(10, 15, 30)',
            'high-color': 'rgb(20, 30, 60)',
            'horizon-blend': 0.02,
            'space-color': 'rgb(5, 8, 20)',
            'star-intensity': 0.6,
          })
          addTweetLayers(map.current)
          debouncedFetch.current()
        })

        map.current.on('moveend', () => debouncedFetch.current())

        // Expand cluster on click
        map.current.on('click', CLUSTER_LAYER, (e) => {
          const features = map.current.queryRenderedFeatures(e.point, {
            layers: [CLUSTER_LAYER],
          })
          const clusterId = features[0].properties.cluster_id
          map.current.getSource(SOURCE_ID).getClusterExpansionZoom(clusterId, (err, zoom) => {
            if (err) return
            map.current.easeTo({
              center: features[0].geometry.coordinates,
              zoom,
            })
          })
        })

        // Show popup on individual tweet click
        map.current.on('click', UNCLUSTERED_LAYER, (e) => {
          const feature = e.features[0]
          const coords = feature.geometry.coordinates.slice()
          const { text, authorId, createdAt } = feature.properties

          setSelectedTweet({ text, authorId, createdAt, coords })

          const letter = avatarLetter(authorId)
          const bg = avatarColor(authorId)
          const handle = String(authorId).toLowerCase().replace(/\s+/g, '_')
          const displayName = handle
            .replace(/_\d+$/, '')
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase())

          popup.current
            .setLngLat(coords)
            .setHTML(
              `<div class="wp-tweet-card">
                <div class="wp-tweet-header">
                  <div class="wp-avatar" style="background:${bg}">${escapeHtml(letter)}</div>
                  <div class="wp-user-info">
                    <span class="wp-display-name">${escapeHtml(displayName)}</span>
                    <span class="wp-handle">@${escapeHtml(handle)}</span>
                  </div>
                  <div class="wp-x-badge">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.748l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                    </svg>
                  </div>
                </div>
                <p class="wp-tweet-body">${escapeHtml(text)}</p>
                <div class="wp-tweet-footer">
                  <span class="wp-tweet-time">${timeAgo(createdAt)}</span>
                  <span class="wp-tweet-dot">·</span>
                  <span class="wp-tweet-source">WorldPulse</span>
                </div>
              </div>`
            )
            .addTo(map.current)
        })

        map.current.on('mouseenter', CLUSTER_LAYER, () => {
          map.current.getCanvas().style.cursor = 'pointer'
        })
        map.current.on('mouseleave', CLUSTER_LAYER, () => {
          map.current.getCanvas().style.cursor = ''
        })
        map.current.on('mouseenter', UNCLUSTERED_LAYER, () => {
          map.current.getCanvas().style.cursor = 'pointer'
        })
        map.current.on('mouseleave', UNCLUSTERED_LAYER, () => {
          map.current.getCanvas().style.cursor = ''
        })
      } catch (err) {
        if (mounted) setError('Could not connect to server. Is the backend running?')
      }
    }

    init()
    return () => {
      mounted = false
      map.current?.remove()
    }
  }, []) // run once

  // Re-fetch when time window changes
  useEffect(() => {
    if (map.current?.isStyleLoaded()) {
      fetchTweets()
    }
  }, [timeWindow, fetchTweets])

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-icon"><XLogo size={22} /></span>
          <span className="brand-name">WorldPulse</span>
        </div>

        <nav className="time-filters" aria-label="Time window">
          {TIME_WINDOWS.map((tw) => (
            <button
              key={tw}
              className={`filter-btn ${timeWindow === tw ? 'active' : ''}`}
              onClick={() => setTimeWindow(tw)}
            >
              {tw}
            </button>
          ))}
        </nav>

        <div className="topbar-status">
          {loading && <span className="status-indicator loading">Fetching…</span>}
          {!loading && !error && (
            <span className="status-indicator">
              {tweetCount} post{tweetCount !== 1 ? 's' : ''} in view
            </span>
          )}
          {error && <span className="status-indicator error">{error}</span>}
        </div>
      </header>

      <div ref={mapContainer} className="map-container" />
    </div>
  )
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
