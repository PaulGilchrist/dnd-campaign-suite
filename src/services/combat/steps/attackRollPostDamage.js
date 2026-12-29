import { rollExpression, rollExpressionDoubled } from '../../dice/diceRoller.js';
import { getCombatContext, getTargetFromAttacker } from '../../rules/combat/damageUtils.js';
import { getCurrentCombatRound, loadCombatSummary } from '../../../encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { applyDamageToTarget } from '../../rules/combat/applyDamage.js';
import { addEntry } from '../../ui/logService.js';
import { collectWeaponMastery } from '../../combat/automation/automationService.js';
import { featureModules } from './features/index.js';
import { shieldBash } from './features/shieldBash.js';
import { applyMasteryEffect } from '../../automation/handlers/combat/weaponMasteryHandler.js';
import { isWithinRange } from '../../rules/combat/rangeCheck.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { resolveElementalStrikesOffer } from '../../automation/handlers/combat/elementalStrikesHandler.js';
import { addCondition } from '../../combat/conditions/conditionSaveService.js';
import { checkOncePerTurn, markOncePerTurn } from '../../automation/common/oncePerTurn.js';

const CLEAVE_LATCH_KEY = '_Cleave_UsedRound';

function logCleaveBlocked(ctx, targetName) {
  addEntry(ctx.campaignName, {
    type: 'automation blocked',
    characterName: ctx.playerStats.name,
    abilityName: 'Cleave',
    description: `Cleave already used this turn — extra attack refused (cleave_refused once_per_turn).`,
    targetName: targetName || null,
  }).catch((e) => { console.error('[attackRollPostDamage:log-error]', e); });
}

// fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX WAVE BATCH D: the canonical
// { round, activeCreature } latch read, ONE per file shared by this file's two
// dynamic-key once-per-round lanes (the damage-type modifier + the unarmed
// rider — the preferred shape over two inline copies; the Batch A reader idiom,
// assassinate.js:14 / crusher.js:13). Null leg = provably finite 0 and
// getCurrentCombatRound never returns 0, so the unset baseline stays byte-
// identical; a non-record face has no .round and a record's .round can be
// NaN/'abc' — both resolve NON-FINITE for the callers' Number.isFinite gate.
// Finiteness, not typeof.
function readLatchRound(storedLatch) {
  return Number(storedLatch == null ? 0 : storedLatch.round);
}

export function buildFeatureRidersStep() {
  return {
    name: 'featureRiders',
    subscribe: 'celestial:applied',
    emit: 'riders:applied',
    condition: () => true,
    handler: async (ctx) => {
      let data = { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])] };
      for (const feat of featureModules) {
        if (feat.condition(ctx)) {
          const result = await feat.handler(ctx, data);
          if (!result) continue;
          if (result.modal) return result;
          if (result.popup) return result;
          if (result.data) data = result.data;
          if (result.sideEffects) await result.sideEffects();
        }
      }
      return { data };
    },
  };
}

const DAMAGE_TYPE_BREAK = Symbol('damage-type-break');

async function applyDamageTypeModifiers(ctx, ps, dmgMods) {
  for (const mod of dmgMods) {
    const key = `_${mod.name.replace(/\s+/g, '_')}_usedRound`;
    const round = getCurrentCombatRound(ctx.campaignName);
    // W11(a) single-shape read: the canonical { round, activeCreature } record.
    if (mod.oncePerTurn) {
      const storedLatch = getRuntimeValue(ps.name, key, ctx.campaignName);
      const latchRound = readLatchRound(storedLatch);
      // Validate-first guard (fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX
      // WAVE BATCH D, the damageReductionHandler:165-182 #361 fail-open LATCH
      // mirror): a corrupt stored latch resolves to a non-finite round (a non-
      // record face has no .round; a record's .round can be NaN/'abc'), and the
      // former `?.round === round` FAILED OPEN — the damage-type modifier re-
      // applied in the same round (a DECISION leak, not a NaN write — the stamp
      // side writes a finite round). FAIL CLOSED: loud console.error + this
      // lane's continue skip, ZERO writes (no token consume/clear, no modal, no
      // latch stamp), no refusal-log row (developer guard — a corrupt store is
      // NOT an already-used row). Finiteness, not typeof.
      if (!Number.isFinite(latchRound)) {
        console.error(`[attackRollPostDamage] Refusing damage-type modifier "${mod.name}" — stored round latch is not a finite number:`, ps.name, key);
        continue;
      }
      if (latchRound === round) continue;
    }
    const stored = getRuntimeValue(ps.name, 'empoweredStrikesDamageType', ctx.campaignName);
    if (stored) { ctx.attack.damageType = stored; setRuntimeValue(ps.name, 'empoweredStrikesDamageType', null, ctx.campaignName); return DAMAGE_TYPE_BREAK; }
    if (mod.options?.length > 0) {
      return await resolveDamageTypeModifierChoice(ctx, mod, ps);
    }
  }
  return undefined;
}

async function resolveDamageTypeModifierChoice(ctx, mod, ps) {
  const normalOption = mod.options.find(o => o.name !== 'Force');
  const forceOption = mod.options.find(o => o.name === 'Force');

  const cs = await getCombatContext(ctx.campaignName);
  const target = cs ? getTargetFromAttacker(cs, ps.name) : null;

  if (target && normalOption && forceOption) {
    const lower = normalOption.damageType.toLowerCase();
    const isImmune = target.immunities?.some(i => i.toLowerCase() === lower);
    const isResisted = target.resistances?.some(r => r.toLowerCase() === lower);

    if (isImmune || isResisted) {
      // fixpass#648 (site E — dead-assignment removal, #628 site-6 verdict class):
      // the former function-scope `let chosenType = normalOption?.damageType ||
      // ctx.attack.damageType` was DEAD — chosenType is read ONLY after the
      // overwrite below (the non-immune fall-through return never reads it).
      // Removed; the declaration now lives with its single reader.
      const chosenType = forceOption.damageType;
      ctx.attack.damageType = chosenType;
      const reason = isImmune ? 'immune to' : 'resists';
      addEntry(ctx.campaignName, {
        type: 'ability_use',
        characterName: ps.name,
        abilityName: mod.name,
        description: `${mod.name} — auto-selected ${chosenType} damage (${target.name} ${reason} ${normalOption.damageType})`,
        targetName: target.name,
      }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });

      ctx.attack.damageType = chosenType;
      return {
        data: { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])] },
        popup: `<b>${mod.name}</b><br/>${target.name} ${reason} ${normalOption.damageType} — using <b>${chosenType}</b>`,
      };
    }
  }

  return {
    data: { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])], _damageTypeModifier: mod },
    modal: { type: 'damageTypeChoice', props: { title: `${mod.name} — Damage Type`, types: mod.options.map(o => o.name) } },
  };
}

// fixpass#1167 (S97 — Class E dead-code DELETE at the 100%-sure bar): the
// `_selectedOption` stored-selection lane (face C) is DELETED — BORN DEAD.
// Census evidence: the `_selectedOption` runtime key had ZERO production
// writers in ANY revision — whole-repo grep (src/ + server/ + public/) finds
// only this step's own read/clear + test seeds, and `git log --all -S
// '_selectedOption'` shows the birth commit cd26759cd (2026-06-15) introduced
// the read/clear only; no writer ever existed. The live production flow routes
// the unarmed-rider choice through the MODAL lane — face D
// (handleEnhancedUnarmedChoice in useModalHandlers.js) applies the choice and
// stamps the `_usedRound` once-per-turn latch; it never writes `_selectedOption`.
// The stored branch's adjudicated contracts (W6(a) replacement, #389 CLA-016
// token-resolve + anti-wedge selection consume, owner ruling 2026-12-19 [10]
// crit-doubles, #1159 validate-first label gate) are ALL carried by the live
// modal lane's own pins (useModalHandlers-damage.test.js) — zero coverage lost.
// The orphaned face-C copy of #1159's per-file `unarmedOptionDamageLabel`
// resolver + the `markCritDoubledGroups` / `resolveDiceExpression` imports moved
// out with the lane. The modal-pause branch below (#391 rider-carry) is the
// SURVIVING face-C path.

async function resolveUnarmedRiderOption(rider) {
  if (rider.options?.length > 0) {
    // fixpass#391: the pause must CARRY the rider row — actionPipeline.js:55
    // spreads result.data onto the pause snapshot and applyPauseState copies
    // _attackRider onto pendingDamage, so the modal click routes to
    // handleEnhancedUnarmedChoice (InlineChoiceModals.jsx:159) instead of
    // falling through to handleGenericDamageTypeChoice, whose
    // `${formula} + ${bonusExpr}` composition reads weapon-hit-bonus payload
    // fields this pause lacks (the '+ undefined'/NaN face). Sibling idiom:
    // resolveDamageTypeModifierChoice's data: { ..., _damageTypeModifier }.
    return {
      data: { _attackRider: rider },
      modal: { type: 'damageTypeChoice', props: { title: `${rider.name} — Enhanced Unarmed Strike`, types: rider.options.map(o => o.name) } },
    };
  }
  return null;
}

