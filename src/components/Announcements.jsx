import { useEffect, useState } from 'react'
import { api } from '../api/client.js'
import { useBackLayer } from '../hooks/useBackLayer.js'
import { showToast } from './Toaster.jsx'
import { CloseIcon, CompassIcon, MegaphoneIcon, ShieldIcon, TicketIcon } from './icons.jsx'

export const ANNOUNCEMENT_KINDS = {
  offer: { label: 'Offer', Icon: TicketIcon },
  warning: { label: 'Heads up', Icon: ShieldIcon },
  insight: { label: 'Insight', Icon: CompassIcon },
  info: { label: 'Notice', Icon: MegaphoneIcon },
}

const SEEN_KEY = 'ogod_seen_announcements'
// How long after the page loads before a pop-up appears, so it doesn't land on top of the first paint.
const SHOW_DELAY_MS = 1200

function loadSeen() {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]'))
  } catch {
    return new Set()
  }
}

function markSeen(id) {
  try {
    const seen = loadSeen()
    seen.add(id)
    // Old ids are dropped so the list can't grow forever.
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-100)))
  } catch {
    // Storage blocked: it may show again next visit, which is harmless.
  }
}

function openLink(url) {
  if (url.startsWith('#')) window.location.hash = url.slice(1)
  else window.open(url, '_blank', 'noopener,noreferrer')
}

/** The pop-up itself. Also used by the admin console as a live preview. */
export function AnnouncementCard({ announcement, onClose, preview = false }) {
  const kind = ANNOUNCEMENT_KINDS[announcement.kind] ?? ANNOUNCEMENT_KINDS.info

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(announcement.code)
      showToast('Code copied')
    } catch {
      window.prompt('Copy this code', announcement.code)
    }
  }

  return (
    <div
      className={`announcement announcement-${announcement.kind}`}
      role={preview ? undefined : 'dialog'}
      aria-modal={preview ? undefined : 'true'}
      aria-labelledby={preview ? undefined : 'announcement-title'}
    >
      <div className="announcement-band">
        <span className="announcement-icon" aria-hidden="true">
          <kind.Icon />
        </span>
        <span className="announcement-kind">{kind.label}</span>
        {onClose && (
          <button type="button" className="announcement-close" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        )}
      </div>
      <div className="announcement-body">
        <h2 id={preview ? undefined : 'announcement-title'} className="announcement-title">
          {announcement.title || 'Your title'}
        </h2>
        {announcement.body && <p className="announcement-text">{announcement.body}</p>}
        {announcement.code && (
          <button type="button" className="announcement-code" onClick={copyCode}>
            <span>{announcement.code}</span>
            <span className="announcement-code-hint">Tap to copy</span>
          </button>
        )}
        <div className="announcement-actions">
          {announcement.ctaUrl && announcement.ctaLabel && (
            <button
              type="button"
              className="submit"
              onClick={() => {
                if (preview) return
                onClose?.()
                openLink(announcement.ctaUrl)
              }}
            >
              {announcement.ctaLabel}
            </button>
          )}
          {onClose && (
            <button type="button" className="ghost-btn full-width" onClick={onClose}>
              Got it
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Shows the admin's pop-ups (offers, warnings, insights) one at a time, each
 * once per device. Waits while `paused` (the welcome board or app tour is up).
 */
export default function AnnouncementPopup({ signedIn, paused = false }) {
  const [queue, setQueue] = useState([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      api
        .announcements()
        .then(({ announcements }) => {
          if (cancelled) return
          const seen = loadSeen()
          // Oldest first, so a newer one doesn't hide an earlier one that is still running.
          setQueue(announcements.filter((a) => !seen.has(a.id)).reverse())
          setReady(true)
        })
        .catch(() => {})
    }, SHOW_DELAY_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [signedIn])

  const current = ready && !paused ? queue[0] : null
  useBackLayer(Boolean(current), dismiss)

  function dismiss() {
    if (!queue[0]) return
    markSeen(queue[0].id)
    setQueue((prev) => prev.slice(1))
  }

  if (!current) return null
  return (
    <div className="announcement-backdrop" onClick={dismiss}>
      <div onClick={(e) => e.stopPropagation()}>
        <AnnouncementCard key={current.id} announcement={current} onClose={dismiss} />
      </div>
    </div>
  )
}
