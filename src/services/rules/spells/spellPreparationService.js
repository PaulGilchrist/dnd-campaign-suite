import { getRuntimeValue, setRuntimeValue, claimOncePerRoundLatch } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { breakConcentration, addConcentration, cleanupConcentrationEffects } from '../../../services/combat/concentration/concentrationService.js';
import * as storageService from '../../../services/ui/storage.js';
import { isPsionicSpell, hasPsionicSorcery } from './metamagicRules.js';
import { getClassFeatures } from '../../character/classFeatures.js';
import { readSubraceSpellGrants } from '../../character/race-rules/subraceSpellGrants.js';
import { addEntry } from '../../ui/logService.js';
import { normalizeCastingTime } from '../../shared/castingTimeUtils.js';
import { resolveFiendishLegacy } from '../../automation/handlers/class-other/fiendishLegacyHandler.js';

const FREE_CAST_ENTRY_TYPES = ['free_spell', 'fey_reinforcements', 'misty_wanderer', 'dragon_companion'];

function isFreeCastEntryType(entry) {
  return FREE_CAST_ENTRY_TYPES.includes(entry.type);
}

function entrySpells(entry) {
  return Array.isArray(entry.spell) ? entry.spell : [entry.spell];
}

function featureFreeCastKey(entry) {
  return `_${entry.name.replace(/\s+/g, '_')}_freeCastCount`;
}

// CLA-138: Fey Reinforcements (2024 Ranger/Fey Wanderer lv11) arm modal writes the
// "Skip Concentration" checkbox to runtime (`_<Feature>_noConcentration`) — until the
// fix it was popup-only payload and the caster was always stamped concentrating.
// A free cast of the entry's spell with the choice armed drops Concentration and
// shortens duration to 1 minute; the choice is consumed with the free cast and
// null re-armed by Long Rest (restRules-constants).
const NO_CONCENTRATION_CHOICE_TYPES = ['fey_reinforcements'];

function featureNoConcentrationKey(entry) {
  return `_${entry.name.replace(/\s+/g, '_')}_noConcentration`;
}

function noConcentrationChoicePending(playerStats, spellName, playerName, campaignName) {
  return collectAutomationActions(playerStats).some(entry =>
    NO_CONCENTRATION_CHOICE_TYPES.includes(entry.type) &&
    entrySpells(entry).includes(spellName) &&
    getRuntimeValue(playerName, featureNoConcentrationKey(entry), campaignName) === true);
}

function consumeNoConcentrationChoices(allActions, playerName, spellName, campaignName) {
  for (const entry of allActions) {
    if (!NO_CONCENTRATION_CHOICE_TYPES.includes(entry.type)) continue;
    if (!entrySpells(entry).includes(spellName)) continue;
    const choice = getRuntimeValue(playerName, featureNoConcentrationKey(entry), campaignName);
    // Free-cast consumption log (convention): the latch was just decremented by
    // consumeActionFreeCastCounters — report what remains until the next Long Rest.
    const remaining = Number(getRuntimeValue(playerName, featureFreeCastKey(entry), campaignName) ?? 0);
    const note = `${entry.name} free cast of ${spellName} — no spell slot consumed. ${remaining} free cast${remaining === 1 ? '' : 's'} remaining until your next Long Rest.`;
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerName,
      abilityName: entry.name,
      spellName: spellName,
      note: choice === true ? `${note} Concentration skipped — duration 1 minute.` : note,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
    if (choice != null) setRuntimeValue(playerName, featureNoConcentrationKey(entry), null, campaignName);
  }
}

function parseFeatureSpellLevel(entry) {
  const spellField = Array.isArray(entry.spell) ? entry.spell[0] : entry.spell;
  const levelMatch = spellField ? spellField.match(/level (\d+)/) : null;
  return levelMatch ? parseInt(levelMatch[1], 10) : null;
}

function featureFreeCastCount(playerName, key, fallback, campaignName) {
  return Number(getRuntimeValue(playerName, key, campaignName) ?? fallback);
}

// CLA-312 feat-lane law: a feat/feature free cast is FIXED to the level its grant
// names — the entry's declared "Level N Spell" annotation (parseFeatureSpellLevel)
// or, when the entry names real spells, the spell's own base level on the caster's
// list. Selecting a higher upcast level must NOT ride the free-cast authorization
// (the caster pays a slot instead — the same shape as the featureLevel === spellLevel
// gate in checkFreeCastEntry's uses_expression branch). An unresolvable base level
// (spell row not in the DB) cannot prove escalation and stays unguarded.
function freeCastGrantPastBaseLevel(entry, playerStats, spellName, spellLevel) {
  const declared = entry ? parseFeatureSpellLevel(entry) : null;
  const baseLevel = declared != null
    ? declared
    : (playerStats?.spellAbilities?.spells || []).find(s => s.name === spellName)?.level;
  return baseLevel != null && Number(spellLevel) > Number(baseLevel);
}

// FT-070: per-spell-tracking free_spell entries (e.g. Shadow Touched's Shadow Magic:
// chosen spell + Invisibility) keep one free cast PER SPELL per Long Rest, keyed
// per spell (CLA-308 _Shadow_Arts_<Spell>_freeCastCount naming). Null = fresh.
function perSpellTrackingDecision(entry, playerName, spellName, campaignName) {
  if (!entrySpells(entry).includes(spellName)) return undefined;
  const freeCastCountKey = `_${entry.name.replace(/\s+/g, '_')}_${spellName.replace(/\s+/g, '_')}_freeCastCount`;
  const stored = getRuntimeValue(playerName, freeCastCountKey, campaignName);
  const count = stored != null ? Number(stored) : (entry.usesMax ?? entry.uses ?? 1);
  return count > 0;
}

// Generic uses/recharge free casts: the spell must be listed on the entry and
// the feature counter must still have uses left.
function rechargeEntryGrantsCast(entry, playerName, spellName, campaignName) {
  if (!entrySpells(entry).includes(spellName)) return false;
  if (entry.uses == null || !entry.recharge || entry.uses_expression) return false;
  return featureFreeCastCount(playerName, featureFreeCastKey(entry), entry.uses, campaignName) > 0;
}

// Pooled-uses free-cast branch (uses_expression + usesMax entries). Tri-state like
// checkFreeCastEntry: true = free at this level, undefined = this entry decides
// nothing (fall through / continue scanning). A declared "level N" name gates on the
// exact level (its own CLA-312 revocation, pre-existing); an undeclared pooled grant
// is fixed to the spell's base level (pastBaseLevel).
function checkPooledUsesEntry(entry, ctx, pastBaseLevel) {
  const { playerName, spellName, spellLevel, campaignName } = ctx;
  const featureLevel = parseFeatureSpellLevel(entry);
  if (featureLevel !== null) {
    if (featureLevel === spellLevel && featureFreeCastCount(playerName, featureFreeCastKey(entry), entry.usesMax, campaignName) > 0) return true;
    return undefined;
  }
  if (!pastBaseLevel && entrySpells(entry).includes(spellName) && featureFreeCastCount(playerName, featureFreeCastKey(entry), entry.usesMax, campaignName) > 0) return true;
  return undefined;
}

// One free_spell/fey_reinforcements/misty_wanderer/dragon_companion automation entry.
// Returns true (authorized), false (explicitly not authorized — the caller must stop
// scanning and deny), or undefined (entry not applicable — continue scanning).
// `ctx` is the isFreeCastAuthorized context ({playerName, spellName, spellLevel,
// playerStats, campaignName}) — threaded as one object because the level gate needs
// both the effective spellLevel and the caster's spell rows.
function checkFreeCastEntry(entry, ctx) {
  const { playerName, spellName, spellLevel, campaignName, playerStats } = ctx;
  if (!isFreeCastEntryType(entry)) return undefined;

  // CLA-312 feat-lane law: past the grant's fixed level this entry authorizes
  // nothing — the branches below only ever fire at/below the base level, so an
  // escalated upcast selection falls through to slot payment.
  const pastBaseLevel = freeCastGrantPastBaseLevel(entry, playerStats, spellName, spellLevel);

  if (entry.uses_expression && entry.usesMax) {
    const pooled = checkPooledUsesEntry(entry, ctx, pastBaseLevel);
    if (pooled !== undefined) return pooled;
    // A declared-level entry that declined is a hard continue (pre-existing
    // scan-order byte: it never falls through to the per-spell branches).
    if (parseFeatureSpellLevel(entry) !== null) return undefined;
  }

  // Checked BEFORE the generic uses/recharge branch so a multi-spell entry can never
  // share one feature-keyed counter between its spells. A non-matching spell on such
  // an entry continues scanning; a matching one decides the cast (spent or not).
  if (entry.perSpellTracking) {
    if (pastBaseLevel) return undefined;
    return perSpellTrackingDecision(entry, playerName, spellName, campaignName);
  }

  if (!pastBaseLevel && rechargeEntryGrantsCast(entry, playerName, spellName, campaignName)) return true;

  const sharedKey = `_${entry.name.replace(/\s+/g, '_')}_freeCast`;
  const stored = getRuntimeValue(playerName, sharedKey, campaignName);
  if (stored && Array.isArray(stored) && stored.includes(spellName)) return true;
  return undefined;
}

// Scans an automation action list (actions/bonusActions/specialActions share the exact
// same free-cast authorization semantics). Returns true/false when an entry made a
// final decision, undefined when the scan is inconclusive and the caller continues.
function scanFreeCastEntries(entries, ctx) {
  for (const entry of entries) {
    const decision = checkFreeCastEntry(entry, ctx);
    if (decision !== undefined) return decision;
  }
  return undefined;
}

// Per-spell free-cast counters keyed by a feature prefix (CLA-252 Phantasmal Creatures,
// CLA-308 Shadow Arts) — one free cast PER SPELL per Long Rest. Null counter means fresh
// (usesMax available); Long Rest resets the keys to null to re-arm. CLA-312 feat-lane law:
// the grant is fixed to the spell's base level — an escalated upcast selection denies it.
function perSpellFreeCastAvailable(passive, playerName, spellName, keyPrefix, ctx) {
  const { campaignName, spellLevel, playerStats } = ctx;
  if (!passive || !(passive.freeCastSpells || []).includes(spellName)) return false;
  if (freeCastGrantPastBaseLevel(null, playerStats, spellName, spellLevel)) return false;
  const freeCastCountKey = `_${keyPrefix}_${spellName.replace(/\s+/g, '_')}_freeCastCount`;
  const usesMax = passive.usesMax ?? 1;
  const stored = getRuntimeValue(playerName, freeCastCountKey, campaignName);
  const count = stored != null ? Number(stored) : usesMax;
  return count > 0;
}

// ── S293: race-grant free-cast channel — book-stated usage limits on race-
// granted SPELLS ─────────────────────────────────────────────────────────────
// Several races grant spells with BOOK-STATED free-cast usage limits: "You can
// cast it once without a spell slot, and you regain the ability to cast it in
// that way when you finish a Long Rest" (PHB 2024 Elf Elven Lineage + Tiefling
// Fiendish Legacy; PHB 2024 Gnome Forest Gnome is Proficiency-Bonus-times/Long
// Rest) and the 5e faces (PHB 2014 Drow Magic + Infernal Legacy "once with
// this trait ... when you finish a long rest"; EEPCC Earth Genasi Merge with
// Stone). The disk encodes the limit ON the grant face:
//   • 2024: automation.options entries carry a `levelNSpellFreeCast` usage spec
//     beside each `levelNSpell` grant (public/data/2024/races.json).
//   • 5e: `spells` rows carry a `free_cast` usage spec (public/data/races.json
//     — read through the canonical subraceSpellGrants reader, ruling 5.5(2)).
// NO spec = an unlimited grant (the Beguiling precedent — no stated limit = no
// limit: Forest Gnome's Minor Illusion, the High Elf cantrip, Dancing Lights,
// Thaumaturgy). This channel authorizes the FREE-CAST leg while the per-spell
// latch (the CLA-308 key shape) holds uses; a spent latch falls through to slot
// payment — the paid leg stays BYTE-IDENTICAL (no narrowing: the book still
// allows casting with a slot). The slotless-host unpaid commit that a spent
// latch would otherwise leave unbounded is refused at the paying seams
// (the SP-005 family completion in useSpellMetamagicGates/useMetamagicHandler/
// useActionSpellMetamagic).
//
// S313: the usage spec carries an OPTIONAL book-stated CAST LEVEL for the free
// instance — `castLevel` (2024 disk) / `cast_level` (5e disk, parsed to
// castLevel by the canonical reader). PHB 2014 p.42 Tiefling Infernal Legacy
// fixes the free Hellish Rebuke instance "as a 2nd-level spell" (cast_level: 2
// on the disk row) — the S313 census found this as the ONLY level-stated face
// in either edition (Drow Magic / Merge With Stone / every 2024 lineage text
// names no level). When present the grant's fixed level IS castLevel: the level
// gate rides it (a selection past it pays a slot — CLA-312 extended to the
// grant's own level) and the AUTHORIZED free instance resolves AT it through
// the file's existing upcast machinery (the effective-level + modifiedSpell
// {level, baseLevel} stamp in prepareSpellCast) — never a parallel level
// system. A face WITHOUT the qualification is byte-identical to the S293
// landing (base-level resolution, pinned).

const RACE_LINEAGE_FEATURE_TYPES = new Set(['elfish_lineage', 'gnomish_lineage', 'fiendish_legacy']);

