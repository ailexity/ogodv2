import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client.js'
import { TripCover } from './TripDetail.jsx'
import { ChevronLeftIcon, ChevronRightIcon } from './icons.jsx'

/**
 * The cities that have trips right now, busiest first. Call `reload` whenever
 * the unfiltered feed loads, so the row and the feed agree.
 */
export function useTripCities() {
  const [cities, setCities] = useState([])

  const reload = useCallback(() => {
    api
      .tripCities()
      .then(({ cities: rows }) => setCities(rows))
      // The row is a shortcut, not the feed itself: if it fails, it just isn't shown.
      .catch(() => {})
  }, [])

  return [cities, reload]
}

export function sameCity(a, b) {
  return Boolean(a && b) && a.toLowerCase() === b.toLowerCase()
}

/**
 * A horizontally scrolling row of round city photos. Tapping a city picks it,
 * tapping it again clears it. On a desktop, arrow buttons scroll the row, since
 * a mouse wheel scrolls the page rather than sideways.
 */
export default function CityRail({ cities, selected, onSelect, className = '' }) {
  const rowRef = useRef(null)
  const [edges, setEdges] = useState({ start: true, end: true })

  const measure = useCallback(() => {
    const row = rowRef.current
    if (!row) return
    setEdges({
      start: row.scrollLeft <= 2,
      end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 2,
    })
  }, [])

  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure, cities])

  if (cities.length === 0) return null

  function scrollByPage(direction) {
    const row = rowRef.current
    row?.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: 'smooth' })
  }

  return (
    <div className={`city-rail ${className}`}>
      {!edges.start && (
        <button
          type="button"
          className="city-rail-arrow city-rail-arrow-prev"
          onClick={() => scrollByPage(-1)}
          aria-label="Scroll cities left"
        >
          <ChevronLeftIcon />
        </button>
      )}

      <div
        ref={rowRef}
        className="scroll-row city-rail-row"
        role="group"
        aria-label="Explore by city"
        onScroll={measure}
      >
        {cities.map((city) => {
          const active = sameCity(selected, city.name)
          return (
            <button
              key={city.name}
              type="button"
              className={`city-chip${active ? ' city-chip-active' : ''}`}
              aria-pressed={active}
              onClick={() => onSelect(active ? null : city.name)}
            >
              <span className="city-chip-photo">
                <TripCover trip={{ category: city.category, coverImage: city.coverImage }} />
              </span>
              <span className="city-chip-name">{city.name}</span>
              <span className="city-chip-count">
                {city.tripCount} {city.tripCount === 1 ? 'trip' : 'trips'}
              </span>
            </button>
          )
        })}
      </div>

      {!edges.end && (
        <button
          type="button"
          className="city-rail-arrow city-rail-arrow-next"
          onClick={() => scrollByPage(1)}
          aria-label="Scroll cities right"
        >
          <ChevronRightIcon />
        </button>
      )}
    </div>
  )
}
