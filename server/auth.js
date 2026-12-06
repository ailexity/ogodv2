import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { db, DATA_DIR } from './db.js'

// "Remember me" keeps a session for 30 days; otherwise it lasts a day.
const TOKEN_TTL = { remember: '30d', session: '1d' }

function loadSecret() {
  if (process.env.OGOD_JWT_SECRET) return process.env.OGOD_JWT_SECRET

  // Dev fallback: persist a generated secret so restarting the server does not
  // invalidate every token that is already in a browser.
  const secretFile = path.join(DATA_DIR, '.jwt-secret')
  if (!existsSync(secretFile)) {
    writeFileSync(secretFile, randomBytes(48).toString('hex'), { mode: 0o600 })
  }
  return readFileSync(secretFile, 'utf8').trim()
}

const SECRET = loadSecret()

export function signToken(user, { remember = false } = {}) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      ver: user.token_version ?? 0,
      // Marks a "Remember me" session, so it can be renewed while it's in use.
      ...(remember ? { rem: 1 } : {}),
    },
    SECRET,
    { expiresIn: remember ? TOKEN_TTL.remember : TOKEN_TTL.session },
  )
}

/** How old a remembered token gets before /me hands out a fresh 30-day one. */
const RENEW_AFTER_SECONDS = 24 * 60 * 60

/**
 * A remembered session slides: someone who opens the app at least once a month
 * stays signed in, rather than being signed out 30 days after they ticked the box.
 */
export function renewedToken(req) {
  const payload = req.tokenPayload
  if (!payload?.rem || !payload.iat) return null
  if (Date.now() / 1000 - payload.iat < RENEW_AFTER_SECONDS) return null
  return signToken(req.user, { remember: true })
}

/** A token minted before the user's last password change no longer counts. */
function isCurrent(payload, row) {
  return (payload.ver ?? 0) === (row.token_version ?? 0)
}

export function publicUser(row) {
  if (!row) return null
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    age: row.age,
    phone: row.phone,
    address: row.address,
    bio: row.bio,
    interests: JSON.parse(row.interests ?? '[]'),
    languages: JSON.parse(row.languages ?? '[]'),
    suspended: row.guide_status === 'suspended',
    payoutUpi: row.payout_upi,
    disabled: Boolean(row.disabled),
    emailVerified: Boolean(row.email_verified),
    hasPassword: Boolean(row.password_hash),
    googleLinked: Boolean(row.google_id),
    tourCompleted: Boolean(row.tour_completed_at),
    companionVisible: Boolean(row.companion_visible),
  }
}

export function authenticate(req, res, next) {
  const header = req.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return res.status(401).json({ error: 'Sign in to continue' })

  let payload
  try {
    payload = jwt.verify(token, SECRET)
  } catch {
    return res.status(401).json({ error: 'Session expired, please sign in again' })
  }

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub)
  if (!row) return res.status(401).json({ error: 'Account no longer exists' })
  if (!isCurrent(payload, row)) {
    return res.status(401).json({ error: 'Your password was changed, please sign in again' })
  }
  if (row.disabled) return res.status(403).json({ error: 'This account has been disabled' })

  req.user = row
  req.tokenPayload = payload
  next()
}

export function optionalAuth(req, _res, next) {
  const header = req.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (token) {
    try {
      const payload = jwt.verify(token, SECRET)
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub)
      if (row && isCurrent(payload, row) && !row.disabled) req.user = row
    } catch {
      // An invalid token on a public route is treated as a signed-out visitor.
    }
  }
  next()
}

export function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' })
  }
  next()
}

/** Anyone signed in can post a trip, and is the guide on it. Only a suspension stops them. */
export function requireCanPost(req, res, next) {
  if (req.user.guide_status === 'suspended') {
    return res.status(403).json({ error: 'Your account is suspended from posting trips, contact support' })
  }
  next()
}
