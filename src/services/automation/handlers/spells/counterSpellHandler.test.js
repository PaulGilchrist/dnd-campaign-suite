// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── QUAD seam map — counterSpellHandler.js ─────────────────────────────
// Subject is LIVE: automation/index.js imports `handle` (l.201) and registers
// it as `reaction_counterspell` in the dispatch table (l.525). Reaction
// CAST-1, CON save vs the attacker.
//
// THIS FILE (#1896) — MAIN lane: handle() up to (but NOT including)
// handleSaveResult.
//   • validation gates (7): no combat context / no lastAttack / no spell
//     detected / no attacker / self-cast / attacker not in combat / caster
//     beyond range — exact refusal popup envelopes, and every gate returns
//     before ANY side effect (no build SaveDc, no prompt, no ledger write,
//     no log, no listener; the it.each rows additionally pin that NO row
//     short-circuited before the range leg consults isWithinRange). The
//     no-spell row is the fixpass#401 PLAIN WEAPON ATTACK regression: the
//     pre-fix looksLikeSpellAttack probe admitted EVERY attackName stamp
//     (storeCampaignLastAttack carries the weapon name), so a Longsword
//     swing burned the reaction + slot; the probe is now spellOriginLastAttack.
//     The self-cast + out-of-range faces are the fixpass#401 remainder 1
//     (PP172) legs: self-cast = the holder's own spell stamp (event-class/
//     actor-identity, the #398 gateNearbySpellCast self-leg canon — pinned
//     in the it.each table); range = the row's declared 60 ft proximity
//     (§42 gridless-lenient isWithinRange; the out-of-range refusal + the
//     both-range-legs call census live in the dedicated describe below).
//   • spell detection (fixpass#401): the spellOriginLastAttack event-class
//     probe (monsterSpellReflection MA-1488 byte-mirror of the MA-0013
//     isSpellOriginLastAttack seam). This lane pins the HANDLER's wiring of
//     the real predicate + spell-name resolution ('unknown spell' when
//     unnamed) with two representative faces (named MA-0245 damageSchool
//     default + unnamed spell-save). The predicate's individual OR-clause
//     branches are NOT re-pinned here — they are canonical in
//     MonsterCardHelpers.gated-reaction.test.js (one admit row per OR
//     clause) and exercised through real code by reactionDamageHandler.test
//     + monsterSpellReflection.test. The plain-weapon refusal face is pinned
//     in the validation-gates block.
//   • save prompt creation + spell-level honesty: buildSaveDc(auto,
//     playerStats) inputs; saveType hardcoded 'CON' even when the
//     automation declares DEX (the source performs NO spell-level comparison
//     in this chain — no auto-counter/auto-fail path for equal/lower-level
//     spells); metamagicHeighten disadvantage; the initial ability_use
//     trigger log (full string).
//   • feature-name resolution: action.name override flows into the popup
//     name + trigger log; falsy name falls back to 'Counterspell'. The
//     canonical accept-path popup envelope (incl. resolved: true) is pinned
//     by the spell-detection named face.
// Owned elsewhere — not re-pinned here: handleSaveResult reactions,
// rollback args, broadcast payload and promptId guard (#1893); addEntry
// rejections, service-failure propagation, and the FLAGGED rollback-rejection
// listener leak — current contract reviewed from this lane 2026-10-16,
// stays pinned there, remains unfixed (#1894); Spell Breaker refund economy
// and the CLA-322 reaction-spent latch refuse/stamp/re-arm lifecycle,
// incl. the fresh-round latch stamp (#1895). No game timers — this lane
// never FIRES the captured listener; listeners are de-armed in afterEach.
// ─────────────────────────────────────────────────────────────────────────

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  findLastAttack: vi.fn(),
  rollbackSpellEffects: vi.fn(),
}));

// fixpass#401 remainder 1 (PP172): the lane now consults isWithinRange (the
// 60-ft range leg) — the family test idiom mocks the proximity module so the
// call census is deterministic (the real check is §42 gridless-lenient:
// unpositioned/gridless rigs pass, positioned rigs measure).
vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './counterSpellHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack, rollbackSpellEffects } from '../../common/damageRollback.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const PROMPT_ID = 'main-prompt';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Counterspell',
    // nested automation overrides MERGE; callers keep untouched fields
    automation: {
      type: 'counterspell',
      saveType: 'CON',
      ...automation,
    },
  };
}

