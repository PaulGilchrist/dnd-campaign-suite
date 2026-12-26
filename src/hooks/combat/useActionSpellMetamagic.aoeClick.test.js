// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Lane: handleActionSpellDamageClick's AoE door — showSaveAttackAoeModal's
// payload population (range parsing, dcSuccess mapping, field defaults, shape
// guard + fallthrough), the door-only dispatch census (one modal open, zero
// attack/cast fall-through on the AoE path), and the S299 magicalAmbush
// threading stamp. Sibling lanes own everything else
// (castClick/attackClick/confirm/skip/modalRouting); the ambush resolver
// itself is exhaustively pinned in
// execution/index.magicalAmbushTransport.test.js — this file proves only the
// door's threading contract.
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useActionSpellMetamagic } from './useActionSpellMetamagic.js';
// S299: the cast-seam resolver twin the door stamps into the payload —
// imported here to CONTROL the mock face (the vi.mock below overrides it).
import { resolveMagicalAmbushContextOrDegrade } from '../../services/rules/spells/spellCastService/execution/index.js';
import {
  makeHookProps,
  makeAttack,
  makePlayerStats,
  setupBeforeEach,
} from './useActionSpellMetamagic.test-utils.js';

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/spellCastService.js', () => ({
  executeSpellCast: vi.fn(() => Promise.resolve(null)),
}));

// S299: the cast-seam resolver edge — partial-mock idiom (family rec :50
// importActual spread): the real execution/index.js graph stays real, the
// resolver twin is overridden so the door pins control the signal face.
// Default null = the honest-absence face (no magical_ambush passive). The
// resolver itself is pinned exhaustively in
// execution/index.magicalAmbushTransport.test.js — these pins prove only
// the door's threading contract (signal → payload key, null → ABSENT).
vi.mock('../../services/rules/spells/spellCastService/execution/index.js', async (importActual) => ({
  ...(await importActual()),
  resolveMagicalAmbushContextOrDegrade: vi.fn(() => null),
}));

const { executeSpellCast } = await import('../../services/rules/spells/spellCastService.js');

// ── Click harness ────────────────────────────────────────────────────────────
// Renders the hook and clicks handleActionSpellDamageClick with an AoE
// attack; returns the captured saveAttackAoeModal (or null when no modal
// opened) plus the props for downstream assertions.

async function clickAoE(attackOverrides = {}, propsOverrides = {}) {
  const setModalState = vi.fn();
  const props = makeHookProps({ setModalState, ...propsOverrides });
  const { result } = renderHook(() => useActionSpellMetamagic(props));
  const attack = makeAttack(attackOverrides);

  await act(async () => {
    result.current.handleActionSpellDamageClick(attack);
  });

  const call = setModalState.mock.calls[0];
  return {
    modal: call ? call[0].saveAttackAoeModal : null,
    opened: setModalState.mock.calls.length > 0,
    attack,
    props,
    result,
  };
}

