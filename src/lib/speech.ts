import { useEffect, useRef, useState } from 'react'

type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
  start: () => void
  stop: () => void
}

export const SpeechAPI: (new () => Recognition) | undefined =
  typeof window === 'undefined' ? undefined : ((window as never as Record<string, unknown>).SpeechRecognition ?? (window as never as Record<string, unknown>).webkitSpeechRecognition) as never

/** Dictation into the box with the browser's speech recognition. Not offered where the browser lacks it. */
export function useDictation(value: string, onChange: (v: string) => void) {
  const [on, setOn] = useState(false)
  const rec = useRef<Recognition | null>(null)
  const base = useRef('')
  const latest = useRef(onChange)
  latest.current = onChange
  useEffect(() => () => rec.current?.stop(), [])
  const toggle = () => {
    if (!SpeechAPI) return
    if (on) { rec.current?.stop(); return }
    const r = new SpeechAPI()
    r.lang = navigator.language || 'en-US'
    r.continuous = true
    r.interimResults = true
    base.current = value ? value.replace(/\s*$/, ' ') : ''
    let finals = ''
    r.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript
        if (e.results[i].isFinal) finals += t
        else interim += t
      }
      latest.current((base.current + finals + interim).replace(/\s+/g, ' ').trimStart())
    }
    r.onend = () => { setOn(false); rec.current = null }
    r.onerror = () => { setOn(false); rec.current = null }
    rec.current = r
    r.start()
    setOn(true)
  }
  return { supported: !!SpeechAPI, on, toggle }
}


/** Dictates one voice note; when the person stops, hands the transcript over. */
export function useVoiceNote(onDone: (text: string) => void) {
  const [text, setText] = useState('')
  const latest = useRef('')
  latest.current = text
  const done = useRef(onDone)
  done.current = onDone
  const d = useDictation('', setText)
  const was = useRef(false)
  useEffect(() => {
    if (was.current && !d.on) {
      const t = latest.current.trim()
      if (t) done.current(t)
      setText('')
    }
    was.current = d.on
  }, [d.on])
  return { supported: d.supported, on: d.on, toggle: d.toggle, text }
}
