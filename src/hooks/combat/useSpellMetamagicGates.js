import { addEntry } from '../../services/ui/logService.js';
import { assertCanAct } from '../../services/combat/assertCanAct.js';
import { classifyBucket } from '../../services/combat/automation/classifyBucket.js';
import { getMultiTargetSpreadForSpell } from '../../services/rules/spells/postCastRiderService.js';
import { getConsumedMaterial, getMaterialRequirementMessage } from '../../services/rules/spells/materialComponents.js';
import { isFreeCastAuthorized } from '../../services/rules/spells/spellPreparationService.js';
import { prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';
import { consumeMaterial } from '../../services/rules/spells/materialComponents.js';
import { getCurrentSorceryPoints, getMaxSorceryPoints } from './useMetamagic.js';
import { isPsionicSpell, hasPsionicSorcery } from '../../services/rules/spells/metamagicRules.js';
import { tryGateSpell } from './spellGates.js';
import { getCreatureTargets } from './useSpellMetamagicHelpers.js';
import { resolveUnpaidConfirmRefusal, addUnpaidCastRefusalRow } from './useConfirmableFlow.js';
import { resolveTarget } from '../../services/automation/common/targetResolver.js';
import { getCombatContext } from '../../services/rules/combat/damageUtils.js';

// CLA-388: Wild Companion casts Find Familiar "without Material components" — a paid
// grant stamp waives the consumed-material requirement AND its consumption. Without the
// grant the consumed-material gate stays enforced.
function hasWildCompanionWaiver(playerStats, spell, freeCastAuthorized) {
  if (!freeCastAuthorized) return false;
  return [...(playerStats.automation?.actions || []),
    ...(playerStats.automation?.bonusActions || []),
    ...(playerStats.automation?.specialActions || [])].some(e =>
      e.type === 'free_spell' && e.resourceCost === 'wild_companion' &&
      (Array.isArray(e.spell) ? e.spell : [e.spell]).includes(spell.name));
}

// Highest damage-progression level applicable to a cantrip for this caster.
function resolveCantripAutoLevel(spell, playerStats) {
  if (spell.level !== 0 || !spell.damage) return null;
  const charDmg = spell.damage?.damage_at_character_level;
  const slotDmg = spell.damage?.damage_at_slot_level;
  const dmgObj = (charDmg && Object.keys(charDmg).length) ? charDmg : (slotDmg && Object.keys(slotDmg).length ? slotDmg : null);
  if (!dmgObj) return null;
  const levels = Object.keys(dmgObj).map(Number).sort((a, b) => a - b);
  const applicable = levels.filter(l => l <= playerStats.level);
  return applicable.length > 0 ? Math.max(...applicable) : null;
}

// SP-088/SP-089: this Words-of-Creation branch early-returns, so the generic
// prepareSpellCast call below is never reached and Power Word slots were never
// consumed. Spend the slot here (mirroring the generic call and createConfirmHandler)
// on BOTH the target-selected and skip paths — both still cast the spell.
async function spendPowerWordSlot(spell, metaCtx, { playerStats, campaignName, freeCastAuthorized }) {
  const result = await prepareSpellCast(spell, metaCtx, {
    playerName: playerStats.name,
    playerStats,
    campaignName,
    isUpcast: spell.isUpcast,
    upcastLevel: spell.upcastLevel,
    freeCastAuthorized,
    usePsionicPayment: !!spell.usePsionicPayment,
    usePsychicDamage: !!spell.usePsychicDamage,
  });
  if (result.slotConsumed) {
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerStats.name,
      abilityName: spell.name,
      spellName: spell.name,
      description: `${spell.name}: Expended a level ${result.modifiedSpell.level || spell.level} spell slot.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useSpellMetamagicGates:slot-log-error]", e); });
  }
  return result;
}

async function openPowerWordTargetModal({ spell, metaCtx, creatureTargets, multiTargetSpread, setSecondaryTargetModal, onExecute, playerStats, campaignName, freeCastAuthorized }) {
  // fixpass#567 skip-lane scan (LATCH-GAP FAMILY): the picker's Skip/Escape
  // lane calls onSkip RAW (SecondaryTargetModal.jsx:444/:295 — its dispatched
  // latch tracks the CONFIRM dispatch only; the Skip face is never disabled
  // during the skip window). This skip IS a commit face — SP-088/SP-089
  // (:40-43: BOTH chooser paths still cast the spell): the slot spend + cast
  // + spell row run INSIDE the await with the modal clear AFTER, so a second
  // press during the spendPowerWordSlot window re-fired the whole commit
  // (DOUBLE slot spend + DOUBLE cast + DOUBLE spell rows).
  // #519 reject-trace: the awaited leg (prepareSpellCast →
  // claimFreeCastLatchIfNeeded) can reject in principle; on reject the clear
  // never lands — the picker stays mounted with the Skip face still enabled,
  // so the finally release keeps that retry face honest (#510-#512
  // never-wedge law); on resolve the release lands on the unmounting modal
  // (observational no-op). The rejection itself propagates as before — the
  // RAW skip face attaches no catch (pre-existing, unchanged by the latch).
  // Shape (#570 rationale): the claim is closure-scoped — modalConfig is
  // built ONCE per cast and every picker generation receives the SAME onSkip
  // closure, so a captured boolean is the per-lane claim (#564 handler-local
  // re-entry); a fresh cast builds a fresh closure, free by construction
  // (the single modal-state slot admits no concurrent second lane).
  let skipInFlight = false;
  const modalConfig = {
    title: 'Words of Creation — Choose Second Target',
    targets: creatureTargets.map(name => ({ name, type: 'creature' })),
    confirmLabel: 'Cast Spell',
    confirmIcon: 'fa-solid fa-wand-magic-sparkles',
    featureDescription: `When you cast ${spell.name}, you can target a second creature within ${multiTargetSpread.range || '10 ft'} of the first target.`,
    description: 'Select a second creature to also be affected by the spell.',
    onTargetSelected: async (secondTargetName) => {
      // ADJUDICATION BATCH 2026-12-27 item #10 (Class D no-false-claim law): the
      // cast row is written ONLY AFTER the spend resolves — a rejected spend
      // previously left a phantom type:'spell' row for a cast that never happened
      // (no onExecute, no slot row). Rejection still propagates (unchanged
      // contract, #519); zero rows, zero writes on reject. Mirrors
      // spendPowerWordSlot's own after-resolve slot-log shape (:56-65).
      await spendPowerWordSlot(spell, metaCtx, { playerStats, campaignName, freeCastAuthorized });
      addEntry(campaignName, {
        type: 'spell',
        characterName: playerStats.name,
        targetName: secondTargetName,
        spellName: spell.name,
        spellLevel: spell.level,
        castingTime: spell.casting_time,
        timestamp: Date.now(),
      }).catch((e) => { console.error("[useSpellMetamagicGates:log-error]", e); });
      const mCtx = { multiTarget: secondTargetName };
      onExecute(spell, mCtx);
      setSecondaryTargetModal(null);
    },
    onSkip: async () => {
      if (skipInFlight) return;
      skipInFlight = true;
      try {
        // ADJUDICATION BATCH 2026-12-27 item #10 (Class D no-false-claim law):
        // cast row ONLY AFTER the spend resolves — see the onTargetSelected face.
        await spendPowerWordSlot(spell, metaCtx, { playerStats, campaignName, freeCastAuthorized });
        addEntry(campaignName, {
          type: 'spell',
          characterName: playerStats.name,
          spellName: spell.name,
          spellLevel: spell.level,
          castingTime: spell.casting_time,
          timestamp: Date.now(),
        }).catch((e) => { console.error("[useSpellMetamagicGates:log-error]", e); });
        onExecute(spell, {});
        setSecondaryTargetModal(null);
      } finally {
        skipInFlight = false; // settle releases the latch (#510-#512 honest unlatch)
      }
    },
  };
  setSecondaryTargetModal({ secondaryTargetModal: modalConfig });
}

// SP-007: backfill the paid upcast level onto a metaCtx carrier (byte-twin of the
// CLA-086 confirm-lane stamp). prepareSpellCast snapshots its metaCtx argument into
// result.metaCtx BEFORE any caller-side stamp, so the caller stamp alone never reaches
// onExecute — generic automation handlers (arcane_vigor upcast) resolved at base 2.
// Stamp BOTH carriers so the slot level actually consumed reaches downstream resolvers.
function stampPaidSlotLevelOn(carrier, upcastLevel) {
  if (!carrier || carrier.slotLevel || !upcastLevel) return;
  carrier.slotLevel = upcastLevel;
}

// SP-079 (§CLA-208 pay-at-open family): Mass Suggestion pays at chooser CONFIRM,
// not at row-click/open. The chooser is opened by executeSpellCast's automationPopup,
// but the slot spend here (handleNonSorcererCast → prepareSpellCast) previously paid
// BEFORE the chooser even rendered — a Skip/cancel left the lv6 slot spent, zero saves
// resolved, plus a phantom cast log. This branch opens the chooser UNPAID and stamps
// _deferChooserSlotPayment so executeSpellCast skips the cast log and the chooser's
// confirm (MassSuggestionModal.handleCreatureSelectionConfirm) consumes the slot + logs
// once. Mirrors the consumeBarkskinSlot / consumeProtectionFromPoisonSlot pay-at-confirm
// template (useCustomHandlers.js). Same shared lane serves both 2024 and 5e rows.
function isDeferredChooserPaymentSpell(spell) {
  const lower = (spell?.name || '').toLowerCase();
  return lower === 'mass suggestion' && spell?.automation?.type === 'mass_suggestion';
}

// SP-080: Maze has no chooser modal — mazeHandler resolves the armed initiative
// Target combobox via targetResolver.resolveTarget and refuses unarmed casts,
// but handleNonSorcererCast below paid the slot + caster concentration via
// prepareSpellCast BEFORE the handler ran (pay-no-effect leak, §CLA-208 /
// SP-079 deferred-pay family). Resolve the exact same target the handler will
// use and refuse with the handler's own refusal faces (§41 `maze_refused`
// automation log, zero spend, no phantom cast). A valid target keeps the
// paid lane below byte-identical.
function isMazeSpell(spell) {
  const lower = (spell?.name || '').toLowerCase();
  return lower === 'maze' || spell?.automation?.type === 'maze';
}

// Returns true when the cast was refused (unpaid) — mirrors mazeHandler's
// refusal faces, which run only after this gate has already refused.
async function refuseUnarmedMazeCastGate(spell, playerStats, campaignName, setPopupHtml) {
  if (!isMazeSpell(spell)) return false;
  const cs = await getCombatContext(campaignName);
  if (!cs?.creatures || cs.creatures.length === 0) {
    refuseUnarmedMazeCast(spell, playerStats, campaignName, setPopupHtml, 'No creatures in combat.');
    return true;
  }
  const resolved = await resolveTarget(campaignName, playerStats.name);
  if (!resolved?.target?.name) {
    refuseUnarmedMazeCast(spell, playerStats, campaignName, setPopupHtml, 'No target selected.');
    return true;
  }
  if (!cs.creatures.some(c => c.name === resolved.target.name)) {
    refuseUnarmedMazeCast(spell, playerStats, campaignName, setPopupHtml, `Target "${resolved.target.name}" not found in combat.`);
    return true;
  }
  return false;
}

function refuseUnarmedMazeCast(spell, playerStats, campaignName, setPopupHtml, head) {
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spell.name,
      automationType: 'maze_refused',
      description: `${head} ${spell.name} has no effect.`,
    });
  }
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'maze_refused',
    reason: head.startsWith('No creatures') ? 'no_creatures' : 'no_target',
    characterName: playerStats.name,
    abilityName: spell.name,
    description: `${spell.name} refused: ${head.charAt(0).toLowerCase()}${head.slice(1)} Nothing spent.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error("[useSpellMetamagicGates:maze_refused]", e); });
}