export function buildDamageTypeModifiersStep() {
  return {
    name: 'damageTypeModifiers',
    subscribe: 'riders:applied',
    emit: 'dmg_type:modified',
    condition: (ctx) => ctx.attack?.weaponType === 'unarmed' && !!ctx.playerStats.automation?.passives,
    handler: async (ctx) => {
      const damage = { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])] };
      const ps = ctx.playerStats;

      const dmgMods = ps.automation.passives.filter(a => a.type === 'damage_type_modifier' && a.trigger === 'unarmed_strike_hit');
      const modsOutcome = await applyDamageTypeModifiers(ctx, ps, dmgMods);
      if (modsOutcome && modsOutcome !== DAMAGE_TYPE_BREAK) return modsOutcome;
      // B3 (fixpass#1137): a stored Empowered-Strikes type applied above OWNS this hit's
      // damage type — the Elemental Strikes face below must not re-override it, so it is
      // gated on this flag.
      const damageTypeAlreadyApplied = modsOutcome === DAMAGE_TYPE_BREAK;

      const riders = ps.automation.passives.filter(a => a.type === 'attack_rider' && a.trigger === 'unarmed_strike_hit' && a.chooseOne && a.options?.length > 0);
      for (const rider of riders) {
        const key = `_${rider.name.replace(/\s+/g, '_')}_usedRound`;
        const round = getCurrentCombatRound(ctx.campaignName);
        // W11(a) single-shape read (converged with the Empowered arm above and
        // the modal writers — owner ruling 2026-12-19): the canonical
        // { round, activeCreature } record — readLatchRound's null leg keeps the
        // absent baseline byte-identical, and the finiteness gate below closes
        // the former fail-open leg (same gate comparison as the W11(a) read
        // above): an absent or corrupt store used to read undefined, which
        // never matches a round number, so the gate answered "not used" and the
        // rider re-applied in the same round.
        if (rider.oncePerTurn) {
          const storedLatch = getRuntimeValue(ps.name, key, ctx.campaignName);
          const latchRound = readLatchRound(storedLatch);
          // Validate-first guard (fixpass#849 census F5/F6 — ROUND-LATCH FAMILY
          // FIX WAVE BATCH D, the damageReductionHandler:165-182 #361 fail-open
          // LATCH mirror): a corrupt stored latch resolves to a non-finite
          // round (a non-record face has no .round; a record's .round can be
          // NaN/'abc'), and the former `?.round === round` FAILED OPEN — the
          // rider re-applied with the round left unspent. FAIL CLOSED: loud
          // console.error + this lane's continue skip, ZERO writes (no selection
          // consume/clear, no modal, no latch stamp), no refusal-log row
          // (developer guard — a corrupt store is NOT an already-used row).
          // Finiteness, not typeof.
          if (!Number.isFinite(latchRound)) {
            console.error(`[attackRollPostDamage] Refusing unarmed rider "${rider.name}" — stored round latch is not a finite number:`, ps.name, key);
            continue;
          }
          if (latchRound === round) continue;
        }
        const outcome = await resolveUnarmedRiderOption(rider);
        if (outcome) return outcome;
      }

      // B3 (fixpass#1137) — Elemental Attunement ELEMENTAL STRIKES: while the
      // attunement is active, an Unarmed Strike hit offers the per-strike elemental
      // damage-type choice (PHB 2024 pp.106-107). Fires ONLY on a clean hit (no
      // Empowered-Strikes type applied above; a rider/empowered MODAL pause already
      // returned before this point) — the additive EA face never shadows an existing
      // face, and for every non-EA character the flag gate inside
      // resolveElementalStrikesChoice is false, so this is a zero-behavior-change
      // addition to the lane.
      if (!damageTypeAlreadyApplied) {
        const eaOutcome = await resolveElementalStrikesChoice(ctx, ps, damage);
        if (eaOutcome) return eaOutcome;
      }

      return { data: { ...damage } };
    },
  };
}

// B3 (fixpass#1137) + S288 (fixpass — Flurry of Blows EA per-strike extension) — the
// Elemental Attunement per-strike damage-type chooser face. The GATE (row + active flag
// + save-contract validation + buildSaveDc) is the shared resolveElementalStrikesOffer
// (elementalStrikesHandler.js) — ONE canonical gate for both this pipeline face and the
// Flurry lane's per-strike chooser face (bonusAttacksHandler.js); the offer is refused
// LOUDLY inside the shared gate (corrupt contract / non-finite DC — the strike lands at
// its normal damage type, nothing fabricated). This wrapper keeps the pipeline pause
// shape: the offer becomes the damageTypeChoice pause (the synthesis-family modal the
// Empowered-Strikes / unarmed-rider faces already use) carrying an `_elementalStrikes`
// token with the row's OWN save contract precomputed. The modal commit (type swap + the
// shared save-or-move leg) lives in the lane handlers
// (useModalHandlers.handleElementalStrikesChoice / the standalone twin) +
// elementalStrikesHandler.applyElementalStrikesSave.
async function resolveElementalStrikesChoice(ctx, ps, damage) {
  const offer = resolveElementalStrikesOffer(ps, ctx.campaignName);
  if (!offer) return null;
  return {
    data: {
      ...damage,
      _elementalStrikes: {
        featureName: offer.featureName,
        saveType: offer.saveType,
        saveDc: offer.saveDc,
        targetName: ctx.targetName ?? null,
      },
    },
    modal: {
      type: 'damageTypeChoice',
      props: { title: 'Elemental Strikes — Damage Type', types: offer.types },
    },
  };
}

