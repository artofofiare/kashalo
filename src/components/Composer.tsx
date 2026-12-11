import { useEffect, useRef, useState } from 'react'
import { ArrowUp, FileText, Mic, Paperclip, Plus, Square, X } from 'lucide-react'
import { describeFile, formatSize } from '../lib/attachments'
import { useDictation } from '../lib/speech'
import { VoiceBeam, useMicrophone } from 'voice-glow'
import { useIsDark } from './useIsDark'

/**
 * The one chat box used everywhere Kash is: New, the docked panel and Home.
 * "+" attaches files, the microphone dictates, Enter sends, Shift+Enter makes a new line.
 */
export function Composer({
  value,
  onChange,
  onSend,
  placeholder = 'Ask Kash, or tell it what you moved…',
  autoFocus,
  busy,
  onStop,
  id,
  className = '',
}: {
  value: string
  onChange: (v: string) => void
  onSend: (text: string, files: File[]) => void
  placeholder?: string
  autoFocus?: boolean
  busy?: boolean
  onStop?: () => void
  id?: string
  className?: string
}) {
  const [files, setFiles] = useState<File[]>([])
  const ta = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const mic = useDictation(value, onChange)
  // The glow listens to the same voice the dictation hears.
  const level = useMicrophone()
  const dark = useIsDark()
  const thinking = useThinkingMotion(!!busy)
  // Listening means the mic is open; dictation joins in where the browser can transcribe.
  const listening = mic.on || level.state === 'live' || level.state === 'requesting'
  const toggleMic = () => {
    if (listening) {
      level.stop()
      if (mic.on) mic.toggle()
      return
    }
    void level.start()
    if (mic.supported) mic.toggle()
  }
  const wasOn = useRef(false)
  useEffect(() => {
    // Dictation ended on its own (silence, error): close the mic too.
    if (wasOn.current && !mic.on && level.state === 'live') level.stop()
    wasOn.current = mic.on
  }, [mic.on, level])

  useEffect(() => {
    const el = ta.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [value])
  useEffect(() => {
    if (autoFocus) ta.current?.focus()
  }, [autoFocus])

  const ready = !!value.trim() || files.length > 0
  const send = () => {
    if (!ready || busy) return
    if (listening) toggleMic()
    onSend(value, files)
    setFiles([])
  }

  return (
    <VoiceBeam
      className="cbox-beam"
      stream={level.state === 'live' ? level.stream : null}
      motion={thinking}
      colorVariant="colorful"
      theme={dark ? 'dark' : 'light'}
      strength={0.95}
    >
    <form
      className={`cbox ${className} ${listening ? 'listening' : ''}`}
      onSubmit={(e) => { e.preventDefault(); send() }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); setFiles((f) => [...f, ...Array.from(e.dataTransfer.files)]) }}
    >
      {files.length > 0 && (
        <div className="cbox-files">
          {files.map((f, i) => {
            const d = describeFile(f)
            return (
              <span key={i} className="cbox-file" title={d.kind === 'statement' ? 'Will be loaded as a statement for Kash to check' : 'Kash sees the file name and size only'}>
                {d.kind === 'statement' ? <FileText size={13} /> : <Paperclip size={13} />}
                <span className="n">{f.name}</span>
                <span className="faint">{formatSize(f.size)}</span>
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}><X size={12} /></button>
              </span>
            )
          })}
        </div>
      )}
      <div className="cbox-row">
        <button type="button" className="cbox-icon" aria-label="Add files" title="Add files (CSV statements are checked by Kash)" onClick={() => picker.current?.click()}>
          <Plus size={18} strokeWidth={1.6} />
        </button>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          accept=".csv,.tsv,.txt,.pdf,image/*"
          onChange={(e) => { setFiles((f) => [...f, ...Array.from(e.target.files ?? [])]); e.target.value = '' }}
        />
        <textarea
          id={id}
          ref={ta}
          rows={1}
          value={value}
          placeholder={listening ? 'Listening…' : placeholder}
          aria-label="Message Kash"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
          }}
        />
        {(mic.supported || level.supported) && (
          <button type="button" className={`cbox-icon ${listening ? 'on' : ''}`} aria-label={listening ? 'Stop listening' : 'Speak to Kash'} aria-pressed={listening} title={listening ? 'Stop listening' : mic.supported ? 'Speak to Kash' : 'Speak (this browser can’t transcribe, so it only listens)'} onClick={toggleMic}>
            <Mic size={17} strokeWidth={1.6} />
          </button>
        )}
        {busy ? (
          <button type="button" className="cbox-send ready" onClick={onStop} title="Stop" aria-label="Stop"><Square size={11} /></button>
        ) : (
          <button type="submit" className={`cbox-send ${ready ? 'ready' : ''}`} disabled={!ready} title="Send" aria-label="Send"><ArrowUp size={16} /></button>
        )}
      </div>
    </form>
    </VoiceBeam>
  )
}

/**
 * While Kash works, the glow gathers into one beam that sweeps the box's width
 * (the processing state), easing in and out instead of snapping.
 */
function useThinkingMotion(busy: boolean) {
  const on = useRef(busy)
  on.current = busy
  const st = useRef({ g: 0, last: 0 })
  const fn = useRef(() => {
    const now = performance.now()
    const s = st.current
    const dt = s.last ? Math.min(0.1, (now - s.last) / 1000) : 0
    s.last = now
    s.g += ((on.current ? 1 : 0) - s.g) * Math.min(1, dt * 4)
    if (s.g < 0.002) return null
    const t = now / 1000
    return { gather: s.g, offset: Math.sin(t * 1.7) * 0.95, stretch: Math.abs(Math.cos(t * 1.7)) * 0.45, heldLevel: 0.7, cornerFollow: 0.6 }
  })
  return fn.current
}