// Mirror of spellCalc2024.js resolveLineageName — the cast seam has no
// playerSummary, and the persisted race shape is the same object. Fiendish
// Legacy is TIEFLING-ONLY (2024 PHB): the fiendish_legacy entry resolves ONLY
// through the gated resolver (fiendishLegacyHandler.resolveFiendishLegacy — the
// ONE gate + resolution channel: subrace authoritative per ruling 5.5(1), the
// sheet-chooser runtime selection refines a subrace-less Tiefling per the
// CLA-118/CLA-139 shape). A non-Tiefling resolves null there — Fiendish Legacy
// never free-casts for another race, and the chooser key is never read for one.
// Every other lineage resolves by exact subrace name.
function resolveRaceLineageOptionName(entryType, playerStats, campaignName) {
  if (entryType === 'fiendish_legacy') {
    return resolveFiendishLegacy(playerStats, campaignName) || null;
  }
  return playerStats?.race?.subrace?.name || null;
}

// Validate a usage spec's shape (no-fallback law): uses = positive integer or
// the disk idiom 'proficiency_bonus' (the Goliath Cloud's Jaunt spelling —
// races.json subrace automation); recharge = 'long_rest' (every book face this
// build encodes recharges at the Long Rest). S313: the optional book-stated
// cast level (castLevel — the 2024 sibling of the 5e free_cast cast_level face;
// PHB 2014 Tiefling "as a 2nd-level spell" is the only book-stated face and it
// sits on the 5e lane) carries the SAME bar: a positive integer, malformed →
// loud refusal (never a silent base-level fallback). A malformed spec is LOUD
// and the spell's free-cast leg is refused — the cast falls through to slot
// payment (fail-safe toward consumption, never toward free-casting).
function isRaceFreeCastSpec(spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return false;
  const usesValid = (Number.isInteger(spec.uses) && spec.uses > 0) || spec.uses === 'proficiency_bonus';
  if (!usesValid || spec.recharge !== 'long_rest') return false;
  if (spec.castLevel !== undefined && (!Number.isInteger(spec.castLevel) || spec.castLevel < 1)) return false;
  return true;
}

// This character's race-grant free-cast usage specs — ONE shape for both
// edition faces: { featureName, spellName, spec, minCharacterLevel }. The two
// per-edition lanes are edition-exclusive by disk shape (5e traits carry no
// automation options; 2024 options carry no `spells` face). READ-ONLY.
export function collectRaceGrantFreeCastSpecs(playerStats, campaignName) {
  return [
    ...collectLineageFreeCastSpecs(playerStats, campaignName),
    ...collectTraitFreeCastSpecs(playerStats),
  ];
}

// The 2024 lane: the lineage automation entries (the collector routes the disk
// trait's automation into playerStats.automation.specialActions —
// automationRouter.js:285-286) — resolve the chosen lineage option and pair
// each `levelNSpell` with its `levelNSpellFreeCast` spec.
function collectLineageFreeCastSpecs(playerStats, campaignName) {
  const specs = [];
  for (const entry of playerStats?.automation?.specialActions || []) {
    if (!RACE_LINEAGE_FEATURE_TYPES.has(entry.type)) continue;
    const lineageName = resolveRaceLineageOptionName(entry.type, playerStats, campaignName);
    if (!lineageName) continue;
    const option = (entry.options || []).find(o => o.name === lineageName);
    if (!option) continue;
    for (const [key, spellName] of Object.entries(option)) {
      const gate = key.match(/^level(\d+)Spell$/);
      if (!gate || typeof spellName !== 'string') continue;
      const spec = option[`${key}FreeCast`];
      if (spec === undefined) continue; // no stated limit = unlimited (Beguiling precedent)
      if (!isRaceFreeCastSpec(spec)) {
        console.error(`[spellPreparationService] malformed ${key}FreeCast on lineage option "${option.name}" for ${playerStats?.name} — expected { uses: positive-integer | 'proficiency_bonus', recharge: 'long_rest', castLevel?: positive-integer }; the free-cast leg for "${spellName}" is refused (slot payment only):`, spec);
        continue;
      }
      specs.push({ featureName: entry.name, spellName, spec, minCharacterLevel: Number(gate[1]) });
    }
  }
  return specs;
}

// The 5e lane: the race/subrace traits' `spells` faces via the canonical
// subraceSpellGrants reader (ruling 5.5(2)) — the `free_cast` rows only.
function collectTraitFreeCastSpecs(playerStats) {
  const specs = [];
  const traits = [
    ...(playerStats?.race?.traits || []),
    ...(playerStats?.race?.subrace?.racial_traits || []),
  ];
  for (const trait of traits) {
    const { grants } = readSubraceSpellGrants(trait, `cast seam / ${trait?.name || 'unnamed trait'}`);
    for (const grant of grants) {
      if (!grant.freeCast) continue;
      specs.push({ featureName: trait.name, spellName: grant.name, spec: grant.freeCast, minCharacterLevel: grant.minCharacterLevel });
    }
  }
  return specs;
}

// Resolve the latch maximum off the usage spec: a positive integer verbatim, or
// the character's Proficiency Bonus (the Forest Gnome Speak with Animals face —
// "a number of times equal to your Proficiency Bonus"). A PB face on a
// character without a finite proficiency is a LOUD refusal — never a fabricated
// count (no-fallback law).
function raceFreeCastMaxUses(spec, playerStats) {
  if (spec.uses === 'proficiency_bonus') {
    const pb = Number(playerStats?.proficiency);
    if (!Number.isFinite(pb) || pb < 1) {
      console.error(`[spellPreparationService] race-grant free-cast max unresolved — proficiency_bonus face on a character without a finite proficiency (${playerStats?.name}):`, spec);
      return null;
    }
    return pb;
  }
  return spec.uses; // isRaceFreeCastSpec already validated the positive integer
}

// The CLA-308 per-spell latch key shape (one free cast PER SPELL per Long Rest
// — the same counter family as Phantasmal Creatures / Shadow Arts; null =
// fresh, the Long Rest re-arm).
export function raceFreeCastLatchKey(featureName, spellName) {
  return `_${featureName.replace(/\s+/g, '_')}_${spellName.replace(/\s+/g, '_')}_freeCastCount`;
}

// The race-grant spec whose free-cast instance covers THIS cast — the
// channel's gates in ONE place (spell-name match, the character-level gate,
// the level gate, latch availability). The FIRST spec passing the pre-latch
// gates decides: fresh → the spec; spent → null (the FREE_CAST_CHECKS entry's
// `|| undefined` then keeps the scan going — a spent race latch must NOT block
// another feature's fresh free cast of the same spell, e.g. Shadow Arts'
// Darkness on a Drow Warrior). S313: the cast-level stamp reads the decided
// spec's face — one decision, one source.
function findAuthorizedRaceGrantSpec({ playerName, spellName, spellLevel, playerStats, campaignName }) {
  for (const spec of collectRaceGrantFreeCastSpecs(playerStats, campaignName)) {
    if (spec.spellName !== spellName) continue;
    // Level gate: the grant unlocks at the character level the disk key names
    // (the calc lane gates the ROW identically — a below-gate cast has no row
    // and never reaches the cast lane; the gate is the belt). An unresolvable
    // character level fails safe toward the paid leg.
    if (spec.minCharacterLevel != null) {
      if (playerStats?.level == null) continue;
      if (playerStats.level < spec.minCharacterLevel) continue;
    }
    // CLA-312 feat-lane law: the free cast is fixed to the grant's level — an
    // escalated selection pays a slot instead. S313: when the grant names a
    // book-stated cast level, THAT is the grant's fixed level (PHB 2014 p.42
    // Tiefling: hellish rebuke "as a 2nd-level spell"); a selection past it
    // pays. Faces without the qualification keep the S293 base-level gate
    // byte-identically.
    if (spec.spec.castLevel != null) {
      if (Number(spellLevel) > Number(spec.spec.castLevel)) continue;
    } else if (freeCastGrantPastBaseLevel(null, playerStats, spellName, spellLevel)) {
      continue;
    }
    const maxUses = raceFreeCastMaxUses(spec.spec, playerStats);
    if (maxUses == null) continue; // the loud refusal already fired — no fabricated count
    const stored = getRuntimeValue(playerName, raceFreeCastLatchKey(spec.featureName, spellName), campaignName);
    const count = stored != null ? Number(stored) : maxUses;
    return count > 0 ? spec : null;
  }
  return null;
}

// The race-grant channel's verdict for one cast: true = the book free-cast leg
// is available (the latch holds uses); false = a spec matched the spell but the
// latch is spent or the grant doesn't cover THIS cast. No matching spec → false.
function raceGrantFreeCastAvailable(ctx) {
  return findAuthorizedRaceGrantSpec(ctx) !== null;
}

// S313: the book-stated cast level of the race-grant free-cast instance that
// covers THIS cast — null when no spec covers the cast (latch spent, below the
// character gate, or a selection past the grant's level) or when the covering
// spec carries no level qualification (those faces resolve at the spell's own
// level exactly as S293 landed them). The cast lane lifts the AUTHORIZED free
// instance onto this level through the existing upcast machinery — never a
// parallel level system.
function raceGrantFreeCastCastLevel(ctx) {
  const spec = findAuthorizedRaceGrantSpec(ctx);
  return spec ? spec.spec.castLevel ?? null : null;
}

// Per-spell counter probe: returns the feature name when the stored latch exists and
// reads <= 0 (consumed for the day); null when fresh (null) or uses remain.
function spentFeatureForCounter(playerName, key, featureName, campaignName) {
  const stored = getRuntimeValue(playerName, key, campaignName);
  return stored != null && Number(stored) <= 0 ? featureName : null;
}

// Run-AA backlog improvement (2026-12-02) — the SHARED-pool counter lane: which
// feature-keyed `_freeCastCount` latch (featureFreeCastKey) an entry consults,
// mirroring the two shared branches of the checkFreeCastEntry scan — the pooled
// uses_expression/usesMax branch (checkPooledUsesEntry) and the generic uses/recharge
// branch (rechargeEntryGrantsCast). perSpellTracking entries own their per-spell keys
// and the `_freeCast` ARRAY latches (Bewitching Magic, Wild Companion) are not
// counters, so both stay out of this lane. Null = the entry keys no shared counter.
function sharedFreeCastCounterKey(entry) {
  if (entry.perSpellTracking) return null;
  const isPooledPool = entry.uses_expression && entry.usesMax;
  const isRechargePool = entry.uses != null && entry.recharge && !entry.uses_expression;
  return isPooledPool || isRechargePool ? featureFreeCastKey(entry) : null;
}

// Magic Initiate instances are synthesized as the feature name
// 'Level 1 Spell [Instance N]' (rules.js:273, magicSpells.js:31, restRules-longRest.js:371
// — the same marker CharSpecialActions.jsx:153 keys on). The instance label names no
// feature the player chose, so the disclosure reads the PARENT FEAT name; every other
// shared pool already carries its honest feature name (Fey Step, Sacred Charge, ...).
function sharedFreeCastFeatureName(entry) {
  return entry.name.startsWith('Level 1 Spell [Instance') ? 'Magic Initiate' : entry.name;
}

// Shared-pool spent scan (see sharedFreeCastCounterKey): first spent feature-keyed
// counter whose entry lists the spell, disclosed as { feature, shared: true }.
function spentSharedFreeCastFeature(playerName, spellName, playerStats, campaignName) {
  for (const entry of collectAutomationActions(playerStats)) {
    if (!isFreeCastEntryType(entry) || !entrySpells(entry).includes(spellName)) continue;
    const key = sharedFreeCastCounterKey(entry);
    if (!key) continue;
    const feature = spentFeatureForCounter(playerName, key, sharedFreeCastFeatureName(entry), campaignName);
    if (feature) return { feature, shared: true };
  }
  return null;
}

// Improvement 2026-12-02 (run-Z backlog) — spent-grant disclosure: when a free-cast
// grant is consumed for the day its popup lines silently VANISH, leaving the player no
// sign of why the selector re-anchored to the paid row. Mirrors the per-spell lanes of
// the isFreeCastAuthorized scan (FT-070 free_spell perSpellTracking entries + the
// CLA-252 Phantasmal Creatures twin — CLA-308 Shadow Arts keeps its own spent copy in
// the popup) and NAMES the feature whose per-spell counter is spent (stored <= 0; null
// = fresh, usesMax still available), returning the plain feature-name string.
// Run-AA follow-up: also mirrors the SHARED-pool lane — a spent feature-keyed counter
// on a non-per-spell free_spell/recharge entry returns { feature, shared: true } so
// the popup renders the feature-scoped copy (the pool serves every spell it lists, so
// the line drops the per-spell "of <Spell>" segment). READ-ONLY; returns null when no
// grant lists the spell or every covering counter still has uses.
function spentPerSpellFreeCastFeature(playerStats, spellName, campaignName) {
  const playerName = playerStats?.name;
  if (!playerName || !spellName) return null;
  const spellKey = spellName.replace(/\s+/g, '_');
  for (const entry of collectAutomationActions(playerStats)) {
    if (!isFreeCastEntryType(entry) || !entry.perSpellTracking) continue;
    if (!entrySpells(entry).includes(spellName)) continue;
    const spent = spentFeatureForCounter(playerName,
      `_${entry.name.replace(/\s+/g, '_')}_${spellKey}_freeCastCount`, entry.name, campaignName);
    if (spent) return spent;
  }
  const phantasmal = findAutomationPassive(playerStats, 'phantasmal_creatures');
  if (phantasmal && (phantasmal.freeCastSpells || []).includes(spellName)) {
    const spent = spentFeatureForCounter(playerName, `_Phantasmal_Creatures_${spellKey}_freeCastCount`,
      phantasmal.name || 'Phantasmal Creatures', campaignName);
    if (spent) return spent;
  }
  return spentSharedFreeCastFeature(playerName, spellName, playerStats, campaignName);
}

