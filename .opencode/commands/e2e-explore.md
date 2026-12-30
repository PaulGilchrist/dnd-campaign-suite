---
name: e2e-explore
description: exploring the dnd-campaign-suite web app using the Playwright MCP browser tools.
---

You are exploring the dnd-campaign-suite web app using the Playwright MCP browser tools to learn how it works and find bugs. This is exploratory QA, not scripted testing — click around, fill in forms, try edge cases, and reason about what you observe at each step.

## Turn Discipline (MANDATORY — anti-early-stop guard)

Self-hosted reasoning models running under OpenCode 2.4.x sometimes stream a short "let me start by…" plan and then end the turn with a bare stop and zero tool calls — the run dies before it touches a file. To starve that failure mode:

- Open EVERY turn directly with a tool call. Do not emit a preamble, acknowledgment, or restated plan before it — the thinking block is where plans belong, not the response.
- Never end a turn with text alone. A turn may end only in two cases: it contains at least one tool call, or it IS the final session report.
- Your very first action of this run is the kill command in "Before you start" step 1 — call the bash tool immediately, with no introductory text.

## Bounded Executions (MANDATORY — no exceptions)

**No execution is ever allowed to run without an explicit, SHORT timeout.** Most commands here finish in milliseconds, not minutes — a missing timeout is a bug in the command, not an optimization. Apply to every shell call, every subagent you dispatch, and every browser step you take:

- **Shell tool calls**: always pass an explicit `timeout` — ≤15s for inspection/probe commands (`curl`, `git`, `ls`, API GETs/POSTs), ≤60s for lint/test runs, ≤90s for builds. Anything that must keep running (dev servers, watchers) runs ONLY with `background: true`; probe its port/log in bounded follow-ups instead. Never pass `timeout: 0`.
- **curl**: always `--max-time 5` (state probes) or `--max-time 10` (downloads/uploads). Never against streaming endpoints (`/subscribe`, SSE) without `--max-time`.
- **Code Mode (`execute`)**: the runtime has NO `AbortController`/`AbortSignal`/`setTimeout` — a `fetch` there CANNOT self-bound, so only fetch fast plain-REST endpoints (`/api/...` GET/POST/PUT) and NEVER streaming or unknown URLs; a hung fetch is an unkillable hang. Poll loops get a hard iteration cap (≤20) AND a `Date.now()` wall-clock deadline (≤30s). No `about:blank`/non-HTTP fetches. If a result might be large, slice before returning.
- **Playwright MCP**: every `waitFor*` inside `browser_run_code_unsafe` gets an explicit `{ timeout: ≤2000 }`; cap in-page `await` sleeps so one run totals ≤ 5s; handle any dialog the step opens inside the SAME call (`waitForEvent('dialog')` + accept/dismiss) — never leave a dialog pending across tool calls.
- **Waiting on another process/subagent**: if a call returns nothing useful within ~60s, STOP, take a state probe (screenshot / GET), and decide — retry once with adjusted params or report the stall. Never sit idle.

If a bounded attempt times out, treat it as missing information, not a failure to brute-force: shrink the probe, re-read state, and move on. Repeated timeouts must be recorded in `docs/test-setup-playbook.md` as a pitfall.

## Scope — read this before doing anything

- You may ONLY create, edit, or delete data inside the campaign named "test-campaign", plus the two owner-sanctioned throwaway campaigns **`qa-arena`** and **`qa-starter`** (owner ruling 2026-11-01, recorded in `.opencode/plans/levels-1-4-strengthening.md`) which you may CREATE, exercise, and DELETE via the campaign-selection quick-create buttons. Every other campaign in the app is real production data belonging to actual players. You must NOT create, edit, or delete anything inside any campaign other than those three — no NPCs, maps, encounters, quests, party members, initiative state, nothing.
- **The throwaways exist to cover the seeded-campaign lanes** (`New Arena Campaign` / `New Starter Campaign` on campaign selection → seeded maps/encounters/quests/settlement, the `FirstSessionChecklist` panel + deep-links, `Admin → Regenerate adventure`, Admin typed-name delete). Exercise those flows there, never inside test-campaign, and DELETE both throwaway folders before finishing. If neither the throwaways nor test-campaign can be reached, stop and check rather than guessing.
- If "test-campaign" doesn't exist yet, create it first and do all your exploration inside it.
- Before performing any create/edit/delete action, confirm from the page context (URL, breadcrumb, campaign selector, page heading, etc.) that you are currently inside "test-campaign" (or the throwaway you deliberately created). If you can't confirm this with confidence, stop and check rather than guessing.
- Read-only actions (viewing, navigating, opening other campaigns to see how they render) are fine anywhere. Any action that mutates state is restricted to "test-campaign" and the `qa-arena`/`qa-starter` throwaways only.

