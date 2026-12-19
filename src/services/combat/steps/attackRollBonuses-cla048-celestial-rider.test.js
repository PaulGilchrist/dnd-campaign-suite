// @maintained-by-ai 2026-11-28
// CLA-048 lane: owns attackRollBonuses.js `buildCelestialRevelationStep`'s PROFICIENCY_BONUS
// resolution — the bug itself: rollExpression('proficiency_bonus') is null (diceRoller NdM
// constants-only — verified against real diceRoller.js: parseExpression has no constant branch,
// rollExpression returns null for bare '6'), so the pre-fix step silently returned {} on every
// hit. This is the ONLY lane driving the REAL collaborators end-to-end: real
// resolveDiceExpression token table ('proficiency_bonus' → playerStats.proficiency → '6'),
// faithful rollExpression spy (constants → null, NdM → LOUD throw: dice riders are
// sibling-owned), real parseConstant ('6' → 6). Zero RNG in this file.
//
// Lane split (no re-drive, #936; post-#2208 trim): dice-expression rider application,
// latch-inert/round consumption, and targetless/riderless/buffless guards are CANON in
// sibling attackRollDamageSteps-natural20-celestial.test.js; the bonusValue<=0 zero-guard
// stays CANON in sibling attackRollDamageSteps-automationBonuses.test.js (its '0' row is
// the ONLY falsifier of the <=0 sub-condition) — both run THIS SAME step via
// buildAttackRollDamageSteps (attackRollDamageSteps.js imports the builder).
// The step never logs (celestialRevelationHandler owns the single ability_use entry —
// negative-pinned in t1) and never touches targetEffects/addExpiration: speed_reduction te
// + addExpiration clock is the CLA-044 twin / brutalStrike branch (applyBrutalStrikeTarget-
// Effects), CANON attackRollBonuses-brutalStrike.test.js (distinct rider branch, cite-split
// honored — carried-rec premise verified FALSE against this branch).
//
// Side-effect containment is a STRICT STATEFUL FAKE, not call-filters: getRuntimeValue/
// setRuntimeValue throw on any owner/key outside the three celestial latch keys (a stray
// targetEffects write or clock key detonates the handler call itself), getCurrentCombatRound/
// getActiveBuffs throw on unknown campaign/owner. t1's old
// `mock.calls.filter(key === 'targetEffects')` assertion is superseded by that gate.
//
// old->new map: old t1 (formula flat) + old t2 (latch stamp) → t1; old t4 (Necrotic Shroud
// flat) → t2 (strengthened with a Heavenly Wings decoy rider so find-by-buff-name is
// mutation-distinguishable from riders[0]); old t3/t5/t6/t7/t8 (latch-inert, range-assert dice
// rider, null-safe guards) → dropped, sibling-owned (see split above); old data-lock t1+t2
// (weak cross-compare) → single exact-byte disk pin (t3), damage_aura assertion dropped (not
// consumed by this attack_rider-filtered step — aura lane's lock).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Spy-only mock: REAL diceRoller behavior preserved (parseConstant untouched), calls pinned.
vi.mock('../../dice/diceRoller.js', async (importOriginal) => ({
  ...(await importOriginal()),
  rollExpression: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../automation/common/buffToggle.js', () => ({
  getActiveBuffs: vi.fn(),
}));

// Hermetic guards — the celestial lane never calls these (negative-pinned in t1);
// real logService/addExpiration/brutalStrikeSelection/automationService graphs are heavy + networked (#841).
vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));
vi.mock('../brutalStrikeSelection.js', () => ({
  selectBrutalStrikeRiders: vi.fn(() => []),
}));
vi.mock('../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));
vi.mock('../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn((expr) => expr),
}));

import { buildCelestialRevelationStep } from './attackRollBonuses.js';
import { rollExpression } from '../../dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getActiveBuffs } from '../../automation/common/buffToggle.js';
import { addEntry } from '../../ui/logService.js';
import { selectBrutalStrikeRiders } from '../brutalStrikeSelection.js';
import { addExpiration } from '../../rules/effects/expirations.js';
import { evaluateAutoExpression } from '../../combat/automation/automationService.js';

