// MA-0024: minimal GM-clicked lair-action model, mirroring the landed
// legendary gated-row model (MA-0021/0022) — NOT an initiative-20 automation
// subsystem (that would be new state design; advisory residual). Structured
// lair_actions rows (monsters.json) route through the SAME interactive
// affordance pipeline as legendary rows: each click adjudicates exactly one
// effect —
//   - save_dc row   → existing save seam (handleSaveRoll): authored DC/type
//                     enforced, half-on-success damage math untouched
//                     (MV-20/MV-27), damageless failed-save conditions apply
//                     via the MA-0017 seam (Grasping Tide → Prone).
//   - advisory row  → spell-named ability_use log, GM-enforced (CLA-325
//                     precedent) — phantasmal force illusions, concentration
//                     exclusivity, 24h immunity, initiative-20 cadence and
//                     "different lair action each round" stay GM-adjudicated
//                     prose (no illusion engine / initiative lair seam).
//   - unresolvable  → refusal popup + lair_action_refused log, zero effect.
// Nameless dicts (MV-24) never become clickable — isLairRowClickable
// returns false so a row without a name keeps rendering statically. Raw
// string rows are not a disk shape (no-legacy sweep 2026-11-16 migrated the
// last carrier, Lich, to named advisory rows).
import { canRollExpression } from '../dice/diceRoller.js';
import { addEntry } from '../ui/logService.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from './combatData.js';

const LAIR_ADVISORY_NOTE = 'Lair actions are chosen on initiative 20 (GM-enforced — no initiative lair seam); 24-hour immunity and "a different lair action each round" are tracked by the GM.';

// B4-5 (owner ruling 2026-12-20 — "extend the stamp (the Wave 19 'any creature'
// intent)"): the cast-event source extended to the lair ADVISORY cast seam —
// the same campaign-level lastSpellCast record the central PC seam (#789) and
// the monster utility lane (monsterUtilitySpellCast.js) stamp; the gate legs
// (reactionDamageHandler.js readFreshSpellCastCaster + spellCastTriggerCandidates)
// are creature-kind-agnostic, so a monster caster satisfies them identically.
// CAST FACE ONLY: the MA-0024 default copy ("casts X") is the lane's own cast
// claim and the advisory key is the spell name; rows carrying their own
// advisory_message (MA-0380) record a row-specific effect with NO cast claim
// and no spell name to record — stamping those would fabricate a spell-cast
// trigger event (the #789 "a blocked cast is not a cast" principle read in
// reverse: a non-cast is not a cast). Round from the SYNC cached board
// (getCombatSummary; cold cache degrades to round 1, the documented
// round-1 aliasing residual). Key literal MIRRORED per the blessHandler.js
// B4-6 circular-import precedent; 'lastSpellCast' is registered in
// CAMPAIGN_KEYS so the SSE echo adopts campaign-level on every tab.
const LAST_SPELL_CAST_KEY = 'lastSpellCast';

function stampLairAdvisorySpellCast({ monsterName, action, campaignName, setRV }) {
  setRV('campaign', LAST_SPELL_CAST_KEY, {
    casterName: monsterName,
    spellName: String(action.advisory).replace(/_/g, ' '),
    round: getCombatSummary(campaignName)?.round ?? 1,
    timestamp: Date.now(),
  }, campaignName);
}

export function isLairRowClickable(row) {
  if (!row || typeof row !== 'object' || !row.name) return false;
  if (row.save_dc != null || row.attack_bonus != null || row.advisory) return true;
  if (row.zone?.radius_ft != null) return true;
  return !!(row.damage_dice_primary && canRollExpression(row.damage_dice_primary));
}

// 'save' | 'attack' | 'damage' | 'zone' | 'advisory' | null (null = unresolvable).
// `advisory` is checked FIRST (except for save-less zone rows): a control
// spell's authored save stays a GM-adjudicated record (CLA-325) — no
// illusion-engine consumer exists. MA-0043: a zone row with NO authored save
// (canonical darkness lair action) arms its zone through the area picker with
// the save legs skipped (zoneOnly) — no fake save prompts.
export function lairRowAffordance(row) {
  if (!isLairRowClickable(row)) return null;
  if (row.zone?.radius_ft != null && row.save_dc == null) return 'zone';
  if (row.advisory) return 'advisory';
  if (row.save_dc != null) return 'save';
  if (row.attack_bonus != null) return 'attack';
  if (row.damage_dice_primary && canRollExpression(row.damage_dice_primary)) return 'damage';
  return 'advisory';
}

export function buildLairRefusalPopup({ monsterName, actionName }) {
  return `<div class="mc-prerequisite-refusal"><h3>Lair Action Refused</h3><p>${monsterName} ${actionName}: no resolvable mechanic (no save, attack, or damage authored on this row). Nothing rolled. ${LAIR_ADVISORY_NOTE}</p></div>`;
}

