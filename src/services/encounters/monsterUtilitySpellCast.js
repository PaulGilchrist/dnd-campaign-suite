// MA-1014: monster-side adjudication of spell_save_dc-only zone/utility rows
// (Ice Devil "Ice Wall" — casts Wall of Ice, level 8 version, no components,
// INT, spell save DC 17, Recharge 6). The row carried a decoy spell_save_dc
// that no renderer branch consumed (zero affordance, MA-1014). The sanctioned
// spell transport seam is handleSpellCast's CLA-325 utility/advisory route
// (§207/§230 twins) — a proceeding chip press here:
//   - recharge economy: the EXISTING live MA-0031 gate (monsterRecharge.js
//     reads flat recharge:"6") — refused rows get the shared
//     .mc-recharge-refusal popup + `<action-slug>_refused (not recharged)`
//     log, ZERO spend (§408/MA-0963 shape); a fresh row spends at resolve
//     (MA-0633 spend-at-resolve byte-shape — this route has no picker),
//     d6 recovery rides the untouched turnStartEffects seam;
//   - cast record: advisory ability_use carrying the row's RAW clauses —
//     spell save DC + casting ability + "(level 8 version)" + no-components
//     (the block-save seam would resolve this row "DC Unknown" since the
//     spell_save_dc never reaches the DC, §218 family — advisory is honest
//     because the wall is a §70 zero-consumer object: GM places it and
//     adjudicates positioning/damage).
import { addEntry } from '../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from './combatData.js';
import { MONSTER_RECHARGE_KEY, monsterRechargeGate, spendMonsterRecharge, buildRechargeRefusalPopup, buildRechargeRefusalLog } from './monsterRecharge.js';
import { MONSTER_SPELL_USES_KEY, monsterAbilitySaveUsesGate, spendMonsterAbilityUse, buildAbilitySaveRefusalPopup, buildAbilitySaveRefusalLog } from './monsterAbilityUses.js';

// MA-1016: honest per-family advisory for the widened innate rows — Ice
// Mephit "Fog Cloud" is the only fog/utility row the lane arms (the app-wide
// isUtilitySpellCastRow census pins exactly ice-devil/Ice Wall +
// ice-mephit/Fog Cloud); the imp "Invisibility" migrated OFF this lane to
// monster_self_buff in MA-1019, so the invisib branch is a latent defensive
// arm. §-in-rendered-copy adjudication (#656, the #640 merits law — a
// documented divergence CANNOT sanctify a false claim):
//   * fog / wall — consumer-absence VERIFIED TRUE at current bytes: no engine
//     consumer adjudicates obscurement or wall/zone mechanics (the registry
//     canon lair_spectral_eyes/lair_slimy_ground carry the same "the GM
//     applies the operational rule" adjudication); this lane arms NO
//     zone/te/clock, so the GM places the object and adjudicates it.
//     Map-wall cover (coverService) + overlay AoE membership
//     (spellOverlayService) are separate GM-tooling lanes, not consumers of
//     this cast's object. The engine-absence framing is dropped from the
//     rendered copy per the #616 register idiom — the rationale lives here.
//   * invisib — STALE CONFESSION, corrected on the merits (the
//     lair_insect_cloud precedent: the claim went stale when a consumer
//     landed): monster-side invisibility IS engine-consumed when the row
//     routes to the self-buff lane (te `invisible` + clock + enders dropped
//     on attack/cast/Enlarge — monsterSelfBuff endSelfBuffOnTrigger). This
//     advisory lane arms no state, so the copy names the self-buff consumer +
//     this cast's advisory nature instead of the false general absence.
function zoneAdvisoryNote({ spellName, action }) {
  const text = `${spellName || ''} ${action?.description || ''}`;
  if (/fog/i.test(text)) return ' GM places the fog cloud and adjudicates obscurement and duration. GM-enforced for monsters.';
  if (/invisib/i.test(text)) return ' Invisibility is engine-consumed on the monster self-buff lane (te + clock armed; enders dropped on attack/cast/Enlarge); this advisory cast arms no state — GM adjudicates the hidden state. GM-enforced for monsters.';
  return ' GM places the wall and adjudicates area placement, positioning saves and duration. GM-enforced for monsters.';
}

export function buildUtilitySpellCastLog({ monsterName, spellName, spell, action, castLevel }) {
  const ability = action?.spellcasting_ability || null;
  const dcNote = action?.spell_save_dc != null ? ` (spell save DC ${action.spell_save_dc}${ability ? `, ${ability}` : ''})` : (ability ? ` (${ability})` : '');
  const levelNote = castLevel != null ? ` Level ${castLevel} version.` : '';
  const componentNote = /no spell components/i.test(action?.description || '') ? ' No spell components required.' : '';
  // #1087 (Class D log honesty, owner adjudication 2026-12-22): the advisory
  // log row states ONLY the row's OWN duration — a concentration row WITHOUT
  // one OMITS the note entirely (honest absence). The retired
  // `|| 'up to 1 minute'` fabricated a value into this log row.
  const concentrationNote = spell?.concentration && spell.duration ? ` Concentration (${spell.duration}).` : '';
  return `${monsterName} casts ${spellName} via Spellcasting${dcNote}.${levelNote}${componentNote}${concentrationNote}${zoneAdvisoryNote({ spellName, action })}`;
}