const step = buildCelestialRevelationStep();

const OWNER = 'AasimarTest';
const CAMPAIGN = 'test-campaign';
// The ONLY runtime-store keys this lane may read or write (disk-lock t3 pins the three
// rider names the step hardcodes). Anything else — targetEffects, clocks, sibling
// riders' keys — throws out of the handler.
const LATCH_KEYS = [
  '_Heavenly_Wings_usedRound',
  '_Inner_Radiance_usedRound',
  '_Necrotic_Shroud_usedRound',
];

function rider(overrides = {}) {
  return {
    type: 'attack_rider',
    name: 'Heavenly Wings',
    damageExpression: 'proficiency_bonus',
    damageType: 'Radiant',
    trigger: 'hit',
    oncePerTurn: true,
    ...overrides,
  };
}

function makeCtx(overrides = {}) {
  return {
    playerStats: {
      name: OWNER,
      level: 20,
      proficiency: 6,
      abilities: [],
      automation: { actions: [], passives: [rider()] },
    },
    targetName: 'Bandit 1',
    campaignName: CAMPAIGN,
    formula: '1d6+2',
    total: 8,
    rolls: [4],
    ...overrides,
  };
}

describe('CLA-048 buildCelestialRevelationStep — proficiency_bonus resolve-first', () => {
  let latch;
  let round;
  let buffs;

  beforeEach(() => {
    vi.clearAllMocks();
    latch = new Map();
    round = 1;
    buffs = [{ name: 'Heavenly Wings' }];

    // Faithful to real diceRoller: NdM/constants-only — '6' is UNROLLABLE (null),
    // the CLA-048 crux that forces the parseConstant fallback. NdM never occurs in
    // this lane (dice riders are sibling-owned) — throw loudly if this step drifts.
    rollExpression.mockImplementation((expr) => {
      const base = String(expr).replace(/\s*\[.*?\]\s*/g, '').trim();
      if (/^[+-]?\d+$/.test(base)) return null;
      throw new Error(`celestial lane must not roll NdM "${expr}" — dice riders are sibling-owned`);
    });

    // Strict, stateful, campaign-keyed fakes (#1019/#1021). getRuntimeValue's real
    // signature is (characterKey, propertyName) — the step reads 2-arg (the former
    // 3rd campaignName arg was dead weight, fixpass#543), so only owner/key are
    // policed on reads.
    getRuntimeValue.mockImplementation((owner, key) => {
      if (owner !== OWNER) throw new Error(`celestial lane read runtime store for unknown owner "${owner}"`);
      if (!LATCH_KEYS.includes(key)) throw new Error(`celestial lane must not read key "${key}" — only latch keys exist here`);
      return latch.has(key) ? latch.get(key) : null;
    });
    setRuntimeValue.mockImplementation((owner, key, value, campaign) => {
      if (owner !== OWNER) throw new Error(`celestial lane stamped unknown owner "${owner}"`);
      if (!LATCH_KEYS.includes(key)) throw new Error(`celestial lane stamped unknown key "${key}" — no targetEffects/clock writes in this lane`);
      if (campaign !== CAMPAIGN) throw new Error(`celestial lane stamped campaign "${campaign}" — expected "${CAMPAIGN}"`);
      latch.set(key, value);
    });
    getCurrentCombatRound.mockImplementation((campaign) => {
      if (campaign !== CAMPAIGN) throw new Error(`celestial lane read round for campaign "${campaign}"`);
      return round;
    });
    getActiveBuffs.mockImplementation((owner, campaign) => {
      if (owner !== OWNER || campaign !== CAMPAIGN) throw new Error(`celestial lane read buffs for "${owner}"/"${campaign}"`);
      return buffs;
    });
  });

  it('resolves proficiency_bonus to a flat +6 [radiant] term for Heavenly Wings and stamps the once-per-turn latch', async () => {
    round = 4;
    const result = await step.handler(makeCtx());

    // Resolve-first chain, exact bytes: real token table maps 'proficiency_bonus' → '6'
    // once; diceRoller cannot roll '6' (null), so the flat parseConstant(6) lands in the
    // formula. rolls stay untouched [4] — no dice were rolled (pre-fix this leg returned
    // {} entirely).
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('6');
    expect(result.data).toEqual({
      formula: '1d6+2 + 6 [radiant]',
      total: 14,
      rolls: [4],
    });

    // Latch checked before applying, then stamped with exact campaign-keyed bytes —
    // one read, one write, nothing else in the store (the strict fakes throw on any
    // other owner/key, so no filter-style negative is needed).
    expect(getRuntimeValue).toHaveBeenCalledTimes(1);
    expect(getRuntimeValue).toHaveBeenCalledWith(OWNER, '_Heavenly_Wings_usedRound');
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(OWNER, '_Heavenly_Wings_usedRound', { round: 4, activeCreature: OWNER }, CAMPAIGN);

    // This lane schedules NO expiration, writes NO log, and touches NO sibling
    // collaborator (CLA-044/brutalStrike owns te+clock; celestialRevelationHandler
    // owns the log; heavy/natural20 lanes own evaluateAutoExpression).
    expect(addExpiration).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(selectBrutalStrikeRiders).not.toHaveBeenCalled();
    expect(evaluateAutoExpression).not.toHaveBeenCalled();
  });

  it('pairs the active Necrotic Shroud buff to its rider across a Heavenly Wings decoy: + 6 [necrotic], latch keyed by matched rider name', async () => {
    buffs = [{ name: 'Necrotic Shroud' }];
    const ctx = makeCtx({
      playerStats: {
        name: OWNER,
        level: 20,
        proficiency: 6,
        abilities: [],
        automation: {
          actions: [],
          // Decoy FIRST: a find-by-buff-name that drifts to riders[0] would apply
          // radiant +6 and stamp the Wings key — both caught by exact bytes below.
          passives: [
            rider(),
            rider({ name: 'Necrotic Shroud', damageType: 'Necrotic' }),
          ],
        },
      },
    });
    const result = await step.handler(ctx);

    expect(result.data).toEqual({
      formula: '1d6+2 + 6 [necrotic]',
      total: 14,
      rolls: [4],
    });
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(OWNER, '_Necrotic_Shroud_usedRound', { round: 1, activeCreature: OWNER }, CAMPAIGN);
    expect(latch.has('_Heavenly_Wings_usedRound')).toBe(false);
  });
});

