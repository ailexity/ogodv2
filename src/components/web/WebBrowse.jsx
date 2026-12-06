import { useEffect, useState } from 'react'
import { api } from '../../api/client.js'
import { BlogDetailOverlay, BlogVotes } from '../Blogs.jsx'
import { useShuffled } from '../../hooks/useShuffled.js'
import { TRIP_CATEGORIES } from '../../data/categories.js'
import { FILTERS } from '../Home.jsx'
import { SearchIcon, ShieldIcon, CheckIcon, CompassIcon } from '../icons.jsx'
import WebTripCard from './WebTripCard.jsx'
import CityRail, { useTripCities } from '../CityRail.jsx'

/** Trips shown at first (three rows of four), and how many more each "See more" adds. */
const GRID_PAGE_SIZE = 12

const STEPS = [
  {
    Icon: CompassIcon,
    title: 'Find a trip',
    text: 'Browse small-group trips by place, style, budget and language.',
  },
  {
    Icon: ShieldIcon,
    title: 'Get to know your guide',
    text: 'See who’s running the trip, and message them before you book.',
  },
  {
    Icon: CheckIcon,
    title: 'Book and pay the guide',
    text: 'Send a request, pay your guide on UPI, send them a screenshot, and get your PDF ticket once they confirm. On a free trip, just come along.',
  },
]