function refuseRechargePress({ gate, monsterName, action, campaignName, setPopupHtml, log }) {
  if (setPopupHtml) setPopupHtml(buildRechargeRefusalPopup({ monsterName, actionName: action.name, threshold: gate.threshold }));
  return log(campaignName, buildRechargeRefusalLog({ monsterName, actionName: action.name, rechargeKey: gate.key, threshold: gate.threshold }))
    .catch((e) => { console.error('[monsterUtilitySpellCast] Error logging recharge refusal:', e); });
}

function refuseUsesPress({ usesGate, monsterName, campaignName, setPopupHtml, log }) {
  if (setPopupHtml) setPopupHtml(buildAbilitySaveRefusalPopup({ monsterName, useKey: usesGate.useKey, maxUses: usesGate.maxUses }));
  return log(campaignName, buildAbilitySaveRefusalLog({ monsterName, useKey: usesGate.useKey, maxUses: usesGate.maxUses }))
    .catch((e) => { console.error('[monsterUtilitySpellCast] Error logging uses refusal:', e); });
}

// fix#79 census mid-flight refused-spend arm (helper per the §45 complexity
// house style) — answers the raced click with the reason-distinct popup (the
// audit log was already written by spendMonsterAbilityUse).
function refuseMidFlightUsesPress({ usesGate, monsterName, setPopupHtml }) {
  if (setPopupHtml) setPopupHtml(buildUtilityCastDoubleSpendRefusalPopup({ monsterName, useKey: usesGate.useKey, maxUses: usesGate.maxUses }));
  return { resolved: false, reason: 'uses-exhausted' };
}

// fix#79 census (#1136 selfAura precedent): the mid-flight double-spend
// refusal inside spendUtilityCosts used to be IGNORED — spendMonsterAbilityUse
// returns null after logging `${slug}_refused` with a loud console guard,
// yet this route still fell through to the advisory CAST record: the player
// read "casts X" prose for a cast that never spent a use, with no refusal
// popup at all. Now the refusal answers in the UI (reason-distinct
// 'Already Casting', #1348 — the gate arm keeps 'Uses Exhausted',
// CANON buildAbilitySaveRefusalPopup) and the advisory cast NEVER lands
// post-refuse (guard in the resolver keeps it in the accepted arm only).
export function buildUtilityCastDoubleSpendRefusalPopup({ monsterName, useKey, maxUses }) {
  return `<div class="mc-prerequisite-refusal"><h3>Already Casting</h3><p>${monsterName} is already casting ${useKey} — a preceding click spent the ${maxUses}/Day use. ${useKey} refused: no second use spent, no cast resolved. Uses reset at dawn (GM-enforced for monsters).</p></div>`;
}

// Costs spend at resolve (no picker on this route): recharge FIRST (single
// merged map write, MA-0005 recipe), then the MA-0020 uses map. Returns
// usesRefused:true when the uses spend was refused MID-FLIGHT (double-spend
// guard, fix#79) so the caller drops the advisory cast record.
async function spendUtilityCosts({ gate, usesGate, action, monsterName, campaignName, deps, log }) {
  if (gate) {
    // Forward the injected deps (set/get runtime + logger) — spendMonsterRecharge
    // owns the single merged map write (MA-0005 recipe).
    await spendMonsterRecharge({ monsterName, action, campaignName, deps: { ...deps, addEntry: log } });
  }
  if (usesGate) {
    // MA-0020 map spend (single merged write inside); logs "1 use spent,
    // N left today". Key = abilitySaveUseKey(action) = row name.
    const remaining = await spendMonsterAbilityUse({ monsterName, use: { useKey: usesGate.useKey, maxUses: usesGate.maxUses, actionName: action.name }, campaignName, deps: { ...deps, addEntry: log } });
    return { usesRefused: remaining == null };
  }
  return { usesRefused: false };
}

function utilityPressGates(action, monsterName, getRV) {
  return {
    gate: monsterRechargeGate(action, getRV(monsterName, MONSTER_RECHARGE_KEY) || {}),
    usesGate: monsterAbilitySaveUsesGate(action, getRV(monsterName, MONSTER_SPELL_USES_KEY) || {}),
  };
}

