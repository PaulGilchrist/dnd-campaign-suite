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
