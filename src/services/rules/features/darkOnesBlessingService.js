import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getAllyList } from '../../../hooks/useAllySelection.js';
import { addEntry } from '../../ui/logService.js';
import { isWithinRange } from '../combat/rangeCheck.js';

function findBlessingInBonusActions(computed) {
    // fix#221 (ledger :1325) carrier #2 — 5e sheet shape. The 5e disk row
    // (public/data/classes.json:12416-12421) carries automation.casting_time
    // "1 bonus action", so featureCategorizationUtils.js CASTING_TIME_CATEGORY :20
    // routes it to bonusActions BEFORE the name-path specialActions default (:74/
    // :97) can ever see it. Absent bonusActions is a tolerated legacy shape
    // (#1188 legacy saves — the 2024 carrier below already resolved the row in
    // every pre-fix live shape); present-but-non-array is loud, mirroring the
    // #1188 specialActions refusal bytes.
    const bonusActions = computed.bonusActions;
    if (bonusActions == null) return null;
    if (!Array.isArray(bonusActions)) { console.error('[applyDamage] bonusActions is not an array'); throw new Error('bonusActions must be an array'); }
    return bonusActions.find(f => f.name === "Dark One's Blessing");
}

function resolveFiendBlessingFeature(computed) {
    // fix#221 (ledger :1325) dual-ruleset patron names: 5e disk names the warlock
    // subclass "Fiend" (public/data/classes.json:12272, index "fiend"; classRules.js:35
    // copies that disk name verbatim), 2024 disk names the major "Fiend Patron"
    // (public/data/2024/classes.json:12409). The old single literal 'Fiend Patron'
    // silently declined every 5e-shape sheet at this first guard — total feature loss
    // confirmed LIVE: checkDarkOnesBlessing is the ONLY consumer of this feature's
    // kill-trigger — CODE-implemented; the disk's former "reduce_creature_to_0_hp"
    // trigger bytes (zero code readers) were DELETED per the Wave 7(a) ruling
    // 2026-12-18 (data hygiene). The bonusActions-click fallback field read LANDED
    // 2026-12-15: tempHpBuffHandler's bare lane consumes buffExpression (the field
    // these 5e rows carry); residual gap — the 5e expression vocabulary
    // (cha_modifier) is unevaluatable by automationExpressions — reported, owner call.
    // major?.name mirrors the house dual-carrier idiom (restRules-celestialResilience.js:6).
    const patronNames = [computed.class?.subclass?.name, computed.class?.major?.name];
    const isFiendPatron = patronNames.includes('Fiend Patron') || patronNames.includes('Fiend');
    if (!isFiendPatron) return null;
    const rawFeatures = computed.specialActions;
    // #1188 label fixed: the read is specialActions, and that IS where the feature
    // lands (producer census): the 2024 Fiend Patron row (public/data/2024/classes.json
    // :12412-12422) carries no casting_time, so featureCategorizationUtils.js:90-97
    // routes it by name — and "Dark One's Blessing" is in NO actions/bonusActions/
    // reactions/characterAdvancement list (featureCategories.js:88/:211) → default
    // specialActions. The old 'characterAdvancement' label lied about the read.
    // fix#221 extends, never alters: specialActions stays the PRIMARY carrier —
    // every #198/#1188 byte pin stays hot; bonusActions is the 5e fallback carrier.
    if (rawFeatures == null || !Array.isArray(rawFeatures)) { console.error('[applyDamage] specialActions is not an array'); throw new Error('specialActions must be an array'); }
    const feature = rawFeatures.find(f => f.name === "Dark One's Blessing")
        || findBlessingInBonusActions(computed); // fix#221 carrier #2 (5e shape)
    if (!feature || !feature.automation) return null;
    return feature;
}

function resolveCharismaMod(computed) {
    const cha = computed.abilities?.find(a => a.name === 'Charisma');
    // Class A (no-fallback law) + family direct-row shape: return the raw SIGNED modifier
    // (Number-normalized) — the `|| 0` tail FABRICATED a 0 CHA term into the kill-grant
    // (amount = max(1, CHA + level) → the tempHp write + both log rows). The caller
    // (grantDarkOnesBlessing) validates finiteness and forfeits the grant loudly;
    // rules-true 0/negative CHA passes finite (the clamp test owns the negative face).
    return Number(cha?.bonus);
}

