// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1020: Imp "Shape-Shift" — formerly a zero-affordance dead prose row
// (name + description ONLY; MA-1020 audit: 0 buttons/chips/pointer children,
// 0 whole-log shape-shift transport). NOW a dedicated `monster_shape_shift`
// automation lane (orchestrator-sanctioned new consumer, mirroring the
// MA-0655 monsterSelfBuff byte-shape + the MA-0275 chooser chrome): chip
// press → ShapeShiftModal form chooser → ONE row click stamps the chosen
// form's Speed dict onto the combatSummary combatant via ONE merged
// storage.set('combatSummary') POST (§39). LIVE consumer evidence:
// createNpcClickHandler → NPC_FORM_HANDLERS runMonster honors
// runtimeCreature.speed (npcClickFormHandlers.js:188) → MonsterCardBody
// Speed row renders Object.entries(monster.speed) (MonsterCardBody.jsx:147)
// — the stamped dict is exactly what the card shows on reopen. "True Form"
// deletes the stamp so runMonster restores the authored stat-block Speed
// (imp disk block: walk 20 ft., fly 40 ft.).
// RAW pins: forms Rat 20 walk / Raven 20+Fly60 / Spider 20+Climb20 / true
// form; statistics same except Speed; At Will → no uses/maxUses, MA-0020
// gate null (§230); duration "until it shifts back" → NO addExpiration clock
// (§70 persistent self-state, honest). te `shape_shift` stays ONLY the
// save-modifier context key (conditionEffectsInternal.js) — no te registered
// or stamped here.
// FAMILY OWNER of the generic lane behavior: row guards, the refusal table,
// the modal-seam wrappers (resolve/decline — tested ONLY here) and the
// whole-DB armed census live in this file; the ticket files own their own
// disk bytes + apply/revert cycles:
//   monsterShapeShift.ma1113-lizardfolk.test.js — Crocodile walk 20 + own disk revert
//   monsterShapeShift.ma1260-oni.test.js       — Humanoid/Giant walk 30, junk +0 cleanup
//   monsterShapeShift.ma1371-quasit.test.js    — Bat/Centipede/Toad, no-swim §571(a)
//   monsterSelfBuff.imp-invisibility.test.js    — #1140 cut its Shape-Shift mirror
//     cross-lane: imp form + flight bytes (Raven fly 60, disk fly 40) owned HERE.
// Old->new map (2026-12-24 consolidation): old "disk data" + old "Speed dict
// builders"→1 (sibling pattern: ma1113 folds dict pins into its disk test);
// old "Raven apply" + old "True Form revert"→one apply→revert cycle test (the
// generic legs are triple-covered by the ticket files — ma1113/ma1260/ma1371
// — so this cycle keeps the imp-unique bytes: Raven fly 60 stamp + disk fly 40
// backstop); refusals trio stays an it.each table (#903/#1095 shape);
// whole-DB armed census stays unique here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isMonsterShapeShiftRow,
  shapeShiftForms,
  shapeShiftSpeedDict,
  isTrueFormRequest,
  shapeShiftSpeedText,
  resolveMonsterShapeShiftRow,
  resolveShapeShiftSelection,
  declineShapeShiftSelection,
} from './monsterShapeShift.js';
import { monsterAbilitySaveUsesGate } from './monsterAbilityUses.js';
import { isUtilitySpellCastRow } from '../../components/encounter/MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

vi.mock('../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('./combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));
vi.mock('../ui/dataLoader.js', () => ({
  loadMonsters: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../ui/storage.js', () => ({
  default: { set: vi.fn(() => Promise.resolve()) },
}));

const imp = monstersData.find(m => m.index === 'imp');
const SHAPE_ROW = imp.actions[2];
const STING_ROW = imp.actions[0];
const INVIS_ROW = imp.actions[1];
const SHAPE_DESC = "The imp <strong>shape-shifts</strong> to resemble a rat (Speed 20 ft.), a raven (20 ft., Fly 60 ft.), or a spider (20 ft., Climb 20 ft.), or it returns to its true form. Its game statistics are the same in each form, except for its Speed. Any equipment it is wearing or carrying isn't transformed.";
const RAT = SHAPE_ROW.automation.forms[0];
const RAVEN = SHAPE_ROW.automation.forms[1];
const SPIDER = SHAPE_ROW.automation.forms[2];
const TRUE_FORM = SHAPE_ROW.automation.forms[3];