export function buildOverchannelStep() {
  return {
    name: 'overchannel',
    subscribe: 'dmg_type:modified',
    emit: 'damage:ready',
    condition: (ctx) => ctx.overchannelActive && ctx.overchannelUseCount > 1,
    handler: async (ctx) => {
      const dicePerLevel = Math.max(2, ctx.overchannelUseCount);
      const totalDice = dicePerLevel * ctx.overchannelSpellLevel;
      const costFormula = `${totalDice}d12`;
      const r = rollExpression(costFormula);
      if (r) {
        // #52 family (Class-C — the fixpass#897 Contact Patron template, this
        // lane's self-target face): the step hardcoded `characters: null` into
        // the engine's PLAYER branch — findPlayerStatsForTarget (applyDamage.js
        // :1467 → :1360 `characters.find`) TypeErrors on the caster's own player
        // row. Forward the REAL party list — this file's canonical runtime-store
        // read (the :552 poison / :738 stalkers-flurry siblings, WITHOUT their
        // `|| []` fallback) — and refuse loudly if even THAT is absent: the
        // pipeline's null = abort (actionPipeline.js:36, the #1044 fix#69 token)
        // is the EXPLICIT lane stop ({ data: {} } would fire 'damage:ready' and
        // let proceedToDamage land unadjudicated damage), zero writes, no engine
        // call, never a fabricated list or a silent default.
        const characters = getRuntimeValue('characters', 'characters', ctx.campaignName);
        if (!Array.isArray(characters) || characters.length === 0) {
          console.error(`[attackRollPostDamage] Overchannel self-damage REFUSED for ${ctx.playerStats.name} — no character list to resolve the caster's own PLAYER row against (the engine's player branch requires the party list): zero writes, no damage applied, attack chain aborted.`);
          return null;
        }
        const cs = await loadCombatSummary(ctx.campaignName);
        // fixpass#651 (async-propagation trio site 3 — #460/#630 idiom): the engine
        // is ASYNC (applyDamage.js:1286) — un-awaited, `app` was a pending Promise
        // and the log row below ALWAYS stamped finalDamage: undefined (the
        // damage-reduction leg, LogRollEntry.jsx:251, never rendered for
        // overchannel rows). Awaited (the handler was already async), the row
        // stamps the RESOLVED engine value and lands AFTER the engine's own
        // hp_change — the #630 class-level ordering consequence (the engine's
        // self-persist + serialized write queue converge).
        const app = await applyDamageToTarget(cs, ctx.playerStats.name, r.total, ['Necrotic'], { campaignName: ctx.campaignName, characters, ignoreResistance: true, attackerName: ctx.playerStats.name });
        addEntry(ctx.campaignName, { type: 'roll', characterName: ctx.playerStats.name, rollType: 'overchannel-damage', name: 'Overchannel', formula: costFormula, rolls: r.rolls, total: r.total, modifier: r.modifier, damageType: 'Necrotic', targetName: ctx.playerStats.name, finalDamage: app?.finalDamage, note: 'Overchannel self-damage (ignores resistance/immunity)' }).catch((e) => { console.error("[damagePipeline] Error:", e); });
        return { data: {} };
      }
      // #1044-attack-twin no-free-ride (fix#70 recipe mirrored to the attack lane):
      // rollBaseDamage (attackRollDamageCalc.js :85-88) already maximized the base dice
      // upstream and every rider step since has stacked totals onto ctx — a cost-roll
      // null that still returned { data: {} } here fired 'damage:ready' and let
      // proceedToDamage land the maximized bonus with ZERO necrotic self-damage paid
      // (public/data/2024/classes.json Wizard lv14: "take 2d12 Necrotic damage per level
      // of spell slot immediately after casting"). Clean seam to strip: re-roll the BASE
      // formula with the same crit-aware dispatcher rollBaseDamage would have used
      // without overchannel (:88 — overchannel beats crit upstream, so a refused
      // overchannel hands back the crit-doubled base it suppressed, never a plain
      // roll). Loud-reject console.error + playbook §5 refusal log (a skip MUST log).
      // No latch burns — overchannel is neither sorcery-point nor once-per-turn; the
      // escalating overchannelUseCount is owned upstream by computeOverchannel.
      // Base re-roll null (only a mutated ctx.formula can — the maximized roll
      // succeeded upstream) — nothing honest to hand proceedToDamage → fix#69
      // null = abort (actionPipeline.js:36 breaks the chain; { data: {} } would continue it).
      console.error(`[attackRollPostDamage] Overchannel cost roll failed (${costFormula}) — refusing uncosted maximized bonus`);
      const base = ctx.isCrit ? rollExpressionDoubled(ctx.formula) : rollExpression(ctx.formula);
      addEntry(ctx.campaignName, {
        type: 'automation',
        characterName: ctx.playerStats.name,
        automationType: 'overchannel_refused',
        abilityName: 'Overchannel',
        note: 'overchannel_refused',
        reason: `cost roll failed (${costFormula})`,
        description: base
          ? `Overchannel refused (cost roll failed: ${costFormula}) — maximized bonus stripped, attack lands at base dice for ${base.total}. No necrotic self-damage rolled.`
          : `Overchannel refused (cost roll failed: ${costFormula}) and base damage (${ctx.formula}) could not be rolled — attack aborted, no damage applied.`,
        timestamp: Date.now(),
      }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
      if (!base) return null;
      return {
        data: {
          formula: ctx.formula,
          total: base.total,
          rolls: base.rolls,
          modifier: base.modifier,
          overchannelActive: false,
          overchannelRefused: true,
        },
      };
    },
  };
}

// Validate-first guard (charter Class A no-fallback law — the PB-tail family;
// landed precedent reactionDamageHandler.js resolveEnergyRedirectionSaveDc,
// sibling Topple-pair resolvers owner self-adjudication 2026-12-29): the
// retired `playerStats.proficiency || 0` tail FABRICATED a LOWER poison save
// DC on a corrupt/absent proficiency (PB derives from level, +2..+6 — never 0
// or absent), and the `?.bonus ?? 0` tails launder a missing/corrupt DEX/INT
// row to a finite 0 indistinguishable from a rules-true +0 (abilityLookup.js:22
// is the upstream laundering source — per-caller direct row inspection is the
// standing local solution). MAX(DEX, INT) JUDGMENT: BOTH ability faces must be
// REAL (present row + finite bonus) — the dominant face alone does NOT suffice:
// a laundered 0 silently suppresses the true dominant face when it is positive
// (true INT +5 launders to 0 → the max falls to the DEX face), and when BOTH
// true faces are negative the laundered 0 RAISES the max above the honest
// value. Math.max is honest only when both inputs are honest — and a valid
// character always carries all six ability rows, so a missing row is always
// corrupt data, never a rules-true absence. Direct row inspection catches both
// corrupt faces: a missing/absent row coerces Number(undefined) → NaN, a
// corrupt bonus is non-finite. FAILS CLOSED: loud console.error + null — the
// caller refuses BEFORE the save prompt + the poisonedWeaponsActive latch
// clear (zero writes → the latch STAYS armed: the poison is never consumed on
// a corrupt-data refusal), NO refusal-log row (a corrupt row is NOT a
// feature-refusal row — refusalLog.js W13-A data-hole-guard law, console-only).
// Finiteness for the DEX/INT mods (0/negative are rules-true); the +2..+6
// integer census for PB.
function resolvePoisonSaveDc(playerName, playerStats) {
  const dexRow = playerStats.abilities?.find(a => a.name === 'Dexterity');
  const intRow = playerStats.abilities?.find(a => a.name === 'Intelligence');
  const dexBonus = Number(dexRow?.bonus);
  const intBonus = Number(intRow?.bonus);
  const prof = Number(playerStats.proficiency);
  if (!Number.isFinite(dexBonus) || !Number.isFinite(intBonus) || !(Number.isInteger(prof) && prof > 0)) {
    console.error('[attackRollPostDamage] Refusing Poisoned Weapons save DC — Dexterity/Intelligence bonus or proficiency bonus missing/corrupt (corrupt character row; never fabricate):', playerName, { dexterityBonus: dexRow?.bonus, intelligenceBonus: intRow?.bonus, proficiency: playerStats.proficiency });
    return null;
  }
  return 8 + Math.max(dexBonus, intBonus) + prof;
}

function poisonSavePromptData(ctx, lastAttack, targetName, saveDc) {
  return {
    targetName: targetName,
    saveType: 'CON',
    saveDc: saveDc,
    attackerName: ctx.playerStats.name,
    // fixpass#628 (||-face sweep — no-fallback law on display faces, #469
    // absent-face precedent): the old `|| '1d8'` / `|| 'slashing'` /
    // `|| 'Weapon'` literals fabricated prompt-copy legs whenever the
    // lastAttack fields were absent — the pipeline stamps lastAttack.
    // damageFormula from context.autoDamageFormula (weapon attacks never set
    // it, so '1d8+0' fired on EVERY weapon poison prompt) and damageType rides
    // two key names across lastAttack writers (null when neither is authored).
    // The fabrications landed in the save-prompt modal copy (buildSaveStakesLine)
    // AND the durable save_result ledger row (buildSaveResultEntry's truthy
    // gates stamped damageFormula/damageType/sourceName). The honest absent
    // face is null — the save-prompt lane's OWN normalization (buildPromptPayload
    // damageFormula/damageType/sourceName `|| null`) and every consumer
    // (stakes line, outcome row) already handle null gracefully. The
    // `primaryDamage || 0` leg stays: absent raw damage = 0 is the numeric
    // default class (#480 tempHp idiom), not a rule fabrication.
    damageFormula: lastAttack.damageFormula ? `${lastAttack.damageFormula}+${lastAttack.modifier || 0}` : null,
    damageType: lastAttack.damageType || lastAttack.primaryDamageType || null,
    rawDamage: lastAttack.primaryDamage || 0,
    sourceName: lastAttack.attackName || null,
  };
}

async function requestPoisonedWeaponsSave(ctx) {
  const poisonedActive = getRuntimeValue(ctx.playerStats.name, 'poisonedWeaponsActive', ctx.campaignName);
  if (!poisonedActive) return { saveResult: null, saveDc: 0 };
  const lastAttack = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
  if (!lastAttack?.hit) return { saveResult: null, saveDc: 0 };

  const targetName = lastAttack.targetName;
  // Bail ordering (the poisoned-weapon prelude note): the corrupt-row refusal
  // fires BEFORE the save prompt armed below AND the poisonedWeaponsActive
  // latch clear after the save resolves — zero writes, the latch STAYS armed
  // (consuming the poison on a data-error refusal would be
  // fabrication-adjacent). The absent-face shape matches the inactive/miss
  // returns above: the caller (proceedToDamage) reads saveResult only — the
  // attack itself is adjudicated upstream and still hands off.
  const saveDc = resolvePoisonSaveDc(ctx.playerStats.name, ctx.playerStats);
  if (saveDc === null) return { saveResult: null, saveDc: 0 };

  const promptData = poisonSavePromptData(ctx, lastAttack, targetName, saveDc);
  const { promise } = createSaveListener(ctx.campaignName, promptData);

  addEntry(ctx.campaignName, {
    type: 'save_result',
    characterName: ctx.playerStats.name,
    targetName: targetName,
    saveType: 'CON',
    saveDc: saveDc,
    // fixpass#648 (site B — display-literal fabrication, #628 sites 1-3 family):
    // the old `${lastAttack.damageType || 'weapon'}` fabricated a 'weapon' damage
    // type whenever the recorded attack carried none — 'weapon' is not a damage
    // type in this engine. Honest absent face per the landed poisonSavePromptData
    // pattern: the prompt's OWN null-absent damageType (same lastAttack read, two
    // key names across writers) — the type leg reads that same value (single
    // source) and is gated out when absent (the logSaveLapsed optional-copy-leg
    // idiom); the present face is byte-identical.
    description: `Poisoned weapon: ${targetName} must make a DC ${saveDc} CON save or take ${promptData.damageType ? `${promptData.damageType} ` : ''}damage plus 2d8 Poison damage and gain the Poisoned condition until the end of your next turn.`,
    success: null,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });

  const saveResult = await promise;

  setRuntimeValue(ctx.playerStats.name, 'poisonedWeaponsActive', null, ctx.campaignName);

  if (saveResult && !saveResult.success) {
    ctx.autoDamageSecondaryFormula = '2d8';
    ctx.autoDamageSecondaryName = 'Poison';
    ctx.autoDamageSecondaryDamageType = 'Poison';
  }

  return { saveResult, saveDc };
}

function applyPoisonHpDamage(targetName, actualPoisonDamage, isPlayer, creature, campaignName) {
  if (isPlayer) {
    const storedCurrentHp = getRuntimeValue(targetName, 'currentHitPoints');
    const oldHp = Number(storedCurrentHp ?? 0);
    // Validate-first guard (NaN-GATE family idiom, #371 pattern): a corrupt
    // currentHitPoints bucket rides `?? 0` untouched (it only catches null/
    // undefined) into `Math.max(0, oldHp - damage)`, re-stamping NaN on the
    // SAME bucket ('abc' − x is NaN; bounded — no cross-bucket amplification).
    // Single-operand: the `?? 0` default leg is provably finite, so non-finite
    // can ONLY be a corrupt stored bucket. Refuse loudly naming the defect, the
    // leg's own refusal BEFORE any write (no tempHp decrement, no HP write —
    // ZERO writes; poison damage is never silently consumed by a corrupt-faced
    // target), no log row. Finite faces (numeric strings included) are
    // untouched — this checks finiteness, not typeof.
    if (!Number.isFinite(oldHp)) {
      console.error('[attackRollPostDamage] Refusing poison HP damage — stored currentHitPoints bucket is not a finite number:', targetName, storedCurrentHp);
      return;
    }
    const currentTempHp = Number(getRuntimeValue(targetName, 'tempHp', campaignName) || 0);
    let damageAfterTempHp = actualPoisonDamage;
    if (currentTempHp > 0) {
      const absorbed = Math.min(damageAfterTempHp, currentTempHp);
      damageAfterTempHp -= absorbed;
      setRuntimeValue(targetName, 'tempHp', currentTempHp - absorbed, campaignName);
    }
    const newHp = Math.max(0, oldHp - damageAfterTempHp);
    setRuntimeValue(targetName, 'currentHitPoints', newHp, campaignName);
  } else {
    // Absent-entry refusal (fixpass#396 — this leg's CRASH face, a DISTINCT
    // defect class from the #384 non-finite VALUE face guarded below): the
    // lookup is `cs?.creatures?.find(c => c.name === targetName)`
    // (rollAndResolvePoisonDamage) — optional-chained, so an absent name
    // arrives as `creature === undefined` with `isPlayer === false`, and the
    // raw `creature.currentHp` read below USED TO throw a TypeError that
    // actionPipeline's runner (no try/catch, :35) propagated as an unhandled
    // rejection, stalling the mastery tail. The absence paths are real and
    // caller-UNguarded: SP-114 summon vanish (vanishSummonAtZeroHp splices a
    // spell-summoned 0-HP entry off the board inside the MAIN damage lane —
    // proceedWithDamage runs before this indefinite-wait save resolves), GM
    // removal/rename/board-clear during the save prompt's indefinite
    // adjudication, and the free-write change-data lane (combatSummary answers
    // every origin — #384's census's one corrupt source, same lane for an
    // absent row). applyFailedPoisonSaveOutcome guards only `!targetName`;
    // the sibling damage seam (applyDamageToTarget) carries the explicit
    // entry-admission (`if (!creature) return null`), and this lane's own
    // addCondition leg no-ops on absence — the contract checks presence at the
    // damage seam, it never assumes it. Honest shape per the NaN-GATE family:
    // loud refusal naming the defect and the holder, BEFORE any read/write
    // (ZERO writes — an absent entry has nothing to stamp; the dose is never
    // silently consumed), no log row. The caller's claim legs are SUPPRESSED on
    // this face (#396 follow-on 1 — adjudicated): applyFailedPoisonSaveOutcome's
    // absent branch keeps THIS loud refusal as the trace and replaces the claims
    // with one honest row; the corrupt-VALUE faces keep the #377/#384 shape.
    if (!creature) {
      console.error('[attackRollPostDamage] Refusing poison HP damage — combatSummary entry absent for target:', targetName);
      return;
    }
    const storedCurrentHp = creature.currentHp;
    const oldHp = Number(storedCurrentHp ?? 0);
    // Validate-first guard (NaN-GATE family idiom, #377 twin — the MONSTER leg
    // of the SAME function's player leg; holder-combatSummary twin of the
    // hpModifier monster leg's fix#337S stamp): this leg read the combatSummary
    // entry's currentHp RAW (no coercion, no finiteness check), so a non-finite
    // face ('abc'/NaN/Infinity) flowed into `Math.max(0, oldHp - damage)` and
    // re-stamped NaN on the SAME entry. The entry is an IN-MEMORY board row —
    // bounded, no cross-bucket/runtime-store amplification; every in-app writer
    // gates the face (canonical-data bake, parseInt-clamped GM input, finite
    // arithmetic), so the corrupt face is deliverable only through the
    // free-write change-data lane. Single-operand: the `?? 0` default leg is
    // provably finite, so non-finite can ONLY be a corrupt entry face. Refuse
    // loudly naming the defect, the holder and the stored face; the leg's own
    // refusal BEFORE the write (ZERO writes — the entry keeps its corrupt byte,
    // never re-stamped NaN; the poison dose is never silently consumed), no log
    // row. The caller's dose/record/condition legs still run — the #377
    // player-leg trace's refusal shape. Finite faces (numeric strings included)
    // are untouched — this checks finiteness, not typeof.
    if (!Number.isFinite(oldHp)) {
      console.error('[attackRollPostDamage] Refusing poison HP damage — combatSummary currentHp is not a finite number:', targetName, storedCurrentHp);
      return;
    }
    creature.currentHp = Math.max(0, oldHp - actualPoisonDamage);
  }
}

function resolvePoisonTargetDefenses(creature, characters, targetName, isPlayer) {
  const playerComputed = isPlayer
    ? (characters.find(c => (typeof c === 'string' ? c : c.name) === targetName)?.computedStats || characters.find(c => (typeof c === 'string' ? c : c.name) === targetName))
    : null;
  const resistances = isPlayer ? (playerComputed?.resistances || []) : (creature?.resistances || []);
  const immunities = isPlayer ? (playerComputed?.immunities || []) : (creature?.immunities || []);
  return { resistances, immunities };
}

function computePoisonDamageVsDefenses(poisonDamage, resistances, immunities) {
  if (immunities.includes('Poison')) return 0;
  if (resistances.includes('Poison')) return Math.max(0, Math.ceil(poisonDamage / 2));
  return Math.max(0, poisonDamage);
}

async function recordPoisonSecondaryDamage(ctx, actualPoisonDamage) {
  const existing = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
  if (!existing) return;
  existing.secondaryDamage = actualPoisonDamage;
  existing.secondaryDamageType = 'Poison';
  existing.actualDamage = (existing.actualDamage || 0) + actualPoisonDamage;
  await setRuntimeValue('campaign', 'lastAttack', existing, ctx.campaignName);
}

function buildPoisonOutcomeDescription(targetName, saveDc, primaryDmg, primaryType, actualPoisonDamage) {
  const totalDmg = primaryDmg + actualPoisonDamage;
  let desc = `<strong>${targetName}</strong> failed the CON save (DC ${saveDc}).`;
  if (primaryDmg > 0) {
    // fixpass#648 (site A consumer — null-honest type gate): the type leg drops
    // when the attack's damage type is unrecorded; present face byte-identical.
    const typeLeg = primaryType ? ` ${primaryType}` : '';
    desc += `<br/>Took <strong>${primaryDmg}${typeLeg}</strong> + <strong>${actualPoisonDamage} Poison</strong> = <strong>${totalDmg} total damage</strong>.`;
  } else {
    desc += `<br/>Took <strong>${actualPoisonDamage} Poison damage</strong>.`;
  }
  desc += `<br/><br/><em>Condition lasts until the end of your next turn.</em>`;
  return desc;
}

function rollAndResolvePoisonDamage(cs, targetName, campaignName) {
  const rollResult = rollExpression('2d8');
  // run2#2266 no-fallback refusal (no-fallback constitution / #1044 loud-refusal
  // idiom): this site carried `rollResult?.total || 7` — a fabricated default
  // asserting 7 poison damage that was never rolled. Reachability trace: the
  // formula is a hardcoded '2d8' literal and parseExpression always accepts it
  // (sides >= 1, no modifier), so the null face is unreachable in production
  // today — the `|| 7` leg was a dead default. It is still the defect class the
  // no-fallback law forbids: ANY null face (a future data-driven formula, a
  // mutated roller) would convert into a fabricated 7-damage claim — HP write,
  // lastAttack secondary stamp, ability_use row and popup all asserting damage
  // that was never rolled (log honesty: a log row must not claim a falsehood).
  // The falsy-total face went the same way: an honest 0 total (legal for
  // '0d8'-shaped formulas — diceRoller's zero-count dice stay legal) would ALSO
  // have been replaced by 7. Refuse loudly at the roll site and return the
  // abort shape — the caller replaces the claims with ONE honest row
  // (absent-face canon, fixpass#396/#469), zero damage writes.
  if (!rollResult) {
    console.error('[attackRollPostDamage] Refusing poison dose — 2d8 dose roll returned null (no fabricated default):', targetName);
    return null;
  }
  const poisonDamage = rollResult.total;
  const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
  const creature = cs?.creatures?.find(c => c.name === targetName);
  const isPlayer = creature?.type === 'player';
  const { resistances, immunities } = resolvePoisonTargetDefenses(creature, characters, targetName, isPlayer);
  const actualPoisonDamage = computePoisonDamageVsDefenses(poisonDamage, resistances, immunities);
  return { creature, isPlayer, poisonDamage, actualPoisonDamage };
}

async function applyFailedPoisonSaveOutcome(ctx, saveDc) {
  const lastAttack = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
  const targetName = lastAttack?.targetName;
  if (!targetName) return;

  const cs = await loadCombatSummary(ctx.campaignName);
  const poison = rollAndResolvePoisonDamage(cs, targetName, ctx.campaignName);

  // run2#2266 null-roll face — claims SUPPRESSED (absent-face canon, #396
  // follow-on 1): the dose was never rolled, so there is nothing honest to
  // write, stamp, condition or claim. The roll site's loud refusal stays the
  // trace (console.error, zero writes) and ONE honest row replaces the claims.
  // The dose-clear already happened upstream (requestPoisonedWeaponsSave spent
  // the feature when the save resolved) — it is the only write on this face.
  // The corrupt-VALUE faces keep the landed #377/#384 shape untouched.
  if (!poison) {
    addEntry(ctx.campaignName, {
      type: 'ability_use',
      characterName: ctx.playerStats.name,
      abilityName: 'Poisoned Weapons',
      description: `Poison dose on ${targetName} — target failed CON save (DC ${saveDc}) but the 2d8 dose roll failed; poison dose refused — no poison damage dealt, no Poisoned condition applied.`,
      targetName: targetName,
    }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
    return;
  }

  const { creature, isPlayer, actualPoisonDamage } = poison;

  // fixpass#396 follow-on 1 (lane canon, adjudicated at dispatch): the ABSENT
  // face — the caller's CLAIM legs must not claim against a target that is not
  // on the board. The landed #377/#384 refusal shape keeps the caller's legs
  // when the HP-write leg refuses on a CORRUPT-VALUE face because there the
  // arithmetic was meaningful: the target is present, the save was genuinely
  // adjudicated, the dose resolved against the entry's real
  // resistances/immunities, and the condition leg actually applies (the entry
  // exists). The absent face is a different class: the lookup optional-chains
  // to undefined, defenses resolve against empty arrays, the HP-write leg
  // refuses (nothing dealt), and addCondition's own absence handling no-ops
  // (nothing gained) — yet the popup + ability_use row would still claim "took
  // X Poison damage … and gained Poisoned condition," and
  // recordPoisonSecondaryDamage would stamp the dose onto lastAttack: the dose
  // silently consumed into the campaign record — the very thing the refusal
  // shape exists to prevent (the stamp is read by damageRollback's
  // counter-spell heal leg and Superior Hunter's Defense's secondary-type
  // selection). Log-honesty law: a log row must not claim a falsehood.
  // Suppression: applyPoisonHpDamage's own absence fence stays the loud trace
  // (console.error, zero writes) and ONE honest row replaces the claims. The
  // corrupt-VALUE faces keep the landed #377/#384 shape untouched.
  if (!creature) {
    applyPoisonHpDamage(targetName, actualPoisonDamage, isPlayer, creature, ctx.campaignName);
    addEntry(ctx.campaignName, {
      type: 'ability_use',
      characterName: ctx.playerStats.name,
      abilityName: 'Poisoned Weapons',
      description: `Poison dose on ${targetName} — target failed CON save (DC ${saveDc}) but ${targetName} is absent from combatSummary; poison dose refused — no poison damage dealt, no Poisoned condition applied.`,
      targetName: targetName,
    }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
    return;
  }

  if (actualPoisonDamage > 0) {
    applyPoisonHpDamage(targetName, actualPoisonDamage, isPlayer, creature, ctx.campaignName);
    await recordPoisonSecondaryDamage(ctx, actualPoisonDamage);
  }

  const conditionDef = { key: 'poisoned', label: 'Poisoned' };
  addCondition({ combatSummary: cs, creatureName: targetName, conditionDef, dc: saveDc, ability: 'CON', getRuntimeValue, setRuntimeValue, campaignName: ctx.campaignName, playerStats: ctx.playerStats });

  const primaryDmg = lastAttack?.primaryDamage || 0;
  // fixpass#648 (site A — display-literal fabrication, #628 sites 1-3 family):
  // the old `|| 'weapon'` fabricated a 'weapon' damage type on every face where
  // the un-awaited proceedWithDamage handoff had not yet stamped
  // primaryDamageType (the common race face) or the attack carried no type —
  // 'weapon' is not a damage type in this engine. Honest absent face: null via
  // the canonical two-key fold (poisonSavePromptData's own read — damageType
  // rides two key names across lastAttack writers); both consumers (the popup
  // builder + the ability_use row) gate the type leg so null never renders.
  // The `primaryDamage || 0` numeric leg stays (#480 numeric-default class).
  const primaryType = lastAttack?.damageType || lastAttack?.primaryDamageType || null;
  ctx.setPopupHtml?.({
    type: 'automation_info',
    name: 'Poisoned Weapons',
    description: buildPoisonOutcomeDescription(targetName, saveDc, primaryDmg, primaryType, actualPoisonDamage),
  });

  // fixpass#483 (immune-face honesty — the no-fallback law's falsy-conflation
  // class, the significant sibling of #480's `|| 7` fabrication and #469's
  // absent-face suppression): this row carried `took ${actualPoisonDamage ||
  // poisonDamage} Poison damage`. On the IMMUNE face (actualPoisonDamage = 0 —
  // computePoisonDamageVsDefenses returns 0 for a Poison-immune target;
  // immunity is a core mechanic, REACHABLE) `0 || poisonDamage` falls through
  // to the RAW rolled dose: the row claimed a dose the engine never dealt —
  // the HP write and the lastAttack secondary stamp are BOTH gated by
  // `actualPoisonDamage > 0` and SKIP on this face. Log-honesty law: a log row
  // must not claim a falsehood. The normal (damage-dealt) face stays
  // byte-identical (actualPoisonDamage > 0 ⇒ the `||` leg never fired). The
  // zero-actual face now claims what ACTUALLY happened — 0 poison damage,
  // resisted — while still claiming the Poisoned condition, which addCondition
  // DOES apply here (the condition leg is unconditional and the #469 absent
  // fence already returned above). The popup was already honest (it claims
  // actualPoisonDamage, never the raw dose).
  const poisonDamageClaim = actualPoisonDamage > 0
    ? `${actualPoisonDamage} Poison damage`
    : '0 Poison damage — resisted';

  addEntry(ctx.campaignName, {
    type: 'ability_use',
    characterName: ctx.playerStats.name,
    abilityName: 'Poisoned Weapons',
    // fixpass#648 (site A consumer — null-honest type gate, same idiom as the
    // popup builder): the type word drops when the attack's damage type is
    // unrecorded; the numeric claim stays (#480 numeric-default class); present
    // face byte-identical.
    description: `Poison dose triggered on ${targetName} — target failed CON save (DC ${saveDc}), took ${poisonDamageClaim} (plus ${primaryDmg}${primaryType ? ` ${primaryType}` : ''} damage) and gained Poisoned condition.`,
    targetName: targetName,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
}

export function buildProceedToDamageStep() {
  return {
    name: 'proceedToDamage',
    subscribe: 'damage:ready',
    emit: 'damage:applied',
    condition: (ctx) => ctx.formula != null,
    handler: async (ctx) => {
      const { saveResult, saveDc } = await requestPoisonedWeaponsSave(ctx);

      ctx.proceedWithDamage({ attack: ctx.attack, formula: ctx.formula, total: ctx.total, rolls: ctx.rolls, modifier: ctx.modifier, critLabels: ctx.critLabels, pipelineCtx: ctx });

      if (saveResult && !saveResult.success) {
        await applyFailedPoisonSaveOutcome(ctx, saveDc);
      }

      return { data: { _done: true } };
    },
  };
}

// bug-sheet-attack-shield-bash-rider-drops-weapon-damage: the Shield Bash
// rider used to arm its STR save prompt inside the PRE-damage featureRiders
// loop and await it there, so a staged-HIT `Done` committed zero weapon
// damage — the hp_change only landed after the whole save→chooser chain, and
// a prompt Dismiss (never resolved per the savePrompt dismiss doctrine)
// stranded the committed hit forever. The rider now adjudicates HERE, on the
// dedicated post-damage seam: proceedToDamage has already landed the hit's
// own synchronous hp_change row; this step only mounts the push/prone save
// chain and skips cleanly (dismissed prompt, or chooser Skip/Apply → resume)
// without ever holding base damage hostage. A null module result (no
// shield-bash passive) must NOT abort the chain (actionPipeline runner
// breaks on null) — it degrades to { data: {} } like the cleave/tactical
// siblings.
export function buildShieldBashRiderStep() {
  return {
    name: 'shieldBashRider',
    subscribe: 'damage:applied',
    emit: 'bash:resolved',
    condition: shieldBash.condition,
    handler: async (ctx) => {
      const data = { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])] };
      const result = await shieldBash.handler(ctx, data);
      return result || { data: {} };
    },
  };
}

export function buildStalkersFlurryPostDamageStep() {
  return {
    name: 'stalkersFlurryPostDamage',
    subscribe: 'bash:resolved',
    emit: 'cleave:check',
    condition: (ctx) => !!ctx.playerStats.automation?.passives,
    handler: async (ctx) => {
      const secondaryTarget = getRuntimeValue(ctx.playerStats.name, 'pendingSuddenStrikeTarget', ctx.campaignName);
      const pending = getRuntimeValue(ctx.playerStats.name, 'pendingSuddenStrike', ctx.campaignName);
      if (pending && secondaryTarget && ctx.total > 0) {
        ctx.setPopupHtml?.(null);
        ctx.setAttackRiderModal?.(null);
        const cs = await getCombatContext(ctx.campaignName);
        const characters = getRuntimeValue('characters', 'characters', ctx.campaignName) || [];
        applyDamageToTarget(cs, secondaryTarget, ctx.total, [ctx.attack.damageType], { campaignName: ctx.campaignName, characters: characters, ignoreResistance: false, attackerName: ctx.playerStats.name, suppressHpLog: false, ...{ isAutoCrit: ctx.isCrit } });
        await addEntry(ctx.campaignName, {
          type: 'ability_use',
          characterName: ctx.playerStats.name,
          abilityName: "Stalker's Flurry - Sudden Strike",
          description: `Sudden Strike: ${ctx.total} damage to ${secondaryTarget} (same as primary attack).`,
        }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
        setRuntimeValue(ctx.playerStats.name, 'pendingSuddenStrike', null, ctx.campaignName);
        setRuntimeValue(ctx.playerStats.name, 'pendingSuddenStrikeTarget', null, ctx.campaignName);
      }
      return { data: {} };
    },
  };
}

// Ledger #1031 dead-code audit: the former `creature.type === 'player'` branch
// (runtime-store HP lookup) was unreachable — every caller routes through
// cleaveCandidateEligible, which byte-excludes players before this runs.
function resolveCleaveCreatureHp(creature) {
  if (!creature) return { currentHp: 0, maxHp: 0 };
  return { currentHp: creature.currentHp ?? creature.maxHp, maxHp: creature.maxHp };
}

// WM-001: Cleave targets a second creature — never the attacker, never the
// already-hit first target, never an ally (player), never a dead creature.
// Gridless boards cannot gate adjacency (phantom/tokenless targets cannot be
// ranged — playbook §5 lenient); token positions on a map get the RAW 5-ft
// of-first + within-reach gates.
function cleaveCandidateEligible(c, attackerName, firstTargetName) {
  if (!c || c.name === attackerName || c.name === firstTargetName) return false;
  if (c.type === 'player') return false;
  return true;
}

async function collectCleaveSecondTargets(ctx, cs, lastAttack, firstTarget) {
  const attackerName = ctx.playerStats.name;
  const firstTargetName = lastAttack.targetName;
  const hasMapPositions = !!ctx.playerStats?.mapName && !!firstTarget?.position;
  if (!hasMapPositions) {
    return cs.creatures
      .filter(c => cleaveCandidateEligible(c, attackerName, firstTargetName))
      .map(c => ({ ...c, ...resolveCleaveCreatureHp(c) }))
      .filter(c => c.currentHp > 0);
  }
  const reach = 8;
  const secondTargets = [];
  for (const c of cs.creatures) {
    if (!cleaveCandidateEligible(c, attackerName, firstTargetName)) continue;
    const nearFirst = await isWithinRange(firstTarget.name, c.name, 5);
    const nearAttacker = await isWithinRange(attackerName, c.name, reach);
    if (!nearFirst || !nearAttacker) continue;
    const resolved = { ...c, ...resolveCleaveCreatureHp(c) };
    if (!(resolved.currentHp > 0)) continue;
    secondTargets.push(resolved);
  }
  return secondTargets;
}

// Validate-first guard (charter Class A no-fallback law — the PB-tail family;
// CLASS C extension of the adjudicated reactionDamageHandler / Topple-pair
// resolvers to the ATTACK-ROLL face): the retired `ability?.bonus || 0` /
// `ctx.playerStats.proficiency || 0` tails FABRICATED the Cleave second-attack
// bonus on a corrupt character row — a fabricated attack bonus fabricates the
// hit/miss verdict + the roll/log row exactly as a fabricated DC fabricates the
// save verdict. Direct row inspection catches both corrupt faces (a missing/
// corrupt row coerces Number(undefined) → NaN); the `|| 'STR'` name sentinel
// stays — it can only resolve to a row literally named 'STR', whose bonus is
// then inspected directly (same lookup as the byte-identical hook twin
// useCharActionsCleave.js computeCleaveAttackBonus, owned by the sibling lane).
// FAILS CLOSED: loud console.error + null, NO refusal-log row (W13-A
// console-only — a corrupt row is NOT a feature-refusal row). Finiteness for
// the first-ability modifier (0/negative are rules-true); the +2..+6 integer
// census for PB.
function resolveCleaveAttackBonus(ctx) {
  const abilityName = ctx.playerStats?.abilities?.[0]?.name || 'STR';
  const ability = ctx.playerStats?.abilities?.find(a => a.name === abilityName);
  const abilityMod = Number(ability?.bonus);
  const prof = Number(ctx.playerStats?.proficiency);
  if (!Number.isFinite(abilityMod) || !(Number.isInteger(prof) && prof > 0)) {
    console.error('[attackRollPostDamage] Refusing Cleave second attack — first ability modifier or proficiency bonus missing/corrupt (corrupt character row; never fabricate):', ctx.playerStats?.name, { abilityName, abilityBonus: ability?.bonus, proficiency: ctx.playerStats?.proficiency });
    return null;
  }
  return abilityMod + prof;
}

// The attack bonus arrives PRE-VALIDATED from resolveCleaveAttackBonus — the
// caller bails BEFORE the once-per-turn latch on a corrupt row (WM-001 consumes
// on the attack being made; a refused cleave made none), so this roll never
// sees a fabricated bonus and carries no guard of its own.
function rollCleaveAttack(targetAc, attackBonus) {
  const d20Roll = Math.floor(Math.random() * 20) + 1;
  const totalRoll = d20Roll + attackBonus;
  return { d20Roll, attackBonus, totalRoll, hit: totalRoll >= targetAc };
}

function logCleaveAttackRoll(ctx, cleaveTargetName, roll, targetAc) {
  addEntry(ctx.campaignName, {
    type: 'roll',
    characterName: ctx.playerStats.name,
    rollType: 'attack',
    name: `${ctx._cleaveAttackInfo.attackName} (Cleave)`,
    rolls: [roll.d20Roll],
    total: roll.d20Roll,
    bonus: roll.attackBonus,
    bonusDetail: `(+${roll.attackBonus} to hit)`,
    targetName: cleaveTargetName,
    targetAc,
    effectiveAc: targetAc,
    hit: roll.hit,
    isAutoMiss: false,
    isCrit: false,
  }).catch((e) => { console.error('[attackRollPostDamage:log-error]', e); });
}

function resolveCleaveHit(ctx, cleaveTargetName, cleaveFormula, damageResult) {
  const context = {
    targetName: cleaveTargetName,
    damageType: ctx._cleaveAttackInfo.damageType,
    attackerName: ctx.playerStats.name,
  };
  ctx.rollDamage({ name: `${ctx._cleaveAttackInfo.attackName} (Cleave)`, formula: cleaveFormula, total: damageResult.total, rolls: damageResult.rolls, modifier: 0, context: context });
  addEntry(ctx.campaignName, {
    type: 'ability_use',
    characterName: ctx.playerStats.name,
    abilityName: 'Cleave',
    description: `${ctx.playerStats.name} used Cleave on ${ctx._cleaveAttackInfo.attackName} against ${cleaveTargetName}`,
    targetName: cleaveTargetName,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
}

function resolveCleaveMiss(ctx, cleaveTargetName, cleaveFormula) {
  const context = {
    targetName: cleaveTargetName,
    damageType: ctx._cleaveAttackInfo.damageType,
    attackerName: ctx.playerStats.name,
    isAutoMiss: true,
  };
  ctx.rollDamage({ name: `${ctx._cleaveAttackInfo.attackName} (Cleave)`, formula: cleaveFormula, total: 0, rolls: [], modifier: 0, context: context });
  addEntry(ctx.campaignName, {
    type: 'ability_use',
    characterName: ctx.playerStats.name,
    abilityName: 'Cleave',
    description: `${ctx.playerStats.name} used Cleave on ${ctx._cleaveAttackInfo.attackName} against ${cleaveTargetName} — Miss`,
    targetName: cleaveTargetName,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
}

async function consumeCleaveLatch(ctx) {
  const latched = await checkOncePerTurn('Cleave', CLEAVE_LATCH_KEY, ctx.playerStats.name, ctx.campaignName);
  if (latched) {
    logCleaveBlocked(ctx, ctx._cleaveAttackInfo?.lastTargetName);
    ctx.setSecondaryTargetModal?.(null);
    return true;
  }
  await markOncePerTurn('Cleave', CLEAVE_LATCH_KEY, ctx.playerStats, ctx.campaignName);
  return false;
}

async function handleCleaveTargetSelected(ctx, cleaveTargetName) {
  if (!cleaveTargetName || !ctx.rollDamage) return;
  // fixpass#628 (||-face sweep — no-fallback law): the old
  // `ctx._cleaveAttackInfo?.damageFormula || '0'` rolled a fabricated '0'
  // formula whenever the recorded attack carried no damage formula — the
  // pipeline stamps lastAttack.damageFormula from context.autoDamageFormula
  // (weapon attacks never set it), so EVERY weapon cleave rolled the '0'
  // face: a 0-damage cleave claim (roll row formula '0', popup '0 damage')
  // the engine never resolved. Refuse BEFORE the once-per-turn latch — WM-001
  // consumes on the attack being made, and a refused cleave made none
  // (burning the latch would log a false "already used this turn" on the next
  // selection) — and before any roll: loud refusal + ONE honest row (#480
  // absent-face canon), zero damage claims.
  const cleaveFormula = ctx._cleaveAttackInfo?.damageFormula;
  if (!cleaveFormula) {
    console.error('[attackRollPostDamage] Refusing Cleave — the recorded attack carries no damageFormula (no fabricated \'0\' roll):', cleaveTargetName);
    addEntry(ctx.campaignName, {
      type: 'ability_use',
      characterName: ctx.playerStats.name,
      abilityName: 'Cleave',
      description: `Cleave against ${cleaveTargetName} refused — the attack's damage formula is not recorded; no cleave damage rolled, once-per-turn use not consumed.`,
      targetName: cleaveTargetName,
    }).catch((e) => { console.error('[attackRollPostDamage:log-error]', e); });
    ctx.setSecondaryTargetModal?.(null);
    return;
  }
  await resolveCleaveSelection(ctx, cleaveTargetName, cleaveFormula);
}

// Corrupt-row bail (resolveCleaveAttackBonus) sits at the HEAD of this chain:
// BEFORE the once-per-turn latch — the same seam law as the damageFormula
// refusal above (WM-001 consumes on the attack being made; a refused cleave
// made none) — and before ANY roll/log: no fabricated hit/miss, no fabricated
// logCleaveAttackRoll row. The resolver's loud console.error is the whole
// refusal surface (W13-A console-only — a corrupt row is NOT a
// feature-refusal row, so unlike the damageFormula face there is NO log row);
// the modal dismiss matches that refusal so the picker never strands. The
// extract keeps handleCleaveTargetSelected a pure guard face (complexity
// ceiling — the post-guard chain is a pure relocation, zero behavior drift).
async function resolveCleaveSelection(ctx, cleaveTargetName, cleaveFormula) {
  const attackBonus = resolveCleaveAttackBonus(ctx);
  if (attackBonus === null) {
    ctx.setSecondaryTargetModal?.(null);
    return;
  }

  if (await consumeCleaveLatch(ctx)) return;

  const combatSummary = await getCombatContext(ctx.campaignName);
  const target = combatSummary?.creatures?.find(c => c.name === cleaveTargetName);
  const targetAc = target?.ac || 0;
  const roll = rollCleaveAttack(targetAc, attackBonus);
  const damageResult = roll.hit ? rollExpression(cleaveFormula) : null;

  ctx.setSecondaryTargetModal?.(null);
  logCleaveAttackRoll(ctx, cleaveTargetName, roll, targetAc);

  if (roll.hit && damageResult) {
    resolveCleaveHit(ctx, cleaveTargetName, cleaveFormula, damageResult);
    return;
  }
  resolveCleaveMiss(ctx, cleaveTargetName, cleaveFormula);
}

export function buildCleaveMasteryStep() {
  return {
    name: 'cleaveMastery',
    subscribe: 'cleave:check',
    emit: 'cleave:done',
    condition: (ctx) => !!ctx.setSecondaryTargetModal && ctx.attack?.name && ctx.playerStats?.automation,
    handler: async (ctx) => {
      const lastAttack = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
      if (!lastAttack?.hit) return { data: {} };

      const available = collectWeaponMastery(lastAttack.attackName, ctx.playerStats);
      if (!available) return { data: {} };
      const allMasteries = [available.baseMastery, ...(available.extraMasteries || [])].filter(Boolean);
      if (!allMasteries.includes('Cleave')) return { data: {} };

      const latched = await checkOncePerTurn('Cleave', CLEAVE_LATCH_KEY, ctx.playerStats.name, ctx.campaignName);
      if (latched) {
        logCleaveBlocked(ctx, lastAttack.targetName);
        return { data: {} };
      }

      const cs = await loadCombatSummary(ctx.campaignName);
      const firstTarget = cs?.creatures?.find(c => c.name === lastAttack.targetName);
      const secondTargets = await collectCleaveSecondTargets(ctx, cs, lastAttack, firstTarget);
      if (secondTargets.length === 0) return { data: {} };

      const cleaveDamageFormula = lastAttack.damageFormula
        ? lastAttack.damageFormula.replace(/\+\s*\d+/g, '').trim()
        : lastAttack.damageFormula;

      ctx._cleaveAttackInfo = {
        attackName: lastAttack.attackName,
        damageFormula: cleaveDamageFormula || lastAttack.damageFormula,
        // fixpass#1159 (S87 — the pipeline twin of useCharActionsCleave's stamp):
        // the retired `|| 'same_as_weapon'` tail FABRICATED the declaration token
        // as the cleave context's damageType on a typeless record. No declaration
        // source exists on this lane (no rider; the record's own damageType IS the
        // source field — nothing to borrow, the 6a ruling forbids borrow-on-absent)
        // and the corrupt-only absent face gets the honest null (#628's absent-face
        // idiom on this exact read). #1154 §3.1: these two cleave lanes' tails were
        // the ONLY production producers of the token into the #1154 fold context —
        // retiring them here + the hook twin closes the last token source into that
        // lane (its declared-token refusal leg stays as defense in depth).
        damageType: lastAttack.damageType || null,
        lastTargetName: lastAttack.targetName,
      };

      ctx.setSecondaryTargetModal?.({
        title: 'Cleave — Choose Second Target',
        targets: secondTargets,
        onTargetSelected: (cleaveTargetName) => handleCleaveTargetSelected(ctx, cleaveTargetName),
        onSkip: () => ctx.setSecondaryTargetModal?.(null),
        featureDescription: 'On a hit, the second creature takes weapon damage (no ability modifier to damage unless negative). Once per turn.',
      });

      return {
        data: { _cleavePending: true },
        modal: { type: 'cleaveTargetSelection', props: { title: 'Cleave — Choose Second Target', targets: secondTargets } },
      };
    },
  };
}

function collectTacticalMasteries(available) {
  const choiceMasteries = available.choiceMasteries || [];
  const replaceOptions = available.replaceMasteryOptions || [];
  const modalOptions = replaceOptions.length > 0 ? replaceOptions : choiceMasteries;
  const allMasteries = [available.baseMastery, ...(available.extraMasteries || [])].filter(Boolean);
  const autoApplyMasteries = allMasteries.filter(m => !['Graze', 'Topple', 'Nick', ...choiceMasteries, ...replaceOptions].includes(m));
  return { choiceMasteries, modalOptions, autoApplyMasteries, allMasteries };
}

async function applyAutoMasteries(ctx, autoApplyMasteries, targetName) {
  for (const masteryName of autoApplyMasteries) {
    const alreadyApplied = getRuntimeValue('campaign', `_${masteryName}_appliedTarget`, ctx.campaignName);
    if (alreadyApplied === targetName) continue;
    if (masteryName !== 'Slow') {
      setRuntimeValue('campaign', `_${masteryName}_appliedTarget`, targetName, ctx.campaignName);
    }
    await applyMasteryEffect(masteryName, ctx.playerStats, ctx.campaignName, targetName).catch((e) => { console.error('[Mastery] Error:', e); });
  }
}

export function buildTacticalMasterStep() {
  return {
    name: 'tacticalMaster',
    subscribe: 'cleave:done',
    emit: 'tactical:done',
    condition: (ctx) => ctx.attack?.name && ctx.playerStats?.automation,
    handler: async (ctx) => {
      const lastAttack = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
      if (!lastAttack?.hit) return { data: {} };

      const available = collectWeaponMastery(lastAttack.attackName, ctx.playerStats);
      if (!available) return { data: {} };

      const { choiceMasteries, modalOptions, autoApplyMasteries } = collectTacticalMasteries(available);

      const targetName = lastAttack.targetName;

      await applyAutoMasteries(ctx, autoApplyMasteries, targetName);

      if (modalOptions.length === 0) return { data: {} };

      ctx.setModalState?.({
        tacticalMasterPending: {
          attackName: lastAttack.attackName,
          baseMastery: available.baseMastery,
          replaceOptions: modalOptions,
          targetName,
          isChoiceMode: choiceMasteries.length > 0,
          featureName: available.featureName || null,
        },
      });
      return {
        data: { _tacticalMasterPending: true },
        modal: { type: 'tacticalMaster', props: { attackName: lastAttack.attackName, baseMastery: available.baseMastery, replaceOptions: modalOptions, targetName, isChoiceMode: choiceMasteries.length > 0, featureName: available.featureName || null } },
      };
    },
  };
}

// Topple CON-save DC resolver — validate-first guard (charter Class A no-
// fallback law — the PB-tail Topple family, owner self-adjudication 2026-12-29;
// byte-mirror of the hook pair's resolveToppleSaveDc in useCharActionsCleave.js
// / useAttackDamageResolution.js, which the sibling lane owns): the retired
// `ability?.bonus || 0` / `proficiency || 0` tails FABRICATED a LOWER CON DC on
// a corrupt character row — `|| 0` invented a +0 weapon-ability modifier (the
// real face of a missing ability row is `undefined`, probed:
// Number(undefined) = NaN, never a rules-true 0) and a PB-0 term (PB derives
// from level, +2..+6 — never 0 or absent). This is the STEP-LANE auto-apply
// face (base-mastery Topple — a choice-grant Topple defers to the
// tacticalMaster modal lane via the _tacticalMasterPending gate at the call
// site). The `|| 'Strength'` weapon-ability default is rules-true (an
// ability-less melee weapon resolves Strength) and stays. Finiteness for the
// weapon-ability modifier (0/negative are rules-true); the +2..+6 integer
// census for PB. FAILS CLOSED: loud console.error + null — the caller bails
// BEFORE any write on this lane (save prompt, announce row,
// handleToppleFailure's addCondition + rows); NO refusal-log row (W13-A
// console-only).
function resolveToppleSaveDc(ctx, lastAttack) {
  const weaponAttack = ctx.playerStats.attacks?.find(a => a.name === lastAttack.attackName);
  const abilityName = weaponAttack?.abilityName || 'Strength';
  const ability = ctx.playerStats.abilities?.find(a => a.name === abilityName);
  const abilityMod = Number(ability?.bonus);
  const prof = Number(ctx.playerStats.proficiency);
  if (!Number.isFinite(abilityMod) || !(Number.isInteger(prof) && prof > 0)) {
    console.error('[attackRollPostDamage] Refusing Topple — weapon ability modifier or proficiency bonus missing/corrupt (corrupt character row; never fabricate):', ctx.playerStats.name, { abilityName, abilityBonus: ability?.bonus, proficiency: ctx.playerStats.proficiency });
    return null;
  }
  return { abilityName, saveDc: 8 + abilityMod + prof };
}

async function handleToppleFailure(ctx, toppleTargetName, saveDc, abilityName) {
  const cs = await loadCombatSummary(ctx.campaignName);
  const conditionDef = { key: 'prone', label: 'Prone' };
  addCondition({ combatSummary: cs, creatureName: toppleTargetName, conditionDef, dc: saveDc, ability: 'CON', getRuntimeValue, setRuntimeValue, campaignName: ctx.campaignName, playerStats: ctx.playerStats });

  addEntry(ctx.campaignName, {
    type: 'save_result',
    characterName: ctx.playerStats.name,
    rollType: 'save-topple',
    targetName: toppleTargetName,
    saveDc,
    saveType: 'CON',
    success: false,
    description: `${toppleTargetName} failed CON save vs Topple. Gains Prone condition.`,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });

  addEntry(ctx.campaignName, {
    type: 'ability_use',
    characterName: ctx.playerStats.name,
    abilityName: 'Topple',
    description: `${ctx.playerStats.name} used Topple on ${toppleTargetName} — target failed CON save (DC ${saveDc}, weapon ${abilityName}), fell Prone.`,
    targetName: toppleTargetName,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
}

export function buildToppleMasteryStep() {
  return {
    name: 'toppleMastery',
    subscribe: 'tactical:done',
    emit: 'mastery:done',
    condition: (ctx) => ctx.attack?.name && ctx.playerStats,
    handler: async (ctx) => {
      const lastAttack = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
      if (!lastAttack?.hit) return { data: {} };

      const available = collectWeaponMastery(lastAttack.attackName, ctx.playerStats);
      if (!available) return { data: {} };
      const allMasteries = [available.baseMastery, ...(available.extraMasteries || [])].filter(Boolean);
      const choiceMast = available.choiceMasteries || [];
      const hasTopple = allMasteries.includes('Topple') || choiceMast.includes('Topple');
      if (!hasTopple) return { data: {} };
      // FIX #1037: the old base-only gate (available.baseMastery !== 'Topple') made the
      // union above dead code — Topple granted via extraMasteries (weapon_mastery_choice,
      // automationPassives.js:70-76) was also excluded from auto-apply (:575) and any modal,
      // so it vanished silently. The gate now TRUSTS hasTopple, mirroring the cleave sibling's
      // union gate (:529-530). One dedup: choiceMasteries-granted Topple is normally resolved
      // at the tacticalMaster choice modal, whose confirm lane prompts the CON save
      // (useCharActionsCleave.js:170-171) before the chain resumes here — the runner merges
      // the step's _tacticalMasterPending latch onto this ctx at the pause
      // (actionPipeline.js:38, resume lane pins the latch intact), so a choice-only grant
      // deferred to the modal never double-prompts (a Push pick must not force a Topple save).
      if (!allMasteries.includes('Topple') && ctx._tacticalMasterPending) return { data: {} };

      const toppleTargetName = lastAttack.targetName;
      // Bail before ANY write on this lane (save prompt, announce row,
      // handleToppleFailure's addCondition + its two rows): the step degrades
      // to { data: {} } like the shield-bash/cleave siblings — the attack
      // itself is adjudicated upstream, only the Topple rider refuses.
      const topple = resolveToppleSaveDc(ctx, lastAttack);
      if (!topple) return { data: {} };
      const { abilityName, saveDc } = topple;

      const { promise } = createSaveListener(ctx.campaignName, {
        targetName: toppleTargetName,
        saveType: 'CON',
        saveDc,
      });

      addEntry(ctx.campaignName, {
        type: 'save_result',
        characterName: ctx.playerStats.name,
        targetName: toppleTargetName,
        saveType: 'CON',
        saveDc,
        description: `Topple: ${toppleTargetName} must make a DC ${saveDc} CON save (weapon ${abilityName}) or fall Prone.`,
        success: null,
      }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });

      const result = await promise;

      if (result && !result.success) {
        await handleToppleFailure(ctx, toppleTargetName, saveDc, abilityName);
      }

      return { data: {} };
    },
  };
}

export function buildMasteryDoneStep() {
  return {
    name: 'masteryDone',
    // Mastery tail rides 'mastery:done' — emitted by toppleMastery (:817), the chain's
    // last mastery handler — so pipeline:complete is guaranteed strictly AFTER mastery
    // resolution. The old 'cleave:check' subscription was unreachable: the single-path
    // runner (actionPipeline.run → steps.find) routes 'cleave:check' to cleaveMastery
    // (:671) and never returns to it, so the marker never fired at all.
    subscribe: 'mastery:done',
    emit: 'pipeline:complete',
    condition: () => true,
    handler: async () => {
      return { data: { _pipelineComplete: true } };
    },
  };
}
