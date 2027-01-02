# bug-narration-ai-down-indicator-lost-on-reload-for-explicit-choosers

### Summary
The Narration control's honest "AI unreachable, template lines will speak" indicator (`narration-ai-down` face) only appears when the user clicks INTO AI mode within the current session. An explicit AI chooser who reloads into an AI-off (or AI-down) campaign sees a plain "Narration: AI" chip with NO down-indicator, even though the campaign's AI is objectively unavailable — while every narrated event then pays a 403 + `console.error` and silently degrades to an OS-voice template line.

### Steps to reproduce
1. In test-campaign (AI OFF — `GET /api/campaigns/test-campaign/ai/status` returns `{"configured":false,...}`), open the **Sound** view.
2. In the Audio settings card's **Narration** row, click the mode chip twice to cycle Off → OS → **AI**. Observe the chip now reads "Narration: AI" **and** carries the `narration-ai-down` class + title "Narration on — AI narration — **AI unreachable, template lines will speak.** Click for narration off." (the click path runs `getAiStatus` → `aiReady=false`). `localStorage['narration-mode']` is now `"ai"`.
3. **Reload the page** (lands on campaign select) and re-enter test-campaign.
4. Open the **Sound** view again.
5. Inspect the Narration chip.

### Expected behavior
The chip should keep disclosing that AI is unreachable — the same `narration-ai-down` face + "AI unreachable, template lines will speak" title shown in step 2 — because the campaign's AI is still off. A user who deliberately chose AI narration should not lose the warning that it cannot work just because they reloaded.

### Actual behavior
After reload the chip reads "Narration: AI" with `aiDown: false`, class `narration-control narration-mode-ai` (NO `narration-ai-down`), title "Narration on — AI narration. Click for narration off." — identical bytes to the AI-UP happy path. Network census confirms **zero `/api/campaigns/:c/ai/status` calls** on the saved-`ai` mount path: the mount-time probe is gated to users who have NEVER chosen, so `aiReady` stays `null` and the down face never renders. The user only learns AI is down when lines audibly become OS templates (the failure is logged to `console.error` only, which players never see).

### Likely location
`src/hooks/ui/useNarration.js` — the AI-preferred-default effect is gated `if (!campaignName || userChosenRef.current) return undefined;` (lines ~240-257). `userChosenRef` is `true` whenever ANY mode is stored (including `'ai'`), so an explicit chooser never re-probes on mount and `aiReady` stays `null`. `src/components/narration/NarrationControl.jsx` computes `aiDown = mode === 'ai' && aiReady === false` (line ~76), so a null `aiReady` yields no down face. **Confident** (code + live + network-census all agree). NOTE: this is PRE-EXISTING, not a regression from the 2027-01-02 SOUND-VIEW build (`7586e0bba`) — the pre-commit code also only probed on the click path (`git show 7586e0bba~1:src/hooks/ui/useNarration.js` has `getAiStatus` only inside `setNarrationMode`). The new promotion machinery simply kept the same gate.

### Suggested fix
Let the status probe run for explicit choosers too, but keep the MODE PROMOTION gated to non-choosers. I.e. drop the `userChosenRef.current` early-return from the probe effect and instead gate only the `setMode('ai')` promotion branch on `!userChosenRef.current`:

```js
useEffect(() => {
    if (!campaignName) return undefined;
    let cancelled = false;
    getAiStatus(campaignName)
        .then((status) => {
            if (cancelled) return;
            const aiAvailable = !!(status.configured && status.reachable?.reachable);
            setAiReady(aiAvailable);                       // face truth for ANY mode
            if (!userChosenRef.current && aiAvailable && modeRef.current === 'os') {
                modeRef.current = 'ai';                    // promotion stays chooser-gated
                setMode('ai');
            }
        })
        .catch((e) => { console.error('[narration] AI availability probe failed:', e?.message || e); });
    return () => { cancelled = true; };
}, [campaignName]);
```

This adds one cheap `GET /ai/status` per campaign entry for explicit choosers (the endpoint is already called on every AI-mode click, so the traffic class is unchanged) and makes the down-indicator survive reload. The fix workflow should confirm: (a) the probe on mount for an explicit `'os'`/`'off'` chooser is harmless (it only sets `aiReady`, which only affects the `mode==='ai'` face), and (b) whether a re-probe is also wanted when `aiConfig` changes mid-session (GM enables AI) — that is a separate, larger concern and NOT required to close this bug.

### Severity
Minor UX issue. The per-line degradation is already honest (the line falls back to an OS-voice template and the failure is `console.error`-logged), and no game state is affected — the gap is purely that the control face stops disclosing an unavailable AI mode after a reload, so a non-technical user can believe AI narration is active when it is not.

## Resolution — FIXED 2027-01-02

