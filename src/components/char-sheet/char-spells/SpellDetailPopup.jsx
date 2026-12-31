import React, { useState, useMemo, useEffect, useRef } from 'react';
import SpellCard from '../../common/SpellCard.jsx';
import { getRuntimeValue, useRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getActiveBuffs } from '../../../services/combat/buffs/buffService.js';
import { isRageActive } from '../../../services/shared/isRageActive.js';
import { getOverchannelNecroticDamage } from '../../../services/automation/handlers/class-wizard/overchannelHandler.js';
import { isPsionicSpell, hasPsionicSorcery } from '../../../services/rules/spells/metamagicRules.js';
import { getClassFeatures } from '../../../services/character/classFeatures.js';
import { isFreeCastAuthorized, isWizardRitualAdeptSpell, spentPerSpellFreeCastFeature, perSpellFreeCastLatchKey } from '../../../services/rules/spells/spellPreparationService.js';
import { getConsumedMaterial } from '../../../services/rules/spells/materialComponents.js';
import { hasMaterial } from '../../../services/rules/spells/materialComponents.js';
import { isSpellBreakerBonusActionSpell } from '../../../services/ui/spellSectionUtils.js';
import { getPactMagicEffectiveCastCopy } from '../../../services/rules/spells/pactMagicCastCopy.js';
import { getCastBlockReason } from '../../../services/rules/spells/spellCastService/execution/blockChecks.js';
import { getTargetFromAttacker } from '../../../services/rules/combat/damageUtils.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';

function computeCanCast({ isRaging, isCantrip, quickRitualActive, ritualCastActive, isUpcastable, hasAnySlots, freeCastAuthorized, spell, playerStats, isWarlock, warlockSlotLevel, psionicSorceryAvailable }) {
  if (!isRaging) {
    if (isCantrip || quickRitualActive || ritualCastActive) return true;
    if (isUpcastable) return hasAnySlots;
    return freeCastAuthorized || (() => {
      const baseKey = `spell_slots_level_${spell.level}`;
      const stored = getRuntimeValue(playerStats.name, baseKey);
      const max = (playerStats.spellAbilities && playerStats.spellAbilities[baseKey]) || 0;
      return (stored != null ? stored : max) > 0;
    })() || (isWarlock && warlockSlotLevel !== null) || (psionicSorceryAvailable >= spell.level);
  }
  return false;
}

// fixpass#392 sign-aware MOD resolution for the upcast formula row — the
// display-side twin of the #386/#388 sign-aware idiom (divineSparkHandler.js
// sparkFormula; massHealUtils.js:49-52): a negative spellcasting modifier
// substituted verbatim into the authored '+', rendering '1d8+-1' / '1d8 + -1'
// — unfaithful display, and unrollable if ever copied (diceRoller strips all
// whitespace before its ([+-]\d+)+ tail match, so '+-' can never match →
// NULL). The negative fold consumes the authored '+' with its spacing and
// emits '1d8 - 1' (the real disk ladders are all spaced — "NdM + MOD"); the
// original String() substitution remains as the fall-through, so non-negative
// folds stay byte-identical. DISPLAY-ONLY lane — this file builds no
// rollExpression; nothing here feeds a roller.
function resolveUpcastFormula(formula, modifier) {
  let resolved = formula;
  if (modifier < 0) {
    resolved = resolved.replace(/\s*\+\s*MOD\b/g, () => ` - ${Math.abs(modifier)}`);
  }
  return resolved.replace(/\bMOD\b/g, String(modifier));
}

function SlotsRemainingText({ isWarlock, warlockSlotLevel, spell, playerStats, psionicSorceryAvailable }) {
  const displayKey = isWarlock && warlockSlotLevel ? `spell_slots_level_${warlockSlotLevel}` : `spell_slots_level_${spell.level}`;
  const stored = getRuntimeValue(playerStats.name, displayKey);
  const max = (playerStats.spellAbilities && playerStats.spellAbilities[displayKey]) || 0;
  const slots = stored != null ? stored : max;
  let psionicSuffix = null;
  if (psionicSorceryAvailable > 0) {
    const baseKey = `spell_slots_level_${spell.level}`;
    const baseStored = getRuntimeValue(playerStats.name, baseKey);
    const baseMax = (playerStats.spellAbilities && playerStats.spellAbilities[baseKey]) || 0;
    const baseSlots = baseStored != null ? baseStored : baseMax;
    psionicSuffix = baseSlots > 0 ? ` or ${psionicSorceryAvailable} SP` : `${psionicSorceryAvailable} SP`;
  }
  return <>{slots > 0 ? `${slots} slot${slots !== 1 ? 's' : ''}` : slots}{psionicSuffix}</>;
}

// CLA-299: Ritual Adept banner pair — unprepared spellbook rituals cast automatically as a
// Ritual (slotless); a ticked "Cast as Ritual" checkbox echoes its own confirmation.
function RitualAdeptNotices({ ritualAutoCast, freeCastAuthorized, ritualTicked }) {
  if (ritualAutoCast && freeCastAuthorized) {
    return (
      <>
        <p className="spell-detail-free-cast"><i className="fa-solid fa-scroll"></i> Ritual Cast — no spell slot consumed</p>
        <p className="spell-detail-free-cast"><i className="fa-solid fa-book-open"></i> Ritual Adept: read from your spellbook — casting time +10 minutes.</p>
      </>
    );
  }
  if (ritualTicked) {
    return <p className="spell-detail-free-cast"><i className="fa-solid fa-scroll"></i> Ritual Cast — no spell slot consumed (+10 minutes, read from your spellbook)</p>;
  }
  return null;
}

