// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 22:24:51
// B4-8 (owner ruling 2026-12-20 — standalone-pause-subclass-census): the
// SYNTHESIS-family pause subclasses (divineFury / damageTypeChoice) are now
// ROUTED by the standalone damage seam (resolveAttackDamageStandalone). Before
// this the seam routed ONLY the cantrip secondaryTarget picker — a divineFury or
// damageTypeChoice pause on the CharReactions opportunity-attack lane stranded
// the ENTIRE attack damage (both fire PRE-proceedToDamage, so the pipeline
// paused before any hp_change landed).
//
// Reachability (the B4-8 facet-1 trace behind these two):
// - divineFury: Path of the Zealot Barbarian lv3+ (2024/classes.json:1120 —
//   'Necrotic or Radiant', trigger first_hit_while_raging) while raging, taking
//   an opportunity attack — automationBonuses has no popupHtml/buildCtx/OA gate.
// - damageTypeChoice: the Cleric lv7+ / Druid lv7+ ' or ' weapon-hit rows
//   (Blessed/Elemental Strikes) on a weapon OA, OR the Monk lv6 Empowered
//   Strikes / Unarmed Fighting unarmed faces on an unarmed OA
//   (damageTypeModifiers step).
//
// The pausing step below returns a per-test pause result on the REAL
// actionPipeline engine — the pause/stash/route chain is the subject, so only
// the module boundaries are mocked (the standaloneCantripPicker shape). The
// synthesis continuations are byte-mirrors of the hook lane's pendingDamage
// handlers (useModalHandlers.js) — the latch stamps + composition are pinned
// here against the seam's own proceedWithDamage closure.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const grv = vi.fn();
const srv = vi.fn();
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (...args) => grv(...args),
  setRuntimeValue: (...args) => srv(...args),
}));

const getCombatContext = vi.fn();
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: (...args) => getCombatContext(...args),
}));

const addEntry = vi.fn(() => Promise.resolve({}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: (...args) => addEntry(...args),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  executeAttackRiderManeuver: vi.fn(),
  applyManeuveringAllyGrant: vi.fn(),
}));

// The seam's executeActionManeuvers import (B4-4b) transitively loads
// combatSuperiorityUtils → applyDamage → sleepService → automation/index, which
// reads `handle` off the combatSuperiorityHandler mock (absent → collection
// error). The synthesis paths never touch spendSuperityDieOnConfirm, so the
// chain-root module is mocked at the boundary (the standaloneCantripPicker
// repair's twin).
vi.mock('../../services/automation/handlers/class-fighter-rogue/executeActionManeuvers.js', () => ({
  spendSuperityDieOnConfirm: vi.fn(),
}));

// #38 (2026-12-21) mock-completeness repair — the seam's applyMasteryEffect import
// (weaponMasteryHandler.js — the tacticalMaster confirm lane, #38 resume-wiring)
// transitively loads executeManeuver → applyDamage → sleepService → automation/index,
// which reads `handle` off the combatSuperiorityHandler mock above (absent → vitest
// collection error). These tests never apply a mastery effect, so the chain-root
// module is mocked at the boundary (the executeActionManeuvers repair's twin; the
// cunningStrikeResume weaponMasteryHandler mock is the committed template).
vi.mock('../../services/automation/handlers/combat/weaponMasteryHandler.js', () => ({
  applyMasteryEffect: vi.fn(() => Promise.resolve()),
}));

// B3 (fixpass#1137): the standalone EA face's save-or-move leg — mocked at the
// boundary so the synthesis pause's onChoose/onSkip wiring is pinned deterministically
// (the service's own contract lives in elementalStrikesHandler.test.js).
const applyElementalStrikesSave = vi.fn(() => Promise.resolve());
vi.mock('../../services/automation/handlers/combat/elementalStrikesHandler.js', () => ({
  applyElementalStrikesSave: (...args) => applyElementalStrikesSave(...args),
}));

// Deterministic round for the latch stamps (the real reader is cache-backed).
vi.mock('../../services/encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 3),
  getCombatContext: (...args) => getCombatContext(...args),
}));

