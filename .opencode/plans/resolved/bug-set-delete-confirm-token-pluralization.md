# Indoor set-delete confirm hardcodes "tokens" — reads "1 tokens" for single-token encounters

### Summary
The indoor encounter-token set-delete confirm modal (`Map.jsx:351`) hardcodes the plural noun: `Delete "X" — {count} tokens on this map?` — so a single-token encounter confirms with the grammatically wrong "1 tokens on this map?". The same feature's deploy lane pluralizes correctly (`encounterDeploy.js:122` — `token${count === 1 ? '' : 's'}`), so the codebase already owns the idiom; the confirm just never adopted it.

### Steps to reproduce
1. In test-campaign, open Maps → Open "Test Map" (indoor 20×20).
2. Save any encounter with a ONE-monster roster (Encounter Builder, or `POST /api/campaigns/test-campaign/encounters` with `selectedMonsters: [{index:'goblin', name:'Goblin', qty:1}]`).
3. Open the Items panel (toolbar "Items") → drag the saved encounter chip onto a free cell — ONE stamped token deploys.
4. Right-click the stamped token → "Delete".
5. Read the confirm modal body.

### Expected behavior
The confirm names the count with correct pluralization: `Delete "X" — 1 token on this map?` (the deploy lane's own refusal copy pluralizes the same count correctly — `the board cannot host 1 token` vs `2 tokens`).

### Actual behavior
Observed live 2027-01-01 (explore cycle 17), three separate single-token confirms (QA Sbx NPC Fallback / QA Sbx Dead Index / QA Sbx NPC Suffix probes), each rendering verbatim:

> Delete Encounter Tokens? Delete "QA Sbx NPC Fallback" — **1 tokens** on this map? The saved encounter stays in the Encounter Builder.

(The 2-token case — "2 tokens" — is correct and is the only case the test pin covers: `Map.encounter-token-confirms.test.jsx:69` pins the 3-token string.)

### Likely location
CONFIRMED by code read (single site):
- `src/components/map/Map.jsx:351` — `Delete "{title}" — {pendingSetDelete.count} tokens on this map? …` — the only hardcoded-plural site.
- The established idiom one module away: `src/services/maps/encounterDeploy.js:122` — `` `${totalUnits} token${totalUnits === 1 ? '' : 's'}` ``.
- The hex sibling confirm is NOT affected (`PlacedEncounterConfirms.jsx:36` names no count at all — "Delete the "X" placement from this map?").

### Suggested fix
Pluralize at the one site, matching the deploy lane's idiom (a tiny pure helper or an inline ternary in the modal copy). Add the 1-token case to `Map.encounter-token-confirms.test.jsx` (the 3-token pin stays; add a `count: 1` render pin reading "1 token on this map?").

### Severity
Minor UX issue — confirmed wrong copy on a confirm the GM reads before an irreversible board mutation; no data-integrity or functional impact (the count itself is honest, only the noun disagrees with it).

## Resolution

**FIXED 2027-01-01.** The original diagnosis was confirmed exactly — no drift.

### What was wrong
`src/components/map/Map.jsx:351` (the `EncounterTokenConfirmModals` hoisted component, set-delete tier) hardcoded the plural noun in the confirm body: `Delete "X" — {count} tokens on this map?`. A single-token encounter confirmed with "1 tokens on this map?". The codebase's established pluralization idiom (`${count} token${count === 1 ? '' : 's'}` — `encounterDeploy.js:122`, `mapLoadNotice.js:29`, `rulerMath.js:24`, and a dozen other sites) had simply never been adopted at this one site.

### What changed
- `src/components/map/Map.jsx` — inline ternary at the one site, matching the deploy lane's own idiom: `{pendingSetDelete.count} token{pendingSetDelete.count === 1 ? '' : 's'} on this map?`. No helper extracted (single site; an exported pure helper from a component file would trip `react-refresh/only-export-components` — the playbook's known pitfall).
- `src/components/map/Map.encounter-token-confirms.test.jsx` — added the `count: 1` render pin (`Delete "Ogre Drill" — 1 token on this map? …` + a `not.toContain('1 tokens')` discriminator); the existing 3-token pin stays unchanged.

Scope checks: grep confirmed `tokens on this map` had exactly ONE producer site (plus the test pin). The hex sibling `PlacedEncounterConfirms.jsx:36` names no count (unaffected). Map UI copy is ruleset-agnostic — no 2024 sibling lane exists.

### Verification
1. **Live repro (pre-fix), test-campaign, Playwright:** entered test-campaign → Maps → Open "Test Map" → Items panel → deployed the existing ONE-monster saved encounter "Ogre Drill" (Ogre qty:1) onto free cell (5,5) via the proven single-DragEvent drop idiom → right-clicked the stamped token's `.placed-hit-area` → Delete row → confirm modal read verbatim: `Delete Encounter Tokens? Delete "Ogre Drill" — 1 tokens on this map? The saved encounter stays in the Encounter Builder.` (screenshot `qa-repro-1-tokens-bug.png`).
2. **Live re-verify (post-fix):** clean page reload + re-enter campaign + re-open Test Map (Ogre token persisted), re-ran the exact door (Items → right-click token → Delete) → modal now reads verbatim: `Delete Encounter Tokens? Delete "Ogre Drill" — 1 token on this map? The saved encounter stays in the Encounter Builder.` (screenshot `qa-verify-1-token-fixed.png`). Confirmed the delete → stamped row removed, board clean.
3. **Unit:** `npx vitest run src/components/map/Map.encounter-token-confirms.test.jsx` → 6/6 passed (5 existing + 1 new). Full touched folder `npx vitest run src/components/map/` → 135 files / 998 tests, all passed. `npm run lint` → zero warnings.
4. **Data hygiene:** test-map.json byte-identical through the deploy+set-delete round trip (md5 `027e0208…` start==exit); `git status` clean for `public/campaigns/test-campaign/**`; Admin clears run (change-data `{}`, log `[]`, store files absent — GET-verified post browser-close).
