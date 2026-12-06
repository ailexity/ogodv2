import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.js'
import { TRAVEL_INTERESTS } from '../data/interests.js'
import {
  BOOKING_STATUS,
  CANCELLABLE,
  DIFFICULTIES,
  LANGUAGE_OPTIONS,
  STATUS_ACTIONS,
  TRIP_CATEGORIES,
} from '../data/categories.js'
import AppTour from './AppTour.jsx'
import BookTrip from './BookTrip.jsx'
import ChangePasswordForm from './ChangePasswordForm.jsx'
import { useShuffled } from '../hooks/useShuffled.js'
import { cancelBookingWithConfirm } from './cancelBooking.js'
import { formatDateRange, timeAgo, tripCountdown } from '../data/dates.js'
import { useNow } from '../hooks/useNow.js'
import { BACK_LEVEL, useBackLayer } from '../hooks/useBackLayer.js'
import { BlogComposer, BlogDetailOverlay, BlogsAllOverlay, BlogsSection } from './Blogs.jsx'
import { PayoutDetails, PostTripCard } from './TripHosting.jsx'
import { ChatThread, MessagesInbox, useChatLauncher, useUnreadMessages } from './Messages.jsx'
import TripApplicants from './TripApplicants.jsx'
import CityRail, { useTripCities } from './CityRail.jsx'
import { CompanionSearch, PersonProfileOverlay } from './People.jsx'
import { showToast } from './Toaster.jsx'
import { parseRoute } from './web/route.js'
import TripForm from './TripForm.jsx'
import TripDetail, {
  RatingBadge,
  StatusPill,
  TripCover,
  TripThumbImage,
  formatPrice,
  getInitials,
} from './TripDetail.jsx'
import {
  CheckIcon,
  ChevronRightIcon,
  CloseIcon,
  CompassIcon,
  HeartIcon,
  HomeIcon,
  MessageIcon,
  PenIcon,
  PlusIcon,
  ProfileIcon,
  SearchIcon,
  SlidersIcon,
  StarIcon,
  TripsIcon,
  UsersIcon,
} from './icons.jsx'

const NOTIFICATION_SETTINGS_KEY = 'ogod_notification_settings'
const DEFAULT_NOTIFICATION_SETTINGS = { push: true, emailUpdates: true }

function loadNotificationSettings() {
  try {
    const raw = localStorage.getItem(NOTIFICATION_SETTINGS_KEY)
    return raw ? { ...DEFAULT_NOTIFICATION_SETTINGS, ...JSON.parse(raw) } : DEFAULT_NOTIFICATION_SETTINGS
  } catch {
    return DEFAULT_NOTIFICATION_SETTINGS
  }
}

/** How many trips the "Starting soon" row shows. */
const STARTING_SOON_COUNT = 6

