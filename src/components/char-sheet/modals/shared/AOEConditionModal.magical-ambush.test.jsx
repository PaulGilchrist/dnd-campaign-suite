// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// S298 (owner ruling 2026-12-23 — Class C family-extension of S296/S287, #1351):
// Magical Ambush condition-only-AoE pins. S296 threaded the signal into the
// SaveAttackAoeModal picker lane; THE SAME bug family persisted here —
// buildConditionOnlyAoePopup (savePath.js) didn't thread the cast-seam signal
// and this modal's save leg (resolveNpcTarget) read ONLY heightenTarget, so
// the rogue's own subclass feature did not auto-disadvantage targets in a
// condition-only area effect (Grease/Entangle — no damage, fail-grants a
// condition). The player prompt leg had NO disadvantage channel at all.
//
// The signal (S287 shape, stamped at the execution/index.js CLA-219 chokepoint
// and threaded by savePath's buildConditionOnlyAoePopup) folds per-creature
// per-ruleset — EXACTLY mirroring the S287 aoeService fold and the S296
// picker fold:
//   2024 { mode:'invisible', armed }  → armed disadvantages EVERY creature.
//   2014 { mode:'hidden', hiddenFromAll, hiddenFrom } → only the covered
//       observers (per-observer hidden state).
// Book text both rulesets (public/data/classes.json 2014 Arcane Trickster 9 +
// public/data/2024/classes.json 2024 Arcane Trickster 9): "any saving throw it
// makes against the spell" — this lane forces exactly those. Sage Advice
// (Crawford 2017-08-03): "works with any spell that forces a creature to make
// a saving throw" — area saves included.
//
// Harness mirrors SaveAttackAoeModal.magical-ambush.test.jsx (S296's pin set)
// on this lane's save-flow kit (CreatureSelectionModal picker lane).
//
// RNG — BRANCH-SEMANTICS proof (parity model probe-verified on this harness:
// render + picker clicks consume ZERO draws; the dice draws inside
// resolveAllSaves' loop are consecutive; React's task-scheduler consumption
// lands AFTER the loop). The alternating stream hands every consecutive pair
// one 0.95 (→20) and one 0.05 (→2). The armed branch draws BOTH dice and
// keeps min() → ALWAYS 2 regardless of pair-boundary parity (the two draws
// are consecutive). The normal branch keeps its SINGLE first draw — so
// consecutive normal-branch targets ALTERNATE with the draw index (this lane's
// lazy ternary draws one die; S296's picker lane always drew two). The pins
// therefore place every normal-branch face at an EVEN draw index (first draw
// of the flow, or the third draw after an armed pair): a mutant that un-threads
// the signal flips a covered target to the single-die branch (20-pass where 2-
// fail is expected) and reddens the pins; a mutant that folds on armed:false
// reddens the disarmed control (its min(20,2) → 2 fails where 20 passes); the
// PC disarmed prompt face (RNG-free machine truth) reddens any always-fold
// mutant.

import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import AOEConditionModal from './AOEConditionModal.jsx';

// ── Mocked modules (this lane's save-flow kit) ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
    getAllyList: vi.fn(),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(),
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

// Clock CONTENT is owned by expiry.test.jsx; '1 minute' Grease duration
// derives NO round clock (SP-024) — the real expirations.js stays out of this
// harness regardless (isolation).
vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// Re-import mocked modules
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';

// ── Fixtures ──

const campaignName = 'test-campaign';

const combatSummary = {
    creatures: [
        { name: 'Goblin One', type: 'npc', currentHp: 5, maxHp: 10, saveBonuses: { con: 0 } },
        { name: 'Goblin Two', type: 'npc', currentHp: 5, maxHp: 10, saveBonuses: { con: 0 } },
        { name: 'Player One', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { con: 1 } },
        { name: 'Player Two', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { con: 1 } },
    ],
};

// S287 signal shapes (produced by the execution/index.js resolver
// discriminant; consumed here pure — zero store reads).
const INVISIBLE_ARMED = { mode: 'invisible', armed: true, hiddenFromAll: false, hiddenFrom: [] };
const INVISIBLE_DISARMED = { mode: 'invisible', armed: false, hiddenFromAll: false, hiddenFrom: [] };
const HIDDEN_FROM_ALL = { mode: 'hidden', armed: false, hiddenFromAll: true, hiddenFrom: [] };
const hiddenFrom = (...names) => ({ mode: 'hidden', armed: false, hiddenFromAll: false, hiddenFrom: names });

