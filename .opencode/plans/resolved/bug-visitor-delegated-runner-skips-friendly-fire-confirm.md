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

## Resolution

**FIXED 2026-12-02** (fix run). Files changed: `src/App.jsx` (fix), `src/App.enter-seam-bucket-adopt.test.jsx` (4 regression pins added).

### What was actually wrong
The bug file's mechanism read was correct (`getAllyList` self-only fallback on the runner tab), and the mirror-hydration gap was confirmed — but the "which eviction path" question resolves to **no eviction at all: the bucket simply never arrives on a fresh tab**. Precise root cause, live-proved this run:

1. Per-creature change-data buckets hydrate a client mirror through exactly two lanes: that tab's OWN `setRuntimeValue` write, or a live `change-<c>-<key>` SSE echo received **while the root mirror `Subscriber` is mounted**.
2. The SSE CONNECT replay DOES carry the monster's bucket — a raw `EventSource` probe on the LAN tab received `change-test-campaign-Goblin` with the 16-name `selectedAllies`. It is lost client-side: the campaign EventSource opens during the enter-gate window (first App-level subscriber wins — e.g. `useCampaignMeta`), while the root mirror `Subscriber` (App.jsx) only mounts AFTER `combatSummaryLoaded` flips, and `sseClient.js` keeps **no late-subscriber buffer** (the same face the 2026-12-01 save-prompt replay-miss bug `56d2db595` worked around with mount-time snapshot adoption).
3. The App enter-seam adoption (`adoptCharBucketsFromEntry`) seeds buckets for **roster characters only** (campaigns with character files). EB-joined monsters have no file → their bucket is adopted by nobody on a fresh tab. The GM tab looked right only because its own allies-editor write hydrated its own mirror — which is also why the GM-vs-LAN split was never a reload-cure.

So the defect is tab-origin-independent (a reloaded GM tab shows the same Allies (1) + silent arm); the LAN tab is just where nobody can ever author the write (the allies editor is GM-only), making it permanent there.

### The fix (pattern-conformant, mirror hydration — not a gate bypass)
`adoptCharBucketsFromEntry` (src/App.jsx) now ALSO adopts every present board row's server bucket from the SAME single entry snapshot: `for (const row of snapshot.combatSummary?.creatures || []) { if (isSecondTurnEntry(row)) continue; seedCharServerKeys(row.name, snapshot[row.name]); }`. This mirrors the established lanes exactly:
- memory-only set-if-absent (`seedCharServerKeys`, skipSync law — never re-POSTs);
- zero extra fetches (joins the ONE enter-seam GET — single-GET law);
- lands BEFORE the enter gate opens (the ordering law the roster lane already serves), so the FF gate, the modal Allies badge (`MonsterCardModal.jsx:2547 useRuntimeValue`), and the allegiance-override lanes read server ally truth on EVERY tab;
- Second-Twin synthetic rows are skipped per the ST candidate-list law (their state lives under the holder — a phantom `(Second Turn)` store never materializes; pinned).

Chosen over the bug file's alternative (server fetch inside `handleTargetChange`) because the gate is synchronous and the display lane would still be wrong; owner law D2 (runner may arm/attack the delegated monster) is untouched — only the cold mirror was fixed. No origin gate was added or removed anywhere.

### Verification
**Live two-tab re-verify (localhost GM vs `192.168.0.224` isolated-context LAN tab, dev pair `CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter' npm run dev`, Vite :5173):**
- Pre-fix repro re-run first: LAN tab silent-armed `AasimarTest` (no dialog, `targetName` written on the first shot, mirror `hasRuntimeValue('Goblin','selectedAllies')=false`, modal "Allies (1)") — bug face confirmed before touching code.
- Post-fix, fresh LAN-tab entry: mirror hydrates at the seam (`allyCount 16` before any click); arming `AasimarTest` raises the SAME `#friendly-fire-confirm-title` dialog ("Friendly fire: AasimarTest is on Goblin's ally list. Arm them as the target anyway?", `Cancel`/`Yes, Arm Target`), select stays `""` while open (fail-CLOSED). Cancel → zero write, select reverts; re-arm re-fires the dialog (no latch); `Yes, Arm Target` → `combatSummary` `targetName=AasimarTest` + exactly ONE `friendlyFire:true` "Target Selection" row attributed to the SUBJECT: "Goblin armed AasimarTest as a target — AasimarTest is on Goblin's ally list (friendly fire confirmed)."
- LAN stat modal now reads **"Allies (16)"** (was "Allies (1)").
- Adjacent behavior unchanged: scoped-PATCH dropping `FeyRanger` from the list live-updated the mounted runner mirror (echo lane) and arming the off-list name stayed SILENT (hostility flip removes the gate, by design); re-listing restores the prompt; the GM tab's own dialog lane byte-unchanged. Zero console errors on both tabs.

**Tests/lint:** `src/App.enter-seam-bucket-adopt.test.jsx` 9/9 (4 new pins; RED-first proved — disabling the new loop fails the 2 adoption pins, the no-bucket + ST-skip guard pins hold either way); all 23 `src/App.*.test.jsx` files 162/162; initiative folder 141 files/992 tests; hooks folders 14 files/207 tests; `npm run lint` zero warnings; `no-timers-guard` OK; full `npm run test:run` **3686 files / 37466 tests passed** (fully green).

### Playbook law sharpened (in-place)
`docs/test-setup-playbook.md` §2 visitor-alley bullet: the "per-creature buckets hydrate only via own write or live echo while mounted — enter snapshot does not fill them" law is now superseded — board rows' buckets ride the ENTER SNAPSHOT; live echo keeps updating mounted tabs.
