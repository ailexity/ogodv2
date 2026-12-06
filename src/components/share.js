import { showToast } from './Toaster.jsx'

/** A link that opens this trip, on the website or in the phone app. */
export function tripLink(trip) {
  return `${window.location.origin}${window.location.pathname}#/trips/${trip.id}`
}

/**
 * Opens the phone's share sheet (WhatsApp, Instagram…) where there is one, and
 * otherwise copies the link.
 */
export async function shareTrip(trip) {
  const url = tripLink(trip)
  if (navigator.share) {
    try {
      await navigator.share({ title: trip.title, text: `${trip.title} · ${trip.destination}`, url })
      return
    } catch (err) {
      // Closing the share sheet isn't an error.
      if (err?.name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    showToast('Link copied')
  } catch {
    window.prompt('Copy this link to share the trip', url)
  }
}
