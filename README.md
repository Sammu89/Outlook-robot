# Outlook Robot

Local Node.js + Playwright automation for Outlook Web that reuses a manually authenticated Outlook session, opens mailbox folders, reads visible emails from the Outlook DOM, and prepares reply-all drafts without sending them automatically.

This project is designed for local use on a real user machine. It is not designed for CI, headless-only execution, or automatic Microsoft login.

## What it does

- Reuses your existing Outlook Web session
- Opens Outlook in headed Chromium
- Reuses the same browser window in persistent mode
- Navigates to a folder by name, including custom folders
- Opens visible emails from that folder
- Triggers either `Répondre` or `Répondre à tous`
- Can create a brand-new message from the main Outlook page
- Extracts:
  - subject
  - sender
  - recipients (`To` and `Cc`)
  - visible message body
- Supports dry-run and draft creation modes
- Stores structured JSON audit results and screenshots

## Conversation chronology

The robot can now parse a full visible Outlook conversation thread instead of treating the reading pane as a single text blob.

How it works:

1. It reads the active thread from `#ConversationReadingPaneContainer`
2. It finds Outlook message blocks inside the thread
3. It extracts per-message fields:
   - author
   - timestamp
   - recipients when available
   - visible body text
4. It deduplicates repeated Outlook DOM blocks
5. It reconstructs the real message sequence in chronological order

Why this matters:

- Outlook often renders duplicate message blocks in the DOM
- simple thread scraping is not enough to know whether Samuel replied
- chronology parsing is required to decide whether a conversation is still pending

Current practical result:

- the robot can identify unique messages in a visible thread
- it can distinguish messages from `Samuel LECA` from messages sent by others
- it can reason about whether a thread already contains a reply from Samuel

Relevant code:

- `src/outlook/conversation-parser.ts`
- `src/outlook/parser.ts`
- `src/outlook/navigation.ts`

## Multi-message tasks

When a task depends on understanding several emails before deciding what to write, the safer pattern is:

1. Open and scrape all relevant messages first
2. Save the extracted data to structured JSON
3. Review or process that JSON as the working dataset
4. Only then generate the final draft or reply

This is better than drafting message-by-message because the robot gets the full picture before it writes anything. It reduces partial reasoning, avoids acting on incomplete context, and makes the final email easier to audit.

## Current status

Verified live against a French Outlook Web tenant:

- folder navigation works
- custom folder navigation works, including `Nouveau Ortho`
- email row opening works
- parsing of subject, sender, recipients, and message body works on the tested flow
- browser session reuse works through a persistent Chromium profile and DevTools port attachment

This is still an MVP. Outlook UI changes, tenant differences, and mailbox virtualization can still require selector adjustments.

## Repository layout

```text
.
├── .env.example
├── .gitignore
├── README.md
├── package.json
├── package-lock.json
├── tsconfig.json
├── src/
│   ├── ai/
│   ├── commands/
│   ├── outlook/
│   ├── browser-control.ts
│   ├── config.ts
│   ├── index.ts
│   ├── logger.ts
│   ├── session.ts
│   └── types.ts
├── output/
│   ├── logs/
│   ├── results/
│   └── screenshots/
├── state/
├── user-data/
└── vendor/
    └── outlookjs/
```

## Prerequisites

- Node.js 20+ recommended
- npm
- A local desktop session where Chromium can open visibly
- A Microsoft / Outlook Web account that you log into manually

## Install

Install dependencies:

```bash
npm install
```

Install Playwright Chromium:

```bash
npx playwright install chromium
```

If your Linux environment needs browser dependencies:

```bash
npx playwright install --with-deps chromium
```

Create your local config:

```bash
cp .env.example .env
```

## First-time session setup

Run:

```bash
npm run setup:session
```

What happens:

1. Chromium opens in headed mode using `./user-data`
2. You log in manually to Outlook Web
3. The script waits for the mailbox UI
4. It stores a fallback storage state in `./state/outlook-storage.json`
5. The browser stays open by default

Important:

- There is no automatic login
- The project expects a real user to authenticate manually once
- Persistent mode is the default and the recommended mode

## Running the robot

Dry-run a custom folder:

```bash
npm run dry-run -- --folder="Nouveau Ortho" --query="ortho" --limit=5
```

Dry-run Sent Items:

```bash
npm run dry-run -- --folder=sentitems --query="accounts payable" --days=30
```

Task mode with natural language:

```bash
npm run task -- --instruction="Go to Nouveau Ortho, find emails about ortho from the last 30 days, and draft a reply-all saying I will review this."
```

Task mode with explicit flags:

```bash
npm run task -- --folder="Nouveau Ortho" --query="ortho" --days=30 --draftReply="I will review this and get back to you."
```

Reply only instead of reply-all:

```bash
npm run task -- --folder="Nouveau Ortho" --query="ortho" --replyMode=reply --draftReply="Merci, je vous réponds rapidement."
```

Inspect the currently opened email:

```bash
npm run inspect
```

Create a new draft message:

```bash
npm run compose -- --to="person@example.com" --cc="copy@example.com" --subject="Ajouter un objet" --body="Bonjour,\n\nVoici le message.\n\nCordialement,"
```

Send a new message:

```bash
npm run compose -- --to="person@example.com" --cc="copy@example.com" --subject="Ajouter un objet" --body="Bonjour,\n\nVoici le message.\n\nCordialement," --send=true --allowSend=true --confirmSend=I_UNDERSTAND
```

## Command reference

### `npm run setup:session`

Starts the persistent Outlook browser session.

Use this first.

### `npm run dry-run -- --folder="Folder Name" --query="keyword"`

Does not create drafts. It:

- opens Outlook
- navigates to the folder
- finds matching rows
- opens matching emails
- extracts parsed email data
- writes JSON output

