import { useEffect } from 'react'
import { useStore } from './store'
import { toRemind, dueLabel } from './bills'
import { money, monthKey, todayISO } from './format'
import { limitStatus } from './goals'
import { unusualSpending } from './insights'

/**
 * Bill reminders. In the app they show in the notification bell and the Bills page. When the person
 * allows it, a system notification also goes out once a day per bill, a few days before it's due.
 * Uses the web Notification API, which the browser and the desktop webview both provide.
 */
export function sendDueReminders() {
  const s = useStore.getState()
  if (!s.billReminders || typeof Notification === 'undefined' || Notification.permission !== 'granted') return 0
  let sent = 0
  for (const { bill, due } of toRemind(s.bills)) {
    const key = `bill:${bill.id}:${due}`
    if (s.notified[key]) continue
    try {
      new Notification(`${bill.name} · ${money(bill.amount)}`, { body: `${dueLabel(due).text}. Make sure it's covered.`, tag: key })
      s.markNotified(key)
      sent++
    } catch {
      /* some webviews only allow notifications from a service worker; the in-app reminder still shows */
    }
  }
  // Spending limits: once at 80% and once at 100%, each month.
  for (const l of s.limits) {
    const st = limitStatus(l, s.transactions, s.plan)
    if (st.level === 'ok') continue
    const key = `limit:${l.id}:${monthKey(todayISO())}:${st.level}`
    if (s.notified[key]) continue
    try {
      new Notification(st.level === 'over' ? `${l.category} is over its limit` : `${l.category} is at ${Math.round(st.pct)}% of its limit`, { body: `${money(st.spent)} of ${money(l.amount)} this month.`, tag: key })
      s.markNotified(key)
      sent++
    } catch {
      /* in-app alert still shows */
    }
  }
  // Unusual spending: once per category per month.
  for (const u of unusualSpending(s.transactions)) {
    const key = `unusual:${u.category}:${monthKey(todayISO())}`
    if (s.notified[key]) continue
    try {
      new Notification(`${u.category} +${Math.round(u.change)}% vs usual`, { body: `${money(u.thisMonth)} so far this month, against about ${money(u.usual)} by now.`, tag: key })
      s.markNotified(key)
      sent++
    } catch {
      /* in-app alert still shows */
    }
  }
  return sent
}

export function useReminders() {
  useEffect(() => {
    const run = () => sendDueReminders()
    const t0 = setTimeout(run, 3000)
    const t = setInterval(run, 30 * 60 * 1000)
    return () => { clearTimeout(t0); clearInterval(t) }
  }, [])
}