function makeProps(overrides = {}) {
    return {
        action: { name: 'Grease' },
        playerStats: { name: 'Wizard1', level: 10 },
        campaignName,
        saveType: 'CON',
        saveDc: 15, // 2 + 0 < 15 (disadvantage flips a 20-pass into a fail); 20 + 0 ≥ 15 (normal keeps the save)
        duration: '1 minute', // the disk Grease duration byte — SP-024 derives NO round clock
        effects: [{ type: 'blinded', condition: 'blinded' }],
        conditionLabel: 'Blinded',
        onClose: vi.fn(),
        ...overrides,
    };
}

// ── Helpers ──

// One bounded macrotask yield inside act(): drains the un-awaited confirm
// chain (addEntry → resolveAllSaves → setPendingPrompts render) — the
// save-flow harness idiom.
function flush(action) {
    return act(async () => {
        if (action) action();
        await new Promise(resolve => setTimeout(resolve, 0));
    });
}

function pick(...names) {
    names.forEach(n => fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(n) })));
    return flush(() => {
        fireEvent.click(screen.getByRole('button', { name: new RegExp(`Grease \\(${names.length}\\)`) }));
    });
}

function saveResultFor(targetName) {
    return addEntry.mock.calls.map(c => c[1]).find(e => e && e.type === 'save_result' && e.targetName === targetName);
}

function conditionWritesFor(targetName) {
    return setRuntimeValue.mock.calls.filter(
        call => call[0] === targetName && call[1] === 'activeConditions'
    );
}

function promptFor(targetName) {
    const call = sendSavePrompt.mock.calls.find(c => c[1].targetName === targetName);
    expect(call, targetName).toBeTruthy();
    return call[1];
}

// Branch-semantics assertions (see header).
function expectDisadvantagedNPC(name) {
    const row = saveResultFor(name);
    expect(row, name).toBeTruthy();
    expect(row.roll).toBe(2); // min of the {20, 2} pair kept — the branch fired
    expect(row.success).toBe(false); // 2 + 0 < DC 15
    const writes = conditionWritesFor(name);
    expect(writes, name).toHaveLength(1);
    expect(writes[0][2]).toContain('blinded');
}

function expectNormalNPC(name) {
    const row = saveResultFor(name);
    expect(row, name).toBeTruthy();
    expect(row.roll).toBe(20); // first die kept — NO min logic
    expect(row.success).toBe(true); // 20 + 0 ≥ DC 15
    expect(conditionWritesFor(name)).toHaveLength(0);
}

// ── RNG stream — S296's alternating (call 1 → 0.95 → 20, call 2 → 0.05 → 2, …) ──

let randomSpy;
let callCount;

beforeEach(() => {
    vi.resetAllMocks();
    getCombatSummary.mockReturnValue(combatSummary);
    getRuntimeValue.mockReturnValue([]);
    setRuntimeValue.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
    persistAndNotify.mockReturnValue(undefined);
    getAllyList.mockReturnValue(null);
    callCount = 0;
    randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => (callCount++ % 2 === 0 ? 0.95 : 0.05));
});

afterEach(() => randomSpy.mockRestore());

// ── Tests ──