// Run-Z backlog: spent-grant disclosure — names the consumed per-spell free-cast
// grant (FT-070 perSpellTracking entry / CLA-252 Phantasmal Creatures twin, via
// spentPerSpellFreeCastFeature) in the popup's .spell-detail-free-cast slot.
// Run-AA follow-up: a spent SHARED-pool grant arrives as { feature, shared: true } —
// the pool is feature-scoped (one counter across every spell it lists), so its copy
// drops the per-spell "of <Spell>" segment. Gated on !freeCastAuthorized so the live
// free lines can never render alongside.
function SpentFreeCastNotice({ freeCastAuthorized, disclosure, spell }) {
  if (freeCastAuthorized || !disclosure) return null;
  if (typeof disclosure === 'string') {
    return (
      <p className="spell-detail-free-cast"><i className="fa-solid fa-moon"></i> {disclosure} free cast of {spell.name} is spent until your next Long Rest — this cast will use a spell slot.</p>
    );
  }
  return (
    <p className="spell-detail-free-cast"><i className="fa-solid fa-moon"></i> {disclosure.feature} free cast is spent until your next Long Rest — this cast will use a spell slot.</p>
  );
}

function FreeCastNotices({ freeCastAuthorized, isShadowArtsFreeCast, isPhantasmalFreeCast, shadowArtsFreeCastCount, spentFreeCastDisclosure, spell, canCast, isCantrip, ritualAutoCast }) {
  return (
    <>
      {freeCastAuthorized && spell._ritualOnly && (
        <p className="spell-detail-free-cast"><i className="fa-solid fa-scroll"></i> Ritual Cast — cast as a Ritual, no spell slot consumed</p>
      )}
      {freeCastAuthorized && !spell._ritualOnly && !isShadowArtsFreeCast && !ritualAutoCast && (
        <p className="spell-detail-free-cast"><i className="fa-solid fa-bolt"></i> Free Cast — no spell slot consumed</p>
      )}
      {freeCastAuthorized && isShadowArtsFreeCast && (
        <p className="spell-detail-free-cast"><i className="fa-solid fa-moon"></i> Shadow Arts free cast — no spell slot consumed ({shadowArtsFreeCastCount} use{shadowArtsFreeCastCount === 1 ? '' : 's'} of {spell.name} left until your next Long Rest)</p>
      )}
      {isPhantasmalFreeCast && (
        <p className="spell-detail-free-cast"><i className="fa-solid fa-ghost"></i> Phantasmal Creatures free cast — spectral Illusion version, half HP</p>
      )}
      {/* Run-Z backlog: spent-grant disclosure — the live free-cast lines above vanish
          once the per-spell grant is consumed; this line says so instead of leaving
          the paid-row re-anchor silent. */}
      <SpentFreeCastNotice freeCastAuthorized={freeCastAuthorized} disclosure={spentFreeCastDisclosure} spell={spell} />
      {!canCast && !isCantrip && !freeCastAuthorized && (isShadowArtsFreeCast ? (
        <p className="spell-detail-no-slots"><i className="fa-solid fa-moon"></i> Shadow Arts: {spell.name} already cast — finish a Long Rest to regain it.</p>
      ) : (
        <p className="spell-detail-no-slots">No spell slots available for this level.</p>
      ))}
    </>
  );
}

function computeIsUpcastable(spell, isCantrip) {
  const slotDmg = spell.damage?.damage_at_slot_level;
  const healAtSlotLevel = spell.heal_at_slot_level;
  const upcastAtSlot = spell.upcast_at_slot_level;
  // SP-015: summon spells scale the creature's HP via automation.hpPerLevelAbove
  // (Bestial Spirit "plus 5 for each spell level above 2") — they carry no
  // damage/heal ladder, so the automation HP ladder arms the upcast selector.
  const summonHpLadder = spell.automation?.type === 'summon_spirit' && Number(spell.automation?.hpPerLevelAbove) > 0;
  return !isCantrip && ((slotDmg && Object.keys(slotDmg).length > 1) || (healAtSlotLevel && Object.keys(healAtSlotLevel).length > 1) || (upcastAtSlot && Object.keys(upcastAtSlot).length > 1) || summonHpLadder);
}

// CLA-322 (Spell Breaker) + CLA-252 (Phantasmal spectral school) are
// DISPLAY-ONLY character-state quirks: they substitute what the merged card
// SHOWS, never the spells.json row. Out of the component body for the
// complexity ceiling (and honest by construction — undefined means "no
// override", so the card falls back to the book text).
function computeDisplayOverrides({ isDispelMagicAsBonusAction, isPhantasmalFreeCast }) {
    return {
        castingTime: isDispelMagicAsBonusAction ? 'Bonus Action' : undefined,
        school: isPhantasmalFreeCast ? 'Illusion (spectral)' : undefined,
    };
}

// Casting-state meta row: slots remaining is character state, so it stays on
// the CAST surface — never in the reference card. Null when the upcast
// selector owns the slot story (its rungs already report available slots).
function CastSlotsRow({ isCantrip, showUpcastSelector, ...slotsProps }) {
    if (isCantrip || showUpcastSelector) return null;
    return (
        <div className="spell-detail-cast-meta">
            <span><b>Slots Remaining:</b> <SlotsRemainingText {...slotsProps} /></span>
        </div>
    );
}

