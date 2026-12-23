// ── LANE GZ (GX4=C owner ruling 2026-11-30) ─────────────────────────────
// Hour-scale spell cast legs with NO disk automation block (census: rows
// quoted per handler; authoring disk bytes would be a NEW owner sanction —
// public/** off-limits), so the automation token is SYNTHESIZED in code
// exactly like the longstrider/heroism twins in ./triggerSpells.js consume
// the row's existing fields (level, school, components, duration,
// description).
//
// Why a sibling module instead of legs inside ./triggerSpells.js: 19
// spellCastService hub tests mock './triggerSpells.js' with exhaustive
// export factories — adding names to that module's surface breaks every
// mocked cast in all 19 files (S64 note, fixpass#1175: the census is 19,
// not the 22 this comment once claimed — vi.mock triggerSpells grep census
// 2026-12-22; #1173's O-3 finding). A dedicated un-mocked sibling keeps those
// pins byte-identical while the legs still sit on the same chains, at the
// same seams, with the same handled-result contract.
//
// WIND WALK is deliberately ABSENT here — size-deferred at this lane (form
// change/revert machinery census in the GZ report); its cast keeps today's
// log-only behavior rather than a half-model.
//
// LANE GZ FAMILY EXTENSION (owner ruling 2026-12-21 — ORCHESTRATOR
// ADJUDICATION LEDGER #4, DECIDED (a)): the cast-time-burst fence lives at
// the bottom of this module — the same proven consumption-leg shape (name
// gate, early chain, handled-result contract) applied to every seam-reaching
// zone/aura/ward/rider row the #966 census found. See the roster comment.
import { executeHandler } from '../../../../automation/index.js';

// True Seeing (Touch, willing creature): no-damage-chain leg — dispatches the
// dedicated trueSeeingHandler (picker-popup shape on this lane; the gated
// confirm lane in spellGates/useSimpleSpellHandlers is the live target
// chooser, longstrider twin).
async function handleTrueSeeing(spell, playerStats, campaignName, mapName) {
    if (spell.name && spell.name.toLowerCase() === 'true seeing') {
        const action = {
            name: 'True Seeing',
            spell: spell,
            automation: spell.automation || { type: 'true_seeing' },
        };
        const trueSeeingResult = await executeHandler(action, playerStats, campaignName, mapName);
        if (trueSeeingResult) {
            return { handled: true, result: { automationPopup: trueSeeingResult } };
        }
        return { handled: true };
    }
    return { handled: false };
}

// Armor of Agathys (2024 row only — Self range; the disk damage ladder is the
// temp HP / Cold rider amount, not a cast burst): intercepted on the EARLY
// chain because without this leg the generic damage path would roll a bogus
// attack against the armed target on every cast.
async function handleArmorOfAgathys(spell, playerStats, campaignName, mapName, characters) {
    if (spell.name && spell.name.toLowerCase() === 'armor of agathys') {
        const action = {
            name: 'Armor of Agathys',
            spell: spell,
            automation: spell.automation || { type: 'armor_of_agathys' },
        };
        const agathysResult = await executeHandler(action, playerStats, campaignName, mapName, characters);
        if (agathysResult) {
            return { handled: true, result: { automationPopup: agathysResult } };
        }
        return { handled: true };
    }
    return { handled: false };
}

// Guardian of Faith (both rulesets, 8-hour non-conc conjuration whose disk
// damage/dc bytes are ZONE triggers, never cast-bursts): the early leg stops
// the generic save-path from firing a 20-Radiant instant save against the
// armed target and routes to the force-record + turn-start lane.
async function handleGuardianOfFaith(spell, playerStats, campaignName, mapName, characters) {
    if (spell.name && spell.name.toLowerCase() === 'guardian of faith') {
        const action = {
            name: 'Guardian of Faith',
            spell: spell,
            automation: spell.automation || { type: 'guardian_of_faith' },
        };
        const guardianResult = await executeHandler(action, playerStats, campaignName, mapName, characters);
        if (guardianResult) {
            return { handled: true, result: { automationPopup: guardianResult } };
        }
        return { handled: true };
    }
    return { handled: false };
}

