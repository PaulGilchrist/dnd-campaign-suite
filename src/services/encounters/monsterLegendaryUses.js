// MA-0022: a non-numeric legendary row ("The aboleth makes one Tentacle
// attack") delegates its mechanic to another named action row on the SAME
// monster (`delegates_to:"Tentacle"`). Lookup spans actions +
// legendary_actions (never self); the caller resolves the delegate via the
// same attack-roll seam the delegated row's own link uses.
export function legendaryDelegateAction(monster, action) {
  if (!action?.delegates_to) return null;
  const rows = [...(monster?.actions || []), ...(monster?.legendary_actions || [])];
  return rows.find(r => r && r !== action && r.name === action.delegates_to) || null;
}

export function legendaryDelegateAttackName(action, delegate) {
  const kind = delegate?.save_dc != null ? 'save' : 'attack';
  return `${action.name} (${delegate.name} ${kind})`;
}

// MA-0023: Psychic Drain — "If the aboleth has at least one creature
// Charmed or Grappled, it uses Consume Memories and regains 5 (1d10) HP."
// The any-ally prerequisite is NOT the MA-0019 per-armed-target gate: it
// scans the whole roster for ANY creature bearing one of the conditions
// with provenance `activeConditionMeta[cond].source === monsterName`
// (MA-0019 provenance; MA-0018 tentacle-grapple hit-clause stamps the
// same source). Unmet → refusal popup + `<action>_refused` log, zero
// legendary spend. Met → spend + delegated save + self-heal roll.
export function parseLegendaryAllyPrerequisite(action) {
  const tp = action?.target_prerequisite;
  if (!tp || tp.any_ally_of_attacker !== true || !Array.isArray(tp.conditions) || tp.conditions.length === 0) return null;
  return { conditions: tp.conditions.map(c => String(c).toLowerCase()) };
}

export function legendaryAllyPrerequisiteSatisfied({ prerequisite, creatures, monsterName, getRuntimeValue }) {
  if (!prerequisite) return { satisfied: true };
  for (const c of creatures || []) {
    if (!c || c.name === monsterName) continue;
    const conditions = getRuntimeValue(c.name, 'activeConditions') || [];
    const conditionMeta = getRuntimeValue(c.name, 'activeConditionMeta') || {};
    for (const cond of prerequisite.conditions) {
      if (!conditions.some(x => String(x).toLowerCase() === cond)) continue;
      if ((conditionMeta?.[cond]?.source || null) === monsterName) {
        return { satisfied: true, targetName: c.name, condition: cond };
      }
    }
  }
  return { satisfied: false };
}

function allyConditionLabels(prerequisite) {
  return prerequisite.conditions.map(c => c.charAt(0).toUpperCase() + c.slice(1)).join(' or ');
}

export function buildLegendaryPrerequisiteRefusalPopup({ monsterName, actionName, prerequisite }) {
  return `<div class="mc-prerequisite-refusal"><h3>Prerequisite Not Met</h3><p>${monsterName} can't use ${actionName} — no creature is currently ${allyConditionLabels(prerequisite)} by ${monsterName}. No legendary use spent, no roll, no healing.</p></div>`;
}

export function buildLegendaryPrerequisiteRefusalLog({ monsterName, actionName, prerequisite }) {
  const slug = String(actionName || 'action').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return {
    type: 'automation',
    automationType: `${slug}_refused`,
    characterName: monsterName,
    abilityName: actionName,
    description: `${monsterName} ${actionName} refused — no creature is ${allyConditionLabels(prerequisite)} by ${monsterName}. Zero spend, no roll, no healing.`,
    timestamp: Date.now(),
  };
}