// bug-command-no-target-silent-slot-consumption (SP-080 family extension):
// Command's choice modal (Approach/Drop/Flee/Grovel/Halt) is NOT a target
// picker — the armed initiative Target is the only target seam, and
// commandHandler resolves exactly that via targetResolver.resolveTarget and
// refuses unarmed casts with its own copy ("No target selected. Command has no
// effect."). Before this gate the unarmed cast PAID the slot + wrote the
// phantom cast row + fired the hidden-state reveal seam at modal open
// (pay-no-effect leak, §CLA-208 / SP-079 deferred-pay family — the same hole
// SP-080 closed for Maze), then CommandModal DISCARDED the handler's refusal
// popup: the player lost a slot for a spell with no effect and zero feedback.
// Refuse UNPAID here — the exact same target the handler will use, the
// handler's own refusal copy, one `command_refused` audit row, zero spend.
// Both rulesets match name-side (the disk Command rows carry NO automation
// block — the automation.type side is the synthesized-row twin, the
// isMazeSpell shape).
function isCommandSpell(spell) {
  const lower = (spell?.name || '').toLowerCase();
  return lower === 'command' || spell?.automation?.type === 'command';
}

// Returns true when the cast was refused (unpaid) — mirrors mazeHandler's
// refusal resolution, which runs only after this gate has already refused.
async function refuseUnarmedCommandCastGate(spell, playerStats, campaignName, setPopupHtml) {
  if (!isCommandSpell(spell)) return false;
  const cs = await getCombatContext(campaignName);
  if (!cs?.creatures || cs.creatures.length === 0) {
    refuseUnarmedCommandCast(spell, playerStats, campaignName, setPopupHtml, 'No creatures in combat.');
    return true;
  }
  const resolved = await resolveTarget(campaignName, playerStats.name);
  if (!resolved?.target?.name) {
    refuseUnarmedCommandCast(spell, playerStats, campaignName, setPopupHtml, 'No target selected.');
    return true;
  }
  if (!cs.creatures.some(c => c.name === resolved.target.name)) {
    refuseUnarmedCommandCast(spell, playerStats, campaignName, setPopupHtml, `Target "${resolved.target.name}" not found in combat.`);
    return true;
  }
  return false;
}