// Faithful Hound (5e row only; melee attack_type + 4d8 ladder is the
// START-OF-TURN bite, not a cast burst): the early leg stops the generic
// no-save attack path and routes to the force-record + row lane.
async function handleFaithfulHound(spell, playerStats, campaignName, mapName, characters) {
    if (spell.name && spell.name.toLowerCase() === 'faithful hound') {
        const action = {
            name: 'Faithful Hound',
            spell: spell,
            automation: spell.automation || { type: 'faithful_hound' },
        };
        const houndResult = await executeHandler(action, playerStats, campaignName, mapName, characters);
        if (houndResult) {
            return { handled: true, result: { automationPopup: houndResult } };
        }
        return { handled: true };
    }
    return { handled: false };
}

// Symbol (BOTH rulesets, lv7 Abjuration whose disk damage/dc bytes are the
// GLYPH's trigger payload, never a cast burst — owner ruling Theme 3,
// 2026-12-21): the 2024 row's dc+damage would otherwise roll a bogus
// 10d10-Necrotic AOE save the moment the glyph is inscribed, long before
// anything triggers it (the guardian_of_faith misclick class). The early leg
// consumes the cast and routes to the arm-glyph chooser lane. Neither row
// carries a disk automation block (census: rows carry none — authoring disk
// bytes would be a NEW owner sanction, public/** off-limits), so the
// automation token is SYNTHESIZED in code (this file's standing law).
async function handleSymbol(spell, playerStats, campaignName, mapName, characters) {
    if (spell.name && spell.name.toLowerCase() === 'symbol') {
        const action = {
            name: 'Symbol',
            spell: spell,
            automation: spell.automation || { type: 'symbol' },
        };
        const symbolResult = await executeHandler(action, playerStats, campaignName, mapName, characters);
        if (symbolResult) {
            return { handled: true, result: { automationPopup: symbolResult } };
        }
        return { handled: true };
    }
    return { handled: false };
}

