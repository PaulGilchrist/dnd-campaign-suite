// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-0904: Gorgon "Petrifying Breath" (Recharge 5-6, 30-ft Cone) — this file
// owns exactly TWO seams:
//  1. the authored-row byte lock (monsters.json): class-5 staged_petrify
//     { indefinite: true } per the owner petrification ruling 2026-11-29
//     (lane-B disk migration retired the invented petrified_hours:24 and the
//     CLA-334/Policy-T3 duration bytes — textbook "until cured": no clock, no
//     sweep marker), plus the canonical two-stage Restrained→Petrified ladder
//     prose the extractor word-scan reads.
//  2. the live-press → cone-picker prop seam: a fresh click arms
//     SaveAttackAoeModal with stagedPetrify { indefinite: true } and the
//     extractor's saveConditions ['petrified', 'restrained'] riding
//     UNSUPPRESSED (double-grant suppression happens INSIDE the picker).
// Cite-skipped owners: picker internals (armed fail leg, flat-grant
// suppression, disarmed inertness) → SaveAttackAoeModal.staged-petrify.test.jsx;
// parseStagedPetrifyClause verdicts + attack/save builder seams →
// MonsterCardModal.cockatrice-bite.test.jsx; ladder adjudication (te-carried
// DC 15, turn-END repeater, class-5 escalation) →
// cockatricePetrifyService.test.js; cone-shape parse exact transport +
// recharge lifecycle → MonsterCardModal.recharge-cone.test.jsx.
// Consolidated 2026-12-11: the two data tests merged into one full-row
// toEqual lock (recharge-cone Yeti precedent — the prose check is subsumed);
// mock set trimmed to the sibling's minimum (the component renders without
// sanitize/dataLoader/conditionEffects/damageUtils/rangeValidation/mapsService
// stubs — verified green).
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';

const aoeProps = vi.hoisted(() => ({ current: null }));

vi.mock('../char-sheet/modals/shared/SaveAttackAoeModal.jsx', () => ({
  default: (props) => {
    aoeProps.current = props;
    return (
      <div className="sp-overlay cone-picker-stub">
        <div className="sp-body">{props.titleOverride}</div>
      </div>
    );
  },
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn(() => ({
    popupHtml: null,
    setPopupHtml: vi.fn(),
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    rollAbilityCheck: vi.fn(),
    rollSavingThrow: vi.fn(),
    rollSkillCheck: vi.fn(),
    rollInitiative: vi.fn(),
    quickRollPlayerSave: vi.fn(),
  })),
}));

const runtime = vi.hoisted(() => {
  const store = {};
  return {
    store,
    setRuntimeValue: vi.fn((k, p, v) => { store[`${k}.${p}`] = v; return Promise.resolve(); }),
    getRuntimeValue: vi.fn((k, p) => store[`${k}.${p}`] ?? null),
    useRuntimeValue: vi.fn((k, p) => store[`${k}.${p}`] ?? null),
  };
});

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: runtime.useRuntimeValue,
  setRuntimeValue: runtime.setRuntimeValue,
  getRuntimeValue: runtime.getRuntimeValue,
}));

const CREATURES = [
  { name: 'Gorgon 1', type: 'npc', monsterType: 'monstrosity', targetName: 'Bandit 1', currentHp: 50, maxHp: 50, ac: 19, conditions: [] },
  { name: 'Bandit 1', type: 'npc', currentHp: 11, maxHp: 11, conditions: [] },
];

function gorgonBreathAction() {
  return monstersData.find(m => m.name === 'Gorgon').actions.find(a => a.name === 'Petrifying Breath');
}

function renderGorgon() {
  const m = makeMonster({ name: 'Gorgon', actions: monstersData.find(m => m.name === 'Gorgon').actions });
  return render(<MonsterCardModal {...makeProps(m, { creatureName: 'Gorgon 1', creatures: CREATURES })} />);
}

// Same chip query as the cone-lane sibling (recharge-cone.test.jsx:96-103).
function chipInRow(namePrefix) {
  const row = Array.from(document.querySelectorAll('.mc-action')).find(el => el.textContent.trim().startsWith(namePrefix)) || null;
  return row ? row.querySelector('.mc-dice-link') : null;
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  aoeProps.current = null;
});

describe('MA-0904 Gorgon Petrifying Breath', () => {
  it('authored data lock: class-5 staged_petrify{indefinite:true}, DC 15 CON 30-ft Cone, recharge 5-6, damageless two-stage ladder prose', () => {
    // Full-row byte lock (recharge-cone Yeti precedent): every byte the live
    // press derives from — save_dc→saveDc, save_effect→extractor
    // saveConditions, staged_petrify→stagedPetrify, range→cone shape. Lane-B
    // migration (2026-11-29): the invented petrified_hours:24 byte is GONE —
    // textbook petrification is "until cured" (class 5: no clock, no marker).
    expect(gorgonBreathAction()).toEqual({
      name: 'Petrifying Breath',
      description: 'Constitution Saving Throw: DC 15, each creature in a 30-foot <strong>Cone</strong>. First Failure: The target has the <strong>Restrained</strong> condition and repeats the save at the end of its next turn if it is still Restrained, ending the effect on itself on a success. Second Failure: The target has the <strong>Petrified</strong> condition instead of the Restrained condition.',
      save_dc: 15,
      save_type: 'Constitution',
      range: '30-foot Cone',
      staged_petrify: { indefinite: true },
      save_effect: 'First Failure: The target has the Restrained condition and repeats the save at the end of its next turn if it is still Restrained, ending the effect on itself on a success. Second Failure: The target has the Petrified condition instead of the Restrained condition.',
      recharge: '5-6',
    });
  });

  it('fresh press arms the cone picker: stagedPetrify{indefinite:true} + unsuppressed extractor saveConditions, no damage', async () => {
    renderGorgon();
    const chip = chipInRow('Petrifying Breath');
    expect(chip).toBeTruthy();
    fireEvent.click(chip);
    await waitFor(() => expect(aoeProps.current).toBeTruthy());
    expect(aoeProps.current.saveDc).toBe(15);
    expect(aoeProps.current.saveType).toBe('Constitution');
    // damageless save-only row — no fabricated damage rides the picker
    expect(aoeProps.current.damage).toBe(null);
    // Lane-B ruling (2026-11-29): the class-5 indefinite verdict — the
    // retired Policy-T3 { until: 'combat', petrifiedHours: 24 } and CLA-334
    // { petrifiedRounds: 14400 } bytes are GONE from the transport.
    expect(aoeProps.current.stagedPetrify).toEqual({ indefinite: true });
    // The extractor word-scan still yields Petrified+Restrained from the
    // ladder prose and rides the picker unsuppressed (double-grant
    // suppression is the picker's job — staged-petrify lane).
    expect(aoeProps.current.saveConditions).toEqual(expect.arrayContaining(['petrified', 'restrained']));
  });
});