// Non-perSpellTracking lanes of the latch-key scan: the CLA-252/CLA-308 per-spell
// passive twins, then the shared-pool feature-keyed counters (run-AA).
function poolFreeCastLatchKey(playerStats, spellName, spellKey) {
  const phantasmal = findAutomationPassive(playerStats, 'phantasmal_creatures');
  if (phantasmal && (phantasmal.freeCastSpells || []).includes(spellName)) {
    return `_Phantasmal_Creatures_${spellKey}_freeCastCount`;
  }
  const shadowArts = findAutomationPassive(playerStats, 'shadow_arts');
  if (shadowArts && (shadowArts.freeCastSpells || []).includes(spellName)) {
    return `_Shadow_Arts_${spellKey}_freeCastCount`;
  }
  return spentSharedFreeCastLatchKey(playerStats, spellName);
}

function spentSharedFreeCastLatchKey(playerStats, spellName) {
  for (const entry of collectAutomationActions(playerStats)) {
    if (!isFreeCastEntryType(entry) || !entrySpells(entry).includes(spellName)) continue;
    const key = sharedFreeCastCounterKey(entry);
    if (key) return key;
  }
  return null;
}

// Improvement 2026-12-02 (run-AA backlog) — live latch subscription key: the popup's
// free/paid faces read the per-spell free-cast counter through getRuntimeValue at
// render, but a mounted popup never re-renders on a bucket echo without a
// subscription. This mirrors the spentPerSpellFreeCastFeature scan (FT-070
// perSpellTracking entries + the CLA-252/CLA-308 per-spell passive twins + the
// shared-pool feature-keyed counters) and returns the runtime KEY of the live latch
// for this spell, so the consumer can mount a useRuntimeValue trigger on it.
// READ-ONLY, returns null when no grant lists the spell (the popup then subscribes
// to nothing).
function perSpellFreeCastLatchKey(playerStats, spellName) {
  if (!playerStats?.name || !spellName) return null;
  const spellKey = spellName.replace(/\s+/g, '_');
  for (const entry of collectAutomationActions(playerStats)) {
    if (!isFreeCastEntryType(entry) || !entry.perSpellTracking) continue;
    if (!entrySpells(entry).includes(spellName)) continue;
    return `_${entry.name.replace(/\s+/g, '_')}_${spellKey}_freeCastCount`;
  }
  return poolFreeCastLatchKey(playerStats, spellName, spellKey);
}

// Concentration recast — free cast when already concentrating on the same spell.
function isConcentrationRecastFreeCast(playerName, spellName, campaignName) {
  const cs = getCombatSummary(campaignName);
  if (!cs) return false;
  const creature = cs.creatures.find(c => c.name === playerName);
  return Boolean(creature && creature.concentration && creature.concentration.spell === spellName);
}

// Runtime-keyed free-cast grants: Natural Recovery recovery list and Bewitching Magic
// (free Misty Step while the feature flag is up).
function runtimeSelectionFreeCast(playerName, spellName, campaignName) {
  const naturalRecoveryFreeCast = getRuntimeValue(playerName, 'naturalRecoveryFreeCast', campaignName);
  if (naturalRecoveryFreeCast && Array.isArray(naturalRecoveryFreeCast) && naturalRecoveryFreeCast.includes(spellName)) return true;

  const bewitchingFreeCast = getRuntimeValue(playerName, '_Bewitching_Magic_freeCast', campaignName);
  if (bewitchingFreeCast && spellName === 'Misty Step') return true;
  return false;
}

// Spell Mastery (lv1/lv2 mastery selections) and the Signature Spells lv3 choice
// (once per Short or Long Rest). Divination Savant free-cast lane: removed un-backed, ruling 2026-12-14.
function masteryOrSavantFreeCast(playerName, spellName, spellLevel, campaignName) {
  const masteryLevel1 = getRuntimeValue(playerName, 'SpellMastery_level1', campaignName);
  const masteryLevel2 = getRuntimeValue(playerName, 'SpellMastery_level2', campaignName);
  if (spellName === masteryLevel1 && spellLevel === 1) return true;
  if (spellName === masteryLevel2 && spellLevel === 2) return true;

  const sigSpells = getRuntimeValue(playerName, 'SignatureSpells_selection', campaignName);
  if (Array.isArray(sigSpells) && sigSpells.includes(spellName) && spellLevel === 3) {
    const usedKey = `SignatureSpells_${spellName.replace(/\s+/g, '_')}_used`;
    const used = getRuntimeValue(playerName, usedKey, campaignName);
    if (!used) return true;
  }
  return false;
}

// CLA-231: the counter is keyed by the cast spell's own level — a lv7 arcanum
// consumes mysticArcanumLevel7, never a lower-level arcanum's counter.
function arcanumFreeCast(playerName, spellName, spellLevel, playerStats, campaignName) {
  const arcanums = playerStats?.class?.arcanums || [];
  if (!arcanums.includes(spellName)) return undefined;
  if (spellLevel < 6 || spellLevel > 9) return false;
  const count = Number(getRuntimeValue(playerName, `mysticArcanumLevel${spellLevel}`, campaignName) ?? 1);
  return count > 0;
}

// Active-buff free casts that interleave the automation action scans:
// War God's Blessing (before bonusActions) and Mantle of Majesty (before specialActions).
function activeBuffFreeCast(playerName, spellName, buffKey, buffMatcher, campaignName) {
  const active = getRuntimeValue(playerName, buffKey, campaignName);
  if (buffMatcher(active)) return true;
  return false;
}

// Aura of Vitality is free while the caster carries the aura targetEffect.
// #1528 DISPROVEN 2026-10-22: the literal 'campaign' below is the store's TIER
// SELECTOR, not a misplaced playerName — targetEffects is CAMPAIGN_KEYS[0]
// (campaignKeys.js:7) and its producer registerTargetEffect writes it at the SAME
// tier (targetEffectDefinitions.js:1507/:1519; sibling consumer isAuraOfVitalityActive
// reads it identically at auraOfVitalityHandler.js:184 — while that handler's
// name-keyed HP reads take the CHARACTER tier with a real name at :49-55, the shape
// contrast proving both tiers are chosen deliberately, app-wide). The owner tier
// connects at :210 via te.target === playerName. A playerName-key swap would read a
// character store no producer writes (free-cast channel dead) and trip the store's
// isCampaignKey guard (useRuntimeState.js:64-71). Byte-pinned by
// isFreeCastAuthorized.test.js gate #13 ('campaign' reader key, cited not changed).
// ONCE-PER-TURN LATCH (bug-aura-of-vitality-free-recast-unlimited-per-turn): the
// picker copy promises "free cast it again once per turn", so while the aura row
// authorizes the free lane, the caster's round-scoped `_auraOfVitalityFree_usedRound`
// stamp (the `_fortifiedHealth_usedRound` idiom — automationPassives.js
// fortifiedHealthLatchBlocks / oncePerTurn.js markOncePerTurn shape {round,
// activeCreature}) gates it: after this round's free recast is consumed, later
// same-round casts fall back to the PAID lane (banner drops, slot consumed).
// Re-arm is the round wrap (currentRound > storedRound); the board-Clear eviction
// rides clearCombatLatches' /round$/i key census automatically. This mirror read
// is only the UI/gate cheap path — the AUTHORITATIVE spend is the awaited
// server-side claim at the commit seam (claimAuraOfVitalityFreeRecastLatch):
// check-then-act off a per-client mirror is raceable across tabs
// (bug-aov-free-recast-latch-toctou-double-free-heal).
function auraOfVitalityFreeRecastLatchBlocks(playerName, campaignName) {
  const stored = getRuntimeValue(playerName, '_auraOfVitalityFree_usedRound', campaignName);
  if (!stored) return false;
  const currentRound = getCombatSummary(campaignName)?.round || 1;
  return !(currentRound > stored?.round);
}

function auraOfVitalityFreeCast(playerName, spellName, campaignName) {
  if ((spellName || '').toLowerCase() !== 'aura of vitality') return false;
  const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
  const auraActive = Array.isArray(targetEffects) && targetEffects.some(te => te.effect === 'aura_of_vitality' && te.target === playerName);
  if (!auraActive) return false;
  return !auraOfVitalityFreeRecastLatchBlocks(playerName, campaignName);
}

// CROSS-CLIENT FREE-LANE CLAIM (bug-aov-free-recast-latch-toctou-double-free-heal):
// the once-per-round free recast is a shared resource, and the mirror gate above
// is a check-then-act window — two tabs committing inside the SSE-echo gap both
// read "unlatched" and both land a FREE heal for zero slots (live-proved 2026-12-07:
// two 2d6 heals, spell_slots_level_3 frozen at 0, one surviving stamp, zero console).
// The spend therefore moves server-side BEFORE the cast commits: the stamp rides
// the awaited first-write-wins claim (claimOncePerRoundLatch → the PATCH lane's
// same-round latch guard, the adjudication-claim / combatSummary baseVersion
// precedent). Winner proceeds free; a loser falls through to the PAID lane (with
// zero slots the confirm seam's SP-005 unpaid gate refuses honestly — the same
// face as the single-tab same-round recast). Rounds come from combatSummary only
// — never a clock (no-timers law).
async function claimAuraOfVitalityFreeRecastLatch(playerName, campaignName) {
  const currentRound = getCombatSummary(campaignName)?.round || 1;
  return claimOncePerRoundLatch(playerName, '_auraOfVitalityFree_usedRound',
    { round: currentRound, activeCreature: playerName }, campaignName);
}

// Payment authority after the cross-client latch claim: a cast authorized by any
// lane OTHER than the AoV free channel needs no claim (unchanged verdict); an
// AoV-channel cast may only proceed free when its awaited server-side stamp
// WINS. A lost claim returns false — the branch chain below then pays the slot
// (and the confirm seam's SP-005 unpaid gate refuses honestly at zero slots).
async function claimFreeCastLatchIfNeeded(spell, isFreeCast, playerName, campaignName) {
  if (!isFreeCast) return false;
  if (!auraOfVitalityFreeCast(playerName, spell.name, campaignName)) return true;
  return claimAuraOfVitalityFreeRecastLatch(playerName, campaignName);
}

// Concentration recasts — free cast when already concentrating on the same spell
// (Eyebite, Spiritual Weapon, Shapechange).
const CONCENTRATION_RECAST_FREE_SPELLS = ['Eyebite', 'Spiritual Weapon', 'Shapechange'];

function concentrationRecastFreeCast(playerName, spellName, campaignName) {
  for (const recastSpell of CONCENTRATION_RECAST_FREE_SPELLS) {
    if (spellName === recastSpell && isConcentrationRecastFreeCast(playerName, spellName, campaignName)) return true;
  }
  return false;
}

function findAutomationPassive(playerStats, type) {
  return playerStats?.automation?.passives?.find(p => p.type === type);
}

// CLA-299: Ritual Adept (2024 Wizard lv1) — "You can cast any spell as a Ritual if that
// spell has the Ritual tag and the spell is in your spellbook. You needn't have the spell
// prepared, but you must read from the book to cast a spell in this way." Eligible = a
// Ritual-tagged spell at its base level in the wizard's spellbook. The slotless free-cast
// channel is only auto-authorized when the spell is NOT prepared (RAW: unprepared =
// ritual-only); a PREPARED wizard ritual keeps paying its slot unless the popup explicitly
// opts into "Cast as Ritual" (spell.ritualCast, FT-068 popup-payment pattern).
export function isWizardRitualAdeptSpell(playerStats, spellName, spellLevel) {
  if (!playerStats || playerStats.rules !== '2024' || playerStats.class?.name !== 'Wizard') return false;
  const entry = (playerStats.spellAbilities?.spells || []).find(s => s.name === spellName);
  if (!entry || entry.ritual !== true) return false;
  return Number(spellLevel ?? entry.level) === Number(entry.level);
}

function isSpellbookUnprepared(playerStats, spellName) {
  const entry = (playerStats.spellAbilities?.spells || []).find(s => s.name === spellName);
  return !!entry && entry.prepared !== 'Prepared' && entry.prepared !== 'Always';
}

function isRitualAdeptAutoCast(playerStats, spellName, spellLevel) {
  return isWizardRitualAdeptSpell(playerStats, spellName, spellLevel) && isSpellbookUnprepared(playerStats, spellName);
}

