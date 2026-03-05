/**
 * Vercel Serverless Function — /api/auth
 * Validates the site password. If no SITE_PASSWORD env var is set, access is unrestricted.
 */
module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { password } = req.body || {}
  const sitePassword = process.env.SITE_PASSWORD
  if (!sitePassword) {
    return res.json({ ok: true })
  }
  if (password === sitePassword) {
    return res.json({ ok: true })
  }
  res.status(401).json({ ok: false, error: 'Incorrect password' })
}
