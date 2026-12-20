// @maintained-by-ai 2026-12-11
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import BlindnessDeafnessModal from './BlindnessDeafnessModal.jsx';

// Ownership: this lane owns the handleApplyOverride seam — NPC auto-resolution
// (exact save-result payload per scenario + condition gating + the full
// failed-save write contract), the player save-prompt arming (durable
// consequence contract, arm-quiet), the initiative-rolled clear flow, and
// Cancel/Back write-inertness. Base render/click → base .test.jsx lane;
// renderBody/renderActions display edges + Cancel-exclusivity + Back
// transition → .edge-cases.test.jsx lane; handleSaveResultOverride →
// .saveResult.test.jsx lane; the multi-select drop-bug end-to-end through the
// REAL base → .multi-target.test.jsx lane; dismissed saves →
// .save-dismissed.test.jsx lane.
// (2026-12-11 trim — do not re-add here: the hand-built expirationQueue drain
// rows (expirationQueue.test.js owns the seam semantics, and the old rows were
// never derived from the modal's own addExpiration payload); the DEAFENED twin
// of the write contract (identical execution path — no effect-dependent branch
// exists in applyConditionConsequence/logSaveEntry, and the field-level
// assertions pin the effect's ride-through); the standalone NPC-save-success
// test (folded into the scenario table); the seam-level multi-target test
// (.multi-target.test.jsx pins the same regression end-to-end with the real
// base).)

const baseCombatSummary = {
    creatures: [
        { name: 'Goblin1', type: 'npc', saveBonuses: { con: 2 } },
        { name: 'Orc Warrior', type: 'npc', saveBonuses: { con: 4 } },
        { name: 'Elf Mage', type: 'player', saveBonuses: { con: 1 } },
    ],
};

const BLENDED = { key: 'blinded', label: 'Blinded', condition: 'blinded' };
const DEAFENED = { key: 'deafened', label: 'Deafened', condition: 'deafened' };

// Base mock mirrors the real base: selection lives in the component's
// extraState, and renderBody/renderActions run with a ctx built from it.
vi.mock('./shared/AreaEffectTargetModalBase.jsx', () => ({
    default: vi.fn(({ renderBody, renderActions, featureName, icon, onClose, extraState, combatSummary }) => {
        const ctx = {
            selected: new Set(),
            processing: false,
            results: [],
            pendingPrompts: [],
            eligibleTargets: [],
            toggleTarget: vi.fn(),
            handleApply: vi.fn(),
            selectedEffect: extraState?.selectedEffect ?? null,
            allResolved: false,
            setProcessing: vi.fn(),
            setResults: vi.fn(),
            setPendingPrompts: vi.fn(),
            combatSummary: combatSummary || baseCombatSummary,
        };

        return (
            <div data-testid="area-effect-modal-base" className="sp-overlay" onClick={onClose}>
                <div className="sp-modal" onClick={(e) => e.stopPropagation()}>
                    <div className="sp-header">
                        <i className={icon}></i> {featureName}
                    </div>
                    <div className="sp-body">
                        {renderBody ? renderBody(ctx) : null}
                    </div>
                    <div className="sp-actions" data-testid="sp-actions">
                        {renderActions ? renderActions(ctx) : null}
                    </div>
                </div>
            </div>
        );
    }),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 15),
}));

vi.mock('../../../services/combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: (name) => name,
        guid: vi.fn(() => 'test-guid-123'),
    },
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/spells/blindnessDeafnessHandler.js', () => ({
    handle: vi.fn(),
    getEffectOptions: vi.fn(() => [BLENDED, DEAFENED]),
}));

import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as conditionSaveService from '../../../services/combat/conditions/conditionSaveService.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as logService from '../../../services/ui/logService.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import utils from '../../../services/ui/utils.js';
import AreaEffectTargetModalBase from './shared/AreaEffectTargetModalBase.jsx';

// Fresh props (and fresh onClose) per call — never a shared fixture.
function makeProps(overrides = {}) {
    return {
        combatSummary: baseCombatSummary,
        attackerName: 'Witch1',
        attackerPos: { gridX: 10, gridY: 10 },
        saveDc: 14,
        campaignName: 'test-campaign',
        mapData: null,
        onClose: vi.fn(),
        characters: [],
        featureName: 'Blindness/Deafness',
        rangeFeet: 120,
        ...overrides,
    };
}