function refuseUnarmedCommandCast(spell, playerStats, campaignName, setPopupHtml, head) {
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spell.name,
      automationType: 'command_refused',
      description: `${head} ${spell.name} has no effect.`,
    });
  }
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'command_refused',
    reason: head.startsWith('No creatures') ? 'no_creatures' : 'no_target',
    characterName: playerStats.name,
    abilityName: spell.name,
    description: `${spell.name} refused: ${head.charAt(0).toLowerCase()}${head.slice(1)} Nothing spent.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error("[useSpellMetamagicGates:command_refused]", e); });
}

// SP-125: Warding Bond refuses untargeted casts UNPAID (SP-080 maze-refused
// family). The chooser gate (spellGates.gateWardingBond) opens the picker when
// candidates exist and an armed initiative target keeps the paid lane verbatim;
// this gate catches the zero-candidate case (no combat, no party roster) that
// previously fell through to prepareSpellCast and burned the lv2 slot on the
// handler's "No target selected" popup with zero effect (§CLA-208 pay-no-effect).
function isWardingBondSpell(spell) {
  const lower = (spell?.name || '').toLowerCase();
  return lower === 'warding bond' || spell?.automation?.type === 'warding_bond';
}

// Returns true when the cast was refused (unpaid). Mirrors wardingBondHandler's
// exact target resolution: metaCtx name → armed initiative target → picker
// candidates (cs creatures, campaign roster fallback outside combat).
function refuseUntargetedWardingBondGate(spell, metaCtx, { playerStats, campaignName, characters, setPopupHtml }) {
  if (!isWardingBondSpell(spell)) return false;
  if (metaCtx?.wardingBondTargetName) return false;
  // Same candidate list as gateWardingBond — RAW targets ANOTHER creature, so
  // a solo roster (caster only) must still refuse unpaid.
  const candidates = getCreatureTargets(playerStats.name, campaignName, characters || [])
    .filter(name => name !== playerStats.name);
  if (candidates.length > 0) return false;
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spell.name,
      automationType: 'warding_bond_refused',
      description: 'No target selected. Warding Bond has no effect. Nothing spent.',
    });
  }
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'warding_bond_refused',
    reason: 'no_target',
    characterName: playerStats.name,
    abilityName: spell.name,
    description: `${spell.name} refused: no willing creature available to bond with. Nothing spent.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error("[useSpellMetamagicGates:warding_bond_refused]", e); });
  return true;
}