function hasPassive(playerStats, type) {
  return !!playerStats?.automation?.passives?.some(p => p.type === type);
}

function spellSchoolIs(spell, schools) {
  const school = (spell.school || '').toLowerCase();
  return schools.includes(school);
}

function computeSpellDetailPassiveFlags(playerStats, spell, isWarlock) {
  const hasPsychicSpells = hasPassive(playerStats, 'psychic_spells');
  const hasImprovedIllusions = hasPassive(playerStats, 'improved_illusions');
  const hasOverchannelPassive = hasPassive(playerStats, 'overchannel');
  const hasDamage = !!spell.damage;
  return {
    canChangeDamageType: isWarlock && hasPsychicSpells && hasDamage,
    noVSComponents: isWarlock && hasPsychicSpells && spellSchoolIs(spell, ['enchantment', 'illusion']),
    noVComponents: hasImprovedIllusions && spellSchoolIs(spell, ['illusion']),
    isOverchannelApplicable: hasOverchannelPassive && hasDamage && spell.level >= 1 && spell.level <= 5,
  };
}

function OverchannelSection({ isOverchannelApplicable, useOverchannel, onToggleOverchannel, overchannelDamage, nextOverchannelUse }) {
  if (!isOverchannelApplicable) return null;
  return (
    <div className="spell-detail-upcast">
      <label>
        <input
          type="checkbox"
          checked={useOverchannel}
          onChange={onToggleOverchannel}
        />
        <span>Overchannel (Maximize Damage)&nbsp;</span>
      </label>
      {/* run2#2373: the warning is the OBJECT face only. The producer's
          first-use face is the NUMBER 0 (getOverchannelNecroticDamage), which
          a bare `overchannelDamage && ...` gate short-circuits to — React
          rendered a literal "0" beside the checkbox. The 0 face renders nothing
          here; the zero-branch info below owns it. */}
      {typeof overchannelDamage === 'object' && overchannelDamage !== null && overchannelDamage.expression && (
        <div className="spell-detail-overchannel-warning">
          <i className="fa-solid fa-skull"></i> Warning: Using Overchannel this time (use #{nextOverchannelUse}) will deal <strong>{overchannelDamage.expression}</strong> Necrotic damage to you (ignores resistance/immunity). First use deals no damage.
        </div>
      )}
      {overchannelDamage === 0 && useOverchannel && (
        <div className="spell-detail-overchannel-info">
          <i className="fa-solid fa-shield-halved"></i> First use: no necrotic damage
        </div>
      )}
    </div>
  );
}

function QuickRitualSection({ isRitualMasterSpell, quickRitualActive, quickRitualUsed, onToggleQuickRitual }) {
  if (!isRitualMasterSpell) return null;
  return (
    <div className="spell-detail-upcast">
      <label>
        <input
          type="checkbox"
          checked={quickRitualActive}
          disabled={quickRitualUsed}
          onChange={onToggleQuickRitual}
        />
        <span><i className="fa-solid fa-bolt"></i> Quick Ritual — regular casting time, no spell slot (once per Long Rest)</span>
      </label>
      {quickRitualUsed && (
        <p className="spell-detail-no-slots"><i className="fa-solid fa-moon"></i> Quick Ritual already used — finish a Long Rest to regain it.</p>
      )}
    </div>
  );
}

// CLA-299: Ritual Adept (2024 Wizard lv1) popup channel — an UNPREPARED spellbook
// ritual auto-casts as a Ritual (RAW: ritual-only, slotless); a PREPARED spellbook
// ritual offers an explicit "Cast as Ritual" opt-in, and unchecked keeps the normal
// slot payment byte-identical. Rituals are always cast at their base level.
function computeRitualAdeptUIState({ playerStats, spell, isUpcastable, selectedUpcastLvl, useCastAsRitual }) {
  const eligible = spell.level !== 0 && isWizardRitualAdeptSpell(playerStats, spell.name, spell.level);
  const unprepared = spell.prepared !== 'Prepared' && spell.prepared !== 'Always';
  const ritualOfferCheckbox = eligible && !unprepared;
  const isUpcastSelected = isUpcastable && Number(selectedUpcastLvl) !== spell.level;
  return {
    ritualAutoCast: eligible && unprepared,
    ritualOfferCheckbox,
    ritualNoticesTicked: ritualOfferCheckbox && useCastAsRitual && !isUpcastSelected,
    ritualCastActive: eligible && !isUpcastSelected && (unprepared || useCastAsRitual),
  };
}

function CastAsRitualSection({ show, checked, onToggle }) {
  if (!show) return null;
  return (
    <div className="spell-detail-upcast">
      <label>
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
        />
        <span><i className="fa-solid fa-scroll"></i> Cast as Ritual — +10 minutes, read from your spellbook, no spell slot consumed</span>
      </label>
    </div>
  );
}

function PsychicDamageCheckbox({ usePsychicDamage, onTogglePsychicDamage }) {
  return (
    <div className="spell-detail-upcast">
      <label>
        <input
          type="checkbox"
          checked={usePsychicDamage}
          onChange={onTogglePsychicDamage}
        />
        <span>Change damage type to Psychic</span>
      </label>
    </div>
  );
}

function computeHasAnySlots({ isCantrip, freeCastAuthorized, upcastLevels, isWarlock, warlockSlotLevel, psionicSorceryAvailable }) {
  return isCantrip || freeCastAuthorized || upcastLevels.some(l => l.availableSlots > 0) || (isWarlock && warlockSlotLevel !== null) || psionicSorceryAvailable > 0;
}

function PsionicPaymentSection({ playerStats, spell, upcastLevel, isCantrip, freeCastAuthorized, psionicSorceryAvailable, usePsionicPayment, onTogglePsionicPayment }) {
  const slotKey = `spell_slots_level_${upcastLevel}`;
  const currentSlots = getRuntimeValue(playerStats.name, slotKey);
  const maxSlots = (playerStats.spellAbilities && playerStats.spellAbilities[slotKey]) || 0;
  const availableSlots = currentSlots != null ? currentSlots : maxSlots;
  const showBoth = psionicSorceryAvailable > 0 && availableSlots > 0;
  const isPsionic = isPsionicSpell(playerStats, spell.name);
  const hasPsionic = hasPsionicSorcery(playerStats);
  if (!isPsionic || !hasPsionic || isCantrip || freeCastAuthorized || !showBoth) return null;
  return (
    <div className="spell-detail-upcast">
      <label>
        <input
          type="checkbox"
          checked={usePsionicPayment}
          onChange={onTogglePsionicPayment}
        />
        <span>Use Sorcery Points ({upcastLevel} SP) instead of spell slot</span>
      </label>
    </div>
  );
}

// CLA-252: Phantasmal Creatures free cast — spectral Illusion version, halved HP.
function computeIsPhantasmalFreeCast(playerStats, spell, freeCastAuthorized) {
  if (!freeCastAuthorized) return false;
  const phantasmalPassive = playerStats?.automation?.passives?.find(p => p.type === 'phantasmal_creatures');
  return !!phantasmalPassive && (phantasmalPassive.freeCastSpells || []).includes(spell.name);
}

// Improvement 2026-11-30 run C — Warlocks are NO-CHOICE casters: every slot
// is the same level and a ladder spell always resolves there (gateSpellLevel,
// the level handleCast will send). The base-level description block above
// undersold that (Agathys prose "5 Temporary hit points" vs the honest
// slot-level-5 cast of 25), so echo the effective-cast line beside it.
// Rituals/free casts resolve at the base level — no line there.
function computePactMagicCastCopy({ isWarlock, isCantrip, isUpcastable, freeCastAuthorized, quickRitualActive, ritualCastActive, gateSpellLevel, spell }) {
  if (!isWarlock || isCantrip || !isUpcastable || freeCastAuthorized || quickRitualActive || ritualCastActive || gateSpellLevel <= spell.level) return null;
  return getPactMagicEffectiveCastCopy(spell, gateSpellLevel);
}

function PactMagicNotice({ copy }) {
  if (!copy) return null;
  return (
    <div className="spell-detail-upcast">
      <p className="spell-detail-upcast-label">
        <i className="fa-solid fa-arrow-up"></i> Pact Magic — {copy}
      </p>
    </div>
  );
}

// Improvement 2026-12-04 run AJ backlog — the MM ward warning one seam EARLIER.
// The distribute picker's pre-commit role=alert (MagicMissileTargetPopup) only
// mounts AFTER the slot is paid (pay-at-Cast-Spell law), so a doomed pre-assigned
// (Current) armed target still ate the slot before the GM saw why. This mirrors
// the SAME side-effect-free gate leaf (blockChecks.getCastBlockReason — branch
// order Globe → Forcecage → AMF, descriptions verbatim from the execution gates)
// against the armed target BEFORE the commit. Self-gated to Magic Missile exactly
// like spellGates' dispatch key ('magic missile'): the pre-assignment IS this
// spell's picker seam; other casters' wards surface at their own pickers.
// INFORMS ONLY — the Cast Spell button stays enabled; the execution gates remain
// the enforcement (criterion 4). The ward read rides the campaign targetEffects
// runtime lane via useRuntimeValue, so placing/removing a ward flips the warning
// while the popup is OPEN (run-AA live-adoption idiom), never via a timer.
function MagicMissileArmedTargetWarning({ spell, effectiveLevel, playerStats, campaignName }) {
  // Spelled exactly like spellGates' dispatch key (spellGates.js:884).
  const isMagicMissile = (spell?.name || '').toLowerCase() === 'magic missile';
  const wardTrigger = useRuntimeValue('campaign', 'targetEffects', campaignName);
  const casterName = playerStats?.name;
  const rulesVersion = playerStats?.rules;
  const armedTargetName = getTargetFromAttacker(getCombatSummary(campaignName), casterName)?.name;
  const [blockReason, setBlockReason] = useState(null);

  useEffect(() => {
    if (!isMagicMissile || !armedTargetName || !casterName || !spell?.name) {
      setBlockReason(null);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      const reason = await getCastBlockReason(
        { name: spell.name, level: effectiveLevel },
        casterName,
        armedTargetName,
        rulesVersion,
      );
      if (!cancelled) setBlockReason(reason);
    })();
    return () => { cancelled = true; };
    // wardTrigger is the live-adoption trigger (useRuntimeValue echo) — its change
    // must re-run the gate mirror while OPEN (the warning disappears when the ward
    // is gone). The spell rides its effective-level primitive bytes only (CLA-312
    // convention: the host rebuilds the object every render).
  }, [isMagicMissile, spell?.name, effectiveLevel, casterName, rulesVersion, armedTargetName, wardTrigger]);

  if (!isMagicMissile || !blockReason) return null;
  return (
    <p className="sp-note sp-note-danger" role="alert" data-testid="mm-armed-target-blocked">
      <i className="fa-solid fa-triangle-exclamation"></i>{' '}
      Current target {armedTargetName}: {blockReason.description}{' '}
      Missiles pre-assigned to it would all be wasted — re-target in the distribute picker or Close before the slot is spent.
    </p>
  );
}

