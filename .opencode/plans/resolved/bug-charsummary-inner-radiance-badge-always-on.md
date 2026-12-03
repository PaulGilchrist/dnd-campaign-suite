# bug: CharSummary "Inner Radiance" badge renders on EVERY character sheet (always-on phantom buff)

## Summary
The character sheet summary strip renders an `Inner Radiance` buff badge (`effect-buff`, sun icon, full Celestial Revelation aura tooltip) on **every** character, regardless of whether that character has the feature or the buff active. The gate variable stores the whole `useSyncedState` `[value, setter]` tuple instead of destructuring the value, and an array is always truthy.

## Steps to reproduce
1. In test-campaign (dev pair, localhost), enter the campaign and mount ANY character sheet via the sidebar (verified live on AasimarTest, HexWarlock, and ElderPaladin — 2026-12-02, HEAD `37fcf8477`).
2. Look at the summary badge strip (`.char-summary-badges`) under the character header.
3. Observe a visible `Inner Radiance` badge with tooltip "Inner Radiance: Bright Light 10 ft, Dim Light 10 ft more. At the end of each of your turns, each creature within 10 feet takes Radiant damage equal to your Proficiency Bonus."
4. Control probes (all zero-delta):
   - None of these fixtures is an Aasimar (AasimarTest is race **Orc**, HexWarlock/ElderPaladin are not Aasimar either) — no Celestial Revelation row exists on their sheets at all.
   - `GET /api/campaigns/test-campaign/AasimarTest` — the bucket has NO `innerRadianceActive` key (and no `activeBuffs`); campaign `targetEffects` holds no `inner_radiance` row; no `confirmCelestialRevelation` was ever invoked in the session.
   - A fresh sheet mount for a character never touched all session (ElderPaladin) shows the same badge.

## Expected behavior
The badge renders ONLY while the character's stored `innerRadianceActive` flag is truthy (i.e., after Celestial Revelation → Inner Radiance is confirmed, per `celestialRevelationHandler.js:179`), matching the other all-off default badges (Wild Shape, Majesty, Death Ward…).