// SP-103: recasting Shapechange while already transformed is RAW "an action to
// shape-shift into a different eligible form" — a free form change, not a new
// casting. cs.shapechangeOriginal is the transform-state source of truth; when it
// exists the chooser reopens UNPAID (no slot, no second concentration, no THP
// re-grant — confirmShapechangeTransform swaps forms only) and stamps
// _shapechangeFormChange so executeSpellCast skips the cast log (mirror
// _deferChooserSlotPayment). Fresh casts (no originals) keep the paid lane intact.
function isShapechangeSpell(spell) {
  const lower = (spell?.name || '').toLowerCase();
  return lower === 'shapechange' || spell?.automation?.type === 'shapechange';
}

async function isShapechangeTransformActive(playerStats, campaignName) {
  const cs = await getCombatContext(campaignName);
  const creature = cs?.creatures?.find(c => c.name === playerStats.name);
  return !!creature?.shapechangeOriginal;
}

async function tryUnpaidShapechangeRecast(spell, metaCtx, { campaignName, onExecute, playerStats }) {
  if (!await isShapechangeTransformActive(playerStats, campaignName)) return false;
  onExecute({ ...spell, _shapechangeFormChange: true }, { ...metaCtx, _shapechangeFormChange: true });
  return true;
}



// S293 / SP-005 family completion — the direct lane's leveled-cast tail,
// extracted to hold handleNonSorcererCast under the complexity ceiling (§45
// idiom): prepareSpellCast pays, an UNPAID leveled cast REFUSES here (no cast
// row, no material consumption, no rider, zero slot bytes — consumeBaseSlot's
// false branch spends nothing — and onExecute never fires; the shared SP-005
// gate keeps the free/psionic/quick-ritual exemptions and an unstamped metaCtx
// (cantrips) non-refusing), otherwise the commit hand-off runs byte-identically
// to the pre-S293 ordering. This closes the slotless-host hole a spent
// race-grant free-cast latch would otherwise leave unbounded: the free leg
// falls through to slot payment, and a host with zero slots at the level
// honestly cannot pay.
async function payAndCommitLeveledCast(spell, metaCtx, {
  campaignName, playerStats, setPopupHtml, onExecute, consumedMaterial, materialsWaived, freeCastAuthorized
}) {
  const isUpcast = spell.isUpcast;
  const upcastLevel = spell.upcastLevel;
  const result = await prepareSpellCast(spell, metaCtx, {
    playerName: playerStats.name,
    playerStats,
    campaignName,
    isUpcast,
    upcastLevel,
    freeCastAuthorized,
    // CLA-271: forward the Psionic Sorcery SP-payment opt-in so prepareSpellCast
    // pays SP, skips the spell slot and logs psionic_sorcery.
    usePsionicPayment: !!spell.usePsionicPayment,
    // CLA-268: forward the Psychic Spells damage-type opt-in so prepareSpellCast
    // stamps _psychicSpellsOverride and the execution resolver swaps to Psychic.
    usePsychicDamage: !!spell.usePsychicDamage,
  });
  const refusal = resolveUnpaidConfirmRefusal(result.metaCtx, (isUpcast && upcastLevel) || spell.level, spell.name);
  if (refusal) {
    refuseUnpaidDirectCast(spell, refusal, { campaignName, playerStats, setPopupHtml });
    return;
  }
  stampPaidSlotLevelOn(metaCtx, upcastLevel);
  stampPaidSlotLevelOn(result.metaCtx, upcastLevel);
  if (consumedMaterial && !materialsWaived) await consumeMaterial(playerStats, consumedMaterial.itemName, campaignName);
  onExecute(result.modifiedSpell, result.metaCtx);
}