function makeCs() {
  return {
    round: 2,
    creatures: [
      { name: 'Imp 1', monsterIndex: 'imp', currentHp: 21, maxHp: 21 },
      { name: 'Bandit 1', monsterIndex: 'bandit', currentHp: 11, maxHp: 11 },
    ],
  };
}

function makeDeps({ cs = makeCs(), loadMonsters = monstersData } = {}) {
  const box = { cs };
  const writes = [];
  const logs = [];
  return {
    writes,
    logs,
    box,
    getCombatSummary: vi.fn(() => box.cs),
    setCombatSummary: vi.fn((next) => { writes.push(next); box.cs = next; return Promise.resolve(); }),
    loadMonsters: vi.fn(() => Promise.resolve(loadMonsters)),
    addEntry: vi.fn((campaignName, entry) => { logs.push(entry); return Promise.resolve(); }),
  };
}

async function apply(form, deps, setPopupHtml = vi.fn()) {
  return resolveMonsterShapeShiftRow({
    action: SHAPE_ROW,
    form,
    monsterName: 'Imp 1',
    campaignName: 'test-campaign',
    setPopupHtml,
    deps,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks(); // #1007 — no spy leaks on failed assertions
});

describe('MA-1020 Imp Shape-Shift disk data + dict builders, row guards + whole-DB armed census — dedicated monster_shape_shift lane, At Will', () => {
  it('imp actions[2] authors the four RAW forms byte-exact; At Will keeps the MA-0020 gate honestly null (§230); derived dicts + speed text mirror the stat-block shape the card renderer reads', () => {
    expect(SHAPE_ROW.name).toBe('Shape-Shift');
    expect(SHAPE_ROW.description).toBe(SHAPE_DESC);
    expect(SHAPE_ROW.automation).toEqual({
      type: 'monster_shape_shift',
      effect: 'shape_shift',
      forms: [
        { name: 'Rat', speed: 20 },
        { name: 'Raven', speed: 20, fly: 60 },
        { name: 'Spider', speed: 20, climb: 20 },
        { name: 'True Form' },
      ],
    });
    expect(isMonsterShapeShiftRow(SHAPE_ROW)).toBe(true);
    expect(shapeShiftForms(SHAPE_ROW).map(f => f.name)).toEqual(['Rat', 'Raven', 'Spider', 'True Form']);
    expect(SHAPE_ROW.uses).toBeUndefined();
    expect(SHAPE_ROW.maxUses).toBeUndefined();
    expect(SHAPE_ROW.usage).toBeUndefined();
    expect(monsterAbilitySaveUsesGate(SHAPE_ROW, {})).toBeNull();
    // Derived builders (#1140 flight bytes owned here): walk-only / walk+fly /
    // walk+climb dicts + true-form null; speed text mirrors the dict.
    expect(shapeShiftSpeedDict(RAT)).toEqual({ walk: '20 ft.' });
    expect(shapeShiftSpeedDict(RAVEN)).toEqual({ walk: '20 ft.', fly: '60 ft.' });
    expect(shapeShiftSpeedDict(SPIDER)).toEqual({ walk: '20 ft.', climb: '20 ft.' });
    expect(shapeShiftSpeedDict(TRUE_FORM)).toBeNull();
    expect(isTrueFormRequest(TRUE_FORM)).toBe(true);
    expect(isTrueFormRequest(RAVEN)).toBe(false);
    expect(shapeShiftSpeedText(RAVEN)).toBe('walk 20 ft., fly 60 ft.');
    expect(shapeShiftSpeedText(TRUE_FORM)).toBe('true-form');
  });

  it('whole-database scan: monster_shape_shift arms imp/Shape-Shift + MA-1113 lizardfolk-shaman/Change Shape + MA-1260 oni/Shape-Shift + MA-1371 quasit/Shape-Shift and nothing else (pin inverted post-MA-1113/MA-1260/MA-1371 §216)', () => {
    const armed = [];
    for (const mo of monstersData) {
      for (const key of ['actions', 'bonus_actions', 'legendary_actions', 'reactions']) {
        for (const a of Array.isArray(mo[key]) ? mo[key] : []) {
          if (a && typeof a === 'object' && isMonsterShapeShiftRow(a)) armed.push(`${mo.index}/${a.name}`);
        }
      }
    }
    expect(armed).toEqual(['imp/Shape-Shift', 'lizardfolk-shaman/Change Shape (Recharges after a Short or Long Rest)', 'oni/Shape-Shift', 'quasit/Shape-Shift']);
  });

  it('row guards: sting/invisibility siblings, missing/empty forms, and the MA-1014 utility census never arm; foreign/formless resolves are byte-inert with a zero-write zero-log census (§429)', async () => {
    expect(isMonsterShapeShiftRow(STING_ROW)).toBe(false);
    expect(isMonsterShapeShiftRow(INVIS_ROW)).toBe(false);
    expect(isMonsterShapeShiftRow({ name: 'X', automation: { type: 'monster_shape_shift' } })).toBe(false);
    expect(isMonsterShapeShiftRow({ name: 'X', automation: { type: 'monster_shape_shift', forms: [] } })).toBe(false);
    expect(isUtilitySpellCastRow(SHAPE_ROW)).toBe(false);
    const deps = makeDeps();
    expect(await resolveMonsterShapeShiftRow({ action: STING_ROW, form: RAVEN, monsterName: 'Imp 1', campaignName: 'test-campaign', setPopupHtml: vi.fn(), deps })).toEqual({ resolved: false, reason: 'not-shape-shift' });
    expect(await resolveMonsterShapeShiftRow({ action: SHAPE_ROW, form: null, monsterName: 'Imp 1', campaignName: 'test-campaign', setPopupHtml: vi.fn(), deps })).toEqual({ resolved: false, reason: 'no-form' });
    expect(await resolveMonsterShapeShiftRow()).toEqual({ resolved: false, reason: 'not-shape-shift' });
    expect(deps.writes).toHaveLength(0);
    expect(deps.logs).toHaveLength(0);
  });
});

describe('MA-1020 apply→revert cycle — ONE merged cs POST per press; NO clock, NO te', () => {
  it('Raven press stamps walk 20 + fly 60 on the Imp only; True Form clears stamp+marker and logs the imp disk backstop walk 20 ft., fly 40 ft. — honest log+popup, At Will zero spend, no clock no te (§39/§70)', async () => {
    // The revert backstop literal is read from disk, never computed in-test:
    expect(imp.speed).toEqual({ walk: '20 ft.', fly: '40 ft.' });
    const deps = makeDeps();
    const setPopupHtml = vi.fn();

    // --- Raven press: ONE merged full-store cs POST stamps the Speed dict ---
    const result = await apply(RAVEN, deps, setPopupHtml);
    expect(result).toMatchObject({ resolved: true, revert: false, form: 'Raven', speed: { walk: '20 ft.', fly: '60 ft.' } });
    expect(deps.writes).toHaveLength(1); // ONE merged POST (§39)
    const impEntry = deps.writes[0].creatures.find(c => c.name === 'Imp 1');
    expect(impEntry.speed).toEqual({ walk: '20 ft.', fly: '60 ft.' });
    expect(impEntry.shapeShiftForm).toBe('Raven');
    expect(impEntry.currentHp).toBe(21); // hp rides through untouched
    const banditEntry = deps.writes[0].creatures.find(c => c.name === 'Bandit 1');
    expect(banditEntry.speed).toBeUndefined();
    expect(banditEntry.shapeShiftForm).toBeUndefined();
    const applied = deps.logs.find(e => e.automationType === 'shape_shift_applied');
    expect(applied).toBeTruthy();
    expect(applied.automationDetail).toBe('form_raven');
    expect(applied.characterName).toBe('Imp 1');
    expect(applied.abilityName).toBe('Shape-Shift');
    // §-class banned from the rendered shape-shift copy (the #633/#634/#653
    // semantic-inverse shape): the persistent-self-state operational clauses
    // (no expiration clock / At Will revert path) stay pinned.
    expect(applied.description).not.toContain('§');
    expect(applied.description).toContain('shape-shifts into Raven');
    expect(applied.description).toContain('walk 20 ft., fly 60 ft.');
    expect(applied.description).toContain('no expiration clock');
    expect(deps.logs.some(e => e.type === 'ability_use')).toBe(false); // At Will zero spend
    expect(deps.logs.every(e => e.type === 'automation')).toBe(true);
    expect(JSON.stringify(deps.writes[0])).not.toMatch(/expir|shape_shifted/); // no clock, no te §70
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('Raven'));
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('walk 20 ft., fly 60 ft.'));
    expect(setPopupHtml).toHaveBeenCalledWith(expect.not.stringContaining('§'));

    // --- True Form press: deletes the stamp, restores the disk stat-block Speed ---
    setPopupHtml.mockClear(); // scope the revert-leg popup assertions to the revert popup
    const revertResult = await apply(TRUE_FORM, deps, setPopupHtml);
    expect(revertResult).toMatchObject({ resolved: true, revert: true });
    expect(deps.writes).toHaveLength(2);
    const revertedImp = deps.writes[1].creatures.find(c => c.name === 'Imp 1');
    expect(revertedImp.speed).toBeUndefined();
    expect(revertedImp.shapeShiftForm).toBeUndefined();
    const reverted = deps.logs.find(e => e.automationType === 'shape_shift_reverted');
    expect(reverted).toBeTruthy();
    expect(reverted.automationDetail).toBe('revert_true_form');
    // §-class banned from the rendered revert copy (the #656 semantic-inverse
    // shape): the restored stat-block Speed clause stays pinned.
    expect(reverted.description).not.toContain('§');
    expect(reverted.description).toContain('walk 20 ft., fly 40 ft.'); // disk read-back, never computed
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('true form'));
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('walk 20 ft., fly 40 ft.'));
    expect(setPopupHtml).toHaveBeenCalledWith(expect.not.stringContaining('§'));
  });
});