function resolveWarlockLevel(computed) {
    // #1188 dead arms deleted (was :21-24): the old chain was
    // `find(cl => cl.level === computed.level)` then `cl ? cl.level : computed.level`.
    // PROOF OF DEADNESS: by the find predicate, whenever cl is non-null its level IS
    // computed.level, so BOTH ternary arms return numerically identical values — no
    // input shape (full 1-20 disk table HIT, sparse-slot MISS per the lane's
    // {level:3}-vs-level-5 fixture) could ever observe a difference; the lookup and
    // its throw-guard existed only to feed a discarded result. Domain intent
    // (public/data/2024/classes.json:12415): "Charisma modifier + Warlock level" —
    // the :6 subclass guard pins computed.class as a Fiend WARLOCK, and the suite is
    // single-class canonical (one computed.class row), so computed.level IS the
    // warlock level. Behavior delta for legacy saves absent class_levels: previously
    // THREW mid-kill (after HP landed, skipping outcome persist); now the blessing
    // grants correctly — strictly safer, census: no lane pinned the throw bytes.
    return computed.level;
}

function grantDarkOnesBlessing(charStats, creature, campaignName) {
    const charName = charStats.name;
    const computed = charStats?.computedStats || charStats;
    if (!computed) return;
    if (!resolveFiendBlessingFeature(computed)) return;

    const allies = getAllyList(charName);
    if (allies.includes(creature.name)) return;

    // Class A (no-fallback law) + family direct-row shape — the CHA face of the kill-grant:
    // the blessing is a KILL-RIDER (the damage already landed), so a corrupt/missing
    // Charisma row forfeits ONLY the grant (the kill rides): loud console.error, ZERO
    // writes (no tempHp write, no temp_hp/ability_use rows), NO refusal-log row. The
    // resolver is Number-normalized, so non-finite can ONLY be a corrupt/missing row.
    // Rules-true 0/negative CHA is finite and rides the Math.max(1, ...) clamp unchanged.
    const chaMod = resolveCharismaMod(computed);
    if (!Number.isFinite(chaMod)) {
        console.error(`[darkOnesBlessing] Temp HP grant forfeited — Charisma modifier is missing or corrupt on warlock "${charName}"; the kill rides, the blessing does not.`, computed.abilities);
        return;
    }

    // Class A (no-fallback law) — the LEVEL face of the same kill-grant family: the
    // grant amount (Math.max(1, CHA + warlock level)) consumes computed.level BARE
    // via resolveWarlockLevel — a missing/null level NaNs the amount (a NaN tempHp
    // buffer committed to the runtime store + both log rows), and the census proved
    // level CAN be missing (the UPLOAD lane persists level-less characters with no
    // level validation). Like the CHA face, this is a KILL-RIDER (the damage already
    // landed): forfeit ONLY the grant — loud console.error, ZERO writes (no tempHp
    // write, no temp_hp/ability_use rows), NO refusal-log row. Rules-true finite
    // levels ride the clamp unchanged.
    if (!Number.isFinite(computed.level)) {
        console.error(`[darkOnesBlessing] Temp HP grant forfeited — warlock level is missing or corrupt on warlock "${charName}"; the kill rides, the blessing does not.`, computed.level);
        return;
    }

    const amount = Math.max(1, chaMod + resolveWarlockLevel(computed));
    const existingTempHp = Number(getRuntimeValue(charName, 'tempHp', campaignName) || 0);
    setRuntimeValue(charName, 'tempHp', Math.max(existingTempHp, amount), campaignName);

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
    // digest #7; ruling 4.5 conversion — composite split): the kill-grant rides
    // temp_hp with the family's canonical stamps; the ability_use row below
    // keeps the kill event (sibling row — no context lost).
    addEntry(campaignName, {
        type: 'temp_hp',
        targetName: charName,
        amount,
        sourceName: "Dark One's Blessing",
        description: `${charName} gained ${amount} temporary hit points from Dark One's Blessing when ${creature.name} was reduced to 0 HP.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[darkOnesBlessing] Error logging:", e); });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: charName,
        abilityName: "Dark One's Blessing",
        description: `${charName} gained ${amount} temporary hit points from Dark One's Blessing when ${creature.name} was reduced to 0 HP.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[darkOnesBlessing] Error logging:", e); });
}

// 2024-ONLY proximity-clause distance. Disk law: the 5e row grants KILLER-ONLY
// — "When you reduce a hostile creature to 0 hit points, you gain temporary hit
// points..." (public/data/classes.json:12415). The 2024 row ADDS the proximity
// clause — "Also gain this benefit if someone else reduces an enemy within 10
// feet of you to 0 Hit Points." (public/data/2024/classes.json:12415), and its
// automation carries the same figure on disk ("range": "10_ft", :12420).
// Literal-with-citation matches this file's established disk-fact pattern
// (patron names :33, feature name :17/:45) — no runtime disk read.
const PROXIMITY_RANGE_FT = 10;

// KILLER-ONLY gate, per-ruleset (bug-fix: pre-fix the call site's attackerName
// was passed but NEVER destructured, so the loop granted EVERY Fiend-warlock in
// the party on ANY kill — over-grant against both disk rows). Per-row ruleset
// read: charStats.rules — roster rows carry the character JSON's top-level rules
// field (App.jsx:963 `{ ...character, computedStats }`), '2024' vs default '5e'
// (rulesFactory.js:27/41 idiom). attackerName == null = no attributable killer
// (the lane's documented default, applyDamage.js:1150) — neither disk clause
// ("you reduce" / "someone else reduces") can fire, so the whole loop no-ops.
// Distance seam: isWithinRange (rangeCheck.js — the app's single distance law)
// with the CLA-337 recipe (giantAncestryTraits.js:326-330): strict token
// distances on a mapped rig (an unplaced face cannot satisfy the check), lenient
// true when gridless/unpositioned/no active map. The victim's player-vs-NPC type
// is deliberately NOT consulted (the call site's isPlayer param was dead and is
// dropped): hostility is enforced per-warlock by the ally list inside
// grantDarkOnesBlessing (5e "hostile creature", 2024 "enemy"), and the killer's
// player status is implicit — the loop walks the PLAYER roster, so an NPC
// attacker can never match a warlock row.
export async function checkDarkOnesBlessing({ characters, creature, finalDamage, wasAlive, isNowUnconscious, campaignName, attackerName }) {
    // #1188 finalDamage>0 KEEP-WITH-PROOF: provably always true whenever the other
    // two operands hold — wasAlive+isNowUnconscious ⇒ damageAfterTempHp ≥ oldHp ≥ 1
    // (applyDamage.js:1065/1077-1078), and damageAfterTempHp ≤ finalDamage by the
    // monotone non-negative absorb chain (applyDamage.js:876-888, rawDamage ≥ 0 per
    // isUsableRawDamage :990-999). Kept as honest RAW expression ("reduced TO 0 HP"
    // owes damage) and defense-in-depth against future zero-damage admit gates
    // (fix#143 family); the immune-victim leg in applyDamage.darkOnesBlessing.test.js
    // is its zero-damage byte pin, not an operand falsifier (#1035).
    if (!(wasAlive && isNowUnconscious && finalDamage > 0)) return;
    if (attackerName == null) return;
    for (const charStats of characters) {
        const charName = charStats.name;
        if (attackerName === charName) {
            grantDarkOnesBlessing(charStats, creature, campaignName);
            continue;
        }
        // 2024 proximity clause: SOMEONE ELSE reduced the enemy within 10 ft of
        // this warlock. 5e rows stop here (killer-only — no proximity clause).
        if (charStats.rules !== '2024') continue;
        const inProximity = await isWithinRange(charName, creature.name, PROXIMITY_RANGE_FT);
        if (inProximity) grantDarkOnesBlessing(charStats, creature, campaignName);
    }
}
