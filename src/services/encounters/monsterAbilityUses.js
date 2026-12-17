// MA-0020: N/Day enforcement for monster ABILITY save rows (e.g. Aboleth
// "Dominate Mind (2/Day)"). Reuses the MA-0005 runtime uses-map
// (`monsterSpellUses`, keyed by ability/spell name per monster) — no third
// map. Gate fires on the MonsterCardModal ability-save-row click path
// (refusal popup + `<slug>_refused` log, zero save prompts); the spend
// lands at prompt-confirm in saveProcessing.applySaveOutcome with an
// ability_use log and "X left today". Control/telepathy/expiry clauses stay
// advisory (CLA-325 precedent): the authored "until …" clause rides the
// activeConditionMeta durationNote stamp — no plane/control subsystem.
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';

export const MONSTER_SPELL_USES_KEY = 'monsterSpellUses';

// At Will authoring sentinel (MA-0006/0341/1140 family): unlimited rows are
// authored usage:'At Will' + uses/maxUses:999. ONE helper decides at-will —
// chip counters and prose consumers must never inline-test the raw number.
export const AT_WILL_USES_SENTINEL = 999;

export function isAtWillUsesLimit(maxUses) {
  const n = Number(maxUses);
  return Number.isFinite(n) && n >= AT_WILL_USES_SENTINEL;
}

export function abilitySaveUseKey(action) {
  return String(action?.name || '').replace(/\s*\(\d+\s*\/\s*Day(?:\s*Each)?\)\s*$/i, '').trim();
}

export function abilitySaveMaxUses(action) {
  // Numeric canonical shape (monsters.json authors uses/maxUses as numbers +
  // a `usage` prose string); anything non-numeric is no limit, not a parse target.
  const max = action?.maxUses ?? action?.uses ?? null;
  return typeof max === 'number' && Number.isFinite(max) ? max : null;
}

export function monsterAbilitySaveUsesGate(action, storedUses) {
  const maxUses = abilitySaveMaxUses(action);
  if (maxUses == null || maxUses <= 0) return null;
  const useKey = abilitySaveUseKey(action);
  const used = Number(storedUses?.[useKey]) || 0;
  return { useKey, maxUses, used, remaining: Math.max(0, maxUses - used), exhausted: used >= maxUses };
}

function refusalSlug(useKey) {
  return String(useKey || 'ability').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function buildAbilitySaveRefusalLog({ monsterName, useKey, maxUses }) {
  return {
    type: 'automation',
    automationType: `${refusalSlug(useKey)}_refused`,
    characterName: monsterName,
    abilityName: useKey,
    description: `${monsterName} has already used ${useKey} today (${maxUses}/Day) — ${useKey} refused. Uses reset at dawn; GM-enforced for monsters.`,
    timestamp: Date.now(),
  };
}

export function buildAbilitySaveRefusalPopup({ monsterName, useKey, maxUses }) {
  return `<div class="mc-prerequisite-refusal"><h3>Uses Exhausted</h3><p>${monsterName} has already used ${useKey} today (${maxUses}/Day). No save rolled, nothing spent. Uses reset at dawn (GM-enforced for monsters).</p></div>`;
}

export async function spendMonsterAbilityUse({ monsterName, use, targetName, campaignName, deps = {} }) {
  const getRV = deps.getRuntimeValue || getRuntimeValue;
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;
  const stored = getRV(monsterName, MONSTER_SPELL_USES_KEY) || {};
  const used = Number(stored[use.useKey]) || 0;
  // NaN-GATE family PART 2(5) WRITER-SIDE guard (fixpass⚠#371 census — the
  // ||0-idiom accumulation leg, #375 recordProjectedWardDamage precedent): the
  // ||0 fold squashes NaN faces ('abc'/{} → 0, finite — they ride through and
  // the spend rewrites finite, per the #375 read) but a truthy NON-FINITE stored
  // face passes through: −Infinity sails past the double-spend gate below
  // (−Infinity >= maxUses is FALSE) and the setRV write would stamp −Infinity
  // into the runtime store — permanently (−Infinity + 1 = −Infinity; the gate
  // never refuses again). +Infinity never reached the write either, but it
  // answered the EXHAUSTION vocabulary + W13=A row — a corrupt store face is not
  // an exhaustion row (PP143 lesson), so the finiteness guard runs FIRST. Refuse
  // loudly naming the defect + holder + stored face, the leg's own null refusal
  // (every caller already handles the null path), ZERO writes, no log row.
  // Finiteness, not typeof; finite and numeric-string faces untouched.
  if (!Number.isFinite(used)) {
    console.error('[monsterAbilityUses] Refusing spend — stored uses face is not a finite number:', monsterName, use.useKey, stored[use.useKey]);
    return null;
  }
  if (used >= use.maxUses) {
    console.error(`[monsterAbilityUses] Double-spend guard: ${monsterName} ${use.useKey} already at ${use.maxUses}/${use.maxUses} — no spend.`);
    await log(campaignName, buildAbilitySaveRefusalLog({ monsterName, useKey: use.useKey, maxUses: use.maxUses }));
    return null;
  }
  const remaining = use.maxUses - used - 1;
  await setRV(monsterName, MONSTER_SPELL_USES_KEY, { ...stored, [use.useKey]: used + 1 }, campaignName);
  await log(campaignName, {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: use.actionName || use.useKey,
    description: `${monsterName} uses ${use.useKey}${targetName ? ` on ${targetName}` : ''} — 1 use spent, ${remaining} left today (resets at dawn, GM-enforced for monsters).`,
    timestamp: Date.now(),
  });
  return remaining;
}

export function extractConditionDurationNote(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  const m = saveEffect.match(/\b(until\b[^.;]+)/i);
  return m ? `${m[1].trim()} (GM-enforced)` : null;
}