export default function WebBrowse({ user, onSignIn, onMessageAuthor }) {
  const [blogs, setBlogs] = useState([])
  const [openBlog, setOpenBlog] = useState(null)

  useEffect(() => {
    api
      .listBlogs()
      .then(({ blogs: rows }) => setBlogs(rows))
      .catch(() => setBlogs([]))
  }, [user])

  function updateBlog(updated) {
    setBlogs((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
  }

  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [city, setCity] = useState('')
  const [filters, setFilters] = useState({})
  const [visibleCount, setVisibleCount] = useState(GRID_PAGE_SIZE)
  const [cities, reloadCities] = useTripCities()
  const [trips, setTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Trips and stories come up in a new order every 30 seconds.
  const shuffledTrips = useShuffled(trips)
  const shuffledBlogs = useShuffled(blogs)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api
      .listTrips({ q: search, city, category, ...filters })
      .then(({ trips: rows }) => {
        if (cancelled) return
        setTrips(rows)
        setError('')
        // Only the unfiltered list refreshes the city row, so picking one doesn't empty it.
        if (!search && !city && !category && Object.keys(filters).length === 0) reloadCities()
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false))
    // A new search or filter starts from the first page again.
    setVisibleCount(GRID_PAGE_SIZE)
    return () => {
      cancelled = true
    }
  }, [search, city, category, filters, reloadCities])

  function setFilter(key, value) {
    setFilters((prev) => {
      const next = { ...prev }
      if (value === '') delete next[key]
      else next[key] = value
      return next
    })
  }

  const filtered = Boolean(search || city || category || Object.keys(filters).length)
  const visibleTrips = shuffledTrips.slice(0, visibleCount)

  function clearAll() {
    setQuery('')
    setSearch('')
    setCity('')
    setCategory('')
    setFilters({})
  }

  const heading = search
    ? `Trips matching “${search}”`
    : [category || (city ? 'Trips' : 'All trips'), city && `in ${city}`].filter(Boolean).join(' ')

  return (
    <>
      <section className="web-hero">
        <div className="web-container web-hero-inner">
          <div className="web-hero-copy">
            <h1>Travel with people who know the way.</h1>
            <p>Small-group trips led by local guides. No app needed — book right here.</p>
            <form
              className="web-search"
              onSubmit={(e) => {
                e.preventDefault()
                setSearch(query.trim())
              }}
            >
              <SearchIcon />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  // Emptying the box shows everything again, without pressing Search.
                  if (!e.target.value.trim()) setSearch('')
                }}
                placeholder="Where do you want to go?"
                aria-label="Search trips by title or destination"
              />
              <button type="submit" className="web-btn">
                Search
              </button>
            </form>
          </div>
          <div className="web-hero-image" aria-hidden="true" />
        </div>
      </section>

      <section className="web-container web-section" id="trips">
        {cities.length > 0 && (
          <div className="web-cities">
            <h2 className="web-cities-title">Explore by city</h2>
            <CityRail
              className="web-city-rail"
              cities={cities}
              selected={city}
              onSelect={(name) => setCity(name ?? '')}
            />
          </div>
        )}

        <div className="web-categories" role="group" aria-label="Trip categories">
          <button
            type="button"
            className={`chip${category === '' ? ' chip-active' : ''}`}
            onClick={() => setCategory('')}
          >
            All trips
          </button>
          {TRIP_CATEGORIES.map(({ label, Icon }) => (
            <button
              key={label}
              type="button"
              className={`chip web-category${category === label ? ' chip-active' : ''}`}
              onClick={() => setCategory(category === label ? '' : label)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>

        <div className="web-filters">
          {FILTERS.map((filter) => (
            <label key={filter.key} className="web-select">
              <span>{filter.label}</span>
              <select
                value={filters[filter.key] ?? ''}
                onChange={(e) => setFilter(filter.key, e.target.value)}
              >
                <option value="">Any</option>
                {filter.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {filtered && (
            <button type="button" className="web-link" onClick={clearAll}>
              Clear all
            </button>
          )}
        </div>

        <div className="web-results-head">
          <h2>{heading}</h2>
          {!loading && <span className="web-faint">{trips.length} {trips.length === 1 ? 'trip' : 'trips'}</span>}
        </div>

        {error && <p className="form-error">{error}</p>}

        {loading ? (
          <div className="web-grid">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="web-card-skeleton" />
            ))}
          </div>
        ) : trips.length === 0 ? (
          <div className="web-empty">
            <p>No trips match that yet.</p>
            {filtered && (
              <button type="button" className="web-btn-ghost" onClick={clearAll}>
                Show all trips
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="web-grid">
              {visibleTrips.map((trip) => (
                <WebTripCard key={trip.id} trip={trip} />
              ))}
            </div>
            {visibleTrips.length < shuffledTrips.length && (
              <div className="web-more">
                <button
                  type="button"
                  className="web-btn-ghost"
                  onClick={() => setVisibleCount((count) => count + GRID_PAGE_SIZE)}
                >
                  See more trips
                </button>
                <span className="web-faint">
                  Showing {visibleTrips.length} of {shuffledTrips.length}
                </span>
              </div>
            )}
          </>
        )}
      </section>

      {blogs.length > 0 && (
        <section className="web-container web-section web-stories">
          <div className="web-results-head">
            <h2>Travel stories</h2>
            <span className="web-faint">From travellers and guides</span>
          </div>
          <div className="web-story-grid">
            {shuffledBlogs.slice(0, 6).map((blog) => (
              <article key={blog.id} className="web-story">
                <button type="button" className="web-story-open" onClick={() => setOpenBlog(blog)}>
                  <div className="web-story-media">
                    {blog.mediaType === 'video' && blog.mediaUrl ? (
                      <video src={blog.mediaUrl} muted playsInline preload="metadata" />
                    ) : blog.mediaUrl ? (
                      <img src={blog.mediaUrl} alt="" loading="lazy" />
                    ) : null}
                  </div>
                  {blog.location && <p className="web-card-place">{blog.location}</p>}
                  <h3 className="web-card-title">{blog.title}</h3>
                  <p className="web-card-meta">{blog.author.name}</p>
                </button>
                <BlogVotes
                  blog={blog}
                  currentUser={user}
                  onVoted={updateBlog}
                  onRequireAuth={() => onSignIn('login')}
                  compact
                />
              </article>
            ))}
          </div>
        </section>
      )}

      {openBlog && (
        <>
          <div className="web-drawer-backdrop" onClick={() => setOpenBlog(null)} />
          <BlogDetailOverlay
            blog={openBlog}
            currentUser={user}
            onClose={() => setOpenBlog(null)}
            onDeleted={() => {
              setBlogs((prev) => prev.filter((b) => b.id !== openBlog.id))
              setOpenBlog(null)
            }}
            onVoted={updateBlog}
            onRequireAuth={() => onSignIn('login')}
            onMessageAuthor={onMessageAuthor}
          />
        </>
      )}

      <section className="web-steps-band">
        <div className="web-container">
          <h2>How booking works</h2>
          <div className="web-steps">
            {STEPS.map(({ Icon, title, text }) => (
              <div key={title} className="web-step">
                <span className="web-step-icon">
                  <Icon />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