describe('useActionSpellMetamagic - handleActionSpellDamageClick - area of effect', () => {
  setupBeforeEach();

  // ── Modal population ─────────────────────────────────────────────────────

  it('opens saveAttackAoeModal fully populated from a 2024 Fireball attack', async () => {
    // Mirrors the 2024 data shape in public/data/2024/spells.json
    // (area_of_effect.shape) and the 5e fallback range default of 15 feet.
    const { modal, props, result } = await clickAoE({
      area_of_effect: { shape: 'sphere', size: '20-foot-radius' },
      saveDc: 15,
      saveSuccess: 0.5,
      damage: '8d6',
      damageType: 'fire',
      saveType: 'DEX',
      range: '150 feet',
    });

    expect(modal.shape).toBe('sphere');
    expect(modal.range).toBe(150);
    expect(modal.damage).toBe('8d6');
    expect(modal.damageType).toBe('fire');
    expect(modal.saveType).toBe('DEX');
    expect(modal.saveDc).toBe(15);
    expect(modal.dcSuccess).toBe('half');
    expect(modal.action.name).toBe('Fireball');
    expect(modal.action.automation).toEqual({});
    expect(modal.action.spell.name).toBe('Fireball');
    expect(modal.playerStats).toEqual({
      name: 'TestSorcerer',
      class: { name: 'Sorcerer' },
      level: 5,
    });
    expect(modal.campaignName).toBe('test-campaign');
    // Door-only dispatch census: the AoE click opens the modal EXACTLY once
    // and stops — no fall-through to the plain attack lane or the cast seams.
    // A missing `return` after the modal open (resolveSpellDamage's guard
    // line) would double-dispatch (modal + cast), invisible to every other
    // assertion here; the S299 premise "the door never reaches
    // executeSpellCast" is pinned on this click too.
    expect(props.setModalState).toHaveBeenCalledTimes(1);
    expect(props.handleAttackClick).not.toHaveBeenCalled();
    expect(executeSpellCast).not.toHaveBeenCalled();
    // The AoE modal owns metamagic selection downstream — this lane must
    // not queue pendingActionMetamagic (see sibling confirm/skip lanes).
    expect(result.current.pendingActionMetamagic).toBeNull();
  });

  // ── Range parsing ────────────────────────────────────────────────────────

  it('parses range into feet for every range form', async () => {
    const cases = [
      ['30 feet', 30],       // unit suffix with space
      ['60ft', 60],          // unit suffix without space
      ['Self', 0],           // Self is range 0
      ['Self (10-foot radius)', 10], // number embedded in Self text
      [60, 60],             // numeric range passes through
      [undefined, 15],      // missing range falls back to 15 feet
    ];

    for (const [range, expected] of cases) {
      const { modal, opened } = await clickAoE({
        area_of_effect: { shape: 'sphere' },
        range,
      });
      expect(opened, `range ${JSON.stringify(range)}`).toBe(true);
      expect(modal.range, `range ${JSON.stringify(range)}`).toBe(expected);
    }
  });

  // ── Save DC and DC success ───────────────────────────────────────────────

  it('maps saveSuccess values to dcSuccess', async () => {
    const cases = [
      [0, 'none'],
      [0.5, 'half'],
      [1, 1],               // non-half/non-none values pass through
      [undefined, undefined],
    ];

    for (const [saveSuccess, expected] of cases) {
      const { modal } = await clickAoE({
        area_of_effect: { shape: 'sphere' },
        saveSuccess,
      });
      expect(modal.dcSuccess, `saveSuccess ${saveSuccess}`).toBe(expected);
    }
  });

  it('falls back to playerStats.spellAbilities.saveDc when attack.saveDc is missing', async () => {
    const { modal } = await clickAoE(
      { area_of_effect: { shape: 'sphere' } },
      { playerStats: makePlayerStats({ spellAbilities: { saveDc: 17 } }) },
    );
    expect(modal.saveDc).toBe(17);
  });

  // ── Defaults for missing damage fields ───────────────────────────────────

  it('defaults damage, damageType, and saveType when missing; saveDc stays honestly absent', async () => {
    const { modal } = await clickAoE({ area_of_effect: { shape: 'sphere' } });
    expect(modal.damage).toBe('0');
    expect(modal.damageType).toBe('');
    expect(modal.saveType).toBe('DEX');
    // No attack.saveDc and no spellAbilities.saveDc → the key stays undefined
    // (honest absence — the modal consumer owns the DC fallback).
    expect(modal.saveDc).toBeUndefined();
  });

  // ── Shape detection ──────────────────────────────────────────────────────

  it('accepts every recognized area shape, including aoe.type fallback', async () => {
    const shapes = ['emanation', 'cone', 'line', 'sphere', 'cube', 'cylinder', 'square', 'circle', 'wall', 'cage', 'floor', 'area'];
    for (const shape of shapes) {
      const { modal, opened } = await clickAoE({ area_of_effect: { shape } });
      expect(opened, `shape ${shape}`).toBe(true);
      expect(modal.shape, `shape ${shape}`).toBe(shape);
    }

    // 5e spells.json stores the shape under area_of_effect.type
    const viaType = await clickAoE({ area_of_effect: { type: 'cone', size: '30-foot' } });
    expect(viaType.modal.shape).toBe('cone');
  });

  // ── Guards: no modal, fall through to handleAttackClick ──────────────────

  it('does not open a modal for unrecognized or missing area_of_effect, falls through to handleAttackClick, and never consults the ambush resolver', async () => {
    const guards = [
      { shape: 'unknown_shape' }, // unrecognized string
      { shape: 1 },                // numeric shape rejected after String()
      { type: 'pyramid' },       // unrecognized type
      null,                        // explicit null AoE
      undefined,                   // missing AoE
    ];

    for (const aoe of guards) {
      const { opened, props, attack } = await clickAoE({ area_of_effect: aoe });
      expect(opened, `aoe ${JSON.stringify(aoe)}`).toBe(false);
      // Default sorcerer stats have no matching prepared spell, so the
      // non-AoE attack falls back to the plain attack-click lane.
      expect(props.handleAttackClick, `aoe ${JSON.stringify(aoe)}`).toHaveBeenCalledWith(attack);
    }

    // The shape guard runs BEFORE the magicalAmbush stamp — a non-AoE click
    // is zero-resolver-reads (S299 threading contract, absence face).
    expect(resolveMagicalAmbushContextOrDegrade).not.toHaveBeenCalled();
  });

  it('skips the modal and queues nothing when setModalState prop is null — the click still falls through to handleAttackClick', async () => {
    const { opened, result, props, attack } = await clickAoE(
      { area_of_effect: { shape: 'sphere', size: '20-foot-radius' } },
      { setModalState: null },
    );
    expect(opened).toBe(false);
    expect(result.current.pendingActionMetamagic).toBeNull();
    // The guard refuses the MODAL, not the click: the attack proceeds down
    // the plain attack lane (no prepared spell on default stats).
    expect(props.handleAttackClick).toHaveBeenCalledWith(attack);
  });
});

