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
// Mock data — fixed, stable dataset of 175 location-specific tweets across
// 12 global hotspots. ageMinutes controls which time filter shows each tweet:
//   1H  (< 60 min)  → 3-4 tweets per region  (feels live)
//   3H  (< 180 min) → 8-10 per region         (building density)
//   24H (< 1440 min)→ 15-18 per region         (full day)
//   7D  (< 10080)   → all tweets, max density
// ---------------------------------------------------------------------------

// Each entry: [lon, lat, ageMinutes, authorId, text]
const FIXED_TWEETS = [
  // ── Ukraine — Kyiv, Kharkiv, Odessa, Lviv, Zaporizhzhia (25) ───────────
  [30.520, 50.450,   5, 'kyiv_resilient',    'Air raid alert across half the country. Running to shelter is muscle memory now.'],
  [36.250, 49.960,  18, 'kharkiv_voice',     'Explosion heard near Saltivka district. Emergency services responding. Stay safe everyone.'],
  [30.710, 46.490,  32, 'odessa_harbor',     'Port activity resumed today after three days of closures. Grain shipments finally moving again.'],
  [35.160, 47.820,  48, 'zp_frontline',      'Power outage in Zaporizhzhia since dawn. Nuclear plant situation remains tense.'],
  [30.550, 50.470,  65, 'ukraine_together',  'Volunteer centre in Kyiv packed. People bringing warm clothes for soldiers heading east. Incredible solidarity.'],
  [24.050, 49.830,  82, 'lviv_cultural',     'Despite everything, the opera house in Lviv is full tonight. Culture as resistance.'],
  [36.210, 50.000, 105, 'kharkiv_rebuild',   'Cleanup crews working on the bombed residential block. Seven floors gone but people come back to salvage what they can.'],
  [30.740, 46.470, 125, 'odessa_daily',      'Beautiful sunset over the Black Sea tonight. Moments of peace between the alerts.'],
  [30.500, 50.430, 145, 'kyiv_daily_',       'Metro stations doubling as shelters again. Kids doing homework underground. This is our normal now.'],
  [35.120, 47.860, 170, 'zp_updates',        'Water supply restored in parts of the city. Small victories matter.'],
  [24.000, 49.850, 210, 'lviv_refuge',       'Another wave of internally displaced families arriving in Lviv. Shelters at 90% capacity.'],
  [30.480, 50.440, 340, 'kyiv_tech',         'Ukrainian tech companies still shipping code despite daily sirens. Starlink keeping us connected.'],
  [36.280, 49.950, 480, 'kharkiv_strong',    'University classes resumed online after campus was damaged. Students attending from shelters.'],
  [30.760, 46.500, 620, 'odessa_resist',     'Beach mines being cleared by sappers. Long process but Odessa will swim again.'],
  [30.530, 50.460, 780, 'kyiv_spirit',       'Street musicians playing in Independence Square. The city refuses to go silent.'],
  [35.180, 47.800, 920, 'zp_energy',         'IAEA inspectors arriving at the plant again. Entire region holding its breath.'],
  [24.020, 49.820,1100, 'lviv_west',         'Lviv cafes full of remote workers from Kyiv and Kharkiv. The city has doubled in purpose.'],
  [36.200, 49.990,1380, 'kharkiv_med',       'Hospital running on generator power for the third straight week. Medical staff are heroes.'],
  [30.540, 50.480,1600, 'ukraine_global',    'International aid convoy arrived. Medical supplies desperately needed in eastern regions.'],
  [30.700, 46.460,2200, 'odessa_history',    'UNESCO heritage status for Odessa center approved. Protecting culture while defending the city.'],
  [24.040, 49.860,3100, 'lviv_art',          'New mural on Rynok Square. Art documenting the war in real time across the city walls.'],
  [35.100, 47.880,4500, 'zp_life',           'Farmers near Zaporizhzhia harvesting under shelling risk. The harvest waits for no war.'],
  [30.510, 50.420,5800, 'kyiv_rebuild',      'Construction crews repairing bridges. The speed of reconstruction is remarkable.'],
  [36.220, 49.970,7200, 'kharkiv_future',    'City council approved plans for post-war reconstruction. Kharkiv will be rebuilt better.'],
  [30.720, 46.510,9000, 'odessa_eternal',    'Catacombs tour still running for visitors. Odessa underground has seen centuries of resistance.'],

  // ── Iran — Tehran, Isfahan, Shiraz, Tabriz, Mashhad (25) ────────────────
  [51.420, 35.700,   8, 'tehran_pulse',      'Dollar hit 65000 tomans. My salary buys half what it did last year. How are families surviving?'],
  [51.660, 32.660,  22, 'isfahan_now',       'Zayandeh Rud river completely dry again. Isfahan without water is Isfahan without its soul.'],
  [52.550, 29.580,  38, 'shiraz_voice',      'University students gathering near Eram Garden. Peaceful but police vans already circling.'],
  [46.320, 38.070,  52, 'tabriz_daily',      'Bazaar prices doubled on rice and cooking oil this week. People buying in smaller quantities.'],
  [51.350, 35.720,  68, 'iran_now_',         'Police presence heavy around Enghelab Square. Something planned for this evening.'],
  [59.600, 36.310,  88, 'mashhad_report',    'Pilgrims arriving for the shrine despite economic hardship. Faith remains unshaken.'],
  [51.400, 35.660, 110, 'iranian_voice',     'Professor dismissed for teaching economics honestly. Academic freedom is disappearing.'],
  [51.700, 32.640, 130, 'isfahan_bridge',    'Si-o-se-pol bridge lit up tonight. Families gathering despite everything. Beauty persists.'],
  [52.510, 29.600, 155, 'shiraz_poets',      'Poetry reading at Hafez tomb. In Shiraz we still heal with words.'],
  [46.280, 38.090, 175, 'tabriz_market',     'Gold prices surging in the Grand Bazaar. Everyone converting savings to gold.'],
  [51.440, 35.730, 240, 'azadi_daily',       'Woman detained near Vanak metro for hijab violation. These scenes are becoming routine.'],
  [59.630, 36.280, 360, 'mashhad_life',      'New shopping mall opened near Haram. Contrast between devotion and consumerism striking.'],
  [51.380, 35.680, 500, 'tehran_traffic',    'Air pollution index at dangerous levels. Schools closed again. Children paying the price.'],
  [51.650, 32.670, 650, 'isfahan_art',       'Artisans in the bazaar struggling. Tourism down 70% means centuries of craft dying.'],
  [52.540, 29.570, 800, 'shiraz_garden',     'Oranges ripening in the garden city. At least nature is generous when the economy is not.'],
  [46.310, 38.060, 960, 'tabriz_cold',       'Gas shortages in Tabriz with temperatures below freezing. Families burning anything for heat.'],
  [51.410, 35.710,1150, 'tehran_youth',      'Internet throttled again. VPN usage at all-time high. A generation communicating through code.'],
  [59.580, 36.320,1400, 'mashhad_students',  'Medical students protesting hospital conditions. Equipment from the 1990s treating 2024 patients.'],
  [51.430, 35.670,1700, 'iran_economy',      'Factory closures accelerating in industrial zones. Unemployment the government will not publish.'],
  [51.670, 32.630,2400, 'isfahan_water',     'Protests over water rights in Isfahan province. Farmers vs city is an old tension made desperate.'],
  [52.520, 29.610,3300, 'shiraz_wine',       'Ancient Persepolis restoration continues. Tourism hopes pinned on heritage sites.'],
  [46.290, 38.100,4800, 'tabriz_history',    'Earthquake preparedness drill in Tabriz. The city sits on a fault line and everyone knows it.'],
  [51.360, 35.690,6000, 'tehran_metro',      'New metro line extension opened. Infrastructure moves forward even when politics does not.'],
  [59.620, 36.290,7500, 'mashhad_faith',     'Ramadan preparations beginning across Mashhad. Charity kitchens feeding thousands nightly.'],
  [51.390, 35.740,9200, 'iran_future',       'Brain drain statistics are staggering. Best minds leaving for Canada, Germany, Australia.'],

  // ── Israel — Tel Aviv, Jerusalem, Haifa (20) ───────────────────────────
  [34.780, 32.080,  10, 'tel_aviv_live',     'Sirens in the north again. Grabbed the kids and ran to shelter. Just our Tuesday now.'],
  [35.210, 31.780,  28, 'jerusalem_now',     'Protest growing in Jerusalem. Hostage families demanding action. Hundreds in the streets.'],
  [35.000, 32.800,  50, 'haifa_port',        'Iron Dome interception visible over Haifa Bay. Third time this week.'],
  [34.800, 32.050,  70, 'tlv_daily',         'Restaurant on Dizengoff reopened. Owner said fear will not close us down.'],
  [35.230, 31.760,  95, 'jlm_old_city',      'Old City markets quieter than usual. Tourism at a fraction of normal. Merchants struggling.'],
  [34.970, 32.810, 115, 'haifa_tech',        'Tech companies in Haifa running skeleton crews. Many employees called up for reserve duty.'],
  [34.760, 32.100, 140, 'tlv_beach',         'People on the beach trying to feel normal. Sound of drones overhead reminds you it is not.'],
  [35.200, 31.790, 168, 'jlm_politics',      'Knesset debate on reserve duty extension. Soldiers watching the debate from the front.'],
  [34.820, 32.060, 220, 'tlv_nightlife',     'Bars on Rothschild still open. Tel Aviv nightlife refuses to die even when the world suggests it should.'],
  [35.010, 32.780, 380, 'haifa_uni',         'University of Haifa holding vigil for missing students. Campus united across all backgrounds.'],
  [34.790, 32.090, 520, 'tlv_startup',       'Startup Nation keeps building. Three new funding rounds announced this week despite everything.'],
  [35.220, 31.750, 700, 'jlm_sacred',        'Prayers at the Western Wall more crowded than ever. People seeking comfort in stone.'],
  [34.980, 32.820, 880, 'haifa_gardens',     'Bahai Gardens still beautiful. Tourists few but the gardeners keep working. Devotion to beauty.'],
  [34.770, 32.070,1050, 'tlv_market',        'Carmel Market bustling despite everything. Hummus, halva, fresh bread. Life goes on here.'],
  [35.190, 31.800,1350, 'jlm_divide',        'East and West Jerusalem feel like different planets. The divide deepens with every news cycle.'],
  [34.810, 32.040,1800, 'mideast_watch',     'Aid convoy blocked at the northern crossing. Humanitarian situation critical on both sides.'],
  [35.020, 32.770,2800, 'haifa_coexist',     'Arab-Jewish coexistence event in Haifa drew hundreds. This city models what could be.'],
  [34.750, 32.110,4200, 'tlv_resilience',    'Building shelters being reinforced across Tel Aviv. Construction crews working overnight.'],
  [35.240, 31.740,6500, 'jlm_eternal',       'Archaeological dig near Damascus Gate uncovered Roman-era artifacts. Layers upon layers of history.'],
  [34.960, 32.830,8800, 'haifa_industry',    'Haifa port modernization continues. Economic development as an act of defiance against chaos.'],

  // ── USA — New York (20) ─────────────────────────────────────────────────
  [-73.980, 40.750,   6, 'nyc_dispatch',     'Times Square packed for the rally tonight. This kind of energy makes you believe again.'],
  [-74.010, 40.700,  20, 'manhattan_real',   'MTA delays on every single line this morning. When will the city fix this subway?'],
  [-73.960, 40.680,  35, 'brooklyn_feed',    'Brooklyn prices insane. $3400 for a 1BR in Crown Heights. City is for the wealthy only.'],
  [-73.880, 40.840,  55, 'bronx_voices',     'Community garden opening in the South Bronx. Green spaces matter. Neighborhood is changing.'],
  [-74.000, 40.730,  72, 'nyc_transit_now',  'Congestion pricing going into effect. Midtown traffic might actually become bearable.'],
  [-73.940, 40.720,  90, 'queens_local',     'Election season hitting NYC. Campaign signs on every corner in Queens.'],
  [-73.990, 40.760, 118, 'nyc_food',         'New ramen spot on 9th Ave has a two hour wait. New York food scene never stops.'],
  [-73.950, 40.690, 142, 'bk_culture',       'Art show opening in Bushwick. Five converted warehouses. Brooklyn creativity is unmatched.'],
  [-73.870, 40.850, 172, 'bronx_pride',      'Yankees game tonight under the lights. The Bronx is buzzing with playoff energy.'],
  [-74.020, 40.710, 250, 'nyc_housing',      'City council hearing on rent stabilization packed. Tenants sharing stories of 40% increases.'],
  [-73.970, 40.670, 400, 'bk_food',          'Jerk chicken spot in Flatbush finally got the Michelin nod it deserved. Line around the block.'],
  [-73.930, 40.740, 560, 'queens_diverse',   'Heard six languages in one block in Jackson Heights. This is what makes New York.'],
  [-74.000, 40.740, 750, 'nyc_tech',         'Google Hudson Square campus fully operational. NYC tech rivaling the Bay more every year.'],
  [-73.980, 40.770, 950, 'central_park',     'Fall foliage in Central Park is stunning right now. Millions of people and moments of peace.'],
  [-73.920, 40.700,1300, 'nyc_music',        'Subway performer on the L train just played the best saxophone solo I have ever heard.'],
  [-74.010, 40.720,1650, 'nyc_climate',      'Flooding in Lower Manhattan after heavy rains. Infrastructure not ready for climate change.'],
  [-73.960, 40.660,2600, 'bk_gentry',        'Another bodega replaced by a juice bar in Williamsburg. The neighborhood mourns quietly.'],
  [-73.950, 40.730,3800, 'queens_eats',      'Lunar New Year celebrations in Flushing were spectacular. The parade gets bigger every year.'],
  [-73.990, 40.780,5500, 'nyc_history',      'Walking tour of Harlem Renaissance landmarks. This city has layers of history on every block.'],
  [-73.900, 40.820,8500, 'bronx_future',     'New affordable housing complex breaking ground in Mott Haven. 200 units. Small step forward.'],

  // ── USA — Los Angeles (5) ───────────────────────────────────────────────
  [-118.240, 34.060,  15, 'la_weather_real',  'Red flag warning extended through Sunday. Valley air quality brutal. Stay inside if you can.'],
  [-118.280, 34.040,  85, 'la_traffic_now',   '405 completely stopped from the 10 to the 101. Classic LA. Two hours for eight miles.'],
  [-118.200, 34.070, 300, 'hollywood_buzz',   'Golden Globes nominees announced. Hollywood energy is back. Town feels electric this week.'],
  [-118.320, 34.020, 780, 'venice_local',     'Another coffee shop closing on Abbot Kinney. Rent rises. Neighborhood loses character.'],
  [-118.180, 34.090,1860, 'socal_updates',    'Wildfire smoke over the hills. Devastating fire season for Southern California.'],

  // ── Cuba — Havana (15) ──────────────────────────────────────────────────
  [-82.380, 23.120,  12, 'habanero_real',     'No hay pan en ninguna bodega del municipio. Tercera semana sin harina. Getting worse by the day.'],
  [-82.340, 23.150,  30, 'cubaverdad_',       'Blackout since 6am. Hospital generator barely holding. Cuba 2024 reality.'],
  [-82.410, 23.090,  48, 'habana_streets',    'Pharmacy line since dawn. People waiting for antibiotics that might not arrive.'],
  [-82.300, 23.180,  75, 'malecon_nights',    'Reggaeton on the Malecon tonight. People celebrate regardless. La vida sigue.'],
  [-82.450, 23.130, 100, 'cubalibre_hoy',     'Government promises improvement next quarter. People stopped listening.'],
  [-82.360, 23.140, 135, 'habana_taxi',       'Classic car broke down on the Malecon. Driver fixing it with wire and faith. Cuban engineering.'],
  [-82.400, 23.110, 165, 'cuba_joven',        'Internet cafe packed with young people trying to reach family abroad. One hour wait for 30 minutes online.'],
  [-82.330, 23.160, 280, 'havana_music',      'Live salsa at La Bodeguita. Tourists and locals dancing together. Music heals everything here.'],
  [-82.420, 23.100, 450, 'cuba_medicos',      'Doctors working double shifts with no supplies. Cuban healthcare was our pride.'],
  [-82.370, 23.170, 650, 'habana_art',        'New street art in Vedado commenting on the food crisis. Walls speak when people cannot.'],
  [-82.390, 23.080, 850, 'cuba_campo',        'Farmers market in Havana. Prices tripled but at least there is produce today.'],
  [-82.350, 23.130,1200, 'habana_port',       'Ships in the harbor but supplies not reaching the people. The disconnect is maddening.'],
  [-82.310, 23.190,2000, 'cuba_exodus',       'Another family left for Mexico this week. Neighborhood getting emptier. Who will be left?'],
  [-82.440, 23.070,4000, 'habana_colonial',   'Old Havana buildings crumbling. UNESCO heritage site falling apart. No funds for restoration.'],
  [-82.380, 23.150,7800, 'cuba_beisbol',      'Baseball season starting. The national pastime continues. Some things even crisis cannot take.'],

  // ── China — Beijing (15) ────────────────────────────────────────────────
  [116.400, 39.910,  10, 'beijing_biz',       'New AI chip export restrictions dominating business news. Industry scrambling for alternatives.'],
  [116.360, 39.930,  28, 'china_economy_',    'Another property developer in default. Third this month. Real estate crisis far from resolved.'],
  [116.420, 39.880,  50, 'bjing_city',        'New subway line opens in Chaoyang. Infrastructure expansion never stops. Impressive scale.'],
  [116.380, 39.920,  70, 'beijing_air',       'Pollution index hit 178 AQI. Back to mask season. Some things never change.'],
  [116.440, 39.890, 100, 'cn_techscene',      'Tech conference in Zhongguancun showcasing domestic AI. Competition with the West accelerating.'],
  [116.350, 39.940, 130, 'beijing_food',      'Hutong street food tour at midnight. Best jianbing at 2am. Beijing never really sleeps.'],
  [116.410, 39.900, 165, 'cn_markets',        'Shanghai composite down 3% today. Foreign investors pulling out. Confidence shaken.'],
  [116.390, 39.870, 260, 'beijing_uni',       'Peking University enrollment ceremony. Brightest minds in the country. Pressure is immense.'],
  [116.430, 39.950, 420, 'cn_ev',             'BYD factory tour. Production scale staggering. 100 cars per hour. EV revolution is Chinese.'],
  [116.370, 39.910, 600, 'beijing_culture',   'Forbidden City at sunset. Thousands of years of history. Still takes your breath away.'],
  [116.450, 39.880, 830, 'cn_social',         'WeChat censoring posts about bank protests in Henan. The Great Firewall works both ways.'],
  [116.340, 39.930,1250, 'beijing_winter',    'First snow in Beijing. The city transforms overnight. Children building snowmen in Beihai Park.'],
  [116.410, 39.860,1900, 'cn_space',          'Tiangong station crew returning next week. Space program advancing rapidly. National pride.'],
  [116.380, 39.940,3800, 'beijing_traffic',   'Rush hour gridlock. 4 hours to cross the city. They built the roads but the cars came faster.'],
  [116.460, 39.900,7500, 'cn_education',      'Gaokao prep season. Students studying 16 hours daily. The exam that determines everything.'],

  // ── Brazil — Sao Paulo (10) ─────────────────────────────────────────────
  [-46.630, -23.550,   8, 'sampa_agora',      'Paulista Avenue packed for the protest. Thousands demanding action on cost of living.'],
  [-46.650, -23.530,  42, 'sp_transito',      'Marginal Pinheiros at a standstill. 200km of congestion across the city. A new record.'],
  [-46.610, -23.570,  75, 'brasil_tech',      'Faria Lima fintech corridor buzzing. Three unicorns this quarter. SP is Latin Americas Silicon Valley.'],
  [-46.670, -23.540, 120, 'sampa_cultura',    'Free concert at Ibirapuera Park drew 50000 people. Sao Paulo cultural scene is unmatched.'],
  [-46.600, -23.560, 160, 'sp_seguranca',     'Crime stats down 15% in Centro. New policing strategy showing results but residents remain cautious.'],
  [-46.640, -23.520, 300, 'brasil_economia',  'Real weakening against the dollar again. Import costs squeezing small businesses everywhere.'],
  [-46.680, -23.580, 650, 'sampa_food',       'Best pizza outside of Italy is in Sao Paulo and I will die on this hill. Bras neighborhood.'],
  [-46.590, -23.550,1100, 'sp_futebol',       'Corinthians vs Palmeiras derby this weekend. City divided. Electricity in the air.'],
  [-46.660, -23.510,2500, 'brasil_verde',     'Amazon deforestation data released. Numbers improving but still catastrophic.'],
  [-46.620, -23.590,6000, 'sampa_metro',      'New metro line extension opening next month. Connecting peripheral neighborhoods. Long overdue.'],

  // ── India — Mumbai & Delhi (10) ─────────────────────────────────────────
  [72.880, 19.080,  12, 'mumbai_local',       'Local train packed beyond capacity. Hanging from the door is not commuting its survival.'],
  [77.210, 28.610,  45, 'delhi_smog',         'AQI hit 450 in Delhi today. Cannot see the building across the street. Schools closed.'],
  [72.850, 19.060,  80, 'mumbai_tech',        'Powai tech park expanding. Indias startup ecosystem booming. Mumbai leading the charge.'],
  [77.230, 28.630, 115, 'delhi_politics',     'Parliament session erupted into chaos again. Opposition walkout over farm bill amendments.'],
  [72.900, 19.100, 155, 'mumbai_rain',        'Monsoon flooding in Dharavi. Water waist-deep in the streets. Infrastructure fails the poorest first.'],
  [77.190, 28.590, 350, 'delhi_metro',        'Delhi Metro ridership hit new record. 7 million daily passengers. The city runs on these rails.'],
  [72.870, 19.040, 700, 'mumbai_film',        'Bollywood shooting in Bandra today. Entire street shut down. Star power still runs this city.'],
  [77.250, 28.650,1150, 'delhi_food',         'Street food in Chandni Chowk at midnight. Best paranthas in the world. Fight me.'],
  [72.820, 19.070,2800, 'mumbai_realty',      'Flat prices in Mumbai crossed 50000 per sqft in Worli. Who can afford to live here anymore?'],
  [77.200, 28.570,6500, 'delhi_heritage',     'Restoration of Humayuns Tomb complete. Mughal architecture stunning at sunset. Delhi is ancient.'],

  // ── Russia — Moscow (10) ────────────────────────────────────────────────
  [37.620, 55.750,  10, 'moscow_now',         'Ruble dropping again. Exchange offices with long queues. People converting to yuan and gold.'],
  [37.580, 55.770,  40, 'moscow_metro_',      'Moscow metro still the most beautiful in the world. New station artwork is breathtaking.'],
  [37.650, 55.730,  72, 'ru_economy',         'Sanctions biting harder. European car parts unavailable. Chinese alternatives flooding market.'],
  [37.600, 55.760, 110, 'moscow_life',        'GUM department store packed despite everything. Luxury brands replaced by domestic labels.'],
  [37.550, 55.780, 160, 'ru_tech',            'Yandex stock volatile after restructuring. Russian tech industry finding its own path.'],
  [37.630, 55.740, 280, 'moscow_cold',        'Minus 25 today. Moscow in winter is beautiful and brutal. The city just keeps moving.'],
  [37.670, 55.720, 620, 'ru_culture',         'Bolshoi Theatre season opening. Standing ovation. Some institutions transcend politics.'],
  [37.570, 55.790,1050, 'moscow_traffic',     'MKAD ring road gridlocked at 3am. How is this even possible? Moscow never sleeps.'],
  [37.640, 55.710,2200, 'ru_space',           'Roscosmos launch successful from Baikonur. Space cooperation continues despite everything.'],
  [37.590, 55.800,5500, 'moscow_parks',       'Gorky Park ice skating season opened. Families enjoying the cold. Simple pleasures matter most.'],

  // ── Germany — Berlin (10) ───────────────────────────────────────────────
  [13.400, 52.520,  14, 'berlin_now',          'Bundestag debate on energy policy getting heated. Green transition at a crossroads.'],
  [13.380, 52.540,  48, 'berlin_tech',         'Startup scene in Kreuzberg stronger than ever. Three AI companies funded this week alone.'],
  [13.420, 52.500,  78, 'de_wirtschaft',       'Manufacturing orders down again. German industrial base under pressure from all sides.'],
  [13.360, 52.530, 125, 'berlin_kultur',       'Berghain queue at 4am. Only in Berlin is standing in the cold for hours a good time.'],
  [13.440, 52.510, 168, 'berlin_mitte',        'Housing crisis deepening. Rent cap debate back in Bundestag. Berlin needs solutions yesterday.'],
  [13.390, 52.550, 320, 'de_energie',          'Wind turbine installation in Brandenburg accelerating. Countryside transformed by green energy.'],
  [13.430, 52.490, 680, 'berlin_food_',        'Best doner kebab debate raging again. Kreuzberg vs Neukolln. The eternal Berlin argument.'],
  [13.370, 52.560,1200, 'de_auto',             'VW factory in Wolfsburg cutting shifts. Combustion engine era ending faster than expected.'],
  [13.410, 52.480,2600, 'berlin_wall',         'Walking along the East Side Gallery. 35 years since the Wall fell. Freedom is never permanent.'],
  [13.350, 52.570,6200, 'de_fussball',         'Bundesliga matchday. Hertha fans filling the Olympiastadion. Football unites the city.'],

  // ── Nigeria — Lagos (10) ────────────────────────────────────────────────
  [3.390, 6.450,  10, 'lagos_now',             'Traffic on Third Mainland Bridge at a standstill. 20 minute commute taking 3 hours.'],
  [3.370, 6.470,  44, 'lagos_tech',            'Yaba tech hub buzzing. Nigerian fintech raising $200M this quarter. Africas Silicon Valley.'],
  [3.410, 6.430,  70, 'naija_life',            'Generator fuel prices up 40%. NEPA strikes again. Nigerians spending more on power than rent.'],
  [3.350, 6.480, 118, 'lagos_island',          'Victoria Island flooding after rain. Luxury cars wading through water. Lagos infrastructure.'],
  [3.430, 6.440, 158, 'naija_music',           'Burna Boy concert in Eko Atlantic sold out in minutes. Afrobeats global dominance continues.'],
  [3.380, 6.460, 290, 'lagos_hustle',          'Danfo bus drivers are the real MVPs. Navigating Lagos traffic is an extreme sport.'],
  [3.400, 6.420, 640, 'naija_food',            'Suya spot in Ikeja smoking until 2am. Best grilled meat in West Africa. No debate.'],
  [3.360, 6.490,1080, 'lagos_art',             'Art Lagos fair showcasing Nigerian contemporary art. Collectors from London and New York.'],
  [3.420, 6.410,2400, 'naija_econ',            'Naira hitting new lows. Parallel market rate diverging further from official. Two Nigerias.'],
  [3.340, 6.500,5800, 'lagos_growth',          'New Lekki Deep Sea Port operational. Game changer for West African trade. Lagos is a megacity.'],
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