// ── LANE GZ family extension — the cast-time-burst fence (owner ruling
// 2026-12-21 — ORCHESTRATOR ADJUDICATION LEDGER #4, DECIDED (a)) ─────────
// BOOK: zone/aura spells deal no cast-time burst. The #966 census (re-run at
// ledger time by CONTENT — never filename-grep) found 18 disk rows carrying
// `damage && !dc && !attack_type` — 8× 5e + 10× 2024, ZERO save rows — that
// reach the generic no-save attack lane and FABRICATE a real attack roll at
// cast time (the noSavePath.js rollAttack seam: d20 + spellToHit vs AC, the
// row's formula applied on hit). Three are consumed upstream by their own
// lanes — Magic Missile ×2 at the noSavePath entry gate, Power Word Kill 2024
// at the early chain (NEVER added to this roster: the fence would shadow
// those consumers) — and the remaining 15 rows (12 distinct names below) are
// the fence roster. Every roster row is a ZONE / AURA / WARD / RIDER /
// UTILITY row whose disk damage bytes are a trigger payload or an artifact,
// never a cast burst: the early leg consumes the cast BEFORE the generic
// save/no-save paths, and the honest end state for zone rows with no engine
// subsystem is ZERO in-app cast-time damage — a GM-adjudicated zone (the
// Spirit Guardians/#946 documented honest state; the engine has no
// terrain/area-damage subsystem — targetEffectDefinitions.js: "the piercing
// tick is a GM call"; option (b) zone/area routing = feature development,
// excluded by the owner directive). Book-true resolutions belonging to OTHER
// clusters are NOT modeled here — the fence silences the bogus burst and
// those clusters own the rest (Branding Smite's rider + Telepathic Bond's
// utility = the #1005 damage-object batch; Meld into Stone's dual clause;
// Dimension Door's conditional SELF-damage on occupied-space arrival).
// The validate-first guard at the noSavePath seam (F4, same ruling) is the
// class-level backstop: any row still reaching it with damage and no
// attack_type is refused loudly with zero writes — the fence covers the row
// CLASS, not just these named rows.
const CAST_BURST_FENCE_SPELLS = new Set([
    // (b) F7 family — ZONE rows with no engine subsystem: Spike Growth BOTH
    // editions (2d4 piercing per 5 ft of travel — a movement tick, never a
    // cast burst; the 5e row's damage field is book-true per F6/Data
    // Authority) + Cloud of Daggers 2024 (book pins AREA damage — no attack
    // roll, no save).
    'spike growth',
    'cloud of daggers',
    // (c)-shaped — book-true resolutions live in OTHER owner clusters:
    // Branding Smite + Telepathic Bond (the damage-object artifact cluster
    // — pure utility/rider rows carrying a damage object the book
    // contradicts; the concurrent #1005 data batch STRIPPED both rows'
    // damage objects mid-flight at this fix's landing — the fence holds
    // either way: the leg consumes the names book-true, the noSavePath F4
    // guard is the class backstop), Meld into Stone (the dual damage-clause
    // cluster — the conditional secondary clause has no schema shape),
    // Dimension Door (book: conditional SELF-damage on occupied-space
    // arrival + spell failure — never an attack on a target).
    'branding smite',
    'telepathic bond',
    'meld into stone',
    'dimension door',
    // clean (c) — AURA / WARD / BUFF / RIDER rows: each a bogus cast-time
    // burst for an aura/ward/buff/rider spell (Crusader's Mantle BOTH
    // editions, Divine Favor 5e, Fire Shield 5e, Elemental Weapon 2024,
    // Forbiddance 2024, Conjure Minor Elementals 2024). The burst is
    // silenced; the book-honest resolution stays unmodeled (no subsystem) —
    // GM-adjudicated, the same honest state as the zone rows.
    "crusader's mantle",
    'divine favor',
    'fire shield',
    'elemental weapon',
    'forbiddance',
    'conjure minor elementals',
    // ── LANE GZ DC-GATE SEAM EXTENSION (fixpass #1009 — Class C follow-on
    // to ledger #4, ORCHESTRATOR-DECIDED): the #4 BOOK principle ("zone/aura
    // spells deal no cast-time burst") applied to the DC-BEARING sibling rows
    // that route a CAST-TIME SAVE through the hub dc gate (`spell.dc ||
    // fullSpell.dc` → handleSavePath → handleAoE → saveAttackAoe modal — the
    // #946 packet's asymmetry question) instead of the no-save attack lane.
    // The leg above consumes the cast BEFORE that gate, so the bogus cast-time
    // save + damage never route; the row ends as an honest GM-adjudicated zone.
    //
    // SPIRIT GUARDIANS (the 2024 twin) is the SOLE clean member of this seam:
    // its 2024 row carries dc{WIS,half} + the damage ladder + area_of_effect
    // (emanation/15-foot) with NO automation block, so the cast routes a WIS
    // save + damage at CAST time — but the book pins NO cast-time save
    // ("whenever the Emanation enters a creature's space and whenever a
    // creature enters the Emanation or ends its turn there, the creature must
    // make a Wisdom saving throw... A creature makes this save only once per
    // turn" — 2024 PHB text web-verified) and SAC 19 is decisive (#946:
    // "does not deal damage immediately upon being cast"). The 5e twin carries
    // NO dc (description-only — it never reaches the dc gate; it falls through
    // to the noSavePath no-op early-return at `!(spell.attack_type ||
    // spell.damage)`), so the name-gated fence leaves the 5e end state
    // byte-identical (cast log only — the #946 documented honest state).
    //
    // CLOUDKILL and MOONBEAM are deliberately ABSENT — STOP+REPORT, NOT
    // fenced: this fence is NAME-GATED (edition-agnostic), and the 2024 twins
    // DIVERGE from the 5e rows the #946 packet named. MOONBEAM 2024 pins a
    // BOOK-TRUE cast-time save ("When the Cylinder appears, each creature in
    // it makes a Constitution saving throw" — 2024 PHB text web-verified), so
    // fencing the name would DESTROY correct 2024 behavior. CLOUDKILL 2024 is
    // genuinely AMBIGUOUS (it lacks the 2024 PHB's "When X appears" cast-time
    // phrasing yet "A creature must ALSO make this save when..." implies a
    // preceding save event), so the fence premise cannot be web-confirmed.
    // Both route to the owner — an edition-aware fence is a NEW mechanism, not
    // this proven name-gated shape.
    'spirit guardians',
    // ── SMITE-RIDER ROSTER EXTENSION (fixpass #1014 — Class C family
    // extension of the #4 adjudicated shape; #1010's REPORT-1 option (a)):
    // the 2024 smite spells whose disk attack_type 'melee' is the ledger #1
    // RATIFIED delivery-attack tracking stamp (the STAMPS STAY — the fence
    // silences the fabricated cast burst only; the display reader depends on
    // them). BOOK (SRD 5.2.1 / PHB 2024, web-verified at fix time) pins NO
    // cast-time attack for either row:
    // - DIVINE SMITE: "Casting Time: Bonus Action, which you take immediately
    //   after hitting a target with a Melee weapon or an Unarmed Strike... The
    //   target takes an extra 2d8 Radiant damage from the attack" (PHB 2024
    //   p.265) — the attack is the caster's SEPARATE weapon attack; the spell
    //   itself makes none.
    // - SHINING SMITE: "Casting Time: Bonus Action, which you take immediately
    //   after hitting a creature with a Melee weapon or an Unarmed Strike...
    //   The target hit by the strike takes an extra 2d6 Radiant damage from
    //   the attack" (PHB 2024 p.316) — a rider on the strike's weapon hit.
    // Neither carries dc or an automation block, so pre-fence each reached
    // noSavePath where the stamp PASSED the F4 guard and FABRICATED a real
    // roll (d20 + spellToHit vs AC) + 2d8/2d6 at cast (#1010's trace — the
    // live bogus burst). The book-true end state is NO cast-time burst: the
    // rider damage rides the weapon hit, GM-adjudicated per #1's documented
    // convention (the rider lane is unmodeled — same honest state as the zone
    // rows above). UNQUALIFIED is safe (the #1004 shape, NOT #1011's
    // edition-qualified map): NO 5e row carries either name — Divine Smite
    // was a 2014 Paladin FEATURE, not a spell, and Shining Smite is 2024-new
    // (the 5e-side content census is empty) — so the edition-agnostic gate
    // can never touch a 5e cast and no discriminator read is needed.
    'divine smite',
    'shining smite',
    // ── SUB-OPTION-DAMAGE SCHEMA ROSTER EXTENSION (fixpass #1145 — Class C
    // family extension of ledger #4's adjudicated shape; the B4 spell-data
    // sub-option-damage schema): ARCANE HAND (2024 — renamed from 'Bigby's
    // Hand' per SRD 5.2.1 p.110, which spells it 'Arcane Hand' with zero
    // 'Bigby' occurrences; the 2014 PHB p.218 name 'Bigby's Hand' moved to
    // the 5e row in the same change). BOOK (SRD 5.2.1 p.110, pdftotext-verified):
    // the hand is a PERSISTENT OBJECT — "When you cast the spell and as a
    // Bonus Action on your later turns, you can move the hand up to 60 feet
    // and then cause one of the following effects" — Clenched Fist (5d8 Force
    // melee spell attack) and the Grasping-Hand crush (4d6 + spellcasting
    // ability modifier Bludgeoning) are per-option BONUS-ACTION effects on
    // later turns, NEVER a cast-time burst/save. The row's disk
    // damage{Force,5d8…} + dc{STR,none} + attack_type 'melee' bytes are
    // OPTION-FACE artifacts (the Clenched-Fist delivery face / the Forceful-
    // Hand save face), not a whole-spell cast resolution — pre-fence the cast
    // routed the hub dc gate to a bogus cast-time STR-save 5d8 Force burst
    // (the #1009 dc-gate seam class). The fence silences the bogus burst; the
    // honest end state is ZERO in-app cast-time damage — a GM-adjudicated
    // persistent hand (the #946 documented honest state; the option-resolution
    // lane is unmodeled — the B4 sub-option schema owns the data, its resolver
    // is a follow-on). UNQUALIFIED is safe: post-rename the name exists ONLY
    // on the 2024 row (the 5e row is 'Bigby's Hand' — a different name, and
    // carries no damage/dc/attack_type bytes at all, so it needs no fence).
    'arcane hand',
]);

