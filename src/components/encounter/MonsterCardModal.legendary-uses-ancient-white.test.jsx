// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0259 regression: Ancient White Dragon legendary header was display-only
// prose ("Legendary Action Uses: 3 (4 in Lair)" with NO `uses` field) —
// legendaryHeaderAction() returned null, the card rendered the UNGATED branch
// (no counter, no chips), and Freezing Burst fired 2× same window (2× save
// prompt, live-verified) with zero refusals and monsterLegendaryUses never
// created; Frightful Presence/Pounce prose children were inert (MA-0163
// family). Fix mirrors the MA-0227/0238/0250 DATA-only shape: header uses:3
// with the lair 4-use rule in the description; Frightful Presence gets the
// numeric CONDITION save seam byte-mirroring the VERIFIED adult-white MA-0147
// objects, DC 18 derived from the ancient's own ability math (8 + CHA 4 +
// PB 6 — adult mirrors 8 + CHA 1 + PB 5 = 14, FP uses Charisma per the
// verified white pattern); Pounce gets delegates_to:"Rend" (MA-0220/0022
// seam). Freezing Burst numerics are MA-0260's scope — byte-exact owner:
// SaveAttackAoeModal.freezing-burst-ancient-white.test.jsx (ancient 4d6 vs
// adult 2d6 is by design; no byte-parity claim).
// 2026-12-11 data-hygiene re-pin (owner commits b6fbb95eb/904314a00/
// c8e8ee73c stripped internal authoring labels from rendered monster prose):
// the header description's "(advisory — …)" label and Pounce's "(movement
// advisory — … no movement-distance consumer)" label are gone; the RULES
// meaning survives verbatim ("In its lair the dragon has 4 uses", "(GM moves
// the token)"). Pins re-set byte-exact to the surviving disk strings (FP's
// description/save_effect fragments upgraded to byte-exact rows) so any
// future meaning-losing strip fails here; both cross-monster loops
// re-verified against current disk bytes (adult-white/silver/green/red
// headers and Pounce rows all byte-identical to white's). The standalone
// Freezing Burst data lock was consolidated into the live gated-click test —
// MA-0260 owns the numerics; the live test behaviorally proves the
// cooldown stamp + zero-damage-on-success picker (dc_success "none", RAW).
// Generic counter/latch/exhausted/own-turn/refusal-log/regain legs live with
// their owners: services/encounters/monsterLegendaryUses.test.js and
// encounter/MonsterCardModal.legendary-uses.test.jsx — not re-asserted here.
// 2026-12-25 re-maintain audit: all six tests kept (three byte-exact data
// locks + three distinct gated-click legs, no sibling-file overlap found);
// the Freezing Burst saveType either-or ['CON','Constitution'] tightened to
// the exact forwarded disk value 'Constitution' (picker forwards raw
// action.save_type; verified against MonsterCardModal.jsx executeBlockSaveRoll).
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';
import spells5e from '../../../public/data/spells.json';
import spells2024 from '../../../public/data/2024/spells.json';
import {
  legendaryHeaderAction, legendaryDelegateAction, legendaryDelegateAttackName,
} from '../../services/encounters/monsterLegendaryUses.js';
import { extractConditionsFromSaveEffect } from './MonsterCardHelpers.js';

const aoeProps = vi.hoisted(() => ({ current: null }));
vi.mock('../char-sheet/modals/shared/SaveAttackAoeModal.jsx', () => ({
  default: (props) => {
    aoeProps.current = props;
    return (
      <div className="sp-overlay sphere-picker-stub">
        <div className="sp-body">{props.titleOverride}</div>
      </div>
    );
  },
}));

vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/ui/dataLoader.js', () => ({ loadSpells: vi.fn(() => Promise.resolve([])) }));
const ROLLERS = vi.hoisted(() => ({
  rollAttack: null, rollDamage: null, rollSavingThrow: null,
}));
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _setPopupHtml = vi.fn((val) => { _popupHtml = val; });
  const rollAttack = vi.fn();
  const rollDamage = vi.fn();
  const rollSavingThrow = vi.fn();
  ROLLERS.rollAttack = rollAttack;
  ROLLERS.rollDamage = rollDamage;
  ROLLERS.rollSavingThrow = rollSavingThrow;
  return { default: vi.fn(() => ({
    get popupHtml() { return _popupHtml; },
    setPopupHtml: _setPopupHtml,
    rollAttack, rollDamage, rollAbilityCheck: vi.fn(),
    rollSavingThrow, rollSkillCheck: vi.fn(), rollInitiative: vi.fn(), quickRollPlayerSave: vi.fn(),
  })), _setPopupHtml };
});
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn(() => ({ noAdvantageAgainst: false, targetDisadvantageCount: 0, riderSaveDisadvantage: false, riderAttackBonus: 0, riderCannotOpportunityAttack: false, speedZero: false })),
  combineAttackModes: vi.fn(() => 'normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));
const ctx = vi.hoisted(() => ({ value: { round: 1, activeCreatureName: 'Thug 1', creatures: [] } }));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  extractDamageTypes: vi.fn(() => []),
  formatDamageTypes: vi.fn((t) => (t || []).join(', ') || ''),
  getTargetFromAttacker: vi.fn(() => null),
  getResistanceNotice: vi.fn(() => null),
  findCreatureByName: vi.fn((cs, name) => (cs?.creatures || []).find(c => c.name === name) || null),
  getCombatContext: vi.fn(() => Promise.resolve(ctx.value)),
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

import { addEntry } from '../../services/ui/logService.js';

const CREATURES = [
  { name: 'Ancient White Dragon 1', type: 'npc', monsterType: 'dragon', targetName: 'TestPC', currentHp: 333, maxHp: 333, ac: 20, conditions: [] },
  { name: 'Thug 1', type: 'npc', currentHp: 32, maxHp: 32, conditions: [] },
  { name: 'TestPC', type: 'player', currentHp: 41, maxHp: 41, conditions: [], computedStats: {} },
];

const KEY = 'Ancient White Dragon 1.monsterLegendaryUses';
const COOLDOWNS_KEY = 'Ancient White Dragon 1.monsterLegendaryActionCooldowns';

const white = () => monstersData.find(m => m.name === 'Ancient White Dragon');
const legendary = () => white().legendary_actions;
const row = (name) => legendary().find(a => a.name === name);
const rendRow = () => white().actions.find(a => a.name === 'Rend');
const adultFP = () => monstersData.find(m => m.name === 'Adult White Dragon').legendary_actions.find(a => a.name === 'Frightful Presence');
const fear5e = () => spells5e.find(s => s.name === 'Fear');
const fear2024 = () => spells2024.find(s => s.name === 'Fear');

// MA-0259 data lock: header carries numeric uses:3 with the lair 4-use rule
// surviving as prose (byte-exact pin, MA-0217/0070 shape; byte-identical to
// the verified adult-white/silver/green/red headers) and no prose child is a
// silent-burn chip (MA-0164).
describe('MA-0259 monsters.json data: legendary header uses:3 + prose children resolve', () => {
  it('header authors uses:3 with the lair rule in prose; every prose child resolves a mechanic', () => {
    const header = row('Legendary Action Uses: 3 (4 in Lair)');
    expect(header.uses).toBe(3);
    expect(legendaryHeaderAction(white())).toBe(legendary()[0]);
    // Byte-exact surviving directive: the lair 4-use rule and the regain rule
    // are pinned whole — a future meaning-losing strip fails here.
    expect(header.description).toBe("Immediately after another creature's turn, the dragon can expend a use to take one of the following actions. The dragon regains all expended uses at the start of each of its turns. In its lair the dragon has 4 uses.");
    for (const name of ['Adult White Dragon', 'Ancient Silver Dragon', 'Ancient Green Dragon', 'Ancient Red Dragon']) {
      expect(header.description).toBe(monstersData.find(m => m.name === name).legendary_actions[0].description);
    }
    for (const a of legendary().slice(1)) {
      const resolvable = a.attack_bonus != null || a.save_dc != null
        || !!legendaryDelegateAction(white(), a) || !!a.advisory || !!a.ability_check;
      expect(resolvable, `legendary row "${a.name}" has no resolvable mechanic`).toBe(true);
    }
  });
});

// MA-0259: Frightful Presence authors the numeric CONDITION save seam
// byte-mirroring the VERIFIED adult-white MA-0147 objects (success_immunity
// and repeat_save must be objects, NOT booleans — parseSuccessImmunity and
// the repeat gate silently drop booleans). DC 18 = 8 + CHA 4 + PB 6 from the
// ancient's own ability math §8#35 (adult mirrors 8 + CHA 1 + PB 5 = 14);
// Charisma is the verified white FP pattern; app Fear (BOTH spell paths)
// carries dc_success "none" — success is ZERO damage, frightened fail-only.
describe('MA-0259 monsters.json data: Frightful Presence numeric condition-save seam', () => {
  it('DC 18 Charisma dc_success none, MA-0147 object seam, zero damage — ability math + adult-white byte mirror', () => {
    const fp = row('Frightful Presence');
    expect(fp.save_dc).toBe(18);
    expect(fp.save_type).toBe('Charisma');
    expect(fp.dc_success).toBe('none');
    expect(fp.attack_bonus).toBeUndefined();
    expect(fp.damage_dice_primary).toBeUndefined();
    expect(fp.success_immunity).toEqual({ effect: 'frightful_presence_immunity', duration: '24_hours', duration_minutes: 1440 });
    expect(fp.repeat_save).toEqual({ condition: 'frightened', save_type: 'Charisma', duration_minutes: 1 });
    // Byte-exact surviving prose: DC + Fear framing, GM-picks-targets
    // register, repeat cadence, 24h immunity and the once-per-turn cooldown
    // clause — a meaning-losing strip fails here.
    expect(fp.description).toBe("The dragon casts *Fear*, requiring no Material components and using Charisma as the spellcasting ability (spell save DC 18). Each creature of the dragon's choice within 120 feet of it that can see and hear the dragon must succeed on a DC 18 Charisma saving throw or become Frightened for 1 minute. The GM picks targets. A creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. If a creature's saving throw is successful or the effect ends for it, the creature is immune to the dragon's Frightful Presence for the next 24 hours. The dragon can't take this action again until the start of its next turn.");
    expect(fp.save_effect).toBe('The target becomes Frightened. The effect lasts for 1 minute. A creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. Successful creatures are immune to this effect for the next 24 hours. This effect deals no damage.');
    expect(8 + white().ability_score_modifiers.cha + white().proficiency_bonus).toBe(18);
    // Byte-mirror of the VERIFIED adult-white MA-0147 row (same save_effect
    // bytes, same key set); the adult row's own shape is owned by
    // MonsterCardModal.adult-white-fp.test.jsx.
    const adult = adultFP();
    expect(fp.save_effect).toBe(adult.save_effect);
    expect(Object.keys(fp)).toEqual(Object.keys(adult));
    expect(fear5e().dc.dc_success).toBe('none');
    expect(fear2024().dc.dc_success).toBe('none');
    expect(extractConditionsFromSaveEffect(fp.save_effect)).toEqual(['frightened']);
  });
});

// MA-0259: Pounce delegates_to:"Rend" (MA-0220/0022 seam) — the dragon's
// OWN weapon is Rend; byte-identical prose to the verified pounce siblings.
describe('MA-0259 monsters.json data: Pounce delegates to Rend', () => {
  it('delegates_to Rend (+14 / 2d8 + 8 Slashing + 2d6 Cold), byte-identical to verified pounce siblings', () => {
    const pounce = row('Pounce');
    expect(pounce.delegates_to).toBe('Rend');
    expect(pounce.description).toBe('The dragon moves up to half its Speed (GM moves the token), and it makes one Rend attack.');
    expect(pounce.attack_bonus).toBeUndefined();
    expect(pounce.save_dc).toBeUndefined();
    for (const name of ['Adult White Dragon', 'Ancient Silver Dragon', 'Ancient Green Dragon', 'Ancient Red Dragon']) {
      const sibling = monstersData.find(m => m.name === name)?.legendary_actions?.find(a => a.name === 'Pounce');
      expect(sibling?.delegates_to).toBe('Rend');
      expect(sibling?.description).toBe(pounce.description);
    }
    const rend = rendRow();
    expect(rend.attack_bonus).toBe(14);
    expect(rend.damage_dice_primary).toBe('2d8 + 8');
    expect(rend.damage_type_primary).toBe('Slashing');
    expect(rend.damage_dice_secondary).toBe('2d6');
    expect(rend.damage_type_secondary).toBe('Cold');
    expect(legendaryDelegateAction(white(), pounce)).toBe(rend);
    expect(legendaryDelegateAttackName(pounce, rend)).toBe('Pounce (Rend attack)');
  });
});

// MA-0259 live seam (white-distinct clicks→ctx identity): counter mounts from
// the prose-only header; FP rolls the frightened save-leg, Freezing Burst
// opens the 30-ft picker with the once-per-turn cooldown stamped (was: fired
// 2× same window ungated), Pounce rolls the delegated Rend. Generic
// latch/exhausted/own-turn/regain refusals are owned by
// monsterLegendaryUses.test.js + legendary-uses.test.jsx.
describe('MA-0259 MonsterCardModal ancient white dragon gated legendary economy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    aoeProps.current = null;
    ctx.value = { round: 1, activeCreatureName: 'Thug 1', creatures: CREATURES };
  });

  function renderAWhite(uses) {
    runtime.store[KEY] = uses;
    const m = makeMonster({
      name: 'Ancient White Dragon',
      actions: white().actions,
      legendary_actions: white().legendary_actions,
    });
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Ancient White Dragon 1', creatures: CREATURES })} />);
  }
  function whiteRow(name) {
    return Array.from(document.querySelectorAll('.mc-action')).find(r => r.textContent.startsWith(name));
  }

  it('counter mounts (3 left); Frightful Presence gated click spends 1 and rolls the DC 18 CHA save-leg (dc_success none, frightened fail-only, zero damage, armed target)', async () => {
    renderAWhite({ max: 3, used: 0 });
    expect(document.querySelector('.mc-legendary-counter').textContent).toBe('(3 left)');
    fireEvent.click(whiteRow('Frightful Presence').querySelector('.mc-dice-link-save-clickable'));
    await waitFor(() => expect(runtime.store[KEY]).toEqual({ max: 3, used: 1 }));
    await waitFor(() => expect(runtime.store[COOLDOWNS_KEY]).toMatchObject({ frightful_presence: { round: 1 } }));
    await waitFor(() => expect(ROLLERS.rollSavingThrow).toHaveBeenCalled());
    expect(ROLLERS.rollSavingThrow.mock.calls[0][0]).toBe('CHA');
    const context = ROLLERS.rollSavingThrow.mock.calls[0][2];
    expect(context.saveDc).toBe(18);
    expect(context.saveType).toBe('Charisma');
    expect(context.dcSuccess).toBe('none');
    expect(context.autoDamageFormula).toBe(null);
    expect(context.saveConditions).toEqual(['frightened']);
    expect(context.targetName).toBe('TestPC');
    const spend = addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use' && /Frightful Presence/.test(e.description));
    expect(spend.description).toMatch(/expends a legendary use for Frightful Presence/);
  });

  it('Freezing Burst gated click spends 1, stamps the once-per-turn cooldown and opens the DC 20 zero-damage-on-success sphere picker (was: fired ungated)', async () => {
    renderAWhite({ max: 3, used: 0 });
    fireEvent.click(whiteRow('Freezing Burst').querySelector('.mc-dice-link-save-clickable'));
    await waitFor(() => expect(runtime.store[KEY]).toEqual({ max: 3, used: 1 }));
    // The FB prose carries the once-per-turn clause, so the expend stamps the
    // cooldown at click time (behavioral proof of the clause — replaces the
    // retired prose-fragment pin).
    await waitFor(() => expect(runtime.store[COOLDOWNS_KEY]).toMatchObject({ freezing_burst: { round: 1 } }));
    await waitFor(() => expect(aoeProps.current).not.toBe(null));
    expect(aoeProps.current.saveDc).toBe(20);
    // The picker forwards the raw authored save_type (MonsterCardModal.jsx
    // executeBlockSaveRoll: spellInfo?.saveType || action.save_type — no
    // spell mapping for this row), so pin the exact disk value, not an
    // abbr-or-full either/or.
    expect(aoeProps.current.saveType).toBe('Constitution');
    // The row authors dc_success "none" (RAW — SRD 5.2.1: a successful save
    // pays NOTHING; the book's "Failure or Success" tail is the dragon's own
    // cooldown, not half damage); a delegate row would have rolled instead
    // of opening the picker at all.
    expect(aoeProps.current.dcSuccess).toBe('none');
    // dice/speed-zero honesty is MA-0260 scope (byte-exact owner:
    // SaveAttackAoeModal.freezing-burst-ancient-white.test.jsx) — the gate
    // and its inputs are judged here.
    expect(aoeProps.current.titleOverride).toContain('30-ft Radius');
  });

  it('Pounce gated click spends 1 and rolls the delegated +14 Rend attack, zero console dead-end', async () => {
    renderAWhite({ max: 3, used: 0 });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fireEvent.click(whiteRow('Pounce').querySelector('.mc-dice-link-legendary'));
    await waitFor(() => expect(runtime.store[KEY]).toEqual({ max: 3, used: 1 }));
    await waitFor(() => expect(ROLLERS.rollAttack).toHaveBeenCalled());
    expect(ROLLERS.rollAttack.mock.calls[0][0]).toBe('Pounce (Rend attack)');
    expect(ROLLERS.rollAttack.mock.calls[0][1]).toBe(14);
    const options = ROLLERS.rollAttack.mock.calls[0][2];
    expect(options.autoDamageFormula).toBe('2d8 + 8');
    expect(options.damageType).toBe('Slashing');
    expect(options.autoDamageSecondaryFormula).toBe('2d6');
    expect(options.autoDamageSecondaryDamageType).toBe('Cold');
    expect(options.targetName).toBe('TestPC');
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });
});