// CLA-299: every ritual resolution logs (CLA-234 ability_use template, spellPreparationService
// consumeFreeCast) — cast as a Ritual, read from the spellbook, +10 minutes, no slot spent.
function consumeRitualAdeptCast(spell, playerName, campaignName) {
  addEntry(campaignName, {
    type: 'ability_use',
    characterName: playerName,
    abilityName: 'Ritual Casting',
    spellName: spell.name,
    note: `Ritual Adept: cast ${spell.name} as a Ritual — read from your spellbook, +10 minutes casting time, no spell slot consumed.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
}

// War God's Blessing free-cast spell names — disk law: 2024 classes.json Cleric
// War Domain row automation.spell (the oracle fixture pins the byte sequence
// ["Shield of Faith","Spiritual Weapon"]). Single source of truth for the
// FREE_CAST_CHECKS #9 authorization check and the isWarGodsBlessingSpell reader
// (the two literal arrays were duplicates before this fold).
// DESIGN LAW + WGB EXCEPTION — owner ruling 2026-12-15 (session-10 packet; PP23/PP24
// stamps in test-maintain-backlog.md): the free-cast AUTHORIZATION gates in this file
// are case-exact membership BY INTENTIONAL DESIGN — pinned by
// spellPreparationService.mysticArcanum.test.js (#1457 exact-case membership),
// spellPreparationService.shadowArts.test.js ("a lowercase cast is NOT a grant"), and
// spellPreparationService.cla138-fey-reinforcements.test.js ("exact bytes"). The WGB
// fold below (WGB_FREE_CAST_SPELLS + spellNameIn at the #9 auth check and the
// isWarGodsBlessingSpell reader) is a SPECIFIC EXCEPTION driven by a state-correction
// exploit — NOT a fold-everything license: these two names carry NO disk-field
// dependency (the bare-row invariant can't protect them), and the harm was a skipped
// state-correction — a drifted 'Spiritual Weapon' skipped the SoF cleanup in
// consumeSpellResource, so the player kept BOTH buffs (player advantage). KEEP-SPLIT —
// do NOT "converge" the adjacent faces onto spellNameIn without an owner ruling: the
// Mantle of Majesty 'Command' check below is composite DESIGN-EXACT (folding would swap
// an honest refusal for a misleading phantom commit); the phantasmal
// freeCastSpells.includes stamp face (applyPhantasmalStamp) and the 'Summon Beast' face
// inside stampPhantasmalCast are NOT-REACHABLE, blocked upstream by the case-exact
// authorization gate.
const WGB_FREE_CAST_SPELLS = ['Shield of Faith', 'Spiritual Weapon'];

// fixpass#61-census triage (adjacent case-strict list — ⚠ item): #1385 family
// idiom (massHealSpellFactory.js:32-38 — fold case on BOTH sides; the
// constants stay disk-canonical PascalCase). Case-drift admission is real at
// the gate layer (tryGateSpell lowercases for the gate-map lookup) and
// character rows/pending preserve the RAW casing, so a strict membership test
// on the WGB faces would silently drop the WGB rules for an admitted casing.
function spellNameIn(list, spellName) {
  const needle = String(spellName || '').toLowerCase();
  return list.some(name => name.toLowerCase() === needle);
}

// Checks consulted in order by isFreeCastAuthorized. Each returns true (authorized),
// false (explicit deny — stop scanning), or undefined (not applicable — keep scanning).
// Break/continue points are rule-significant: the scan order is preserved exactly.
const FREE_CAST_CHECKS = [
  ({ playerName, spellName, campaignName }) => runtimeSelectionFreeCast(playerName, spellName, campaignName) || undefined,

  // CLA-234: Path of the Wild Heart ritual-only grants (Nature Speaker → Commune with
  // Nature; Animal Speaker → Beast Sense / Speak with Animals). Spell entries are stamped
  // _ritualOnly by spellCalc2024; the feature text carries no once-per-day limit, so the
  // ritual cast is always authorized and never consumes a spell slot.
  // CLA-356: Telekinetic Master (Psi Warrior lv18) — "Always have Telekinesis prepared.
  // Cast without spell slot." Unlimited slotless free cast (no uses limit in the feature
  // text), so it is always authorized and never consumes a spell slot (CLA-234 pattern).
  ({ spellName, playerStats }) => {
    const spellEntry = playerStats?.spellAbilities?.spells?.find(s => s.name === spellName);
    return spellEntry?._ritualOnly || spellEntry?._telekineticMasterFreeCast || undefined;
  },

  ({ playerName, spellName, spellLevel, campaignName }) => masteryOrSavantFreeCast(playerName, spellName, spellLevel, campaignName) || undefined,

  // CLA-231 arcanum — tri-state: a known arcanum decides the cast (free or spent).
  ({ playerName, spellName, spellLevel, playerStats, campaignName }) => arcanumFreeCast(playerName, spellName, spellLevel, playerStats, campaignName),

  // CLA-299: Ritual Adept (2024 Wizard lv1) — an UNPREPARED Ritual-tagged spell in your
  // spellbook is ritual-only: it casts as a Ritual (+10 minutes, read from the book),
  // unlimited, and NEVER consumes a spell slot (CLA-234 _ritualOnly pattern). Prepared
  // wizard rituals fall through — their slot payment stays byte-identical — unless the
  // popup ticks "Cast as Ritual" (spell.ritualCast, handled at the payment seam).
  ({ spellName, spellLevel, playerStats }) => isRitualAdeptAutoCast(playerStats, spellName, spellLevel) || undefined,

  // CLA-252: Phantasmal Creatures — one free cast PER SPELL per Long Rest.
  (ctx) => perSpellFreeCastAvailable(
    findAutomationPassive(ctx.playerStats, 'phantasmal_creatures'), ctx.playerName, ctx.spellName, 'Phantasmal_Creatures', ctx) || undefined,

  // CLA-308: Shadow Arts (2024 Warrior of Shadow lv3) — slotless free casts of the
  // major's spell list (Darkness, Darkvision, Pass Without Trace, Silence), one free
  // cast PER SPELL per Long Rest. No spell slot is ever consulted for these — they are
  // always cast "without expending spell slots" and Wisdom (stamped by spellCalc2024)
  // is the ability.
  (ctx) => perSpellFreeCastAvailable(
    findAutomationPassive(ctx.playerStats, 'shadow_arts'), ctx.playerName, ctx.spellName, 'Shadow_Arts', ctx) || undefined,

  // S293: race-grant free-cast channel — species lineages/legacies and 5e race
  // traits with book-stated free-cast usage limits (Drow Faerie Fire/Darkness
  // 1/LR, Forest Gnome Speak with Animals PB/LR, Earth Genasi Pass Without
  // Trace 1/LR, ...). The spec resolves off the disk grant faces (2024
  // automation.options `levelNSpellFreeCast` / 5e traits' `spells` free_cast
  // rows); the per-spell latch (CLA-308 key shape) gates the free-cast leg. A
  // spent latch falls through to slot payment (no narrowing — the book still
  // allows casting with a slot), and the slotless-host unpaid commit is
  // refused at the paying seams (SP-005 family completion).
  (ctx) => raceGrantFreeCastAvailable(ctx) || undefined,

  (ctx) => scanFreeCastEntries(ctx.playerStats?.automation?.actions || [], ctx),

  ({ playerName, spellName, campaignName }) => activeBuffFreeCast(playerName, spellName, '_War_Gods_Blessing_active',
    (active) => active && spellNameIn(WGB_FREE_CAST_SPELLS, spellName), campaignName) || undefined,

  (ctx) => scanFreeCastEntries(ctx.playerStats?.automation?.bonusActions || [], ctx),

  ({ playerName, spellName, campaignName }) => activeBuffFreeCast(playerName, spellName, 'activeBuffs',
    (active) => (Array.isArray(active) ? active : []).some(b => b.name === 'Mantle of Majesty') && spellName === 'Command', campaignName) || undefined,

  (ctx) => scanFreeCastEntries(ctx.playerStats?.automation?.specialActions || [], ctx),

  ({ playerName, spellName, campaignName }) => auraOfVitalityFreeCast(playerName, spellName, campaignName) || undefined,

  ({ playerName, spellName, campaignName }) => concentrationRecastFreeCast(playerName, spellName, campaignName) || undefined,
];

function isFreeCastAuthorized(playerName, spellName, spellLevel, playerStats, campaignName) {
  const ctx = { playerName, spellName, spellLevel, playerStats, campaignName };
  for (const check of FREE_CAST_CHECKS) {
    const decision = check(ctx);
    if (decision !== undefined) return decision;
  }
  return false;
}

// fix#341(a) (#337S row, was ':1056 isFreeCast = freeCastAuthorized'): payment
// authority is the INTERSECTION — the caller's flag AND a live re-query of the
// authorized lists. Every production caller computes freeCastAuthorized live via
// isFreeCastAuthorized just before prepareSpellCast (useSpellMetamagicGates.js:373,
// useMetamagicHandler.js:50/:120, useCustomHandlers.js:20/:52/:83/:306,
// useComplexSpellHandlers.js:133/:214/:247, useTwoStageHandlers.js:125,
// useActionSpellMetamagic.js:154/:180/:255, useConfirmableFlow.js:131,
// MassSuggestionModal.jsx:20, CreatureTargetPopups.jsx:91), and the validator scans
// the authorized lists — runtime selections (:279), disk-stamped
// _ritualOnly/_telekineticMasterFreeCast rows (:288), mastery/savants (:293),
// arcanums (:296), Ritual Adept (:303), per-spell passives (:306/:314), the
// automation actions/bonusActions/specialActions entries (:317/:322/:327) and
// buff-flag lanes (:319/:324/:329/:331) — re-reading the SAME store + playerStats
// the caller's gate read, so a backed cast stays byte-stable. A flagged-free spell
// NO list authorizes is a refuted flag: LOUD (no-fallbacks law) and CONSUMED
// NORMALLY — fail-safe toward consumption, never toward free-casting.
function resolveFreeCastPayment({ spell, freeCastAuthorized, playerName, playerStats, effectiveSpellLevel, campaignName }) {
  const listAuthorized = isFreeCastAuthorized(playerName, spell.name, effectiveSpellLevel, playerStats, campaignName);
  if (freeCastAuthorized === true && !listAuthorized) {
    console.error('[spellPreparationService] freeCastAuthorized flag REFUTED by the authorized lists — consuming normally (a flag cannot pay for a spell no list grants):', { playerName, spellName: spell.name, spellLevel: effectiveSpellLevel });
  }
  return freeCastAuthorized === true && listAuthorized;
}

// Per-spell free-cast grants consumed on cast (CLA-252 phantasmal_creatures,
// CLA-308 Shadow Arts) — same counter shape (one free cast PER SPELL per Long Rest),
// different ability-name fallback and log note.
const PER_SPELL_CAST_GRANTS = {
  Phantasmal_Creatures: {
    fallbackAbilityName: 'Phantasmal Creatures',
    buildNote: (spellName, remaining) => `Phantasmal Creatures free cast of ${spellName} — spectral, half HP, no spell slot consumed. ${remaining} free cast${remaining === 1 ? '' : 's'} of ${spellName} remaining until your next Long Rest.`,
  },
  Shadow_Arts: {
    fallbackAbilityName: 'Shadow Arts',
    buildNote: (spellName) => `Shadow Arts free cast of ${spellName} — no spell slot consumed. ${spellName} is spent until your next Long Rest.`,
  },
};

function consumePerSpellFreeCastCounter(passive, playerName, spellName, keyPrefix, campaignName) {
  if (!passive || !(passive.freeCastSpells || []).includes(spellName)) return;
  const freeCastCountKey = `_${keyPrefix}_${spellName.replace(/\s+/g, '_')}_freeCastCount`;
  const usesMax = passive.usesMax ?? 1;
  const stored = getRuntimeValue(playerName, freeCastCountKey, campaignName);
  const count = stored != null ? Number(stored) : usesMax;
  if (count <= 0) return;
  setRuntimeValue(playerName, freeCastCountKey, count - 1, campaignName);
  const grant = PER_SPELL_CAST_GRANTS[keyPrefix];
  addEntry(campaignName, {
    type: 'ability_use',
    characterName: playerName,
    abilityName: passive.name || grant.fallbackAbilityName,
    spellName: spellName,
    note: grant.buildNote(spellName, count - 1),
    timestamp: Date.now(),
  }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
}

function restorePerSpellFreeCastCounter(passive, playerName, spellName, keyPrefix, campaignName) {
  if (!passive || !(passive.freeCastSpells || []).includes(spellName)) return;
  const freeCastCountKey = `_${keyPrefix}_${spellName.replace(/\s+/g, '_')}_freeCastCount`;
  const usesMax = passive.usesMax ?? 1;
  const stored = getRuntimeValue(playerName, freeCastCountKey, campaignName);
  if (stored != null && Number(stored) < usesMax) {
    setRuntimeValue(playerName, freeCastCountKey, Number(stored) + 1, campaignName);
  }
}

// S293: the race-grant consume leg — the CLA-308 consumePerSpellFreeCastCounter
// shape against the disk-resolved specs: a matching spec whose latch still holds
// uses decrements + writes ONE ability_use row (the file's slotless-free logging
// idiom, the Favored Enemy remaining-count note shape). A spent latch is a
// ZERO-WRITE no-op — the cast was authorized by another channel (a fresh free
// cast of the same spell, e.g. Shadow Arts) or it is a paid cast; an enforcement
// row only stamps when a race free cast actually consumed.
function consumeRaceGrantFreeCastCounter(playerStats, playerName, spellName, campaignName) {
  for (const spec of collectRaceGrantFreeCastSpecs(playerStats, campaignName)) {
    if (spec.spellName !== spellName) continue;
    const maxUses = raceFreeCastMaxUses(spec.spec, playerStats);
    if (maxUses == null) return; // the loud refusal already fired — never write a fabricated latch
    const latchKey = raceFreeCastLatchKey(spec.featureName, spellName);
    const stored = getRuntimeValue(playerName, latchKey, campaignName);
    const count = stored != null ? Number(stored) : maxUses;
    if (count <= 0) return; // spent — no-op
    setRuntimeValue(playerName, latchKey, count - 1, campaignName);
    const remaining = count - 1;
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerName,
      abilityName: spec.featureName,
      spellName: spellName,
      note: `${spec.featureName} free cast of ${spellName} — no spell slot consumed. ${remaining} free cast${remaining === 1 ? '' : 's'} of ${spellName} remaining until your next Long Rest.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
    return;
  }
}

// S293: the race-grant restore leg — roll the per-spell latch back on a
// cancelled/skipped cast (the restorePerSpellFreeCastCounter shape: refund ONLY
// a consumed stamp, capped at the disk grant; fresh/absent writes nothing).
function restoreRaceGrantFreeCastCounter(playerStats, playerName, spellName, campaignName) {
  for (const spec of collectRaceGrantFreeCastSpecs(playerStats, campaignName)) {
    if (spec.spellName !== spellName) continue;
    const maxUses = raceFreeCastMaxUses(spec.spec, playerStats);
    if (maxUses == null) return;
    const latchKey = raceFreeCastLatchKey(spec.featureName, spellName);
    const stored = getRuntimeValue(playerName, latchKey, campaignName);
    if (stored != null && Number(stored) < maxUses) {
      setRuntimeValue(playerName, latchKey, Number(stored) + 1, campaignName);
    }
    return;
  }
}

// Shared scan for consume/restore of the feature-keyed free-cast counter. `ops`
// decides the new counter value per branch: shared counters get (count, max),
// per-spell-tracking counters get (entry, stored, usesMax). null = leave unchanged.
const FREE_CAST_CONSUME_OPS = {
  shared: (count) => (count > 0 ? count - 1 : null),
  perSpell: (entry, stored, usesMax) => {
    const count = stored != null ? Number(stored) : usesMax;
    return count > 0 ? count - 1 : null;
  },
  // FT-070: log the slotless per-spell cast with its feature name (consume only).
  logPerSpell: (entry, playerName, spellName, campaignName) => {
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerName,
      abilityName: entry.name,
      spellName: spellName,
      note: `${entry.name} free cast of ${spellName} — no spell slot consumed. ${spellName} is spent this way until your next Long Rest.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
  },
};

const FREE_CAST_RESTORE_OPS = {
  shared: (count, max) => (count < max ? count + 1 : null),
  perSpell: (entry, stored, usesMax) => (stored != null && Number(stored) < usesMax ? Number(stored) + 1 : null),
  logPerSpell: null,
};

// Shared feature-keyed counter branch. Returns 'break' when the counter was
// consumed, 'next' when a parsed feature level didn't match, or 'fallthrough'
// when the entry should be checked against the per-spell branches below.
function adjustSharedUsesCounter({ entry, playerName, spellName, spellLevel, campaignName, ops }) {
  const featureLevel = parseFeatureSpellLevel(entry);
  const spellMatches = (featureLevel !== null && featureLevel === spellLevel) ||
    (featureLevel === null && entrySpells(entry).includes(spellName));
  if (spellMatches) {
    const freeCastCountKey = featureFreeCastKey(entry);
    const next = ops.shared(featureFreeCastCount(playerName, freeCastCountKey, entry.usesMax, campaignName), entry.usesMax);
    if (next !== null) setRuntimeValue(playerName, freeCastCountKey, next, campaignName);
    return 'break';
  }
  return featureLevel !== null ? 'next' : 'fallthrough';
}

// FT-070: per-spell free-cast counters (see isFreeCastAuthorized scan). Consume the
// cast spell's own counter and log the slotless cast with its feature name.
function adjustPerSpellCounter(entry, playerName, spellName, campaignName, ops) {
  if (!entry.perSpellTracking) return false;
  const freeCastCountKey = `_${entry.name.replace(/\s+/g, '_')}_${spellName.replace(/\s+/g, '_')}_freeCastCount`;
  const usesMax = entry.usesMax ?? entry.uses ?? 1;
  const stored = getRuntimeValue(playerName, freeCastCountKey, campaignName);
  const next = ops.perSpell(entry, stored, usesMax);
  if (next !== null) {
    setRuntimeValue(playerName, freeCastCountKey, next, campaignName);
    if (ops.logPerSpell) ops.logPerSpell(entry, playerName, spellName, campaignName);
  }
  return true;
}

function adjustRechargeCounter(entry, playerName, spellName, campaignName, ops) {
  if (!(entry.uses != null && entry.recharge && !entry.uses_expression)) return false;
  const freeCastCountKey = featureFreeCastKey(entry);
  const next = ops.shared(featureFreeCastCount(playerName, freeCastCountKey, entry.uses, campaignName), entry.uses);
  if (next !== null) setRuntimeValue(playerName, freeCastCountKey, next, campaignName);
  return true;
}

// Consumes the feature-keyed free-cast counter for the first matching automation entry
// (free_spell/fey_reinforcements/misty_wanderer/dragon_companion). Mirrors the scan
// order in isFreeCastAuthorized/checkFreeCastEntry — break points are rule-significant.
function adjustActionFreeCastCounters({ allActions, playerName, spellName, spellLevel, campaignName, ops }) {
  for (const entry of allActions) {
    if (!isFreeCastEntryType(entry)) continue;
    if (entry.uses_expression && entry.usesMax) {
      const outcome = adjustSharedUsesCounter({ entry, playerName, spellName, spellLevel, campaignName, ops });
      if (outcome === 'break') break;
      if (outcome === 'next') continue;
    }

    if (!entrySpells(entry).includes(spellName)) continue;

    if (adjustPerSpellCounter(entry, playerName, spellName, campaignName, ops)) break;
    if (adjustRechargeCounter(entry, playerName, spellName, campaignName, ops)) break;
  }
}

function consumeActionFreeCastCounters(allActions, playerName, spellName, spellLevel, campaignName) {
  adjustActionFreeCastCounters({ allActions, playerName, spellName, spellLevel, campaignName, ops: FREE_CAST_CONSUME_OPS });
}

// CLA-388: Wild Companion (Druid lv2, 2024) — consume the PAID grant on cast so the
// shared `_Wild_Companion_freeCast` array is no longer unlimited (Bewitching Magic
// consume-shared-array precedent). Log the slotless cast as a summons row; the FEY
// familiar is log-recorded (no familiar combatant entity architecture exists app-wide).
function consumeWildCompanionGrant(allActions, playerName, spellName, campaignName) {
  const wildCompanionGrant = allActions.some(e =>
    e.type === 'free_spell' && e.resourceCost === 'wild_companion' &&
    (Array.isArray(e.spell) ? e.spell : [e.spell]).includes(spellName));
  if (!wildCompanionGrant) return;
  const wildCompanionFreeCast = getRuntimeValue(playerName, '_Wild_Companion_freeCast', campaignName);
  if (Array.isArray(wildCompanionFreeCast) && wildCompanionFreeCast.includes(spellName)) {
    setRuntimeValue(playerName, '_Wild_Companion_freeCast', null, campaignName);
    addEntry(campaignName, {
      type: 'summons',
      characterName: playerName,
      summonName: 'Familiar',
      description: `${playerName} casts ${spellName} via Wild Companion — no spell slot consumed, Material components waived. Familiar (FEY) appears; it disappears when you finish a Long Rest.`,
      summonedCreatures: ['Familiar'],
      timestamp: Date.now(),
    }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
  }
}

// Consume the named-feature free-cast flags after the counter scans (order preserved).
function consumeSpecialFreeCastFlags(allActions, playerName, spellName, spellLevel, campaignName) {
  // #1527: consume-side decrement LANDS. The old self-copy re-stamped favoredEnemyUses
  // with the count it just read from the latch (vacuous write-back — consumption never
  // moved the ledger) and its `>= 0` arm even admitted a silent no-op stamp at spent-0.
  // House consume arm mirrors FREE_CAST_CONSUME_OPS.shared (:379 `count > 0 ? count - 1`)
  // with the already-spent half made LOUD: count > 0 writes count - 1; stamping 0 from
  // 1 is lawful spent-zero data (fix#90 family), negative is impossible, and a consume
  // against an already-zero (or NaN) latch refuses loudly with ZERO writes. The
  // favoredEnemyUses ledger is the downstream decrement-after-use reader: useTrackedResource.js:6-8
  // renders it live into the Favored Enemy badge (CharClassFeatures.jsx:583 TrackedResourceInput).
  const favoredEnemyCount = getRuntimeValue(playerName, '_Favored_Enemy_freeCastCount', campaignName);
  if (favoredEnemyCount != null) {
    const newCount = Number(favoredEnemyCount);
    if (newCount > 0) {
      setRuntimeValue(playerName, 'favoredEnemyUses', newCount - 1, campaignName);
      // every-automation-must-log: the ledger stamp rides the file's slotless-free
      // logging idiom (#73 Signature precedent) — ONE ability_use row when the
      // decrement LANDS, never on the loud refusal below. Disk name 'Favored Enemy'
      // (2024 Ranger lv1); the remaining-count + Long-Rest cadence condense the
      // disk law "you regain all expended uses when you finish a Long Rest".
      addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Favored Enemy',
        spellName: spellName,
        note: `Favored Enemy free cast of ${spellName} — no spell slot consumed. ${newCount} free cast${newCount === 1 ? '' : 's'} remaining until your next Long Rest.`,
        timestamp: Date.now(),
      }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
    } else {
      console.error('[spellPreparationService] Favored Enemy free-cast consume refused — latch already spent, no-op consumption (zero writes, negative impossible):', { playerName, favoredEnemyCount, spellName });
    }
  }
  const nrFreeCast = getRuntimeValue(playerName, 'naturalRecoveryFreeCast', campaignName);
  if (nrFreeCast && Array.isArray(nrFreeCast) && nrFreeCast.includes(spellName)) {
    setRuntimeValue(playerName, 'naturalRecoveryFreeCast', null, campaignName);
    setRuntimeValue(playerName, 'naturalRecoveryFreeCastUsed', true, campaignName);
    // every-automation-must-log: the NR grant nulls log their own ability_use row
    // (#73 Signature precedent) — disk name 'Natural Recovery' (2024 Druid major
    // lv6); the note carries the disk law VERBATIM ("You can cast one level 1+
    // prepared spell from Circle Spells without expending a spell slot, once per
    // Long Rest").
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerName,
      abilityName: 'Natural Recovery',
      spellName: spellName,
      note: `Natural Recovery free cast of ${spellName} — no spell slot consumed. You can cast one level 1+ prepared spell from Circle Spells without expending a spell slot, once per Long Rest.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
  }
  if (getRuntimeValue(playerName, '_Bewitching_Magic_freeCast', campaignName) && spellName === 'Misty Step') {
    setRuntimeValue(playerName, '_Bewitching_Magic_freeCast', null, campaignName);
    // every-automation-must-log: the Bewitching latch null logs the free Misty Step
    // (#73 Signature precedent) — disk name 'Bewitching Magic' (2024 Warlock
    // Archfey Patron lv14); the note carries the disk law VERBATIM.
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerName,
      abilityName: 'Bewitching Magic',
      spellName: spellName,
      note: `Bewitching Magic free cast of ${spellName} — no spell slot consumed. Immediately after casting an Enchantment or Illusion spell using an action and a spell slot, cast Misty Step as part of the same action without expending a spell slot.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
  }

  consumeWildCompanionGrant(allActions, playerName, spellName, campaignName);

  // CLA-138: consume the arm-time no-Concentration choice with its free cast
  // (this lane runs only when the free cast actually consumed).
  consumeNoConcentrationChoices(allActions, playerName, spellName, campaignName);

  const sigSpells = getRuntimeValue(playerName, 'SignatureSpells_selection', campaignName);
  if (Array.isArray(sigSpells) && sigSpells.includes(spellName) && spellLevel === 3) {
    const usedKey = `SignatureSpells_${spellName.replace(/\s+/g, '_')}_used`;
    setRuntimeValue(playerName, usedKey, true, campaignName);
    // every-automation-must-log: the once-per-rest stamp rides the file's slotless-free
    // logging idiom (consumeQuickRitual / consumePerSpellFreeCastCounter) — one
    // ability_use row when the latch fires, never on a refused (paid-lane) cast.
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerName,
      abilityName: 'Signature Spells',
      spellName: spellName,
      note: `Signature Spells free cast of ${spellName} at level 3 — no spell slot consumed. You can't cast ${spellName} in this way again until you finish a Short or Long Rest.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
  }
}

// Full automation entry list (actions/bonusActions/specialActions).
function collectAutomationActions(playerStats) {
  return [
    ...(playerStats?.automation?.actions || []),
    ...(playerStats?.automation?.bonusActions || []),
    ...(playerStats?.automation?.specialActions || []),
  ];
}

// CLA-231: Mystic Arcanum counters are keyed by the spell's own level (6–9).
function isMysticArcanumLevel(spellLevel) {
  return spellLevel >= 6 && spellLevel <= 9;
}

function decrementFreeCastResource({ playerName, spellName, spellLevel, playerStats, campaignName, effectiveSpellLevel }) {
  // CLA-356: Telekinetic Master's Telekinesis is an UNLIMITED slotless free cast
  // ("Cast without spell slot") — nothing to consume. Skip all counter decrements so the
  // row never drains; concentration (not a use counter) is the gate for the bonus attack.
  const telekineticMasterEntry = playerStats?.spellAbilities?.spells?.find(s => s.name === spellName);
  if (telekineticMasterEntry?._telekineticMasterFreeCast) return;

  // CLA-252: phantasmal_creatures lives in passives[] — consume the per-spell free-cast counter.
  consumePerSpellFreeCastCounter(findAutomationPassive(playerStats, 'phantasmal_creatures'), playerName, spellName, 'Phantasmal_Creatures', campaignName);

  // CLA-308: Shadow Arts — consume the per-spell free-cast counter (one per spell
  // per Long Rest) and log the slotless cast with its source and resource note.
  consumePerSpellFreeCastCounter(findAutomationPassive(playerStats, 'shadow_arts'), playerName, spellName, 'Shadow_Arts', campaignName);

  // S293: race-grant free-cast — consume the per-spell latch (1/LR or PB/LR,
  // per the book face) and log the slotless cast with the race feature name.
  consumeRaceGrantFreeCastCounter(playerStats, playerName, spellName, campaignName);

  const arcanums = playerStats?.class?.arcanums || [];
  if (arcanums.includes(spellName) && isMysticArcanumLevel(spellLevel)) {
    // CLA-231: decrement the counter keyed by the cast spell's own level.
    const resourceKey = `mysticArcanumLevel${spellLevel}`;
    const count = Number(getRuntimeValue(playerName, resourceKey, campaignName) ?? 1);
    if (count > 0) {
      setRuntimeValue(playerName, resourceKey, count - 1, campaignName);
      // every-automation-must-log: the arcanum decrement rides the file's slotless-
      // free logging idiom (#73 Signature precedent) — ONE ability_use row when the
      // counter drains, never on the spent-0 no-write face (that face keeps its
      // existing silent shape). Disk name 'Mystic Arcanum' (exact in 5e at every
      // level and 2024 lv11; the 2024 lv13/15/17 rows are level-suffixed variants
      // of the same feature — the service keys off the SPELL level, ruleset-agnostic);
      // the note carries the 2024 disk law verbatim ("You must finish a Long Rest
      // before you can cast it in this way again").
      addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Mystic Arcanum',
        spellName: spellName,
        note: `Mystic Arcanum free cast of ${spellName} at level ${spellLevel} — no spell slot consumed. You must finish a Long Rest before you can cast it in this way again.`,
        timestamp: Date.now(),
      }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
    }
  }

  const allActions = collectAutomationActions(playerStats);
  consumeActionFreeCastCounters(allActions, playerName, spellName, spellLevel, campaignName);
  // CLA-312: the named-flag lane evaluates the Signature once-per-rest stamp at the level
  // ACTUALLY cast (effectiveSpellLevel), NOT the spell's base level. Disk law (2024 Wizard
  // lv20 'Signature Spells'): "cast each of them once at level 3 without expending a spell
  // slot. When you do so, you can't cast them in this way again ... To cast either spell at
  // a higher level, you must expend a spell slot." A free upcast (effective > 3) is not "in
  // this way", so it must never burn the lv3 entitlement stamp. spellLevel (base) still feeds
  // the arcanum + counter lanes above — untouched by this facet.
  consumeSpecialFreeCastFlags(allActions, playerName, spellName, effectiveSpellLevel, campaignName);
}