// ── LANE GZ EDITION-AWARE FENCE EXTENSION (fixpass #1011 — Class C follow-on
// to #1009's STOP+REPORT, ORCHESTRATOR-DECIDED): the ledger #4 BOOK principle
// ("zone/aura spells deal no cast-time bursts") applied to the rows whose 2024
// twins DIVERGE from their 5e twins. A name-gated (edition-agnostic) fence
// cannot serve these — the 5e side pins NO cast-time save (a LIVE bogus
// cast-time save + damage through the hub dc gate today) while the 2024 side
// either pins a BOOK-TRUE cast-time save (Moonbeam) or carries the AMBIGUOUS
// "must ALSO make this save" phrasing (a cast-time save event is
// undetermined). The entries below are therefore EDITION-QUALIFIED: a cast is
// consumed ONLY on the editions whose book text pins no cast-time save. The
// discriminator is the caster's OWN rules field — playerStats.rules, the SAME
// house field rulesFactory.js:27 (getRulesType), the hub's lookupFullSpell
// (index.js:224), and rules-helpers.js getRulesType/applyRulesType read and
// stamp on every production PlayerStats — read VALIDATE-FIRST at the leg
// (exact '5e'/'2024' only; any other face refuses loudly, zero consumption —
// never fabricating a discriminator, Class A no-fallback law).
//
// FENCED — book re-verified at fix time (verbatim quotes; all five 5e rows
// carry dc + damage on disk, so each routes a bogus cast-time save today):
// - CLOUDKILL 5e: "When a creature enters the spell's area for the first
//   time on a turn or starts its turn there, that creature must make a
//   Constitution saving throw" — entry/turn-based, no cast-time save.
// - MOONBEAM 5e: "When a creature enters the spell's area for the first
//   time on a turn or starts its turn there, it is engulfed in ghostly
//   flames ... and it must make a Constitution saving throw" — entry/turn-
//   based, no cast-time save.
// - EVARD'S BLACK TENTACLES 5e: "When a creature enters the affected area
//   for the first time on a turn or starts its turn there, the creature
//   must succeed on a Dexterity saving throw ..." — entry/turn-based.
// - BLADE BARRIER 5e: "When a creature enters the wall's area for the
//   first time on a turn or starts its turn there, the creature must make
//   a Dexterity saving throw" — entry/turn-based.
// - FLAMING SPHERE 5e + 2024 — NO divergence: "Any creature that ends its
//   turn within 5 feet of the sphere must make a Dexterity saving throw"
//   (5e) / "... ends its turn within 5 feet of the sphere makes a Dexterity
//   saving throw" (2024) — both turn-based, no cast-time save. DATA GAP
//   reported, not edited: the 5e row carries no area_of_effect (every other
//   row here carries one).
// - HUNGER OF HADAR 2024 (2024-ONLY disk row — absent from public/data/
//   spells.json): "Any creature that starts its turn in the area takes 2d6
//   Cold damage. Any creature that ends its turn there must succeed on a
//   Dexterity saving throw ..." — start/end-turn-based, no cast-time save.
//
// LEFT + RECORDED — do NOT fence the 2024 side:
// - MOONBEAM 2024 is a BOOK-TRUE cast-time save: "When the Cylinder
//   appears, each creature in it makes a Constitution saving throw. On a
//   failed save, a creature takes 2d10 Radiant damage ..." — the engine's
//   cast-time save is CORRECT for 2024; fencing the name would destroy
//   book-true behavior (the negative twin pins it keeps routing).
// - CLOUDKILL / EVARD'S BLACK TENTACLES / BLADE BARRIER 2024 carry the
//   AMBIGUOUS book phrasing ("Each creature in the Sphere makes a
//   Constitution saving throw ... A creature must ALSO make this save when
//   ..." — a cast-time save event is undetermined): left EXACTLY as-is
//   pending book-text confirmation; the 5e sides are fixed now.
const CAST_BURST_FENCE_EDITION_QUALIFIED = new Map([
    ['cloudkill', ['5e']],
    ['moonbeam', ['5e']],
    ["evard's black tentacles", ['5e']],
    ['blade barrier', ['5e']],
    ['flaming sphere', ['5e', '2024']],
    ['hunger of hadar', ['2024']],
    // ── SUB-OPTION-DAMAGE SCHEMA ROSTER EXTENSION (fixpass #1145 — B4):
    // CONJURE CELESTIAL 2024. BOOK (SRD 5.2.1, pdftotext-verified): the
    // pillar-of-light's Healing/Searing lights are chosen "whenever the
    // Cylinder moves into the space of a creature you can see and whenever a
    // creature you can see enters the Cylinder or ends its turn there … A
    // creature can be affected by this spell only once per turn" — per-turn
    // triggers, NEVER a cast-time burst or save. The row's disk
    // dc{DEX,half} + damage{Radiant,…} + area_of_effect{cylinder} bytes would
    // route a bogus cast-time AoE DEX-save damage burst the moment the pillar
    // appears (the #1009 Spirit-Guardians-2024 twin class: dc + ladder +
    // area, no automation block). The fence silences the burst; the honest end
    // state is ZERO in-app cast-time damage — a GM-adjudicated zone (the
    // option-resolution lane is unmodeled — the B4 sub-option schema owns the
    // data). EDITION-QUALIFIED ['2024']: the 5e twin DIVERGES — Conjure
    // Celestial 2014 is a no-damage SUMMON ("You summon a celestial of
    // challenge rating 4 or lower"; the 5e row carries no damage/dc/area
    // bytes and its cast is an honest no-op today), so the fence must never
    // claim the 5e lane. The row's damage ladder was corrected to the
    // book-true SEARING face (6d12/7d12/8d12 at slots 7/8/9 — SRD 5.2.1:
    // "Searing Light … 6d12 Radiant damage" + "The healing and damage
    // increase by 1d12 for each spell slot level above 7"); the pre-fix
    // 4d12 was the HEALING face's value mis-stamped as damage (the row's own
    // description pinned 6d12 — an internal contradiction, Class B).
    ['conjure celestial', ['2024']],
]);