// MA-0023: self-heal leg — roll the authored formula (1d10) and route
// through the canonical combatSummary heal helper (applyHealingToTarget,
// MA-0016 choke point: 'no_healing' te refusals land there with a
// healing_blocked log). Logs hp_change (isHealing) naming the row.
export async function applyLegendarySelfHeal({ monsterName, actionName, formula, campaignName, deps = {} }) {
  const roll = deps.rollExpression || rollExpression;
  const getCC = deps.getCombatContext || getCombatContext;
  const applyHeal = deps.applyHealingToTarget || applyHealingToTarget;
  const log = deps.addEntry || addEntry;

  const result = roll(formula);
  if (!result) {
    console.error(`[monsterLegendaryUses] self_heal formula "${formula}" unparseable for ${monsterName} ${actionName}`);
    return null;
  }
  const cs = await getCC(campaignName);
  const heal = applyHeal(cs, monsterName, result.total, campaignName);
  if (!heal) {
    console.error(`[monsterLegendaryUses] self_heal target "${monsterName}" not in combatSummary for ${actionName}`);
    return null;
  }
  await log(campaignName, {
    type: 'hp_change',
    targetName: monsterName,
    sourceName: monsterName,
    delta: heal.actualHeal,
    currentHp: heal.newHp,
    maxHp: heal.maxHp,
    isHealing: true,
    isUnconscious: false,
    rollInfo: `${formula}: ${result.total}`,
    description: `${monsterName} ${actionName} self-heal: ${formula} rolled ${result.total} — ${heal.actualHeal} HP regained (${heal.newHp}/${heal.maxHp}).`,
  });
  return { rolled: result.total, applied: heal.actualHeal, newHp: heal.newHp, maxHp: heal.maxHp };
}

// MA-0021: minimal legendary-uses economy for the "Legendary Action Uses"
// header row (Aboleth 3 / 4-in-Lair). Mirrors the established finite-uses
// tracking (MA-0005 monsterSpellUses / MA-0006 monsterReactionUses) with a
// runtime map on the MONSTER-name store key (`monsterLegendaryUses`,
// `{max, used}`) plus a round+turn latch (`_legendaryUses_usedRound`,
// `{round, activeCreature}`) enforcing RAW "immediately after ANOTHER
// creature's turn, max one expend per turn". Exhausted click = refusal popup +
// `legendary_use_refused` log, zero spend. All uses regain at the START of
// the aboleth's own turn via the existing turn-start seam (turnStartEffects
// pre-guard monster path) with an `ability_use` regain log — the seam knows
// nothing about stat blocks, so the map carries its own `max` (stamped at
// expend). "4 in Lair" stays advisory — no lair-flag consumer (CLA-325).
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import { getCombatContext } from '../../services/rules/combat/damageUtils.js';
import { rollExpression } from '../dice/diceRoller.js';
import { applyHealingToTarget } from '../rules/combat/applyHealing.js';

export const MONSTER_LEGENDARY_USES_KEY = 'monsterLegendaryUses';
export const MONSTER_LEGENDARY_LATCH_KEY = '_legendaryUses_usedRound';
// MA-0073: per-ACTION cooldown (Scorching Sands "can't take this action
// again until the start of its next turn"). The MA-0070 turn-latch is
// one-expend-per-BOUNDARY, not the row's own gate — an action-keyed map
// on the monster store keeps each named legendary row unusable across
// every boundary until the monster's own turn-start regain clears it.
export const MONSTER_LEGENDARY_ACTION_COOLDOWNS_KEY = 'monsterLegendaryActionCooldowns';