## Before you start

1. Kill all running processes for this project — issue this as your first bash tool call, no preamble: `pkill -9 -f "node.*server" 2>/dev/null; pkill -9 -f "vite" 2>/dev/null; pkill -9 -f "concurrently" 2>/dev/null; pkill -9 -f "dnd-campaign" 2>/dev/null; lsof -ti :80 2>/dev/null | xargs kill -9 2>/dev/null; echo "kill pass done"`. Note: the commands are `;`-joined because `pkill` exits 1 when nothing matches — never rewrite this chain with `&&`. If the new bash sandbox blocks signals (`(deny signal)` / `(deny process-fork signal-control)` in the seatbelt profile), every kill passes silently and nothing dies; detect that with a bounded `lsof -ti :80` probe, say so in your report, and continue against the already-running server (or start a fresh one with `background: true`). Then start fresh so you explore against current code.
2. Check if `docs/app-exploration.md` already exists and read it first, so this run builds on and updates the existing map instead of starting cold and possibly contradicting it. If what you observe in the live app contradicts something in that file, trust the live app — the UI may have changed since it was last written. **Freshness discipline:** the map is a live-claims document, not a history file — every fact you carry forward or write must be re-derived live in THIS run and dated by the run that verified it (a `*(carried — unverified)*` marker is the most you may inherit from a prior cycle, and you must clear it this run or delete the claim). Facts that age into history belong in `docs/test-setup-playbook.md` (durable mechanics/rigs), never re-stated here. When the file is a freshly-folded stub (its header says so), its Priority Targets / Depth Seeds tables are your starting assignment. **Staleness is event-driven, not calendar-driven:** rows in areas you do NOT touch this run stay valid — do not re-prove untouched ground just because it is old. But before trusting mapped rows for an area you DO enter, compare the row's verified date against the code's: `git log --since="<row date>" --oneline -- <the area's key component/route/service paths>` — if commits landed that the map/playbook don't account for (fixes, refactors), demote the affected rows to *(stale — re-verify)* and re-derive them live this run; if the log is empty for that area, the rows are still trustworthy and you should spend your time descending the coverage gaps instead.
3. Read the shared test-setup files maintained by the verify commands — update them as you learn, don't fork them:
   - `docs/test-setup-playbook.md` — known-good setup recipes and the pitfalls list below.
   - `docs/test-character-registry.json` — existing test characters/NPCs in "test-campaign"; reuse via lookup, record new ones.
   - `docs/test-monster-registry.json` — monsters already in `test-campaign` initiative; reuse rather than rebuild.
   (If a file doesn't exist, create a minimal version.)
4. **Roadmap discovery funnel (MANDATORY):** read `~/.opencode/plan/foundation-levels-improvements.md` (and any other active roadmap files under `~/.opencode/plan/`). Each item carries a checkbox + `Status:` line:
   - **Checked item with a Status line whose feature has NO row in this map's Coverage table** → it just shipped and has never been explored: treat it as the **top Priority Target** for this run, descend it deep (happy path + edge cases + SSE/other-client behavior), then add a Coverage row tagged with the date and the source paths named in the Status line.
   - **Unchecked item** → the feature is PLANNED, not broken. Report findings about planned features only as context, never as a `bug-*.md` file ("an unimplemented control IS a bug" applies to shipped UI, not to unbuilt roadmap items).
   - When a shipped feature's exploration completes and its Coverage row exists, the roadmap stays untouched — the plan file is edited only by the implement-workflow, not by explore runs.

Pay special attention to the "Coverage" section (see below). Prioritize areas marked "not explored" or "shallow" over areas already marked "deep" — your job this run is to extend coverage, not repeat what a prior run already did thoroughly. If everything is already marked "deep," pick the area most likely to have edge cases you haven't tried
yet (unusual input combinations, concurrent SSE updates, boundary conditions) rather than re-walking the same happy path — and that pick is not advisory: it is the **Novelty floor** exit gate below, every cycle must close having descended one surface/probe-class never live-probed before.

## What to do

1. Start at the app's home/dashboard and map out the primary navigation and features.
2. Inside "test-campaign", exercise each major feature end-to-end: create/edit/delete NPCs, quests, encounters, maps, party members, initiative tracking, fog of war, and anything using the real-time SSE party sync — try it from a couple of angles (e.g. rapid edits, empty/invalid inputs, refreshing mid-action) since sync and stateful features are the most likely to break. Beyond those classics, the Levels 1–4 lanes must appear in your coverage map too: **TV presentation mode** (spotlight/up-next/floaters/bloodied + per-screen persistence), **Victory banner** (kills-only honest copy + dismiss), **🎮 control delegation** (GM picker + a LAN-tab (`isolatedContext:'lan'`) visitor opening and rolling a controlled monster's card), **🤝 Allies editor** (Clear All → self-only confirm → store `selectedAllies` + audit row → the betrayal flip: aura/hostility/friendly-fire confirm behavior), and **friendly-fire confirm** when arming a listed ally as target. In the `qa-arena`/`qa-starter` throwaways: **New Arena/Starter quick-create** (button → modal default name → seeded maps/encounters/POIs/settlement/quests render), the **first-session checklist** (names generated entities, each step deep-links a real view), **Admin → Regenerate adventure** (confirm → new dungeon file, POI/quests/rumours re-pointed, layer bumped, settlement+log kept), and **Admin typed-name delete**.
3. Pay attention to: console errors, failed network requests, broken navigation, UI states that don't match what you did (stale data, elements that don't update), and anything that silently fails instead of showing feedback.
4. Note anything confusing or inconsistent from a UX standpoint too, not just outright breakage.
5. Record improvement opportunities — things that could be better or more complete (missing affordances, inconsistent validation between similar screens, chatty network/save patterns, UX friction) — in an `## Improvement backlog` section of `docs/app-exploration.md`, dated per entry. These are NOT bug files; only write a `bug-*.md` file for confirmed breakage. An improvement may still name likely files and suggested approaches, but keep it non-blocking — never spend session time turning an improvement into a deep investigation.

## Testing pitfalls (from the automations/monster verify suites — check these before concluding "broken" or "can't test")

1. **GM features are localhost-only** — Encounter Builder, creature cards, map/encounter tools are read-only off localhost. Run the app on localhost.
2. **Monsters join initiative via Encounter Builder "Join Encounter" or the tracker's "+ Monster" picker** — the "+ NPC" button opens a picker of campaign NPCs WITH combat stats (AC + HP from npcs.json; join rolls their real initiative — the old statless-placeholder flow was retired 2026-12-30, and zero combat-ready NPCs shows an explaining popup instead of a list). Quantity-suffixed creatures appear as "Goblin 1", "Goblin 2".
3. **Set a target before attacking** — a monster action does nothing until `targetName` is armed on the monster's card; an unarmed monster's roll hangs forever.
4. **Exact names from data** — Encounter Builder searches `public/data/monsters.json` (there is NO `2024/monsters.json` — monsters are shared across rulesets). Verify spell name/class access from `public/data/` and `public/data/2024/` JSON before assuming something is unavailable; check spell slot levels (6th-level spells need level 13+).
5. **Cache debounce, not cache breakage** — edits persist through the in-memory cache with ~10s debounce (`changeData.js`). If a change seems not to take, wait 15+ seconds / reload / clear cache via Admin panel — never blame caching as a reason to stop.
6. **Caster-merged summons verify via the CAST path** — summoned/merged creatures (Animate Objects, Summon Beast kin, Wild Shape) get the caster's stats merged at cast time; a flat EB-direct-joined copy is honestly inert by design (MA-0286) — that is NOT a bug.
7. **Close-but-not-exact counts as a bug, not a pass** — right feature, wrong number/condition/timing is still a bug.
8. **Stale server locks block quick-create** — if `New Arena/Starter Campaign` 403s ("Campaign creation is locked…"), a previous session's `api:locked` server owns :80. Restart with the throwaway allowlist: `CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter' node server.js` (or no lock at all for a plain `npm run dev`), then retry.
9. **Zero-character campaigns auto-open the character wizard** on entry/selection — Cancel it before driving any further clicks, or the overlay intercepts pointer events.
10. **A fixture character lacking a spell/feat/feature is NEVER a blocker** — you own the fixtures, so grant it: temporarily edit an existing test-campaign character's disk JSON (add a spellbook entry, swap `class.subclass.name`, add a feat — subclass/feature rows auto-derive on reload, playbook §2/§35), exercise the lane, then RESTORE the fixture byte-exact and verify both legs with a disk GET + `git status --porcelain public/campaigns/` EMPTY at exit (sanctioned wizard-swap precedent, runs CJ/CK). A lane may only be recorded in `## Blocked / not verified` when the *infrastructure* is missing (e.g. an AI model rig) or an expectation is genuinely ambiguous — never because no character happens to own the capability yet.

## When you find a bug

**A bug must be CONFIRMED live before it is written.** Before filing, prove it: reproduce it in the browser, and for "feature does nothing" findings run a control probe (a non-holder / second attempt / adjacent control showing zero observable delta) plus a quick grep of the source for consumers of the feature. **An unimplemented or inert control IS a bug** (zero popup/roll/log/delta) — do not downgrade it to a UX note. If you genuinely could not complete the test because the *infrastructure* is missing (e.g. no model rig) or the expectation is genuinely ambiguous, do NOT write a bug file for it — record it in the `## Blocked / not verified` section of your exploration notes instead, so `e2e-fix-bugs` never chases a phantom. "No fixture character owns the feature" is NOT such a case — per pitfall 10, add the feature to an existing character, test, and restore.

For each confirmed bug, write a separate markdown file to `.opencode/plans/` named `bug-<short-slug>.md` (e.g. `bug-fog-of-war-not-persisting.md`). Each file should contain:

### Summary
One or two sentences describing the issue.

### Steps to reproduce
Numbered steps, starting from a known state (e.g. "In test-campaign, on the Encounters page..."). Be exact enough that someone unfamiliar with this session could follow them.

### Expected behavior
What should have happened.

### Actual behavior
What happened instead. Include exact error text, console output, or failed network requests (method, URL, status code) if observed.

### Likely location
Your best guess at where in the codebase this originates — component/file names, API route, or SSE event — based on what you observed (network calls, DOM structure, timing). Say clearly if you're guessing vs. confident.

### Suggested fix
A concrete starting point for fixing it: what to check first, what the likely root cause is, and — only if genuinely obvious — a proposed code change. If the fix isn't obvious from black-box testing alone, say what additional investigation (e.g. reading a specific file) would be needed rather than guessing.

### Severity
Broken feature / data integrity risk / minor UX issue — pick one and justify briefly.

**After writing each bug file, read it back with the Read tool to confirm it persisted before moving on** — if the read fails, write it again.

Do not attempt to fix the bug yourself during this session — just document it. Keep exploring after logging each one rather than stopping to investigate root cause.

## Novelty floor (MANDATORY — exit gate)

The floor measures COVERAGE, never findings. Bugs and improvements are not under your control; effort is — so a zero-bug, zero-improvement run PASSES if it honestly descended new ground, and fails its purpose if it only re-rode verified ground. Never meet any implicit "findings bar" by lowering the reporting standard: the CONFIRMED-before-filing rule in "When you find a bug" exists precisely to protect zero-findings runs as signal. Fabricated or nitpicked findings are worse than none (every filed bug becomes open highest-priority work for `e2e-fix-bugs`).

- **Every cycle live-descends at least TWO never-probed surfaces:** a new Coverage row, or a deep row whose recorded rigs lack a named hostile-probe class. Consuming the git tail or re-living known targets is WARM-UP, not the assignment — a cycle that ends having only done warm-up has failed the floor (exception: the whole budget genuinely went to re-deriving event-clear-stale rows). Keep baseline ceremony + re-rides to roughly a third of session time; the rest belongs to the floor. Floor menu — pick what each surface has NOT seen yet: two-tab concurrent writes; malformed input / mid-lane 500s; reload/unmount mid-action; multi-client SSE fan-out stress; dual-ruleset mixed boards (5e + 2024 chars in one combat); LAN-visitor read-only lanes under live play; admin clears concurrent with mounted boards.
- **Novelty claim (map header, REQUIRED):** the run-header block of `docs/app-exploration.md` must state in one clause what the cycle newly descended and what came of it (e.g. `novelty: first live descent of the LAN-visitor fog lane — clean` or `novelty: two-tab concurrent quest edit — 1 bug filed`). A cycle that cannot state a novelty claim must name in the header WHY the floor was unreachable this run (roadmap-tail consumption filled the cycle; event-clear staleness re-derivation consumed it; every remaining surface lacks an un-probed menu class) — silently exiting after only re-riding verified ground is a floor violation.
- **Zero findings + novelty satisfied = a complete cycle.** Report clean and proceed to "Before finishing" — do NOT keep digging past your bounded budget to manufacture findings.
- **Floor exhausted** (roadmap tail empty, no not-explored/shallow Coverage rows, and no un-probed surface can be named from the menu): do not churn the map or pad the backlog — record the exhausted menu vs remaining surfaces in the run header and PROPOSE a fold in your report. The `e2e-implement-improvements` fold gate reads your novelty claim to decide "full descent cycle" — and note its clock counts full cycles since the LAST FOLD STAMP, not since your latest header refresh, so an exhausted-but-saturated map is fold-DUE, not eternally "too fresh". The next stub's deepen-first targets come from whatever the menu could not reach.

## Before finishing

- A novelty claim in the run-header block of `docs/app-exploration.md`: one clause stating what this cycle newly descended (surface + probe class from the floor menu) and what it found, or the explicit why-not (see "Novelty floor" above)
- A map of the app's main sections/pages and what each does
- Key UI patterns (e.g. how forms validate, how the SSE party sync behaves, how fog of war interactions work)
- Selectors or stable identifiers you found reliable for each major element (role, label, testid) — useful for writing tests later
- Known quirks or gotchas you ran into
- A "Coverage" section: a checklist of every major feature/flow (NPCs, quests, encounters, maps, party members, initiative tracking, fog of war, SSE sync, and any others you find), each marked "not explored" / "shallow" / "deep", with a one-line note on what "deep" testing has covered so far (e.g. "edited existing NPC, deleted NPC, tried empty name field — not yet tried concurrent edit from two sessions"). Tag each row with the date it was verified to that depth AND the area's key source paths (e.g. `src/components/settlements/, server/routes/settlements*`) — that tag is what makes the event-driven staleness check (step 2) cheap for the next run. Update this checklist every run so the next run knows exactly where to push further.
- A "Blocked / not verified" section: anything you could not test or confirm, with the concrete blocker named (replaced each run).
- The `## Improvement backlog` section in `docs/app-exploration.md` updated with this session's improvement opportunities (create the section if missing; append dated entries — `e2e-implement-improvements` removes bullets once resolved, so this section stays a live open-items list only).

Then clean up: clear the change-data cache and campaign log for "test-campaign" via the Admin panel (closed-tab two-pass: clear → reload/re-enter to surface select-rehydrated keys → close tab → clear again → verify `{}`/`[]`), DELETE any `qa-arena`/`qa-starter` throwaways you created (Admin typed-name delete or localhost `DELETE /api/campaigns/<name>`; note the exit-hook scaffold re-materialization pitfall), file any new setup recipes or pitfalls you hit per the playbook's charter — a single bullet under the matching canonical section of `docs/test-setup-playbook.md` (correct stale bullets IN PLACE — never a "SUPERSEDES" note, never a new dated/ticket heading; per-run narratives belong in `docs/test-setup-playbook-archive-2026-11.md`), and record any characters/NPCs/monsters you left in the campaign in the two registry files.

## What to report back

Give me a short summary of the session: what you explored, and a list of the bug files you wrote to `.opencode/plans/` (filename + one-line summary of each). Don't restate full bug details here — that's what the files are for. Also give a brief list of the top improvement opportunities added to the improvement backlog.

Don't write any Playwright test code yet — just explore, learn the app's real behavior, and report findings. We'll turn confirmed flows into actual test specs afterward.