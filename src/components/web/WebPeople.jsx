import { CompanionSearch, PersonProfileContent, usePerson } from '../People.jsx'
import { ChevronLeftIcon } from '../icons.jsx'
import { navigate } from './route.js'

/** `#/people/12`: a trip creator's public profile. Open to guests. */
export function WebPersonPage({ personId, user, onMessage }) {
  const { person, error } = usePerson(personId)

  return (
    <div className="web-container web-section web-person">
      <button type="button" className="web-back" onClick={() => window.history.back()}>
        <ChevronLeftIcon /> Back
      </button>
      {error && <p className="form-error">{error}</p>}
      {!person && !error && <p className="web-faint">Loading profile…</p>}
      {person && (
        <PersonProfileContent
          person={person}
          user={user}
          onSelectTrip={(trip) => navigate(`/trips/${trip.id}`)}
          onMessage={onMessage}
        />
      )}
    </div>
  )
}

/** `#/companions`: search travel companions. Open to guests. */
export function WebCompanionsPage() {
  return (
    <div className="web-container web-section web-companions">
      <div className="web-results-head">
        <h2>Find travel companions</h2>
        <span className="web-faint">Hosts, story writers, and people looking for someone to travel with</span>
      </div>
      <CompanionSearch onSelectPerson={(person) => navigate(`/people/${person.id}`)} />
    </div>
  )
}
