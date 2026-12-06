import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.js'
import {
  DIFFICULTIES,
  LANGUAGE_OPTIONS,
  TRIP_CATEGORIES,
} from '../data/categories.js'
import { useBackLayer } from '../hooks/useBackLayer.js'
import { CloseIcon, ImageIcon, PlusIcon } from './icons.jsx'
import { TripCover } from './TripDetail.jsx'
import { showToast } from './Toaster.jsx'
import { FormCard, FormFooter } from './FormParts.jsx'
import {
  addDays,
  daysBetween,
  deadlineCountdown,
  formatDate,
  formatDateRange,
  todayISO,
  tripCountdown,
} from '../data/dates.js'

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP']
const MAX_COVER_BYTES = 10 * 1024 * 1024

/** Where an unfinished new trip is kept on this device, so closing the form loses nothing. */
function draftKey(user) {
  return `ogod_trip_draft_${user.id}`
}

function loadDraft(user) {
  try {
    const raw = localStorage.getItem(draftKey(user))
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function clearDraft(user) {
  try {
    localStorage.removeItem(draftKey(user))
  } catch {
    // Storage can be blocked; there is simply no draft to clear.
  }
}

function withoutContact(form) {
  if (!form) return {}
  const { upi: _upi, phone: _phone, ...rest } = form
  return rest
}

function tripDays(trip) {
  if (trip?.startDate && trip?.endDate) return daysBetween(trip.startDate, trip.endDate) + 1
  return trip?.durationDays ?? 1
}

function initialState(trip, user) {
  return {
    title: trip?.title ?? '',
    destination: trip?.destination ?? '',
    description: trip?.description ?? '',
    meetingPoint: trip?.meetingPoint ?? '',
    minGroupSize: trip?.minGroupSize ?? 1,
    maxGroupSize: trip?.maxGroupSize ?? 8,
    pricePerPerson: trip?.pricePerPerson || '',
    currency: trip?.currency ?? 'INR',
    difficulty: trip?.difficulty ?? '',
    startDate: trip?.startDate ?? '',
    days: tripDays(trip),
    bookingDeadline: trip?.bookingDeadline ?? '',
    included: (trip?.included ?? []).join('\n'),
    excluded: (trip?.excluded ?? []).join('\n'),
    highlights: (trip?.highlights ?? []).join('\n'),
    upi: user.payoutUpi ?? '',
    phone: '',
  }
}

function toLines(value) {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

/** "Adventure in Rishikesh": used when the trip name is left blank. */
function suggestedTitle(destination, category) {
  const city = destination.split(',')[0].trim()
  if (!city) return ''
  return category ? `${category} in ${city}` : `Trip to ${city}`
}

/** Anything filled in beyond the basics, so editing such a trip opens with the details showing. */
function hasDetails(trip) {
  return Boolean(
    trip &&
      (trip.description ||
        trip.meetingPoint ||
        trip.itinerary?.length ||
        trip.highlights?.length ||
        trip.included?.length ||
        trip.excluded?.length ||
        trip.languages?.length ||
        trip.difficulty ||
        trip.bookingDeadline),
  )
}

function Stepper({ value, onChange, min = 1, max = 99, label, unit }) {
  const number = Number(value) || min
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button
        type="button"
        className="stepper-btn"
        onClick={() => onChange(Math.max(min, number - 1))}
        disabled={number <= min}
        aria-label={`Fewer ${unit}`}
      >
        −
      </button>
      <span className="stepper-value">
        {number} <span className="stepper-unit">{number === 1 ? unit.replace(/s$/, '') : unit}</span>
      </span>
      <button
        type="button"
        className="stepper-btn"
        onClick={() => onChange(Math.min(max, number + 1))}
        disabled={number >= max}
        aria-label={`More ${unit}`}
      >
        +
      </button>
    </div>
  )
}

/**
 * Posting a trip. The basics (where, what kind, when, how long, price, seats)
 * take about 30 seconds; everything else is optional, behind "Add more details",
 * and can be added later by editing. Whoever creates it is the guide on it, and
 * gives a phone number if the account has none, and on a paid trip the UPI ID
 * travellers pay. `free` starts as "just come along", which is a price of 0.
 */
export default function TripForm({ trip, free: startFree = false, user, onUserChange, onClose, onSaved }) {
  const editing = Boolean(trip)
  // A new trip picks up where an unfinished one on this device left off.
  const [draft] = useState(() => (editing ? null : loadDraft(user)))
  const [form, setForm] = useState(() => ({ ...initialState(trip, user), ...withoutContact(draft?.form) }))
  const [free, setFree] = useState(draft ? draft.free : trip ? !trip.pricePerPerson : startFree)
  useBackLayer(true, onClose)
  const [category, setCategory] = useState(draft?.category ?? trip?.category ?? null)
  const [languages, setLanguages] = useState(draft?.languages ?? trip?.languages ?? [])
  const [itinerary, setItinerary] = useState(
    draft?.itinerary ??
      (trip?.itinerary?.length ? trip.itinerary.map(({ title, description }) => ({ title, description })) : []),
  )
  const [showMore, setShowMore] = useState(() => hasDetails(trip) || Boolean(draft?.showMore))
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // `cover` is the saved photo's URL; `coverFile` is a newly picked one, which
  // is only uploaded when the trip is saved.
  const [cover, setCover] = useState(draft?.cover ?? trip?.coverImage ?? null)
  const [coverFile, setCoverFile] = useState(null)
  const previewUrl = useMemo(() => (coverFile ? URL.createObjectURL(coverFile) : null), [coverFile])
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl])

  const autoTitle = suggestedTitle(form.destination, category)
  const endDate = form.startDate ? addDays(form.startDate, Number(form.days || 1) - 1) : ''

  // Keep an unfinished new trip on this device as it's typed.
  useEffect(() => {
    if (editing) return undefined
    const timer = setTimeout(() => {
      try {
        const empty = !form.destination.trim() && !form.title.trim() && !category
        if (empty) localStorage.removeItem(draftKey(user))
        else {
          localStorage.setItem(
            draftKey(user),
            // Payment details aren't kept in the draft; they come from the profile.
            JSON.stringify({ form: withoutContact(form), free, category, languages, itinerary, cover, showMore }),
          )
        }
      } catch {
        // Storage can be full or blocked; the form still works, it just isn't kept.
      }
    }, 400)
    return () => clearTimeout(timer)
  }, [editing, user, form, free, category, languages, itinerary, cover, showMore])

  function startOver() {
    clearDraft(user)
    setForm(initialState(null, user))
    setFree(startFree)
    setCategory(null)
    setLanguages([])
    setItinerary([])
    setCover(null)
    setCoverFile(null)
    setShowMore(false)
    setError('')
  }

  function pickCover(e) {
    const picked = e.target.files?.[0]
    e.target.value = ''
    if (!picked) return
    if (picked.size > MAX_COVER_BYTES) return setError('The cover photo must be 10 MB or smaller')
    setError('')
    setCoverFile(picked)
  }

  function removeCover() {
    setCoverFile(null)
    setCover(null)
  }

  function setField(name, value) {
    setForm((prev) => {
      const next = { ...prev, [name]: value }
      // Bookings must close before the trip starts.
      if (name === 'startDate' && value && next.bookingDeadline && next.bookingDeadline > value) {
        next.bookingDeadline = addDays(value, -1)
      }
      return next
    })
    setError('')
  }

  function handleChange(e) {
    setField(e.target.name, e.target.value)
  }

  function toggleLanguage(language) {
    setError('')
    setLanguages((prev) =>
      prev.includes(language) ? prev.filter((l) => l !== language) : [...prev, language],
    )
  }

  function updateDay(index, field, value) {
    setItinerary((prev) =>
      prev.map((day, i) => (i === index ? { ...day, [field]: value } : day)),
    )
  }

  function addDay() {
    setItinerary((prev) => [...prev, { title: '', description: '' }])
  }

  function removeDay(index) {
    setItinerary((prev) => prev.filter((_, i) => i !== index))
  }

  async function save(status) {
    setError('')

    if (!form.destination.trim()) return setError('Where is the trip? Add a destination')
    if (!category) return setError('Pick what kind of trip it is')
    if (Number(form.maxGroupSize) < Number(form.minGroupSize)) {
      return setError('Seats must be at least the minimum group size')
    }
    if (!free && !(Number(form.pricePerPerson) > 0)) {
      return setError('Enter the price per person, or make this a free trip')
    }
    const upi = form.upi.trim()
    const phone = form.phone.trim()
    if (editing ? trip.status !== 'draft' : status === 'published') {
      if (!free && !upi) return setError('Add your UPI ID, so travellers can pay you')
      if (!user.phone && !phone) return setError('Add a phone number travellers can reach you on')
    }

    const days = Math.max(1, Number(form.days) || 1)
    const payload = {
      title: form.title.trim() || autoTitle,
      destination: form.destination.trim(),
      category,
      description: form.description.trim(),
      coverImage: cover,
      meetingPoint: form.meetingPoint.trim(),
      minGroupSize: Number(form.minGroupSize),
      maxGroupSize: Number(form.maxGroupSize),
      pricePerPerson: free ? 0 : Number(form.pricePerPerson),
      currency: form.currency.trim() || 'INR',
      difficulty: form.difficulty || null,
      languages,
      included: toLines(form.included),
      excluded: toLines(form.excluded),
      highlights: toLines(form.highlights),
      startDate: form.startDate,
      endDate,
      durationDays: days,
      bookingDeadline: form.bookingDeadline,
      itinerary: itinerary.filter((day) => day.title.trim()),
    }

    setSubmitting(true)
    try {
      // Kept on the profile, so the next trip already has them.
      const details = { ...(!free && upi && upi !== user.payoutUpi && { upi }), ...(phone && { phone }) }
      if (Object.keys(details).length > 0) {
        const { user: updated } = await api.updatePayout(details)
        onUserChange(updated)
      }
      if (coverFile) {
        const { url } = await api.uploadTripCover(coverFile)
        // Keep the upload, so retrying after a failed save doesn't send it again.
        setCover(url)
        setCoverFile(null)
        payload.coverImage = url
      }
      const result = editing
        ? await api.updateTrip(trip.id, payload)
        : await api.createTrip({ ...payload, status })
      if (!editing) clearDraft(user)
      showToast(editing ? 'Trip saved' : status === 'draft' ? 'Saved as a draft' : 'Your trip is live')
      onSaved(result.trip)
    } catch (err) {
      setError(err.message)
      setSubmitting(false)
    }
  }

  const needsPayout = !free || !user.phone

  return (
    <div className="edit-overlay">
      <header className="edit-header">
        <button type="button" className="edit-icon-btn" onClick={onClose} aria-label="Cancel">
          <CloseIcon />
        </button>
        <h2 className="edit-header-title">{editing ? 'Edit trip' : free ? 'New free trip' : 'New trip'}</h2>
        <span className="edit-header-spacer" />
      </header>

      <div className="edit-body form-body">
        <form id="trip-form" className="form trip-quick-form" onSubmit={(e) => e.preventDefault()}>
          {draft && (
            <p className="form-notice draft-banner">
              Picked up your unfinished trip.
              <button type="button" className="link link-button" onClick={startOver}>
                Start over
              </button>
            </p>
          )}
          {!editing && !draft && (
            <p className="field-hint quick-hint">Just the basics — about 30 seconds. You can add more any time.</p>
          )}

          <FormCard step={1} title="The trip">
            <div className="segmented" role="group" aria-label="Trip type">
              {[
                { value: false, label: 'Paid trip' },
                { value: true, label: 'Free — come along' },
              ].map((option) => (
                <button
                  key={option.label}
                  type="button"
                  className={`segment${free === option.value ? ' segment-active' : ''}`}
                  aria-pressed={free === option.value}
                  onClick={() => {
                    setFree(option.value)
                    setError('')
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <label className="field">
              <span className="field-label">Where to?</span>
              <input
                type="text"
                name="destination"
                value={form.destination}
                onChange={handleChange}
                placeholder="e.g. Rishikesh, Uttarakhand"
                autoFocus={!editing}
                enterKeyHint="next"
                required
              />
            </label>

            <div className="field">
              <span className="field-label">What kind of trip?</span>
              <div className="chip-group chip-group-compact">
                {TRIP_CATEGORIES.map(({ label, Icon }) => (
                  <button
                    key={label}
                    type="button"
                    className={`chip chip-icon${category === label ? ' chip-active' : ''}`}
                    aria-pressed={category === label}
                    onClick={() => {
                      setCategory(label)
                      setError('')
                    }}
                  >
                    {Icon && <Icon />}
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </FormCard>

          <FormCard step={2} title="When">
            <div className="field-row">
              <label className="field">
                <span className="field-label">Starts</span>
                <input
                  type="date"
                  name="startDate"
                  min={addDays(todayISO(), 1)}
                  value={form.startDate}
                  onChange={handleChange}
                />
              </label>
              <div className="field">
                <span className="field-label">How long</span>
                <Stepper
                  label="Trip length"
                  unit="days"
                  value={form.days}
                  max={60}
                  onChange={(value) => setField('days', value)}
                />
              </div>
            </div>
            {form.startDate && (
              <p className="field-hint date-summary">
                {formatDateRange(form.startDate, endDate)}
                {` · ${tripCountdown({ startDate: form.startDate, endDate })}`}
              </p>
            )}
          </FormCard>

          <FormCard step={3} title={free ? 'Seats' : 'Price & seats'}>
            <div className="field-row">
              {!free && (
                <label className="field">
                  <span className="field-label">Per person ({form.currency})</span>
                  <input
                    type="number"
                    name="pricePerPerson"
                    value={form.pricePerPerson}
                    onChange={handleChange}
                    min="1"
                    step="1"
                    inputMode="numeric"
                    placeholder="e.g. 3499"
                  />
                </label>
              )}
              <div className="field">
                <span className="field-label">Seats</span>
                <Stepper
                  label="Seats"
                  unit="seats"
                  value={form.maxGroupSize}
                  min={Math.max(1, Number(form.minGroupSize) || 1)}
                  max={99}
                  onChange={(value) => setField('maxGroupSize', value)}
                />
              </div>
            </div>
          </FormCard>

          {needsPayout && (
            <FormCard
              step={4}
              title={free ? 'How travellers reach you' : 'Getting paid'}
              hint={free ? 'Asked once, then kept on your profile.' : 'Travellers pay you directly. Kept on your profile for next time.'}
            >
              {!free && (
                <label className="field">
                  <span className="field-label">Your UPI ID</span>
                  <input
                    name="upi"
                    value={form.upi}
                    onChange={handleChange}
                    placeholder="yourname@okaxis"
                    autoCapitalize="none"
                  />
                </label>
              )}
              {!user.phone && (
                <label className="field">
                  <span className="field-label">Your phone number</span>
                  <input type="tel" name="phone" value={form.phone} onChange={handleChange} autoComplete="tel" />
                  <span className="field-hint">Shown on the tickets of people on your trips.</span>
                </label>
              )}
            </FormCard>
          )}

          <FormCard step={needsPayout ? 5 : 4} title="Name & photo" optional>
            <label className="field">
              <span className="field-label">Trip name</span>
              <input
                type="text"
                name="title"
                value={form.title}
                onChange={handleChange}
                placeholder={autoTitle || 'e.g. Sunrise trek to Triund'}
              />
              {!form.title.trim() && autoTitle && (
                <span className="field-hint">Left blank, it’s called “{autoTitle}”.</span>
              )}
            </label>

            {coverFile || cover ? (
              <div className="media-preview">
                {coverFile ? (
                  <img src={previewUrl} alt="Selected cover" />
                ) : (
                  <TripCover trip={{ coverImage: cover, category }} alt="Current cover" />
                )}
                <div className="cover-actions">
                  <label className="media-remove">
                    Change
                    <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pickCover} />
                  </label>
                  <button type="button" className="media-remove" onClick={removeCover}>
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <label className="media-picker media-picker-compact">
                <span className="media-picker-icon">
                  <ImageIcon />
                </span>
                <span className="media-picker-text">
                  <strong>Add a cover photo</strong>
                  <span>{category ? `Without one, the ${category} photo is used.` : 'Without one, a category photo is used.'}</span>
                </span>
                <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pickCover} />
              </label>
            )}
          </FormCard>

          <button
            type="button"
            className="more-toggle"
            aria-expanded={showMore}
            onClick={() => setShowMore((open) => !open)}
          >
            <span>{showMore ? 'Hide extra details' : 'Add more details'}</span>
            <span className="more-toggle-hint">
              {showMore ? '' : 'Description, itinerary, meeting point, what’s included…'}
            </span>
          </button>

          {showMore && (
            <>
              <FormCard title="About the trip" optional>
                <label className="field">
                  <span className="field-label">Description</span>
                  <textarea
                    name="description"
                    value={form.description}
                    onChange={handleChange}
                    placeholder="Tell travellers what this trip is about"
                    rows={4}
                  />
                </label>
              </FormCard>

              <FormCard title="Itinerary" optional hint={itinerary.length === 0 ? 'A day-by-day plan, so travellers know what to expect.' : undefined}>
                {itinerary.map((day, index) => (
                  <div key={index} className="itinerary-row">
                    <div className="itinerary-day-badge">Day {index + 1}</div>
                    <div className="itinerary-fields">
                      <input
                        type="text"
                        value={day.title}
                        onChange={(e) => updateDay(index, 'title', e.target.value)}
                        placeholder="What happens on this day"
                      />
                      <textarea
                        value={day.description}
                        onChange={(e) => updateDay(index, 'description', e.target.value)}
                        rows={2}
                        placeholder="Details (optional)"
                      />
                    </div>
                    <button
                      type="button"
                      className="edit-icon-btn"
                      onClick={() => removeDay(index)}
                      aria-label={`Remove day ${index + 1}`}
                    >
                      <CloseIcon />
                    </button>
                  </div>
                ))}
                <button type="button" className="ghost-btn add-day-btn" onClick={addDay}>
                  <PlusIcon />
                  Add day
                </button>
              </FormCard>

              <FormCard title="Logistics" optional>
                <label className="field">
                  <span className="field-label">Meeting point</span>
                  <input
                    type="text"
                    name="meetingPoint"
                    value={form.meetingPoint}
                    onChange={handleChange}
                    placeholder="e.g. McLeod Ganj bus stand, 6:00 am"
                  />
                </label>

                <div className="field-row">
                  <label className="field">
                    <span className="field-label">Min group size</span>
                    <input type="number" name="minGroupSize" value={form.minGroupSize} onChange={handleChange} min="1" />
                  </label>
                  {!free && (
                    <label className="field">
                      <span className="field-label">Currency</span>
                      <select name="currency" value={form.currency} onChange={handleChange}>
                        {CURRENCIES.map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                <label className="field">
                  <span className="field-label">Booking deadline</span>
                  <input
                    type="date"
                    name="bookingDeadline"
                    min={todayISO()}
                    max={form.startDate ? addDays(form.startDate, -1) : undefined}
                    value={form.bookingDeadline}
                    onChange={handleChange}
                  />
                  <span className="field-hint">
                    {form.bookingDeadline
                      ? `${deadlineCountdown({ bookingDeadline: form.bookingDeadline })} — they close automatically after ${formatDate(form.bookingDeadline)}.`
                      : 'Bookings close automatically after this date, and in any case when the trip starts.'}
                  </span>
                </label>

                <div className="field">
                  <span className="field-label">Difficulty</span>
                  <div className="chip-group">
                    {DIFFICULTIES.map((level) => (
                      <button
                        key={level}
                        type="button"
                        className={`chip${form.difficulty === level ? ' chip-active' : ''}`}
                        aria-pressed={form.difficulty === level}
                        onClick={() => setField('difficulty', form.difficulty === level ? '' : level)}
                      >
                        {level[0].toUpperCase() + level.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field">
                  <span className="field-label">Languages offered</span>
                  <div className="chip-group">
                    {LANGUAGE_OPTIONS.map((language) => (
                      <button
                        key={language}
                        type="button"
                        className={`chip${languages.includes(language) ? ' chip-active' : ''}`}
                        aria-pressed={languages.includes(language)}
                        onClick={() => toggleLanguage(language)}
                      >
                        {language}
                      </button>
                    ))}
                  </div>
                </div>
              </FormCard>

              <FormCard title="What travellers get" optional hint="One per line.">
                <label className="field">
                  <span className="field-label">Highlights</span>
                  <textarea name="highlights" value={form.highlights} onChange={handleChange} rows={3} />
                </label>
                <label className="field">
                  <span className="field-label">Included</span>
                  <textarea name="included" value={form.included} onChange={handleChange} rows={3} />
                </label>
                <label className="field">
                  <span className="field-label">Not included</span>
                  <textarea name="excluded" value={form.excluded} onChange={handleChange} rows={3} />
                </label>
              </FormCard>
            </>
          )}
        </form>
      </div>

      <FormFooter error={error}>
        {!editing && (
          <button type="button" className="ghost-btn" onClick={() => save('draft')} disabled={submitting}>
            Save draft
          </button>
        )}
        <button
          type="button"
          className="submit"
          onClick={() => save('published')}
          disabled={submitting}
          aria-busy={submitting}
        >
          {submitting ? 'Saving…' : editing ? 'Save changes' : 'Publish trip'}
        </button>
      </FormFooter>
    </div>
  )
}