// CLA-312: free-cast authorization is gated on the EFFECTIVE cast level —
// selecting a higher upcast level must revoke the free-cast affordance
// (Signature Spells / Spell Mastery / feat grants are fixed to the spell's
// base level). When that base-level grant is live the selector DEFAULTS to
// the base level — a NO-CHOICE warlock's popup must never pair the
// "Free Cast" banner with its highest slot tier (that pairing let Shadow
// Magic's False Life cast FREE at level 5 for 30 temp HP; the service
// revokes the grant above spell.level, so the escalated row now pays).
function computeDefaultUpcastLevel(spell, upcastLevels, baseFreeCastAuthorized) {
  if (baseFreeCastAuthorized) return String(spell.level);
  const firstAvailable = upcastLevels.find(l => l.availableSlots > 0);
  return firstAvailable ? String(firstAvailable.level) : String(upcastLevels[0]?.level || spell.level);
}

// A row is payable via a slot or Sorcery Points — EXCEPT the base row while a
// fixed-level free-cast grant is live: with zero slots at that tier (a warlock's
// lv1 False Life row) the grant itself makes the row selectable, otherwise the
// daily free cast would be unreachable once the player clicks a higher row.
function isUpcastRowDisabled({ availableSlots, rowLevel, spellLevel, spCanCover, baseFreeCastAuthorized }) {
  if (availableSlots > 0 || spCanCover) return false;
  return !(baseFreeCastAuthorized && rowLevel === spellLevel);
}

