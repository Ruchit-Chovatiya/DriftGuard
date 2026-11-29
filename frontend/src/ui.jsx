import { statusLabel, statusTone } from './fleet'

export function Badge({ status }) {
  const text = statusLabel[status] ?? String(status ?? 'Unknown').replaceAll('_', ' ')
  return <span className={`badge ${statusTone(status)}`}><span aria-hidden="true" />{text}</span>
}

export function Empty({ children }) {
  return <p className="empty">{children}</p>
}

export function Panel({ title, children, extra, className = '' }) {
  return (
    <section className={`panel ${className}`}>
      {(title || extra) && <header className="panel-head">{title && <h2>{title}</h2>}{extra}</header>}
      {children}
    </section>
  )
}
