/**
 * Vercel Serverless Function — /api/config
 * Exposes the public Mapbox token to the frontend without bundling it into client source.
 */
module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET')

  if (!process.env.MAPBOX_TOKEN) {
    return res.status(500).json({ error: 'MAPBOX_TOKEN not configured' })
  }
  res.json({ mapboxToken: process.env.MAPBOX_TOKEN })
}
