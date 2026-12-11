import { ThinkingOrb } from 'thinking-orbs'
import { useRef } from 'react'
import { Scale, NotebookPen, PieChart, PanelRight, SquarePen } from 'lucide-react'
import { useChat } from '../ai/chat'
import { useStore } from '../lib/store'
import { KashComposer, KashThread } from '../components/Assistant'
import { smoothly } from '../lib/transition'

function greeting(name?: string) {
  const h = new Date().getHours()
  const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  return name ? `${part}, ${name}.` : `${part}.`
}

const PROMPTS: { icon: typeof Scale; label: string; prompt: string }[] = [
  { icon: Scale, label: 'Plan today’s transfers', prompt: 'What do I need to send today to balance everything?' },
  { icon: NotebookPen, label: 'Read my shared note', prompt: 'Read my shared note and queue the new lines.' },
  { icon: PieChart, label: 'Where did my money go?', prompt: 'Where did my spending go this month?' },
]

/** "New": Kash full screen, as plain as a blank page. The dock icon tucks the chat into the side panel. */
export function New() {
  const chat = useChat()
  const setPage = useStore((s) => s.setPage)
  const lastPage = useStore((s) => s.lastPage)
  const name = useStore((s) => s.profile?.firstName)
  const bodyRef = useRef<HTMLDivElement>(null)
  const empty = chat.messages.length === 0 && !chat.busy

  const dock = () =>
    smoothly(() => {
      chat.setOpen(true)
      setPage(lastPage === 'new' ? 'overview' : lastPage)
    })

  return (
    <div className="kash-full">
      <div className="kf-head">
        <span className="spacer" />
        {!empty && (
          <button className="kf-icon" onClick={chat.newChat} title="New chat" aria-label="New chat">
            <SquarePen size={17} strokeWidth={1.6} />
          </button>
        )}
        <button className="kf-icon" onClick={dock} title="Dock to side panel" aria-label="Dock to side panel">
          <PanelRight size={17} strokeWidth={1.6} />
        </button>
      </div>

      <div className="kf-body" ref={bodyRef}>
        {empty ? (
          <div className="kf-col kf-empty">
            <div className="kf-hero-orb"><ThinkingOrb state="breathing" size={64} speed={0.7} /></div>
            <h1 className="headline kf-hero">{greeting(name)} What should we balance?</h1>
            <KashComposer placeholder="Ask Kash anything" autoFocus />
            <div className="kf-suggest">
              {PROMPTS.map((p) => (
                <button key={p.prompt} onClick={() => chat.send(p.prompt)}>
                  <p.icon size={15} strokeWidth={1.6} /> {p.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="kf-col kf-thread vt-thread">
            <KashThread scrollRef={bodyRef} />
          </div>
        )}
      </div>

      {!empty && (
        <div className="kf-col kf-foot">
          <KashComposer placeholder="Reply to Kash…" autoFocus />
          <div className="kf-disclaimer">Kash can make mistakes. Every change it makes can be undone.</div>
        </div>
      )}
    </div>
  )
}
