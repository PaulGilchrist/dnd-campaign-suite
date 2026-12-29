import { getCombatSummary, loadCombatSummary } from '../../services/encounters/combatData.js';
import { getAllyList } from '../useAllySelection.js';
import { getCsAndTargets, extractMaxTargets, resolveHumanoids, resolveBeasts, makePending, isSpareTheDyingTarget } from './spellGateHelpers.js';
import { getCreatureTargets } from './useSpellMetamagicHelpers.js';
import { getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js';
import { isCreatureDead } from '../../services/shared/hpModifier.js';
import { resolveAuraOfLifeParty } from '../../services/automation/handlers/buffs/auraOfLifeHandler.js';
import { checkAnyArmor } from '../../services/rules/core/speedUtils.js';
import { deriveMagicMissileDarts } from '../../services/rules/core/spellDamageUtils.js';
import { loadEquipment } from '../../services/ui/dataLoader.js';
import { addEntry } from '../../services/ui/logService.js';

// ── Spell gate handlers ──────────────────────────────────────────────────────
// All gates take a single options object:
// { spell, campaignName, cfSetPending, playerStats, metaCtx, characters, isSorcerer, setPopupHtml }

// ── Class A #1110 (S35 — the #1092 range-guard fleet twin, gate-lane shape) ──
// The validated range face (null = corrupt/missing — the gate refuses loudly,
// never fabricates). Every production cast row threads the sheet row (the sole
// gateMetamagic caller passes its `spell`), and ALL 735 disk spell rows (BOTH
// rulesets — public/data/spells.json 341 + public/data/2024/spells.json 394)
// author a non-empty top-level `range`, so a gated row without one is corrupt:
// the retired `spell.range || '<literal>'` tails silently fabricated the book
// range onto the picker popup. Owner adjudication lineage (#1092 S16,
// 2026-12-22): the row is the sole author — no lane may author ANY range (a
// book-true default is still a fabrication; the corrupt-only face refuses).
function resolveGateRange(spell) {
  const range = spell?.range;
  return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist (the refuseNoHumanoidTarget shared-refusal precedent in this file):
// the missing-range refusal shared by every gated range face (validate-first
// guard + loud console.error + popup, ZERO writes) — the #1092
// refuseMissingDeathWardRange twin, gate-lane wiring. Returns true (handled):
// the cast STOPS before every payment lane — the slot is only spent at picker
// confirm, which never opens. (The gate-map fall-through `return false` is the
// NO-TARGET face only — a corrupt row never falls through to the slot-spending
// generic lane.) Class C W13-A alignment (owner ruling 2026-12-29): a corrupt
// row range is a developer data-hole — refusalLog law W13-A keeps
// developer-only data-hole guards console-only; the logFeatureRefusal row is
// retired with its 'range_missing' machine token for EVERY gate that consumes
// this shared refusal (the disk census at :18-27 makes the face corrupt-only
// for all of them — the rule-blocked gate faces keep their own rows:
// no_humanoid / no_beast / no_corpse / no_party / the armor prerequisite).
// The chooser gates' damage_types_missing face is the SAME data-hole class
// (every canonical chooser row authors damageTypes — census at the
// refuseMissingGateChooserDamageTypes comment) and was converted with it:
// console-only, 'damage_types_missing' token retired with the row.
// playerStats/campaignName stay in the signature
// (positional call convention; the row was their only consumer).
function refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml) {
  const spellName = spell?.name || 'Unknown spell';
  console.error(`[spellGates] ${spellName}: refusing the cast — the spell row carries no range; corrupt row, zero writes (never fabricate):`, spell);
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spellName,
      description: `${spellName} refused: the spell row's range could not be resolved. Nothing spent.`,
    });
  }
  return true;
}