// Mounts the modal and returns { props, passed } — the props plus the exact
// props object the component handed to the base (source of the handler seam).
function mount(overrides) {
    const props = makeProps(overrides);
    render(<BlindnessDeafnessModal {...props} />);
    return { props, passed: AreaEffectTargetModalBase.mock.calls.at(-1)[0] };
}

function getApplyFn(overrides) {
    return mount(overrides).passed.handleApplyOverride;
}

// Minimal ctx for direct handleApplyOverride invocation.
function makeCtx(overrides = {}) {
    return {
        selectedEffect: BLENDED,
        processing: false,
        combatSummary: baseCombatSummary,
        results: [],
        pendingPrompts: [],
        allResolved: false,
        selected: new Set(['Goblin1']),
        eligibleTargets: [],
        toggleTarget: vi.fn(),
        handleApply: vi.fn(),
        setProcessing: vi.fn(),
        setResults: vi.fn(),
        setPendingPrompts: vi.fn(),
        ...overrides,
    };
}

// The full write surface this modal can touch — used to prove inertness.
function expectNoWrites() {
    expect(diceRoller.rollD20).not.toHaveBeenCalled();
    expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
    expect(savePromptService.sendSaveResult).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
}

// Dead-lane resurrection guard (2026-12-03): the `blindnessDeafness_<cond>`
// victim flag had ZERO readers app-wide (the write plus the listener's null
// back were the lane's only references), so both were deleted. No commit or
// initiative-clear path may ever write or null that key again.
function expectNoDeadFlagWrites() {
    expect(runtimeState.setRuntimeValue.mock.calls
        .filter(([, key]) => String(key).startsWith('blindnessDeafness_')))
        .toEqual([]);
}

