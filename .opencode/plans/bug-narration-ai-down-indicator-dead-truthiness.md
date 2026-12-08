# Bug: narration `.narration-ai-down` indicator never fires — hook coerces the nested status object

## Summary
`useNarration` decides the "AI unreachable, template lines will speak" control face with `setAiReady(!!(status.configured && status.reachable))`, but the real `GET /api/campaigns/:c/ai/status` route answers `reachable` as a **nested object** (`{reachable:false, reason:"fetch failed"}`) — always truthy. With a dead/unreachable model endpoint the button therefore renders the plain "AI ready" face: no `narration-ai-down` class, no tooltip warning, while every event silently degrades to templates. The degradation itself works (template speaks + `[narration] AI line unavailable — template speaks: AI_ERROR` console.error), so the user-visible harm is purely the lying indicator the feature was designed to show.

## Steps to reproduce
1. In test-campaign (GM origin), seed a dead AI endpoint:
   `POST /api/campaigns/test-campaign/aiConfig {"value":{"mode":"suggest","endpoint":"http://localhost:9/v1","model":"capture-mock","provider":"openai"}}` (200).
2. Ground truth: `GET /api/campaigns/test-campaign/ai/status` → `{"configured":true,"mode":"suggest",…,"reachable":{"reachable":false,"reason":"fetch failed"}}`.
3. On the Initiative view, cycle `button.narration-control` off → … → **AI TTS** and wait ~1 s (the warm-up narrate call + the `getAiStatus` check fire).
4. Post a narratable log row, e.g. `POST /api/campaigns/test-campaign/log {"type":"hp_change","targetName":"AiDownLeg","delta":-4,"currentHp":8,"maxHp":12,"message":"ad"}`.

## Expected behavior
Per the shipped design (NarrationControl.jsx :26-28, playbook narration-rig bullet): `aiReady===false` → the button gains class `narration-ai-down` and the title/aria gains `… — AI unreachable, template lines will speak.`

## Actual behavior
- Button class is `no-print narration-control narration-mode-ai` — **no `narration-ai-down`**, title stays `Narration on — AI narration. Click for narration off.` (live census with the dead endpoint).
- The template-fallback leg then behaves honestly (`AiDownLeg takes 4 damage.` spoken, one `[narration] AI line unavailable — template speaks: AI_ERROR` error), proving the endpoint was indeed unreachable while the indicator claimed ready.
- Root shape: `src/hooks/ui/useNarration.js:183` `setAiReady(!!(status.configured && status.reachable))`. The hook's own unit (`src/hooks/ui/useNarration.test.js:67`) mocks `{configured:true, reachable:true}` — a **boolean** the real route never sends — so the false face is untestable in the unit as pinned.

## Likely location
Confident: `src/hooks/ui/useNarration.js:182-184` (nested-object truthiness). Server contract side (`reachable` as an object with `reason`) is intentional and used elsewhere verbatim (playbook status-law bullet documents `{configured,mode,endpoint,model,reachable}`), so the fix belongs in the hook, not the route.

## Suggested fix
Read the nested flag: `setAiReady(!!(status.configured && status.reachable && status.reachable.reachable !== false))` — or, cleaner under the single-shape law, normalize once at the consumer: `const ok = status?.configured && (status.reachable?.reachable ?? status.reachable) === true`. Migrate `useNarration.test.js:67` to the REAL route shape (`reachable:{reachable:true}` / `{reachable:false,…}`) so both faces are actually pinned, and add a live face check to the map row.

## Severity
Minor UX issue — no state or audio damage (fallback works); but the one affordance telling a GM why their AI narration is flat prose never appears, exactly when it should.
