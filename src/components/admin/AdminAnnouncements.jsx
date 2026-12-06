import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api/client.js'
import { ANNOUNCEMENT_KINDS, AnnouncementCard } from '../Announcements.jsx'

const EMPTY = {
  kind: 'offer',
  title: '',
  body: '',
  code: '',
  ctaLabel: '',
  ctaUrl: '',
  audience: 'all',
  startsAt: '',
  endsAt: '',
}

const AUDIENCES = [
  { value: 'all', label: 'Everyone' },
  { value: 'members', label: 'Signed-in members' },
  { value: 'guests', label: 'Guests (not signed in)' },
]

/** Live, scheduled, ended or paused, from today's date. */
function statusOf(announcement) {
  const today = new Date().toISOString().slice(0, 10)
  if (!announcement.active) return { label: 'Paused', tone: 'suspended' }
  if (announcement.startsAt && announcement.startsAt > today) return { label: 'Scheduled', tone: 'pending' }
  if (announcement.endsAt && announcement.endsAt < today) return { label: 'Ended', tone: 'none' }
  return { label: 'Live', tone: 'verified' }
}

/**
 * Pop-ups for travellers: an offer (with a code), a warning, an insight or a
 * notice. Each shows once per device, to everyone, members or guests, between
 * optional dates.
 */
export default function AdminAnnouncements() {
  const [form, setForm] = useState(EMPTY)
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [sending, setSending] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  const load = useCallback(async () => {
    try {
      const { announcements } = await api.adminAnnouncements()
      setList(announcements)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  function update(e) {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    setError('')
    setNotice('')
  }

  async function send(e) {
    e.preventDefault()
    setSending(true)
    setError('')
    try {
      await api.createAnnouncement(form)
      setForm(EMPTY)
      setNotice('Pop-up sent. People see it the next time they open the app or website.')
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSending(false)
    }
  }

  async function run(id, action) {
    setBusyId(id)
    try {
      await action()
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  function remove(item) {
    if (confirmDeleteId !== item.id) return setConfirmDeleteId(item.id)
    setConfirmDeleteId(null)
    run(item.id, () => api.deleteAnnouncement(item.id))
  }

  return (
    <div className="console-sections">
      <section>
        <h2 className="console-section-title">Send a pop-up</h2>
        <p className="console-section-hint">
          Shown once to each person, on the app and the website. Use it for offers, warnings (weather, route
          closures), travel insights or general notices.
        </p>

        <div className="announce-compose">
          <form className="form announce-form" onSubmit={send}>
            <div className="field">
              <span className="field-label">Type</span>
              <div className="chip-group">
                {Object.entries(ANNOUNCEMENT_KINDS).map(([value, { label }]) => (
                  <button
                    key={value}
                    type="button"
                    className={`chip${form.kind === value ? ' chip-active' : ''}`}
                    aria-pressed={form.kind === value}
                    onClick={() => setForm((prev) => ({ ...prev, kind: value }))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <label className="field">
              <span className="field-label">Title</span>
              <input
                name="title"
                value={form.title}
                onChange={update}
                maxLength={80}
                placeholder={form.kind === 'offer' ? 'e.g. 20% off monsoon treks' : 'e.g. Heavy rain in Himachal this week'}
                required
              />
            </label>

            <label className="field">
              <span className="field-label">Message</span>
              <textarea name="body" value={form.body} onChange={update} rows={3} maxLength={600} />
            </label>

            {form.kind === 'offer' && (
              <label className="field">
                <span className="field-label">
                  Offer code <span className="upload-optional">Optional</span>
                </span>
                <input name="code" value={form.code} onChange={update} maxLength={40} placeholder="e.g. MONSOON20" />
              </label>
            )}

            <div className="field-row">
              <label className="field">
                <span className="field-label">
                  Button label <span className="upload-optional">Optional</span>
                </span>
                <input name="ctaLabel" value={form.ctaLabel} onChange={update} maxLength={30} placeholder="e.g. See trips" />
              </label>
              <label className="field">
                <span className="field-label">Button link</span>
                <input name="ctaUrl" value={form.ctaUrl} onChange={update} placeholder="#/trips/12 or https://…" />
              </label>
            </div>

            <label className="field">
              <span className="field-label">Who sees it</span>
              <select name="audience" value={form.audience} onChange={update}>
                {AUDIENCES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="field-row">
              <label className="field">
                <span className="field-label">From</span>
                <input type="date" name="startsAt" value={form.startsAt} onChange={update} />
              </label>
              <label className="field">
                <span className="field-label">Until</span>
                <input type="date" name="endsAt" value={form.endsAt} onChange={update} min={form.startsAt || undefined} />
              </label>
            </div>
            <span className="field-hint">Leave the dates empty to start now and run until you pause it.</span>

            {error && <p className="form-error">{error}</p>}
            {notice && <p className="save-note">{notice}</p>}

            <button type="submit" className="submit console-save" disabled={sending}>
              {sending ? 'Sending…' : 'Send pop-up'}
            </button>
          </form>

          <div className="announce-preview">
            <span className="field-label">Preview</span>
            <AnnouncementCard announcement={form} preview />
          </div>
        </div>
      </section>

      <section>
        <h2 className="console-section-title">Sent pop-ups</h2>
        {loading && <p className="console-empty">Loading…</p>}
        {!loading && list.length === 0 && <p className="console-empty">Nothing sent yet.</p>}
        {list.length > 0 && (
          <div className="table-wrap">
            <table className="console-table">
              <thead>
                <tr>
                  <th>Pop-up</th>
                  <th>Type</th>
                  <th>Audience</th>
                  <th>Runs</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((item) => {
                  const status = statusOf(item)
                  return (
                    <tr key={item.id}>
                      <td>
                        <span className="table-name">{item.title}</span>
                        <span className="table-email">{item.body?.slice(0, 70) || '—'}</span>
                      </td>
                      <td>{ANNOUNCEMENT_KINDS[item.kind]?.label}</td>
                      <td>{AUDIENCES.find((a) => a.value === item.audience)?.label}</td>
                      <td className="table-muted">
                        {item.startsAt || item.createdAt?.slice(0, 10)} → {item.endsAt || 'no end'}
                      </td>
                      <td>
                        <span className={`status-pill status-${status.tone}`}>{status.label}</span>
                      </td>
                      <td className="row-actions">
                        <button
                          type="button"
                          className="ghost-btn"
                          disabled={busyId === item.id}
                          onClick={() => run(item.id, () => api.updateAnnouncement(item.id, { active: !item.active }))}
                        >
                          {item.active ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          className="ghost-btn danger"
                          disabled={busyId === item.id}
                          onClick={() => remove(item)}
                        >
                          {confirmDeleteId === item.id ? 'Confirm delete' : 'Delete'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