// The pause result is per-test (globalThis-driven): the seed step mutates ctx
// with the rolled damage face, then returns the pause result so the runner
// snapshots formula/total/rolls/modifier + the step's data + the modal.
vi.mock('../../services/combat/steps/index.js', async () => {
  const { createPipeline } = await vi.importActual('../../services/combat/actionPipeline.js');
  return {
    buildPipelineForAction: vi.fn(() => {
      const pipeline = createPipeline();
      pipeline.step({
        name: 'seedAndPause',
        subscribe: 'housekeeping:do',
        emit: 'pause:done',
        condition: () => true,
        handler: async (ctx) => {
          ctx.formula = '1d8 [bludgeoning]';
          ctx.total = 5;
          ctx.rolls = [5];
          ctx.modifier = 2;
          return globalThis.__B48_PAUSE__;
        },
      });
      return pipeline;
    }),
  };
});

import { resolveAttackDamageStandalone } from './useAttackDamageResolution.js';

const CAMPAIGN = 'test-campaign';
const playerStats = {
  name: 'Thorin',
  level: 5,
  proficiency: 3, // honest producer PB (level 5 → floor(4/4)+2 = 3) — the eager level/PB gate (gated.md item 9) refuses a row without one, which would break these lanes' QUIET pins
  abilities: [
    { name: 'Strength', bonus: 3 },
    { name: 'Wisdom', bonus: 3 },
  ],
  automation: { actions: [], passives: [] },
};
const attack = { name: 'Longsword', damageType: 'Slashing' };
const ctxOverrides = { targetName: 'Goblin 1' };

const run = async (setModalState, rollDamage) => {
  // FRESH attack copy per run: the pause snapshot carries ctx.attack by
  // reference and the modifier/elementalStrikes faces rewrite attack.damageType
  // IN PLACE — a shared object would leak the mutation into later tests.
  await resolveAttackDamageStandalone({ ...attack }, ctxOverrides, {
    playerStats, campaignName: CAMPAIGN, setPopupHtml: vi.fn(), rollDamage, setModalState,
  });
};

const routedPayload = (setModalState, key) =>
  setModalState.mock.calls.map(([s]) => s[key]).find(Boolean);

describe('B4-8 standalone seam — divineFury synthesis pause', () => {
  let setModalState;
  let rollDamage;

  beforeEach(() => {
    vi.clearAllMocks();
    setModalState = vi.fn();
    rollDamage = vi.fn();
    globalThis.__B48_PAUSE__ = {
      data: { _divineFuryPending: true, bonusExpr: '1d6 + 2', bonusTotal: 7, bonusRolls: [4, 3] },
      modal: { type: 'divineFury', props: { damageType: 'Necrotic or Radiant' } },
    };
  });

  it('routes the pause to divineFuryChoice with the wired faces + data-driven type', async () => {
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'divineFuryChoice');
    expect(payload).toBeTruthy();
    expect(payload.damageType).toBe('Necrotic or Radiant');
    expect(typeof payload.onChoose).toBe('function');
    expect(typeof payload.onSkip).toBe('function');
    // The synthesis face does NOT resume the pipeline (not an approved resume
    // pause) — the chain is abandoned; damage lands via proceedWithDamage.
    expect(rollDamage).not.toHaveBeenCalled();
  });

  it('onChoose stamps the record latch + composes the bonus + lands the damage', async () => {
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'divineFuryChoice');
    payload.onChoose('Radiant');
    // Canonical { round, activeCreature } record latch (the #847 convergence).
    expect(srv).toHaveBeenCalledWith('Thorin', '_divineFuryUsedRound', { round: 3, activeCreature: 'Thorin' }, CAMPAIGN);
    expect(setModalState).toHaveBeenCalledWith({ divineFuryChoice: null });
    expect(rollDamage).toHaveBeenCalledTimes(1);
    const arg = rollDamage.mock.calls[0][0];
    expect(arg.formula).toBe('1d8 [bludgeoning] + 1d6 + 2 [radiant]');
    expect(arg.total).toBe(12);
    expect(arg.rolls).toEqual([5, 4, 3]);
    expect(arg.modifier).toBe(2);
  });

  it('onSkip lands the BASE formula (no bonus, no latch burn) — the hook-twin face', async () => {
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'divineFuryChoice');
    payload.onSkip();
    // Skip stamps NOTHING (the bonus was never chosen/landed) — zero writes at all.
    expect(srv).not.toHaveBeenCalled();
    expect(setModalState).toHaveBeenCalledWith({ divineFuryChoice: null });
    const arg = rollDamage.mock.calls[0][0];
    expect(arg.formula).toBe('1d8 [bludgeoning]');
    expect(arg.total).toBe(5);
  });
});