function gateForesight({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { includeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('foresight', makePending('foresight', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateSanctuary({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { includeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('sanctuary', makePending('sanctuary', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

// SP-125: Warding Bond (2024) targets ANOTHER willing creature and is not
// concentrated. The sheet lane previously fell through to the generic paid lane
// (gateMetamagic → prepareSpellCast) so an unarmed cast burned the lv2 slot on
// the handler's no-target refusal popup, and metaCtx.wardingBondTargetName was
// never set outside combat (no SecondaryTargetModal path). This gate opens the
// SecondaryTarget chooser UNPAID — confirm consumes the slot (pay-at-confirm,
// SP-079/SP-080 family) and the runner threads the chosen name onto the handler
// metaCtx. An armed initiative target keeps the verified paid lane byte-identical
// (wardingBondHandler resolves the armed target via its documented fallback).
// No candidates at all → the unpaid refusal gate in gateMetamagic catches it.
function gateWardingBond({ spell, campaignName, cfSetPending, playerStats, characters, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const cs = getCombatSummary(campaignName);
  const armed = cs?.creatures ? getTargetFromAttacker(cs, playerStats.name)?.name : null;
  if (armed) return false;
  const creatureTargets = getCreatureTargets(playerStats.name, campaignName, characters || [])
    .filter(name => name !== playerStats.name);
  if (creatureTargets.length > 0) {
    cfSetPending('wardingBond', makePending('wardingBond', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateProtectionFromEvilAndGood({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { includeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('protectionFromEvilAndGood', makePending('protectionFromEvilAndGood', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateProtectionFromPoison({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { includeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('protectionFromPoison', makePending('protectionFromPoison', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateStoneSkin({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('stoneSkin', makePending('stoneSkin', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateHoldMonster({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { excludeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('holdMonster', makePending('holdMonster', spell, {
      range,
      creatureTargets,
      maxTargets: extractMaxTargets(spell),
    }));
    return true;
  }
  return false;
}

// Owner ruling 2026-12-18 (W17a — async-gate refusal drop, run2#2387): an
// async gate's no-target face REFUSES — it never returns false into a floating
// Promise (the old silent cast-drop: no pending, no fallthrough, no
// refuse-log/popup). The refusal face is the SP-080/SP-125 family idiom the
// gate map already carries (gateRevivify zero-corpse / gateAnimalFriendship
// zero-beast): automation_info refusal popup naming the blocker + "No spell
// slot was expended." + one <spell>_refused audit row (refuse-must-log law).
// The row is the sole server write — the picker never opens, so no slot is
// reached. The humanoid twins (Hold Person / Charm Person) share one face;
// the caller (gateMetamagic) AWAITS the gate's honest boolean.
function refuseNoHumanoidTarget({ spell, playerStats, campaignName, setPopupHtml, popupType, refusedType }) {
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spell.name,
      automationType: popupType,
      description: `No Humanoid targets available for ${spell.name}. The spell needs a Humanoid on the board. No spell slot was expended.`,
    });
  }
  addEntry(campaignName, {
    type: 'automation',
    automationType: refusedType,
    reason: 'no_humanoid',
    characterName: playerStats?.name,
    abilityName: spell.name,
    spellName: spell.name,
    description: `${spell.name} refused: no Humanoid targets are available. Nothing spent.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error(`[refuseNoHumanoidTarget:${refusedType}]`, e); });
  return true;
}

async function gateHoldPerson({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const targets = await resolveHumanoids(campaignName, playerStats.name);
  if (targets.length > 0) {
    cfSetPending('holdPerson', makePending('holdPerson', spell, {
      range,
      creatureTargets: targets,
      maxTargets: extractMaxTargets(spell),
    }));
    return true;
  }
  return refuseNoHumanoidTarget({ spell, playerStats, campaignName, setPopupHtml, popupType: 'holdPerson', refusedType: 'hold_person_refused' });
}

function gatePolymorph({ spell, campaignName, cfSetPending, characters, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('polymorph', makePending('polymorph', spell, {
      range,
      creatureTargets,
      maxTargets: 1,
      characters,
    }));
    return true;
  }
  return false;
}

function gateShapechange({ spell, campaignName, cfSetPending, playerStats, characters, isSorcerer, setPopupHtml }) {
  if (!isSorcerer) return false;
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { includeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('shapechange', makePending('shapechange', spell, {
      range,
      creatureTargets,
      maxTargets: 1,
      characters,
    }));
    return true;
  }
  return false;
}

function gateAnimalShapes({ spell, campaignName, cfSetPending, playerStats, characters, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const allies = getAllyList(playerStats.name);
  const cs = getCombatSummary(campaignName);
  if (!cs?.creatures) {
    console.error(`Creature targets empty for ${spell?.name || 'unknown'}: cs=${cs ? 'exists' : 'null'}, characters.length=undefined`);
  }
  const creatureTargets = cs?.creatures
    ?.filter(c => allies.some(a => a.toLowerCase() === c.name.toLowerCase()))
    ?.map(c => c.name) || [];
  if (creatureTargets.length > 0) {
    cfSetPending('animalShapes', makePending('animalShapes', spell, {
      range,
      creatureTargets,
      maxCR: 4,
      characters,
    }));
    return true;
  }
  return false;
}

function gateTruePolymorph({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('truePolymorph', makePending('truePolymorph', spell, {
      range,
      creatureTargets,
    }));
    return true;
  }
  return false;
}

async function gateCharmPerson({ spell, campaignName, cfSetPending, playerStats, characters, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const targets = await resolveHumanoids(campaignName, playerStats.name);
  if (targets.length > 0) {
    cfSetPending('charmPerson', makePending('charmPerson', spell, {
      range,
      creatureTargets: targets,
      maxTargets: extractMaxTargets(spell),
      characters,
    }));
    return true;
  }
  return refuseNoHumanoidTarget({ spell, playerStats, campaignName, setPopupHtml, popupType: 'charmPerson', refusedType: 'charm_person_refused' });
}

function gateCharmMonster({ spell, campaignName, cfSetPending, playerStats, characters, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { excludeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('charmMonster', makePending('charmMonster', spell, {
      range,
      creatureTargets,
      maxTargets: extractMaxTargets(spell),
      characters,
    }));
    return true;
  }
  return false;
}

function gateBanishment({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { excludeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('banishment', makePending('banishment', spell, {
      range,
      creatureTargets,
      maxTargets: extractMaxTargets(spell),
    }));
    return true;
  }
  return false;
}

function gatePrismaticSpray({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { excludeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('prismatic_spray', makePending('prismatic_spray', spell, {
      range,
      creatureTargets,
      maxTargets: null,
    }));
    return true;
  }
  return false;
}

function gateLesserRestoration({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('lesserRestoration', makePending('lesserRestoration', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateGreaterRestoration({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('greaterRestoration', makePending('greaterRestoration', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateRemoveCurse({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('removeCurse', makePending('removeCurse', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateAid({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('aid', makePending('aid', spell, { range, maxTargets: 3, creatureTargets }));
    return true;
  }
  return false;
}

function gateBane({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    // SP-011: upcast-aware cap (RAW +1 target per slot above 1st) — Banishment/
    // Hold Person extractMaxTargets precedent replaces the static lv1 hardcode.
    cfSetPending('bane', makePending('bane', spell, { range, maxTargets: extractMaxTargets(spell) || 3, creatureTargets }));
    return true;
  }
  return false;
}

function gateBless({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    // SP-011 bless twin of gateBane: upcast-aware cap (RAW +1 target per slot
    // above 1st) — extractMaxTargets reads the disk upcast_at_slot_level ladder;
    // the || 3 tail is the book's "up to three creatures" base for ladder-less
    // rows (the 2024 Bless row) — the same pinned-contract tail gateBane carries.
    cfSetPending('bless', makePending('bless', spell, { range, maxTargets: extractMaxTargets(spell) || 3, creatureTargets }));
    return true;
  }
  return false;
}

function gateHolyAura({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    // Charter Class A (B5-13 no-fallback law — #1080 slot-level family, S202/#1232
    // census): the retired `spellLevel: 8` literal extras override FABRICATED a
    // level-8 stamp over ANY corrupt row (a level-5 row's paid-skip refund would
    // credit spell_slots_level_8; a level-0 row would stamp the fabricated 8 over
    // the cantrip face) — zero healthy function (makePending's validated base
    // stamp already carries the row's level; Holy Aura is lv8 on disk in BOTH
    // rulesets, so the literal was byte-identical on every healthy row — upcast
    // included, which rides the separate spell.upcastLevel face that every
    // game-value consumer reads first). The row is the sole author (#1110 law);
    // the corrupt nullish face is refused loudly by makePending's validate-first
    // throw (spellGateHelpers.js:111-114).
    cfSetPending('holyAura', makePending('holyAura', spell, {
      range,
      creatureTargets,
    }));
    return true;
  }
  return false;
}

function gateFaerieFire({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { excludeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    // Charter Class A (B5-13 no-fallback law — #1080 slot-level family, S193/#1218
    // census): the retired `spellLevel: spell.level || 1` extras override
    // FABRICATED a level-1 stamp over a corrupt level-0 row — zero healthy
    // function (makePending's validated base stamp already carries the row's
    // level; Faerie Fire is lv1 on disk in BOTH rulesets, so the override was
    // byte-identical on every healthy row). The row is the sole author (#1110
    // law); the corrupt nullish face is refused loudly by makePending's
    // validate-first throw (spellGateHelpers.js:111-114).
    cfSetPending('faerieFire', makePending('faerieFire', spell, {
      range,
      creatureTargets,
    }));
    return true;
  }
  return false;
}

function gateSlow({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('slow', makePending('slow', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateHaste({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('haste', makePending('haste', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateEnhanceAbility({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { includeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('enhanceAbility', makePending('enhanceAbility', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateBarkskin({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('barkskin', makePending('barkskin', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateInvisibility({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('invisibility', makePending('invisibility', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateGreaterInvisibility({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('greaterInvisibility', makePending('greaterInvisibility', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateFeignDeath({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('feignDeath', makePending('feignDeath', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateHeal({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('heal', makePending('heal', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateLongstrider({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('longstrider', makePending('longstrider', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

// LANE GZ (GX4=C 2026-11-30): True Seeing — gateLongstrider twin (Touch,
// willing creature including the caster; the disk row is concentration-FALSE,
// '1 hour' on both rulesets). The confirm runner lands in
// useSimpleSpellHandlers SIMPLE_SPECS → applyTrueSeeing (buff + {600,'rest'}
// ladder clock); without this gate the paid generic lane casts with zero
// effect (row has no damage/dc — today's census).
function gateTrueSeeing({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { includeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('trueSeeing', makePending('trueSeeing', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

// LANE WW1 (W-WALK sanction 2026-11-30): Wind Walk — gatePassWithoutTrace
// twin ('30 feet', the caster included: "You and up to ten willing creatures").
// The cap rides the DISK byte (maxTargets: 10) via extractMaxTargets; the
// confirm runner lands in useSimpleSpellHandlers SIMPLE_SPECS → applyWindWalk
// (per-target gaseous buff/te + {4800,'rest'} ladder clock derived off the
// disk '8 hours' duration).
function gateWindWalk({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { includeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('windWalk', makePending('windWalk', spell, { range, maxTargets: extractMaxTargets(spell) || 10, creatureTargets }));
    return true;
  }
  return false;
}

// SP-110: Spare the Dying can only target a living creature at 0 Hit Points.
// Canonical HP truth: PCs via the runtime store, monsters via cs.currentHp
// (pitfall 29). Returns true even when no valid target exists (refusal popup)
// so the cast never falls through to the generic path — mirrors gateRevivify.
function gateSpareTheDying({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { cs, creatureTargets } = getCsAndTargets(campaignName, { excludeCaster: true, casterName: playerStats.name });
  const dyingTargets = creatureTargets.filter(name => isSpareTheDyingTarget(cs, name));
  if (dyingTargets.length > 0) {
    cfSetPending('spareTheDying', makePending('spareTheDying', spell, { range, creatureTargets: dyingTargets }));
    return true;
  }
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spell.name,
      automationType: 'spareTheDying',
      description: 'No living creature at 0 Hit Points is in range. Spare the Dying can only target a living creature that has 0 Hit Points, and has no effect on undead or constructs.',
    });
  }
  return true;
}

function gatePassWithoutTrace({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('passWithoutTrace', makePending('passWithoutTrace', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateBeaconOfHope({ spell, campaignName, cfSetPending, characters, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  let { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length === 0 && characters.length > 0) {
    creatureTargets = characters.map(c => c.name);
  }
  if (creatureTargets.length > 0) {
    cfSetPending('beaconOfHope', makePending('beaconOfHope', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

// LANE WW2 PRE-ITEM P1 (owner dispatch 2026-11-30): the picker cap rides the
// DISK (G12c-5=A data-authority lineage) — extractMaxTargets first (gateWindWalk
// :413 precedent), then the row's static automation.maxTargets byte (both
// rulesets author maxTargets: 12), and a disk hole logs LOUD falling to the
// prose "Up to twelve other creatures" value (windWalkHandler.handle disk-hole
// idiom) — never a silent guess.
function gateHeroesFeast({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    let maxTargets = extractMaxTargets(spell);
    if (!Number.isFinite(maxTargets)) maxTargets = spell.automation?.maxTargets;
    if (!Number.isFinite(maxTargets)) {
      console.error(`[spellGates:heroesFeast] disk hole: no numeric maxTargets byte — prose value 12 applied`);
      maxTargets = 12;
    }
    cfSetPending('heroesFeast', makePending('heroesFeast', spell, {
      range,
      maxTargets,
      creatureTargets,
    }));
    return true;
  }
  return false;
}

// SP-074: RAW "You touch a willing creature who isn't wearing armor" — the picker
// only offers unarmored targets, decided by the CLA-225 armor-category predicate
// (speedUtils.checkAnyArmor catalog lookup, not name heuristics). Combatants whose
// character JSON is not loaded (EB joins) pass leniently (gridless-lenient §42).
// Refusals log `mage_armor_refused` with reason (§41, zero spend); when nobody is
// eligible an automation_info refusal face shows and the cast never falls through
// to the slot-spending generic path (gateRevivify/gateSpareTheDying precedent).
async function logMageArmorRefusals(refusedNames, spellName, campaignName) {
  for (const name of refusedNames) {
    await addEntry(campaignName, {
      type: 'automation',
      automationType: 'mage_armor_refused',
      characterName: name,
      abilityName: spellName,
      description: `${spellName} refused: ${name} is wearing armor — the spell requires a willing creature who isn't wearing armor. Nothing spent.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[gateMageArmor:mage_armor_refused]', e); });
  }
}

async function resolveMageArmorTargets({ spell, campaignName, cfSetPending, characters, setPopupHtml, creatureTargets, range }) {
  const allEquipment = await loadEquipment();
  const refused = [];
  const eligible = creatureTargets.filter(name => {
    const equipped = (characters || []).find(c => c.name === name)?.inventory?.equipped;
    if (Array.isArray(equipped) && checkAnyArmor(equipped, allEquipment)) {
      refused.push(name);
      return false;
    }
    return true;
  });

  if (refused.length > 0) {
    await logMageArmorRefusals(refused, spell.name || 'Mage Armor', campaignName);
  }
  if (eligible.length > 0) {
    cfSetPending('mageArmor', makePending('mageArmor', spell, { range, creatureTargets: eligible }));
    return;
  }
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spell.name,
      automationType: 'mageArmor',
      description: `No unarmored creature is in range. ${spell.name || 'Mage Armor'} can only target a willing creature who isn't wearing armor, and ends early if the target dons armor. No spell slot was expended.`,
    });
  }
}

// Synchronous false on empty cs keeps the generic-path fallthrough byte-compatible
// (useSpellMetamagicFlow.console-error pin) — an async gate's Promise would be
// truthy and swallow it. The armor catalog filter (loadEquipment) then resolves the
// picker async (gateHoldPerson precedent — the awaited slot spend only happens at
// picker confirm, so nothing burns before eligibility is known).
function gateMageArmor({ spell, campaignName, cfSetPending, characters, setPopupHtml, playerStats}) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length === 0) return false;
  resolveMageArmorTargets({ spell, campaignName, cfSetPending, characters, setPopupHtml, creatureTargets, range });
  return true;
}

// Class A #1131 (S46 — the #1125 damageTypes-chooser twin, gate-lane shape) +
// S116 (#1176 follow-on #1 — O-5 data-authority wiring): the validated chooser
// menu SHARED BY BOTH damage-type chooser gates. Protection from Energy: the
// disk rows (BOTH rulesets — 5e spells.json 'Protection From Energy' + 2024
// spells.json 'Protection from Energy') author damageTypes
// ['Acid','Cold','Fire','Lightning','Thunder'] on the protection_from_energy
// automation. 2024 Resistance: the disk row authors the book-true 11-type menu
// (PHB'24 p.312 — #1176 S59[b]) on the damage_reduction automation. THIS
// pending's damageTypes IS the primary production chooser menu (TargetSpellPopups
// renders it; the SP-093 two-stage lane threads it — #1125's handler guard never
// covered this lane: the gate pending bypasses handle()). So a row without a
// usable face is corrupt-only: the retired
// `spell.automation?.damageTypes || [<book-true default>]` tails FABRICATED the
// picker's option set (a book-true default is still a fabrication — the Death
// Ward lesson), and the retired gateResistance:832 hardcoded 11-type constant
// LAUNDERED a corrupt row past the same law (S116 — the disk row is the sole
// menu source; the row is the author, the #1092 lineage).
function resolveGateChooserDamageTypes(spell) {
  const damageTypes = spell?.automation?.damageTypes;
  if (!Array.isArray(damageTypes) || damageTypes.length === 0) return null;
  return damageTypes.every(t => typeof t === 'string' && t.trim() !== '') ? damageTypes : null;
}

// §45-hoist (the refuseMissingGateRange twin above): the missing-damageTypes
// refusal SHARED BY BOTH chooser gates (validate-first guard + loud
// console.error + popup, ZERO writes). Class C W13-A alignment (owner ruling
// 2026-12-29): a corrupt row damageTypes is a developer data-hole — every
// canonical chooser row authors the face (the disk census at :770-786: 5e +
// 2024 Protection from Energy + the 2024 Resistance), so the refusal row is
// retired with its 'damage_types_missing' machine token (refusalLog.js:7-8;
// the logFeatureRefusal import went dead with this last consumer — Class E).
// Returns true (handled): the cast STOPS before cfSetPending — the same
// no-fallthrough law as the corrupt-range face (a corrupt row never falls
// through to the slot-spending generic lane). fallbackName is POPUP COPY ONLY
// — the display name for a corrupt row that carries no name of its own (never
// menu data; the row is the author). playerStats/campaignName stay in the
// signature (positional call convention; the row was their only consumer).
function refuseMissingGateChooserDamageTypes(spell, playerStats, campaignName, setPopupHtml, fallbackName) {
  const spellName = spell?.name || fallbackName;
  console.error(`[spellGates] ${spellName}: refusing the cast — the spell row's automation carries no usable damageTypes; corrupt row, zero writes (never fabricate the chooser menu):`, spell);
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spellName,
      description: `${spellName} refused: the spell row's damageTypes could not be resolved. Nothing spent.`,
    });
  }
  return true;
}

function gateProtectionFromEnergy({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  // Class A #1131 (S46): validate-first — corrupt damageTypes refuses unpaid
  // (never fabricate the chooser menu; #1125 handler twin, gate lane).
  const damageTypes = resolveGateChooserDamageTypes(spell);
  if (!damageTypes) return refuseMissingGateChooserDamageTypes(spell, playerStats, campaignName, setPopupHtml, 'Protection from Energy');
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('protectionFromEnergy', makePending('protectionFromEnergy', spell, {
      range,
      creatureTargets,
      damageTypes,
    }));
    return true;
  }
  return false;
}

// B1-3 (owner ruling 2026-12-20 — resistance-ruleset-aware): the gate arms the
// RULESET-AWARE lane. The 2024 Resistance is damage reduction + a damage-type
// chooser (effectMode 'damage_reduction' + damageTypes). The 2014 (5e)
// Resistance is a SAVE BONUS — "the target can roll a d4 and add the number
// rolled to one saving throw of its choice … then the spell ends" (effectMode
// 'save_bonus', NO chooser: the two-stage lane completes the cast at
// target-select). The ruleset signal is the caster's `rules` field —
// rules-ABSENT defaults to 5e (the app-wide canonical: rules-helpers.js:8
// getRulesType, the #695/B5-7 precedent).
// S116 (#1176 follow-on #1 — O-5 data-authority wiring): the 2024 chooser menu
// READS the disk row's authored damageTypes (PHB'24 p.312 — #1176 S59[b])
// through the SHARED chooser validation (resolveGateChooserDamageTypes): the
// disk row is the sole menu source. Validate-first per B5-13 — a 2024 row
// lacking the authored face REFUSES loudly (the retired :832 hardcoded
// 11-type constant laundered a corrupt row past this law). The 5e save_bonus
// lane has NO chooser (B1-3) and reads no menu — its row carries no damageTypes
// by design (the #56 disk-token pin).
function gateResistance({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const is2024 = (playerStats?.rules || '5e') === '2024';
  // S116: the 2024 chooser menu validate-first — BEFORE the target face, so a
  // corrupt 2024 row refuses unpaid on BOTH target faces (the no-fallthrough
  // law: a corrupt row never falls through to the slot-spending generic lane).
  let damageTypes = null;
  if (is2024) {
    damageTypes = resolveGateChooserDamageTypes(spell);
    if (!damageTypes) return refuseMissingGateChooserDamageTypes(spell, playerStats, campaignName, setPopupHtml, 'Resistance');
  }
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('resistance', makePending('resistance', spell, {
      range,
      creatureTargets,
      effectMode: is2024 ? 'damage_reduction' : 'save_bonus',
      ...(is2024 ? { damageTypes } : {}),
    }));
    return true;
  }
  return false;
}

// SP-075: the popup carries the chosen level as spell.upcastLevel (SpellDetailPopup
// onCast), not spell.level — read the EFFECTIVE level so the Distribute popup's
// dart total matches the slot about to be paid (CLA-312 effective-level convention).
// Run-BK 2026-12-06 data-authority law: the dart total derives from the spell's
// canonical disk damage_at_slot_level row (deriveMagicMissileDarts), not a
// hardcoded ladder — the same derivation executeMagicMissile rolls with.
function gateMagicMissile({ spell, campaignName, cfSetPending }) {
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
    // retired `|| 1` tail fabricated the level-1 dart tier (3 darts) onto a
    // corrupt cast row — the SP-075 data-authority law above demands the cast's
    // REAL slot level (deriveMagicMissileDarts is the row authority, never a
    // fabricated key). Validate-first (== null — a legal level 0 flows through),
    // loud console.error naming the defect + the corrupt row, honest refusal
    // (return false — the gate declines; the cast falls through to the execution
    // lane, whose executeMagicMissile guard refuses the same corrupt face loud).
    // BEFORE deriveMagicMissileDarts and cfSetPending: no pending, zero writes.
    if (spell.upcastLevel == null && spell.level == null) {
      console.error(`[spellGates] gateMagicMissile: refusing the dart-distribution picker — slot level is missing (spell.upcastLevel and spell.level); corrupt spell row "${spell.name}". No pending, no write.`);
      return false;
    }
    const slotLevel = spell.upcastLevel || spell.level;
    const { dartCount: totalMissiles, dartUnit: missileDamage } = deriveMagicMissileDarts(spell, slotLevel);
    cfSetPending('magicMissile', {
      spell,
      totalMissiles,
      missileDamage,
      creatureTargets,
    });
    return true;
  }
  return false;
}

function gateGlobe({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('globe', makePending('globe', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateAntimagicField({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('antimagicField', makePending('antimagicField', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateForcecage({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('forcecage', makePending('forcecage', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateStinkingCloud({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('stinkingCloud', makePending('stinkingCloud', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateConfusion({ spell, campaignName, cfSetPending, metaCtx, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('confusion', makePending('confusion', spell, {
      range,
      creatureTargets,
      spellSaveDc: metaCtx?.spellSaveDc,
      metamagicHeighten: metaCtx?.metamagicHeighten,
    }));
    return true;
  }
  return false;
}

function gateWeb({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('web', makePending('web', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

// S136 (owner "WIRE IT" 2026-11-19 dispatch wiring, 9d9bd0c01 follow-on): the
// zone-writer family gate — the gateWeb twin. Before this gate the grease cast
// fell through to executeSpellCast, whose lanes consume only the SAVE half of
// the two-entry [save_only, grease_area_save] disk row (the generic gate's
// `!row.automation.type` screen skips arrays; executeHandler's array branch
// filters both halves) — handleGreaseAreaSave.handle() was production-
// unreachable and the `_grease_` tracking key (the recurring lane's sole
// writer) never armed. The gate hands the cast to the chooser → confirm →
// areaExecute('grease_area_save') leg (the SIMPLE_SPELL_SPECS web/sleet
// shape), so the zone writer fires.
function gateGrease({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('grease', makePending('grease', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateSleetStorm({ spell, campaignName, cfSetPending, metaCtx, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('sleetStorm', makePending('sleetStorm', spell, {
      range,
      creatureTargets,
      spellSaveDc: metaCtx?.spellSaveDc,
    }));
    return true;
  }
  return false;
}

// An empty beast board returns true (handled, refused) — owner ruling 2026-12-18
// (W17a — async-gate refusal drop): gateMetamagic AWAITS this gate's honest
// boolean, so the clean denial is the SP-080/SP-125 family face gateRevivify
// already carries: automation_info refusal popup naming the blocker +
// "No spell slot was expended." (gateMageArmor copy family) + one
// animal_friendship_refused audit row (refuse-must-log law), and the row is the
// sole server write — the picker never opens, so no slot is reached. Before the
// await (bug-animal-friendship-no-beast-cast-silent-noop) the floating Promise
// made even a resolved false a swallowed cast with zero feedback.
async function gateAnimalFriendship({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const beastTargets = await resolveBeasts(campaignName);
  if (beastTargets.length > 0) {
    cfSetPending('animalFriendship', makePending('animalFriendship', spell, {
      range,
      rangeFt: 30,
      creatureTargets: beastTargets,
      // SP-002: upcast threads through the picker cap — "one additional Beast per
      // slot level above 1st" (extractMaxTargets: lv1→1, lv2→2 …, cf. Banishment SP-012).
      maxTargets: extractMaxTargets(spell) || 1,
    }));
    return true;
  }
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spell.name,
      automationType: 'animalFriendship',
      description: `No Beast targets available for ${spell.name || 'Animal Friendship'}. The spell needs a living Beast on the board. No spell slot was expended.`,
    });
  }
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'animal_friendship_refused',
    reason: 'no_beast',
    characterName: playerStats?.name,
    abilityName: spell.name,
    spellName: spell.name,
    description: `${spell.name || 'Animal Friendship'} refused: no Beast targets are available. Nothing spent.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[gateAnimalFriendship:animal_friendship_refused]', e); });
  return true;
}

function gateRegenerate({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('regenerate', makePending('regenerate', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateHealingWord({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('healingWord', makePending('healingWord', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateCureWounds({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('cureWounds', makePending('cureWounds', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

// SP-100: Revivify only targets creatures that have died within the last minute.
// PCs are dead per the runtime store (isDead / currentHitPoints — combatSummary
// player stubs are 1/1 placeholders, pitfall 37); monsters are dead per their
// combatSummary currentHp (real HP is carried there, CLA-303). Monsters are
// INCLUDED: Revivify RAW works on any creature reduced to 0 Hit Points.
// Returns true even when no dead creature exists (refusal popup) so the cast
// never falls through to the generic path that would spend the slot + diamond.
function gateRevivify({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { cs, creatureTargets } = getCsAndTargets(campaignName, { excludeCaster: true, casterName: playerStats.name });
  const deadTargets = creatureTargets.filter(name => isCreatureDead(cs, name));
  if (deadTargets.length > 0) {
    cfSetPending('revivify', makePending('revivify', spell, { range, creatureTargets: deadTargets }));
    return true;
  }
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spell.name,
      automationType: 'revivify',
      description: 'No creature has died within the last minute. Revivify can only target a creature that has died.',
    });
  }
  // PX 2026-11-15 improve (gate-revive refusal asymmetry): the zero-corpse clean
  // denial now writes a revivify_refused audit row — the same refuse-must-log law as
  // refuseMissingMaterial's material_refused row and the maze_refused /
  // warding_bond_refused / mage_armor_refused family (the material gate runs FIRST in
  // gateMetamagic, so a missing diamond still refuses with ONLY its own row). The
  // row is the sole server write on this path — no slot, no diamond, no HP change.
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'revivify_refused',
    reason: 'no_corpse',
    characterName: playerStats.name,
    abilityName: spell.name,
    spellName: spell.name,
    description: `${spell.name} refused: no creature has died within the last minute. Nothing spent.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[gateRevivify:revivify_refused]', e); });
  return true;
}

async function gateAuraOfLife({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  // SP-008: aura is a 30-ft Emanation over the party — picker cap = party
  // membership (selected allies chip, lenient party fallback), no numeric
  // cap, gridless-lenient (no distance gate). The summary cache can be cold
  // (page reload) — fall back to the async loader so the gate never leaks.
  const cs = getCombatSummary(campaignName) || await loadCombatSummary(campaignName);
  const creatureTargets = resolveAuraOfLifeParty(campaignName, playerStats.name, cs?.creatures || []);
  if (creatureTargets.length > 0) {
    cfSetPending('auraOfLife', makePending('auraOfLife', spell, { range, creatureTargets }));
    return true;
  }
  // Owner ruling 2026-12-18 (W17a — async-gate refusal drop): the no-party
  // face REFUSES (never drops) — SP-080/SP-125 family idiom (gateRevivify /
  // gateAnimalFriendship): refusal popup naming the blocker + one
  // aura_of_life_refused audit row (refuse-must-log law), nothing spent.
  if (setPopupHtml) {
    setPopupHtml({
      type: 'automation_info',
      name: spell.name,
      automationType: 'auraOfLife',
      description: `No party members available for ${spell.name}. The spell needs party members on the board. No spell slot was expended.`,
    });
  }
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'aura_of_life_refused',
    reason: 'no_party',
    characterName: playerStats?.name,
    abilityName: spell.name,
    spellName: spell.name,
    description: `${spell.name} refused: no party members are available. Nothing spent.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[gateAuraOfLife:aura_of_life_refused]', e); });
  return true;
}

function gateAuraOfPurity({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('auraOfPurity', makePending('auraOfPurity', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateCircleOfPower({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('circleOfPower', makePending('circleOfPower', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateCompulsion({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('compulsion', makePending('compulsion', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateAuraOfVitality({ spell, campaignName, cfSetPending, metaCtx, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    const extra = metaCtx?.freeCastUsed ? { isFreeCast: true } : {};
    cfSetPending('auraOfVitality', makePending('auraOfVitality', spell, {
      range,
      creatureTargets,
      ...extra,
    }));
    return true;
  }
  return false;
}

function gateDeathWard({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('deathWard', makePending('deathWard', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

function gateHeroism({ spell, campaignName, cfSetPending, playerStats, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName);
  if (creatureTargets.length > 0) {
    cfSetPending('heroism', makePending('heroism', spell, { range, creatureTargets }));
    return true;
  }
  return false;
}

// CLA-107: thread the HexAbilityModal chooser selection through the target
// picker onto pending (gateConfusion:504 metaCtx-forwarding precedent) so the
// chosen ability survives confirm → runHex → executeSpellCast.
function gateHex({ spell, campaignName, cfSetPending, playerStats, metaCtx, setPopupHtml }) {
  // Class A #1110: validate-first — corrupt range refuses unpaid (never fabricate; #1092 twin).
  const range = resolveGateRange(spell);
  if (!range) return refuseMissingGateRange(spell, playerStats, campaignName, setPopupHtml);
  const { creatureTargets } = getCsAndTargets(campaignName, { excludeCaster: true, casterName: playerStats.name });
  if (creatureTargets.length > 0) {
    cfSetPending('hex', makePending('hex', spell, {
      range,
      creatureTargets,
      maxTargets: 1,
      hexAbility: metaCtx?.hexAbility || null,
    }));
    return true;
  }
  return false;
}

// ── Registry ─────────────────────────────────────────────────────────────────

// S71/#1143 (owner ruling 2026-12-22, #1→(a) — the gate-key faces
// owner-fenced in #1110/#1131 are SANCTIONED by this ruling): the canonical
// gate-key shape is lowercase + WHITESPACE-COLLAPSED. normalizeGateKey (below,
// used by tryGateSpell on the lookup side) IS the single matching rule —
// every key in the map is written in the same collapsed form. Why: the 2014
// PHB spells it 'Stoneskin' (one word), the 2024 PHB 'Stone Skin' (two
// words) — BOTH disk names are book-true; the 2024 row routed through the
// old 'stone skin' key, but the 5e one-word name never matched ANY key and
// fell through to the generic lane (the live broken lane). ONE canonical key
// per gate ('stoneskin'), ONE canonical matching shape — no alias pairs, no
// dual-key tolerance (no-legacy law). Disk-row delta censused at
// authorship: 'Stoneskin' is the ONLY row in either dataset whose gate match
// changes under the collapse (zero collisions across all 63 keys).
function normalizeGateKey(name) {
  return (name || '').toLowerCase().replace(/\s+/g, '');
}

const spellGateMap = {
  'foresight': gateForesight,
  'sanctuary': gateSanctuary,
  'wardingbond': gateWardingBond,
  'protectionfromevilandgood': gateProtectionFromEvilAndGood,
  'protectionfrompoison': gateProtectionFromPoison,
  'stoneskin': gateStoneSkin,
  'holdmonster': gateHoldMonster,
  'holdperson': gateHoldPerson,
  'polymorph': gatePolymorph,
  'shapechange': gateShapechange,
  'animalshapes': gateAnimalShapes,
  'truepolymorph': gateTruePolymorph,
  'charmperson': gateCharmPerson,
  'charmmonster': gateCharmMonster,
  'banishment': gateBanishment,
  'prismaticspray': gatePrismaticSpray,
  'lesserrestoration': gateLesserRestoration,
  'greaterrestoration': gateGreaterRestoration,
  'removecurse': gateRemoveCurse,
  'aid': gateAid,
  'bane': gateBane,
  'bless': gateBless,
  'holyaura': gateHolyAura,
  'faeriefire': gateFaerieFire,
  'slow': gateSlow,
  'haste': gateHaste,
  'enhanceability': gateEnhanceAbility,
  'barkskin': gateBarkskin,
  'invisibility': gateInvisibility,
  'greaterinvisibility': gateGreaterInvisibility,
  'feigndeath': gateFeignDeath,
  'heal': gateHeal,
  'longstrider': gateLongstrider,
  'trueseeing': gateTrueSeeing,
  'sparethedying': gateSpareTheDying,
  'passwithouttrace': gatePassWithoutTrace,
  'windwalk': gateWindWalk,
  'beaconofhope': gateBeaconOfHope,
  "heroes'feast": gateHeroesFeast,
  'magearmor': gateMageArmor,
  'protectionfromenergy': gateProtectionFromEnergy,
  'resistance': gateResistance,
  'magicmissile': gateMagicMissile,
  'globeofinvulnerability': gateGlobe,
  'antimagicfield': gateAntimagicField,
  'forcecage': gateForcecage,
  'stinkingcloud': gateStinkingCloud,
  'confusion': gateConfusion,
  'web': gateWeb,
  'grease': gateGrease,
  'sleetstorm': gateSleetStorm,
  'animalfriendship': gateAnimalFriendship,
  'regenerate': gateRegenerate,
  'healingword': gateHealingWord,
  'curewounds': gateCureWounds,
  'revivify': gateRevivify,
  'auraoflife': gateAuraOfLife,
  'auraofpurity': gateAuraOfPurity,
  'circleofpower': gateCircleOfPower,
  'compulsion': gateCompulsion,
  'auraofvitality': gateAuraOfVitality,
  'deathward': gateDeathWard,
  'heroism': gateHeroism,
  'hex': gateHex,
};

// ── Public API ───────────────────────────────────────────────────────────────

// Gate-picker host-audit guard (spellGates.host-audit.test.js): exposes the
// registered gate spell names so the guard can enumerate producers DYNAMICALLY
// (each gate then executed with a recording cfSetPending) — never a
// hand-maintained key snapshot that silently rots the way the
// pendingStates-vs-CharSpells registry diff did for Wind Walk
// (bug-wind-walk-spells-tab-picker-never-renders).
export function getGateSpellNames() {
  return Object.keys(spellGateMap);
}

// Returns the handler's RAW result: a boolean for the sync gates, a Promise for
// the four async gates (gateHoldPerson / gateCharmPerson / gateAnimalFriendship /
// gateAuraOfLife). Owner ruling 2026-12-18 (W17a — async-gate refusal drop,
// run2#2387): callers MUST await the Promise face — treating the floating
// Promise itself as "handled" silently dropped an async-gate refusal (no
// pending, no fallthrough, no refuse-log/popup). The sole production caller
// (useSpellMetamagicGates.js gateMetamagic) awaits it; the async gates' own
// no-target faces refuse per the SP-080/SP-125 family, so an awaited `true` is
// always a real handled face (picker armed or cast refused).
export function tryGateSpell(spellName, campaignName, cfSetPending, extra = {}) {
  // S71/#1143: the collapsed canonical form — the SAME rule that wrote the
  // map keys (one canonical matching shape, both sides; the 5e one-word
  // 'Stoneskin' and the 2024 two-word 'Stone Skin' normalize to one key).
  const normalized = normalizeGateKey(spellName);
  const handler = spellGateMap[normalized];
  if (!handler) return false;

  const { spell, metaCtx, playerStats, characters, isSorcerer, setPopupHtml } = extra;
  return handler({ spell, campaignName, cfSetPending, playerStats, metaCtx, characters, isSorcerer, setPopupHtml });
}