/** "Good morning" / "Good afternoon" / "Good evening", by the visitor's own clock. */
function greetingFor(date) {
  const hour = date.getHours()
  if (hour < 5) return 'Hello'
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

/** How many trips the home feed shows at first, and how many more each "See more" adds. */
const FEED_PAGE_SIZE = 6

/** The soonest dated trips, for the "Starting soon" row. */
function soonest(rows) {
  return rows
    .filter((trip) => trip.startDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, STARTING_SOON_COUNT)
}

const BASE_TABS = [
  { key: 'home', label: 'Home', Icon: HomeIcon },
  { key: 'explore', label: 'Explore', Icon: SearchIcon },
  { key: 'trips', label: 'My Trips', Icon: TripsIcon },
  { key: 'profile', label: 'Profile', Icon: ProfileIcon },
]

/** Doc §6 step 2: the traveler-facing search filters, mapped to API query params. */
export const FILTERS = [
  {
    // Trips starting within the next N days, counted from today on the server.
    key: 'withinDays',
    label: 'When',
    options: [
      { label: 'Next 2 weeks', value: 14 },
      { label: 'Next month', value: 30 },
      { label: 'Next 3 months', value: 90 },
      { label: 'Next 6 months', value: 180 },
    ],
  },
  {
    key: 'maxPrice',
    label: 'Budget',
    options: [
      { label: 'Free trips', value: 0 },
      { label: 'Under $500', value: 500 },
      { label: 'Under $1,000', value: 1000 },
      { label: 'Under $2,000', value: 2000 },
      { label: 'Under $5,000', value: 5000 },
    ],
  },
  {
    key: 'groupSize',
    label: 'Group size',
    options: [
      { label: 'Solo', value: 1 },
      { label: 'Couple', value: 2 },
      { label: 'Small group (4)', value: 4 },
      { label: 'Medium group (8)', value: 8 },
    ],
  },
  {
    key: 'minRating',
    label: 'Guide rating',
    options: [
      { label: '4.0+', value: 4 },
      { label: '4.5+', value: 4.5 },
      { label: '4.8+', value: 4.8 },
    ],
  },
  {
    key: 'difficulty',
    label: 'Difficulty',
    options: DIFFICULTIES.map((level) => ({ label: level, value: level })),
  },
  {
    key: 'language',
    label: 'Language',
    options: LANGUAGE_OPTIONS.map((language) => ({ label: language, value: language })),
  },
]

const TERMS_TEXT = [
  'By using OGod, you agree to book and travel responsibly, and to provide accurate information when creating an account or posting a trip.',
  'Anyone can post a trip free of charge, and is the guide on the trips they post. OGod does not review guides before they post.',
  'Trips listed on OGod are run by independent guides. OGod is not responsible for the outcome of any trip, and can suspend a guide who breaks these terms.',
  'Your personal information is used only to operate your account and is never sold to third parties.',
  'These terms may be updated from time to time. Continued use of the app means you accept the latest version.',
]

/**
 * The phone app. `user` is null for a signed-out visitor, who can browse trips
 * and stories; anything that needs an account calls `onSignIn` instead.
 * `tourReady` is false while something (the welcome board) covers the app.
 * `startCreating` opens with the create sheet up.
 */
export default function Home({ user, onUserChange, onLogout, onSignIn, tourReady = true, startCreating = false }) {
  const [activeTab, setActiveTab] = useState('home')
  const [trips, setTrips] = useState([])
  const [myTrips, setMyTrips] = useState([])
  const [bookings, setBookings] = useState([])
  const [loadingBookings, setLoadingBookings] = useState(true)
  const [loadingTrips, setLoadingTrips] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [startingSoon, setStartingSoon] = useState([])
  const [activeCategory, setActiveCategory] = useState(null)
  const [activeCity, setActiveCity] = useState(null)
  const [filterValues, setFilterValues] = useState({})
  const [visibleCount, setVisibleCount] = useState(FEED_PAGE_SIZE)
  const [cities, reloadCities] = useTripCities()
  const [openFilter, setOpenFilter] = useState(null)
  const [openInfoSheet, setOpenInfoSheet] = useState(null)
  const [selectedTrip, setSelectedTrip] = useState(null)
  // A public profile on top of everything: a trip's guide, or someone from companion search.
  const [viewingPersonId, setViewingPersonId] = useState(null)
  const [notifSettings, setNotifSettings] = useState(loadNotificationSettings)
  const [editingProfile, setEditingProfile] = useState(false)
  const [tripFormState, setTripFormState] = useState(null)
  // Which part of My Trips to open on: someone who just posted a trip wants to see it.
  const [tripsSegment, setTripsSegment] = useState('attending')
  const [bookingTrip, setBookingTrip] = useState(null)
  const [applicantsTrip, setApplicantsTrip] = useState(null)
  const [blogs, setBlogs] = useState([])
  const [loadingBlogs, setLoadingBlogs] = useState(true)
  const [composingBlog, setComposingBlog] = useState(false)
  const [viewingBlog, setViewingBlog] = useState(null)
  const [viewingAllBlogs, setViewingAllBlogs] = useState(false)
  const [creating, setCreating] = useState(startCreating)
  const chat = useChatLauncher()
  const [unreadMessages, refreshUnread] = useUnreadMessages(Boolean(user))
  const [editingPayout, setEditingPayout] = useState(false)
  const signedIn = Boolean(user)

  /** Tabs that only make sense with an account send visitors to sign in. */
  function selectTab(key) {
    if (!signedIn && (key === 'trips' || key === 'profile')) onSignIn('login')
    else setActiveTab(key)
  }

  // The feed's trips and stories come up in a new order every 30 seconds.
  const shuffledTrips = useShuffled(trips)
  const shuffledBlogs = useShuffled(blogs)

  const [changingPassword, setChangingPassword] = useState(false)

  // Back leaves another tab for home, and closes the sheets declared in this
  // component. Overlays with their own component register themselves.
  useBackLayer(activeTab !== 'home', () => setActiveTab('home'), BACK_LEVEL.tab)
  useBackLayer(Boolean(openFilter), () => setOpenFilter(null))
  useBackLayer(creating, () => setCreating(false))
  useBackLayer(Boolean(openInfoSheet), () => setOpenInfoSheet(null))
  useBackLayer(changingPassword, () => setChangingPassword(false))

  // Every step points at something on the home tab.
  const [touring, setTouring] = useState(false)
  function startTour() {
    setActiveTab('home')
    setTouring(true)
  }

  useEffect(() => {
    if (signedIn && tourReady && !user.tourCompleted) startTour()
  }, [signedIn, tourReady, user?.tourCompleted])

  function finishTour() {
    setTouring(false)
    if (user.tourCompleted) return
    // If this fails the tour simply plays again next session.
    api
      .completeTour()
      .then(({ user: updated }) => onUserChange(updated))
      .catch(() => {})
  }

  // Wishlist: trips saved with the heart on the trip page.
  const [saved, setSaved] = useState([])
  const savedIds = useMemo(() => new Set(saved.map((trip) => trip.id)), [saved])
  const loadSaved = useCallback(() => {
    api
      .wishlist()
      .then(({ trips: rows }) => setSaved(rows))
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (signedIn) loadSaved()
    else setSaved([])
  }, [signedIn, loadSaved])

  async function toggleSave(trip) {
    if (!signedIn) return onSignIn('login')
    const wasSaved = savedIds.has(trip.id)
    // Show the change straight away; put it back if the server refuses.
    setSaved((prev) => (wasSaved ? prev.filter((t) => t.id !== trip.id) : [trip, ...prev]))
    try {
      if (wasSaved) await api.unsaveTrip(trip.id)
      else await api.saveTrip(trip.id)
    } catch (err) {
      setLoadError(err.message)
      loadSaved()
    }
  }

  function messageAuthor(blog) {
    if (!signedIn) return onSignIn('login')
    chat.openChatWith(blog.author.id, null, blog.id)
  }

  function messagePerson(personId, tripId) {
    if (!signedIn) return onSignIn('login')
    chat.openChatWith(personId, tripId)
  }

  // A shared link (#/trips/12 or #/people/3) opens that trip or profile in the app.
  useEffect(() => {
    function openFromLink() {
      const route = parseRoute(window.location.hash)
      if (route.name !== 'trip' && route.name !== 'person') return
      // Tidy the address without adding a history entry, so Back still works as usual.
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
      if (route.name === 'person') {
        setViewingPersonId(route.personId)
        return
      }
      api
        .getTrip(route.tripId)
        .then(({ trip }) => setSelectedTrip(trip))
        .catch(() => showToast('That trip isn’t available any more'))
    }
    openFromLink()
    window.addEventListener('hashchange', openFromLink)
    return () => window.removeEventListener('hashchange', openFromLink)
  }, [])

  async function toggleCompanionVisible() {
    try {
      const { user: updated } = await api.setCompanionVisible(!user.companionVisible)
      onUserChange(updated)
      showToast(updated.companionVisible ? 'People can now find you as a travel companion' : 'You’re hidden from companion search')
    } catch (err) {
      showToast(err.message)
    }
  }

  const tabs = BASE_TABS
  const openFilterConfig = FILTERS.find((f) => f.key === openFilter) ?? null

  const loadTrips = useCallback(async () => {
    setLoadingTrips(true)
    try {
      const { trips: rows } = await api.listTrips({
        city: activeCity,
        category: activeCategory,
        ...filterValues,
      })
      setTrips(rows)
      // Only the unfiltered feed refreshes the rows, so picking a category or
      // city below them doesn't empty them.
      if (!activeCity && !activeCategory && Object.keys(filterValues).length === 0) {
        setStartingSoon(soonest(rows))
        reloadCities()
      }
      setLoadError('')
    } catch (err) {
      setLoadError(err.message)
    } finally {
      setLoadingTrips(false)
    }
  }, [activeCity, activeCategory, filterValues, reloadCities])

  // A new city, category or filter starts the feed from its first page again.
  useEffect(() => {
    setVisibleCount(FEED_PAGE_SIZE)
  }, [activeCity, activeCategory, filterValues])

  const visibleTrips = shuffledTrips.slice(0, visibleCount)
  const hiddenTripCount = shuffledTrips.length - visibleTrips.length

  const loadMyTrips = useCallback(async () => {
    try {
      const { trips: rows } = await api.myTrips()
      setMyTrips(rows)
    } catch (err) {
      setLoadError(err.message)
    }
  }, [])

  const loadBookings = useCallback(async () => {
    setLoadingBookings(true)
    try {
      const { bookings: rows } = await api.myBookings()
      setBookings(rows)
    } catch (err) {
      setLoadError(err.message)
    } finally {
      setLoadingBookings(false)
    }
  }, [])

  const loadBlogs = useCallback(async () => {
    setLoadingBlogs(true)
    try {
      const { blogs: rows } = await api.listBlogs()
      setBlogs(rows)
    } catch {
      // Stories are a secondary feature — a failed fetch just leaves the strip empty.
    } finally {
      setLoadingBlogs(false)
    }
  }, [])

  useEffect(() => {
    loadTrips()
  }, [loadTrips])

  useEffect(() => {
    if (signedIn) loadMyTrips()
  }, [loadMyTrips, signedIn])

  useEffect(() => {
    if (signedIn) loadBookings()
  }, [loadBookings, signedIn])

  useEffect(() => {
    loadBlogs()
  }, [loadBlogs])

  const activeFilterCount = Object.keys(filterValues).length

  function selectFilterValue(key, value) {
    setFilterValues((prev) => {
      const next = { ...prev }
      if (next[key] === value) delete next[key]
      else next[key] = value
      return next
    })
    setOpenFilter(null)
  }

  function clearFilterValue(key) {
    setFilterValues((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
    setOpenFilter(null)
  }

  function toggleNotifSetting(key) {
    setNotifSettings((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      localStorage.setItem(NOTIFICATION_SETTINGS_KEY, JSON.stringify(next))
      return next
    })
  }

  /** Anyone can post a trip, free of charge. A suspended account sees why they can't on their profile. */
  function startTrip(free = false) {
    setCreating(false)
    if (!signedIn) onSignIn('login')
    else if (user.suspended) setActiveTab('profile')
    else setTripFormState({ trip: null, free })
  }

  async function handleTripSaved() {
    setTripFormState(null)
    await Promise.all([loadTrips(), loadMyTrips()])
    setTripsSegment('listings')
    setActiveTab('trips')
  }

  async function handleStatusChange(trip, status, reason) {
    try {
      await api.setTripStatus(trip.id, status, reason)
      await Promise.all([loadTrips(), loadMyTrips()])
    } catch (err) {
      setLoadError(err.message)
    }
  }

  async function handleDuplicate(trip) {
    try {
      await api.duplicateTrip(trip.id)
      await loadMyTrips()
    } catch (err) {
      setLoadError(err.message)
    }
  }

  async function handleDelete(trip) {
    try {
      await api.deleteTrip(trip.id)
      await loadMyTrips()
    } catch (err) {
      setLoadError(err.message)
    }
  }

  async function handleCancelBooking(booking) {
    try {
      const updated = await cancelBookingWithConfirm(booking, booking.trip?.title ?? selectedTrip?.title)
      if (updated) await Promise.all([loadBookings(), loadTrips()])
    } catch (err) {
      setLoadError(err.message)
    }
  }

  async function handleBooked(_booking, conversationId) {
    setBookingTrip(null)
    // Seat counts on the feed change too, so refresh both.
    await Promise.all([loadBookings(), loadTrips()])
    setTripsSegment('attending')
    setActiveTab('trips')
    // The guide's automatic message has the payment details, so show it.
    if (conversationId) chat.setChatId(conversationId)
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-brand" aria-label="OGod">
          <span className="brand-mark brand-mark-sm" aria-hidden="true">
            O
          </span>
          <span className="app-brand-name">OGod</span>
        </div>
        {!user && (
          <button type="button" className="header-signin" onClick={() => onSignIn('login')}>
            Sign in
          </button>
        )}
        {user && (
          <>
            <button
              type="button"
              className="header-icon-btn"
              data-tour="messages"
              onClick={() => chat.setInboxOpen(true)}
              aria-label={unreadMessages ? `Messages, ${unreadMessages} unread` : 'Messages'}
            >
              <MessageIcon />
              {unreadMessages > 0 && <span className="header-badge">{unreadMessages}</span>}
            </button>
            <button
              type="button"
              className="greeting-avatar"
              data-tour="profile"
              onClick={() => setActiveTab('profile')}
              aria-label="Your profile"
            >
              {getInitials(user.name)}
            </button>
          </>
        )}
      </header>

      <main className="app-content">
        {activeTab === 'home' && (
          <div className="home-view">
            <div className="greeting">
              <h1 className="greeting-name">
                {user ? `${greetingFor(new Date())}, ${user.name.split(' ')[0]}` : `${greetingFor(new Date())}!`}
              </h1>
              <p className="greeting-sub">
                {user ? 'Where to next? Post a trip or join one.' : 'Discover small-group trips with local guides.'}
              </p>
            </div>

            <div className="home-search">
              <button
                type="button"
                className="search-bar search-bar-button"
                data-tour="search"
                onClick={() => setActiveTab('explore')}
              >
                <SearchIcon />
                <span className="search-placeholder">Search</span>
              </button>
              <button
                type="button"
                className={`filter-btn${activeFilterCount > 0 ? ' filter-btn-active' : ''}`}
                data-tour="filters"
                onClick={() => setOpenFilter(FILTERS[0].key)}
                aria-label="Filters"
              >
                <SlidersIcon />
                {activeFilterCount > 0 && <span className="pending-badge">{activeFilterCount}</span>}
              </button>
            </div>

            <BlogsSection
              blogs={shuffledBlogs}
              loading={loadingBlogs}
              onCompose={() => (signedIn ? setComposingBlog(true) : onSignIn('login'))}
              onSelect={setViewingBlog}
              onSeeAll={() => setViewingAllBlogs(true)}
            />

            {startingSoon.length > 0 && (
              <section className="rail-section" aria-label="Starting soon">
                <h2 className="home-heading">Starting soon</h2>
                <div className="scroll-row">
                  {startingSoon.map((trip) => (
                    <RailTripCard key={trip.id} trip={trip} onSelect={() => setSelectedTrip(trip)} />
                  ))}
                </div>
              </section>
            )}

            {cities.length > 0 && (
              <section className="rail-section city-section" aria-label="Explore by city">
                <h2 className="home-heading">Explore by city</h2>
                <CityRail cities={cities} selected={activeCity} onSelect={setActiveCity} />
              </section>
            )}

            <h2 className="home-heading home-heading-row">
              <span>{activeCity ? `Trips in ${activeCity}` : 'Select your next trip'}</span>
              {activeCity && (
                <button type="button" className="home-heading-clear" onClick={() => setActiveCity(null)}>
                  All cities
                </button>
              )}
            </h2>

            <div className="scroll-row category-pills" data-tour="categories">
              <button
                type="button"
                className={`pill${activeCategory === null ? ' pill-active' : ''}`}
                aria-pressed={activeCategory === null}
                onClick={() => setActiveCategory(null)}
              >
                All
              </button>
              {TRIP_CATEGORIES.map(({ label }) => (
                <button
                  key={label}
                  type="button"
                  className={`pill${activeCategory === label ? ' pill-active' : ''}`}
                  aria-pressed={activeCategory === label}
                  onClick={() => setActiveCategory((prev) => (prev === label ? null : label))}
                >
                  {label}
                </button>
              ))}
            </div>

            {loadError && <p className="form-error">{loadError}</p>}

            {/* The tour points at the first card's details, or the list while it is empty. */}
            <section
              className="hero-list"
              data-tour={shuffledTrips.length === 0 ? 'trips' : undefined}
            >
              {loadingTrips && <p className="trip-list-empty">Loading trips…</p>}

              {!loadingTrips && trips.length === 0 && (
                <div className="empty-state">
                  <TripsIcon />
                  <p>
                    {activeCity || activeCategory || activeFilterCount > 0
                      ? 'No trips match your filters yet.'
                      : 'No trips have been published yet.'}
                  </p>
                  <p className="field-hint">
                    {signedIn
                      ? 'Post the first one and it will show up here.'
                      : 'Once guides publish trips, you can browse and book them here.'}
                  </p>
                  {signedIn && (
                    <button
                      type="button"
                      className="submit empty-state-cta"
                      onClick={() => setCreating(true)}
                    >
                      Create a trip
                    </button>
                  )}
                </div>
              )}

              {visibleTrips.map((trip, i) => (
                <HeroTripCard
                  key={trip.id}
                  trip={trip}
                  tourTarget={i === 0}
                  onSelect={() => setSelectedTrip(trip)}
                />
              ))}

              {!loadingTrips && hiddenTripCount > 0 && (
                <button
                  type="button"
                  className="feed-more"
                  onClick={() => setVisibleCount((count) => count + FEED_PAGE_SIZE)}
                >
                  See more trips
                  <span className="feed-more-count">
                    {visibleTrips.length} of {shuffledTrips.length}
                  </span>
                </button>
              )}
            </section>
          </div>
        )}

        {activeTab === 'explore' && (
          <ExploreTab onSelectTrip={setSelectedTrip} onSelectPerson={(person) => setViewingPersonId(person.id)} />
        )}

        {activeTab === 'trips' && (
          <MyTripsTab
            startSegment={tripsSegment}
            error={loadError}
            bookings={bookings}
            loadingBookings={loadingBookings}
            listings={myTrips}
            saved={saved}
            onSelectTrip={setSelectedTrip}
            onCreateTrip={() => setCreating(true)}
            onEditTrip={(trip) => setTripFormState({ trip })}
            onStatusChange={handleStatusChange}
            onDuplicate={handleDuplicate}
            onDelete={handleDelete}
            onExplore={() => setActiveTab('explore')}
            onViewApplicants={setApplicantsTrip}
          />
        )}

        {activeTab === 'profile' && (
          <div className="profile-view">
            <div className="profile-header">
              <div className="profile-avatar">{getInitials(user.name)}</div>
              <h2 className="profile-name">
                {user.name}
              </h2>
              <p className="profile-email">{user.email}</p>
            </div>

            <PostTripCard user={user} onCreate={() => setCreating(true)} />

            <div className="profile-details">
              <div className="profile-detail-row">
                <span className="profile-detail-label">Age</span>
                <span className="profile-detail-value">{user.age ?? '—'}</span>
              </div>
              <div className="profile-detail-row">
                <span className="profile-detail-label">Phone number</span>
                <span className="profile-detail-value">{user.phone ?? '—'}</span>
              </div>
              <div className="profile-detail-row">
                <span className="profile-detail-label">Address</span>
                <span className="profile-detail-value">{user.address ?? '—'}</span>
              </div>
            </div>

            {user.bio && <p className="guide-bio">{user.bio}</p>}

            {user.interests?.length > 0 && (
              <div className="profile-interests">
                <span className="field-label">Travel interests</span>
                <div className="chip-group">
                  {user.interests.map((interest) => (
                    <span key={interest} className="chip chip-static">
                      {interest}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="profile-menu">
              {(myTrips.length > 0 || user.payoutUpi) && (
                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => setEditingPayout(true)}
                >
                  <span>
                    Payment details
                    {!user.payoutUpi && (
                      <span className="field-hint profile-menu-hint">
                        Add your UPI ID so travellers can pay you
                      </span>
                    )}
                  </span>
                  <ChevronRightIcon />
                </button>
              )}
              <button
                type="button"
                className="profile-menu-item"
                onClick={() => chat.setInboxOpen(true)}
              >
                <span>
                  Messages
                  {unreadMessages > 0 && <span className="pending-badge">{unreadMessages}</span>}
                </span>
                <ChevronRightIcon />
              </button>
              <button
                type="button"
                className="profile-menu-item"
                onClick={() => setOpenInfoSheet('settings')}
              >
                <span>Settings</span>
                <ChevronRightIcon />
              </button>
              <button
                type="button"
                className="profile-menu-item"
                onClick={() => setOpenInfoSheet('terms')}
              >
                <span>Terms &amp; Conditions</span>
                <ChevronRightIcon />
              </button>
            </div>

            <button type="button" className="logout-link profile-logout" onClick={onLogout}>
              Log out
            </button>
            <button
              type="button"
              className="logout-link profile-logout profile-logout-all"
              onClick={async () => {
                try {
                  await api.logoutAll()
                } finally {
                  onLogout()
                }
              }}
            >
              Log out of all devices
            </button>
          </div>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Primary">
        {tabs.slice(0, 2).map((tab) => (
          <NavButton
            key={tab.key}
            tab={tab}
            active={activeTab === tab.key}
            onClick={() => selectTab(tab.key)}
          />
        ))}

        <button
          type="button"
          className="nav-post"
          data-tour="create"
          aria-label="Create"
          aria-haspopup="dialog"
          onClick={() => (signedIn ? setCreating(true) : onSignIn('login'))}
        >
          <PlusIcon />
        </button>

        {tabs.slice(2).map((tab) => (
          <NavButton
            key={tab.key}
            tab={tab}
            active={activeTab === tab.key}
            onClick={() => selectTab(tab.key)}
          />
        ))}
      </nav>

      {openFilterConfig && (
        <div className="sheet-backdrop" onClick={() => setOpenFilter(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 className="sheet-title">Select {openFilterConfig.label.toLowerCase()}</h3>
            <div className="sheet-options">
              {openFilterConfig.options.map((option) => {
                const selected = filterValues[openFilterConfig.key] === option.value
                return (
                  <button
                    key={option.label}
                    type="button"
                    className={`sheet-option${selected ? ' sheet-option-active' : ''}`}
                    onClick={() => selectFilterValue(openFilterConfig.key, option.value)}
                  >
                    <span>{option.label}</span>
                    {selected && <CheckIcon />}
                  </button>
                )
              })}
            </div>
            {filterValues[openFilterConfig.key] !== undefined && (
              <button
                type="button"
                className="sheet-clear"
                onClick={() => clearFilterValue(openFilterConfig.key)}
              >
                Clear selection
              </button>
            )}
          </div>
        </div>
      )}

      {creating && (
        <div className="sheet-backdrop" onClick={() => setCreating(false)}>
          <div className="sheet" role="dialog" aria-label="Create" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 className="sheet-title">Create</h3>
            <div className="sheet-options">
              <CreateOption
                Icon={PenIcon}
                title="Share a travel story"
                text="Post photos or a video from a trip to the home feed."
                onClick={() => {
                  setCreating(false)
                  setComposingBlog(true)
                }}
              />
              <CreateOption
                Icon={TripsIcon}
                title="Post a trip"
                text="List a trip with a price for travellers to book."
                onClick={() => startTrip()}
              />
              <CreateOption
                Icon={CompassIcon}
                title="Free trip — just come along"
                text="No fee and no payment. People simply join you."
                onClick={() => startTrip(true)}
              />
            </div>
          </div>
        </div>
      )}

      {openInfoSheet && (
        <div className="sheet-backdrop" onClick={() => setOpenInfoSheet(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 className="sheet-title">
              {openInfoSheet === 'settings' ? 'Settings' : 'Terms & Conditions'}
            </h3>
            <div className="sheet-body">
              {openInfoSheet === 'settings' ? (
                <>
                  <button
                    type="button"
                    className="sheet-option"
                    onClick={() => {
                      setOpenInfoSheet(null)
                      setEditingProfile(true)
                    }}
                  >
                    <span>Edit profile</span>
                    <ChevronRightIcon />
                  </button>
                  <button
                    type="button"
                    className="sheet-option"
                    onClick={() => {
                      setOpenInfoSheet(null)
                      setChangingPassword(true)
                    }}
                  >
                    <span>{user?.hasPassword === false ? 'Set a password' : 'Change password'}</span>
                    <ChevronRightIcon />
                  </button>
                  <button
                    type="button"
                    className="sheet-option"
                    onClick={() => {
                      setOpenInfoSheet(null)
                      startTour()
                    }}
                  >
                    <span>Take the app tour</span>
                    <ChevronRightIcon />
                  </button>
                  <label className="sheet-option">
                    <span className="sheet-option-text">
                      Show me in travel companion search
                      <span className="field-hint">Anyone can find your name, bio and interests, and message you.</span>
                    </span>
                    <ToggleSwitch checked={Boolean(user?.companionVisible)} onChange={toggleCompanionVisible} />
                  </label>
                  <label className="sheet-option">
                    <span>Push notifications</span>
                    <ToggleSwitch
                      checked={notifSettings.push}
                      onChange={() => toggleNotifSetting('push')}
                    />
                  </label>
                  <label className="sheet-option">
                    <span>Email updates</span>
                    <ToggleSwitch
                      checked={notifSettings.emailUpdates}
                      onChange={() => toggleNotifSetting('emailUpdates')}
                    />
                  </label>
                </>
              ) : (
                TERMS_TEXT.map((paragraph, i) => <p key={i}>{paragraph}</p>)
              )}
            </div>
          </div>
        </div>
      )}

      {changingPassword && (
        <div className="edit-overlay">
          <header className="edit-header">
            <button
              type="button"
              className="edit-icon-btn"
              onClick={() => setChangingPassword(false)}
              aria-label="Close"
            >
              <CloseIcon />
            </button>
            <h2 className="edit-header-title">
              {user.hasPassword ? 'Change password' : 'Set a password'}
            </h2>
            <span className="edit-header-spacer" />
          </header>
          <div className="edit-body">
            <p className="field-hint password-intro">
              {user.hasPassword
                ? 'Enter your current password, then choose a new one. Other devices signed in to your account are signed out.'
                : 'You sign in with Google. Set a password to also sign in with your email.'}
            </p>
            <ChangePasswordForm user={user} onChanged={onUserChange} />
          </div>
        </div>
      )}

      {editingProfile && (
        <EditProfileOverlay
          user={user}
          onClose={() => setEditingProfile(false)}
          onSaved={(updated) => {
            onUserChange(updated)
            setEditingProfile(false)
          }}
        />
      )}

      {editingPayout && (
        <PayoutDetails
          user={user}
          onClose={() => setEditingPayout(false)}
          onSaved={(updated) => {
            onUserChange(updated)
            setEditingPayout(false)
          }}
        />
      )}

      {tripFormState && (
        <TripForm
          trip={tripFormState.trip}
          free={tripFormState.free}
          user={user}
          onUserChange={onUserChange}
          onClose={() => setTripFormState(null)}
          onSaved={handleTripSaved}
        />
      )}

      {selectedTrip && (
        <TripDetail
          trip={selectedTrip}
          user={user}
          booking={bookings.find(
            (b) => b.trip.id === selectedTrip.id && b.status !== 'cancelled',
          )}
          showStatus={selectedTrip.guide?.id === user?.id}
          onApply={(trip) => {
            if (!signedIn) return onSignIn('login')
            setSelectedTrip(null)
            setBookingTrip(trip)
          }}
          onMessageGuide={(trip) =>
            signedIn ? chat.openChatWith(trip.guide.id, trip.id) : onSignIn('login')
          }
          onCancelBooking={signedIn ? handleCancelBooking : undefined}
          saved={savedIds.has(selectedTrip.id)}
          onToggleSave={toggleSave}
          onViewProfile={setViewingPersonId}
          onClose={() => setSelectedTrip(null)}
        />
      )}

      {viewingPersonId && (
        <PersonProfileOverlay
          key={viewingPersonId}
          personId={viewingPersonId}
          user={user}
          onClose={() => setViewingPersonId(null)}
          onSelectTrip={(trip) => {
            setViewingPersonId(null)
            setSelectedTrip(trip)
          }}
          onSelectStory={(story) => {
            setViewingPersonId(null)
            setViewingBlog(story)
          }}
          onMessage={messagePerson}
        />
      )}

      {bookingTrip && (
        <BookTrip
          trip={bookingTrip}
          user={user}
          onClose={() => setBookingTrip(null)}
          onBooked={handleBooked}
        />
      )}

      {applicantsTrip && (
        <TripApplicants
          trip={applicantsTrip}
          onClose={() => setApplicantsTrip(null)}
          onChanged={loadMyTrips}
          onMessage={(booking) => chat.openChatWith(booking.bookedBy.id, applicantsTrip.id)}
        />
      )}

      {composingBlog && (
        <BlogComposer
          onClose={() => setComposingBlog(false)}
          onPosted={() => {
            setComposingBlog(false)
            loadBlogs()
          }}
        />
      )}

      {viewingAllBlogs && (
        <BlogsAllOverlay
          blogs={blogs}
          onSelect={setViewingBlog}
          onClose={() => setViewingAllBlogs(false)}
        />
      )}

      {viewingBlog && (
        <BlogDetailOverlay
          blog={viewingBlog}
          currentUser={user}
          onRequireAuth={() => onSignIn('login')}
          onMessageAuthor={messageAuthor}
          onVoted={(updated) =>
            setBlogs((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
          }
          onClose={() => setViewingBlog(null)}
          onDeleted={() => {
            setViewingBlog(null)
            setViewingAllBlogs(false)
            loadBlogs()
          }}
        />
      )}

      {chat.inboxOpen && (
        <MessagesInbox
          onOpen={chat.setChatId}
          onClose={() => {
            chat.setInboxOpen(false)
            refreshUnread()
          }}
        />
      )}

      {chat.chatId && (
        <ChatThread
          conversationId={chat.chatId}
          onClose={() => {
            chat.setChatId(null)
            refreshUnread()
          }}
        />
      )}

      {chat.error && (
        <button type="button" className="chat-toast" onClick={() => chat.setError('')}>
          {chat.error}
        </button>
      )}

      {touring && <AppTour onClose={finishTour} />}
    </div>
  )
}

function CreateOption({ Icon, title, text, onClick }) {
  return (
    <button type="button" className="sheet-option create-option" onClick={onClick}>
      <span className="create-option-icon">
        <Icon />
      </span>
      <span className="create-option-text">
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
      <ChevronRightIcon />
    </button>
  )
}

function NavButton({ tab, active, onClick }) {
  const { Icon, label } = tab
  return (
    <button
      type="button"
      className={`nav-btn${active ? ' nav-btn-active' : ''}`}
      data-tour={`nav-${tab.key}`}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
    >
      <Icon />
    </button>
  )
}

/**
 * The home feed's headline card: a full-bleed cover with the trip's details on
 * a card that floats over the bottom of the image.
 */
function HeroTripCard({ trip, onSelect, tourTarget = false }) {
  const seatsLeft = trip.seatsLeft ?? trip.maxGroupSize
  const now = useNow()

  return (
    <article className="hero-card">
      <div className="hero-media">
        <TripCover trip={trip} />
        <span className="hero-tag">{trip.category}</span>
      </div>

      <div className="hero-panel" data-tour={tourTarget ? 'trips' : undefined}>
        <p className="hero-destination">{trip.destination}</p>
        <h3 className="hero-title">{trip.title}</h3>
        {trip.startDate && (
          <p className="hero-dates">
            {formatDateRange(trip.startDate, trip.endDate)}
            <span>{tripCountdown(trip, now)}</span>
          </p>
        )}

        <div className="hero-meta">
          {trip.reviewCount > 0 ? (
            <>
              <span className="hero-rating">
                <StarIcon />
                {trip.rating.toFixed(1)}
              </span>
              <span>{trip.reviewCount} reviews</span>
            </>
          ) : (
            <span>{formatPrice(trip)}</span>
          )}
          <span className="hero-seats">
            {seatsLeft} {seatsLeft === 1 ? 'seat' : 'seats'} left
          </span>
        </div>

        <button type="button" className="hero-cta" onClick={onSelect}>
          <span>See more</span>
          <span className="hero-cta-arrow" aria-hidden="true">
            <ChevronRightIcon />
          </span>
        </button>
      </div>
    </article>
  )
}

/** A compact card for the horizontally scrolling "Starting soon" row. */
function RailTripCard({ trip, onSelect }) {
  const now = useNow()

  return (
    <button type="button" className="rail-card" onClick={onSelect}>
      <span className="rail-card-media">
        <TripCover trip={trip} />
        <span className="rail-card-tag">{tripCountdown(trip, now)}</span>
      </span>
      <span className="rail-card-body">
        <span className="rail-card-title">{trip.title}</span>
        <span className="rail-card-meta">{trip.destination}</span>
        <span className="rail-card-meta">{formatDateRange(trip.startDate, trip.endDate)}</span>
        <span className="rail-card-price">{formatPrice(trip)}</span>
      </span>
    </button>
  )
}

function TripRow({ trip, onClick, showStatus }) {
  return (
    <button type="button" className="trip-row" onClick={onClick}>
      <div className="trip-thumb trip-thumb-sm">
        <TripThumbImage trip={trip} />
      </div>
      <div className="trip-row-info">
        <h3 className="trip-row-title">{trip.title}</h3>
        <p className="trip-row-location">
          {trip.startDate ? `${formatDateRange(trip.startDate, trip.endDate)} · ` : ''}
          {trip.destination}
        </p>
        <div className="trip-row-meta">
          {showStatus ? <StatusPill status={trip.status} /> : <RatingBadge rating={trip.rating} />}
          <span>
            {showStatus ? formatPrice(trip) : `By ${trip.guide.name}`}
          </span>
        </div>
      </div>
    </button>
  )
}

/** Explore: search trips, or search people to travel with. Both are open to guests. */
function ExploreTab({ onSelectTrip, onSelectPerson }) {
  const [mode, setMode] = useState('trips')

  return (
    <div className="explore-view">
      <div className="segmented explore-segments" role="tablist" aria-label="Explore">
        {[
          { key: 'trips', label: 'Trips' },
          { key: 'people', label: 'Travel companions' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={mode === item.key}
            className={`segment${mode === item.key ? ' segment-active' : ''}`}
            onClick={() => setMode(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {mode === 'trips' ? (
        <TripSearch onSelectTrip={onSelectTrip} />
      ) : (
        <CompanionSearch onSelectPerson={onSelectPerson} />
      )}
    </div>
  )
}

function TripSearch({ onSelectTrip }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState(null)
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)

    const timer = setTimeout(() => {
      api
        .listTrips({ q: query.trim(), category })
        .then(({ trips }) => !cancelled && setResults(trips))
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setLoading(false))
    }, 250)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, category])

  return (
    <div className="explore-trips">
      <div className="search-bar">
        <SearchIcon />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search trips or destinations"
        />
      </div>

      <div className="scroll-row explore-category-row">
        {TRIP_CATEGORIES.map(({ label }) => (
          <button
            key={label}
            type="button"
            className={`chip${category === label ? ' chip-active' : ''}`}
            aria-pressed={category === label}
            onClick={() => setCategory((prev) => (prev === label ? null : label))}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="trip-list explore-results">
        {loading && <p className="trip-list-empty">Searching…</p>}
        {!loading && results.length === 0 && (
          <p className="trip-list-empty">No trips match your search.</p>
        )}
        {results.map((trip) => (
          <TripRow key={trip.id} trip={trip} onClick={() => onSelectTrip(trip)} />
        ))}
      </div>
    </div>
  )
}

/**
 * "My Trips" is the traveler's own history — the trips they booked and
 * attended. Anyone can switch to the trips they have posted, which they are the
 * guide on, with their own lifecycle controls (doc §5 steps 5–9).
 */
function MyTripsTab({
  startSegment,
  error,
  bookings,
  loadingBookings,
  listings,
  saved,
  onSelectTrip,
  onCreateTrip,
  onEditTrip,
  onStatusChange,
  onDuplicate,
  onDelete,
  onExplore,
  onViewApplicants,
}) {
  const [active, setSegment] = useState(startSegment)
  const pendingTotal = listings.reduce((sum, trip) => sum + (trip.pendingRequests ?? 0), 0)
  const segments = [
    { key: 'attending', label: 'Attending' },
    { key: 'saved', label: 'Saved', count: saved.length },
    { key: 'listings', label: 'My listings', badge: pendingTotal },
  ]

  return (
    <div className="my-trips-view">
      {error && <p className="form-error">{error}</p>}
      <div className="segmented" role="tablist" aria-label="My trips">
        {segments.map((s) => (
          <button
            key={s.key}
            type="button"
            role="tab"
            aria-selected={active === s.key}
            className={`segment${active === s.key ? ' segment-active' : ''}`}
            onClick={() => setSegment(s.key)}
          >
            {s.label}
            {s.count > 0 && <span className="segment-count">{s.count}</span>}
            {s.badge > 0 && <span className="pending-badge">{s.badge}</span>}
          </button>
        ))}
      </div>

      {active === 'attending' && (
        <AttendingList
          bookings={bookings}
          loading={loadingBookings}
          onSelectTrip={onSelectTrip}
          onExplore={onExplore}
        />
      )}
      {active === 'saved' && <SavedList trips={saved} onSelectTrip={onSelectTrip} onExplore={onExplore} />}
      {active === 'listings' && (
        <ListingsList
          listings={listings}
          onSelectTrip={onSelectTrip}
          onCreateTrip={onCreateTrip}
          onEditTrip={onEditTrip}
          onStatusChange={onStatusChange}
          onDuplicate={onDuplicate}
          onDelete={onDelete}
          onViewApplicants={onViewApplicants}
        />
      )}
    </div>
  )
}

/** Trips saved with the heart on the trip page. */
function SavedList({ trips, onSelectTrip, onExplore }) {
  if (trips.length === 0) {
    return (
      <div className="empty-state">
        <HeartIcon />
        <p>No saved trips yet.</p>
        <p className="field-hint">Tap the heart on any trip to save it here for later.</p>
        <button type="button" className="submit empty-state-cta" onClick={onExplore}>
          Explore trips
        </button>
      </div>
    )
  }

  return (
    <div className="trip-list-section">
      <div className="trip-list">
        {trips.map((trip) => (
          <TripRow key={trip.id} trip={trip} onClick={() => onSelectTrip(trip)} />
        ))}
      </div>
    </div>
  )
}

function AttendingList({ bookings, loading, onSelectTrip, onExplore }) {
  const upcoming = bookings.filter((b) => b.status === 'pending' || b.status === 'confirmed')
  const past = bookings.filter((b) => b.status === 'completed')
  const cancelled = bookings.filter((b) => b.status === 'cancelled')

  if (loading) {
    return <p className="trip-list-empty">Loading your trips…</p>
  }

  if (bookings.length === 0) {
    return (
      <div className="empty-state">
        <TripsIcon />
        <p>You haven&apos;t been on a trip yet.</p>
        <p className="field-hint">Trips you book will show up here, along with the ones you&apos;ve completed.</p>
        <button type="button" className="submit empty-state-cta" onClick={onExplore}>
          Explore trips
        </button>
      </div>
    )
  }

  return (
    <>
      <BookingGroup title="Upcoming" bookings={upcoming} onSelectTrip={onSelectTrip} />
      <BookingGroup title="Attended" bookings={past} onSelectTrip={onSelectTrip} />
      <BookingGroup title="Cancelled" bookings={cancelled} onSelectTrip={onSelectTrip} />
    </>
  )
}

function BookingGroup({ title, bookings, onSelectTrip }) {
  if (bookings.length === 0) return null

  return (
    <section className="trip-list-section">
      <h2 className="section-title">
        {title} <span className="section-count">{bookings.length}</span>
      </h2>
      <div className="trip-list">
        {bookings.map((booking) => (
          <BookingRow
            key={booking.id}
            booking={booking}
            onClick={() => onSelectTrip(booking.trip)}
          />
        ))}
      </div>
    </section>
  )
}

function BookingRow({ booking, onClick }) {
  const { trip } = booking
  const status = BOOKING_STATUS[booking.status]
  const now = useNow()
  const date = trip.startDate
    ? `${formatDateRange(trip.startDate, trip.endDate)}${
        booking.status === 'pending' || booking.status === 'confirmed' ? ` · ${tripCountdown(trip, now)}` : ''
      }`
    : `Booked ${timeAgo(booking.bookedAt, now)}`

  return (
    <button type="button" className="trip-row" onClick={onClick}>
      <div className="trip-thumb trip-thumb-sm">
        <TripThumbImage trip={trip} />
      </div>
      <div className="trip-row-info">
        <h3 className="trip-row-title">{trip.title}</h3>
        <p className="trip-row-location">{trip.destination}</p>
        <div className="trip-row-meta">
          <span className={`status-pill status-tone-${status.tone}`}>{status.label}</span>
          <span>
            {booking.travelers} {booking.travelers === 1 ? 'traveler' : 'travelers'} · {date}
          </span>
        </div>
      </div>
    </button>
  )
}

function ListingsList({
  listings,
  onSelectTrip,
  onCreateTrip,
  onEditTrip,
  onStatusChange,
  onDuplicate,
  onDelete,
  onViewApplicants,
}) {
  const [cancelling, setCancelling] = useState(null)

  if (listings.length === 0) {
    return (
      <div className="empty-state">
        <p>You haven&apos;t posted any trips yet.</p>
        <p className="field-hint">You&apos;re the guide on any trip you post.</p>
        <button type="button" className="submit empty-state-cta" onClick={onCreateTrip}>
          Create a trip
        </button>
      </div>
    )
  }

  return (
    <div className="trip-list-section my-trips">
      <div className="trip-list">
        {listings.map((trip) => (
          <div key={trip.id} className="my-trip-item listing-card">
            <TripRow trip={trip} showStatus onClick={() => onSelectTrip(trip)} />
            <button
              type="button"
              className={`listing-applicants${trip.pendingRequests > 0 ? ' listing-applicants-alert' : ''}`}
              onClick={() => onViewApplicants(trip)}
            >
              <span className="listing-applicants-icon">
                <UsersIcon />
              </span>
              <span className="listing-applicants-text">
                <strong>Applicants</strong>
                <span>
                  {trip.bookedSeats ?? 0} of {trip.maxGroupSize} seats booked
                  {trip.pendingRequests > 0 && ` · ${trip.pendingRequests} waiting for you`}
                </span>
              </span>
              {trip.pendingRequests > 0 && <span className="pending-badge">{trip.pendingRequests}</span>}
              <ChevronRightIcon />
            </button>
            <div className="listing-actions">
              {STATUS_ACTIONS[trip.status].map((action) => (
                <button
                  key={action.status}
                  type="button"
                  className="ghost-btn"
                  onClick={() => onStatusChange(trip, action.status)}
                >
                  {action.label}
                </button>
              ))}

              {!['ongoing', 'completed', 'archived', 'cancelled'].includes(trip.status) && (
                <button type="button" className="ghost-btn" onClick={() => onEditTrip(trip)}>
                  Edit
                </button>
              )}

              <button type="button" className="ghost-btn" onClick={() => onDuplicate(trip)}>
                Duplicate
              </button>

              {CANCELLABLE.includes(trip.status) && (
                <button
                  type="button"
                  className="ghost-btn danger"
                  onClick={() => setCancelling(trip)}
                >
                  Cancel
                </button>
              )}

              {trip.status === 'draft' && (
                <button type="button" className="ghost-btn danger" onClick={() => onDelete(trip)}>
                  Delete
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {cancelling && (
        <CancelTripSheet
          trip={cancelling}
          onClose={() => setCancelling(null)}
          onConfirm={async (reason) => {
            await onStatusChange(cancelling, 'cancelled', reason)
            setCancelling(null)
          }}
        />
      )}
    </div>
  )
}

function CancelTripSheet({ trip, onClose, onConfirm }) {
  const [reason, setReason] = useState('')
  useBackLayer(true, onClose)

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h3 className="sheet-title">Cancel “{trip.title}”</h3>
        <div className="sheet-body">
          <p className="field-hint">
            Travelers with a booking are notified and refunded under the trip&apos;s cancellation
            policy. This cannot be undone.
          </p>
          <label className="field">
            <span className="field-label">Reason</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="Let travelers know why"
            />
          </label>
          <div className="decision-row">
            <button type="button" className="ghost-btn" onClick={onClose}>
              Keep trip
            </button>
            <button type="button" className="ghost-btn danger" onClick={() => onConfirm(reason)}>
              Cancel trip
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function EditProfileOverlay({ user, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: user.name ?? '',
    age: user.age ?? '',
    phone: user.phone ?? '',
    address: user.address ?? '',
    bio: user.bio ?? '',
  })
  const [interests, setInterests] = useState(user.interests ?? [])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useBackLayer(true, onClose)

  function handleChange(e) {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    setError('')
  }

  function toggleInterest(value) {
    setError('')
    setInterests((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
    )
  }

  async function handleSave(e) {
    e.preventDefault()
    setError('')

    if (!form.name.trim() || !form.age || !form.phone.trim() || !form.address.trim()) {
      return setError('Please fill in all fields')
    }
    if (interests.length === 0) return setError('Select at least one travel interest')

    setSaving(true)
    try {
      const { user: updated } = await api.updateProfile({
        name: form.name.trim(),
        age: Number(form.age),
        phone: form.phone.trim(),
        address: form.address.trim(),
        bio: form.bio.trim(),
        interests,
        languages: user.languages,
      })
      onSaved(updated)
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <div className="edit-overlay">
      <header className="edit-header">
        <button type="button" className="edit-icon-btn" onClick={onClose} aria-label="Cancel">
          <CloseIcon />
        </button>
        <h2 className="edit-header-title">Edit profile</h2>
        <button type="button" className="edit-save-btn" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </header>

      <div className="edit-body">
        <form className="form" onSubmit={handleSave}>
          <label className="field">
            <span className="field-label">Full name</span>
            <input
              type="text"
              name="name"
              value={form.name}
              onChange={handleChange}
              autoComplete="name"
              required
            />
          </label>

          <label className="field">
            <span className="field-label">Age</span>
            <input
              type="number"
              name="age"
              value={form.age}
              onChange={handleChange}
              min="1"
              max="120"
              required
            />
          </label>

          <label className="field">
            <span className="field-label">Phone number</span>
            <input
              type="tel"
              name="phone"
              value={form.phone}
              onChange={handleChange}
              autoComplete="tel"
              required
            />
          </label>

          <label className="field">
            <span className="field-label">Address</span>
            <textarea
              name="address"
              value={form.address}
              onChange={handleChange}
              rows={2}
              required
            />
          </label>

          <label className="field">
            <span className="field-label">About you</span>
            <textarea
              name="bio"
              value={form.bio}
              onChange={handleChange}
              rows={3}
              placeholder="Shown to travellers on trips you post"
            />
          </label>

          <div className="field">
            <span className="field-label">Travel interests</span>
            <div className="chip-group">
              {TRAVEL_INTERESTS.map((interest) => (
                <button
                  key={interest}
                  type="button"
                  className={`chip${interests.includes(interest) ? ' chip-active' : ''}`}
                  aria-pressed={interests.includes(interest)}
                  onClick={() => toggleInterest(interest)}
                >
                  {interest}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="form-error">{error}</p>}

          <button type="submit" className="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      </div>
    </div>
  )
}

function ToggleSwitch({ checked, onChange }) {
  return (
    <span className="toggle">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className="toggle-track">
        <span className="toggle-thumb" />
      </span>
    </span>
  )
}