// Non-sorcerer cast path: cantrip auto-leveling, concentration-preserving casts,
// and the generic prepareSpellCast slot payment. Mirrors the original ordering exactly.
async function handleNonSorcererCast(spell, metaCtx, {
  campaignName, consumedMaterial, freeCastAuthorized, materialsWaived, onExecute, playerStats, setPopupHtml
}) {
  const cantripAutoLevel = resolveCantripAutoLevel(spell, playerStats);

  // Spell-identity short-circuit BEFORE the await (SP-080 timing family): non-
  // shapechange lanes keep their exact sync onExecute timing.
  if (isShapechangeSpell(spell) && await tryUnpaidShapechangeRecast(spell, metaCtx, { campaignName, onExecute, playerStats })) return;

  if (isDeferredChooserPaymentSpell(spell)) {
    // SP-079: open the chooser unpaid — the spend + cast log move to confirm.
    onExecute({ ...spell, _deferChooserSlotPayment: true, slotLevel: spell.upcastLevel || spell.level }, metaCtx);
    return;
  }

  if (cantripAutoLevel) {
    const preparedSpell = { ...spell, level: cantripAutoLevel, baseLevel: 0 };
    if (consumedMaterial && !materialsWaived) await consumeMaterial(playerStats, consumedMaterial.itemName, campaignName);
    onExecute(preparedSpell, metaCtx);
  } else if (metaCtx.oldConcentrationSpell !== undefined) {
    if (consumedMaterial && !materialsWaived) await consumeMaterial(playerStats, consumedMaterial.itemName, campaignName);
    onExecute(spell, metaCtx);
  } else {
    await payAndCommitLeveledCast(spell, metaCtx, {
      campaignName, playerStats, setPopupHtml, onExecute, consumedMaterial, materialsWaived, freeCastAuthorized
    });
  }
}

