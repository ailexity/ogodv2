import { useEffect, useState } from 'react'

/**
 * Short confirmations ("Link copied", "Draft saved") from anywhere in the app,
 * including plain modules that aren't React components. One shows at a time.
 */
const EVENT = 'ogod:toast'

export function showToast(text, { duration = 2600 } = {}) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { text, duration, id: Date.now() + Math.random() } }))
}

/** Mounted once at the root of the app. */
export default function Toaster() {
  const [toast, setToast] = useState(null)

  useEffect(() => {
    function handle(e) {
      setToast(e.detail)
    }
    window.addEventListener(EVENT, handle)
    return () => window.removeEventListener(EVENT, handle)
  }, [])

  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(null), toast.duration)
    return () => clearTimeout(timer)
  }, [toast])

  if (!toast) return null
  return (
    <div className="toast" role="status" aria-live="polite" key={toast.id} onClick={() => setToast(null)}>
      {toast.text}
    </div>
  )
}
