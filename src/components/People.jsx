import { useEffect, useState } from 'react'
import { api } from '../api/client.js'
import { TRAVEL_INTERESTS } from '../data/interests.js'
import { formatDateRange } from '../data/dates.js'
import { useBackLayer } from '../hooks/useBackLayer.js'
import { TripCover, formatPrice, getInitials } from './TripDetail.jsx'
import { ChevronLeftIcon, MessageIcon, SearchIcon } from './icons.jsx'

function memberSince(iso) {
  if (!iso) return ''
  const date = new Date(`${iso.replace(' ', 'T')}Z`)
  return `Member since ${date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`
}

/** The trip to start a chat about: none for someone looking for companions, else their next trip. */
export function messageContext(person) {
  if (person.lookingForCompanions) return { allowed: true, tripId: null }
  if (person.trips?.length) return { allowed: true, tripId: person.trips[0].id }
  return { allowed: false, tripId: null }
}

/** Loads a public profile. `person` stays null while loading or when it isn't public. */
export function usePerson(personId) {
  const [person, setPerson] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setPerson(null)
    setError('')
    api
      .getPerson(personId)
      .then(({ person: loaded }) => !cancelled && setPerson(loaded))
      .catch((err) => !cancelled && setError(err.message))
    return () => {
      cancelled = true
    }
  }, [personId])

  return { person, error }
}

function Stat({ value, label }) {
  return (
    <div className="person-stat">
      <span className="person-stat-value">{value}</span>
      <span className="person-stat-label">{label}</span>
    </div>
  )
}

/**
 * A trip creator's (or travel companion's) public profile: who they are, what
 * they host, and their stories. Public, so guests see it too; messaging asks
 * them to sign in.
 */
