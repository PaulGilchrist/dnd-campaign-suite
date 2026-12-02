# Bug: Delegated LAN runner skips the friendly-fire confirm (attacker ally list absent from runner's runtime mirror)

### Summary
When a player runs a **delegated monster** from a non-localhost (LAN) tab, arming that monster's target on a creature that is on the monster's ally list does **not** raise the Friendly Fire confirm dialog — the ally target arms silently with zero confirmation. The exact same action on the GM (localhost) tab **does** raise the confirm. Root cause: the delegated runner's client runtime mirror never carries the monster's `selectedAllies` bucket, so `getAllyList(monster)` falls back to `[monsterName]` (self-only), the `isFriendlyFireTarget` predicate evaluates false, and the gate that the GM tab hits is bypassed entirely on the runner tab.

### Steps to reproduce
1. Run the dev pair (`CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter' npm run dev`), GM browsing `http://localhost:5173`.
2. In **test-campaign**, on Initiative, join one **Goblin** via the Encounter Builder (`input.search-input` "Goblin" → `input.monster-checkbox[aria-label="Select Goblin"]` → Join Encounter). Board = 16 cards.
3. On the GM tab, open the Goblin card's Allies editor (`.allies-edit-btn`), click **Select All**, **Confirm Allies (16)**. Verify the store: `GET /api/campaigns/test-campaign/Goblin` → `selectedAllies` is a 16-name array including `AasimarTest`.
4. On the GM tab, set the Goblin's target select `select[aria-label="Goblin target"]` to `AasimarTest`. **Observe the "Friendly Fire" confirm dialog** (`#friendly-fire-confirm-title`, `Yes, Arm Target`). Cancel it (target reverts, zero write).
5. Open a second browser tab in an isolated LAN context at `http://192.168.0.224:5173/` (the en0 LAN IP), select **test-campaign**, go to **Initiative**.
6. On the GM tab, delegate control of the Goblin to a player (e.g. `AasimarTest`) via `select[aria-label="Assign who controls Goblin"]`.
7. On the **LAN tab**, set the Goblin's `select[aria-label="Goblin target"]` to `AasimarTest` (a listed ally).

### Expected behavior
The same Friendly Fire confirm dialog the GM tab shows (step 4) should appear on the delegated runner tab, since `AasimarTest` is on the Goblin's stored ally list.

### Actual behavior
No dialog appears; the target arms immediately. `GET /api/campaigns/test-campaign/combatSummary` shows the Goblin row `targetName = "AasimarTest"` written on the first shot. Reproduced three times, including after a full reload/re-entry of the LAN tab. Corroborating evidence that the runner's mirror lacks the data: opening the Goblin's stat modal (`.mc-overlay`) on the **LAN** tab renders **"Allies (1)"**, while the same modal on the **GM** tab renders **"Allies (16)"** for the identical server-side store. This is a fail-**open** (silent arm), not fail-closed — `handleTargetChange`'s "confirm host not wired" branch (which would log a console error and NOT arm) is never reached because the gate predicate is what evaluates false.

### Likely location
Confidence: medium-high on the mechanism, low on which exact eviction path.
- Gate predicate: `src/components/initiative/createCreatureHandlers.js` → `isFriendlyFireTarget` (line ~445) calls `getAllyList(creatureName)` from `src/hooks/useAllySelection.js` → `getRuntimeValue('Goblin','selectedAllies')` returns falsy on the runner tab → falls back to `[creatureName]`.
- Mirror-hydration gap: the runner's runtime mirror never hydrates the delegated monster's `selectedAllies` bucket. Related known laws — character-keyed bucket eviction/rescope on the enter seam (`src/App.jsx:537`, `src/hooks/runtime/useRuntimeState.js:333`, `App.character-store-rescope.test.jsx`, `useRuntimeState.evictCharacterStores.test.js`) — leave a visitor holding only its own played-character bucket. `MonsterCardModal.jsx:2547` (`useRuntimeValue(monsterName, 'selectedAllies', campaignName)`) still shows Allies (1) on the visitor tab, so the subscription is not pulling the monster's stored ally list into the non-GM mirror.

### Suggested fix
First confirm the mechanism by logging `getAllyList(creatureName)` and `hasRuntimeValue(creatureName,'selectedAllies')` inside `handleTargetChange` on a LAN-origin arm (expect: fallback `[creatureName]`, hasRuntimeValue false, while the server GET returns the 16-name list). The fix is to ensure the `selectedAllies` bucket for a **delegated/controlled monster** is synced into the controlling runner's runtime mirror (same way the runner is trusted to arm the monster's target under owner law D2), so both the Friendly Fire gate and the Allies badge read the same truth on every tab. Alternatively, gate `handleTargetChange`'s friendly-fire check to fetch the attacker's ally list from the server-authoritative store rather than a possibly-cold local mirror. Do NOT simply bypass the arm on the LAN lane — delegating monster control is intended to let the runner arm/attack (owner decision D2); the bug is only that the confirm affordance and the allies display are wrong there.

### Severity
Broken feature (the friendly-fire confirm affordance is non-functional for delegated runners) with a shared-table-trust consistency risk: a runner attacks a tablemate-ally without the safety prompt every other tab requires. The engine attack itself is by-design allowed, so this is not a rules-engine breach — but the UI affordance and the Allies count are wrong on the delegated lane, and the same predicate underpins aura/hostility/friendly-fire intent, so the mirror gap can mis-resolve ally intent there too.
