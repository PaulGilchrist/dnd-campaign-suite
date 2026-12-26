// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-048 lane: owns attackRollBonuses.js `buildCelestialRevelationStep`'s
// PROFICIENCY_BONUS resolve-first FLAT leg — the bug itself: rollExpression('proficiency_bonus')
// is null (diceRoller is NdM/constants-only), so the pre-fix step silently returned {} on every
// hit — plus the oncePerTurn latch stamp/absence faces and the races.json data lock for the
// three attack_rider blocks the step consumes. REAL collaborators end-to-end: real
// resolveDiceExpression token table ('proficiency_bonus' → playerStats.proficiency → '6'),
// faithful rollExpression spy (constants → null; NdM throws loudly — dice riders are
// sibling-owned), real parseConstant ('6' → 6). Zero RNG in this file.
//
// Lane split (no re-drive): the dice-expression leg, latch-inert/round consumption, corrupt-
// latch NaN gate, and the targetless/riderless/registry/rider-mismatch guards are CANON in
// sibling attackRollDamageSteps-natural20-celestial.test.js; the bonusValue<=0 zero-guard is
// CANON in attackRollDamageSteps-automationBonuses.test.js — both run THIS SAME step via
// buildAttackRollDamageSteps. The step never logs (celestialRevelationHandler owns the single
// ability_use entry) and never touches targetEffects/addExpiration (CLA-044/brutalStrike lanes).
//
// Side-effect containment is a STRICT STATEFUL FAKE, not call-filters: getRuntimeValue/
// setRuntimeValue throw on any owner/key outside the three celestial latch keys (a stray
// targetEffects write or clock key detonates the handler call itself); getCurrentCombatRound/
// getActiveBuffs throw on unknown campaign/owner.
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

// Hermetic guards — the celestial lane never calls these (negative-pinned below);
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
// The ONLY runtime-store keys this lane may read or write (the data lock below pins the
// three rider names the step hardcodes). Anything else — targetEffects, clocks, sibling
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

function makeCtx(passives) {
  return {
    playerStats: {
      name: OWNER,
      level: 20,
      proficiency: 6,
      abilities: [],
      automation: { actions: [], passives },
    },
    targetName: 'Bandit 1',
    campaignName: CAMPAIGN,
    formula: '1d6+2',
    total: 8,
    rolls: [4],
  };
}

describe('CLA-048 buildCelestialRevelationStep — proficiency_bonus resolve-first + latch faces', () => {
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
    // signature is (characterKey, propertyName) — the step reads 2-arg, so only
    // owner/key are policed on reads.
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

  it.each([
    {
      label: 'Heavenly Wings: proficiency_bonus resolves flat +6 [radiant] (the CLA-048 crux) and stamps the Wings latch',
      buffs: [{ name: 'Heavenly Wings' }],
      passives: [rider()],
      latchKey: '_Heavenly_Wings_usedRound',
      stampRound: 4,
      formula: '1d6+2 + 6 [radiant]',
    },
    {
      // Decoy FIRST: a find-by-buff-name that drifts to riders[0] would apply radiant
      // and stamp the Wings key — both caught by the exact bytes below.
      label: 'Necrotic Shroud pairs across a radiant Wings decoy: + 6 [necrotic], latch keyed by the MATCHED rider (Wings untouched)',
      buffs: [{ name: 'Necrotic Shroud' }],
      passives: [rider(), rider({ name: 'Necrotic Shroud', damageType: 'Necrotic' })],
      latchKey: '_Necrotic_Shroud_usedRound',
      stampRound: 1,
      formula: '1d6+2 + 6 [necrotic]',
      unstamped: ['_Heavenly_Wings_usedRound'],
    },
    {
      label: 'oncePerTurn:false rider applies flat with NO latch read and NO stamp',
      buffs: [{ name: 'Heavenly Wings' }],
      passives: [rider({ oncePerTurn: false })],
      latched: false,
      formula: '1d6+2 + 6 [radiant]',
    },
  ])('$label', async ({ buffs: rowBuffs, passives, latchKey, stampRound, latched = true, formula, unstamped = [] }) => {
    buffs = rowBuffs;
    round = stampRound ?? 1;
    const result = await step.handler(makeCtx(passives));

    // Resolve-first chain, exact bytes: the real token table maps 'proficiency_bonus' → '6'
    // once; diceRoller cannot roll '6' (null), so the flat parseConstant(6) lands in the
    // formula. rolls stay untouched [4] — no dice were rolled (pre-fix this leg returned
    // {} entirely).
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('6');
    expect(result.data).toEqual({ formula, total: 14, rolls: [4] });

    if (latched) {
      // Latch checked before applying, then stamped with exact campaign-keyed bytes —
      // one read, one write, nothing else in the store (the strict fakes throw on any
      // other owner/key, so no filter-style negative is needed).
      expect(getRuntimeValue).toHaveBeenCalledTimes(1);
      expect(getRuntimeValue).toHaveBeenCalledWith(OWNER, latchKey);
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith(OWNER, latchKey, { round: stampRound, activeCreature: OWNER }, CAMPAIGN);
    } else {
      expect(getRuntimeValue).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    }
    for (const key of unstamped) expect(latch.has(key)).toBe(false);

    // This lane schedules NO expiration, writes NO log, and touches NO sibling
    // collaborator (CLA-044/brutalStrike owns te+clock; celestialRevelationHandler
    // owns the log; heavy/natural20 lanes own evaluateAutoExpression).
    expect(addExpiration).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(selectBrutalStrikeRiders).not.toHaveBeenCalled();
    expect(evaluateAutoExpression).not.toHaveBeenCalled();
  });
});

describe('CLA-048 races.json data lock', () => {
  const data = JSON.parse(readFileSync(resolve(__dirname, '../../../../public/data/2024/races.json'), 'utf8'));

  it('all three Celestial Revelation options carry the exact attack_rider block this step consumes', () => {
    // races.json is a flat top-level array of races; Aasimar's three option rows each
    // author `automation` as a list. A shape/name drift fails this lock loudly.
    const aasimar = data.find((r) => r.name === 'Aasimar');
    expect(aasimar, '2024 races.json must carry the Aasimar race').toBeTruthy();
    const riderOf = (name) => aasimar.traits
      .find((t) => t.name === name)
      .automation.find((a) => a.type === 'attack_rider');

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