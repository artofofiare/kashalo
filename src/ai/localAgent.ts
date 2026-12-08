import type { AgentHooks, AgentResult, ActionRecord } from './providers'
import { labelOf, noteOptions, useStore } from '../lib/store'
import { fxPrefixes, parseNoteLine } from '../lib/noteParser'
import { findAccount } from '../lib/finance'
import { money, parseAmount, parseMoney, rateBetween } from '../lib/format'
import { readLimitsAndGoals } from '../lib/goals'

type Exec = (name: string, input: Record<string, unknown>, hooks: AgentHooks, actions: ActionRecord[]) => { content: string; isError: boolean }

const HELP = `I’m Kash, running in local mode (no AI model connected), so I understand short commands like:
• “$500 came into Everyday from Northwind” (splits it by your plan)
• “What’s left to send?” · “Recommend a plan”
• “What do I need to send?”
• “Emergency Fund lent Everyday 50 for lunch”
• “Sent 120 from Everyday to Bills”
• “Import the note” · “Check the statement”
• “How much did I spend this month?” · “Net worth”

Connect Claude or a Hugging Face model in Settings → Assistant and I can handle anything in plain language.`

/**
 * A small rule-based assistant so the chat works with no API key. It uses the same tools as the
 * AI models, so its actions look and undo exactly the same way.
 */