## Actual behavior
The badge renders unconditionally on every sheet mount. In-page React-fiber walk of the badge shows it produced by `SummaryBadges` with `badgeCtx.innerRadianceActive` fed from the hook call result; the runtime bucket proves the stored flag is absent (gate value should be the hook's `null` default).

## Likely location
Confident (source-confirmed): `src/components/char-sheet/char-summary/CharSummary.jsx`
- `:649` — `const innerRadianceActive = useSyncedState(playerStats.name, 'innerRadianceActive', null, campaignName);` stores the **[value, setter] TUPLE** (no destructure; unlike its siblings at `:643-651` this one is NOT merely a void-listed subscription — it is passed into `badgeCtx` at `:260`).
- `:253` — badge spec gate `{ key: 'innerRadiance', render: (p) => p.innerRadianceActive && (...) }` — an array is always truthy → always renders.
The defect was knowingly excluded from the all-off badge pin: `CharSummary-FixtureContract.test.jsx:156-161` comments "SOURCE BUG (open, reported 2026-11-26) … Excluded from this list until fixed — re-add 'Inner Radiance' here with the source fix." — but NO open `bug-*.md` tracker existed in `.opencode/plans/` (playbook §1 ownership law: a code NOTE without a live open file is itself a defect), so this run files it after live confirmation. Introduced when the flag was threaded through the badge-spec options-object consolidation (complexity-ratchet refactor family, `a01804e8a`→`05883924b`).

## Suggested fix
Destructure the value at the hook site:
```js
const [innerRadianceActive] = useSyncedState(playerStats.name, 'innerRadianceActive', null, campaignName);
```
(or read via `isBuffActive(playerStats.name, 'Inner Radiance', campaignName)` to match the `activeBuffs` authority the activation lane actually writes — decide which is the canonical shape: the handler sets BOTH the `activeBuffs` buff (toggleBuff) and the `innerRadianceActive` scalar flag, so the scalar is the intended gate). Then re-add `'Inner Radiance'` to the `offBadges` absence list in `CharSummary-FixtureContract.test.jsx` (the comment already instructs this), and spot-check one positive face (seed `innerRadianceActive:true` on a fixture bucket via change-data POST → badge present).

## Severity
Minor UX issue — display-only: engine lanes (aura damage, lighting) gate on the real `activeBuffs`/stored flag and stay honest, so no data corruption; but the sheet affirmatively misrepresents game state (claims an active radiant aura + turn-end damage on every character), which can mislead GM adjudication at the table.

## Resolution
**FIXED 2026-12-02 (fix subagent run).** The black-box diagnosis held exactly — no divergence found:

**What was actually wrong:** `CharSummary.jsx:649` assigned the whole `useSyncedState` `[value, setter]` tuple to `innerRadianceActive` (every sibling at `:643-652` was a deliberately void-listed subscription whose tuple-truthiness never mattered; this one alone is threaded through `SummaryBadges` → `badgeCtx` and gates the `'innerRadiance'` badge-spec at `:253`). An array is always truthy → the badge rendered on every sheet mount with the stored flag absent.

**Files changed:**
- `src/components/char-sheet/char-summary/CharSummary.jsx` — one-line destructure: `const [innerRadianceActive] = useSyncedState(playerStats.name, 'innerRadianceActive', null, campaignName);`. Scalar kept as the canonical gate (per the suggested-fix ruling: `celestialRevelationHandler.js:179` sets the scalar on activation and `clearExpirationEffects.js:195` nulls it on expiry — the engine lanes (`turnStartEffects.js:196` `activeKey`) read the same scalar; no `isBuffActive` switch, no dual-reading).
- `src/components/char-sheet/char-summary/CharSummary-FixtureContract.test.jsx` — re-added `'Inner Radiance'` to the `offBadges` absence list exactly as the 2026-11-26 exclusion comment instructed; the SOURCE-BUG note replaced by a FIXED-era annotation.
- `src/components/char-sheet/char-summary/CharSummary-InnerRadianceBadge.test.jsx` — NEW regression test (standard family harness, mirrors `CharSummary-Badges.test.jsx` mocking conventions): negative face mocks `useSyncedState` returning the family-default tuple with `null` value (pre-fix, the undestructured tuple was truthy and this pin fails loudly); positive face seeds the `innerRadianceActive` key → `[true, setter]` and pins label + `creature-badge effect-buff` classes + the verbatim Celestial Revelation aura tooltip.

**Dual-ruleset check:** the defective lane is a single shared component/hook call site with zero 5e-vs-2024 dispatch (`CharSummary.jsx`, `useSyncedState.js` are edition-agnostic; the handler/expiration lanes are untouched) — no sibling fix needed.

**Verification:**
- Live repro PRE-FIX (dev pair `CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter' npm run dev`, fresh change-data `{}` baseline): mounted AasimarTest and ElderPaladin sheets — `.char-summary-badges` contained exactly `["Inner Radiance"]` on both (tooltip verbatim), with GET `/api/campaigns/test-campaign/change-data` answering `{}` — zero `innerRadianceActive` keys, zero producers invoked. Bug CONFIRMED lived.
- Live re-verification POST-FIX: (1) badge ABSENT on both sheets (`badges: []`, `hasInnerRadiance: false`); (2) positive spot-check — wildcard `POST /:c/ElderPaladin {value:{innerRadianceActive:true}}` (200) → mounted sheet adopted via SSE echo, badge PRESENT live with text `Inner Radiance`, title = the exact aura tooltip, class `creature-badge effect-buff`; (3) adjacent sanity: all sibling badges stayed off on both sheets, sheets rendered clean, zero app console errors.
- Tests: `npx vitest run CharSummary-InnerRadianceBadge.test.jsx` → 4/4 pass; `npx vitest run src/components/char-sheet/char-summary/` → 63 files / 708 tests ALL pass (incl. the re-pinned FixtureContract absence cell); `npm run lint` → zero warnings.
- Cleanup: Admin clears (change-data + log) POSTed after browser close → GET verifies `{}` / `[]`, disk store files ABSENT, character JSONs never touched (seed rode the change-data bucket only); dev pair killed, ports dark.