// 2026-11-10 improve (missing-material refuse-must-log-and-popup): a cast refused
// because its consumed material is NOT in the caster's backpack must frame the
// refusal in the popup (spell + item + backpack, mirroring the maze_refused /
// warding_bond_refused / enforcement_denied convention) — never just the verbatim
// RAW material sentence with a lone Done — and write an audit row to the campaign
// log. Zero cost: this gate sits BEFORE every payment lane (slot spend,
// consumeMaterial disk write, chooser queues) and before the enforcement gate, so
// a refusal never rolls, spends a slot, or touches the backpack.
function refuseMissingMaterial(spell, consumedMaterial, playerStats, campaignName, setPopupHtml) {
  const refusal = `${spell.name} refused: material component ${consumedMaterial.itemName} is not in ${playerStats.name}'s backpack. Nothing spent.`;
  const requirement = getMaterialRequirementMessage(spell);
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spell.name,
      automationType: 'material_refused',
      description: requirement ? `${refusal} ${requirement}` : refusal,
    });
  }
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'material_refused',
    reason: 'material_missing',
    characterName: playerStats.name,
    abilityName: spell.name,
    spellName: spell.name,
    material: consumedMaterial.itemName,
    description: refusal,
    timestamp: Date.now(),
  }).catch((e) => { console.error("[useSpellMetamagicGates:material_refused]", e); });
}

// S293 / SP-005 family completion — the direct lane's unpaid-refusal face:
// popup (the material_refused idiom) + the shared `<spell>_refused` audit row
// (addUnpaidCastRefusalRow). Hoisted to keep handleNonSorcererCast under the
// complexity ceiling (§45 idiom).
function refuseUnpaidDirectCast(spell, refusal, { campaignName, playerStats, setPopupHtml }) {
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spell.name,
      automationType: 'unpaid_cast_refused',
      description: refusal,
    });
  }
  addUnpaidCastRefusalRow(campaignName, playerStats.name, spell.name, refusal);
}

function isPowerWordSpell(spell) {
  const lower = spell.name ? spell.name.toLowerCase() : '';
  return lower === 'power word heal' || lower === 'power word kill';
}

// Returns true when the multi-target spread consumed the cast (modal opened or
// pending target selector queued); false to fall through to the normal cast.
async function handleMultiTargetGate(spell, metaCtx, {
  campaignName, cfSetPending, characters, freeCastAuthorized, multiTargetSpread, onExecute, playerStats, setSecondaryTargetModal
}) {
  // Charter Class A (B5-13 no-fallback law — #1080 slot-level family, S193/#1218
  // spellLevel sibling-tail census): the retired `spell.level || 0` tails on
  // this lane's faces (the multiTarget arm below + the Power Word modal cast
  // rows in openPowerWordTargetModal) laundered a corrupt row (no level) into
  // a level-0 pending/row. Census: the sole production entry threads the sheet
  // spellbook row (disk clones — all 735 disk rows author a level, both
  // rulesets), so the tails fired only on un-armable corrupt shapes — and the
  // laundered 0 WOULD reach the pending → the multi-target cast rows + the
  // Power Word cast rows. Validate-first (== null — a legal level 0, i.e.
  // Word of Radiance's spread cantrip, flows through), loud console.error
  // naming the defect + the corrupt row, honest refusal (return true — the
  // cast is refused at this gate's door: no modal, no pending, zero writes;
  // the queueSorceryMetamagic twin below is the same family shape).
  if (spell.level == null) {
    console.error(`[useSpellMetamagicGates] handleMultiTargetGate: refusing the multi-target lane for ${spell.name} — spell.level is missing; corrupt spell row. No modal, no pending, no write.`);
    return true;
  }
  const creatureTargets = getCreatureTargets(playerStats?.name, campaignName, characters);
  if (creatureTargets.length === 0) return false;
  if (isPowerWordSpell(spell) && setSecondaryTargetModal) {
    await openPowerWordTargetModal({ spell, metaCtx, creatureTargets, multiTargetSpread, setSecondaryTargetModal, onExecute, playerStats, campaignName, freeCastAuthorized });
    return true;
  }
  cfSetPending('multiTarget', {
    spell,
    spellName: spell.name,
    spellLevel: spell.level,
    castingTime: spell.casting_time,
    range: multiTargetSpread.range || '10 ft',
    creatureTargets,
  });
  return true;
}

