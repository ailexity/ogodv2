import { Router } from 'express'
import { db } from '../db.js'
import { authenticate, optionalAuth, requireAdmin } from '../auth.js'

const router = Router()

const KINDS = ['offer', 'warning', 'insight', 'info']
const AUDIENCES = ['all', 'members', 'guests']
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/**
 * A button may only open a page inside the app (`#/trips/12`) or a secure
 * outside address, so a pop-up can't carry a `javascript:` link.
 */
function safeUrl(value) {
  const url = String(value ?? '').trim()
  if (!url) return null
  if (/^#\/[\w\-/?=&.%]*$/.test(url)) return url
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' ? parsed.toString() : undefined
  } catch {
    return undefined
  }
}

function mapAnnouncement(row) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    code: row.code,
    ctaLabel: row.cta_label,
    ctaUrl: row.cta_url,
    audience: row.audience,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    active: Boolean(row.active),
    createdAt: row.created_at,
  }
}

function validate(body) {
  const kind = String(body?.kind ?? 'info')
  const title = String(body?.title ?? '').trim()
  const text = String(body?.body ?? '').trim()
  const audience = String(body?.audience ?? 'all')
  const startsAt = String(body?.startsAt ?? '').trim() || null
  const endsAt = String(body?.endsAt ?? '').trim() || null
  const ctaUrl = safeUrl(body?.ctaUrl)
  const ctaLabel = String(body?.ctaLabel ?? '').trim() || null

  if (!KINDS.includes(kind)) return { error: 'Choose offer, warning, insight or notice' }
  if (!title) return { error: 'Give the pop-up a title' }
  if (title.length > 80) return { error: 'Keep the title under 80 characters' }
  if (text.length > 600) return { error: 'Keep the message under 600 characters' }
  if (!AUDIENCES.includes(audience)) return { error: 'Choose who sees it' }
  if ((startsAt && !DATE_PATTERN.test(startsAt)) || (endsAt && !DATE_PATTERN.test(endsAt))) {
    return { error: 'Dates must look like 2026-12-31' }
  }
  if (startsAt && endsAt && endsAt < startsAt) return { error: 'The end date is before the start date' }
  if (ctaUrl === undefined) return { error: 'The button link must be an app page like #/trips/12, or an https:// address' }
  if (ctaUrl && !ctaLabel) return { error: 'Add a label for the button' }

  return {
    values: {
      kind,
      title,
      body: text,
      code: String(body?.code ?? '').trim().slice(0, 40) || null,
      cta_label: ctaUrl ? ctaLabel.slice(0, 30) : null,
      cta_url: ctaUrl,
      audience,
      starts_at: startsAt,
      ends_at: endsAt,
      active: body?.active === false ? 0 : 1,
    },
  }
}

/** What's running now for this visitor: signed in ("members") or not ("guests"). */
router.get('/', optionalAuth, (req, res) => {
  const audience = req.user ? 'members' : 'guests'
  const rows = db
    .prepare(
      `SELECT * FROM announcements
        WHERE active = 1
          AND audience IN ('all', ?)
          AND (starts_at IS NULL OR starts_at <= date('now'))
          AND (ends_at IS NULL OR ends_at >= date('now'))
        ORDER BY id DESC
        LIMIT 10`,
    )
    .all(audience)
  res.json({ announcements: rows.map(mapAnnouncement) })
})

const admin = Router()
admin.use(authenticate, requireAdmin)

admin.get('/', (_req, res) => {
  const rows = db.prepare('SELECT * FROM announcements ORDER BY id DESC').all()
  res.json({ announcements: rows.map(mapAnnouncement) })
})

admin.post('/', (req, res) => {
  const { error, values } = validate(req.body)
  if (error) return res.status(400).json({ error })
  const result = db
    .prepare(
      `INSERT INTO announcements (kind, title, body, code, cta_label, cta_url, audience, starts_at, ends_at, active, created_by)
       VALUES (@kind, @title, @body, @code, @cta_label, @cta_url, @audience, @starts_at, @ends_at, @active, @created_by)`,
    )
    .run({ ...values, created_by: req.user.id })
  const row = db.prepare('SELECT * FROM announcements WHERE id = ?').get(result.lastInsertRowid)
  res.status(201).json({ announcement: mapAnnouncement(row) })
})

admin.patch('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM announcements WHERE id = ?').get(Number(req.params.id))
  if (!existing) return res.status(404).json({ error: 'Pop-up not found' })

  // Pausing or resuming sends only `active`; anything else is a full edit.
  if (Object.keys(req.body ?? {}).length === 1 && 'active' in req.body) {
    db.prepare('UPDATE announcements SET active = ? WHERE id = ?').run(req.body.active ? 1 : 0, existing.id)
  } else {
    const { error, values } = validate({ ...mapAnnouncement(existing), ...req.body })
    if (error) return res.status(400).json({ error })
    db.prepare(
      `UPDATE announcements
          SET kind = @kind, title = @title, body = @body, code = @code, cta_label = @cta_label,
              cta_url = @cta_url, audience = @audience, starts_at = @starts_at, ends_at = @ends_at,
              active = @active
        WHERE id = @id`,
    ).run({ ...values, id: existing.id })
  }
  const row = db.prepare('SELECT * FROM announcements WHERE id = ?').get(existing.id)
  res.json({ announcement: mapAnnouncement(row) })
})

admin.delete('/:id', (req, res) => {
  const result = db.prepare('DELETE FROM announcements WHERE id = ?').run(Number(req.params.id))
  if (result.changes === 0) return res.status(404).json({ error: 'Pop-up not found' })
  res.json({ ok: true })
})

export { admin as adminAnnouncementRoutes }
export default router
