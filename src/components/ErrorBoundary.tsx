import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, Copy, Home, RotateCcw } from 'lucide-react'

interface Props {
  children: ReactNode
  /** "page": one page broke, the sidebar still works. "app": the whole app broke. */
  scope: 'page' | 'app'
  /** Called by "Go to Home". */
  onHome?: () => void
}
interface State { error: Error | null; copied: boolean }

/**
 * Catches a crash so the app shows what happened instead of going blank. Nothing is lost:
 * the data lives in this browser and is untouched by a render error.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, copied: false }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Kashalo] crash', error, info.componentStack)
  }

  private details() {
    const e = this.state.error
    return [`${e?.name}: ${e?.message}`, e?.stack?.split('\n').slice(1, 8).join('\n'), `Page: ${location.hash || '#/home'}`, `When: ${new Date().toISOString()}`].filter(Boolean).join('\n')
  }

  private copy = async () => {
    try { await navigator.clipboard.writeText(this.details()) } catch { /* clipboard blocked */ }
    this.setState({ copied: true })
  }

  render() {
    const { error, copied } = this.state
    if (!error) return this.props.children
    const page = this.props.scope === 'page'
    return (
      <div className={`crash ${page ? 'crash-page' : 'crash-app'}`} role="alert">
        <div className="crash-card">
          <div className="crash-icon"><AlertTriangle size={20} /></div>
          <h1>{page ? 'This page hit a problem' : 'Kashalo hit a problem'}</h1>
          <p>Your data is safe: it stays in this browser. Try again, or {page ? 'open another page from the sidebar' : 'reload the app'}.</p>
          <code className="crash-msg">{error.message || String(error)}</code>
          <div className="crash-actions">
            <button className="btn primary" onClick={() => (page ? this.setState({ error: null }) : location.reload())}><RotateCcw size={14} /> Try again</button>
            {this.props.onHome && <button className="btn" onClick={() => { this.setState({ error: null }); this.props.onHome!() }}><Home size={14} /> Go to Home</button>}
            <button className="btn ghost" onClick={this.copy}><Copy size={14} /> {copied ? 'Copied' : 'Copy details'}</button>
          </div>
        </div>
      </div>
    )
  }
}