// Roll back the feature-keyed free-cast counter for the first matching automation entry
// (cancelled/skipped cast). Mirrors consumeActionFreeCastCounters scan order exactly.
function restoreActionFreeCastCounters(allActions, playerName, spellName, spellLevel, campaignName) {
  adjustActionFreeCastCounters({ allActions, playerName, spellName, spellLevel, campaignName, ops: FREE_CAST_RESTORE_OPS });
}

// #1512: cancelled Bewitching free-cast re-arm. consumed-null/absent latch (the real
// store answers null for missing keys) + Bewitching Magic passive owner + Misty Step
// match -> restore the prior armed byte TRUE; explicit false stays disarmed; an intact
// armed latch writes nothing (byte-identical restore).
function restoreBewitchingArm(playerName, spellName, campaignName, playerStats) {
  const bewitchingArmed = getRuntimeValue(playerName, '_Bewitching_Magic_freeCast', campaignName);
  const hasBewitchingFeature = (playerStats?.automation?.passives || []).some(p => p.type === 'bewitching_magic');
  if (spellName === 'Misty Step' && bewitchingArmed == null && hasBewitchingFeature) {
    setRuntimeValue(playerName, '_Bewitching_Magic_freeCast', true, campaignName);
  }
}

// #1512: Signature Spells latch restore. The latch key `SignatureSpells_<Spell>_used`
// carries no level segment, so selection-array membership covers every cancelled cast
// level — the old hardcoded spellLevel === 3 gate left lv5/7/9 cancels permanently
// spent. The truthy-latch guard is the restore-merge face (fix#27/#990 §39): refund
// ONLY a consumed stamp (true); fresh null/false/absent latches write nothing. Disk-law
// lv3 payment stays gated where it is consumed (:512-516) and authorized
// (masteryOrSavantFreeCast).
function restoreSignatureLatch(playerName, spellName, campaignName) {
  const sigSpells = getRuntimeValue(playerName, 'SignatureSpells_selection', campaignName);
  if (Array.isArray(sigSpells) && sigSpells.includes(spellName)) {
    const usedKey = `SignatureSpells_${spellName.replace(/\s+/g, '_')}_used`;
    if (getRuntimeValue(playerName, usedKey, campaignName)) {
      setRuntimeValue(playerName, usedKey, false, campaignName);
    }
  }
}