describe('MA-1020 refusals — zero-write, zero-spend, honest popup+log (#903 table)', () => {
  it.each([
    { label: 're-pick of the standing Raven form', preshift: [RAVEN], form: RAVEN, reason: 'already_in_form', detail: 'already_in_raven_form' },
    { label: 'True Form while already true', preshift: [], form: TRUE_FORM, reason: 'already_true_form', detail: 'already_true_form' },
    { label: 'missing cs combatant', preshift: [], form: RAVEN, reason: 'no_combat_summary_entry', detail: 'no_combat_summary_entry', cs: null },
  ])('$label: $reason — zero POST, refusal log, honest popup naming the human reason', async ({ preshift, form, reason, detail, cs }) => {
    const deps = makeDeps({ cs }); // cs:null rows get no combatSummary at all
    for (const pre of preshift) await apply(pre, deps);
    const writesBefore = deps.writes.length;
    const errSpy = cs === null ? vi.spyOn(console, 'error').mockImplementation(() => {}) : null;
    const setPopupHtml = vi.fn();
    const result = await apply(form, deps, setPopupHtml);
    expect(result).toEqual({ resolved: false, reason });
    expect(deps.writes).toHaveLength(writesBefore); // zero extra POST
    expect(deps.logs.some(e => e.type === 'ability_use')).toBe(false); // zero spend
    const refusal = deps.logs.find(e => e.automationDetail === detail);
    expect(refusal).toBeTruthy();
    expect(refusal.automationType).toBe('shape_shift_refused');
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('Shape-Shift Refused'));
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining(detail.replace(/_/g, ' ')));
    if (errSpy) expect(errSpy).toHaveBeenCalled();
  });
});

