# Bug: Sheet inventory item popup says "not found" for catalog items whose name contains parentheses

## Summary
Clicking an inventory item on the character sheet whose stored (and catalog) name legitimately contains a parenthesized suffix — e.g. `Ruby Dust (1,500 gp)` or `Diamond Dust (100 gp)` — always answers `Item details not found in database.` even though `public/data/equipment.json` carries that EXACT full name as a row. The lookup strips everything after the first `(` (a heuristic meant for quantity suffixes like `Arrows (10)`) and never falls back to the full stored name.

## Steps to reproduce
1. In `test-campaign` (GM/localhost), open the `AasimarTest` sheet (sidebar → AasimarTest). Its disk `inventory.backpack` is `["Poisoner's Kit", "Ruby Dust (1,500 gp)", "Diamond Dust (100 gp)", "Quarterstaff"]`.
2. Scroll to the **Inventory** section. Click `Ruby Dust (1,500 gp)` in the Backpack row.
3. Observe the result popup body.
4. Control clicks: `Poisoner's Kit`, `Quarterstaff`, and the Equipped `Shortsword`.
5. (Data proof) `python3 -c "import json; print([e['name'] for e in json.load(open('public/data/equipment.json')) if 'Dust' in (e.get('name') or '')])"` — the catalog rows `Diamond Dust (100 gp)` and `Ruby Dust (1,500 gp)` exist byte-exact.

## Expected behavior
The popup renders the catalog details for the item (name, Cost/Weight/Category lines) exactly as the plain-name items do, because the stored backpack string IS the catalog name.

## Actual behavior
- `Ruby Dust (1,500 gp)` popup: `Ruby Dust (1,500 gp) | Item details not found in database.`
- `Diamond Dust (100 gp)` popup: `Diamond Dust (100 gp) | Item details not found in database.`
- Controls all land honest catalog detail (`Shortsword → Cost: 10 gp | Weight: 2 | Category: Weapon`, etc.). Zero console errors; the refusal is a silent copy, no failed network request.

Secondary effect with the same root cause: the itemMeta description lookup is keyed on the STRIPPED name too (`getItemMeta(playerStats.inventory, lookupName)`), while `renderItems` keys meta on the FULL stored name — so a parenthesized item loses any `itemMeta` description in the popup while its `×N` quantity chip (rendered off the full name) still displays.

## Likely location
Confident: `src/components/char-sheet/CharInventory.jsx`.
- `handleItemClick` (~line 97-104): `const parenIndex = itemName.indexOf('('); if (parenIndex > 0) lookupName = itemName.substring(0, parenIndex).trim();` — unconditional strip, full name never tried.
- `findEquipmentItem` (~line 66-82): normalizes spaces to `-` and compares name/index EXACTLY with only singular/plural `s` fuzz around the stripped input; `Ruby Dust` matches neither `ruby-dust-(1,500-gp)` by name nor index, and the `+/-'s'` fuzz cannot bridge it.

## Suggested fix
Make the resolution a two-pass lookup: try `findEquipmentItem(equipmentData, itemName)` with the FULL stored name FIRST, then fall back to the paren-stripped name (preserving the `Arrows (10)` → `Arrows` behavior). Apply the same full-name-first order to the `getItemMeta` call so popup meta descriptions resolve consistently with the list's `×N` chip keying. The full-name-exact pass is byte-cheap (linear scan already performed per click) and cannot regress the quantity-suffix case (a stored name with a quantity suffix won't exact-match, so it falls through to the stripped pass unchanged).

## Severity
Minor UX issue / mildly dishonest data display: the sheet flatly claims a real catalog item "is not found in database." Rules behavior is unaffected (the spell material gate uses its own strict full-string backpack match, not this fuzzy popup lookup), and no state is corrupted — but the copy is confidently wrong for every catalog item with a parenthesized name, which is the whole `* Dust (N gp)` material family.

## Resolution
FIXED 2026-12-02 (fix run, HEAD at `7afebc22e` era). Root cause confirmed exactly as diagnosed: `handleItemClick` in `src/components/char-sheet/CharInventory.jsx` stripped everything after the first `(` unconditionally and `findEquipmentItem` (name/index exact after space→`-` normalization, ±`s` fuzz) never saw the full stored name, so catalog rows whose real names contain parentheses (`Ruby Dust (1,500 gp)`, `Diamond Dust (100 gp)` — verbatim `equipment.json` rows) always answered `Item details not found in database.` The secondary `itemMeta` asymmetry (meta looked up by the STRIPPED name while `renderItems` keys the `×N` chip on the FULL name) also fired.

**Fix (as suggested in the bug file — two-pass, full-name-first):** `handleItemClick` now tries `getItemMeta` and `findEquipmentItem` with the FULL stored name first, falling back to the paren-stripped name only when the full name misses (preserving the `Arrows (10)` → `Arrow` quantity-suffix lane and its plural fuzz). Files changed:
- `src/components/char-sheet/CharInventory.jsx` — `handleItemClick` reworked to full-name-first + stripped-name fallback for both the meta and the equipment lookups; comments record the two-pass law.
- `src/components/char-sheet/CharInventory.parenthesized-catalog-names.test.jsx` — NEW regression test (4 cases): parenthesized catalog name resolves with Cost/Weight/Category; exact full-name row WINS over a stripped-prefix row; `Arrows (10)` still falls back to the stripped + plural-fuzz lane; `itemMeta` keyed on the full stored name resolves (and the `×3` chip shares the span text — click locator is regex).
- No dual-ruleset twin: `CharInventory.jsx` is edition-agnostic (single shared component). Other paren-strip sites checked: `CharSheet.jsx` `applyRovingSpeeds` already tries `eq.name === parsedName || eq.name === itemName` (both shapes, unaffected); `attackCalc.js`/`speedUtils.js`/`mageArmorService.js` strips are equipment-weight/speed lanes keyed on their own name forms — out of scope.

**Verification:**
- Vitest: new test 4/4 green; folder run `npx vitest run src/components/char-sheet/CharInventory` → 9 files / 33 tests all green (the existing `popup.test.jsx` "Rations (10) → Ration" compound pin and `itemMeta`/`itemLookup`/`edgeCases` siblings all hold). `npm run lint` → zero warnings.
- Live repro re-run in `test-campaign` on the AasimarTest sheet (localhost, `npm run dev:locked`): `Ruby Dust (1,500 gp)` popup now renders `Cost: 1500 gp | Weight: 0.1 | Category: Material` and `Diamond Dust (100 gp)` renders `Cost: 100 gp | Weight: 0.1 | Category: Material` (catalog rows byte-correct). Controls unchanged: `Poisoner's Kit` (50 gp/2/Adventuring Gear), `Quarterstaff` (2 sp/4/Weapon), `Shortsword` (10 gp/2/Weapon). Quantity-suffix sanity leg via sanctioned TEMP rig (AasimarTest backpack + `Arrows (10)`, backup `/tmp/AasimarTest.json.bak-fixparen`): click resolved to the `Arrow` catalog row (`Cost: 1 gp | Weight: 1 | Adventuring Gear`) — fallback intact. Char file restored byte-exact `3bfe7ecaf04fc37c4883b340e2cff0f1`, `git status --porcelain public/` EMPTY. Zero console errors/warnings all session.
- Cleanup: closed-tab admin clears — change-data GET `{}`, log GET `[]`, disk `character-change-data.json` + `campaign-log.json` ABSENT, data dir back to the 10-file baseline; dev pair killed, :80/:5173 dark, zero campaign-lock denials.
