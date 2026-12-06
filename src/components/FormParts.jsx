/**
 * Building blocks that give every long form the same structure: numbered
 * cards for each group of fields, and a footer pinned to the bottom of the
 * screen with the main action, so it's always in reach without scrolling.
 */

export function FormCard({ step, title, hint, optional = false, aside, children, className = '' }) {
  return (
    <section className={`form-card ${className}`}>
      <header className="form-card-head">
        {step !== undefined && <span className="form-step">{step}</span>}
        <div className="form-card-titles">
          <h3 className="form-card-title">
            {title}
            {optional && <span className="upload-optional">Optional</span>}
          </h3>
          {hint && <p className="form-card-hint">{hint}</p>}
        </div>
        {aside}
      </header>
      {children}
    </section>
  )
}

/** Sits under the scrolling body of a full-screen form. `error` shows just above the buttons. */
export function FormFooter({ error, summary, children }) {
  return (
    <footer className="form-footer">
      {error && (
        <p className="form-error form-footer-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-footer-row">
        {summary && <div className="form-footer-summary">{summary}</div>}
        <div className="form-footer-actions">{children}</div>
      </div>
    </footer>
  )
}