function isBlockedByConsumedMaterial(consumedMaterial, materialsWaived, playerStats, hasMaterial) {
  return !!(consumedMaterial && !materialsWaived && !hasMaterial(playerStats, consumedMaterial.itemName));
}

// CLA-312: the EFFECTIVE cast level for free-cast authorization — the upcast
// level when casting isUpcast, else the row's own level. Extracted verbatim
// out of gateMetamagic (single consumer) to hold the function under the
// complexity ceiling while the SP-080-family unarmed-refusal gates are added.
function resolveEffectiveGateLevel(spell) {
  return (spell.isUpcast && spell.upcastLevel) || spell.level;
}

function queueSorceryMetamagic(spell, metaCtx, { playerStats, cfSetPending }) {
  let sorcerySpell = spell;
  if (spell.level === 0 && spell.damage) {
    const autoLevel = resolveCantripAutoLevel(spell, playerStats);
    if (autoLevel) {
      sorcerySpell = { ...spell, level: autoLevel, baseLevel: 0 };
    }
  }

  // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
  // retired `|| 0` tail launders a corrupt row (all three level faces nullish)
  // into a level-0 metamagic pending — the pending spellLevel and psionicCost
  // then resolve at the fabricated cantrip level. Validate-first (== null / ??
  // — the cantrip sorcery conversion above stamps baseLevel 0, a LEGAL level
  // that flows through), loud console.error naming the defect + the corrupt
  // row, honest refusal (return — BEFORE cfSetPending: no pending, zero
  // writes).
  if (metaCtx?.slotLevel == null && sorcerySpell.baseLevel == null && sorcerySpell.level == null) {
    console.error(`[useSpellMetamagicGates] queueSorceryMetamagic: refusing the sorcery metamagic picker for ${spell.name} — slot level is missing (metaCtx.slotLevel, baseLevel and level); corrupt spell row. No pending, no write.`);
    return;
  }
  const spellLevel = metaCtx?.slotLevel ?? (sorcerySpell.baseLevel ?? sorcerySpell.level);
  const currentSP = getCurrentSorceryPoints(playerStats.name, getMaxSorceryPoints(playerStats));
  const isPsionic = isPsionicSpell(playerStats, spell.name);
  const hasPsionic = hasPsionicSorcery(playerStats);

  cfSetPending('metamagic', {
    spell: sorcerySpell,
    spellName: spell.name,
    spellLevel: spellLevel,
    castingTime: spell.casting_time,
    _currentSP: currentSP,
    isPsionic: isPsionic && hasPsionic,
    psionicCost: isPsionic && hasPsionic ? spellLevel : 0,
    _metaCtx: metaCtx,
  });
}

