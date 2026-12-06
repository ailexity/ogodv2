import { useEffect, useState } from 'react'
import { api } from '../api/client.js'
import { GENDER_OPTIONS } from '../data/categories.js'
import { TripCover, formatMoney } from './TripDetail.jsx'
import { FormCard, FormFooter } from './FormParts.jsx'
import { CloseIcon } from './icons.jsx'
import { formatDateRange } from '../data/dates.js'
import { useBackLayer } from '../hooks/useBackLayer.js'

function emptyTraveler() {
  return { name: '', age: '', gender: '' }
}

/**
 * Doc §6 step 5 / §8.3. The lead traveler is the single point of contact for
 * the booking — companions are recorded by name, age and gender only.
 */
export default function BookTrip({ trip, user, onClose, onBooked }) {
  const seatsLeft = trip.seatsLeft ?? trip.maxGroupSize
  const [party, setParty] = useState(() => [
    {
      name: user.name ?? '',
      age: user.age ?? '',
      gender: '',
      phone: user.phone ?? '',
      email: user.email ?? '',
    },
  ])
  const [notes, setNotes] = useState('')
  const [quote, setQuote] = useState(null)
  const [quoteError, setQuoteError] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const count = party.length
  const free = !trip.pricePerPerson
  useBackLayer(true, onClose)

  // The server owns the maths, so the summary always asks it for the total.
  useEffect(() => {
    if (free) return undefined
    let cancelled = false
    setQuoteError('')
    api
      .quoteBooking(trip.id, count)
      .then(({ quote: result }) => !cancelled && setQuote(result))
      .catch((err) => {
        if (cancelled) return
        setQuote(null)
        setQuoteError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [trip.id, count, free])

  function updateTraveler(index, field, value) {
    setParty((prev) => prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)))
    setError('')
  }

  function addTraveler() {
    if (count >= seatsLeft) {
      setError(`Only ${seatsLeft} ${seatsLeft === 1 ? 'seat is' : 'seats are'} left on this trip`)
      return
    }
    setParty((prev) => [...prev, emptyTraveler()])
    setError('')
  }

  function removeTraveler(index) {
    setParty((prev) => prev.filter((_, i) => i !== index))
    setError('')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')

    const lead = party[0]
    if (!lead.name.trim()) return setError('Enter the lead traveller’s name')
    if (!lead.phone?.trim()) return setError('A contact phone number is required')
    if (!lead.email?.trim()) return setError('A contact email address is required')
    for (const [i, person] of party.entries()) {
      if (!person.name.trim()) return setError(`Enter a name for traveller ${i + 1}`)
    }

    setSubmitting(true)
    try {
      const { booking, conversationId } = await api.createBooking({ tripId: trip.id, notes, party })
      onBooked(booking, conversationId)
    } catch (err) {
      setError(err.message)
      setSubmitting(false)
    }
  }

  const totalLabel = free
    ? 'Free'
    : quote
      ? formatMoney(quote.total, quote.currency)
      : formatMoney(trip.pricePerPerson * count, trip.currency)

  return (
    <div className="edit-overlay">
      <header className="edit-header">
        <button type="button" className="edit-icon-btn" onClick={onClose} aria-label="Cancel">
          <CloseIcon />
        </button>
        <h2 className="edit-header-title">{free ? 'Come along' : 'Book trip'}</h2>
        <span className="edit-header-spacer" />
      </header>

      <div className="edit-body form-body">
        <div className="book-summary book-summary-card">
          <span className="book-summary-media">
            <TripCover trip={trip} />
          </span>
          <div className="book-summary-text">
            <h3 className="book-trip-title">{trip.title}</h3>
            <p className="book-trip-meta">
              {trip.destination}
              {trip.durationDays ? ` · ${trip.durationDays} ${trip.durationDays === 1 ? 'day' : 'days'}` : ''}
            </p>
            {trip.startDate && <p className="book-trip-meta">{formatDateRange(trip.startDate, trip.endDate)}</p>}
            <p className="book-trip-meta book-trip-price">
              {free ? 'Free' : `${formatMoney(trip.pricePerPerson, trip.currency)} per person`} · {seatsLeft}{' '}
              {seatsLeft === 1 ? 'seat' : 'seats'} left
            </p>
          </div>
        </div>

        <form id="book-form" className="form" onSubmit={handleSubmit}>
          <FormCard
            step={1}
            title="Who’s going"
            hint="The lead traveller is the main contact for the whole group."
            aside={
              <div className="stepper stepper-sm">
                <button
                  type="button"
                  className="stepper-btn"
                  onClick={() => removeTraveler(count - 1)}
                  disabled={count <= 1}
                  aria-label="Remove a traveller"
                >
                  −
                </button>
                <span className="stepper-value" aria-live="polite">
                  {count}
                </span>
                <button
                  type="button"
                  className="stepper-btn"
                  onClick={addTraveler}
                  disabled={count >= seatsLeft}
                  aria-label="Add a traveller"
                >
                  +
                </button>
              </div>
            }
          >
            {party.map((person, index) => (
              <div key={index} className="party-card">
                <div className="party-card-head">
                  <span className="party-card-title">
                    {index === 0 ? 'Lead traveller' : `Traveller ${index + 1}`}
                  </span>
                  {index === 0 ? (
                    <span className="party-tag">Main contact</span>
                  ) : (
                    <button type="button" className="party-remove" onClick={() => removeTraveler(index)}>
                      Remove
                    </button>
                  )}
                </div>

                <label className="field">
                  <span className="field-label">Full name</span>
                  <input
                    type="text"
                    value={person.name}
                    onChange={(e) => updateTraveler(index, 'name', e.target.value)}
                    placeholder="As printed on their ID"
                    required
                  />
                </label>

                <div className="field-row">
                  <label className="field">
                    <span className="field-label">Age</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={person.age}
                      onChange={(e) => updateTraveler(index, 'age', e.target.value)}
                      min="0"
                      max="120"
                    />
                  </label>

                  <label className="field">
                    <span className="field-label">Gender</span>
                    <select value={person.gender} onChange={(e) => updateTraveler(index, 'gender', e.target.value)}>
                      <option value="">Select</option>
                      {GENDER_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {index === 0 && (
                  <div className="field-row field-row-stack">
                    <label className="field">
                      <span className="field-label">Phone number</span>
                      <input
                        type="tel"
                        value={person.phone ?? ''}
                        onChange={(e) => updateTraveler(index, 'phone', e.target.value)}
                        autoComplete="tel"
                        required
                      />
                    </label>

                    <label className="field">
                      <span className="field-label">Email address</span>
                      <input
                        type="email"
                        value={person.email ?? ''}
                        onChange={(e) => updateTraveler(index, 'email', e.target.value)}
                        autoComplete="email"
                        required
                      />
                    </label>
                  </div>
                )}
              </div>
            ))}
          </FormCard>

          <FormCard step={2} title="Note for the guide" optional>
            <textarea
              className="form-card-textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Dietary needs, accessibility, arrival time…"
              aria-label="Note for the guide"
            />
          </FormCard>

          <FormCard step={3} title={free ? 'Nothing to pay' : 'Price & payment'}>
            {free ? (
              <p className="field-hint form-card-text">
                This trip is free. You&apos;re in as soon as you send this, and your ticket arrives in Messages.
              </p>
            ) : (
              <>
                {quote ? (
                  <div className="price-rows">
                    <div className="price-row">
                      <span>
                        {formatMoney(trip.pricePerPerson, trip.currency)} × {count}{' '}
                        {count === 1 ? 'traveller' : 'travellers'}
                      </span>
                      <span>{formatMoney(quote.total, quote.currency)}</span>
                    </div>
                    <div className="price-row price-total">
                      <span>Total</span>
                      <span>{formatMoney(quote.total, quote.currency)}</span>
                    </div>
                  </div>
                ) : quoteError ? (
                  <p className="form-error">Couldn&apos;t load the price: {quoteError}</p>
                ) : (
                  <p className="field-hint">Calculating…</p>
                )}
                <ol className="pay-steps">
                  <li>Send this request.</li>
                  <li>Your guide messages you their UPI ID. Pay them on it.</li>
                  <li>Send the payment screenshot in the chat. Your ticket arrives once they confirm.</li>
                </ol>
              </>
            )}
          </FormCard>
        </form>
      </div>

      <FormFooter
        error={error}
        summary={
          <>
            <span className="form-footer-amount">{totalLabel}</span>
            <span className="form-footer-note">
              {count} {count === 1 ? 'traveller' : 'travellers'}
            </span>
          </>
        }
      >
        <button className="submit" type="submit" form="book-form" disabled={submitting} aria-busy={submitting}>
          {submitting ? 'Sending…' : free ? 'Count me in' : 'Send request'}
        </button>
      </FormFooter>
    </div>
  )
}