describe('B4-8 standalone seam — damageTypeChoice synthesis pause (generic weapon-hit face)', () => {
  let setModalState;
  let rollDamage;

  beforeEach(() => {
    vi.clearAllMocks();
    setModalState = vi.fn();
    rollDamage = vi.fn();
    globalThis.__B48_PAUSE__ = {
      data: { _weaponHitPending: true, bonusExpr: '1d8', bonusTotal: 6, bonusRolls: [6], _weaponHitOnceKey: '_Blessed_Strikes_usedRound' },
      modal: { type: 'damageTypeChoice', props: { title: 'Blessed Strikes — Damage Type', types: ['Necrotic', 'Radiant'] } },
    };
  });

  it('routes the pause to damageTypeChoice with the wired faces', async () => {
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'damageTypeChoice');
    expect(payload).toBeTruthy();
    expect(payload.title).toBe('Blessed Strikes — Damage Type');
    expect(payload.types).toEqual(['Necrotic', 'Radiant']);
    expect(typeof payload.onChoose).toBe('function');
    expect(typeof payload.onSkip).toBe('function');
    expect(rollDamage).not.toHaveBeenCalled();
  });

  it('onChoose stamps the record once key + appends the bonus', async () => {
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'damageTypeChoice');
    payload.onChoose('Radiant');
    // B5-1 convergence (2026-12-20): the generic face stamps the canonical
    // { round, activeCreature } record via recordStamp (the hook twin
    // handleGenericDamageTypeChoice converged in the same change) — formerly BARE.
    expect(srv).toHaveBeenCalledWith('Thorin', '_Blessed_Strikes_usedRound', { round: 3, activeCreature: 'Thorin' }, CAMPAIGN);
    expect(setModalState).toHaveBeenCalledWith({ damageTypeChoice: null });
    const arg = rollDamage.mock.calls[0][0];
    expect(arg.formula).toBe('1d8 [bludgeoning] + 1d8 [radiant]');
    expect(arg.total).toBe(11);
    expect(arg.rolls).toEqual([5, 6]);
  });

  it('onSkip lands the base (no once-key stamp) — the hook-twin skip', async () => {
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'damageTypeChoice');
    payload.onSkip();
    expect(srv).not.toHaveBeenCalled();
    const arg = rollDamage.mock.calls[0][0];
    expect(arg.formula).toBe('1d8 [bludgeoning]');
    expect(arg.total).toBe(5);
  });
});