export async function runLocalAgent(text: string, hooks: AgentHooks, exec: Exec): Promise<AgentResult> {
  const q = text.trim().toLowerCase()
  const actions: ActionRecord[] = []
  const call = (name: string, input: Record<string, unknown> = {}) => {
    const r = exec(name, input, hooks, actions)
    if (r.isError) throw new Error(r.content)
    return JSON.parse(r.content)
  }
  await new Promise((r) => setTimeout(r, 250))
  const s = useStore.getState()

  try {
    if (!q || /^(help|hi|hello|hey|what can you do)/.test(q)) return { text: HELP, actions }

    // A pasted bank alert (SMS or email): read it into the review list, never straight to the ledger.
    if (/(debit|credit)\s*alert|\b(amt|acct|a\/c)\s*[:=]|\b(was|been|has been) (debited|credited)\b|\byou(?:'ve| have)? spent\b/i.test(text) && parseMoney(text, s.currency)) {
      const r = call('read_bank_alerts', { text }) as { new_to_review: number; waiting: number; unmatched_account: number }
      if (!r.new_to_review) return { text: 'I’ve seen that one already, or couldn’t find an amount in it.', actions, navigateTo: 'bank' }
      return { text: `Read ${r.new_to_review} transaction${r.new_to_review === 1 ? '' : 's'} from that. They’re waiting on Connect bank for a yes${r.unmatched_account ? `; ${r.unmatched_account} need${r.unmatched_account === 1 ? 's' : ''} an account picked` : ''}.`, actions, navigateTo: 'bank' }
    }
    if (/\bbank (password|login|pin)\b|\bpassword safe\b/.test(q)) {
      return { text: 'I never ask for bank passwords or PINs, and I don’t sign in to bank apps. For now I read the alerts your bank already sends you: paste or forward them and I add them for review. Read-only bank links (Mono, Plaid) come later, through your bank’s own consent screen.', actions }
    }
    if (/\b(bank alerts?|alerts work|waiting for review|to review)\b/.test(q)) {
      const r = call('bank_review') as { description: string; amount: number; account: string | null; looks_like_duplicate: boolean }[]
      const how = 'Paste the debit or credit alerts your bank sends by SMS or email, here or on Connect bank. I read the amount, date, payee and account on this device, and they wait for your yes before reaching the ledger.'
      if (!r.length) return { text: `Nothing waiting. ${how}`, actions, navigateTo: 'bank' }
      return { text: `${r.length} waiting for review:\n${r.slice(0, 6).map((x) => `• ${x.description}: ${money(x.amount, { sign: true })}${x.account ? ` · ${x.account}` : ' · needs an account'}${x.looks_like_duplicate ? ' · maybe already in ledger' : ''}`).join('\n')}`, actions, navigateTo: 'bank' }
    }

    // Income plan: "$500 came into Everyday", "received 2,000 in Bills"
    const income = q.match(/^(?:i\s+)?(?:got|received|income(?: of)?)?\s*(.+?)\s+(?:came into|landed in|arrived in|hit|into|in)\s+(.+?)[.!]?$/)
    if (income && parseAmount(income[1]) && /\b(came|landed|arrived|hit|got|received|income|salary|paid me)\b/.test(q)) {
      const fromM = income[2].match(/^(.+?)\s+from\s+(.+)$/)
      const accName = (fromM ? fromM[1] : income[2]).replace(/\s+(today|yesterday)$/, '')
      const from = fromM?.[2].replace(/\s+(today|yesterday)$/, '')
      const acc = findAccount(s.accounts, accName, s.plan)
      if (!acc) return { text: `Which account did it come into? I don’t know “${accName}”.`, actions }
      if (!s.plan) return { text: 'Pick a plan first, then I can split income for you.', actions, navigateTo: 'plan' }
      const amt = income[1].trim()
      // Any marked currency ("₦50k", "£20", "50 usd") is converted to the main currency at today's rate.
      const written = parseMoney(amt, s.currency)
      const legacy = !written?.currency && s.fx && fxPrefixes(s.fx).some((p) => amt.toUpperCase().startsWith(p.toUpperCase()) || amt.toUpperCase().endsWith(p.toUpperCase()))
      const foreign = written?.currency && written.currency !== s.currency
        ? { currency: written.currency, rate: rateBetween(s.rates, s.currency, written.currency) }
        : legacy ? { currency: s.fx!.currency, rate: s.fx!.rate } : null
      const r = call('log_income', { amount: written?.amount ?? parseAmount(amt), account: acc.name, from, ...(foreign ?? {}) }) as {
        amount: number
        shares: { bucket: string; amount: number; status: string; send_to: string; send_now: number; netted_against_loans: number }[]
      }
      const lines = r.shares.map((x) =>
        x.status === 'kept'
          ? `• ${x.bucket}: ${money(x.amount)} stays in ${labelOf(s, acc.id)}`
          : `• ${x.bucket}: send ${money(x.send_now)} to ${x.send_to}${x.netted_against_loans ? ` (${x.netted_against_loans > 0 ? 'less' : 'plus'} ${money(Math.abs(x.netted_against_loans))} for loans)` : ''}`,
      )
      return { text: `Logged ${money(r.amount)} into ${labelOf(s, acc.id)} and split it:\n${lines.join('\n')}\n\nMark each one sent on the Plan page.`, actions, navigateTo: 'plan' }
    }

    if (/\b(plan|percent|split|budget)\b/.test(q) && /\b(recommend|suggest|make|create|build|new|choose|pick|help)\b/.test(q)) {
      useStore.getState().setPlanSetup(/\b(recommend|suggest|help)\b/.test(q) ? 'kash' : 'choose')
      return { text: 'Opened the plan setup. Answer four quick questions and I’ll suggest the percentages, or pick a preset.', actions, navigateTo: 'plan' }
    }

    if (s.plan && /\b(left to send|still (?:need )?to send|to send|unsent|shares?)\b/.test(q) && !/\bfrom\b/.test(q)) {
      const r = call('get_plan') as { to_send: { kind: string; bucket?: string; from: string; to: string; send_now: number }[] }
      if (!r.to_send.length) return { text: 'Nothing left to send. Every share and loan is in place.', actions }
      return { text: `Still to send:\n${r.to_send.map((x) => `• ${money(x.send_now)} from ${x.from} to ${x.to} (${x.bucket ? `${x.bucket} share` : 'loan payback'})`).join('\n')}`, actions, navigateTo: 'plan' }
    }

    // "sent 120 from Everyday to Bills" / "paid back 50 Everyday -> Savings"
    if (/\b(sent|repaid|paid back|returned|transferred)\b/.test(q)) {
      const entry = parseNoteLine(text, s.accounts, noteOptions(s))
      if (entry && entry.kind === 'repayment') {
        const from = s.accounts.find((a) => a.id === entry.fromId)!.name
        const to = s.accounts.find((a) => a.id === entry.toId)!.name
        const r = call('mark_transfer_sent', { from, to, amount: entry.amount })
        return { text: `Got it — ${money(entry.amount)} from ${from} to ${to} is recorded. ${r.still_open ? `${r.still_open} loan${r.still_open === 1 ? '' : 's'} still open.` : 'Everything is balanced. 🎉'}`, actions }
      }
    }

    if (/\b(owe|send|balance|settle|square|transfer|what do i need)\b/.test(q) && !/\b(lent|borrowed|took|covered)\b/.test(q)) {
      const r = call('suggest_transfers', { mode: /simpl|fewest|minimum/.test(q) ? 'simplified' : 'pairwise' })
      if (!r.transfers.length) return { text: 'Everything is balanced. No transfers needed.', actions, navigateTo: 'balance' }
      const lines = r.transfers.map((t: { send_from: string; send_to: string; amount: number }) => `• Send ${money(t.amount)} from ${t.send_from} → ${t.send_to}`)
      return { text: `To balance everything:\n${lines.join('\n')}\n\nTell me when you’ve sent one, e.g. “sent ${money(r.transfers[0].amount)} from ${r.transfers[0].send_from} to ${r.transfers[0].send_to}”.`, actions, navigateTo: 'balance' }
    }

    if (/\bnote\b/.test(q)) {
      if (/\b(import|add|process|sync|turn|queue)\b/.test(q)) {
        const r = call('import_note')
        return { text: r.loans + r.repayments + (r.inflows ?? 0) ? `Queued ${r.loans + r.repayments + (r.inflows ?? 0)} line${r.loans + r.repayments + (r.inflows ?? 0) === 1 ? '' : 's'} on Balance${r.inflows ? ` (${r.inflows} money in)` : ''}. Nothing moves until you mark them sent or received.` : 'Your note has nothing new for me.', actions, navigateTo: 'balance' }
      }
      const r = call('read_shared_note') as { status: string; line: string }[]
      const fresh = r.filter((x) => x.status === 'new')
      return { text: fresh.length ? `${fresh.length} new line${fresh.length === 1 ? '' : 's'} in your note:\n${fresh.map((x) => `• ${x.line}`).join('\n')}\n\nSay “queue the note” to put them on Balance.` : 'Nothing new in the note.', actions, navigateTo: 'note' }
    }

    if (/\bstatement\b/.test(q)) {
      const r = call('analyze_statement')
      if (r.error) return { text: 'No statement is loaded yet. Drop a CSV on the Statements page and I’ll look through it.', actions, navigateTo: 'statements' }
      const pending = r.needs_balancing.filter((x: { status: string }) => x.status === 'pending')
      return { text: pending.length ? `I found ${pending.length} line${pending.length === 1 ? '' : 's'} on the ${r.account} statement that need balancing:\n${pending.map((x: { description: string; amount: number; issue: string }) => `• ${x.description} (${money(x.amount)}) — ${x.issue}`).join('\n')}` : `The ${r.account} statement looks balanced.`, actions, navigateTo: 'statements' }
    }

    // Limits and goals in plain words: "limit food to 150k a month", "goal laptop 1.2m by June"
    if (/\b(limit|cap|budget|goal|save up|save for|saving for)\b/.test(q) && parseMoney(text, s.currency)) {
      const found = readLimitsAndGoals(/\b(month|monthly)\b/.test(q) || /\bgoal|save/.test(q) ? text : `${text} a month`, s.currency, s.rates)
      const done: string[] = []
      for (const l of found.limits) { call('set_spending_limit', { category: l.category, amount: l.amount }); done.push(`${l.category} limit: ${money(l.amount)} a month`) }
      // A goal with no bucket named goes to the savings-type bucket, so progress shows straight away.
      const saveBucket = s.plan?.buckets.find((b) => /sav|goal|growth|stab/i.test(b.name))?.name
      for (const g of found.goals) { call('set_savings_goal', { name: g.name, target: g.target, date: g.date, ...(saveBucket ? { bucket: saveBucket } : {}) }); done.push(`Goal “${g.name}”: ${money(g.target)} by ${g.date}${saveBucket ? `, saved in ${saveBucket}` : ''}`) }
      if (done.length) return { text: `Done.\n${done.map((d) => `• ${d}`).join('\n')}${found.limits.length ? '\n\nYou’ll get a heads-up at 80% and 100%.' : ''}`, actions, navigateTo: 'plan' }
      return { text: 'Tell me the category and amount, like “limit Food to 150k a month”, or a goal like “save 1.2m for a laptop by June”.', actions }
    }

    // Proactive read: "how was my week", "forecast", "cash in 30 days", "anything unusual"
    if (!parseAmount(q) && /(\bmy week\b|\bthis week\b|\bweekly\b|\bforecast\b|\bnext 30 days\b|\bnext month\b|\bin 30 days\b|\bunusual\b|\bwatch out\b|\brun out\b|\bwill i (have|be ok)\b)/.test(q)) {
      const r = call('get_insights') as { this_week: string[]; unusual_spending: { category: string; percent_up: number }[]; forecast_30_days: { today: number; in_30_days: number; lowest: number; lowest_on: string; income_expected: number; bills_due: number; daily_spend: number } }
      const f = r.forecast_30_days
      const wantsForecast = /forecast|30 days|next month|run out|will i/.test(q)
      const fc = `In 30 days you should have about ${money(f.in_30_days, { cents: false })} (today ${money(f.today, { cents: false })}): ${money(f.income_expected, { cents: false })} coming in, ${money(f.bills_due, { cents: false })} in bills and about ${money(f.daily_spend, { cents: false })} a day on the rest.${f.lowest < 0 ? ` Careful: it dips below zero around ${f.lowest_on}.` : f.lowest < f.today * 0.5 ? ` Lowest point is ${money(f.lowest, { cents: false })} on ${f.lowest_on}.` : ''}`
      const unusual = r.unusual_spending.length ? `\n\nRunning high: ${r.unusual_spending.slice(0, 3).map((u) => `${u.category} +${u.percent_up}%`).join(', ')} vs your usual.` : ''
      if (wantsForecast) return { text: fc + unusual, actions, navigateTo: 'overview' }
      const week = r.this_week.length ? r.this_week.map((x) => `• ${x}`).join('\n') : 'A quiet week, nothing logged yet.'
      return { text: `Your week:\n${week}\n\n${fc}`, actions, navigateTo: 'overview' }
    }

    if (!parseAmount(q) && /(\bsubscriptions?\b|\bdue\b|\bmy bills\b|\bbills (are|due|this|coming|cost)|\bupcoming\b)/.test(q)) {
      const r = call('list_bills') as { monthly_total: number; due_this_week: string[]; bills: { name: string; amount: number; next_due: string }[]; spotted_not_added: { name: string }[] }
      if (!r.bills.length) return { text: r.spotted_not_added.length ? `No bills added yet, but I spotted ${r.spotted_not_added.length} repeats: ${r.spotted_not_added.slice(0, 4).map((x) => x.name).join(', ')}. Add them on the Bills page.` : 'No bills yet. Add them on the Bills page and I’ll remind you before each one.', actions, navigateTo: 'bills' }
      const soon = r.bills.filter((b) => r.due_this_week.includes(b.name))
      return { text: `Your bills come to ${money(r.monthly_total)} a month.${soon.length ? `\nDue this week:\n${soon.map((b) => `• ${b.name}: ${money(b.amount)} on ${b.next_due}`).join('\n')}` : ' Nothing is due this week.'}`, actions, navigateTo: 'bills' }
    }

    if (/\b(spend|spent|spending)\b/.test(q)) {
      const r = call('spending_summary')
      const total = r.by_category.reduce((x: number, c: { total: number }) => x + c.total, 0)
      const top = r.by_category.slice(0, 4).map((c: { category: string; total: number }) => `• ${c.category}: ${money(c.total)}`)
      return { text: `This month you’ve spent ${money(total)}.\n${top.join('\n')}`, actions }
    }

    if (/\b(net worth|overview|how am i doing|total)\b/.test(q)) {
      const r = call('get_overview')
      return { text: `Net worth is ${money(r.net_worth)}. ${r.open_loans} open loan${r.open_loans === 1 ? '' : 's'} worth ${money(r.open_loan_total)} still need balancing.`, actions }
    }

    if ((/\b(lent|borrowed|took|covered|paid|loan|from)\b/.test(q) || /->|→/.test(q)) && parseAmount(q)) {
      const entry = parseNoteLine(text, s.accounts, noteOptions(s))
      if (entry && entry.kind === 'loan') {
        const lender = s.accounts.find((a) => a.id === entry.lenderId)!.name
        const borrower = s.accounts.find((a) => a.id === entry.borrowerId)!.name
        call('record_loan', { lender, borrower, amount: entry.amount, reason: entry.reason, date: entry.date, mode: entry.mode })
        return { text: `Recorded. ${labelOf(s, entry.borrowerId)} owes ${labelOf(s, entry.lenderId)} ${money(entry.amount)} for “${entry.reason}”. It’s on your balancing list.`, actions }
      }
      if (entry?.kind === 'unclear') return { text: `I couldn’t read that one: ${entry.why.toLowerCase()}. Try “Bills → Everyday 50 for lunch”, using your account names.`, actions }
    }

    const acc = findAccount(s.accounts, q.replace(/^(show|open|what is|what's)\s+/, '').replace(/\?$/, ''), s.plan)
    if (acc) {
      const r = call('list_accounts') as { name: string; balance: number; owed_to_it: number; it_owes: number; held_at: string; purpose: string }[]
      const a = r.find((x) => x.name === acc.name)!
      return { text: `${labelOf(s, acc.id)} at ${a.held_at}: ${money(a.balance)}. ${a.purpose}${a.it_owes ? ` It owes ${money(a.it_owes)}.` : ''}${a.owed_to_it ? ` It’s owed ${money(a.owed_to_it)}.` : ''}`, actions }
    }

    const pages: [RegExp, string][] = [[/\bplan\b/, 'plan'], [/account/, 'accounts'], [/ledger|spreadsheet|sheet/, 'ledger'], [/setting/, 'settings'], [/dashboard|home|overview/, 'overview']]
    for (const [re, page] of pages) if (re.test(q)) return { text: `Opened ${page}.`, actions, navigateTo: page }

    return { text: `I didn’t catch that in local mode.\n\n${HELP}`, actions }
  } catch (e) {
    return { text: e instanceof Error ? e.message : String(e), actions }
  }
}
