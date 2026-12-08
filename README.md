# Kashalo

Finance and budgeting on steroids. Kashalo shows your whole finance model in one place: every account, where it lives and what it's for, what you spend, and the money your accounts borrow from each other. It tells you exactly what to send where to balance things again, and an assistant called **Kash** is built into every screen.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

Other scripts: `npm test` (unit tests), `npm run typecheck`, `npm run build` (static build in `dist/`).

The app opens with realistic sample data so you can click around. Swap it out any time in **Settings → Your data** (start fresh, or export/import a JSON backup). Everything is saved locally in the browser.

## What's in it

| Page | What it does |
|---|---|
| **New** | Kash full screen: one prompt box, suggested tasks, and the conversation. **Dock** tucks the same chat into the side panel so it follows you around the app. |
| **Home** | *Overview*: net worth chart with time ranges, assets and liabilities by account, a calendar of this month's spending, recent transactions, what's left to balance, spending pace against last month and a category breakdown. *Reports*: monthly cash flow (income, spending, net) with totals. |
| **Accounts** | One card per account: where it's held, what it's for, balance, optional target, what it owes or is owed. Plus a "who owes whom" grid. |
| **Ledger** | A spreadsheet of spending & income, loans between accounts, and repayments. Edit cells inline, filter, export CSV. |
| **Balance** | The balancing scale, an end-of-day review of open to-dos, and exact transfers to make, either pair by pair or the fewest transfers overall. "Mark sent" records the repayment and closes the loans it covers (partial amounts pay oldest first). |
| **Shared note** | Jot money moves in plain text (`Bills -> Everyday 120 for groceries`). Kash reads each line live and turns it into a to-do. |
| **Statements** | Drop a CSV export (or paste lines). Kash flags transfers to/from your own accounts that were never recorded, and costs paid by the wrong account (e.g. Netflix paid from Everyday when Bills is meant to pay subscriptions), then proposes the loan to record. |
| **Settings** | Pick the AI model, currency, theme, and manage your data. Opened from your account menu at the bottom of the sidebar. |

The sidebar also lists **Recents**, your latest chats with Kash (each opens full screen), and your **account**: first name, last name and email, with Settings, Edit profile and light/dark inside. Home greets you by first name, has a search bar (accounts, transactions, pages; Enter with no match asks Kash) and a notifications bell (loans to balance, new shared-note lines, statement flags).

### Guest first, accounts when you want them

You land straight in the app as a guest; everything is saved in this browser. When you've done something worth keeping (say, logged your first income) Kashalo quietly offers to save it. Nothing blocks you.

Signing in opens a split screen: the form on the left, a calm preview on the right. There's Log in, Sign up (name, email, password, plus Google and Apple buttons), Verify email (6-digit code), and Forgot → Reset password. After signing up, three quick steps: what you'll use Kashalo for, your main currency, and a plan.

**This is a working mock, not real sign-in.** `src/lib/auth.ts` defines one `AuthService` interface; `LocalAuthService` implements it in the browser (`kashalo:auth:v1`). Passwords are never stored, only a salted SHA-256 hash, and since no email goes out the code is shown on screen. Google and Apple make a placeholder account. **Real auth needs a server**: one that stores password hashes properly (argon2/bcrypt), sends the codes by email, handles Google/Apple OAuth, and keeps each person's data under their account so it follows them across devices. Swap the `auth` export for a server-backed class with the same interface and the screens keep working.

### Currencies

Amounts are recorded in your main currency (Settings). The account menu's **Show amounts in** switch (USD, NGN, EUR, GBP) converts what you see everywhere, using rates you can edit in Settings. Forms still take amounts in the main currency.

### Loans between accounts

A *loan* is any time one account helps another:

- **Money moved**: Emergency Fund sent Everyday 240 for a vet bill. Everyday owes it back.
- **Covered a cost**: Bills paid an Amazon order that belongs to Everyday. Everyday owes Bills.

Loans stay open until you send the money back, then they're balanced. Undo (⌘Z or the toast) is available for every change.

### Shared-note syntax

```
Savings -> Everyday 50 for lunch            money moved; Everyday owes Savings
Everyday borrowed 60 from Travel            same thing, said differently
Bills paid 18.99 for Everyday (Amazon)      one account covered another's cost
Sent 120 Everyday -> Bills                  a repayment; closes the loan
2026-12-04 ...  or  12/4 ...                backdate a line
# comment                                   ignored
```

Account names, statement nicknames and last-4 digits (set per account) are all recognised.

## Kash, the assistant

Kash has two views that share one conversation: **New** (⌘K) is full screen, and the docked side panel (⌘J to show or hide) sits next to any page. Dock or expand at any time and the chat, and anything you were typing, comes with you. While full screen, Kash offers a button to open a page instead of jumping away from the chat. It reads your live numbers through tools and can act for you: record loans, mark transfers sent, add transactions, import the note, review a statement, suggest transfers and open pages. Changes it makes show up in the chat with an **Undo** button.

Choose the model in **Settings → Assistant**:

| Provider | Setup |
|---|---|
| **Kash Local** (default) | Offline, no key. Understands short commands like "what do I need to send?" or "sent 120 from Everyday to Bills". |
| **Claude** | Paste an Anthropic API key from console.anthropic.com. Defaults to Claude Opus 5.5; Sonnet 5.5 and Haiku 5.5 are in the menu. |
| **Hugging Face** | Paste a Hugging Face access token with "Make calls to Inference Providers". Any chat model on the Hub (default `meta-llama/Llama-3.3-70B-Instruct`). |
| **Local model** | Any OpenAI-compatible server on your machine, e.g. Ollama (`http://localhost:11434/v1`) or LM Studio. For Ollama in the browser, start it with `OLLAMA_ORIGINS=http://localhost:5173`. |

API keys are stored only in your browser's local storage. They are never written to the repo, and Kashalo has no server of its own: requests go straight from your machine to the provider you picked. In dev, Hugging Face calls go through the Vite proxy (`/hf`) to avoid CORS.

## Project layout

```
src/
  lib/        data model, store (zustand + localStorage), balancing maths, note parser, statement reader, sample data
  ai/         tool definitions, provider adapters (Claude, OpenAI-compatible), offline agent, chat state
  components/ app shell, assistant panel, charts, shared UI
  pages/      one file per page
```

## Toward a Mac app

The app is a plain Vite + React + TypeScript SPA with no server, built with relative asset paths (`base: './'`), so it drops into a desktop shell as is. The planned route is **Tauri 2** (small, native WebKit on macOS):

1. `npm i -D @tauri-apps/cli && npx tauri init` (dev URL `http://localhost:5173`, dist `../dist`).
2. Move API keys from localStorage to the macOS Keychain (e.g. a Tauri keyring plugin).
3. Replace the dev-only `/hf` proxy with Tauri's HTTP plugin so provider calls skip CORS.
4. Optional: watch a real note file (iCloud Drive / Apple Notes export) so the shared note syncs from your phone.

## Roadmap ideas

- PDF statements (text extraction) and smarter matching across several statements at once.
- Recurring rules (e.g. "Bills tops itself up from Everyday on the 3rd").
- Multi-currency accounts with FX.
- Streaming replies and a confirm-before-acting mode for Kash.
