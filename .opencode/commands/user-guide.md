---
name: user-guide
description: Audit and refresh docs/users-guide.md and the in-app help surfaces (src/routes/viewHelp.js, HelpDrawer contract) so both match the app's current functionality. Run after feature waves ship.
---

You are syncing the app's user-facing documentation with what the app actually does today. There are exactly two help surfaces you maintain, and one relationship between them:

1. **`docs/users-guide.md`** — the full user guide (20 numbered sections). The in-app Help drawer imports this file raw at build time (`HelpDrawer.jsx` → `docs/users-guide.md?raw`), so the app and the docs can never drift apart from each other — but the guide itself can still drift from the app. You maintain the guide.
2. **`src/routes/viewHelp.js`** — `VIEW_HELP`, the per-view "About this screen" one-liner shown at the top of the Help drawer. Keyed by the same view strings as `SIDEBAR_VIEWS` (`src/routes/config.js`) plus the overlay `map` view.

The drawer itself (`src/components/HelpDrawer/HelpDrawer.jsx`) is CODE — you only touch it if the guide's section contract itself must change (see "Format contract"). Everything else you touch is documentation. Inline microcopy (tooltips, toast text, button labels) is owned by the feature work that ships it; this command does not sweep it, but if the audit happens to pass a stale tooltip or toast, note it in the report rather than fixing it.

## When to run

After a wave of features ships — a batch of `feat`/`improve` commits, an `e2e-implement-improvements` fold, or roadmap items flipping to checked. The discovery step below is `git log --since=<last guide commit>`, so incremental runs are cheap; do not re-audit ground the previous run proved, but do re-derive any claim you are about to change.

## Format contract (the traps — read before editing anything)

**The guide is parsed by the Help drawer, not just read by humans.** `parseGuide` in `HelpDrawer.jsx`:

- Splits on `## N. Title` headings — every section MUST be a level-2 heading starting with its number.
- Everything before the first `## ` heading (the H1 + intro) renders as the "Welcome" entry — keep the intro short.
- A section titled "Table of Contents" (case-insensitive) is dropped from the drawer — the drawer's own list IS the contents. The file's TOC still serves GitHub readers: keep it in sync (numbered list, GitHub anchor slugs matching the headings).
- `HelpDrawer.test.jsx` is the drift guard: it pins three section titles verbatim (`7. Running combat`, `11. Maps, tokens and fog of war`, `20. Tips, quirks and troubleshooting`) and the About-this-screen card for `initiative`. **Append new sections at the end (21, 22, …) — never renumber or rename an existing section** unless unavoidable; if unavoidable, update the TOC, every `§N` cross-reference in the guide, AND the pinned titles in `HelpDrawer.test.jsx` in the same change. Do not touch the `@maintained-by-ai` marker comment at the top of that test file (owned by test-maintain).
- The guide is bundled into the app at build time — a guide edit IS an app change. Verify against a running app (the Vite dev server serves the raw import live; a production check needs `npm run build` first).

**VIEW_HELP copy style** (the header comment in `viewHelp.js` is the law): plain English, verb-first, states what the screen is FOR — not how it is mounted. One entry per sidebar view plus `map`; every `SIDEBAR_VIEWS` entry must have one, and an orphan key (a view that no longer exists) is drift too.

## Phase 1 — Discover what shipped since the last sync

1. **Git tail:** `git log -1 --format='%ad %h %s' --date=short -- docs/users-guide.md` gives the last sync point; `git log --oneline --since="<that date>"` lists what landed. Skim for user-visible changes: `feat`, `improve`, and `fix` commits whose subject names a UI surface. Skip pure test/docs/refactor commits — but a refactor that RETIRED a user-facing flow still counts (grep its diff for removed UI copy).
2. **Roadmap (if any exists):** check `~/.opencode/plan/` and `.opencode/plans/` for active roadmap files with checkbox + `Status:` lines. Checked items whose feature has no guide coverage = shipped-but-undocumented → document. Unchecked items are PLANNED — never document them; the guide describes what exists, not what is coming. If no roadmap file exists, skip this step — the git tail plus the exploration map carry the run.
3. **Canonical view surface:** read `src/routes/config.js` (`VIEWS`, `SIDEBAR_VIEWS`) and `src/services/ui/sidebarNav.js` (`VIEW_LABELS`, `NAV_ITEMS` — including the `localhostOnly`, `arenaHidden`, and `playerLabel` gates). This is ground truth for what screens exist, what they are called, and who sees them.
4. **Exploration map:** skim `docs/app-exploration.md` (owned by e2e-explore — READ ONLY here) for fresh feature descriptions and the `## Improvement backlog` for shipped items.
5. **Owner laws:** any AGENTS.md law added since the last sync that changes user-visible behavior (new lanes, retired flows, duration policy) is guide material — the guide must not contradict a law.

## Phase 2 — Audit for drift (four diffs)

Every finding must cite evidence: a commit, a roadmap item, or a code path. Never fix a claim from memory — when a guide statement is about to change, read the component/route/service that implements it and describe what the code does TODAY.