export function PersonProfileContent({ person, user, onSelectTrip, onSelectStory, onMessage }) {
  const isMe = user?.id === person.id
  const message = messageContext(person)

  return (
    <div className="person-profile">
      <div className="person-head">
        <span className="profile-avatar person-avatar">{getInitials(person.name)}</span>
        <div className="person-head-text">
          <h2 className="person-name">{person.name}</h2>
          <p className="person-since">{memberSince(person.memberSince)}</p>
          {person.lookingForCompanions && <span className="person-badge">Looking for travel companions</span>}
        </div>
      </div>

      <div className="person-stats">
        <Stat value={person.tripsHosted} label={person.tripsHosted === 1 ? 'trip hosted' : 'trips hosted'} />
        <Stat value={person.travellersHosted} label="travellers joined" />
        <Stat value={person.stories} label={person.stories === 1 ? 'story' : 'stories'} />
      </div>

      {!isMe && message.allowed && onMessage && (
        <button type="button" className="ghost-btn person-message" onClick={() => onMessage(person.id, message.tripId)}>
          <MessageIcon />
          Message {person.name.split(' ')[0]}
        </button>
      )}

      {person.bio && <p className="person-bio">{person.bio}</p>}

      {person.interests.length > 0 && (
        <div className="person-section">
          <span className="field-label">Travel interests</span>
          <div className="chip-group">
            {person.interests.map((interest) => (
              <span key={interest} className="chip chip-static">
                {interest}
              </span>
            ))}
          </div>
        </div>
      )}

      {person.languages.length > 0 && (
        <div className="person-section">
          <span className="field-label">Speaks</span>
          <p className="person-text">{person.languages.join(', ')}</p>
        </div>
      )}

      <div className="person-section">
        <span className="field-label">Upcoming trips</span>
        {person.trips.length === 0 ? (
          <p className="person-text person-muted">No upcoming trips right now.</p>
        ) : (
          <div className="person-trips">
            {person.trips.map((trip) => (
              <button key={trip.id} type="button" className="person-trip" onClick={() => onSelectTrip(trip)}>
                <span className="person-trip-media">
                  <TripCover trip={trip} />
                </span>
                <span className="person-trip-body">
                  <span className="person-trip-title">{trip.title}</span>
                  <span className="person-trip-meta">
                    {trip.startDate ? `${formatDateRange(trip.startDate, trip.endDate)} · ` : ''}
                    {trip.destination}
                  </span>
                  <span className="person-trip-price">{formatPrice(trip)}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {person.recentStories?.length > 0 && (
        <div className="person-section">
          <span className="field-label">Travel stories</span>
          <div className="person-stories">
            {person.recentStories.map((story) => (
              <button key={story.id} type="button" className="person-story" onClick={() => onSelectStory?.(story)}>
                {story.mediaType === 'image' && story.mediaUrl && <img src={story.mediaUrl} alt="" loading="lazy" />}
                <span className="person-story-title">{story.title}</span>
                {story.location && <span className="person-trip-meta">{story.location}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** The phone app's full-screen profile, opened from a trip or from companion search. */
export function PersonProfileOverlay({ personId, user, onClose, onSelectTrip, onSelectStory, onMessage }) {
  useBackLayer(true, onClose)
  const { person, error } = usePerson(personId)

  return (
    <div className="edit-overlay person-overlay">
      <header className="edit-header">
        <button type="button" className="edit-icon-btn" onClick={onClose} aria-label="Back">
          <ChevronLeftIcon />
        </button>
        <h2 className="edit-header-title">Profile</h2>
        <span className="edit-header-spacer" />
      </header>
      <div className="edit-body">
        {error && <p className="form-error">{error}</p>}
        {!person && !error && <p className="trip-list-empty">Loading profile…</p>}
        {person && (
          <PersonProfileContent
            person={person}
            user={user}
            onSelectTrip={onSelectTrip}
            onSelectStory={onSelectStory}
            onMessage={onMessage}
          />
        )}
      </div>
    </div>
  )
}

export function PersonCard({ person, onSelect }) {
  return (
    <button type="button" className="person-card" onClick={() => onSelect(person)}>
      <span className="profile-avatar person-card-avatar">{getInitials(person.name)}</span>
      <span className="person-card-body">
        <span className="person-card-name">{person.name}</span>
        <span className="person-card-meta">
          {[
            person.lookingForCompanions && 'Looking for companions',
            person.tripsHosted > 0 && `Hosts ${person.tripsHosted} ${person.tripsHosted === 1 ? 'trip' : 'trips'}`,
            person.stories > 0 && `${person.stories} ${person.stories === 1 ? 'story' : 'stories'}`,
          ]
            .filter(Boolean)
            .join(' · ') || memberSince(person.memberSince)}
        </span>
        {person.bio && <span className="person-card-bio">{person.bio}</span>}
        {person.interests.length > 0 && (
          <span className="person-card-tags">{person.interests.slice(0, 3).join(' · ')}</span>
        )}
      </span>
    </button>
  )
}

/**
 * Search travel companions: anyone hosting trips, writing stories, or who said
 * they're looking for people to travel with. Open to guests.
 */
export function CompanionSearch({ onSelectPerson, className = '' }) {
  const [query, setQuery] = useState('')
  const [interest, setInterest] = useState(null)
  const [people, setPeople] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const timer = setTimeout(() => {
      api
        .searchPeople({ q: query.trim(), interest })
        .then(({ people: rows }) => {
          if (cancelled) return
          setPeople(rows)
          setError('')
        })
        .catch((err) => !cancelled && setError(err.message))
        .finally(() => !cancelled && setLoading(false))
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, interest])

  return (
    <div className={`companion-search ${className}`}>
      <div className="search-bar">
        <SearchIcon />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search people by name or bio"
          aria-label="Search travel companions"
        />
      </div>

      <div className="scroll-row explore-category-row">
        {TRAVEL_INTERESTS.map((label) => (
          <button
            key={label}
            type="button"
            className={`chip${interest === label ? ' chip-active' : ''}`}
            aria-pressed={interest === label}
            onClick={() => setInterest((prev) => (prev === label ? null : label))}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="form-error">{error}</p>}
      <div className="person-list">
        {loading && <p className="trip-list-empty">Searching…</p>}
        {!loading && people.length === 0 && (
          <p className="trip-list-empty">
            No one matches yet. Switch on “Show me in travel companion search” in your settings to be found.
          </p>
        )}
        {!loading && people.map((person) => <PersonCard key={person.id} person={person} onSelect={onSelectPerson} />)}
      </div>
    </div>
  )
}