describe('MA-1020 modal seam — chooser resolve/decline wrappers (family-owned, tested only here)', () => {
  it('resolveShapeShiftSelection closes the chooser then stamps the picked form', async () => {
    const deps = makeDeps();
    const setChooser = vi.fn();
    const chooser = { action: SHAPE_ROW };
    const result = await resolveShapeShiftSelection({ chooser, form: SPIDER, monsterName: 'Imp 1', campaignName: 'test-campaign', setPopupHtml: vi.fn(), setChooser, deps });
    expect(setChooser).toHaveBeenCalledWith(null);
    expect(result.resolved).toBe(true);
    expect(deps.writes[0].creatures.find(c => c.name === 'Imp 1').speed).toEqual({ walk: '20 ft.', climb: '20 ft.' });
  });

  it('declineShapeShiftSelection: zero writes, shape_shift_declined record; empty chooser logs nothing', async () => {
    const deps = makeDeps();
    const setChooser = vi.fn();
    await declineShapeShiftSelection({ chooser: { action: SHAPE_ROW }, monsterName: 'Imp 1', campaignName: 'test-campaign', setChooser, deps });
    expect(setChooser).toHaveBeenCalledWith(null);
    expect(deps.writes).toHaveLength(0);
    const decline = deps.logs.find(e => e.automationType === 'shape_shift_declined');
    expect(decline).toBeTruthy();
    expect(decline.automationDetail).toBe('chooser_cancelled');
    const deps2 = makeDeps();
    await declineShapeShiftSelection({ chooser: null, monsterName: 'Imp 1', campaignName: 'test-campaign', setChooser: vi.fn(), deps: deps2 });
    expect(deps2.logs).toHaveLength(0);
  });
});
