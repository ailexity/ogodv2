import { Router } from 'express'
import { db } from '../db.js'
import { optionalAuth } from '../auth.js'
import { TRIP_QUERY, mapTrip } from './trips.js'
import { BLOG_QUERY, mapBlog } from './blogs.js'

const router = Router()

/**
 * Who has a public profile. Guests can see these (no sign-in needed), so only
 * people who have already put themselves out there count: they host a trip,
 * posted a story, or switched on "Show me in travel companion search".
 * A profile never includes email, phone, address, age or payment details.
 */
const PUBLIC_PERSON = `
  u.role != 'admin' AND u.disabled = 0 AND (
    u.companion_visible = 1
    OR EXISTS (SELECT 1 FROM trips t WHERE t.guide_id = u.id AND t.status != 'draft')
    OR EXISTS (SELECT 1 FROM blogs b WHERE b.author_id = u.id AND b.status = 'published')
  )
`

const PERSON_QUERY = `
  SELECT u.id, u.name, u.bio, u.interests, u.languages, u.created_at, u.companion_visible,
         (SELECT COUNT(*) FROM trips t
           WHERE t.guide_id = u.id AND t.status NOT IN ('draft', 'cancelled')) AS trips_hosted,
         (SELECT COUNT(*) FROM blogs b
           WHERE b.author_id = u.id AND b.status = 'published') AS stories,
         (SELECT COALESCE(SUM(bk.travelers), 0) FROM bookings bk JOIN trips t ON t.id = bk.trip_id
           WHERE t.guide_id = u.id AND bk.status IN ('confirmed', 'completed')) AS travellers_hosted
    FROM users u
`

function mapPerson(row) {
  return {
    id: row.id,
    name: row.name,
    bio: row.bio,
    interests: JSON.parse(row.interests ?? '[]'),
    languages: JSON.parse(row.languages ?? '[]'),
    memberSince: row.created_at,
    // Looking for people to travel with, rather than only public as a host or writer.
    lookingForCompanions: Boolean(row.companion_visible),
    tripsHosted: row.trips_hosted ?? 0,
    stories: row.stories ?? 0,
    travellersHosted: row.travellers_hosted ?? 0,
  }
}

/** Search travel companions: by name or bio, interest and language. */
router.get('/', (req, res) => {
  const q = String(req.query.q ?? '').trim()
  const interest = String(req.query.interest ?? '').trim()
  const language = String(req.query.language ?? '').trim()

  const clauses = [PUBLIC_PERSON]
  const params = []
  if (q) {
    clauses.push('(u.name LIKE ? OR u.bio LIKE ?)')
    params.push(`%${q}%`, `%${q}%`)
  }
  if (interest) {
    clauses.push('u.interests LIKE ?')
    params.push(`%${JSON.stringify(interest)}%`)
  }
  if (language) {
    clauses.push('u.languages LIKE ?')
    params.push(`%${JSON.stringify(language)}%`)
  }

  const rows = db
    .prepare(
      `${PERSON_QUERY} WHERE ${clauses.join(' AND ')}
       ORDER BY u.companion_visible DESC, trips_hosted DESC, u.name COLLATE NOCASE
       LIMIT 60`,
    )
    .all(...params)

  res.json({ people: rows.map(mapPerson) })
})

/** A trip creator's (or companion's) public profile, with their open trips and stories. */
router.get('/:id', optionalAuth, (req, res) => {
  const id = Number(req.params.id)
  const row = db.prepare(`${PERSON_QUERY} WHERE u.id = ? AND ${PUBLIC_PERSON}`).get(id)
  if (!row) return res.status(404).json({ error: 'This profile isn’t public' })

  const trips = db
    .prepare(
      `${TRIP_QUERY}
        WHERE t.guide_id = ?
          AND t.status IN ('published', 'booking_open', 'booking_closed')
          AND (t.start_date IS NULL OR t.start_date > date('now'))
        ORDER BY t.start_date IS NULL, t.start_date, t.id DESC
        LIMIT 12`,
    )
    .all(id)
    .map((trip) => mapTrip(trip))

  const recentStories = db
    .prepare(`${BLOG_QUERY} WHERE b.author_id = ? AND b.status = 'published' ORDER BY b.created_at DESC LIMIT 6`)
    .all(id)
    .map(mapBlog)

  res.json({ person: { ...mapPerson(row), trips, recentStories } })
})

export default router
