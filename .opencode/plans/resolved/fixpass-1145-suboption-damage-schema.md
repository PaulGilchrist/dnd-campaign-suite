# fixpass #1145 — B4: spell-data sub-option-damage schema (OWNER-MANDATED BUILD '4: Build')

**Date:** 2026-12-22 · **Lane:** LOCAL · **Fences honored:** spellCalc.js untouched (#1140), #1144/#1146 sets untouched, monsters.json/feats.json/spellGates.js untouched, public/campaigns/** never touched, docs/automations-manifest.json untouched. Cold-disk verified twice via bounded `lsof -nP -iTCP:80 -sTCP:LISTEN` (0 listeners) before the data edits.

---

## 0. THE HEADLINE FINDING — the app's two editions carried INVERTED spell names

The queue line names "Bigby's Hand" (5d8 Force / 4d6+mod crush) and "Arcane Hand" as items to author. Multi-source book verification (§2) establishes:

- **2014 PHB p.218 = "Bigby's Hand"** (Clenched Fist **4d8 force**; Grasping-Hand crush **2d6 + spellcasting mod** bludgeoning; higher levels **+2d8 fist / +2d6 crush** per slot above 5th; Wizard-only).
- **2024 PHB / SRD 5.2.1 p.110 = "Arcane Hand"** (Clenched Fist **5d8 Force**; crush **4d6 + spellcasting mod** Bludgeoning; higher levels **+2d8 / +2d6** per slot above 5th; Sorcerer+Wizard). The official SRD 5.2.1 contains ZERO occurrences of "Bigby".

They are **ONE spell across editions** — and the app's datasets had the names **swapped**: the 5e row ("Arcane Hand") carried 2014 text under the 2024 name; the 2024 row ("Bigby's Hand") carried the 2014 name with half-2024 text (damage field 5d8 ✓, description 1d8 ✗) and half-2024 upcast (1d8-only ✗). The queue's own values (5d8 / 4d6+mod / +2d8) are the **2024** book values — the filer had read the app's inverted naming. The rename swap is a Class B book-text correction (§5) and is flagged prominently for orchestrator visibility because it inverts the queue's phrasing.

---

## 1. SCHEMA DESIGN — what shipped vs what STOPPED for the owner

### 1a. Shipped (bounded faces — every one rides an existing adjudicated shape)

**The B4 schema's working resolution has TWO canonical carriers, both pre-existing shapes — no parallel system was invented:**

1. **Per-RAY typed damage → the `automation` handler lane** (Prismatic Spray, both editions). The 2024 row's shape (SP-092 commit 2dec3eff3 + #1046/#1049 lineage) is the adjudicated proven form: `damage: null` + `automation: { type: 'prismatic_spray', saveType, damage, saveDc }` → `prismaticSprayHandler` resolves each ray with its OWN type from the ray table (`PRISMATIC_RAYS`), per-ray immunity, per-ray dcSuccess. The 5e row **joined that exact shape** (Class C family extension — identical instance, formula parameterized by `auto.damage`): `damage: '10d6'` (5e book value), per-ray 10d6 Fire/Acid/Lightning/Poison/Cold + Indigo/Violet status rays. **Zero engine code changed** — the handler and its HANDLER_MAP dispatch (automation/index.js:586) already existed; the 5e row now dispatches through them like the 2024 row.
2. **Option-face damage that is NEVER a cast burst → the LANE GZ cast-burst fence roster** (#1011/#1009/#1014 adjudicated shape — "zone/aura/ward/rider rows whose disk damage bytes are a trigger payload, never a cast burst; the honest end state is ZERO in-app cast-time damage — GM-adjudicated"). The 2024 Arcane Hand row (fist/crush are Bonus-Action options on later turns; the hand is a persistent object) and the 2024 Conjure Celestial row (lights shine on movement/entry/turn-end, "only once per turn") joined the roster. Their row-level damage/dc/attack_type bytes are now **display-only option-face artifacts** (the #1014 "STAMPS STAY" precedent), and the bogus cast-time bursts they fabricated (2024 Arcane Hand: cast-time STR-save 5d8 Force; Conjure Celestial 2024: cast-time DEX-save AoE Radiant) are silenced.

### 1b. STOPPED — the sub-option container FORK (owner short-list; NOT picked unilaterally)

The queue's core deliverable — a structured per-SUB-OPTION damage carrier for the Bigby's-Hand/Arcane-Hand faces (Clenched Fist vs Grasping-Hand crush; and Conjure Celestial's Healing vs Searing) — hits a **semantics fork** (charter hard gate 3: "what a field means / how lanes route"). Multiple legitimate designs with different lane semantics:

- **Option 1 (build recommendation): `damage.options[]`** — a new container key INSIDE the existing `damage` object; each entry carries ONLY existing row vocabulary: `{ name, attack_type?, damage_type?, damage_at_slot_level?, dc?, heal_at_slot_level? }`. Sole canonical carrier; the row-level conflation bytes migrate into it (no-legacy law, same change); the fence already silences the cast lane; display shows no single chip until the display lane learns options (follow-on); a future option-resolver handler reads options at resolution time. Payload for the fork: 5e Bigby's Hand `{Clenched Fist: attack_type melee, Force, {5:'4d8'…9:'12d8'}} + {Grasping Hand: Bludgeoning, {5:'2d6 + MOD'…9:'10d6 + MOD'}}`; 2024 Arcane Hand `{Clenched Fist: melee, Force, {5:'5d8'…9:'13d8'}} + {Grasping Hand: Bludgeoning, {5:'4d6 + MOD'…9:'12d6 + MOD'}}`; 2024 Conjure Celestial `{Searing Light: Radiant, {7:'6d12',8:'7d12',9:'8d12'}, dc{DEX,half}} + {Healing Light: heal_at_slot_level {7:'4d12 + MOD',8:'5d12 + MOD',9:'6d12 + MOD'}}` (the '+ MOD' token is established vocabulary — ledger #7 Shape A, spellDamageUtils.resolveDamageModToken). Note: when a row gains `damage.options`, the **5e Bigby's Hand row will need a fence entry too** — `spell.damage` becomes truthy, so an unfenced cast trips the noSavePath F4 guard ("damage but no attack_type" loud refusal) on a legitimate row. Recorded here so the fork's landing change includes it.
- **Option 2: `automation.options[]` with per-option damage payloads** — rides the Imprisonment precedent (2024/spells.json:7745 `automation.options` exists as label labels; imprisonmentHandler.js:89 consumes `auto.options?.[0] || 'Slumber'`). But these rows have NO automation type — an automation block without a dispatchable type is inert/misleading (it implies dispatch), and the handler would need the type authored anyway.
- **Option 3: row-level primary face + options for the remainder** — hybrid; violates the one-canonical-shape law (two shapes for one concept).

**Unresolved semantics the fork must settle:** (i) which faces live row-level vs in options; (ii) display semantics (per-option chips? no chip?); (iii) the option-RESOLUTION lane (a Bigby's-Hand handler with hand persistence + bonus-action cadence + grapple state; Conjure Celestial's per-turn light chooser) — **feature-scale, outside B4's "minimal consumption" constraint**, and the reason the fence's honest-zero GM-adjudicated state is the correct bounded end-state today.

---

## 2. MULTI-SOURCE BOOK VERIFICATION PER AUTHORED VALUE

**Primary source (pdftotext-verified at fix time):** official SRD 5.2.1 (media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf, 6 MB, fetched + extracted to text). "Bigby" appears NOWHERE in the document; "Arcane Hand" appears at the spell index + its entry (p.110).

| Row · field | Authored value | Sources |
|---|---|---|
| 5e row · name/index | "Bigby's Hand" / bigbys-hand | 2014 PHB p.218 (dndspellslist.com "Page: 218"); dnd-5e.fandom.com/wiki/Bigby's_Hand; worldanvil.com; arcaneeye.com/dnd-spells/bigbys-hand-5e; thievesguild.cc spellid=31; private-5e.wikidot.com spell:bigby-s-hand; dungeons.fandom.com; cos.nathanorick.com — 8 unanimous 2014-era sources |
| 5e row · description/higher_level | UNCHANGED (already 2014-book-true: 4d8 force fist; 2d6+mod crush; +2d8/+2d6 higher; Str 26/Dex 10; "an eggshell and a snakeskin glove"; Wizard-only) | Same 8 sources + the row's own bytes (verified verbatim) |
| 2024 row · name/index | "Arcane Hand" / arcane-hand | SRD 5.2.1 p.110 "Arcane Hand — Level 5 Evocation (Sorcerer, Wizard)" (pdftotext); open5e.com "Arcane Hand (SRD-2024)"; roll20.net "Arcane Hand \| D&D 2024"; pocketdm.com.br/spells/arcane-hand ("Also known as Bigby's Hand") |
| 2024 row · desc fist dice | "5d8 Force damage" (was 1d8) | SRD 5.2.1 p.110 verbatim: "On a hit, the target takes 5d8 Force damage."; roll20 2024 compendium "5d8 Force damage"; pocketdm SRD-5.2 card "5d8 Force damage"; the queue line's own "5d8 Force". The app's pre-fix "1d8" matches NO source (an early fragment of the SRD 5.2.1 PDF text layer showed "1d8 Force damage to the target" on p.73 — a DIFFERENT spell's text; the pdftotext extract of the Arcane Hand entry itself reads 5d8). |
| 2024 row · crush face | "4d6 plus your spellcasting ability modifier" Bludgeoning (description — pre-existing, verified) | SRD 5.2.1 p.110 verbatim; pocketdm; queue line "4d6+mod" |
| 2024 row · higher-level clause | SRD verbatim: "The damage of the Clenched Fist increases by 2d8 and the damage of the Grasping Hand increases by 2d6 for each spell slot level above 5." (was fist-only +1d8) | SRD 5.2.1 p.110 verbatim; pocketdm (same clause); queue line "+2d8/slot above 5" |
| 2024 row · damage ladder | {5:'5d8', 6:'7d8', 7:'9d8', 8:'11d8', 9:'13d8'} (was {5:'5d8'} only) | Base 5d8 (SRD 5.2.1) + "+2d8 per slot above 5th" arithmetic: 6th=7d8, 7th=9d8, 8th=11d8, 9th=13d8 |
| 2024 Conjure Celestial · damage ladder | {7:'6d12', 8:'7d12', 9:'8d12'} Radiant (was {7/8/9:'4d12'} — the HEALING face's value mis-stamped as damage; the row's own description pinned "6d12 Radiant" — an internal contradiction) | SRD 5.2.1 verbatim: "Searing Light. The target makes a Dexterity saving throw, taking 6d12 Radiant damage on a failed save or half as much damage on a successful one." + "Using a Higher-Level Spell Slot. The healing and damage increase by 1d12 for each spell slot level above 7."; roll20 2024 compendium; pocketdm; thievesguild spellid=714; demiplane nexus; arcanalabshop; the queue line "6d12 Radiant DEX-save"; dnddiceroller.com ("+1d12 per slot above 7" — the scaling claim CONFIRMED by the SRD text) |
| 5e Prismatic Spray · automation.damage | '10d6' per damage ray | The row's own 2014 ray table (Red 10d6 fire … Blue 10d6 cold — verified verbatim in the description bytes); the damage-regression test's RAW pin ("5e twin stays 10d6 per RAW"); the 2024 twin's 12d6 (SP-092) confirms the per-edition formula split |
| 5e Prismatic Spray · ray mechanics | UNCHANGED ray table (8 rays; Indigo restrained+CON×3; Violet blinded+WIS→banish; Special double-ray) | Row description bytes (2014 table, verified verbatim) — identical structure to the handler's PRISMATIC_RAYS (2024); the handler is edition-agnostic except auto.damage |

**Rename blast-radius census (clean):** `grep -rn "Bigby|bigbys-hand|Arcane Hand|arcane-hand|Conjure Celestial|conjure-celestial"` across src+server → ONE hit: `castableRowTestId.test.js:14` — a FICTIONAL fixture ("Bigby 10 Hands" → slug 'bigby-10-hands'), not the spell row (ran green). public/campaigns/** → zero references (read-only census; never touched). monsters.json → one flavor-text "—Bigby" (Annam lore), no spell reference. No monster Spellcasting row casts any touched spell (Prismatic Spray census re-confirmed: zero; #1098's claim holds).

---

## 3. ENGINE CONSUMPTION MAP (the census)

Spell-damage resolution lanes, verified at current bytes:

1. **Player generic cast lane** — `spellCastService/execution/index.js` hub: `resolveCastDamage` (:66-80, reads `damage.damage_at_slot_level` via `spellDamageUtils.resolveSpellDamageWithTypes`) → early trigger chain (:1152-1229: modal spells → **handleGenericAutomation** (:1190, dispatches `automation.type` through HANDLER_MAP) → GZ legs incl. **handleCastBurstFence** (:1228)) → no-damage path (:1240) → dc gate (:1279 → `savePath.js` → AoE `saveAttackAoe` modal or single-target `rollDamage`) → `noSavePath.js` (F4 guard :131: "damage but no attack_type" = loud refusal, the class backstop). **Consumed by this fixpass:** Prismatic Spray 5e now dispatches at handleGenericAutomation (prismatic_spray registered, automation/index.js:586) and NEVER reaches the dc gate/typeless face; Arcane Hand 2024 + Conjure Celestial 2024 are consumed by the fence leg BEFORE the dc gate.
2. **Player free-cast automation lane** — `spellCastHandler.js` `handle()`: typeless-formula guard (:568, #1098 landed) refuses formula-bearing rows without `damage_type` (popup + refusal row, zero writes). **Unchanged** — the guard stays for genuinely corrupt rows (queue law); its census comment updated (the lone historical exception is retired; ZERO typeless formula rows remain in the spell DB).
3. **Save-damage lane** — `saveProcessing.js` `applySaveOutcome` (:965-987): `autoDamageFormula` without `autoDamageDamageType` refuses loudly (the #1098 save-lane twin). **Unchanged** — comment updated (same census retirement). The monster-ability lane never cast Prismatic Spray (census).
4. **Dedicated handler lane** — `prismaticSprayHandler.js` (both editions now): ray table, per-ray immunity at application (#34(iii)/#1046), condition-immunity consult (#1049 — edition-wide), per-ray dcSuccess ('half' damage rays / 'none' status rays — the row's dc field is display-only on this lane), indigo/violet recurring-save tracking + clearAllExpirationEffects cleanup + saveResultHandlers (all pre-existing, edition-agnostic).
5. **Display lanes** (NOT extended by this fixpass — fork follow-on): spell-sheet damage chips / upcast previews read row-level `damage_at_slot_level` (spellCalc.js — FENCED, #1140; useSpellMetamagicGates.js:32; SpellDetailPopup). Effects of this fixpass: 5e Prismatic Spray loses its "10d6" chip (mirrors the 2024 twin's existing damage:null display); 2024 Arcane Hand's chip gains the full ladder; 2024 Conjure Celestial's chip reads the book-true searing ladder.

**spellCalc.js: NOT touched** (fence honored). No consumption face genuinely required a spellCalc change — the Prismatic Spray retirement is data-side (the row leaves the typeless formula lane entirely) and the fence silences the option rows before any ladder read.

---

## 4. PRISMATIC SPRAY PER-RAY RESOLUTION — the refusal-retirement boundary

- **Before:** 5e row = the spell DB's ONLY typeless formula row (`damage.damage_at_slot_level['7']='10d6'`, no `damage_type`). Free-cast lane: #1098 refused it LOUDLY (the law-true interim). Normal cast lane: the typeless `''` type flowed to the AoE save modal and applied 10d6 with NO resistance matching (silent typeless — the loud refusal existed only in the free-cast lane; recorded precisely for the orchestrator).
- **After:** the row joined the 2024 twin's automation shape; casts dispatch `prismaticSprayHandler` → per-target d8 ray roll → per-ray TYPED resolution (10d6 Fire/Acid/Lightning/Poison/Cold with per-ray immunity + DEX-save-half; Indigo/Violet status rays with the pre-existing tracking lanes). The typeless formula face is RETIRED (damage → null — one canonical shape per edition). **The refusal itself is NOT retired** — spellCastHandler:568 + saveProcessing:983 stay as corrupt-row guards (census comments updated to record the retirement; the no-fallback law is untouched). Boundary: genuinely corrupt typeless rows still refuse loudly; the only historical typeless row no longer exists.
- **Pin migration (strongest form, never delete-to-pass):** `prismaticSprayHandler.damage-regression.test.js` "5e twin" pin flipped from `automation falsy + damage_at_slot_level['7']='10d6'` (the pre-schema typeless face) to `automation toMatchObject({type:'prismatic_spray', saveType:'DEX', damage:'10d6', saveDc:'spell_save_dc'}) + damage toBeNull() + description 10d6-fire` — the 10d6 RAW pin SURVIVES, relocated to the carrier that now owns it. The #1098-era corrupt-fixture pin (spellCastHandler.damage.test.js — "Scorching Ray" typeless fixture → refusal) is UNTOUCHED and green (the guard lives on for corrupt rows). The MA-1850-era Archlich pins are monsters.json-lane (unrelated to this schema; untouched).

---

## 5. DATA DIFFS (markers-only, JSON-valid, cold-disk; both files re-parsed VALID post-edit)

**public/data/spells.json (5e):**
1. Prismatic Spray: `"damage": {damage_at_slot_level:{"7":"10d6"}}` → `"damage": null`; appended `"automation": {type:"prismatic_spray", saveType:"DEX", damage:"10d6", saveDc:"spell_save_dc"}` (row-tail position, mirroring the 2024 twin + the #1129 circle_of_power precedent).
2. Arcane Hand row: `"index":"arcane-hand","name":"Arcane Hand"` → `"index":"bigbys-hand","name":"Bigby's Hand"` (PHB p.218).
**public/data/2024/spells.json:**
3. Bigby's Hand row: `"index":"bigbys-hand","name":"Bigby's Hand"` → `"index":"arcane-hand","name":"Arcane Hand"` (SRD 5.2.1 p.110); description "1d8 Force" → "5d8 Force"; higher-level clause → SRD verbatim (+2d8/+2d6); damage ladder {5:'5d8'} → {5:'5d8',6:'7d8',7:'9d8',8:'11d8',9:'13d8'}.
4. Conjure Celestial: damage ladder {7/8/9:'4d12'} → {7:'6d12',8:'7d12',9:'8d12'} (the 4d12 was the Healing face's value mis-stamped as damage — Class B).
**Untouched on the touched rows (fork-dependent, recorded):** 2024 Arcane Hand row-level `dc{STR,none}` (the Forceful-Hand face conflation — display-only post-fence, #1014 "STAMPS STAY"), `attack_type:'melee'`, `status_effects:['Grappled']`; 5e Prismatic Spray `dc{DEX,'other'}` (handler hardcodes per-ray dcSuccess; 'other' is the 5e dataset's display enum — out of scope, observation); 5e Bigby's Hand remains description-only (no damage field — the 2014 fist/crush values live in the book-true description text; the structured faces await the §1b fork, WITH the F4/fence note).
**Pre-existing tree churn (NOT mine):** `public/data/spells.json` also carries an uncommitted Land-druid `automation.duration` hunk from a prior landed fixpass (present before this fixpass started; left byte-identical).

## 6. ENGINE EDITS + PIN MIGRATIONS

1. **triggerSpellsGz.js** (Class C roster extension, book-cited comments): `CAST_BURST_FENCE_SPELLS += 'arcane hand'` (UNQUALIFIED — post-rename the name is 2024-only; the 5e row is 'Bigby's Hand', a different name, and carries no damage/dc/attack_type bytes); `CAST_BURST_FENCE_EDITION_QUALIFIED += ['conjure celestial', ['2024']]` (the 5e twin DIVERGES — a no-damage summon whose honest no-op lane the fence must never claim; #1011 edition-qualified shape; the validate-first rules-read refusal face is pre-existing).
2. **earlyReturns-generic.test.js** (the #1129/#1135 generic-full-file-census lesson): 5e consumed **42 → 43** with the full evidence chain in the history comment (Prismatic Spray gained automation.type → routed through the generic lane → prismatic_spray registered in HANDLER_MAP; 2024 stays 79 — the 2024-side edits add NO automation; the fence additions are cast-lane consumption invisible to the routing census). DECLINED lists unchanged; castCount (row-count invariant 341+394) verified.
3. **triggerSpellsGz.test.js**: new co-located describe (#1145 idiom) — 'arcane hand' unqualified consumption (any rules read), case-insensitive gate, Conjure Celestial 2024-only consumption + 5e-negative twin, 5e "Bigby's Hand" needs-no-fence negative, dishonest-rules loud-refusal face (2 calls, names the spell, "refusing to fence").
4. **prismaticSprayHandler.damage-regression.test.js**: 5e-twin pin migrated (§4) + header comment.
5. **Census-comment retirements** (comment-only, guards untouched): spellCastHandler.js ×2 (resolveSpellDamageType + handle guard), saveProcessing.js (applySaveOutcome), prismaticSprayHandler.js (lane comment — "2024-ONLY" → BOTH-editions).

---

## 7. VERIFICATION — RAW NUMBERS PER RUN

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | prismaticSprayHandler family (damage-regression, rays, save-results, summaries, handle, helpers, cast-immunity) | 7 | 100 | 0 |
| 2 | triggerSpellsGz + earlyReturns-generic (CANARY) + execution.laneGz + castableRowTestId | 4 | 93 | 0 |
| 3 | spellCastHandler.damage (#1098 typeless-refusal pins) + spellCastHandler.resourceCost + CharacterCreationWizard ruleset-switch ×2 | 4 | 47 | 0 |
| 4 | earlyReturns-noDamage.arm-reachability.census + attackLane-cast-row-count + classifyBucket.2024-audit (full-file census trio) | 3 | 50 | 0 |
| 5 | saveProcessing.typeless-save-damage-refusal + saveProcessing.secondary-save-damage | 2 | 7 | 0 |
| 6 | spellCalc (read-only sanity — data consumer; #1140's files NOT edited) + automation/index.webDispatch (HANDLER_MAP dispatch) | 2 | 35 | 0 |
| **Total** | | **22** | **332** | **0** |

JSON validity: both data files re-parsed VALID post-edit. Authored-state verification: node readback of all four rows (§5 values confirmed byte-exact). **`npm run lint`: CLEAN (zero warnings, --max-warnings 0).** Full suite NOT run (orchestrator checkpoint sweep — per dispatch).

---

## 8. FOLLOW-ONS TRIAGED PER THE CHARTER

**Owner short-list (hard gates):**
1. **THE §1b SCHEMA CONTAINER FORK** — `damage.options[]` (recommended) vs `automation.options[]` vs hybrid; + the option-resolution lane (feature-scale) + display semantics. When it lands: the 5e Bigby's Hand row needs a fence entry (F4 note, §1b) and the row-level conflation bytes migrate (no-legacy).
2. **Pinned Class A fallback tensions (charter: pinned contracts are EXCLUDED from auto-dispatch — REPORTED, not flipped):** (a) `prismaticSprayHandler.js:100` `auto.damage || '12d6'` — pinned by damage-regression "falls back to 12d6 when automation omits damage"; now DOUBLY stale (both editions author auto.damage: 12d6/10d6 — the fallback is production-dead and would fabricate the 2024 formula for a hypothetical 5e row); (b) `imprisonmentHandler.js:89` `auto.options?.[0] || 'Slumber'` — same family (takes options[0]='Burial'?? + fabricates 'Slumber'), adjacent-lane observation only.
3. **2024 Arcane Hand row-level conflation bytes** (dc{STR}/attack_type/status_effects) — keep-vs-migrate is fork-dependent (§5); kept now per the #1014 "STAMPS STAY" precedent.

**Auto-dispatch classes recorded (no new dispatch needed this pass):**
- Class C (completed here): the two fence-roster additions + the Prismatic Spray 5e join.
- Class C (fork-dependent, recorded): the 5e Bigby's Hand fence entry when its options schema lands.
- Observations (not queued): the 5e Prismatic Spray `dc_success:'other'` display enum (untouched — out of scope); the Conjure Celestial 2024 **Healing Light face** (4d12+MOD, +1d12/slot — SRD-verified; NOT in the queue's scope line; first payload candidate for the §1b fork); the normal cast lane's typeless face is now census-unreachable for real rows (zero typeless formula rows remain) — the free-cast + save-lane guards stay as corrupt-row backstops.

**STOPPED for the owner (hard-gate discipline):** the §1b fork — completed everything bounded (Prismatic Spray per-ray resolution, the renames, the 2024 value corrections, the fence silencing of both bogus cast bursts, the census/pin migrations), did NOT pick the sub-option container unilaterally.