export async function gateMetamagic(spell, metaCtx, {
  hasMaterial, setPopupHtml, isSorcerer, playerStats, campaignName, cfSetPending, setSecondaryTargetModal, characters, onExecute
}) {
  const consumedMaterial = getConsumedMaterial(spell);
  // CLA-312: gate free-cast authorization on the EFFECTIVE cast level.
  const gateLevel = resolveEffectiveGateLevel(spell);
  const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, spell.name, gateLevel, playerStats, campaignName);
  const materialsWaived = hasWildCompanionWaiver(playerStats, spell, freeCastAuthorized);
  // Material gate runs FIRST — before the enforcement gate and every payment
  // lane: a missing reagent refuses unpaid (refuseMissingMaterial: refusal copy
  // + material_refused audit row, zero spend).
  if (isBlockedByConsumedMaterial(consumedMaterial, materialsWaived, playerStats, hasMaterial)) {
    refuseMissingMaterial(spell, consumedMaterial, playerStats, campaignName, setPopupHtml);
    return;
  }

  // Owner ruling 2026-11-10 (bug-turnlock-spell-denial-pays-slot-and-material): an
  // enforcement turn-lock denial is an out-of-world permission gate — it must cost
  // NOTHING (no slot, no material disk write, no concentration stamp). Mirrors the
  // attack lane's proven-clean gate placement (useCharActionsAttackHandlers
  // runAttackClick gates BEFORE any execution side effects; FV2 clean-denial witness
  // law: denial faces write ONLY the enforcement_denied row). Every payment lane
  // below (prepareSpellCast slot spend, consumeMaterial, chooser queues that pay on
  // confirm) sits behind this gate, so a denial never reaches them. The
  // useSpellCastExecutor runCast gate stays as the execute-chokepoint backstop and
  // holds the charge:true economy tap — do NOT charge here or actionEconomy would
  // double-charge. CLA pay-early (CLA-389/391) still governs IN-WORLD failures
  // (out-of-range, fizzled) which pay normally; it never covers this seam.
  if (!assertCanAct({
    campaignName,
    creatureName: playerStats.name,
    bucket: classifyBucket(spell),
    setPopupHtml,
    source: 'useSpellMetamagicGates',
  }).allowed) return;

  // Owner ruling 2026-12-18 (W17a — async-gate refusal drop, run2#2387):
  // tryGateSpell returns the handler's RAW result — a boolean for the sync
  // gates, a Promise for the four async gates (gateHoldPerson /
  // gateCharmPerson / gateAnimalFriendship / gateAuraOfLife). AWAIT the Promise
  // face instead of letting the floating Promise itself read as "handled": a
  // refused async cast (Hold Person vs an all-Ooze board, Aura of Life with no
  // party) used to drop silently — no pending, no fallthrough, no
  // refuse-log/popup — while a sync refusal fell through. The async gates now
  // refuse per the SP-080/SP-125 family (popup + refusal row, nothing spent),
  // so an awaited `true` is a real handled face; the SYNC gates keep their
  // synchronous contract — a declined sync gate still falls through in the
  // same tick, and an awaited async `false` falls through too (the fallthrough
  // parity the ruling restores).
  const gateResult = tryGateSpell(spell.name, campaignName, cfSetPending, {
    spell,
    metaCtx,
    playerStats,
    characters,
    isSorcerer,
    setPopupHtml,
  });
  const handled = gateResult instanceof Promise ? await gateResult : gateResult;
  if (handled) return;

  // CLA-388 etc.: Words-of-Creation / Power Word spells open a second-target flow first.
  const multiTargetSpread = isPowerWordSpell(spell) ? { range: '10 ft' } : getMultiTargetSpreadForSpell(playerStats, spell.name);
  if (multiTargetSpread && await handleMultiTargetGate(spell, metaCtx, { campaignName, cfSetPending, characters, freeCastAuthorized, multiTargetSpread, onExecute, playerStats, setSecondaryTargetModal })) {
    return;
  }

  // SP-080: refuse an unarmed Maze cast BEFORE any payment lane (slot + caster
  // concentration). Short-circuit on spell identity so non-Maze lanes keep their
  // exact sync timing (other-paths tests assert onExecute inside a sync act()).
  if (isMazeSpell(spell) && await refuseUnarmedMazeCastGate(spell, playerStats, campaignName, setPopupHtml)) return;

  // bug-command-no-target-silent-slot-consumption (SP-080 family): refuse an
  // unarmed Command cast BEFORE any payment lane — the choice modal is not a
  // target picker, so the armed initiative Target is the only door, and an
  // unarmed cast used to pay the slot + write the phantom cast row + fire the
  // reveal seam at modal open, then discard the handler's refusal popup in
  // CommandModal. Same sync short-circuit law as the Maze line above.
  if (isCommandSpell(spell) && await refuseUnarmedCommandCastGate(spell, playerStats, campaignName, setPopupHtml)) return;

  // SP-125: refuse an untargeted Warding Bond cast BEFORE any payment lane.
  // The chooser above (tryGateSpell → gateWardingBond) already collected a
  // target when candidates existed; reaching here with zero candidates means
  // wardingBondHandler would refuse anyway — refuse honestly unpaid instead
  // of paying the lv2 slot for a popup.
  if (refuseUntargetedWardingBondGate(spell, metaCtx, { playerStats, campaignName, characters, setPopupHtml })) return;

  if (!isSorcerer) {
    await handleNonSorcererCast(spell, metaCtx, { campaignName, consumedMaterial, freeCastAuthorized, materialsWaived, onExecute, playerStats, setPopupHtml });
    return;
  }

  queueSorceryMetamagic(spell, metaCtx, { playerStats, cfSetPending });
}


