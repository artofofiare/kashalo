import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export interface MailConfig {
  /** Resend API key (resend.com). Empty: emails are printed in the terminal instead of sent. */
  resendKey: string
  /** e.g. "Kashalo <codes@yourdomain.com>". Resend's test sender works without a domain, to your own address only. */
  from: string
  /** Where unsent emails are logged when there is no key. */
  outbox: string
  /** Tests: receive emails instead of printing them. */
  capture?: (m: Mail) => void
}
export interface Mail { to: string; subject: string; text: string; code?: string }

export async function sendMail(cfg: MailConfig, m: Mail) {
  if (cfg.capture) return cfg.capture(m)
  if (!cfg.resendKey) {
    const line = `[${new Date().toISOString()}] To ${m.to} · ${m.subject}`
    console.log(`\n  ✉  Kashalo email (not sent: add RESEND_API_KEY to .env to send real email)\n     To:   ${m.to}\n     Code: ${m.code ?? '-'}\n`)
    mkdirSync(dirname(cfg.outbox), { recursive: true })
    appendFileSync(cfg.outbox, `${line}\n${m.text}\n\n`)
    return
  }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.resendKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: cfg.from || 'Kashalo <onboarding@resend.dev>', to: [m.to], subject: m.subject, text: m.text }),
  })
  if (!r.ok) {
    console.error('[kashalo mail] Resend refused the email:', r.status, await r.text().catch(() => ''))
    throw Object.assign(new Error('Couldn’t send the email. Try again in a moment.'), { status: 502 })
  }
}