export function legendaryActionSlug(actionName) {
  return String(actionName || 'action').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function hasLegendaryCooldownClause(action) {
  return /(?:can'?t|cannot) take this action again until the start of its next turn/i.test(action?.description || '');
}

export function buildLegendaryCooldownRefusalPopup({ monsterName, actionName }) {
  return `<div class="mc-prerequisite-refusal"><h3>Legendary Action Refused</h3><p>${monsterName} can't take ${actionName} again until the start of its next turn. Nothing spent, no roll.</p></div>`;
}

export function buildLegendaryCooldownRefusalLog({ monsterName, actionName }) {
  return {
    type: 'automation',
    automationType: `${legendaryActionSlug(actionName)}_refused (once per turn)`,
    characterName: monsterName,
    abilityName: actionName,
    description: `${monsterName} ${actionName} refused (once per turn) — can't take this action again until the start of its next turn. Zero spend, no save rolled.`,
    timestamp: Date.now(),
  };
}

export function legendaryHeaderAction(monster) {
  const rows = monster?.legendary_actions;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows[0]?.uses != null ? rows[0] : null;
}

export function legendaryMaxUses(header, storedUses) {
  const authored = header?.uses != null ? Number(header.uses) : null;
  if (authored != null && Number.isFinite(authored) && authored > 0) return authored;
  const stamped = Number(storedUses?.max);
  return Number.isFinite(stamped) && stamped > 0 ? stamped : null;
}

export function legendaryUsesRemaining(header, storedUses) {
  const max = legendaryMaxUses(header, storedUses);
  if (max == null) return null;
  return Math.max(0, max - (Number(storedUses?.used) || 0));
}

// MA-1883: RAW "Cast a Spell (Costs 2 Actions)"-family rows carry their
// legendary-uses cost in the ROW NAME ("Costs N Actions") — the disk-canonical
// source, since monsters.json authors no structured cost field anywhere
// (grep-proven; MA-1847/MA-1872 family, whose fixes documented the spends-1
// residual this closes). Parsed once here; gate + expend consume N with an
// honest insufficient-cost refusal when N > remaining. Unmarked rows cost 1,
// byte-identical for every existing single-use press.
export function legendaryActionCost(action) {
  const m = /\bCosts\s+(\d+)\s+Actions?\b/i.exec(String(action?.name || ''));
  const n = m ? Number(m[1]) : 1;
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

// fixpass#506: the lair economy is authored on disk ONLY as the header NAME's
// "(N in Lair)" marker (monsters.json census: 18 monsters carry it — the 16
// with the "In its lair the X has N uses" prose clause PLUS ancient-gold-
// dragon and beholder whose prose lacks the clause; ZERO lair-less monsters
// carry it, and the marker tracks lair_actions[] presence 1:1; no structured
// lair field exists — grep-proven, same disk-canonical name-text precedent as
// legendaryActionCost above). Parsed once here; the spend log appends the lair
// advisory ONLY when the header carries the marker — lair-less monsters
// (androsphinx/gynosphinx/colossus/king-kong/blob family) get NO tail instead
// of a fabricated one (the hard-coded "4 in lair advisory" misinformed the GM
// about a lair rule the monster doesn't have).
export function legendaryLairUses(header) {
  const m = /\((\d+)\s+in\s+lair\)/i.exec(String(header?.name || ''));
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Gate for a legendary-row click. Refusal reasons: exhausted / insufficient-cost
// (MA-1883 cost > remaining) / own-turn / turn (one expend per other-creature-turn latch).
export function legendaryExpendGate({ header, storedUses, round, activeCreatureName, monsterName, latch, cost = 1 }) {
  const max = legendaryMaxUses(header, storedUses);
  if (max == null) return { allowed: false, reason: 'no-uses' };
  const remaining = legendaryUsesRemaining(header, storedUses);
  if (remaining === 0) return { allowed: false, reason: 'exhausted', max };
  if (activeCreatureName === monsterName) return { allowed: false, reason: 'own-turn', max };
  if (latch && Number(latch.round) === Number(round) && latch.activeCreature === activeCreatureName) {
    return { allowed: false, reason: 'turn', max };
  }
  // MA-1883: economy-floor refusal checked AFTER the boundary gates so a
  // turn-latch press keeps its honest 'turn' vocabulary (MA-1847 byte-inert);
  // this only arms on a LEGAL boundary press whose RAW cost exceeds the pool.
  if (remaining < cost) return { allowed: false, reason: 'insufficient-cost', max, remaining, cost };
  return { allowed: true, remaining, max };
}

// MA-0051: authored skill-check legendary rows (Adult Blue Dracolich
// "Detect" → ability_check {ability:"wisdom", skill:"perception"}). The
// bonus resolves from the stat block truth: monster.skills (case-insensitive
// skill lookup — the authored +14 beats the divergent ability_score_modifiers
// wis entry, and passive 24 = 10 + 14 confirms the skill mod) with the
// ability_score_modifiers entry as the skill-less fallback. Null bonus =
// unresolvable → the caller refuses BEFORE the legendary spend.
export function legendaryCheckRow(action) {
  const ac = action?.ability_check;
  return ac && ac.ability ? ac : null;
}

export function legendaryCheckBonus(monster, action) {
  const ac = legendaryCheckRow(action);
  if (!ac) return null;
  const skills = monster?.skills || {};
  const skillKey = ac.skill
    ? Object.keys(skills).find(k => k.toLowerCase() === String(ac.skill).toLowerCase())
    : null;
  if (skillKey != null) {
    // MA-2002: stat blocks ship skills in two shapes — dict {modifier:N}
    // (canonical, dracolich +14) or a bare number (Smaug's flat
    // "Perception": 11). Both carry the full check modifier; the dict-only
    // read silently collapsed bare numbers to +0 (dishonest RAW).
    // #1116: explicit shape branch replaces `Number(entry?.modifier ?? entry)`
    // — for a dict lacking `modifier` the ?? fell through to the OBJECT,
    // Number({}) → NaN, and the finite-ternary's :0 tail collapsed it to a
    // SILENT +0 (then spend + d20+0 on garbage). Census (monsters.json
    // 2026-10-22, 807 skill rows): 770 dict-with-numeric-modifier, 37 bare
    // numbers, ZERO dict-without-modifier → that shape is INVALID input:
    // loud console.error + null (consumer refuses zero-spend, 'no-check-bonus'
    // @MonsterCardModal:913), never a quiet +0. Primitives keep the MA-2002
    // coercion with strict-presence-before-coercion (fix #39: no
    // Number("")/Number(null)=0).
    const entry = skills[skillKey];
    const raw = entry != null && typeof entry === 'object' ? entry.modifier : entry;
    const text = String(raw ?? '').trim();
    const mod = text === '' ? NaN : Number(text);
    if (Number.isFinite(mod)) return mod;
    console.error(`[monsterLegendaryUses] legendaryCheckBonus: skills.${skillKey} entry has no resolvable numeric modifier (${JSON.stringify(entry)}) — unresolvable; caller must refuse before spend.`);
    return null;
  }
  // ability_score_modifiers are keyed by 3-letter abbr (wis/dex/…).
  const abbr = String(ac.ability).toLowerCase().slice(0, 3);
  const mod = Number(monster?.ability_score_modifiers?.[abbr]);
  return Number.isFinite(mod) ? mod : null;
}

export function legendaryCheckLabel(action) {
  const ac = legendaryCheckRow(action);
  if (!ac) return null;
  const titleCase = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1).toLowerCase();
  return ac.skill ? `${titleCase(ac.ability)} (${titleCase(ac.skill)})` : `${titleCase(ac.ability)} check`;
}

export function buildLegendaryRefusalPopup({ monsterName, actionName, reason, cost = null, remaining = null }) {
  const why = reason === 'exhausted'
    ? `${monsterName} has no legendary uses left — they regain at the start of ${monsterName}'s turn.`
    : reason === 'turn'
      ? `Only one legendary action can be expended immediately after each creature's turn.`
      : reason === 'own-turn'
        ? `${monsterName} expends legendary uses after ANOTHER creature's turn, not its own.`
        : reason === 'no-delegate'
          ? `${actionName} delegates to an attack that could not be found on ${monsterName}. Check the stat block.`
          : reason === 'no-check-bonus'
            ? `${actionName} declares an ability check but no skill or ability modifier could be resolved on ${monsterName}. Check the stat block.`
            : reason === 'insufficient-cost'
              ? `${actionName} costs ${cost} legendary uses but ${monsterName} has only ${remaining} left — they regain at the start of ${monsterName}'s turn.`
              : reason === 'no-spell-chosen'
                ? `${actionName} casts one of ${monsterName}'s Spellcasting spells — press one of this row's spell chips to choose.`
                : `${monsterName} has no legendary uses to expend.`;
  return `<div class="mc-prerequisite-refusal"><h3>Legendary Action Refused</h3><p>${actionName}: ${why} Nothing spent, no roll.</p></div>`;
}

export function buildLegendaryRefusalLog({ monsterName, actionName, reason, cost = null, remaining = null }) {
  const why = reason === 'insufficient-cost' ? `insufficient-cost: costs ${cost}, ${remaining} left` : reason;
  return {
    type: 'automation',
    automationType: 'legendary_use_refused',
    characterName: monsterName,
    abilityName: actionName,
    description: `${monsterName} ${actionName} legendary action refused (${why}) — zero spend, no roll.`,
    timestamp: Date.now(),
  };
}

// MA-0058: advisory legendary rows with no rollable mechanic (Adult Blue
// Dragon "Cloaked Flight" — self Invisibility + half-Fly-Speed movement).
// Mirrors the lair advisory model (MA-0024/CLA-325): the spend is already
// logged by expendLegendaryUse; the click lands a spell-named adjudication
// record (popup + ability_use log) instead of a console.error dead-end —
// invisibility/movement-distance have no engine consumer (GM-enforced).
export function buildLegendaryAdvisoryPopup({ monsterName, action }) {
  // MA-0270/0271: rows may carry their own honest advisory copy
  // (`advisory_message`) — e.g. sphinx teleport has no position consumer
  // (CLA-320) and "Cast a Spell" has no authored spell list. Rows without
  // the field keep the MA-0058 invisibility fly-speed copy byte-identical.
  if (action?.advisory_message) {
    return `<div class="mc-prerequisite-refusal"><h3>Legendary Action — ${action.name}</h3><p>${monsterName} ${action.advisory_message}</p></div>`;
  }
  const spell = String(action.advisory).replace(/_/g, ' ');
  return `<div class="mc-prerequisite-refusal"><h3>Legendary Action — ${action.name}</h3><p>${monsterName} casts ${spell} on itself via Spellcasting. Advisory record: the invisibility and half-Fly-Speed movement are GM-enforced (no invisibility/movement-distance consumer). ${monsterName} can't take this action again until the start of its next turn.</p></div>`;
}

export function buildLegendaryAdvisoryLog({ monsterName, action }) {
  const spell = String(action.advisory).replace(/_/g, ' ');
  const record = action?.advisory_message
    ? `${monsterName} legendary action ${action.name}: ${monsterName} ${action.advisory_message}`
    : `${monsterName} legendary action ${action.name}: casts ${spell} on itself — advisory record: invisibility and half-Fly-Speed movement are GM-enforced (no invisibility/movement-distance consumer, CLA-325).`;
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: action.name,
    description: record,
    timestamp: Date.now(),
  };
}

function combatRound(cs) { return Number(cs?.round ?? 1) || 0; }
function combatActive(cs) { return cs?.activeCreatureName || ''; }

function buildLegendarySpendLog({ monsterName, actionName, activeCreature, remaining, max, cost = 1, lairUses = null }) {
  // MA-1883: "Costs N Actions" rows print the honest multi-spend —
  // "spends 2 legendary uses … — 0 of 2 left". Cost-1 rows stay byte-identical.
  const verb = cost > 1 ? `spends ${cost} legendary uses` : 'expends a legendary use';
  // fixpass#506: the lair advisory is DATA-DRIVEN (legendaryLairUses parses
  // the header name's "(N in Lair)" marker) — only headers carrying the
  // marker describe a lair economy; lair-less monsters keep the (universal)
  // regain clause but get NO lair tail. Never fabricate alternative copy.
  const tail = lairUses != null
    ? `(regain at the start of ${monsterName}'s turn; ${lairUses} in lair advisory).`
    : `(regain at the start of ${monsterName}'s turn).`;
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: actionName,
    description: `${monsterName} ${verb} for ${actionName} after ${activeCreature || 'another creature'}'s turn — ${remaining} of ${max} left ${tail}`,
    timestamp: Date.now(),
  };
}

function refuseLegendary({ log, campaignName, monsterName, actionName, reason, cost = null, remaining = null }) {
  return Promise.resolve(log(campaignName, buildLegendaryRefusalLog({ monsterName, actionName, reason, cost, remaining })))
    .then(() => ({ spent: false, remaining: null, reason, popupHtml: buildLegendaryRefusalPopup({ monsterName, actionName, reason, cost, remaining }) }));
}

// Row-click expend: gate → spend 1 (awaited, new-object spread, MA-0005
// recipe) → round+turn latch → `ability_use` spend log. The caller then
// resolves the row's own mechanic (numeric chips roll as today, MA-0014).
// MA-0073: per-action cooldown refusal leg (complexity off expendLegendaryUse).
async function legendaryCooldownRefusal({ action, actionName, monsterName, campaignName, getRV, log }) {
  if (!action || !hasLegendaryCooldownClause(action)) return null;
  const slug = legendaryActionSlug(action.name || actionName);
  const cooldowns = getRV(monsterName, MONSTER_LEGENDARY_ACTION_COOLDOWNS_KEY) || {};
  if (!cooldowns[slug]) return null;
  await log(campaignName, buildLegendaryCooldownRefusalLog({ monsterName, actionName: action.name || actionName }));
  return { spent: false, remaining: null, reason: 'cooldown', popupHtml: buildLegendaryCooldownRefusalPopup({ monsterName, actionName: action.name || actionName }) };
}

async function stampLegendaryCooldown({ action, actionName, monsterName, campaignName, round, used, cost = 1, getRV, setRV }) {
  if (!action || !hasLegendaryCooldownClause(action)) return;
  const slug = legendaryActionSlug(action.name || actionName);
  const cooldowns = getRV(monsterName, MONSTER_LEGENDARY_ACTION_COOLDOWNS_KEY) || {};
  await setRV(monsterName, MONSTER_LEGENDARY_ACTION_COOLDOWNS_KEY, { ...cooldowns, [slug]: { round, usedBefore: used - cost } }, campaignName);
}

// MA-1868: REGULAR (non-legendary) action rows that declare a structured
// `once_per_turn: true` field ("Cthulhu can't use this action again until
// its next turn") ride the SAME MA-0073 latch: the map
// (`monsterLegendaryActionCooldowns`), slug, refusal popup/log vocabulary
// (`<slug>_refused (once per turn)`, zero save rolled) and the turn-start
// clear — regainLegendaryUses already wipes the key on EVERY monster's own
// turn-start (MA-0073 :361 clear is legendary-state-independent), so no
// new store, key or seam is needed. The regular save-chip lane
// (MonsterCardModal handleSaveRoll) never reaches expendLegendaryUse, so
// it consults/stamps through these helpers instead. `hasLegendaryCooldownClause`
// stays byte-identical — the existing legendary wording tests stay green;
// this lane arms ONLY on the structured field (precision — no prose match,
// so no other row silently changes behavior).
export function isOncePerTurnActionRow(action) {
  return action?.once_per_turn === true;
}

export function regularActionCooldownRefusal({ action, monsterName, deps = {} }) {
  if (!isOncePerTurnActionRow(action)) return null;
  const getRV = deps.getRuntimeValue || getRuntimeValue;
  const cooldowns = getRV(monsterName, MONSTER_LEGENDARY_ACTION_COOLDOWNS_KEY) || {};
  if (!cooldowns[legendaryActionSlug(action.name)]) return null;
  const actionName = action.name;
  return {
    popupHtml: buildLegendaryCooldownRefusalPopup({ monsterName, actionName }),
    refusalLog: buildLegendaryCooldownRefusalLog({ monsterName, actionName }),
  };
}

export async function stampRegularActionCooldown({ action, monsterName, campaignName, deps = {} }) {
  if (!isOncePerTurnActionRow(action)) return;
  const getRV = deps.getRuntimeValue || getRuntimeValue;
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const slug = legendaryActionSlug(action.name);
  const cooldowns = getRV(monsterName, MONSTER_LEGENDARY_ACTION_COOLDOWNS_KEY) || {};
  if (cooldowns[slug]) return;
  const cs = await (deps.getCombatContext || getCombatContext)(campaignName);
  await setRV(monsterName, MONSTER_LEGENDARY_ACTION_COOLDOWNS_KEY, { ...cooldowns, [slug]: { round: combatRound(cs), usedBefore: 0 } }, campaignName);
}

export async function expendLegendaryUse({ monsterName, monster, actionName, campaignName, action = null, deps = {} }) {
  const getRV = deps.getRuntimeValue || getRuntimeValue;
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;
  const cs = await (deps.getCombatContext || getCombatContext)(campaignName);
  const round = combatRound(cs);
  const activeCreature = combatActive(cs);

  // MA-1883: the row's RAW cost — "(Costs N Actions)" name-text now spends N.
  const cost = legendaryActionCost(action);
  const header = legendaryHeaderAction(monster);
  const gate = legendaryExpendGate({
    header,
    storedUses: getRV(monsterName, MONSTER_LEGENDARY_USES_KEY) || {},
    round,
    activeCreatureName: activeCreature,
    monsterName,
    latch: getRV(monsterName, MONSTER_LEGENDARY_LATCH_KEY) || null,
    cost,
  });
  if (!gate.allowed) return refuseLegendary({ log, campaignName, monsterName, actionName, reason: gate.reason, cost, remaining: gate.remaining });

  // MA-0073: per-action once-per-turn gate (after the uses/boundary economy
  // gates so the MA-0021 refusal vocabulary stays intact) — a row whose own
  // text says "can't take this action again until the start of its next
  // turn" refuses on every LATER boundary until the monster's own turn-start
  // regain clears the cooldown map.
  const cooldownRefusal = await legendaryCooldownRefusal({ action, actionName, monsterName, campaignName, getRV, log });
  if (cooldownRefusal) return cooldownRefusal;

  const stored = getRV(monsterName, MONSTER_LEGENDARY_USES_KEY) || {};
  const used = (Number(stored.used) || 0) + cost;
  // NaN-GATE family PART 2(5) WRITER-SIDE guard (fixpass⚠#371 census — the
  // ||0-idiom ACCUMULATION WRITE leg, #375 recordProjectedWardDamage
  // precedent): the ||0 fold squashes NaN faces ('abc'/{} → 0 + cost, finite —
  // they ride through, per the #375 read) but a truthy NON-FINITE stored face
  // passes through the fold AND the expend gate above (legendaryUsesRemaining
  // clamps max − (−Infinity) to Infinity → 'allowed') — the accumulation would
  // stamp −Infinity + cost = −Infinity into the runtime store. (+Infinity is
  // caught by the gate's exhausted clamp first; this guard is the write-leg
  // backstop.) Refuse loudly naming the defect + holder + stored face with the
  // leg's own spent:false refusal — no popupHtml (the modal renders no popup
  // for a falsy one), ZERO writes, ZERO W13=A rows (a corrupt store face is
  // not an exhaustion row — PP143 lesson). Finiteness, not typeof; finite and
  // numeric-string faces untouched.
  if (!Number.isFinite(used)) {
    console.error('[monsterLegendaryUses] Refusing expend — stored legendary uses face is not a finite number:', monsterName, stored.used);
    return { spent: false, remaining: null, reason: 'corrupt-uses' };
  }
  await setRV(monsterName, MONSTER_LEGENDARY_USES_KEY, { max: gate.max, used }, campaignName);
  await setRV(monsterName, MONSTER_LEGENDARY_LATCH_KEY, { round, activeCreature }, campaignName);
  await stampLegendaryCooldown({ action, actionName, monsterName, campaignName, round, used, cost, getRV, setRV });
  const remaining = Math.max(0, gate.max - used);
  await log(campaignName, buildLegendarySpendLog({ monsterName, actionName, activeCreature, remaining, max: gate.max, cost, lairUses: legendaryLairUses(header) }));
  // Return shape byte-identical to MA-0021 (spent/remaining/max) — the cost
  // rides the spend log, never a new key (§165 pin stability).
  return { spent: true, remaining, max: gate.max };
}

// Turn-start regain (monster path of the existing turnStartEffects seam —
// no stat block available there, so `max` rides the map). Resets all uses,
// clears the latch, logs `ability_use`. Silent no-op when nothing is spent.
export async function regainLegendaryUses({ monsterName, campaignName, deps = {} }) {
  const getRV = deps.getRuntimeValue || getRuntimeValue;
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;

  // MA-0073: the monster's own turn-start clears per-action cooldowns even
  // when no uses are outstanding (clear only when something is stamped —
  // no spurious writes).
  const cooldowns = getRV(monsterName, MONSTER_LEGENDARY_ACTION_COOLDOWNS_KEY, campaignName);
  if (cooldowns && Object.keys(cooldowns).length > 0) {
    await setRV(monsterName, MONSTER_LEGENDARY_ACTION_COOLDOWNS_KEY, null, campaignName);
  }

  const storedUses = getRV(monsterName, MONSTER_LEGENDARY_USES_KEY, campaignName);
  const used = Number(storedUses?.used) || 0;
  const max = Number(storedUses?.max) || 0;
  if (!storedUses || used === 0) return { regained: false };

  await setRV(monsterName, MONSTER_LEGENDARY_USES_KEY, { ...storedUses, used: 0 }, campaignName);
  await setRV(monsterName, MONSTER_LEGENDARY_LATCH_KEY, null, campaignName);
  await log(campaignName, {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: 'Legendary Action Uses',
    description: `${monsterName} regains all expended legendary action uses at the start of its turn — ${max} available.`,
    timestamp: Date.now(),
  });
  return { regained: true, max };
}