// Roll back the named-feature free-cast flags after the counter scans (order preserved).
// #1512: playerStats is threaded through (capture-hoist fix#42 family) so the Bewitching
// restore can VERIFY the feature owner before re-arming — never fabricate a latch state
// for a caster who has no Bewitching Magic passive.
// fix#341(b) (#337S row, was ':629-637'): SYMMETRIC-CHANNEL restore (#1520
// arity-symmetry law), capped at the disk grant. The old lane read the LATCH
// '_Favored_Enemy_freeCastCount' and wrote the DIFFERENT key 'favoredEnemyUses'
// at latch+1 UNCAPPED under '>= 0' — repeated cancels minted uses no disk ever
// granted. The LEDGER is the favored-enemy economy channel this lane touches:
// consume stamps it (:510-516, #1527 land-or-loud), TrackedResourceInput
// renders/edits it (CharClassFeatures.jsx:583 via useTrackedResource
// resolveCurrent), and the Long Rest nulls it to re-arm (restRules-constants.js:224;
// the latch twin nulled at restRules-longRest.js:739). Restore now reads AND
// writes that same key; the feature-keyed LATCH refund stays in its symmetric
// adjust twin (restoreActionFreeCastCounters :592-594 mirroring
// consumeActionFreeCastCounters :456-470) — not grown here.
// Disk cap, BY-NAME from public/data/2024/classes.json Ranger lv1 'Favored Enemy':
// RAW "You can cast it twice without expending a spell slot" + automation
// uses_expression:'favored_enemy_min_1' — the value source is the Ranger
// class_levels 'favored_enemy' column (byte ladder lv1-4:2, lv5-8:3, lv9-12:4,
// lv13-16:5, lv17-20:6), resolved with the SAME ceiling the UI input enforces:
// Math.max(1, column) (trackedResources.js:299-300; CharClassFeatures.jsx:583).
// Arms: count < max writes count + 1 (mirrors FREE_CAST_RESTORE_OPS.shared :409
// clamp — at-cap writes NOTHING); a non-finite ledger byte is a LOUD refusal with
// zero writes (no-fallbacks); absent/null ledger (never-consumed or LR re-arm
// byte) writes nothing — the #1512 restore-merge face refunds only consumed stamps.
// Schema-aware favored_enemy corrupt-face predicate (gated.md item 8 twin): a 2024
// Ranger row missing favored_enemy is a CORRUPT row (the disk authors 2-6 on EVERY
// Ranger row); a 5e row's absence is rule-true (the 2014 Favored Enemy grants no
// use-count) and a non-Ranger row legitimately lacks the field — the class scope
// mirrors the token engine's eager-builder discipline (only Ranger rows author it).
function isCorruptRangerFavoredEnemyRow(playerStats, authored) {
  return playerStats?.rules === '2024' && playerStats?.class?.name?.toLowerCase() === 'ranger' && authored == null;
}

function restoreFavoredEnemyLedger(playerName, spellName, campaignName, playerStats) {
  const favoredEnemyLedger = getRuntimeValue(playerName, 'favoredEnemyUses', campaignName);
  if (favoredEnemyLedger != null) {
    const count = Number(favoredEnemyLedger);
    if (!Number.isFinite(count)) {
      console.error('[spellPreparationService] Favored Enemy restore refused — favoredEnemyUses ledger byte is not a finite number (zero writes):', { playerName, favoredEnemyLedger, spellName });
    } else {
      // Schema-aware favored_enemy cap (gated.md item 8 twin): the 2024 disk
      // authors favored_enemy on EVERY Ranger row, so an absent face is a
      // CORRUPT row — loud refusal + ZERO writes (a refund against an unknown
      // grant fabricates uses; the write-lane twin of the token engine's null
      // refusal + this block's own NaN-ledger loud arm). The 5e disk authors
      // zero rows (the 2014 Favored Enemy grants no use-count) — a rule-true
      // absence rides the honest min-1 floor SILENTLY (KEEP-WITH-EVIDENCE,
      // byte-identical to the pre-fix `|| 0` face). The loud face is
      // Ranger-scoped: only Ranger rows author the field, and this lane runs
      // for EVERY cancelled cast (the token engine's eager-builder scoping).
      const authored = (playerStats?.class?.class_levels || []).find(cl => cl.level === playerStats?.level)?.favored_enemy;
      if (isCorruptRangerFavoredEnemyRow(playerStats, authored)) {
        console.error('[spellPreparationService] Favored Enemy restore refused — Ranger favored_enemy is missing (the 2024 disk authors it on every Ranger row; zero writes):', { playerName, spellName });
      } else {
        const favoredEnemyMax = Math.max(1, authored || 0);
        if (count < favoredEnemyMax) {
          setRuntimeValue(playerName, 'favoredEnemyUses', count + 1, campaignName);
        }
      }
    }
  }
}

function restoreSpecialFreeCastFlags(playerName, spellName, spellLevel, campaignName, playerStats) {
  restoreFavoredEnemyLedger(playerName, spellName, campaignName, playerStats);
  const nrFreeCast = getRuntimeValue(playerName, 'naturalRecoveryFreeCast', campaignName);
  if (nrFreeCast && Array.isArray(nrFreeCast) && nrFreeCast.includes(spellName)) {
    setRuntimeValue(playerName, 'naturalRecoveryFreeCast', null, campaignName);
    setRuntimeValue(playerName, 'naturalRecoveryFreeCastUsed', false, campaignName);
  }
  // #1512: restore the PRIOR armed byte (true), never re-run the consume-side null-write.
  // The old truthy-mirror of :502-504 (a) nulled a still-armed latch on cancel-before-
  // consume (useConfirmableFlow.rollbackSpellSlot fires without a prior consume) and
  // (b) fell through inert once consume had nulled it — a cancelled free-cast could never
  // re-arm the feature.
  restoreBewitchingArm(playerName, spellName, campaignName, playerStats);

  // #1512: LEVEL-FREE restore, see restoreSignatureLatch.
  restoreSignatureLatch(playerName, spellName, campaignName);
}

function incrementFreeCastResource(playerName, spellName, spellLevel, playerStats, campaignName) {
  // CLA-252: rollback half of the per-spell Phantasmal Creatures free-cast counter.
  restorePerSpellFreeCastCounter(findAutomationPassive(playerStats, 'phantasmal_creatures'), playerName, spellName, 'Phantasmal_Creatures', campaignName);

  // CLA-308: Shadow Arts — roll back the per-spell free-cast counter (one per spell
  // per Long Rest) when a cast is cancelled/skipped.
  restorePerSpellFreeCastCounter(findAutomationPassive(playerStats, 'shadow_arts'), playerName, spellName, 'Shadow_Arts', campaignName);

  // S293: race-grant free-cast — roll back the per-spell latch when a cast is
  // cancelled/skipped.
  restoreRaceGrantFreeCastCounter(playerStats, playerName, spellName, campaignName);

  const arcanums = playerStats?.class?.arcanums || [];
  if (arcanums.includes(spellName) && isMysticArcanumLevel(spellLevel)) {
    // CLA-231: increment the counter keyed by the spell's own level.
    const resourceKey = `mysticArcanumLevel${spellLevel}`;
    const count = Number(getRuntimeValue(playerName, resourceKey, campaignName) ?? 1);
    if (count < 1) {
      setRuntimeValue(playerName, resourceKey, count + 1, campaignName);
    }
  }

  const allActions = collectAutomationActions(playerStats);
  restoreActionFreeCastCounters(allActions, playerName, spellName, spellLevel, campaignName);
  restoreSpecialFreeCastFlags(playerName, spellName, spellLevel, campaignName, playerStats);
}

function cleanupBuffsByName(casterName, buffName, campaignName) {
  const cs = getCombatSummary(campaignName);
  if (!cs || !cs.creatures) return;
  for (const creature of cs.creatures) {
    const buffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName) || [];
    if (!Array.isArray(buffs)) continue;
    const filtered = buffs.filter(b => b.name !== buffName);
    if (filtered.length !== buffs.length) {
      setRuntimeValue(creature.name, 'activeBuffs', filtered, campaignName);
    }
  }
}

function getWarlockSlotLevel(playerName, playerStats, minLevel, campaignName) {
  const isWarlock = playerStats.class?.name === 'Warlock';
  if (!isWarlock) return null;
  for (let lv = minLevel; lv <= 9; lv++) {
    const key = `spell_slots_level_${lv}`;
    const max = (playerStats.spellAbilities && playerStats.spellAbilities[key]) || 0;
    const current = getRuntimeValue(playerName, key, campaignName);
    const available = current != null ? current : max;
    if (available > 0) return lv;
  }
  return null;
}