describe('AOEConditionModal - Magical Ambush condition-only lane (S298)', () => {
    it('NPC face, 2024 armed (single target): the disadvantage flips a would-be save (20) to a failing 2 — min kept, condition applied', async () => {
        render(<AOEConditionModal {...makeProps({ magicalAmbush: INVISIBLE_ARMED })} />);
        await pick('Goblin One');
        expectDisadvantagedNPC('Goblin One');
    });

    it('NPC face, no signal (single target): byte-inert control — first die (20) kept, the save passes, no condition', async () => {
        render(<AOEConditionModal {...makeProps()} />);
        await pick('Goblin One');
        expectNormalNPC('Goblin One');
    });

    it('NPC face, 2024 armed (multi target): EVERY creature in the area is disadvantaged — both goblins keep the min', async () => {
        render(<AOEConditionModal {...makeProps({ magicalAmbush: INVISIBLE_ARMED })} />);
        await pick('Goblin One', 'Goblin Two');
        expectDisadvantagedNPC('Goblin One');
        expectDisadvantagedNPC('Goblin Two');
    });

    it('NPC face, 2024 disarmed: armed:false is byte-inert — both goblins stay on the first-die (normal) branch', async () => {
        render(<AOEConditionModal {...makeProps({ magicalAmbush: INVISIBLE_DISARMED })} />);
        await pick('Goblin One', 'Goblin Two');
        expectNormalNPC('Goblin One');
        expectNormalNPC('Goblin Two');
    });

    it('NPC face, 2014 hidden-from-all: the GM-stamped universal hidden row disadvantages EVERY creature', async () => {
        render(<AOEConditionModal {...makeProps({ magicalAmbush: HIDDEN_FROM_ALL })} />);
        await pick('Goblin One', 'Goblin Two');
        expectDisadvantagedNPC('Goblin One');
        expectDisadvantagedNPC('Goblin Two');
    });

    it('NPC face, 2014 hidden-from-cover: ONLY the covered observer is disadvantaged — the uncovered goblin stays normal', async () => {
        render(<AOEConditionModal {...makeProps({ magicalAmbush: hiddenFrom('Goblin One') })} />);
        await pick('Goblin One', 'Goblin Two');
        expectDisadvantagedNPC('Goblin One');
        expectNormalNPC('Goblin Two');
    });

    it('PC face, 2024 armed: every player prompt carries disadvantage:true (CLA-063 machine truth)', async () => {
        render(<AOEConditionModal {...makeProps({ magicalAmbush: INVISIBLE_ARMED })} />);
        await pick('Player One', 'Player Two');
        expect(promptFor('Player One').disadvantage).toBe(true);
        expect(promptFor('Player Two').disadvantage).toBe(true);
    });

    it('PC face, 2024 disarmed: prompts stay byte-inert disadvantage:false', async () => {
        render(<AOEConditionModal {...makeProps({ magicalAmbush: INVISIBLE_DISARMED })} />);
        await pick('Player One', 'Player Two');
        expect(promptFor('Player One').disadvantage).toBe(false);
        expect(promptFor('Player Two').disadvantage).toBe(false);
    });

    it("PC face, 2014 hidden-from-cover: only the covered player's prompt carries disadvantage:true", async () => {
        render(<AOEConditionModal {...makeProps({ magicalAmbush: hiddenFrom('Player One') })} />);
        await pick('Player One', 'Player Two');
        expect(promptFor('Player One').disadvantage).toBe(true);
        expect(promptFor('Player Two').disadvantage).toBe(false);
    });
});

// ── S300 re-audit (owner doctrine 2026-12-23 — "never defer a book-true
// deviation"): Heightened Spell PC-face parity. The NPC leg (resolveNpcTarget)
// and SaveAttackAoeModal.promptDisadvantage (SaveAttackAoeModal.jsx:123-124)
// both fold `heightenTarget === targetName` into the save disadvantage; THIS
// modal's player-prompt leg folded ONLY the ambush signal — a heighten
// selection on a PC silently dropped the paid metamagic (3 SP 2014 / 2 SP
// 2024). Book (both editions): Heightened gives "one target of the spell"
// Disadvantage on its save(s) — one of the spell's targets, AoE included
// (2014 PHB Metamagic + 2024 PHB; FoundryVTT SRD packs carry both verbatim).
// The picker lists every creature in the area, so PCs are heighten-eligible.
describe('AOEConditionModal - Heightened Spell PC-face parity (S300)', () => {
    // The heighten radio inside a target row (CreatureSelectionModal
    // PickerTargetRow — rendered only when metamagicHeighten is armed).
    function heightenRadioFor(name) {
        const checkbox = screen.getByRole('checkbox', { name: new RegExp(name) });
        const row = checkbox.closest('label');
        const radio = row.querySelector('input[name="heightenTarget"]');
        expect(radio, name).toBeTruthy();
        return radio;
    }

    it('PC face, heighten selected on a player: that player\'s prompt carries disadvantage:true — the other player stays false', async () => {
        render(<AOEConditionModal {...makeProps({ metamagicHeighten: true })} />);
        fireEvent.click(heightenRadioFor('Player One'));
        await pick('Player One', 'Player Two');
        expect(promptFor('Player One').disadvantage).toBe(true);
        expect(promptFor('Player Two').disadvantage).toBe(false);
    });

    it('PC face, metamagic armed but no heighten selection: prompts stay byte-inert disadvantage:false', async () => {
        render(<AOEConditionModal {...makeProps({ metamagicHeighten: true })} />);
        await pick('Player One', 'Player Two');
        expect(promptFor('Player One').disadvantage).toBe(false);
        expect(promptFor('Player Two').disadvantage).toBe(false);
    });

    it('heighten on an NPC routes to the NPC leg only: the goblin keeps the min (failing save), the player prompt stays false — the single selection never leaks across legs', async () => {
        render(<AOEConditionModal {...makeProps({ metamagicHeighten: true })} />);
        fireEvent.click(heightenRadioFor('Goblin One'));
        await pick('Goblin One', 'Player One');
        expectDisadvantagedNPC('Goblin One');
        expect(promptFor('Player One').disadvantage).toBe(false);
    });
});