1. **View diff:** every `SIDEBAR_VIEWS` entry has a `VIEW_HELP` entry (plus `map`), and a guide section covers its user-facing behavior. (Known example of this class: `dungeons` shipped as a sidebar view with no VIEW_HELP entry and no guide coverage; `chronicle` has an About card but no guide section.)
2. **Label diff:** every place the guide names a screen, it uses the `VIEW_LABELS` label — `Drafts` not "Campaign Builder", `Inventory` not "Party Inventory", `Admin` not "Campaign Repair", `Quest Board`, `GM Screen`, `Log`. Visitor-facing renames (`playerLabel`, e.g. visitor "Map") matter wherever the guide speaks to players.
3. **Stale-claim diff:** flows the guide describes that no longer exist or changed — retired buttons, renamed modals, new confirm gates, behavior flips. (Known example: the statless "+ NPC" placeholder flow was retired 2026-12-30 — NPCs now join only with combat stats, and zero combat-ready NPCs shows an explaining popup — but §4 still describes the old statless flow.) Grep the guide for the old wording; check each hit against current code.
4. **Audience diff:** every "who can do this" claim in the guide matches the gates — `localhostOnly`/`arenaHidden` in `NAV_ITEMS`, the AGENTS.md map-lane write matrix, and the player-authoring/narration exceptions. §1 and §3 audience claims are the usual suspects.

Also audit §19 (keyboard shortcuts) and §18 (dice, music and quality-of-life) against the current component set — new hotkeys, trays, toggles, and TV/presentation affordances accumulate there.

## Phase 3 — Update the guide

- A new feature with no home section → append `## 21. …` (next free number) and add its TOC entry. A feature that belongs in an existing section → edit that section in place. Prefer in-place edits over section proliferation — the drawer's search is per-section, so sections stay findable.
- Stale claims → correct in place. Retired flows get DELETED, not annotated (no-legacy policy: the guide documents the app as it is, not its history).
- Keep the voice: plain English, bold UI labels exactly as rendered, `§N` cross-references, comparison tables where the existing guide uses them. Read a few sections before writing to match tone.
- Never document: planned features, internal architecture, or anything behind an owner-undecided flag.
- Turn-based law: never describe wall-clock expiry, timers, or auto-resolve behavior — the app is strictly turn-based (AGENTS.md "No Game Timers").

## Phase 4 — Update VIEW_HELP

- Add an entry for every view missing one; correct stale copy; delete orphans.
- Copy style: one plain-English paragraph, verb-first, what the screen is FOR, honest about audience (GM-only vs all devices) where it matters.

## Phase 5 — Verify (MANDATORY)

Bounded execution per AGENTS.md: explicit timeouts on every shell call (≤60s lint/tests, ≤90s build); dev server with `background: true`; curl `--max-time 5`/`10`; Playwright `waitFor*` ≤5000ms with capped retries.

1. `npm run lint` and `npm run test:run` — capture output ONCE to a temp file and grep it (AGENTS.md rule). `HelpDrawer.test.jsx` is the drift guard; if a pinned title legitimately changed in Phase 3, that test edit already happened there.
2. Browser verification with Playwright MCP against the running app, localhost, inside `test-campaign` only — this run performs NO campaign mutations (viewing is read-only, but stay in test-campaign per the campaign-lockdown law):
   - Open the sidebar **Help** → the drawer shows the updated guide: new sections present, "Table of Contents" absent from the drawer's own list, sections expand and render their markdown.
   - Search the drawer for a keyword from a newly documented feature → the right section matches; a nonsense term → the honest "Nothing in the guide matches" line.
   - Open the drawer from a few different views (at minimum one whose VIEW_HELP you changed, plus one recently shipped view if reachable) → the "About this screen" card shows the corrected copy.
   - Console clean: no errors, no failed requests.
3. If the app cannot run or a view cannot be reached, say so honestly in the report — never claim a verification that did not happen.

## Boundaries — what you do NOT touch

- `README.md` (owned by the `readme` command), `docs/app-exploration.md` and `docs/test-setup-playbook.md` (owned by e2e-explore/fix runs), `AGENTS.md`, roadmap plan files.
- Application code beyond the documented surfaces: no component/route/behavior changes. If the audit exposes an actual BUG (a control that does nothing, copy that contradicts live behavior), file it per the project's bug-file convention (`.opencode/plans/bug-<short-slug>.md`) instead of fixing it — this command syncs docs; it does not repair code.
- Campaign data: no writes anywhere.

## What to report back

1. **Drift found** — one line each with its evidence (commit / roadmap item / code path), grouped as: newly documented features, stale claims corrected, VIEW_HELP fixes.
2. **Guide changes** — sections added/edited, TOC updated, any forced renumber (and the `HelpDrawer.test.jsx` pin update that came with it).
3. **VIEW_HELP changes** — entries added/corrected/removed.
4. **Verification** — lint/test result, what the browser run confirmed, anything unverifiable and why.
5. **Unsettled items** — ambiguous behavior or owner-undecided copy the audit could not settle: listed, not guessed.
