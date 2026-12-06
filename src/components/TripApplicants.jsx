import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client.js'
import { BOOKING_STATUS, GENDER_OPTIONS } from '../data/categories.js'
import { timeAgo } from '../data/dates.js'
import { useBackLayer } from '../hooks/useBackLayer.js'
import { formatMoney, getInitials, moneyOrFree } from './TripDetail.jsx'
import { CheckIcon, CloseIcon, MessageIcon } from './icons.jsx'
import { showToast } from './Toaster.jsx'

const GENDER_LABEL = Object.fromEntries(GENDER_OPTIONS.map((o) => [o.value, o.label]))

/** Doc §5 step 5: the guide's roster — who applied, who is confirmed. */
export default function TripApplicants({ trip, onClose, onChanged, onMessage }) {
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [declining, setDeclining] = useState(null)
  const [busyId, setBusyId] = useState(null)
  useBackLayer(true, onClose)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { bookings: rows } = await api.tripBookings(trip.id)
      setBookings(rows)
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [trip.id])

  useEffect(() => {
    load()
  }, [load])

  const [approving, setApproving] = useState(null)

  async function approve(booking, note) {
    setBusyId(booking.id)
    setError('')
    try {
      await api.approveBooking(booking.id, note, true)
      setApproving(null)
      showToast(`${booking.party[0]?.name?.split(' ')[0] ?? 'They'}’re confirmed. Their ticket is on its way.`)
      await load()
      onChanged?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  async function decline(booking, note) {
    setBusyId(booking.id)
    setError('')
    try {
      await api.declineBooking(booking.id, note)
      setDeclining(null)
      await load()
      onChanged?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const requests = bookings.filter((b) => b.status === 'pending')
  const confirmed = bookings.filter((b) => b.status === 'confirmed' || b.status === 'completed')
  const cancelled = bookings.filter((b) => b.status === 'cancelled')
  const seatsTaken = confirmed.reduce((sum, b) => sum + b.travelers, 0)

  return (
    <div className="edit-overlay">
      <header className="edit-header">
        <button type="button" className="edit-icon-btn" onClick={onClose} aria-label="Back">
          <CloseIcon />
        </button>
        <h2 className="edit-header-title">Applicants</h2>
        <span className="edit-header-spacer" />
      </header>

      <div className="edit-body">
        <section className="roster-summary">
          <h3 className="book-trip-title">{trip.title}</h3>
          <div
            className="seat-meter"
            role="meter"
            aria-label="Seats confirmed"
            aria-valuemin={0}
            aria-valuemax={trip.maxGroupSize}
            aria-valuenow={seatsTaken}
          >
            <span style={{ width: `${Math.min(100, (seatsTaken / Math.max(1, trip.maxGroupSize)) * 100)}%` }} />
          </div>
          <div className="roster-stats">
            <div className={`roster-stat${requests.length > 0 ? ' roster-stat-alert' : ''}`}>
              <span className="roster-stat-value">{requests.length}</span>
              <span className="roster-stat-label">waiting</span>
            </div>
            <div className="roster-stat">
              <span className="roster-stat-value">
                {seatsTaken}/{trip.maxGroupSize}
              </span>
              <span className="roster-stat-label">seats confirmed</span>
            </div>
            <div className="roster-stat">
              <span className="roster-stat-value">{Math.max(0, trip.maxGroupSize - seatsTaken)}</span>
              <span className="roster-stat-label">seats left</span>
            </div>
          </div>
        </section>

        {error && <p className="form-error">{error}</p>}
        {loading && <p className="console-empty">Loading applicants…</p>}

        {!loading && bookings.length === 0 && (
          <div className="empty-state">
            <p>No one has applied yet.</p>
            <p className="field-hint">Applications appear here as soon as a traveller books this trip.</p>
          </div>
        )}

        {!loading && (
          <>
            <ApplicantGroup
              title="Waiting for you"
              hint="Approve once their payment has reached your account."
              bookings={requests}
              busyId={busyId}
              onApprove={setApproving}
              onDecline={setDeclining}
              onMessage={onMessage}
            />
            <ApplicantGroup
              title="Confirmed"
              bookings={confirmed}
              busyId={busyId}
              onDecline={setDeclining}
              onMessage={onMessage}
            />
            <ApplicantGroup title="Cancelled" bookings={cancelled} busyId={busyId} onMessage={onMessage} />
          </>
        )}
      </div>

      {approving && (
        <ApproveSheet
          booking={approving}
          busy={busyId === approving.id}
          onClose={() => setApproving(null)}
          onConfirm={(note) => approve(approving, note)}
        />
      )}

      {declining && (
        <DeclineSheet
          booking={declining}
          busy={busyId === declining.id}
          onClose={() => setDeclining(null)}
          onConfirm={(note) => decline(declining, note)}
        />
      )}
    </div>
  )
}

function ApplicantGroup({ title, hint, bookings, busyId, onApprove, onDecline, onMessage }) {
  if (bookings.length === 0) return null

  return (
    <section className="applicant-group">
      <h3 className="form-section-title applicant-group-title">
        {title} <span className="section-count">{bookings.length}</span>
      </h3>
      {hint && <p className="field-hint applicant-group-hint">{hint}</p>}
      {bookings.map((booking) => (
        <ApplicantCard
          key={booking.id}
          booking={booking}
          busy={busyId === booking.id}
          onApprove={onApprove}
          onDecline={onDecline}
          onMessage={onMessage}
        />
      ))}
    </section>
  )
}

/** Where a paid request stands: requested → payment sent → approved. */
function PaymentTracker({ booking }) {
  const paid = booking.paymentStatus === 'proof_sent' || booking.paymentStatus === 'received'
  const steps = [
    { label: 'Requested', done: true },
    { label: paid ? 'Screenshot sent' : 'Awaiting payment', done: paid },
    { label: 'Approved', done: booking.status === 'confirmed' },
  ]
  return (
    <ol className="pay-tracker" aria-label="Payment progress">
      {steps.map((step, i) => (
        <li key={step.label} className={step.done ? 'pay-tracker-done' : i === steps.findIndex((s) => !s.done) ? 'pay-tracker-current' : ''}>
          <span className="pay-tracker-dot">{step.done ? <CheckIcon /> : i + 1}</span>
          <span className="pay-tracker-label">{step.label}</span>
        </li>
      ))}
    </ol>
  )
}

export function ApplicantCard({ booking, busy, onApprove, onDecline, onMessage }) {
  const lead = booking.party.find((p) => p.lead) ?? booking.party[0]
  const companions = booking.party.filter((p) => !p.lead)
  const status = BOOKING_STATUS[booking.status]
  const paidTrip = Number(booking.totalPaid) > 0
  const pending = booking.status === 'pending'

  return (
    <article className={`applicant-card${pending ? ' applicant-card-pending' : ''}`}>
      <header className="applicant-head">
        <span className="profile-avatar applicant-avatar">{getInitials(lead?.name)}</span>
        <div className="applicant-identity">
          <p className="applicant-name">{lead?.name}</p>
          <p className="applicant-meta">
            {booking.travelers} {booking.travelers === 1 ? 'traveller' : 'travellers'} · Applied{' '}
            {timeAgo(booking.bookedAt)}
          </p>
        </div>
        <div className="applicant-amount">
          <span className="applicant-amount-value">{moneyOrFree(booking.totalPaid, booking.trip.currency)}</span>
          <span className={`status-pill status-tone-${status.tone}`}>{status.label}</span>
        </div>
      </header>

      {pending && paidTrip && <PaymentTracker booking={booking} />}

      {(lead?.phone || lead?.email) && (
        <div className="applicant-contact">
          {lead?.phone && (
            <a className="applicant-contact-item" href={`tel:${lead.phone}`}>
              <span className="applicant-contact-label">Phone</span>
              <span className="applicant-contact-value">{lead.phone}</span>
            </a>
          )}
          {lead?.email && (
            <a className="applicant-contact-item" href={`mailto:${lead.email}`}>
              <span className="applicant-contact-label">Email</span>
              <span className="applicant-contact-value">{lead.email}</span>
            </a>
          )}
        </div>
      )}

      <div className="applicant-party">
        <span className="field-label">Who&apos;s coming</span>
        <ul>
          {booking.party.map((person, i) => (
            <li key={i}>
              <span className="party-person-name">{person.name}</span>
              <span className="party-person-meta">
                {[
                  person.lead ? 'Lead' : null,
                  person.age ? `${person.age}` : null,
                  person.gender ? GENDER_LABEL[person.gender] ?? person.gender : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </li>
          ))}
        </ul>
        {companions.length > 0 && <p className="field-hint">Contact details are held for the lead traveller only.</p>}
      </div>

      {booking.notes && (
        <div className="applicant-note">
          <span className="field-label">Traveller&apos;s note</span>
          <p>{booking.notes}</p>
        </div>
      )}

      {booking.guideNote && (
        <div className="applicant-note">
          <span className="field-label">Your note</span>
          <p>{booking.guideNote}</p>
        </div>
      )}

      <div className={`applicant-actions${onApprove ? ' applicant-actions-decide' : ''}`}>
        {onMessage && booking.bookedBy && (
          <button
            type="button"
            className="ghost-btn applicant-action-message"
            onClick={() => onMessage(booking)}
            aria-label={`Message ${booking.bookedBy.name}`}
            title={`Message ${booking.bookedBy.name}`}
          >
            <MessageIcon />
            {!onApprove && !onDecline && <span>Message {booking.bookedBy.name.split(' ')[0]}</span>}
          </button>
        )}
        {onDecline && (
          <button type="button" className="ghost-btn danger" disabled={busy} onClick={() => onDecline(booking)}>
            {booking.status === 'confirmed' ? 'Remove from trip' : 'Decline'}
          </button>
        )}
        {onApprove && (
          <button type="button" className="submit applicant-approve" disabled={busy} onClick={() => onApprove(booking)}>
            <CheckIcon />
            Approve
          </button>
        )}
      </div>
    </article>
  )
}

/**
 * Approving confirms the seats and sends the PDF ticket, so on a paid trip the
 * guide ticks that the money has arrived first.
 */
function ApproveSheet({ booking, busy, onClose, onConfirm }) {
  const [received, setReceived] = useState(false)
  const [note, setNote] = useState('')
  useBackLayer(true, onClose)
  const lead = booking.party.find((p) => p.lead) ?? booking.party[0]
  const paidTrip = Number(booking.totalPaid) > 0
  const amount = formatMoney(booking.totalPaid, booking.trip.currency)

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label="Approve booking" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h3 className="sheet-title">Approve {lead?.name?.split(' ')[0]}’s booking</h3>
        <div className="sheet-body approve-sheet">
          <div className="approve-summary">
            <div>
              <span className="approve-summary-label">Travellers</span>
              <span className="approve-summary-value">{booking.travelers}</span>
            </div>
            <div>
              <span className="approve-summary-label">Amount</span>
              <span className="approve-summary-value">{paidTrip ? amount : 'Free'}</span>
            </div>
            <div>
              <span className="approve-summary-label">Payment</span>
              <span className="approve-summary-value">
                {booking.paymentStatus === 'proof_sent' ? 'Screenshot sent' : paidTrip ? 'Not sent yet' : '—'}
              </span>
            </div>
          </div>

          {paidTrip && (
            <label className="approve-check">
              <input type="checkbox" checked={received} onChange={(e) => setReceived(e.target.checked)} />
              <span>
                I’ve checked my account and <strong>{amount}</strong> has arrived.
              </span>
            </label>
          )}

          <label className="field">
            <span className="field-label">
              Message to the traveller <span className="upload-optional">Optional</span>
            </span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="e.g. See you at the bus stand at 6!"
            />
          </label>

          <div className="decision-row">
            <button type="button" className="ghost-btn" onClick={onClose}>
              Not yet
            </button>
            <button
              type="button"
              className="submit"
              disabled={busy || (paidTrip && !received)}
              onClick={() => onConfirm(note.trim())}
            >
              {busy ? 'Approving…' : 'Approve booking'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function DeclineSheet({ booking, busy, onClose, onConfirm }) {
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  useBackLayer(true, onClose)

  function submit() {
    if (!note.trim()) {
      setError('Give the traveller a reason so they know what happened')
      return
    }
    onConfirm(note.trim())
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h3 className="sheet-title">
          {booking.status === 'confirmed' ? 'Remove from trip' : 'Decline application'}
        </h3>
        <div className="sheet-body">
          <p className="field-hint">
            {booking.travelers === 1
              ? 'Their seat goes back into your remaining capacity.'
              : `Their ${booking.travelers} seats go back into your remaining capacity.`}
          </p>
          <label className="field">
            <span className="field-label">Reason</span>
            <textarea
              value={note}
              onChange={(e) => {
                setNote(e.target.value)
                setError('')
              }}
              rows={3}
              placeholder="Shared with the traveller"
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="decision-row">
            <button type="button" className="ghost-btn" onClick={onClose}>
              Keep
            </button>
            <button type="button" className="ghost-btn danger" disabled={busy} onClick={submit}>
              {busy ? 'Saving…' : 'Confirm'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