// Concentration management for an incoming cast: detect a replaced concentration
// (breaks it + persists), a fresh concentration, or an Eyebite recast.
function isConcentrationTargetDepleted(cs, targetName) {
  if (!targetName) return false;
  const target = cs.creatures.find(c => c.name === targetName);
  if (!target) return true;
  return Number(target.currentHp ?? target.currentHitPoints ?? 1) <= 0;
}

function resolveConcentrationChange(spell, playerName, playerStats, campaignName, isWgbSpell) {
  let shouldSetConcentration = false;
  let oldConcentrationSpell = null;
  let isEyebiteRecast = false;
  let isReMark = false;

  if (!isWgbSpell && spell.concentration && spell.name !== 'Summon Aberration') {
    const cs = getCombatSummary(campaignName);
    if (cs) {
      const creature = cs.creatures.find(c => c.name === playerStats.name);
      if (creature && creature.concentration && creature.concentration.spell !== spell.name) {
        oldConcentrationSpell = creature.concentration.spell;
        breakConcentration(cs, playerName);
        storageService.default.set('combatSummary', cs, campaignName);
        shouldSetConcentration = true;
      } else if (!creature?.concentration) {
        shouldSetConcentration = true;
      } else if (spell.name === 'Eyebite' && creature.concentration.spell === spell.name) {
        isEyebiteRecast = true;
      } else if (spell.name === "Hunter's Mark" && creature.concentration.spell === spell.name
        && isConcentrationTargetDepleted(cs, creature.concentration.target)) {
        // CLA-398/SP-068: Hunter's Mark RAW re-mark — once the marked creature drops to
        // 0 HP, recasting MOVES the same concentration slot to the newly armed target.
        // oldConcentrationSpell stays null so the mark moves (new id + target) without a
        // Concentration-break/purge; a recast against a still-living target is inert here.
        shouldSetConcentration = true;
        isReMark = true;
      }
    }
  }
  return { shouldSetConcentration, oldConcentrationSpell, isEyebiteRecast, isReMark };
}

// Psionic Sorcery payment — SPs cover the spell level, components waived.
// Returns true when the payment was made (metaCtx stamps applied).
function applyPsionicSorceryPayment(spell, playerStats, effectiveSpellLevel, campaignName, metaCtx) {
  // S257 idiom: playerName derives from playerStats.name (the runtime store
  // keys on the character name — the two are the same character at this
  // seam), keeping the signature under the max-params ceiling.
  const playerName = playerStats.name;
  // Absorbing read (S279 census — the S276 SP fleet canon, the
  // getCurrentSorceryPoints(playerName, maxSP) shape): an ABSENT bucket is the
  // legitimate unseeded state (#1317 mid-session add), so the payment defaults
  // to the book-granted pool (the disk class_levels sorcery_points column via
  // getClassFeatures) — never a fabricated 0 that refuses the SP payment and
  // forces a slot until reload.
  const maxSP = getClassFeatures(playerStats)?.maxSorceryPoints || 0;
  const currentSP = Number(getRuntimeValue(playerName, 'sorceryPoints', campaignName) ?? maxSP);
  // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
  // run2#360 precedent): a non-numeric sorceryPoints bucket coerces to NaN
  // through Number(), and `NaN < effectiveSpellLevel` is FALSE — the payment
  // gate below would PASS and the spend would write NaN−level into
  // sorceryPoints. The default leg is provably finite (the book-granted maxSP
  // pool — getClassFeatures `|| 0`), so non-finite can ONLY be a corrupt
  // stored bucket. Refuse the payment loudly (return false — this leg's own
  // refusal: the caster pays the slot instead), ZERO writes, no log row.
  // Finiteness, not typeof.
  if (!Number.isFinite(currentSP)) {
    console.error('[spellPreparationService] Refusing Psionic Sorcery payment — stored sorceryPoints is not a finite number:', playerName)
    return false;
  }
  if (currentSP < effectiveSpellLevel) return false;
  setRuntimeValue(playerName, 'sorceryPoints', currentSP - effectiveSpellLevel, campaignName);
  metaCtx.psionicSorcery = 'sorceryPoints';
  metaCtx.psionicCost = effectiveSpellLevel;
  metaCtx._psionicUsed = true;
  addEntry(campaignName, {
    type: 'psionic_sorcery',
    characterName: playerName,
    spellName: spell.name,
    spellLevel: effectiveSpellLevel,
    sorceryPointsSpent: effectiveSpellLevel,
    componentsWaived: ['V', 'S'],
    note: 'Cast without Verbal or Somatic components. No Material components unless consumed or have cost.',
    timestamp: Date.now(),
  });
  return true;
}

function consumeUpcastSlot(spell, playerName, playerStats, effectiveSpellLevel, campaignName) {
  const slotKey = `spell_slots_level_${effectiveSpellLevel}`;
  const currentSlots = getRuntimeValue(playerName, slotKey, campaignName);
  const maxSlots = (playerStats.spellAbilities && playerStats.spellAbilities[slotKey]) || 0;
  const availableSlots = currentSlots != null ? currentSlots : maxSlots;
  if (availableSlots <= 0) return false;
  setRuntimeValue(playerName, slotKey, availableSlots - 1, campaignName);
  return true;
}

// FT-068: Ritual Master Quick Ritual — consume the once-per-Long-Rest slotless cast.
// #1309 no-timers adjudication: the latch stamps the boolean constant true — the same
// long-rest-domain shape as naturalRecoveryFreeCastUsed (:522) — never a Date.now()
// token. Both readers gate on presence only (isQuickRitualGrant :923 `== null`,
// SpellDetailPopup.jsx:301 `!!`); no clock byte ever enters the decision.
function consumeQuickRitual(spell, playerName, campaignName) {
  setRuntimeValue(playerName, '_Ritual_Master_quickRitualUsed', true, campaignName);
  addEntry(campaignName, {
    type: 'ability_use',
    characterName: playerName,
    abilityName: 'Ritual Master (Quick Ritual)',
    spellName: spell.name,
    note: `Quick Ritual: cast ${spell.name} using its regular casting time — no spell slot consumed. You can't use Quick Ritual again until you finish a Long Rest.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
}

// CLA-312: the EFFECTIVE cast level rides alongside the spell's base level so the
// named-flag consume lane can evaluate once-per-rest entitlements at the level ACTUALLY
// cast — a free upcast must never burn a base-level entitlement it did not use.
function consumeFreeCast(spell, playerName, playerStats, campaignName, effectiveSpellLevel) {
  decrementFreeCastResource({ playerName, spellName: spell.name, spellLevel: spell.level, playerStats, campaignName, effectiveSpellLevel });
  // Aura of Vitality (2024, "once per turn"): the round-scoped latch stamp moved
  // to the claim seam in prepareSpellCast (claimAuraOfVitalityFreeRecastLatch) —
  // it must be server-adjudicated BEFORE the cast commits, so this consume lane
  // stamps nothing.
  // CLA-234: record ritual casts (Nature Speaker / Animal Speaker) explicitly —
  // cast as a Ritual, no spell slot consumed.
  if (spell._ritualOnly) {
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerName,
      abilityName: spell._ritualFeature || 'Ritual Casting',
      spellName: spell.name,
      note: `Cast ${spell.name} as a Ritual — no spell slot consumed.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
  } else if (spell.ritualCast === true && isWizardRitualAdeptSpell(playerStats, spell.name, spell.level)) {
    // CLA-299: Wizard Ritual Adept ritual cast over another free-cast lane
    // (popup-ticked "Cast as Ritual", including the unprepared auto face).
    consumeRitualAdeptCast(spell, playerName, campaignName);
  } else if (isRitualAdeptAutoCast(playerStats, spell.name, spell.level)) {
    // CLA-299: authorized by the FREE_CAST_CHECKS ritual channel without a popup flag
    // (non-popup lanes recompute authorization) — the resolution still logs the ritual.
    consumeRitualAdeptCast(spell, playerName, campaignName);
  }
}

function consumeBaseSlot(spell, playerName, playerStats, isWarlock, campaignName) {
  const baseSlotKey = `spell_slots_level_${spell.level}`;
  let availableSlots = getRuntimeValue(playerName, baseSlotKey, campaignName);
  const maxSlots = (playerStats.spellAbilities && playerStats.spellAbilities[baseSlotKey]) || 0;
  availableSlots = availableSlots != null ? availableSlots : maxSlots;

  if (isWarlock && availableSlots <= 0) {
    const warlockSlotLevel = getWarlockSlotLevel(playerName, playerStats, spell.level, campaignName);
    if (warlockSlotLevel === null) return false;
    const slotKey = `spell_slots_level_${warlockSlotLevel}`;
    const currentSlots = getRuntimeValue(playerName, slotKey, campaignName);
    const slotMax = (playerStats.spellAbilities && playerStats.spellAbilities[slotKey]) || 0;
    const warlockAvailable = currentSlots != null ? currentSlots : slotMax;
    if (warlockAvailable > 0) {
      setRuntimeValue(playerName, slotKey, warlockAvailable - 1, campaignName);
      return true;
    }
    return false;
  }
  if (availableSlots > 0) {
    setRuntimeValue(playerName, baseSlotKey, availableSlots - 1, campaignName);
    return true;
  }
  return false;
}

// Hunter's Mark / Hex concentration buff rows (array-guarded append).
const CONCENTRATION_BUFF_EFFECTS = {
  "Hunter's Mark": 'hunters_mark_concentration',
  'Hex': 'hex_concentration',
};

function trackConcentrationBuff(spellName, playerName, campaignName) {
  const effect = CONCENTRATION_BUFF_EFFECTS[spellName];
  if (!effect) return;
  const existingBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName) || [];
  const buff = { name: spellName, effect, duration: 'concentration' };
  const newBuffs = Array.isArray(existingBuffs) ? [...existingBuffs, buff] : [buff];
  // CLA-398/SP-068: a re-mark re-stamps the same concentration buff — never stack a
  // duplicate row for a spell already tracked.
  if (Array.isArray(existingBuffs) && existingBuffs.some(b => b && b.effect === effect)) return;
  setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);
}

// CLA-252: free (spectral) casts change the school to Illusion and record the summoned
// creature so the summon path halves its HP. Pass campaignName so the list read/write
// targets the live campaign store (missing it silently no-oped later appends).
function stampPhantasmalCast(modifiedSpell, spellName, phantasmalPassive, playerName, campaignName) {
  modifiedSpell.school = 'Illusion';
  modifiedSpell._phantasmalCreatures = true;
  modifiedSpell._phantasmalHalvesHp = !!phantasmalPassive.halvesHp;
  const summonCreatureName = spellName === 'Summon Beast' ? 'Bestial Spirit' : 'Fey Spirit';
  const existingCreatures = getRuntimeValue(playerName, '_phantasmalCreatures_list', campaignName);
  // Copy before mutating: setRuntimeValue short-circuits identical references, so mutating
  // the store array in place would never POST the append.
  const creatureList = Array.isArray(existingCreatures) ? [...existingCreatures] : [];
  if (!creatureList.includes(summonCreatureName)) {
    creatureList.push(summonCreatureName);
    setRuntimeValue(playerName, '_phantasmalCreatures_list', creatureList, campaignName);
  }
}

// Resource consumption branch chain — mutually exclusive, order is rule-significant.
// Mutates result.slotConsumed / result.freeCastUsed / result.metaCtx in place.
function consumeSpellResource(spell, result, { isWgbSpell, isEyebiteRecast, isUpcast, isFreeCast, isQuickRitualCast, isWarlock, effectiveSpellLevel, playerName, playerStats, campaignName }) {
  if (isWgbSpell && spellNameIn(['Spiritual Weapon'], spell.name)) {
    cleanupBuffsByName(playerName, 'Shield of Faith', campaignName);
  } else if (isEyebiteRecast) {
    // Recasting Eyebite while already concentrating on it — no slot consumed, no buff updated
  } else if (isUpcast && !isFreeCast && !result.metaCtx._psionicUsed && effectiveSpellLevel !== spell.level) {
    result.slotConsumed = consumeUpcastSlot(spell, playerName, playerStats, effectiveSpellLevel, campaignName);
  } else if (isQuickRitualCast) {
    consumeQuickRitual(spell, playerName, campaignName);
    result.freeCastUsed = true;
    result.metaCtx.quickRitualUsed = true;
  } else if (isFreeCast) {
    consumeFreeCast(spell, playerName, playerStats, campaignName, effectiveSpellLevel);
    result.freeCastUsed = true;
    result.metaCtx.freeCastUsed = true;
  } else if (spell.ritualCast === true && !isUpcast && isWizardRitualAdeptSpell(playerStats, spell.name, spell.level)) {
    // CLA-299: PREPARED wizard spellbook ritual ticked "Cast as Ritual" in the popup —
    // slotless ritual cast (FT-068 Quick Ritual popup-payment pattern). Unchecked casts
    // fall through to the byte-identical slot payment below.
    consumeRitualAdeptCast(spell, playerName, campaignName);
    result.freeCastUsed = true;
    result.metaCtx.ritualCastUsed = true;
  } else if (!result.metaCtx._psionicUsed) {
    result.slotConsumed = consumeBaseSlot(spell, playerName, playerStats, isWarlock, campaignName);
  }
}

// FT-068: Ritual Master Quick Ritual — a prepared ritual spell granted by the feat is
// cast using its regular casting time (the spell never had its casting time changed)
// WITHOUT expending a spell slot, once per Long Rest. Opt-in via spell.quickRitual
// (popup checkbox); consumed here, refused (falls through to normal slot payment) when
// spent, re-armed by restRules-longRest. The latch is presence-gated (boolean true when
// spent, null/undefined fresh) — never a clock: no elapsed-time comparison on this key.
function isQuickRitualGrant(spell, playerStats, playerName, campaignName, isUpcast) {
  const quickRitualHold = (playerStats.automation?.ritualSpells || []).some(f => f.chosenSpells && f.quickRitual);
  const quickRitualUsed = getRuntimeValue(playerName, '_Ritual_Master_quickRitualUsed', campaignName);
  return spell.quickRitual === true && spell._ritualMasterRitual === true && quickRitualHold && quickRitualUsed == null && !isUpcast;
}

