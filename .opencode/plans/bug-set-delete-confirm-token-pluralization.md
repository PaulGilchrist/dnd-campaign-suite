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
