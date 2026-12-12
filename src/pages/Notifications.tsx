import { useState } from 'react'
import { ArrowRight, Check, RotateCcw } from 'lucide-react'
import { useStore } from '../lib/store'
import { PageHeader } from '../components/PageHeader'
import { Empty } from '../components/ui'
import { useCleared, useWaitingNotifications, type Notice } from '../components/HomeTop'

type Filter = 'all' | Notice['group']
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'money', label: 'Money' },
  { value: 'bills', label: 'Bills and limits' },
  { value: 'inputs', label: 'Inputs' },
]

/** Everything waiting on you, in one place: open it, clear it, or bring back what you cleared. */
export function Notifications() {
  const setPage = useStore((s) => s.setPage)
  const { waiting, cleared } = useWaitingNotifications()
  const clear = useCleared((c) => c.clear)
  const restore = useCleared((c) => c.restore)
  const [filter, setFilter] = useState<Filter>('all')
  const [showCleared, setShowCleared] = useState(false)
  const list = (showCleared ? cleared : waiting).filter((n) => filter === 'all' || n.group === filter)

  return (
    <>
      <PageHeader
        title="Notifications"
        sub={waiting.length ? `${waiting.length} thing${waiting.length === 1 ? '' : 's'} waiting on you.` : 'Nothing waiting. Every account is square.'}
        tabs={FILTERS}
        tab={filter}
        onTab={setFilter}
        actions={waiting.length > 0 && !showCleared ? <button className="btn sm" onClick={() => clear(waiting)}><Check size={14} /> Clear all</button> : undefined}
      />
      <section className="card chats-card">
        <div className="chats-bar">
          <div className="seg" role="tablist" aria-label="Show">
            <button role="tab" aria-selected={!showCleared} className={!showCleared ? 'on' : ''} onClick={() => setShowCleared(false)}>Waiting <span className="v">{waiting.length}</span></button>
            <button role="tab" aria-selected={showCleared} className={showCleared ? 'on' : ''} onClick={() => setShowCleared(true)}>Cleared <span className="v">{cleared.length}</span></button>
          </div>
          <span className="spacer" />
          {showCleared && cleared.length > 0 && <button className="btn sm ghost" onClick={() => restore(cleared.map((n) => n.key))}><RotateCcw size={13} /> Bring all back</button>}
        </div>
        {list.length === 0 ? (
          <Empty title={showCleared ? 'Nothing cleared' : 'All caught up'}>
            {showCleared ? 'Notices you clear wait here until something about them changes.' : 'New loans, bills, limits and inputs show up here as they happen.'}
          </Empty>
        ) : (
          <div className="chats-list" role="list">
            {list.map((n) => (
              <div key={n.key} role="listitem" className="chat-row">
                <button className="chat-open" onClick={() => setPage(n.to)}>
                  <span className="chat-ic"><n.icon size={14} strokeWidth={1.7} /></span>
                  <span className="chat-text">
                    <b>{n.title}</b>
                    <span className="faint">{n.sub}</span>
                  </span>
                  <span className="chat-meta tiny faint">Open <ArrowRight size={12} /></span>
                </button>
                {showCleared ? (
                  <button className="icon-btn chat-del" aria-label={`Bring back “${n.title}”`} title="Bring back" onClick={() => restore([n.key])}><RotateCcw size={14} /></button>
                ) : (
                  <button className="icon-btn chat-del" aria-label={`Clear “${n.title}”`} title="Clear" onClick={() => clear([n])}><Check size={14} /></button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