// The fence leg (ledger #4): name-gated consumption BEFORE the generic
// save/no-save paths — the proven LANE GZ shape (same chain, same seam,
// same handled-result contract as the legs above; sync because pure
// consumption dispatches nothing). None of the roster rows carries a disk
// automation block or a legitimate downstream handler (ledger-time census —
// grep-verified across src/), so the cast ends at the generic cast log with
// ZERO cast-time damage. handleGenericAutomation runs EARLIER in the hub
// chain, so a roster row that later gains an automation block is consumed
// by THAT leg first — no theft.
//
// fixpass #1011: the second argument is the CASTER's PlayerStats — the
// edition discriminator for the EDITION-QUALIFIED roster above. The
// unqualified Set stays edition-agnostic (byte-intact); the qualified entries
// consume ONLY on an honest '5e'/'2024' read of playerStats.rules (the house
// field — rulesFactory.js:27 / hub lookupFullSpell index.js:224 /
// rules-helpers.js getRulesType). Any other face (absent playerStats, missing
// or corrupt rules) is a data hole: refuse LOUDLY, zero consumption — the
// cast routes its current lane unchanged, never a fabricated discriminator
// (Class A no-fallback law; the noSavePath F4 guard idiom). Still sync + pure.
function handleCastBurstFence(spell, playerStats) {
    if (!spell.name) return { handled: false };
    const name = spell.name.toLowerCase();
    if (CAST_BURST_FENCE_SPELLS.has(name)) {
        return { handled: true };
    }
    const fencedEditions = CAST_BURST_FENCE_EDITION_QUALIFIED.get(name);
    if (!fencedEditions) return { handled: false };
    const rules = playerStats?.rules;
    if (rules !== '5e' && rules !== '2024') {
        console.error(`[spellCast] handleCastBurstFence: "${spell.name}" is an edition-qualified fence row, but the caster's rules read is not honest (playerStats.rules=${String(rules)}) — refusing to fence (never fabricating an edition discriminator); the cast routes its current lane unchanged.`);
        return { handled: false };
    }
    return { handled: fencedEditions.includes(rules) };
}

export {
    handleTrueSeeing,
    handleArmorOfAgathys,
    handleGuardianOfFaith,
    handleFaithfulHound,
    handleSymbol,
    handleCastBurstFence,
};