// ── S299 (owner ruling 2026-12-23 — Class C family-extension of S287/S296) ──
// The cast-less modal-open door: this chip click IS the action-spell cast
// (CharActions' "SINGLE ENTRY POINT for action spell casting" for save-DC
// spells), but the door never reaches executeSpellCast — no metaCtx, no
// CLA-219 stamp. The signal is resolved AT THE DOOR (the exported fix#126
// degrade twin — reused as-is, never forked) and stamped into the payload —
// the exact shape S296 threads via savePath's buildSaveAttackAoePopup into
// this same modal (which folds it per-creature: computeNpcSave +
// promptDisadvantage → ambushDisadvantagesCreature). targetName is null —
// no target exists at modal-open (the picker selects them): the AREA-lane
// shape (S287 Decision 1ii) — 2014 per-observer coverage rides
// hiddenFromAll/hiddenFrom; 2024 armed is target-independent.
describe('useActionSpellMetamagic - showSaveAttackAoeModal - Magical Ambush threading (S299)', () => {
  setupBeforeEach();

  it('honest absence: resolver null → the magicalAmbush key is ABSENT (the fold stays byte-inert), and the resolver is consulted exactly once with (playerStats, campaignName, null) — no target at modal-open (AREA-lane shape)', async () => {
    const { modal, opened } = await clickAoE({ area_of_effect: { shape: 'sphere' } });
    expect(opened).toBe(true);
    expect(modal).not.toHaveProperty('magicalAmbush');
    expect(resolveMagicalAmbushContextOrDegrade).toHaveBeenCalledTimes(1);
    expect(resolveMagicalAmbushContextOrDegrade).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'TestSorcerer' }),
      'test-campaign',
      null,
    );
  });

  it.each([
    ['2024 armed context (target-independent)', { mode: 'invisible', armed: true, hiddenFromAll: false, hiddenFrom: [] }],
    ['2014 hidden-from-cover context (per-observer)', { mode: 'hidden', armed: false, hiddenFromAll: false, hiddenFrom: ['Goblin One'] }],
  ])('%s: the payload carries the resolver signal verbatim — armed disadvantages EVERY creature in the area', async (_label, signal) => {
    resolveMagicalAmbushContextOrDegrade.mockReturnValueOnce(signal);
    const { modal } = await clickAoE({ area_of_effect: { shape: 'sphere' } });
    expect(modal.magicalAmbush).toEqual(signal);
  });
});