// Base-level free-cast probe (CLA-312): can this caster cast THIS spell at the
// spell's own base level for free? Only meaningful for upcastable spells — with
// no selector there is nothing to default or keep selectable.
function computeBaseFreeCastAuthorized(playerStats, spell, isUpcastable, campaignName) {
  return isUpcastable && isFreeCastAuthorized(playerStats.name, spell.name, spell.level, playerStats, campaignName);
}

// Improvement 2026-12-02 run Y — warlocks are NO-CHOICE casters (the Pact Magic
// notice's own header says so): every slot sits at one Pact level, so the rest of
// the ladder rows were never-payable dead weight riding beside the tier they must
// pay (and, pre-CLA-312-fix, let a level-fixed free cast default onto the top
// rung). The selector renders ONLY the Pact-slot-level row — plus the spell's
// BASE row while a level-fixed free grant is live, keeping the resolved
// bug-feat-daily-free-cast semantics intact (base row stays enabled at zero
// slots and stays the default). Nothing payable at all (every pact slot spent,
// no grant) falls back to the full disabled ladder — the selector never renders
// empty and the hasAnySlots/canCast gates keep showing the no-slots face.
// Non-warlock casters get the list byte-unchanged.
function computeVisibleUpcastLevels({ isWarlock, warlockSlotLevel, baseFreeCastAuthorized, spellLevel, upcastLevels }) {
  if (!isWarlock) return upcastLevels;
  const payable = upcastLevels.filter(l =>
    l.level === warlockSlotLevel || (baseFreeCastAuthorized && l.level === spellLevel));
  return payable.length > 0 ? payable : upcastLevels;
}