describe('B4-8 standalone seam — damageTypeChoice synthesis pause (modifier + unarmed-rider faces)', () => {
  let setModalState;
  let rollDamage;

  beforeEach(() => {
    vi.clearAllMocks();
    setModalState = vi.fn();
    rollDamage = vi.fn();
  });

  it('modifier face: rewrites the bracket + stamps the record latch', async () => {
    globalThis.__B48_PAUSE__ = {
      data: { _damageTypeModifier: { name: 'Empowered Strikes' } },
      modal: { type: 'damageTypeChoice', props: { title: 'Empowered Strikes — Damage Type', types: ['Force', 'Bludgeoning'] } },
    };
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'damageTypeChoice');
    payload.onChoose('Force');
    expect(srv).toHaveBeenCalledWith('Thorin', '_Empowered_Strikes_usedRound', { round: 3, activeCreature: 'Thorin' }, CAMPAIGN);
    const arg = rollDamage.mock.calls[0][0];
    // The bracket annotation is rewritten in place (the hook twin's replace).
    expect(arg.formula).toBe('1d8 [force]');
    expect(arg.total).toBe(5);
  });

  // Modifier + rider skip faces are the same onSkip shape (stamp the derived
  // latch key + land the base payload) — pinned as one parameterized row pair.
  it.each([
    {
      face: 'modifier',
      data: { _damageTypeModifier: { name: 'Empowered Strikes' } },
      latchKey: '_Empowered_Strikes_usedRound',
    },
    {
      // Skip consumes only the rider NAME for the latch key — the options
      // shape is irrelevant here (pinned on the choose face above).
      face: 'unarmed-rider',
      data: { _attackRider: { name: 'Enhanced Unarmed Strike' } },
      latchKey: '_Enhanced_Unarmed_Strike_usedRound',
    },
  ])('$face face skip: stamps the derived record latch + lands the base', async ({ data, latchKey }) => {
    globalThis.__B48_PAUSE__ = {
      data,
      modal: { type: 'damageTypeChoice', props: { title: 'Skip face', types: ['Force'] } },
    };
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'damageTypeChoice');
    payload.onSkip();
    expect(srv).toHaveBeenCalledWith('Thorin', latchKey, { round: 3, activeCreature: 'Thorin' }, CAMPAIGN);
    const arg = rollDamage.mock.calls[0][0];
    expect(arg.formula).toBe('1d8 [bludgeoning]');
    expect(arg.total).toBe(5);
  });

  it('unarmed-rider face: REPLACES the formula with the rolled rider + stamps the record latch', async () => {
    globalThis.__B48_PAUSE__ = {
      data: { _attackRider: { name: 'Enhanced Unarmed Strike', options: [{ name: '1d6 Damage', effect: 'damage_bonus', damageExpression: '1d6 + STR modifier', damageType: 'Bludgeoning' }] } },
      modal: { type: 'damageTypeChoice', props: { title: 'Enhanced Unarmed Strike', types: ['1d6 Damage', '1d8 Damage (No Weapons)'] } },
    };
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'damageTypeChoice');
    payload.onChoose('1d6 Damage');
    // W6(a) REPLACEMENT semantics + the record latch (the hook twin).
    expect(srv).toHaveBeenCalledWith('Thorin', '_Enhanced_Unarmed_Strike_usedRound', { round: 3, activeCreature: 'Thorin' }, CAMPAIGN);
    const arg = rollDamage.mock.calls[0][0];
    // The rider roll REPLACES the base — the formula is the resolved rider die
    // (token-folded '1d6 + STR modifier' → '1d6 + 3') with the rider's
    // damage type VERBATIM (the hook/step twins do not lowercase this face —
    // only the modifier face does), never the base '1d8 ...'.
    expect(arg.formula).toContain('[Bludgeoning]');
    expect(arg.formula).not.toContain('1d8');
    expect(arg.rolls).toHaveLength(1);
  });

  // ── fixpass#1159 (S87) — the option-label gate legs on THIS twin ─────────
  // The retired `|| 'same_as_weapon'` tail FABRICATED the declaration token as
  // the rider formula label whenever the option omitted damageType (corrupt-only:
  // the disk row authors an explicit 'Bludgeoning'). The validate-first gate
  // (#1148 ordering) refuses loud and falls through to base() — the record latch
  // stays UNTOUCHED (#1148 doctrine: re-armable).
  it('unarmed-rider face refuses a typeless option label LOUDLY — base lands, latch untouched (no borrow-on-absent: named rider + typed attack present)', async () => {
    // MUTANT: restore the `|| 'same_as_weapon'` tail → the formula reddens to a
    // rider-replaced '[same_as_weapon]' face AND the latch is consumed on a face
    // that must refuse.
    globalThis.__B48_PAUSE__ = {
      data: { _attackRider: { name: 'Enhanced Unarmed Strike', options: [{ name: '1d6 Damage', effect: 'damage_bonus', damageExpression: '1d6 + STR modifier' }] } },
      modal: { type: 'damageTypeChoice', props: { title: 'Enhanced Unarmed Strike', types: ['1d6 Damage'] } },
    };
    await run(setModalState, rollDamage);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const payload = routedPayload(setModalState, 'damageTypeChoice');
      payload.onChoose('1d6 Damage');
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('no resolvable damage-type label'));
      expect(String(errSpy.mock.calls[0][0])).toContain('same_as_weapon');
      // The base payload lands untouched (no rider composition at all).
      const arg = rollDamage.mock.calls[0][0];
      expect(arg.formula).toBe('1d8 [bludgeoning]');
      expect(arg.total).toBe(5);
      expect(srv).not.toHaveBeenCalledWith('Thorin', '_Enhanced_Unarmed_Strike_usedRound', expect.anything(), CAMPAIGN);
    } finally {
      errSpy.mockRestore();
    }
  });

  it('unarmed-rider face resolves a DECLARED same_as_weapon through the rider name leg as authored — quiet, replacement intact', async () => {
    // fixpass#1159 ADD (#1148's resolver shape — the rider's OWN name wins as the
    // label). The disk row never declares the token, so this leg is
    // hand-built-runtime coverage (the twin legs are pinned on the hook lane's
    // useModalHandlers-damage.test.js).
    globalThis.__B48_PAUSE__ = {
      data: { _attackRider: { name: 'Enhanced Unarmed Strike', options: [{ name: '1d6 Damage', effect: 'damage_bonus', damageExpression: '1d6 + STR modifier', damageType: 'same_as_weapon' }] } },
      modal: { type: 'damageTypeChoice', props: { title: 'Enhanced Unarmed Strike', types: ['1d6 Damage'] } },
    };
    await run(setModalState, rollDamage);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const payload = routedPayload(setModalState, 'damageTypeChoice');
      payload.onChoose('1d6 Damage');
      expect(errSpy).not.toHaveBeenCalled();
      expect(srv).toHaveBeenCalledWith('Thorin', '_Enhanced_Unarmed_Strike_usedRound', { round: 3, activeCreature: 'Thorin' }, CAMPAIGN);
      const arg = rollDamage.mock.calls[0][0];
      expect(arg.formula).toContain('[Enhanced Unarmed Strike]');
      expect(arg.formula).not.toContain('1d8');
      expect(arg.rolls).toHaveLength(1);
    } finally {
      errSpy.mockRestore();
    }
  });

  // The DECLARED same_as_weapon's SECOND authored leg (useAttackDamageResolution.js
  // unarmedOptionDamageLabel): no rider name → the attack row's OWN damageType,
  // lowercased. The rider name is the EMPTY STRING, not undefined — a truly
  // nameless rider crashes the pre-existing latch-key construction
  // (`_attackRider.name.replace`), a recorded pre-existing face in the hook
  // twin's file; '' keeps the key construction valid (the hook twin pins the
  // same shape).
  it('unarmed-rider face resolves DECLARED same_as_weapon through the attack-row leg — borrowed type lowercased, quiet, replacement intact', async () => {
    globalThis.__B48_PAUSE__ = {
      data: { _attackRider: { name: '', options: [{ name: '1d6 Damage', effect: 'damage_bonus', damageExpression: '1d6 + STR modifier', damageType: 'same_as_weapon' }] } },
      modal: { type: 'damageTypeChoice', props: { title: 'Enhanced Unarmed Strike', types: ['1d6 Damage'] } },
    };
    await run(setModalState, rollDamage);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const payload = routedPayload(setModalState, 'damageTypeChoice');
      payload.onChoose('1d6 Damage');
      expect(errSpy).not.toHaveBeenCalled();
      // The nameless rider's latch key degenerates to '__usedRound' (the
      // pre-existing key construction — the hook twin pins the identical shape).
      expect(srv).toHaveBeenCalledWith('Thorin', '__usedRound', { round: 3, activeCreature: 'Thorin' }, CAMPAIGN);
      const arg = rollDamage.mock.calls[0][0];
      // The attack row's damageType 'Slashing' borrowed LOWERCASED.
      expect(arg.formula).toContain('[slashing]');
      expect(arg.formula).not.toContain('1d8');
      expect(arg.rolls).toHaveLength(1);
    } finally {
      errSpy.mockRestore();
    }
  });

  // B3 (fixpass#1137): the Elemental Strikes standalone face — swaps the type with NO
  // once-per-turn latch (the book grants the choice on EVERY hit) and forces the shared
  // save-or-move leg.
  it('elementalStrikes face: rewrites the bracket (NO latch) + forces the save leg', async () => {
    globalThis.__B48_PAUSE__ = {
      data: { _elementalStrikes: { featureName: 'Elemental Attunement', saveType: 'STR', saveDc: 15, targetName: 'Goblin 1' } },
      modal: { type: 'damageTypeChoice', props: { title: 'Elemental Strikes — Damage Type', types: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'] } },
    };
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'damageTypeChoice');
    payload.onChoose('Fire');
    // NO once-per-turn latch is stamped (contrast the modifier/rider faces above).
    expect(srv).not.toHaveBeenCalled();
    const arg = rollDamage.mock.calls[0][0];
    expect(arg.formula).toBe('1d8 [fire]');
    expect(arg.total).toBe(5);
    expect(applyElementalStrikesSave).toHaveBeenCalledWith({
      targetName: 'Goblin 1',
      saveType: 'STR',
      saveDc: 15,
      playerName: 'Thorin',
      featureName: 'Elemental Attunement',
      campaignName: CAMPAIGN,
    });
  });

  it('elementalStrikes face skip: lands the base + forces NO save', async () => {
    globalThis.__B48_PAUSE__ = {
      data: { _elementalStrikes: { featureName: 'Elemental Attunement', saveType: 'STR', saveDc: 15, targetName: 'Goblin 1' } },
      modal: { type: 'damageTypeChoice', props: { title: 'Elemental Strikes — Damage Type', types: ['Fire'] } },
    };
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'damageTypeChoice');
    payload.onSkip();
    expect(srv).not.toHaveBeenCalled();
    const arg = rollDamage.mock.calls[0][0];
    expect(arg.formula).toBe('1d8 [bludgeoning]');
    expect(applyElementalStrikesSave).not.toHaveBeenCalled();
  });
});