// Set new concentration on the combat summary (Hunter's Mark / Hex carry targetName).
function applyNewConcentration(spell, playerName, playerStats, campaignName) {
  const cs = getCombatSummary(campaignName);
  if (!cs) return;
  // SP-103 canonical (shapechangeService.js:19-23 twin): the concentration DC IS the
  // caster's spell-save DC (the cached builder value), never a made-up number.
  // Class A (#2 lane): the retired `?? 10` tail FABRICATED a DC-10 stamp on a corrupt
  // row — validate-first (the applyPsionicSorceryPayment NaN-GATE idiom above:
  // finiteness, not typeof), loud refusal, skip the stamp.
  const concentrationDc = playerStats.spellAbilities?.saveDc;
  if (!Number.isFinite(concentrationDc)) {
    console.error(`[spellPreparationService] ${spell.name}: playerStats.spellAbilities.saveDc is missing or non-finite — refusing to stamp a fabricated concentration DC (corrupt character row):`, playerStats.name);
    return;
  }
  const targetName = (spell.name === "Hunter's Mark" || spell.name === 'Hex')
    ? (cs.creatures.find(c => c.name === playerStats.name)?.targetName || null)
    : null;
  addConcentration(cs, playerName, spell.name, concentrationDc, targetName);
  storageService.default.set('combatSummary', cs, campaignName);
}

// #1514: gate on the DISK row's automation.spellSchools (2024 Great Old One 'Psychic
// Spells' stores lowercase ['enchantment','illusion']) — iterated off the passive, never
// retyped (#1362); both sides lowercased (house idiom reused from applyPsychicComponents,
// spellCastService/execution/index.js:193-197). Missing field -> empty list -> deny.
function psychicDamageSchoolQualifies(psychicPassive, spell) {
  const schools = Array.isArray(psychicPassive?.spellSchools) ? psychicPassive.spellSchools : [];
  const spellSchool = String(spell.school || '').toLowerCase();
  return schools.some(s => String(s).toLowerCase() === spellSchool);
}

// Psychic damage-type override and Spell Breaker bonus-action Dispel Magic stamp.
function applyWarlockSpellBreakerStamps(modifiedSpell, spell, playerStats, usePsychicDamage) {
  const psychicPassive = playerStats.automation?.passives?.find(p => p.type === 'psychic_spells');
  const hasSpellBreaker = playerStats.automation?.passives?.some(p => p.type === 'spell_breaker');
  const hasDamage = !!spell.damage;
  // #1514: school-gated — before this fix ANY damaging Warlock spell stamped
  // _psychicSpellsOverride regardless of school.
  const canChangeDamageType = playerStats.class?.name === 'Warlock' && !!psychicPassive && hasDamage && psychicDamageSchoolQualifies(psychicPassive, spell);
  const isDispelMagicAsBonusAction = hasSpellBreaker && spell.name === 'Dispel Magic';

  if (canChangeDamageType && usePsychicDamage) {
    modifiedSpell._psychicSpellsOverride = true;
  }
  // CLA-399 sweep: 2024 spells.json stores 'Action' — normalize before comparing.
  if (isDispelMagicAsBonusAction && normalizeCastingTime(modifiedSpell.casting_time) === '1 action') {
    modifiedSpell.casting_time = '1 bonus action';
  }
}

// CLA-252 phantasmal (spectral) free-cast stamping.
function applyPhantasmalStamp({ modifiedSpell, spell, playerStats, freeCastAuthorized, playerName, campaignName }) {
  const phantasmalPassive = playerStats.automation?.passives?.find(p => p.type === 'phantasmal_creatures');
  if (phantasmalPassive && freeCastAuthorized && (phantasmalPassive.freeCastSpells || []).includes(spell.name)) {
    stampPhantasmalCast(modifiedSpell, spell.name, phantasmalPassive, playerName, campaignName);
  }
}

// Psychic damage-type override, Spell Breaker bonus-action Dispel Magic, and
// CLA-252 phantasmal (spectral) free-cast stamping on the modified spell.
function stampModifiedSpell({ modifiedSpell, spell, playerStats, usePsychicDamage, freeCastAuthorized, playerName, campaignName }) {
  applyWarlockSpellBreakerStamps(modifiedSpell, spell, playerStats, usePsychicDamage);
  applyPhantasmalStamp({ modifiedSpell, spell, playerStats, freeCastAuthorized, playerName, campaignName });
}

// WGB exception face — folded case-exact membership via WGB_FREE_CAST_SPELLS; see the
// design-law/exception block above the const.
function isWarGodsBlessingSpell(playerName, spellName, campaignName) {
  const isWgbActive = getRuntimeValue(playerName, '_War_Gods_Blessing_active', campaignName);
  return !!(isWgbActive && spellNameIn(WGB_FREE_CAST_SPELLS, spellName));
}

// Concentration tracking applied after slot consumption: new concentration, Hunter's
// Mark / Hex buff tracking, and Eyebite's concentration buff stamp.
function applyConcentrationTracking({ spell, shouldSetConcentration, oldConcentrationSpell, isReMark, playerName, playerStats, campaignName }) {
  if (oldConcentrationSpell) {
    cleanupConcentrationEffects(playerName, oldConcentrationSpell, campaignName);
  }
  if (!shouldSetConcentration) return;

  applyNewConcentration(spell, playerName, playerStats, campaignName);
  trackConcentrationBuff(spell.name, playerName, campaignName);

  if (isReMark) {
    const newTarget = spell.name === "Hunter's Mark"
      ? (getCombatSummary(campaignName)?.creatures.find(c => c.name === playerName)?.targetName || null)
      : null;
    addEntry(campaignName, {
      type: 'automation',
      automationType: 'hunters_mark_remarked',
      characterName: playerName,
      spellName: spell.name,
      targetName: newTarget,
      description: `Concentration moved — ${spell.name} re-marked on ${newTarget || 'a new creature'}.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[spellPreparationService:log-error]', e); });
  }

  if (spell.name === 'Eyebite') {
    const existingBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName) || [];
    setRuntimeValue(playerName, 'activeBuffs', [...existingBuffs, { name: 'Eyebite', effect: 'eyebite_concentration', duration: 'concentration' }], campaignName);
  }
}

// S313: the level the AUTHORIZED race-grant free instance resolves at — the
// book-stated cast level when the covering grant names one (PHB 2014 p.42
// Tiefling Infernal Legacy: hellish rebuke "as a 2nd-level spell", cast_level:
// 2 on the disk row), the selected level otherwise. Hoisted out of
// prepareSpellCast to hold its complexity ceiling (§45 idiom). The lift RIDES
// the file's existing upcast machinery: the resolved level feeds the SAME
// {level, baseLevel} modifiedSpell stamp an upcast uses, and the execution hub
// reads the stamped level (resolveCastDamage → spell.level) — never a parallel
// level system. The authorization re-query at the caller ran at the SELECTED
// level (the CLA-312 gate is byte-identical, and the grant's own level gates
// the free leg inside findAuthorizedRaceGrantSpec); a face WITHOUT the
// qualification resolves at the spell's own level exactly as S293 landed it
// (the resolver returns null).
function resolveRaceGrantFreeCastLevel(spell, { isFreeCast, effectiveSpellLevel, playerName, playerStats, campaignName }) {
  if (!isFreeCast) return effectiveSpellLevel;
  const stamped = raceGrantFreeCastCastLevel({ playerName, spellName: spell.name, spellLevel: effectiveSpellLevel, playerStats, campaignName });
  if (stamped == null) return effectiveSpellLevel;
  if (stamped < spell.level) {
    // A cast level below the spell's own level is a contradictory disk face —
    // the spell's level is the only legal resolution. Refuse the stamp LOUD
    // (no-fallback law: never silently resolve below the row).
    console.error(`[spellPreparationService] race-grant free-cast cast level ${stamped} is below "${spell.name}"'s own level ${spell.level} — contradictory disk face; refusing the stamp and resolving at the spell's own level:`, { playerName, spellName: spell.name });
    return spell.level;
  }
  return stamped;
}

export async function prepareSpellCast(spell, metaCtx, { playerName, playerStats, campaignName, isUpcast, upcastLevel, usePsionicPayment, usePsychicDamage, freeCastAuthorized }) {
  const result = {
    modifiedSpell: { ...spell },
    metaCtx: { ...metaCtx },
    slotConsumed: false,
    freeCastUsed: false,
  };

  const isCantrip = spell.level === 0;
  const isWarlock = playerStats.class?.name === 'Warlock';
  const isPsionic = isPsionicSpell(playerStats, spell.name);
  const hasPsionic = hasPsionicSorcery(playerStats);

  if (isCantrip) {
    const modifiedSpell = { ...spell, baseLevel: 0 };
    result.modifiedSpell = modifiedSpell;
    return result;
  }

  const effectiveSpellLevel = isUpcast && upcastLevel ? upcastLevel : spell.level;

  // Concentration management
  const isWgbSpell = isWarGodsBlessingSpell(playerName, spell.name, campaignName);

  // fix#341(a): payment authority is the INTERSECTION of the caller's flag and the
  // authorized lists — full byte-evidence comment lives on resolveFreeCastPayment
  // (:600). A refuted flag is LOUD and pays normally; never fail toward free-casting.
  // The cross-client AoV latch claim (see claimFreeCastLatchIfNeeded) is awaited
  // here, BEFORE the heal commits — a lost same-round claim demotes to the paid lane.
  const isFreeCast = await claimFreeCastLatchIfNeeded(spell,
    resolveFreeCastPayment({ spell, freeCastAuthorized, playerName, playerStats, effectiveSpellLevel, campaignName }),
    playerName, campaignName);

  // S313: the book-stated cast level of the authorized race-grant free instance
  // (hoisted helper — full rationale on resolveRaceGrantFreeCastLevel).
  const resolvedSpellLevel = resolveRaceGrantFreeCastLevel(spell,
    { isFreeCast, effectiveSpellLevel, playerName, playerStats, campaignName });

  // CLA-138: arm-time "Skip Concentration" choice on a free-cast feature
  // (Fey Reinforcements → Summon Fey) — honored only on the free cast itself
  // (fix#341(a): gated on the intersection, not the raw flag).
  const featureDropsConcentration = isFreeCast && noConcentrationChoicePending(playerStats, spell.name, playerName, campaignName);

  const concentration = resolveConcentrationChange(spell, playerName, playerStats, campaignName, isWgbSpell);
  const shouldSetConcentration = concentration.shouldSetConcentration && !featureDropsConcentration;
  const oldConcentrationSpell = concentration.oldConcentrationSpell;
  const isEyebiteRecast = concentration.isEyebiteRecast;
  const isReMark = concentration.isReMark;

  result.metaCtx.oldConcentrationSpell = oldConcentrationSpell;
  result.metaCtx.shouldSetConcentration = shouldSetConcentration;

  // Psionic Sorcery payment (isFreeCast derived above at the intersection seam, fix#341(a))
  if (isPsionic && hasPsionic && !isFreeCast && usePsionicPayment) {
    applyPsionicSorceryPayment(spell, playerStats, effectiveSpellLevel, campaignName, result.metaCtx);
  }

  const isQuickRitualCast = isQuickRitualGrant(spell, playerStats, playerName, campaignName, isUpcast);

  consumeSpellResource(spell, result, { isWgbSpell, isEyebiteRecast, isUpcast, isFreeCast, isQuickRitualCast, isWarlock, effectiveSpellLevel: resolvedSpellLevel, playerName, playerStats, campaignName });

  applyConcentrationTracking({ spell, shouldSetConcentration, oldConcentrationSpell, isReMark, playerName, playerStats, campaignName });

  // Build modified spell — the S313-stamped resolved level rides the SAME
  // {level, baseLevel} upcast shape (a free instance with a book-stated cast
  // level is indistinguishable downstream from an upcast at that level).
  const modifiedSpell = resolvedSpellLevel !== spell.level
    ? { ...spell, level: resolvedSpellLevel, baseLevel: spell.level }
    : { ...spell };

  // CLA-138: the free cast carries the arm-time no-Concentration option onward —
  // the summon lane (summonSpiritHandler) reads the stamp and skips the caster
  // concentration + 1-hour clock in favor of a 1-minute expiry.
  if (featureDropsConcentration) {
    modifiedSpell.concentration = false;
    modifiedSpell.duration = '1 minute';
    modifiedSpell._noConcentrationChoice = true;
  }

  stampModifiedSpell({ modifiedSpell, spell, playerStats, usePsychicDamage, freeCastAuthorized, playerName, campaignName });

  result.modifiedSpell = modifiedSpell;
  // SP-005: carry the payment outcome onto metaCtx so downstream modal/perform
  // handlers (summon lane) can enforce a refuse when a leveled slot cast could not
  // pay — the popup advisory is UI-only, so the handler seam needs the truth too.
  result.metaCtx.slotConsumed = result.slotConsumed;
  result.metaCtx.freeCastUsed = result.freeCastUsed;
  return result;
}

export { isFreeCastAuthorized, incrementFreeCastResource, spentPerSpellFreeCastFeature, perSpellFreeCastLatchKey };