### What was actually wrong
The "Likely location" diagnosis was CONFIRMED exactly: the AI-availability probe effect in `src/hooks/ui/useNarration.js` opened with `if (!campaignName || userChosenRef.current) return undefined;` (plus `userChosenRef.current` inside the `.then` guard), so ANY explicit stored choice — `'ai'` included — skipped the mount probe, `aiReady` stayed `null`, and `NarrationControl`'s `aiDown = mode === 'ai' && aiReady === false` never fired. Live pre-fix repro confirmed: reload with stored `'ai'` on the AI-off campaign → chip class `narration-mode-ai` (NO `narration-ai-down`), title without the warning, and a network census of **zero** `/api/campaigns/:c/ai/status` calls on the saved-`ai` mount path (exactly as filed).

### The fix
One effect in `src/hooks/ui/useNarration.js` (the suggested-fix shape, adopted): the one-shot `getAiStatus` probe now runs for EVERY user on campaign entry — `setAiReady(aiAvailable)` is the control's face truth for ANY mode — and ONLY the mode-promotion branch is gated on `!userChosenRef.current`. The probe's catch copy changed from "OS-voice default stands" to "current face stands" (the probe now serves choosers too, for whom no default is involved). What is stored is UNCHANGED: `narration-mode` is still a per-client localStorage pref written only by explicit clicks; the promotion remains session-level and never persists.

### Files changed
- `src/hooks/ui/useNarration.js` — probe effect: dropped the `userChosenRef` early-return (effect head + `.then` guard), gated only the `setMode('ai')` promotion on `!userChosenRef.current`, catch copy updated, comment block rewritten.
- `src/hooks/ui/useNarration.test.js` — two existing pins updated to the new law: "never promotes over an explicit stored choice (off wins)" no longer asserts `getAiStatus` was NOT called (it now runs as face truth) and instead asserts the probe settles without overriding the choice; the failing-probe log assertion updated to the new catch copy.
- `src/hooks/ui/useNarration.ai-down-face.test.jsx` — NEW regression suite (5 tests): explicit stored-`ai` chooser RE-PROBES on mount and reads `aiReady false` when AI is unavailable (the broken behavior, locked); explicit stored-`ai` + AI up ⇒ `aiReady true`; promotion stays chooser-gated (stored `os` + AI up ⇒ NOT promoted); never-chooser still promoted (session-level, never persisted); and the RENDERED chip keeps `narration-ai-down` + "AI unreachable, template lines will speak" after a reload into an AI-off campaign (NarrationProvider + NarrationControl end-to-end).

### How it was verified
**Live re-repro (Playwright, test-campaign, AI OFF — `GET /ai/status` → `{"configured":false}`):** stored `'ai'` → reload → re-enter → Sound view → chip class `no-print narration-control narration-mode-ai narration-ai-down`, title "Narration on — AI narration — AI unreachable, template lines will speak. Click for narration off." — the expected face, exact. Network census after reload: exactly ONE `GET /api/campaigns/test-campaign/ai/status => 200`; zero console errors.

**Adjacent-behavior sanity (live):**
- (a) Explicit OS chooser (AI off): chip byte-unchanged — `narration-mode-os`, title "Narration on — OS voice, template lines. Click for AI TTS.", no gear, LS still `'os'`. The new mount probe only sets `aiReady`, which no non-`ai` face reads.
- (b) Never-chosen visitor with AI AVAILABLE (local omlx rig seeded per the playbook recipe, `Qwen4-35B-A3B-oQ8e-mtp`): promotion still fires — chip "Narration: AI" happy face, `localStorage['narration-mode']` stayed `null` (session-level). And an explicit `os` chooser with AI available was NOT promoted (promotion branch remains chooser-gated).

**Tests + lint (captured, exit codes verified):**
- `npx vitest run src/hooks/ui/useNarration.ai-down-face.test.jsx` → EXIT:0 — `Test Files 1 passed (1)`, `Tests 5 passed (5)`.
- `npx vitest run src/hooks/ui src/components/narration` → EXIT:0 — `Test Files 14 passed (14)`, `Tests 148 passed (148)` (includes the updated `useNarration.test.js` and `NarrationControl.test.jsx`).
- `npm run lint` → LINT_EXIT:0 (zero warnings, `--max-warnings 0`).

**Cleanup:** Admin-panel clears run for test-campaign — `change-data` GET `{}`, `log` GET `[]`, `campaign-log.json` ABSENT on disk, `git status --porcelain -- public/campaigns/test-campaign` EMPTY; the promotion-check `aiConfig` seed was swept by the change-data clear (back to `{"value":null}`, its pre-repro state). `localStorage['narration-mode']` left in a CLEAN state: key REMOVED (fresh-profile default ladder) — its pre-repro value was a cycle-23 leftover `'ai'`.

**Dual-ruleset:** N/A — narration is ruleset-independent (no 5e/2024 split in this lane).