describe('CLA-048 races.json data lock', () => {
  const data = JSON.parse(readFileSync(resolve(__dirname, '../../../../public/data/2024/races.json'), 'utf8'));

  function findAasimar(node) {
    if (Array.isArray(node)) {
      for (const item of node) {
        const hit = findAasimar(item);
        if (hit) return hit;
      }
      return null;
    }
    if (node && typeof node === 'object') {
      if (node.name === 'Aasimar' && Array.isArray(node.traits)) return node;
      for (const value of Object.values(node)) {
        const hit = findAasimar(value);
        if (hit) return hit;
      }
    }
    return null;
  }

  it('all three Celestial Revelation options carry the exact attack_rider block this step consumes', () => {
    const aasimar = findAasimar(data);
    const riderOf = (name) => aasimar.traits.find((t) => t.name === name).automation
      .flatMap((a) => (Array.isArray(a) ? a : [a]))
      .find((a) => a.type === 'attack_rider');

    // Verbatim disk bytes — buff names must stay exactly these (the step hardcodes them,
    // mirrored in LATCH_KEYS), damageExpression is the proficiency_bonus token CLA-048
    // resolves, type matches rules text.
    expect([riderOf('Heavenly Wings'), riderOf('Inner Radiance'), riderOf('Necrotic Shroud')]).toEqual([
      { type: 'attack_rider', damageExpression: 'proficiency_bonus', damageType: 'Radiant', trigger: 'hit', oncePerTurn: true, casting_time: 'passive' },
      { type: 'attack_rider', damageExpression: 'proficiency_bonus', damageType: 'Radiant', trigger: 'hit', oncePerTurn: true, casting_time: 'passive' },
      { type: 'attack_rider', damageExpression: 'proficiency_bonus', damageType: 'Necrotic', trigger: 'hit', oncePerTurn: true, casting_time: 'passive' },
    ]);
  });
});