function SpellDetailPopup({ spell, playerStats, campaignName, onClose, onCast, upcastLevels = [], playerLevel = 1 }) {
  const isCantrip = spell.level === 0;
  const spellDamage = spell.damage || {};
  const slotDmg = spellDamage.damage_at_slot_level;
  const charDmg = spellDamage.damage_at_character_level;
  const isUpcastable = computeIsUpcastable(spell, isCantrip);

  // CLA-312: authorization re-queries on the EFFECTIVE level every render (below);
  // this base-level probe owns only the selector's default + base-row enablement.
  const baseFreeCastAuthorized = computeBaseFreeCastAuthorized(playerStats, spell, isUpcastable, campaignName);
  const [selectedUpcastLvl, setSelectedUpcastLvl] = useState(() =>
    computeDefaultUpcastLevel(spell, upcastLevels, baseFreeCastAuthorized));
  const gateSpellLevel = isUpcastable ? (Number(selectedUpcastLvl) || spell.level) : spell.level;
  const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, spell.name, gateSpellLevel, playerStats, campaignName);

  // Run-AA backlog (2026-12-02) — live latch adoption while OPEN: the free/paid faces all
  // re-query the runtime bucket via getRuntimeValue every render, but a mounted popup
  // never RE-rendered on a bucket echo, so a re-arm/spend in another window stayed a
  // mount-time snapshot until close+re-open. Subscribe to this spell's free-cast latch
  // (per-spell or shared-pool, perSpellFreeCastLatchKey) with the same useRuntimeValue
  // trigger the Quick Ritual (_Ritual_Master_quickRitualUsed) and Overchannel
  // (Overchannel_useCount) lanes already use — READ-ONLY adoption of the
  // change-<campaign>-<player> echo, no write-back from the popup.
  const freeCastLatchKey = useMemo(
    () => perSpellFreeCastLatchKey(playerStats, spell.name),
    [playerStats, spell.name]);
  const freeCastLatchValue = useRuntimeValue(playerStats.name, freeCastLatchKey, campaignName);

  // The latch flip moves the CLA-312 base grant, and with it the honest default
  // anchor (an armed level-fixed grant selects the base row; a spent one jumps to
  // the first payable row — exactly what close+re-open derives). Re-anchor ONLY on
  // a baseFreeCastAuthorized change so a manual upcast selection is never stomped.
  const prevBaseFreeCastAuthorizedRef = useRef(baseFreeCastAuthorized);
  useEffect(() => {
    if (prevBaseFreeCastAuthorizedRef.current === baseFreeCastAuthorized) return;
    prevBaseFreeCastAuthorizedRef.current = baseFreeCastAuthorized;
    setSelectedUpcastLvl(computeDefaultUpcastLevel(spell, upcastLevels, baseFreeCastAuthorized));
  }, [baseFreeCastAuthorized, spell, upcastLevels]);

  // CLA-252: Phantasmal Creatures free cast — spectral Illusion version, halved HP.
  const isPhantasmalFreeCast = computeIsPhantasmalFreeCast(playerStats, spell, freeCastAuthorized);

  // CLA-308: Shadow Arts — per-spell once-per-Long-Rest slotless free cast counter
  // (null = fresh) for the remaining-uses note on the popup.
  const isShadowArtsFreeCast = spell._shadowArtsFreeCast === true;
  const shadowArtsFreeCastCount = useMemo(() => {
    if (!isShadowArtsFreeCast) return null;
    const stored = getRuntimeValue(playerStats.name, `_Shadow_Arts_${spell.name.replace(/\s+/g, '_')}_freeCastCount`, campaignName);
    return stored != null ? Number(stored) : 1;
    // freeCastLatchValue is the live-adoption trigger (useRuntimeValue echo), not a
    // body input — its change must re-run the getRuntimeValue read while OPEN.
  }, [isShadowArtsFreeCast, playerStats.name, spell.name, campaignName, freeCastLatchValue]); // eslint-disable-line react-hooks/exhaustive-deps

  // Run-Z backlog: spent-grant disclosure — name the free-cast grant whose counter is
  // consumed for the day (per-spell: FT-070 perSpellTracking entry / CLA-252 Phantasmal
  // Creatures twin; shared pool: feature-keyed counter on a non-per-spell
  // free_spell/recharge entry, run-AA follow-up) so the popup discloses the spent
  // state instead of silently dropping the free lines.
  const spentFreeCastDisclosure = useMemo(
    () => spentPerSpellFreeCastFeature(playerStats, spell.name, campaignName),
    // freeCastLatchValue is the live-adoption trigger (useRuntimeValue echo) — its
    // change must re-run the probe so the spent/free lines flip while the popup is OPEN.
    [playerStats, spell.name, campaignName, freeCastLatchValue]); // eslint-disable-line react-hooks/exhaustive-deps

  // FT-068: Ritual Master Quick Ritual — a prepared granted ritual spell castable at
  // its regular casting time without a spell slot, once per Long Rest
  // (_Ritual_Master_quickRitualUsed, reset by restRules-longRest).
  const isRitualMasterSpell = spell._ritualMasterRitual === true && !!spell.ritual;
  const quickRitualUsedTrigger = useRuntimeValue(playerStats.name, '_Ritual_Master_quickRitualUsed', campaignName);
  const quickRitualUsed = useMemo(() => !!quickRitualUsedTrigger, [quickRitualUsedTrigger]);
  const [useQuickRitual, setUseQuickRitual] = useState(false);
  const quickRitualActive = isRitualMasterSpell && useQuickRitual && !quickRitualUsed;

  // CLA-299: Wizard Ritual Adept popup channel — unprepared spellbook rituals auto-cast
  // as a Ritual (slotless); prepared ones offer the opt-in checkbox, and unchecked casts
  // keep the byte-identical slot payment.
  const [useCastAsRitual, setUseCastAsRitual] = useState(false);
  const ritualAdept = computeRitualAdeptUIState({ playerStats, spell, isUpcastable, selectedUpcastLvl, useCastAsRitual, freeCastAuthorized });

  const _psionicSorceryAvailable = (() => {
    const isSorcerer = playerStats.class?.name === 'Sorcerer';
    if (!isSorcerer) return 0;
    if (!isPsionicSpell(playerStats, spell.name)) return 0;
    if (!hasPsionicSorcery(playerStats)) return 0;
    if (isCantrip) return 0;
    // Absorbing read (S279 census — the S276 SP fleet canon): an ABSENT
    // bucket is the legitimate unseeded state (#1317 mid-session add), so the
    // canCast gate defaults to the book-granted pool — never a fabricated 0
    // that shows "No spell slots" and disables Cast for an unseeded Psionic
    // Sorcerer whose SP balance covers the cost.
    const maxSP = getClassFeatures(playerStats)?.maxSorceryPoints || 0;
    const currentSP = Number(getRuntimeValue(playerStats.name, 'sorceryPoints') ?? maxSP);
    return currentSP;
  })();

  const isWarlock = playerStats.class?.name === 'Warlock';
  const getWarlockSlotLevel = (minLevel) => {
    if (!isWarlock) return null;
    for (let lv = minLevel; lv <= 9; lv++) {
      const key = `spell_slots_level_${lv}`;
      const max = (playerStats.spellAbilities && playerStats.spellAbilities[key]) || 0;
      const current = getRuntimeValue(playerStats.name, key);
      const available = current != null ? current : max;
      if (available > 0) return lv;
    }
    return null;
  };
  const warlockSlotLevel = getWarlockSlotLevel(spell.level);
  const hasAnySlots = computeHasAnySlots({ isCantrip, freeCastAuthorized, upcastLevels, isWarlock, warlockSlotLevel, psionicSorceryAvailable: _psionicSorceryAvailable });
  const visibleUpcastLevels = computeVisibleUpcastLevels({ isWarlock, warlockSlotLevel, baseFreeCastAuthorized, spellLevel: spell.level, upcastLevels });

  // CLA-322: Spell Breaker bonus-action conversion is registry-driven (bonusActionSpells)
  const isDispelMagicAsBonusAction = isSpellBreakerBonusActionSpell(playerStats, spell.name);
  const passiveFlags = computeSpellDetailPassiveFlags(playerStats, spell, isWarlock);
  const { canChangeDamageType, isOverchannelApplicable } = passiveFlags;
  const [usePsychicDamage, setUsePsychicDamage] = useState(false);
  const [noVSComponents] = useState(passiveFlags.noVSComponents);
  const [noVComponents] = useState(passiveFlags.noVComponents);

  const [usePsionicPayment, setUsePsionicPayment] = useState(false);
   const [useOverchannel, setUseOverchannel] = useState(false);
    const overchannelUseTrigger = useRuntimeValue(playerStats.name, 'Overchannel_useCount', campaignName);
    const overchannelUseCount = useMemo(() => {
      if (!isOverchannelApplicable) return 0;
      const value = overchannelUseTrigger ?? 0;
      return value;
   }, [isOverchannelApplicable, playerStats.name, campaignName, overchannelUseTrigger]); // eslint-disable-line react-hooks/exhaustive-deps
  const nextOverchannelUse = overchannelUseCount + 1;
  const overchannelDamage = useMemo(() => {
    if (!isOverchannelApplicable || !useOverchannel) return null;
    const damage = getOverchannelNecroticDamage(spell.level, nextOverchannelUse);
    return damage;
  }, [isOverchannelApplicable, useOverchannel, spell.level, nextOverchannelUse]);

  const cantripAutoLevel = useMemo(() => {
    if (!isCantrip) return null;
    const dmgObj = (charDmg && Object.keys(charDmg).length) ? charDmg : (slotDmg && Object.keys(slotDmg).length ? slotDmg : null);
    if (!dmgObj) return null;
    const levels = Object.keys(dmgObj).map(Number).sort((a, b) => a - b);
    const applicable = levels.filter(l => l <= playerLevel);
    return applicable.length > 0 ? Math.max(...applicable) : null;
  }, [isCantrip, charDmg, slotDmg, playerLevel]);

  const handleCast = () => {
    if (!canCast) return;
    const metaCtx = { overchannel: useOverchannel };
    if (isDispelMagicAsBonusAction) {
      // THEME 2.5 unification (owner ruling 2026-12-21): read the TRUNK
      // proficiency — rules.js folds magic-item bonuses.proficiency_bonus
      // (Ioun Stone of Mastery +1) into playerStats.proficiency.
      const profBonus = playerStats.proficiency;
      metaCtx.dispelAbilityCheckBonus = profBonus;
    }

    const isUpcast = isUpcastable && Number(selectedUpcastLvl) !== spell.level;
    const upcastLevel = isUpcast ? Number(selectedUpcastLvl) : undefined;
    const modifiedSpell = isCantrip && cantripAutoLevel ? { ...spell, level: cantripAutoLevel, baseLevel: 0 } : { ...spell, baseLevel: isCantrip ? 0 : undefined };

    if (isCantrip) {
      // Carry the Psychic damage opt-in flag through the cantrip path so the
      // execution resolver can honor the checkbox (CLA-268).
      onCast({ ...modifiedSpell, usePsychicDamage }, metaCtx);
      return;
    }

    onCast({ ...spell, isUpcast, upcastLevel, freeCastAuthorized, usePsionicPayment, usePsychicDamage, overchannel: useOverchannel, quickRitual: quickRitualActive, ritualCast: ritualAdept.ritualCastActive }, metaCtx);
  };

  const isRaging = isRageActive(getActiveBuffs(playerStats.name, campaignName));
  const canCast = computeCanCast({ isRaging, isCantrip, quickRitualActive, ritualCastActive: ritualAdept.ritualCastActive, isUpcastable, hasAnySlots, freeCastAuthorized, spell, playerStats, isWarlock, warlockSlotLevel, psionicSorceryAvailable: _psionicSorceryAvailable });

  const showUpcastSelector = isUpcastable && upcastLevels.length > 1;

  const pactMagicCastCopy = computePactMagicCastCopy({ isWarlock, isCantrip, isUpcastable, freeCastAuthorized, quickRitualActive, ritualCastActive: ritualAdept.ritualCastActive, gateSpellLevel, spell });

  return (
    <div className="spell-detail-popup">
      <div className="spell-detail-content">
        {/* P4-01b merge: the reference body IS the shared SpellCard — the
            same component the palette and the monster chain open (owner
            2027-01-01: the popup "is also kind of a spell card itself").
            The cast controls below are the part a reference card must never
            carry; the overrides are display-only character-state quirks. */}
        <SpellCard
          spell={spell}
          overrides={computeDisplayOverrides({ isDispelMagicAsBonusAction, isPhantasmalFreeCast })}
        />
        {/* Casting-state meta: slots remaining is character state, so it
            stays on the CAST surface — never in the reference card. */}
        <CastSlotsRow
          isCantrip={isCantrip}
          showUpcastSelector={showUpcastSelector}
          isWarlock={isWarlock}
          warlockSlotLevel={warlockSlotLevel}
          spell={spell}
          playerStats={playerStats}
          psionicSorceryAvailable={_psionicSorceryAvailable}
        />
        <PactMagicNotice copy={pactMagicCastCopy} />
        {showUpcastSelector && (
          <div className="spell-detail-upcast">
            <p className="spell-detail-upcast-label"><i className="fa-solid fa-arrow-up"></i> Cast at Level:</p>
            {visibleUpcastLevels.map(({ level, formula, availableSlots }) => {
              const isSelected = selectedUpcastLvl === String(level);
              const resolvedFormula = resolveUpcastFormula(formula, playerStats.spellAbilities?.modifier || 0);
              const spCanCover = _psionicSorceryAvailable >= level;
              return (
                <label
                  key={level}
                  className={`spell-detail-upcast-level ${isSelected ? 'spell-detail-upcast-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="spellDetailUpcastLevel"
                    value={level}
                    checked={isSelected}
                    onChange={() => setSelectedUpcastLvl(String(level))}
                    disabled={isUpcastRowDisabled({ availableSlots, rowLevel: Number(level), spellLevel: spell.level, spCanCover, baseFreeCastAuthorized })}
                  />
                  <span className="spell-detail-upcast-level-number">Level {level}</span>
                  <span className="spell-detail-upcast-formula">{resolvedFormula}</span>
                  {/* Run-AE backlog: a zero-slot rung now says so ("0 slots")
                      instead of silently dropping the segment. */}
                  <span className="spell-detail-upcast-slots">{availableSlots > 0 ? `${availableSlots} slot${availableSlots !== 1 ? 's' : ''}` : '0 slots'}{spCanCover ? ' or ' : ''}{spCanCover ? `${_psionicSorceryAvailable} SP` : ''}</span>
                </label>
              );
            })}
          </div>
        )}
        <PsionicPaymentSection playerStats={playerStats} spell={spell} upcastLevel={gateSpellLevel} isCantrip={isCantrip} freeCastAuthorized={freeCastAuthorized} psionicSorceryAvailable={_psionicSorceryAvailable} usePsionicPayment={usePsionicPayment} onTogglePsionicPayment={() => setUsePsionicPayment(!usePsionicPayment)} />
        {canChangeDamageType && (
          <PsychicDamageCheckbox usePsychicDamage={usePsychicDamage} onTogglePsychicDamage={() => setUsePsychicDamage(!usePsychicDamage)} />
        )}
        <OverchannelSection isOverchannelApplicable={isOverchannelApplicable} useOverchannel={useOverchannel} onToggleOverchannel={() => setUseOverchannel(!useOverchannel)} overchannelDamage={overchannelDamage} nextOverchannelUse={nextOverchannelUse} />
        <QuickRitualSection isRitualMasterSpell={isRitualMasterSpell} quickRitualActive={quickRitualActive} quickRitualUsed={quickRitualUsed} onToggleQuickRitual={() => setUseQuickRitual(!useQuickRitual)} />
        <CastAsRitualSection show={ritualAdept.ritualOfferCheckbox} checked={useCastAsRitual} onToggle={() => setUseCastAsRitual(!useCastAsRitual)} />
        {noVSComponents && (
          <div className="spell-detail-free-cast">
            <i className="fa-solid fa-ghost"></i> No Verbal or Somatic components (Psychic Spells)
          </div>
        )}
        {noVComponents && (
          <div className="spell-detail-free-cast">
            <i className="fa-solid fa-ghost"></i> No Verbal components (Improved Illusions)
          </div>
        )}
        {(() => {
          const consumedMaterial = getConsumedMaterial(spell);
          if (!consumedMaterial) return null;
          const hasIt = hasMaterial(playerStats, consumedMaterial.itemName);
          return (
            <div className="spell-detail-material">
              <i className="fa-solid fa-flask"></i> <b>Material:</b> {consumedMaterial.itemName} — <strong>{consumedMaterial.required}</strong>
              {!hasIt && <span className="spell-detail-material-missing"> (not found in backpack)</span>}
            </div>
          );
        })()}
        <MagicMissileArmedTargetWarning
          spell={spell}
          effectiveLevel={gateSpellLevel}
          playerStats={playerStats}
          campaignName={campaignName}
        />
        <div className="spell-detail-actions">
          <button
            className="char-btn ct-btn ct-btn-primary"
            onClick={handleCast}
            disabled={!canCast}
          >
            <i className="fa-solid fa-wand-magic"></i> Cast Spell
          </button>
          <button className="char-btn ct-btn" onClick={onClose}>
            <i className="fa-solid fa-times"></i> Close
          </button>
        </div>
          <RitualAdeptNotices ritualAutoCast={ritualAdept.ritualAutoCast} freeCastAuthorized={freeCastAuthorized} ritualTicked={ritualAdept.ritualNoticesTicked} />
          <FreeCastNotices freeCastAuthorized={freeCastAuthorized} isShadowArtsFreeCast={isShadowArtsFreeCast} isPhantasmalFreeCast={isPhantasmalFreeCast} shadowArtsFreeCastCount={shadowArtsFreeCastCount} spentFreeCastDisclosure={spentFreeCastDisclosure} spell={spell} canCast={canCast} isCantrip={isCantrip} ritualAutoCast={ritualAdept.ritualAutoCast} />
      </div>
    </div>
  );
}

export default SpellDetailPopup;