// B4-5 (owner ruling 2026-12-20 — "extend the stamp (the Wave 19 'any creature'
// intent)"): the cast-event source extended to the monster UTILITY cast seam.
// #789 stamps the campaign-level lastSpellCast record at the central PC cast
// seam (execution/index.js executeSpellCast) and B4-6 at the feature-action
// lane (blessHandler.js); this resolver — the MA-1014/MA-1016 utility/advisory
// route (Ice Devil "Ice Wall", Ice Mephit "Fog Cloud" faces) — stamped NOTHING,
// so the creature_within_5ft_casts_spell trigger gate (reactionDamageHandler.js
// gateNearbySpellCast — the Mage Slayer face) stayed blind to monster utility
// casts (the monster attack-roll + save-lane casts were already visible via the
// lastAttack leg; this is the utility face only). The gate legs are
// creature-kind-agnostic (readFreshSpellCastCaster reads casterName + the
// round-seam staleness guard; the candidate list excludes only the holder's
// own name), so a monster caster satisfies the same legs a PC stamp does.
// IDENTICAL record shape (#789): round from the SYNC cached board
// (getCombatSummary — never the async fetcher; a cold cache degrades to round
// 1, the documented round-1 aliasing residual). PROCEEDING face only (#789's "a
// blocked cast is not a cast"): the not-recharged / uses-exhausted / mid-flight
// double-spend refusals return before the stamp. Key literal MIRRORED per the
// monsterSpellReflection.js / blessHandler.js B4-6 circular-import precedent;
// 'lastSpellCast' is registered in CAMPAIGN_KEYS (campaignKeys.js) so the SSE
// echo adopts campaign-level on every mounted tab.
const LAST_SPELL_CAST_KEY = 'lastSpellCast';

function stampMonsterUtilitySpellCast({ monsterName, spellName, campaignName, setRV }) {
  setRV('campaign', LAST_SPELL_CAST_KEY, {
    casterName: monsterName,
    spellName,
    round: getCombatSummary(campaignName)?.round ?? 1,
    timestamp: Date.now(),
  }, campaignName);
}

// §45 complexity-ceiling hoist (the file's house idiom): the PROCEEDING-face
// tail — the advisory cast log ("the cast happened" record, buildUtilitySpellCastLog
// bytes unchanged) then the B4-5 cast-event stamp. Refusals never reach this
// helper: a blocked cast is not a cast. The stamp rides AFTER the log, so a
// logging failure never loses the gate's trigger record; setRV resolves through
// the same deps-injection idiom as the spend writes (tests observe both on one
// spy; production callers pass no deps → the module import).
async function recordUtilitySpellCast({ monsterName, spellName, spell, action, castLevel, campaignName, deps, log }) {
  await log(campaignName, {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: spellName,
    description: buildUtilitySpellCastLog({ monsterName, spellName, spell, action, castLevel }),
    timestamp: Date.now(),
  }).catch((e) => { console.error('[monsterUtilitySpellCast] Error logging utility spell cast:', e); });
  stampMonsterUtilitySpellCast({ monsterName, spellName, campaignName, setRV: deps.setRuntimeValue || setRuntimeValue });
}

// One chip click = one adjudicated cast. Refusals pay nothing; a proceeding
// press spends its costs, then records the advisory cast.
// MA-1016: innate rows without recharge (Ice Mephit "Fog Cloud") carry the
// MA-0633 numeric uses/maxUses gate instead — exhausted refusal rides the
// shared MA-0020 seam (mc-prerequisite-refusal popup + `fog_cloud_refused`
// automation log, ZERO spend, §57/§172), a fresh row spends at resolve via
// spendMonsterAbilityUse (MA-0633 spend-at-resolve byte-shape). Rest-rearm
// of the 1/Day key stays the known §70 residual (GM clears at dawn).
// Helpers hoisted to hold the complexity ceiling (§45).
export async function resolveUtilitySpellCastRow({ action, spellName, spell = null, castLevel = null, monsterName, campaignName, setPopupHtml, deps = {} }) {
  if (!action || (action.spell_save_dc == null && action.spellcasting_ability == null)) return { resolved: false, reason: 'not-utility-row' };
  const log = deps.addEntry || addEntry;
  const getRV = deps.getRuntimeValue || getRuntimeValue;
  const { gate, usesGate } = utilityPressGates(action, monsterName, getRV);
  if (gate && !gate.available) {
    await refuseRechargePress({ gate, monsterName, action, campaignName, setPopupHtml, log });
    return { resolved: false, reason: 'not-recharged' };
  }
  if (usesGate && usesGate.exhausted) {
    await refuseUsesPress({ usesGate, monsterName, campaignName, setPopupHtml, log });
    return { resolved: false, reason: 'uses-exhausted' };
  }
  const spent = await spendUtilityCosts({ gate, usesGate, action, monsterName, campaignName, deps, log });
  if (spent.usesRefused) return refuseMidFlightUsesPress({ usesGate, monsterName, setPopupHtml });
  await recordUtilitySpellCast({ monsterName, spellName, spell, action, castLevel, campaignName, deps, log });
  return { resolved: true, rechargeKey: gate ? gate.key : null };
}