function makeCombatContext(overrides = {}) {
  return {
    round: 1,
    creatures: [
      { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
      { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 22 },
      { name: 'TestCaster', gridX: 5, gridY: 10 },
    ],
    players: [
      { name: 'TestCaster', gridX: 5, gridY: 10 },
    ],
    placedItems: [],
    ...overrides,
  };
}

function makeLastAttack(overrides = {}) {
  const { attackEvent: attackEventOverrides = {}, ...rest } = overrides;
  return {
    attackEvent: {
      attackerName: 'Goblin',
      targetName: 'TestCaster',
      // fixpass#401: spell-origin stamp fields — the production MA-0245
      // spell-attack shape (storeCampaignLastAttack + the SP-112 school
      // carry): the handler's probe (spellOriginLastAttack) admits
      // spell-origin events only; a plain weapon stamp carries neither.
      rollType: 'attack',
      damageSchool: 'Evocation',
      damageFormula: '3d6',
      damageName: 'Fire Bolt',
      attackName: 'Fire Bolt',
      saveType: null,
      primaryDamage: 9,
      secondaryDamage: 0,
      affectedTargets: ['TestCaster'],
      statusEffects: null,
      // attackEvent overrides MERGE (caller keeps untouched identity fields)
      ...attackEventOverrides,
    },
    attackerName: 'Goblin',
    targetName: 'TestCaster',
    primaryDamage: 9,
    secondaryDamage: 0,
    totalDamage: 9,
    damageTypes: ['Fire'],
    ...rest,
  };
}

// Capture every 'save-result' registration this lane makes and de-arm it in
// afterEach — the main lane arms the prompt but never resolves it (save
// results are #1893's lane), so leaked listeners can't fire into later tests.
let addEventListenerSpy;

function armedListeners() {
  return addEventListenerSpy.mock.calls.filter(call => call[0] === 'save-result');
}

// ── Tests ──────────────────────────────────────────────────────

describe('counterSpellHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Re-arm happy-path defaults every test (clearAllMocks drains them).
    // getRuntimeValue stays a bare vi.fn() → undefined → latch reads as
    // round 0, so the fresh trigger (round 1) is never refused.
    getCombatContext.mockResolvedValue(makeCombatContext());
    findLastAttack.mockResolvedValue(makeLastAttack());
    buildSaveDc.mockReturnValue(15);
    createSaveListener.mockReturnValue({ promptId: PROMPT_ID });
    rollbackSpellEffects.mockResolvedValue({ logDescription: '' });
    // fixpass#401 remainder 1: the range leg passes by default (§42
    // gridless-lenient face) — the out-of-range refusal arms false itself.
    isWithinRange.mockResolvedValue(true);
    addEventListenerSpy = vi.spyOn(window, 'addEventListener');
  });

  afterEach(() => {
    armedListeners().forEach(([, cb]) => window.removeEventListener('save-result', cb));
    addEventListenerSpy.mockRestore();
  });

  describe('validation gates', () => {
    it.each([
      [
        'no combat context',
        () => getCombatContext.mockResolvedValue(null),
        'Counterspell requires an active combat. Select a creature in combat and try again.',
      ],
      [
        'no recent attack',
        () => findLastAttack.mockResolvedValue({ attackEvent: null }),
        'Counterspell — No recent attack to counter.',
      ],
      [
        // fixpass#401 regression (the filed fail-open): a PLAIN WEAPON ATTACK
        // press — the storeCampaignLastAttack weapon shape (attackName carries
        // the weapon name, rollType 'attack', no spell-origin field). Pre-fix
        // the looksLikeSpellAttack probe ADMITTED it via the attackName leg
        // and burned the reaction + slot; the spellOriginLastAttack probe
        // refuses it with the lane's own no-spell token.
        'plain weapon attack (the Longsword swing — every attack stamp carries attackName)',
        () => findLastAttack.mockResolvedValue(makeLastAttack({
          attackEvent: {
            attackName: 'Longsword',
            damageName: null,
            damageFormula: null,
            saveType: null,
            rollType: 'attack',
            damageSchool: null,
          },
        })),
        'Counterspell — No spell detected in the most recent attack.',
      ],
      [
        'no attacker identified',
        () => findLastAttack.mockResolvedValue(makeLastAttack({
          attackEvent: { attackerName: null },
        })),
        'Counterspell — Could not identify the spellcaster.',
      ],
      [
        // fixpass#401 remainder 1 (PP172): the SELF-CAST leg — the holder's
        // OWN spell stamp (a PC save-cast stamps attackerName = the PC, the
        // savePath CLA-037 shape). Pre-fix the press was ADMITTED against
        // the holder's own cast and rolled the holder's own spell back (the
        // #398 event-class/actor-identity face). Refuses BEFORE the range
        // leg — the shared block pins isWithinRange was not consulted.
        'self-cast (the holder\'s own spell stamp)',
        () => findLastAttack.mockResolvedValue(makeLastAttack({
          attackEvent: { attackerName: 'TestCaster' },
        })),
        'Counterspell — you cannot trigger this reaction on yourself — the triggering spell must come from another creature.',
      ],
      [
        'attacker not in combat',
        () => findLastAttack.mockResolvedValue(makeLastAttack({
          attackEvent: { attackerName: 'Wizard' },
        })),
        'Counterspell — Wizard is not in combat.',
      ],
    ])('%s — exact refusal popup, zero side effects', async (_label, stub, description) => {
      stub();
      const action = makeAction();

      const result = await handle(action, makePlayerStats(), campaignName, null);

      // infoPopup envelope, strict
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Counterspell',
          description,
          automation: action.automation,
        },
      });

      // Every gate returns before DC resolution, prompt, ledger, logs,
      // listener arming, and rollback — and no row short-circuits past the
      // range leg into the isWithinRange consult (fixpass#401 remainder 1:
      // the self-cast leg refuses BEFORE the range check; the out-of-range
      // refusal itself is pinned in the dedicated describe below).
      expect(buildSaveDc).not.toHaveBeenCalled();
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(armedListeners()).toHaveLength(0);
      expect(rollbackSpellEffects).not.toHaveBeenCalled();
      expect(isWithinRange).not.toHaveBeenCalled();
    });
  });

  // fixpass#401 remainder 1 (PP172): the RANGE leg — the row declares 60 ft
  // in both rulesets (5e/2024 spells.json automation.range "60 ft"); pre-fix
  // isWithinRange was NEVER consulted in this lane, so a press from ANY
  // distance admitted. Both range-leg shapes are pinned: the data-driven
  // parse (rangeToFeet('60 ft') → 60, the out-of-range refusal below) and
  // the rules-known default (?? 60 when the automation carries no range —
  // the accepted-trigger census). The §42 gridless-lenient idiom: the mock
  // stands in for the real proximity check (unpositioned/gridless rigs pass).
  describe('range gate (fixpass#401 remainder 1 — the 60-ft proximity leg)', () => {
    it('consults isWithinRange once on an accepted trigger — holder, spellcaster, the rules-known 60 ft (no-range default leg)', async () => {
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(isWithinRange.mock.calls).toEqual([['TestCaster', 'Goblin', 60]]);
    });

    it('refuses a spellcaster beyond 60 ft — exact popup, zero side effects, data-driven range leg', async () => {
      isWithinRange.mockResolvedValue(false);
      const action = makeAction({ range: '60 ft' });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Counterspell',
          description: 'Counterspell — Goblin is not within 60 feet of you. Counterspell requires the spellcaster to be within 60 feet.',
          automation: action.automation,
        },
      });
      expect(isWithinRange).toHaveBeenCalledWith('TestCaster', 'Goblin', 60);

      // Gate returns before DC resolution, prompt, ledger (incl. the latch
      // stamp), logs, listener arming, and rollback — nothing spent.
      expect(buildSaveDc).not.toHaveBeenCalled();
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(armedListeners()).toHaveLength(0);
      expect(rollbackSpellEffects).not.toHaveBeenCalled();
    });
  });

  // fixpass#401: the probe is spellOriginLastAttack (event class). This lane
  // pins the HANDLER's wiring of the real predicate + spell-name resolution
  // with two representative faces: the named MA-0245 damageSchool default and
  // an unnamed spell-save ('unknown spell' fallback). The predicate's
  // individual OR-clause branches are canonical in
  // MonsterCardHelpers.gated-reaction.test.js (one admit row per OR clause)
  // and exercised through real code by reactionDamageHandler.test.js +
  // monsterSpellReflection.test.js — not re-pinned here. The plain-weapon
  // refusal face lives in the validation-gates block above.
  describe('spell detection (handler wiring of spellOriginLastAttack + name resolution)', () => {
    it.each([
      ['damageSchool-stamped spell attack (MA-0245 default)', {}, 'Fire Bolt'],
      ['unnamed spell-save (attackName null)', { damageFormula: null, attackName: null, damageSchool: null, rollType: 'spell-save' }, 'unknown spell'],
    ])('admits %s — spell resolves to \'%s\' full-string popup', async (_label, attackEvent, spellName) => {
      findLastAttack.mockResolvedValue(makeLastAttack({ attackEvent }));
      const action = makeAction();

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Counterspell',
          targetName: 'Goblin',
          description: `Goblin's '${spellName}' is being countered — Goblin must make a CON saving throw (DC 15).`,
          automation: action.automation,
        },
        resolved: true, // ledger #21 Design I — the counter COMMITTED (save prompt armed); resolution-leg pin
      });
      expect(createSaveListener).toHaveBeenCalledTimes(1);
      expect(armedListeners()).toHaveLength(1);
    });
  });

  // Spell-level honesty is folded into the CON-save pin below: the source
  // performs NO spell-level comparison in this chain (no auto-counter /
  // auto-fail path for equal/lower-level spells) and hardcodes saveType
  // 'CON' on the prompt regardless of auto.saveType — proven by driving a
  // DEX-declaring automation and asserting the prompt + copy are still CON.
  describe('save prompt creation', () => {
    it('arms the CON save prompt via buildSaveDc(auto, playerStats) — saveType hardcoded CON even when the automation declares DEX', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ saveType: 'DEX' });

      const result = await handle(action, ps, campaignName, null);

      expect(buildSaveDc).toHaveBeenCalledTimes(1);
      expect(buildSaveDc).toHaveBeenCalledWith(action.automation, ps);
      expect(createSaveListener).toHaveBeenCalledTimes(1);
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveType: 'CON',
        saveDc: 15,
        disadvantage: false,
      });
      // The user-facing copy still says CON even though the automation declared DEX
      expect(result.payload.description).toBe(
        "Goblin's 'Fire Bolt' is being countered — Goblin must make a CON saving throw (DC 15).");
    });

    it('arms with disadvantage when metaCtx.metamagicHeighten is set', async () => {
      const action = { ...makeAction(), metaCtx: { metamagicHeighten: true } };

      await handle(action, makePlayerStats(), campaignName, null);

      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveType: 'CON',
        saveDc: 15,
        disadvantage: true,
      });
    });

    it('logs the ability_use trigger with full composition and promptId', async () => {
      const action = makeAction();

      await handle(action, makePlayerStats(), campaignName, null);

      // Initial trigger log is the only log this lane writes
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestCaster',
        abilityName: 'Counterspell',
        description: "Counterspell triggered — Countering Goblin's 'Fire Bolt'. Goblin must make CON save (DC 15)",
        promptId: PROMPT_ID,
      });
    });
  });

  // The canonical accept-path popup envelope (name/targetName/description/
  // automation + resolved: true) is pinned by the spell-detection named face
  // above; this block pins feature-name resolution only.
  describe('feature name resolution', () => {
    it('uses action.name as the feature name when provided (popup + trigger log)', async () => {
      const action = { ...makeAction(), name: 'Heightened Counterspell' };

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.name).toBe('Heightened Counterspell');
      // Feature name flows into the trigger log too
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestCaster',
        abilityName: 'Heightened Counterspell',
        description: "Heightened Counterspell triggered — Countering Goblin's 'Fire Bolt'. Goblin must make CON save (DC 15)",
        promptId: PROMPT_ID,
      });
    });

    it('falls back to default name \'Counterspell\' when action.name is falsy', async () => {
      const action = { ...makeAction(), name: null };

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.name).toBe('Counterspell');
    });
  });
});
