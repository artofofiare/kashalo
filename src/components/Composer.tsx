import { useEffect, useRef, useState } from 'react'
import { ArrowUp, FileText, Mic, Paperclip, Plus, Square, X } from 'lucide-react'
import { describeFile, formatSize } from '../lib/attachments'
import { useDictation } from '../lib/speech'
import { BorderBeam } from 'border-beam'
import { VoiceBeam, useMicrophone } from 'voice-glow'
import { useDark } from './motion'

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
  // A second, silent tap on the microphone feeds the glow along the bottom edge while dictating.
  const voice = useMicrophone()
  const dark = useDark()
  useEffect(() => {
    if (mic.on) void voice.start()
    else voice.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mic.on])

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
    if (mic.on) mic.toggle()
    onSend(value, files)
    setFiles([])
  }

  return (
    <BorderBeam className="k-beam" active={!!busy} size="md" colorVariant="ocean" theme={dark ? 'dark' : 'light'} strength={dark ? 0.85 : 0.7} duration={2.4}>
    <VoiceBeam className="k-beam" stream={voice.stream} active={mic.on} type="default" colorVariant="ocean" theme={dark ? 'dark' : 'light'} strength={0.9}>
    <form
      className={`cbox ${className} ${mic.on ? 'listening' : ''}`}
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
          placeholder={mic.on ? 'Listening…' : placeholder}
          aria-label="Message Kash"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
          }}
        />
        {mic.supported && (
          <button type="button" className={`cbox-icon ${mic.on ? 'on' : ''}`} aria-label={mic.on ? 'Stop dictation' : 'Dictate'} aria-pressed={mic.on} title={mic.on ? 'Stop dictation' : 'Dictate'} onClick={mic.toggle}>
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
    </BorderBeam>
  )
}