describe('BlindnessDeafnessModal handlers', () => {
    beforeEach(() => {
        diceRoller.rollD20.mockReturnValue(15);
        utils.guid.mockReturnValue('test-guid-123');
        runtimeState.getRuntimeValue.mockReturnValue(null);
    });

    afterEach(() => {
        // mockReset (not clearAllMocks) so return stubs cannot leak across
        // tests. AreaEffectTargetModalBase and getEffectOptions are
        // deliberately NOT reset — their mock rendering/stubs live in the
        // vi.mock factories and must survive.
        diceRoller.rollD20.mockReset();
        utils.guid.mockReset();
        runtimeState.getRuntimeValue.mockReset();
        runtimeState.setRuntimeValue.mockReset();
        expirations.addExpiration.mockReset();
        conditionSaveService.addCondition.mockReset();
        logService.addEntry.mockReset();
        savePromptService.sendSavePrompt.mockReset();
        savePromptService.sendSaveResult.mockReset();
    });

    // ── handleApplyOverride — NPC auto-resolution ──

    describe('handleApplyOverride - NPC auto-resolution', () => {
        // The save math per target (bonus lookup, DC comparison, exact
        // payload/ctx bookkeeping) PLUS the condition gating: a saved target
        // writes no condition state and chronicles the save row only; a failed
        // save commits the condition (full shape pinned in the write-contract
        // test below) and chronicles two rows (applied + save).
        it.each([
            { title: 'an NPC fails the CON save', target: 'Goblin1', roll: 1, success: false, total: 3, saveBonus: 2 },
            { title: 'an NPC rolls high enough and saves', target: 'Orc Warrior', roll: 11, success: true, total: 15, saveBonus: 4 },
            { title: 'a creature missing from combatSummary is treated as an NPC with +0 save', target: 'Unknown Creature', roll: 5, success: false, total: 5, saveBonus: 0 },
        ])('auto-resolves $target with the exact save result and condition gating — $title', ({ target, roll, success, total, saveBonus }) => {
            const applyFn = getApplyFn();
            diceRoller.rollD20.mockReturnValue(roll);
            const ctx = makeCtx({ selected: new Set([target]) });

            act(() => {
                applyFn(ctx);
            });

            expect(ctx.setProcessing).toHaveBeenCalledWith(true);
            expect(diceRoller.rollD20).toHaveBeenCalledTimes(1);
            expect(savePromptService.sendSaveResult).toHaveBeenCalledWith('test-campaign', target, {
                promptId: 'test-guid-123',
                success,
                roll,
                total,
                saveBonus,
                rawRolls: [roll, roll],
            });
            expect(ctx.setResults).toHaveBeenCalledWith([{ targetName: target, success, roll, total, saveBonus }]);
            expect(ctx.setPendingPrompts).toHaveBeenCalledWith([]);

            if (success) {
                expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
                expect(expirations.addExpiration).not.toHaveBeenCalled();
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
                expect(logService.addEntry).toHaveBeenCalledTimes(1);
                expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
                    type: 'roll',
                    name: 'Blindness/Deafness',
                    characterName: target,
                    rollType: 'save',
                    attackerName: 'Witch1',
                    targetName: target,
                    saveDc: 14,
                    saveType: 'CON',
                    saveResult: 'success',
                    total,
                    rolls: [roll],
                    bonus: saveBonus,
                    timestamp: expect.any(Number),
                });
            } else {
                expect(conditionSaveService.addCondition).toHaveBeenCalledTimes(1);
                expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
                expect(logService.addEntry).toHaveBeenCalledTimes(2);
            }
        });

        // B4-1 fleet sweep (fixpass#728 PLAYER-check canon, ruling 2026-12-20):
        // ONLY an exact 'player' type takes the player-prompt branch. The former
        // `type === 'npc'` allowlist misrouted 'monster'-typed AND type-less
        // creatures into the PLAYER prompt (the #560-traced quirk) — these two
        // arms pin the fixed routing: both auto-roll on the MONSTER branch. (The
        // `!target` arm — a creature MISSING from combatSummary — is already
        // pinned by the table above.)
        it.each([
            { label: 'a "monster"-typed creature', creature: { name: 'Monster M', type: 'monster', saveBonuses: { con: 2 } } },
            { label: 'a type-less creature', creature: { name: 'Mystery M', saveBonuses: { con: 2 } } },
        ])('routing: $label auto-rolls on the MONSTER branch — exact save-result, no prompt', ({ creature }) => {
            diceRoller.rollD20.mockReturnValue(15);
            const combatSummary = { creatures: [creature] };
            const applyFn = getApplyFn({ combatSummary });
            const ctx = makeCtx({ combatSummary, selected: new Set([creature.name]) });

            act(() => {
                applyFn(ctx);
            });

            // The monster branch fired: one pinned d20, one auto save-result, NO prompt.
            expect(diceRoller.rollD20).toHaveBeenCalledTimes(1);
            expect(savePromptService.sendSaveResult).toHaveBeenCalledWith('test-campaign', creature.name, {
                promptId: 'test-guid-123',
                success: true,
                roll: 15,
                total: 17,
                saveBonus: 2,
                rawRolls: [15, 15],
            });
            expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
            expect(ctx.setResults).toHaveBeenCalledWith([{ targetName: creature.name, success: true, roll: 15, total: 17, saveBonus: 2 }]);
            expect(ctx.setPendingPrompts).toHaveBeenCalledWith([]);
        });

        it('applies the full write contract to the NPC when the blinded save fails', () => {
            const applyFn = getApplyFn();
            diceRoller.rollD20.mockReturnValue(1);
            const ctx = makeCtx();
            // The condition-commit lane (mocked addCondition above) lands the
            // condition + {dc, ability} meta in production; seed the store so
            // the B/D repeat-save marker merge (owner ruling 2026-12-18) sees
            // the landed condition and merges beside the existing meta.
            runtimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (name === 'Goblin1' && key === 'activeConditions') return ['blinded'];
                if (name === 'Goblin1' && key === 'activeConditionMeta') return { blinded: { dc: 14, ability: 'CON' } };
                return null;
            });

            let persisted = 0;
            const onPersist = () => { persisted += 1; };
            window.addEventListener('combat-summary-updated', onPersist);

            act(() => {
                applyFn(ctx);
            });

            window.removeEventListener('combat-summary-updated', onPersist);

            expect(conditionSaveService.addCondition).toHaveBeenCalledWith({
                combatSummary: baseCombatSummary,
                creatureName: 'Goblin1',
                conditionDef: BLENDED,
                dc: 14,
                ability: 'CON',
                getRuntimeValue: runtimeState.getRuntimeValue,
                setRuntimeValue: runtimeState.setRuntimeValue,
                campaignName: 'test-campaign',
                playerStats: undefined,
            });
            // B/D repeat-save marker (owner ruling 2026-12-18): the FLIP of
            // the old "apply writes NO direct runtime key" pin — that pin
            // guarded the DEAD victim-flag lane (zero readers, deleted
            // 2026-12-03). This marker is NOT dead: the turn-end consumer
            // (blindnessDeafnessService, registered at
            // navigationHandlers.applyOutgoingTurnEndPasses) + both gated
            // badge-click faces read it. The meta merge preserves the
            // {dc, ability} stamp the condition-commit lane wrote.
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Goblin1', 'activeConditionMeta', {
                blinded: { dc: 14, ability: 'CON', repeatSave: { source: 'Witch1', featureName: 'Blindness/Deafness' } },
            }, 'test-campaign');
            expectNoDeadFlagWrites();
            // LANE G1 (owner ruling D4=A 2026-11-29) + owner ruling
            // 2026-12-18: disk authors '1 minute', concentration FALSE ⇒
            // FINITE 10 rounds + the DERIVED class (10 ⇒ 'combat'). The clock
            // is the authored DURATION BACKSTOP — the primary RAW ender is
            // the turn-END repeat save (blindnessDeafnessService). The
            // drain/maturity semantics of the 'combat' class are owned by
            // expirationQueue.test.js — this lane only pins the payload the
            // modal authors.
            expect(expirations.addExpiration).toHaveBeenCalledWith({
                attackerName: 'Witch1',
                targetName: 'Goblin1',
                effects: [{ type: 'condition', condition: 'blinded' }],
                campaignName: 'test-campaign',
                rounds: 10,
                until: 'combat',
            });
            expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'condition',
                action: 'applied',
                characterName: 'Goblin1',
                condition: 'Blinded',
                dc: 14,
                ability: 'CON',
                sourceName: 'Witch1',
                timestamp: expect.any(Number),
            });
            expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'roll',
                name: 'Blindness/Deafness',
                characterName: 'Goblin1',
                rollType: 'save',
                attackerName: 'Witch1',
                targetName: 'Goblin1',
                saveDc: 14,
                saveType: 'CON',
                saveResult: 'failure',
                total: 3,
                rolls: [1],
                bonus: 2,
                timestamp: expect.any(Number),
            });
            // persistAndNotify fired exactly once during apply.
            expect(persisted).toBe(1);
        });

        const inertCases = [
            { title: 'no effect is selected', ctxOverride: { selectedEffect: null } },
            { title: 'no targets are selected', ctxOverride: { selected: new Set() } },
        ];

        it.each(inertCases)('is completely inert when $title', ({ ctxOverride }) => {
            const applyFn = getApplyFn();
            const ctx = makeCtx(ctxOverride);

            act(() => {
                applyFn(ctx);
            });

            expect(ctx.setProcessing).not.toHaveBeenCalled();
            expect(ctx.setResults).not.toHaveBeenCalled();
            expect(ctx.setPendingPrompts).not.toHaveBeenCalled();
            expectNoWrites();
        });
    });

    // ── handleApplyOverride — player save prompt ──

    describe('handleApplyOverride - player save prompt', () => {
        it('sends the exact save prompt and defers all condition writes to the player response', () => {
            const applyFn = getApplyFn();
            const ctx = makeCtx({ selected: new Set(['Elf Mage']) });

            act(() => {
                applyFn(ctx);
            });

            expect(ctx.setProcessing).toHaveBeenCalledWith(true);
            // The payload carries the durable `consequence` contract (bug-
            // replayed-save-prompt-resolves-with-zero-consequences): it rides
            // the arrival key through a reload so the replayed resolve can
            // land the condition/clock/rows without this mounted modal.
            expect(savePromptService.sendSavePrompt).toHaveBeenCalledWith('test-campaign', {
                promptId: 'test-guid-123',
                targetName: 'Elf Mage',
                saveType: 'CON',
                saveDc: 14,
                sourceName: 'Witch1',
                consequence: {
                    kind: 'condition',
                    featureName: 'Blindness/Deafness',
                    condition: 'blinded',
                    conditionLabel: 'Blinded',
                    dc: 14,
                    ability: 'CON',
                    attackerName: 'Witch1',
                    expiryRounds: 10,
                },
            });
            // The GM never rolls or commits state for a player target.
            expect(diceRoller.rollD20).not.toHaveBeenCalled();
            expect(savePromptService.sendSaveResult).not.toHaveBeenCalled();
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
            expect(ctx.setResults).toHaveBeenCalledWith([]);
            expect(ctx.setPendingPrompts).toHaveBeenCalledWith([{ promptId: 'test-guid-123', targetName: 'Elf Mage' }]);

            // Arm time writes NO log row: the old "waiting" placeholder
            // pre-stamped total 0 / saveResult 'failure' before the player had
            // rolled — a premature false verdict. The honest save row lands at
            // the resolve seam (see .saveResult.test.jsx).
            expect(logService.addEntry).not.toHaveBeenCalled();
        });
    });

    // ── initiative-rolled event ──

    describe('initiative-rolled event', () => {
        // Malformed events must not crash the window listener (a null detail
        // would throw on property access without the guard) and must write
        // nothing. The non-caster roll is pinned in the clear-flow test below
        // against a POPULATED affectedTargets — the only state where a guard
        // lapse could actually write.
        it('is inert when the initiative event is malformed', () => {
            mount();

            act(() => {
                window.dispatchEvent(new CustomEvent('initiative-rolled', { detail: null }));
                window.dispatchEvent(new CustomEvent('initiative-rolled', { detail: {} }));
            });

            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
        });

        it('clears the applied condition with exact runtime writes when the caster rolls initiative', () => {
            const applyFn = getApplyFn();
            diceRoller.rollD20.mockReturnValue(1);
            act(() => {
                applyFn(makeCtx());
            });
            // Apply writes NO direct runtime key: the victim flag lane was
            // dead (zero readers) and deleted 2026-12-03; the condition
            // commit rides the (mocked) addCondition service only.
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

            // A non-caster roll must not clear anything.
            act(() => {
                window.dispatchEvent(new CustomEvent('initiative-rolled', { detail: { characterName: 'OtherCharacter' } }));
            });
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

            runtimeState.getRuntimeValue.mockImplementation((name, key) =>
                key === 'activeConditions' ? ['blinded', 'prone'] : null
            );

            act(() => {
                window.dispatchEvent(new CustomEvent('initiative-rolled', { detail: { characterName: 'Witch1' } }));
            });

            expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('Goblin1', 'activeConditions');
            // The listener's ONLY runtime write is the activeConditions
            // strip — the old `blindnessDeafness_blinded` null-ing follow-up
            // is gone (dead lane, zero readers).
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Goblin1', 'activeConditions', ['prone'], 'test-campaign');
            expectNoDeadFlagWrites();
            expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'condition',
                action: 'removed',
                characterName: 'Witch1',
                condition: 'blinded',
                reason: 'Initiative rolled - new combat',
                sourceName: 'Witch1',
                timestamp: expect.any(Number),
            });

            // Clear is one-shot: a second caster roll writes nothing further.
            act(() => {
                window.dispatchEvent(new CustomEvent('initiative-rolled', { detail: { characterName: 'Witch1' } }));
            });
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(logService.addEntry.mock.calls.filter(([, entry]) => entry.action === 'removed')).toHaveLength(1);
        });
    });

    // ── Cancel / Back are write-inert ──
    // Button presence/exclusivity and the Back render transition are owned
    // by the base and edge-cases lanes (the plain no-selection Cancel →
    // onClose is pinned in the base lane); here we only pin that closing or
    // backing out never touches the runtime, the log, or the prompt channel.

    describe('cancel / back inertness', () => {
        it('Cancel and Back are write-inert — Cancel closes once, Back clears the selection', () => {
            const { props } = mount();

            // Selection in place: the full Roll/Back/Cancel action row.
            fireEvent.click(screen.getByRole('button', { name: /Blinded/ }));

            fireEvent.click(within(screen.getByTestId('sp-actions')).getByRole('button', { name: 'Cancel' }));
            expect(props.onClose).toHaveBeenCalledTimes(1);
            expectNoWrites();

            fireEvent.click(within(screen.getByTestId('sp-actions')).getByRole('button', { name: 'Back' }));
            expect(AreaEffectTargetModalBase.mock.calls.at(-1)[0].extraState.selectedEffect).toBeNull();
            expectNoWrites();
        });
    });
});