### `npm run task -- ...`

Runs the same flow, but creates reply drafts unless `dryRun` is enabled.

Reply mode options:

- `--replyMode=reply`
- `--replyMode=replyAll`

### `npm run inspect`

Parses the currently opened email and writes the result JSON.

### `npm run compose -- --to="..." --subject="..." --body="..."`

Opens `Nouveau message`, fills:

- `À`
- `Cc`
- subject
- body

Then:

- saves as draft by default
- sends with `Ctrl+Enter` only if all send flags are explicitly passed

## Session model

### Persistent mode

Default mode.

Uses a Playwright persistent Chromium profile in `./user-data`.

This mode now prefers reusing the same already-open Outlook browser through a fixed local DevTools port. That means:

- `setup:session` opens the main reusable browser window
- later commands attach to that same window
- later commands should not open additional Chromium windows in normal use

### Storage-state mode

Fallback mode only.

Uses `./state/outlook-storage.json`.

Use it only if persistent mode is not suitable.

## Safety rules

- No automatic login
- No automatic sending by default
- Draft creation only in normal task mode
- New-message compose sends only with explicit send flags
- Strong send protection:
  - `--allowSend=true`
  - `--confirmSend=I_UNDERSTAND`
- Browser is headed by default
- Browser stays open by default
- Screenshots are taken on failure
- Structured audit logs are written for every run

## Output files

- Logs: `output/logs/`
- Structured results: `output/results/`
- Screenshots: `output/screenshots/`

Example result payload:

- folder used
- query used
- matched thread count
- parsed thread metadata
- draft action or dry-run action
- errors if any

## For AI agents

This section is the operational guide for coding agents such as Codex, Claude Code, or similar local agents.

### Goal

Use the already authenticated Outlook Web session to:

- navigate to a mailbox folder
- open a visible email row
- extract email fields from the Outlook reading pane
- optionally draft a reply or reply-all without sending
- optionally open `Nouveau message`, fill `À`, `Cc`, subject, and body
- only send new outgoing mail when explicitly requested with send flags

### Required assumptions

- Outlook must already be authenticated manually
- Use the persistent session unless explicitly told otherwise
- Reuse the same browser window whenever possible
- Do not implement or attempt automatic Microsoft login
- Do not send emails unless explicitly allowed with both send flags

### Recommended agent workflow

1. Run `npm run setup:session` once if the persistent Outlook window is not already open.
2. Reuse the existing persistent browser session.
3. Use `npm run dry-run -- --folder="..." --query="..."` first.
4. Inspect `output/results/*.json`.
5. Only use `npm run task` after dry-run parsing looks correct.
6. Keep selectors centralized in `src/outlook/selectors.ts`.
7. Keep folder navigation logic in `src/outlook/navigation.ts`.
8. Keep parsing logic in `src/outlook/parser.ts`.

### What an agent should not do

- Do not add automatic login code
- Do not open separate browser instances if the persistent browser is already available
- Do not auto-send emails
- Do not hardcode user credentials
- Do not edit selectors inline throughout the codebase; keep them centralized

### Files most relevant to an agent

- `src/session.ts`
  - browser reuse, persistent profile, storage state fallback
- `src/outlook/navigation.ts`
  - folder navigation, message row listing, row opening
- `src/outlook/conversation-parser.ts`
  - unique message extraction and chronology reconstruction inside a thread
- `src/outlook/parser.ts`
  - subject/sender/recipient/body extraction
- `src/outlook/reply.ts`
  - reply-all draft creation
- `src/commands/run-task.ts`
  - main automation workflow
- `src/outlook/selectors.ts`
  - centralized Outlook selectors

### Known agent pitfalls

- Outlook row virtualization can make hidden rows appear in the DOM
- Folder labels vary by tenant language
- Recipient wells may be collapsed visually even when individual recipients exist in the DOM
- Subject/body selectors can vary between Outlook UI waves

## Optional MCP support

The project runs directly with Playwright and does not require MCP.

If you want agent-assisted browser inspection:

- For Claude-style workflows:
  - configure a Playwright-compatible browser MCP server
- For Codex-style workflows:
  - configure a Chromium or DevTools MCP server that can attach to a local browser

These are optional. The project works without MCP.

## Git ignore

This repository ignores generated and local-only files, including at least:

- `node_modules/`
- `.env`
- `user-data/`
- runtime JSON state and output artifacts

## Troubleshooting

### Outlook opens but the mailbox does not become ready

- Re-run `npm run setup:session`
- Confirm the browser profile in `./user-data` is still authenticated

### A command opens a new browser when it should reuse the same one

- Start the session using `npm run setup:session`
- Keep that browser window open
- Use persistent mode

### A folder is not found

- Confirm the folder is visible in the Outlook folder tree
- Use the exact displayed folder label
- Adjust folder matching logic in `src/outlook/navigation.ts` if needed

### Recipients or body parsing break after Outlook UI changes

- Inspect the live DOM of the opened message
- Update `src/outlook/parser.ts`
- Keep stable selectors in `src/outlook/selectors.ts`

## Known limitations

- Outlook UI is tenant- and rollout-dependent
- The parser relies on visible DOM and Outlook’s current reading pane structure
- Some messages may still include formatting noise in extracted body text
- Subject cleanup may still need tenant-specific trimming in some cases

## Publishing to GitHub

This directory is ready to be used as a git repository.

Typical next steps:

```bash
git init
git branch -M main
git remote add origin git@github.com:Sammu89/Outlook-robot.git
git add .
git commit -m "Initial Outlook robot project"
git push -u origin main
```

If you use HTTPS instead of SSH:

```bash
git remote add origin https://github.com/Sammu89/Outlook-robot.git
```