export function buildLairRefusalLog({ monsterName, actionName }) {
  return {
    type: 'automation',
    automationType: 'lair_action_refused',
    characterName: monsterName,
    abilityName: actionName,
    description: `${monsterName} lair action ${actionName} refused — no resolvable mechanic. Zero effect. ${LAIR_ADVISORY_NOTE}`,
    timestamp: Date.now(),
  };
}

export function buildLairAdvisoryLog({ monsterName, action }) {
  const spell = String(action.advisory).replace(/_/g, ' ');
  const dcNote = action.save_dc != null ? ` (save DC ${action.save_dc} ${action.save_type || 'ability'})` : '';
  // MA-0380: rows may carry their own honest advisory copy
  // (`advisory_message`) — mirrors the legendary advisory seam
  // (monsterLegendaryUses.js MA-0270/0271). Rows without the field keep the
  // MA-0024 illusion-engine copy byte-identical.
  const record = action.advisory_message
    ? `${monsterName} lair action ${action.name}: ${monsterName} ${action.advisory_message} ${LAIR_ADVISORY_NOTE}`
    : `${monsterName} lair action ${action.name}: casts ${spell}${dcNote} — advisory record: concentration/exclusivity and 24-hour immunity on a successful save or when the effect ends are GM-enforced (no illusion-engine consumer). ${LAIR_ADVISORY_NOTE}`;
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: action.name,
    description: record,
    timestamp: Date.now(),
  };
}

export function buildLairAdvisoryPopup({ monsterName, action }) {
  const spell = String(action.advisory).replace(/_/g, ' ');
  const dcNote = action.save_dc != null ? ` (save DC ${action.save_dc} ${action.save_type || 'ability'})` : '';
  if (action.advisory_message) {
    return `<div class="mc-prerequisite-refusal"><h3>Lair Action — ${action.name}</h3><p>${monsterName} ${action.advisory_message} ${LAIR_ADVISORY_NOTE}</p></div>`;
  }
  return `<div class="mc-prerequisite-refusal"><h3>Lair Action — ${action.name}</h3><p>${monsterName} casts ${spell}${dcNote}, no components required, concentration. ${LAIR_ADVISORY_NOTE}</p></div>`;
}

// §45 complexity-ceiling hoist (the file's house idiom): the PROCEEDING-face
// advisory tail — popup + advisory log (bytes unchanged) then the B4-5
// cast-event stamp. The unresolvable refusal in resolveLairRow returns before
// this helper: a blocked cast is not a cast. CAST FACE ONLY (see
// stampLairAdvisorySpellCast): MA-0380 advisory_message rows record their own
// effect copy — no cast claim, no spell name — so they stamp NOTHING.
async function recordLairAdvisoryCast({ monsterName, action, campaignName, setPopupHtml, log, deps }) {
  setPopupHtml(buildLairAdvisoryPopup({ monsterName, action }));
  await log(campaignName, buildLairAdvisoryLog({ monsterName, action }));
  if (!action.advisory_message) {
    stampLairAdvisorySpellCast({ monsterName, action, campaignName, setRV: deps.setRuntimeValue || setRuntimeValue });
  }
}

// One click = one adjudicated effect. Save rows resolve through the existing
// save seam untouched; advisory rows log the spell-named ability_use record.
export async function resolveLairRow({ action, monsterName, campaignName, setPopupHtml, handleSaveRoll, handleAttack, handleDamage, handleZone = null, saveDamageFormula = null, saveConditions = [], deps = {} }) {
  const log = deps.addEntry || addEntry;
  const affordance = lairRowAffordance(action);
  if (!affordance) {
    setPopupHtml(buildLairRefusalPopup({ monsterName, actionName: action?.name || 'Lair Action' }));
    await log(campaignName, buildLairRefusalLog({ monsterName, actionName: action?.name || 'Lair Action' }));
    return { resolved: false, reason: 'unresolvable' };
  }
  if (affordance === 'save') {
    handleSaveRoll(action, saveDamageFormula, saveConditions);
    return { resolved: true, affordance };
  }
  if (affordance === 'zone') {
    handleZone(action);
    return { resolved: true, affordance };
  }
  if (affordance === 'attack') {
    handleAttack(action.name, action.attack_bonus, action);
    return { resolved: true, affordance };
  }
  if (affordance === 'damage') {
    handleDamage(action.name, action.damage_dice_primary, '', action);
    return { resolved: true, affordance };
  }
  await recordLairAdvisoryCast({ monsterName, action, campaignName, setPopupHtml, log, deps });
  return { resolved: true, affordance };
}
