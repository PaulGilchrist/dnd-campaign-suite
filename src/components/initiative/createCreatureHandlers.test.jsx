// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Base lane for createCreatureHandlers.js: per-lane HP store writes (the hp-clamp and
// sp069 lanes cite this file as their owner), death-save revival resets (cited by
// deathSaveRules.test.js), initiative/name/target/remove/clear contracts + the +NPC
// roster-join reporting faces, plus the
// one component-level smoke that proves real Initiative wires GM inputs to these
// handlers (only face in this suite that does — CreatureCard.*.test.jsx render the card
// directly; initiative.test.jsx covers Clear/render/+NPC titles; initiative-callbacks.
// test.jsx owns the keydown "+" and +NPC picker-open DOM faces).
// Lane split vs createCreatureHandlers.sp069.test.js: hypno-break wiring is THEIRS
// exclusively — no hypno asserts here (breakHypnoticPatternOnDamage is a bare stub).
// NOT re-pinned here — the strongest versions live in the sibling lanes: monster clamps,
// max-edit clamp bypass + maxHp stamp, delta-0 silent no-ops and hp_change audit shape →
// hp-clamp.test.js; player 0-floor + alive→down death-save prompt →
// gm-hp-death-floor.test.js; visitor PC-row ownership + Target Selection audit +
// overlay-hit arming + clear-transition bytes → target-ownership.test.js; victory bank
// math (rounds/foes/defeated/survivors/partySize/wipe) with the REAL clearCombat →
// placeholder-victory.test.js;
// latch-eviction seam + CLA-100 ordering → clearCombatLatches.test.js; encounter|
// completed seam rows → createCreatureHandlers.encounter-completed.test.js.
// Owned HERE (cited by siblings): +NPC roster-join reporting faces (the
// initiative-callbacks DOM-open leg cites this file for the join contract; the
// picker face itself is QuickNpcSpawn.test.jsx); IMP-1 evidence gate + closing-roster rewards
// (placeholder-victory); the unknown-overlay-id inert lane (friendly-fire); the GM
// accept lane's scoped-PATCH bytes + no-full-POST law (arm-race-context).
// mergeCombatSummaryWithCharacters is LIVE here (the Initiative smoke's mount-merge
// pins the roster-PC re-merge), not the (s)=>s inert carried by the sp069-family
// factory lanes.
// Filtered remove payload literal is pinned in the initiativeService remove lane —
// cited, not recomputed here.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Initiative from './Initiative.jsx';
import { createCreatureHandlers } from './createCreatureHandlers.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue, getStore } from '../../hooks/runtime/useRuntimeState.js';
import { clearDeathSavePrompt } from '../../services/combat/conditions/savePromptService.js';
import storage from '../../services/ui/storage.js';
import { removeNpc, renameNpc, setTarget, setInitiative, clearCombat } from '../../services/encounters/initiativeService.js';
import { addNPCToInitiative } from '../../services/npcs/npcCombatService.js';
import { setSessionPhase } from '../../services/combat/sessionService.js';
import { autoAwardCombatRewards } from '../../services/items/autoRewardService.js';
import { maybeGrantThiefsReflexesSecondTurn } from '../../services/combat/thiefsReflexesService.js';
import { vanishSummonAtZeroHp } from '../../services/combat/summons/summonedCreatureService.js';
import { sweepNewCombatClocks } from '../../services/rules/effects/zoneDurationClock.js';

vi.mock('../../hooks/runtime/useSSEEqualityGuard.js', () => ({ default: (setter) => setter }));
vi.mock('../../services/ui/utils.js', () => ({ default: { getName: (name) => name } }));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => {
    const syncStateStore = new Map();
    return {
        deleteRuntimeKey: vi.fn(),
        getStore: vi.fn(() => syncStateStore),
        // L5-001: TurnEconomyStrip subscribes via useRuntimeValue; null ⇒ enforcement off.
        useRuntimeValue: vi.fn(() => null),
        // useLootHandlers subscribes to cross-tab loot-draft echoes via addStorageChangeListener.
        addStorageChangeListener: vi.fn(() => () => {}),
        useSyncedState: vi.fn((key, prop, defaultValue) => {
            const storeKey = `${key}-${prop}`;
            if (!syncStateStore.has(storeKey)) {
                syncStateStore.set(storeKey, { value: defaultValue, setter: null });
            }
            const entry = syncStateStore.get(storeKey);
            if (!entry.setter) {
                entry.setter = vi.fn((newValue) => { entry.value = newValue; });
            }
            return [entry.value, entry.setter];
        }),
        listeners: new Map(),
        getRuntimeValue: vi.fn((_key, _prop, _campaign) => null),
        setRuntimeValue: vi.fn((_key, _prop, _value, _campaign) => {}),
        // CLA-100 clear seam: oncePerTurn.clearCombatLatches censuses each store's keys.
        getRuntimeKeysByPrefix: vi.fn(() => []),
        setRuntimeObject: vi.fn(),
    };
});
vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), patch: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));
vi.mock('../../services/combat/conditions/savePromptService.js', () => ({ clearDeathSavePrompt: vi.fn() }));
vi.mock('../../services/npcs/monsterUtils.js', () => ({ getMonsterImageUrl: vi.fn(() => Promise.resolve(null)), getMonsterData: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
    getAbilityLabel: (ability) => ability?.toUpperCase() || '',
    CONDITIONS: [
        { key: 'blinded', label: 'Blinded' }, { key: 'charmed', label: 'Charmed' },
        { key: 'deafened', label: 'Deafened' }, { key: 'frightened', label: 'Frightened' },
        { key: 'grappled', label: 'Grappled' }, { key: 'incapacitated', label: 'Incapacitated' },
        { key: 'invisible', label: 'Invisible' }, { key: 'paralyzed', label: 'Paralyzed' },
        { key: 'petrified', label: 'Petrified' }, { key: 'poisoned', label: 'Poisoned' },
        { key: 'prone', label: 'Prone' }, { key: 'restrained', label: 'Restrained' },
        { key: 'stunned', label: 'Stunned' }, { key: 'unconscious', label: 'Unconscious' },
    ],
}));
vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn(() => Promise.resolve({ npcs: [] })) }));
// The "+ NPC" picker's join lane (improve 2026-12-30): the factory hands the
// npc row to the NPC-page service; every face is mocked here (the service's
// own bytes are pinned by npcCombatService.test.js).
vi.mock('../../services/npcs/npcCombatService.js', () => ({ addNPCToInitiative: vi.fn() }));
// Spread the REAL pure helpers (resolveNPCHitPoints rides the QuickNpcSpawn
// picker rows) and keep the two lane overrides this file's consumers assert.
vi.mock('../../services/encounters/npcStatBlockUtils.js', async (importOriginal) => ({
    ...(await importOriginal()),
    npcToMonsterFormat: vi.fn(() => null),
    npcHasStatBlock: vi.fn(() => true),
}));
vi.mock('../../services/rules/effects/expirations.js', () => ({ expireStaleEffects: vi.fn(), applyTurnStartEffects: vi.fn(), applyTurnEndConditionRemoval: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/encounters/combatData.js', () => {
    const mock = {
        loadCombatSummary: vi.fn(() => Promise.resolve(null)),
        getCombatSummary: vi.fn(() => null),
        getActiveCreatureName: vi.fn(() => null),
        setCombatSummaryCache: vi.fn(),
        setCombatSummaryCacheIfCurrent: vi.fn(() => true),
    };
    return mock;
});
vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({ clearPerRoundMajestyTrackers: vi.fn() }));
vi.mock('../../services/encounters/initiativeService.js', () => ({
    setupCreatures: vi.fn((characters) => characters.map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null }))),
    removeNpc: vi.fn(),
    getNextCreatureName: vi.fn((cs, active) => { const idx = cs.creatures.findIndex((c) => c.name === active); if (idx < cs.creatures.length - 1) return { newActiveName: cs.creatures[idx + 1].name, roundIncrement: false }; return { newActiveName: cs.creatures[0].name, roundIncrement: true }; }),
    getPreviousCreatureName: vi.fn((cs, active) => { const idx = cs.creatures.findIndex((c) => c.name === active); if (idx > 0) return { newActiveName: cs.creatures[idx - 1].name, roundDecrement: false }; return { newActiveName: cs.creatures[cs.creatures.length - 1].name, roundDecrement: true }; }),
    isPreviousDisabled: vi.fn(() => false),
    setInitiative: vi.fn(),
    rollNpcInitiative: vi.fn(() => ({ roll: 15, bonus: 2, total: 17 })),
    renameNpc: vi.fn(() => Promise.resolve()),
    setTarget: vi.fn(),
    clearCombat: vi.fn((characters) => ({ round: 1, creatures: characters.map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null })) })),
    mergeCombatSummaryWithCharacters: vi.fn((initialSummary, characters) => {
        const names = new Set((initialSummary?.creatures ?? []).map(c => c.name));
        const newCreatures = characters.filter(ch => !names.has(ch.name)).map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null }));
        return { round: initialSummary?.round ?? 1, creatures: [...(initialSummary?.creatures ?? []), ...newCreatures] };
    }),
}));
vi.mock('../../services/combat/conditions/conditionSaveService.js', () => ({
    rollConditionSave: vi.fn(async () => ({ roll: 15, success: true, bonus: 2, bonusDetail: '' })),
    removeCondition: vi.fn(), addCondition: vi.fn(),
    buildConditionPopup: vi.fn(() => ({ name: 'Test Creature', condition: 'Blinded', type: 'save', rolls: [15], bonus: 2, targetName: 'Test Creature', targetAc: 10, hit: false, success: true, dc: 10 })),
}));
vi.mock('../../services/combat/concentration/concentrationService.js', () => ({
    rollConcentrationSave: vi.fn(async () => ({ roll: 15, success: true, bonus: 2, bonusDetail: '' })),
    breakConcentration: vi.fn(() => 'Shield'), addConcentration: vi.fn(),
    buildConcentrationPopup: vi.fn(() => ({ name: 'Test Creature', condition: null, spell: 'Shield', type: 'save', rolls: [15], bonus: 2, targetName: 'Test Creature', targetAc: 10, hit: false, success: true, dc: 10 })),
    cleanupConcentrationEffects: vi.fn(),
}));
vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logInitiativeRoll: vi.fn(), logConditionEvent: vi.fn(), logConcentrationSave: vi.fn(),
    logConditionSave: vi.fn(), logHpChange: vi.fn(), logNpcThreshold: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({
    getLog: vi.fn(async () => []),
    addEntry: vi.fn(async () => ({})),
}));
// Factory + component boundaries: session phase, auto-rewards, thieves' reflexes, summons,
// zone clocks (drainRoundWrapClocks is navigationHandlers'), hypno (sp069 lane owns asserts).
vi.mock('../../services/combat/sessionService.js', () => ({ setSessionPhase: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/items/autoRewardService.js', () => ({ autoAwardCombatRewards: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/combat/thiefsReflexesService.js', () => ({
    maybeGrantThiefsReflexesSecondTurn: vi.fn(),
    isSecondTurnEntry: vi.fn(() => false),
}));
vi.mock('../../services/combat/summons/summonedCreatureService.js', () => ({
    vanishSummonAtZeroHp: vi.fn(),
    stripSummonedFromCombatSummary: vi.fn((cs) => cs),
}));
vi.mock('../../services/rules/effects/zoneDurationClock.js', () => ({
    sweepNewCombatClocks: vi.fn(() => Promise.resolve()),
    drainRoundWrapClocks: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/rules/features/hypnoticPatternService.js', () => ({ breakHypnoticPatternOnDamage: vi.fn(() => false) }));
vi.mock('../encounter/MonsterCardModal.jsx', () => ({ default: () => <div data-testid="monster-card-modal" /> }));
vi.mock('../common/Subscriber.jsx', () => ({ default: () => <div data-testid="subscriber" /> }));
vi.mock('../common/Popup.jsx', () => ({ default: ({ children, onClickOrKeyDown }) => (<div data-testid="popup-overlay" onClick={onClickOrKeyDown}><div data-testid="popup-modal">{children}</div></div>) }));
vi.mock('../char-sheet/DiceRollResult.jsx', () => ({ default: ({ name }) => <div data-testid="dice-roll-result">{name}</div> }));
vi.mock('./CreatureCard.jsx', () => ({ default: ({ creature, isActive, isLocalhost, onHpChange, onInitiativeChange, onRemoveNpc }) => (
    <div data-testid={`creature-card-${creature.name}`} className={`creature-card ${creature.type} ${isActive ? 'active' : ''}`}>
        <span>{creature.name}</span>
        <input data-testid={`hp-input-${creature.name}`} type="number" value={creature.currentHp ?? 0} onChange={(e) => onHpChange && onHpChange(creature.name, parseInt(e.target.value) || 0)} />
        <input data-testid={`initiative-input-${creature.name}`} type="number" value={creature.initiative} onChange={(e) => onInitiativeChange && onInitiativeChange(creature.name, e.target.value)} />
        {creature.type !== 'player' && isLocalhost && (
            <button data-testid={`npc-remove-${creature.name}`} onClick={() => onRemoveNpc && onRemoveNpc(creature.name)} type="button" title="Remove NPC">X</button>
        )}
    </div>
) }));
vi.mock('./EffectAdder.jsx', () => ({ default: ({ targetName }) => (<div data-testid="effect-adder"><span>{targetName}</span></div>) }));

const campaignName = 'test-campaign';

function makeHandlers(creatures, overrides = {}) {
    const combatSummary = { round: 1, creatures };
    const setCombatSummary = vi.fn();
    const setActiveCreatureName = vi.fn();
    const characters = [
        { name: 'Alice', computedStats: { hitPoints: 20, currentHitPoints: 20, armorClass: 15 } },
        { name: 'Bob', computedStats: { hitPoints: 15, currentHitPoints: 15, armorClass: 14 } },
    ];
    const handlers = createCreatureHandlers({
        combatSummary,
        campaignName,
        campaignNpcs: [],
        setNpcImages: vi.fn(),
        overlays: [],
        setCombatSummary,
        setActiveCreatureName,
        characters,
        isLocalhost: true,
        ...overrides,
    });
    return { handlers, combatSummary, setCombatSummary, setActiveCreatureName, characters };
}

beforeEach(() => {
    vi.clearAllMocks();
    // Leak-free: the useSyncedState mirror persists at module scope across tests.
    getStore().clear();
    window.confirm = vi.fn(() => true);
    Element.prototype.scrollIntoView = vi.fn();
    // Deterministic runtime reads: player oldHp lane default 10 (mirrors real store warm state).
    getRuntimeValue.mockImplementation((_key, prop) => {
        if (prop === 'currentHitPoints') return 10;
        if (prop === 'hitPoints') return 20;
        return null;
    });
});

// The delta-0 no-op guard and the monster clamp/max-edit laws are pinned in
// hp-clamp.test.js (zero writes AND zero log) — not re-run per lane here.
describe('handleCreatureHpChange — store writes per lane', () => {
    it.each([
        { desc: 'player reduction writes runtime HP only, card untouched', name: 'Alice', type: 'player', oldHp: 20, newHp: 15, mode: 'runtime' },
        { desc: 'player revived from 0 resets all death-save state', name: 'Alice', type: 'player', oldHp: 0, newHp: 5, mode: 'revive' },
        { desc: 'NPC reduction mutates the card, not the runtime store', name: 'Goblin', type: 'npc', oldHp: 10, newHp: 5, mode: 'card' },
        { desc: 'non-summon NPC dropped to 0 just mutates the card', name: 'Goblin', type: 'npc', oldHp: 3, newHp: 0, mode: 'card' },
        { desc: 'spell-summon zeroed at GM input vanishes (SP-114)', name: 'Sprite', type: 'npc', oldHp: 7, newHp: 0, summonedBy: 'Alice', summonSource: 'spell', mode: 'vanish' },
    ])('$desc', ({ name, type, oldHp, newHp, summonedBy, summonSource, mode }) => {
        getRuntimeValue.mockImplementation((_key, prop) => (prop === 'currentHitPoints' ? oldHp : null));
        const { handlers, combatSummary, setCombatSummary } = makeHandlers([
            { name, type, currentHp: oldHp, ...(summonedBy ? { summonedBy, summonSource } : {}) },
        ]);

        handlers.handleCreatureHpChange(name, newHp);

        expect(storage.set).toHaveBeenCalledWith('combatSummary', combatSummary, campaignName);
        if (type === 'player') {
            expect(setRuntimeValue).toHaveBeenCalledWith(name, 'currentHitPoints', newHp, campaignName);
            expect(combatSummary.creatures[0].currentHp).toBe(oldHp);
        } else {
            expect(combatSummary.creatures[0].currentHp).toBe(newHp);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(setCombatSummary).toHaveBeenCalledWith(expect.objectContaining({
                creatures: expect.arrayContaining([expect.objectContaining({ name, currentHp: newHp })]),
            }));
        }
        if (mode === 'revive') {
            expect(setRuntimeValue).toHaveBeenCalledWith(name, 'deathSaves', [false, false, false], campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(name, 'deathFailures', [false, false, false], campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(name, 'isDead', 0, campaignName);
            expect(clearDeathSavePrompt).toHaveBeenCalledWith(campaignName, name);
        }
        if (mode === 'runtime') {
            // Plain reduction: the ONLY write is currentHitPoints — death-save
            // state untouched, no prompt (the alive→down prompt lane is
            // gm-hp-death-floor.test.js).
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(clearDeathSavePrompt).not.toHaveBeenCalled();
        }
        if (mode === 'vanish') {
            expect(vanishSummonAtZeroHp).toHaveBeenCalledWith(combatSummary.creatures[0], combatSummary, campaignName);
        } else {
            expect(vanishSummonAtZeroHp).not.toHaveBeenCalled();
        }
    });
});

// Clamp bypass + maxHp stamp + silent delta-0 no-ops are pinned in
// hp-clamp.test.js; what stays here is the no-op guard's max-edit clause and the
// two-arg/three-arg boundary.
describe('handleCreatureHpChange — max-HP edit lane (#854, onChange third arg)', () => {
    it('delta-0 current with a changed base max still writes — the no-op guard must not swallow the max stamp', () => {
        const { handlers, combatSummary, setCombatSummary } = makeHandlers([
            { name: 'Goblin', type: 'npc', currentHp: 3, maxHp: 10 },
        ]);

        handlers.handleCreatureHpChange('Goblin', 3, 5);

        expect(combatSummary.creatures[0].currentHp).toBe(3);
        expect(combatSummary.creatures[0].maxHp).toBe(5);
        expect(storage.set).toHaveBeenCalledWith('combatSummary', combatSummary, campaignName);
        expect(setCombatSummary).toHaveBeenCalledWith(expect.objectContaining({
            creatures: [expect.objectContaining({ name: 'Goblin', currentHp: 3, maxHp: 5 })],
        }));
    });

    it('two-arg current-HP edit leaves maxHp untouched', () => {
        const { handlers, combatSummary } = makeHandlers([
            { name: 'Goblin', type: 'npc', currentHp: 8, maxHp: 10 },
        ]);

        handlers.handleCreatureHpChange('Goblin', 4);

        expect(combatSummary.creatures[0].currentHp).toBe(4);
        expect(combatSummary.creatures[0].maxHp).toBe(10);
    });

    it('player lane ignores a max payload — runtime HP writes only, card max untouched', () => {
        const { handlers, combatSummary } = makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 10, maxHp: 20 },
        ]);

        handlers.handleCreatureHpChange('Alice', 12, 15);

        expect(setRuntimeValue).toHaveBeenCalledWith('Alice', 'currentHitPoints', 12, campaignName);
        expect(combatSummary.creatures[0].maxHp).toBe(20);
    });
});

describe('handleInitiativeChange', () => {
    it('stamps initiative, opens the encounter phase, checks Thief\'s Reflexes, persists', () => {
        const { handlers, combatSummary, setCombatSummary, characters } = makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 20, initiative: 10 },
        ]);

        handlers.handleInitiativeChange('Alice', '18');

        expect(setInitiative).toHaveBeenCalledWith(combatSummary, 'Alice', '18');
        expect(setSessionPhase).toHaveBeenCalledWith({ campaignName, phase: 'encounter', changedBy: 'initiative tracker', reason: 'initiative recorded for Alice' });
        expect(maybeGrantThiefsReflexesSecondTurn).toHaveBeenCalledWith(combatSummary, 'Alice', campaignName, characters);
        expect(storage.set).toHaveBeenCalledWith('combatSummary', combatSummary, campaignName);
        expect(setCombatSummary).toHaveBeenCalledTimes(1);
    });
});

describe('handleNameChange', () => {
    it('delegates rename payload, persists optimistically and after resolve', async () => {
        const campaignNpcs = [{ name: 'Goblin' }];
        const setNpcImages = vi.fn();
        const { handlers, combatSummary, setCombatSummary } = makeHandlers(
            [{ name: 'Goblin', type: 'npc', currentHp: 10 }],
            { campaignNpcs, setNpcImages },
        );

        handlers.handleNameChange('Goblin', 'Kobold');

        expect(renameNpc).toHaveBeenCalledWith({ combatSummary, oldName: 'Goblin', newName: 'Kobold', campaignNpcs, setNpcImages, campaignName });
        expect(storage.set).toHaveBeenCalledWith('combatSummary', combatSummary, campaignName);
        await vi.waitFor(() => expect(storage.set).toHaveBeenCalledTimes(2));
        expect(setCombatSummary).toHaveBeenCalledTimes(2);
    });
});

// bug-player-clients-can-hijack-initiative: tracker authorship is GM-only.
// isLocalhost:false (the LAN player lane) keeps the card's target-select product
// lane open (own-row and foreign-row arms are pinned by
// createCreatureHandlers.target-ownership.test.js) but must never stamp
// initiative or rename combatants.
describe('LAN client (isLocalhost:false) — tracker authorship refused', () => {
    it('initiative stamp and rename stay inert — zero persistence', () => {
        const { handlers, setCombatSummary } = makeHandlers(
            [{ name: 'Goblin', type: 'npc', currentHp: 10 }],
            { isLocalhost: false },
        );

        handlers.handleInitiativeChange('Goblin', '18');
        handlers.handleNameChange('Goblin', 'Kobold');

        expect(setInitiative).not.toHaveBeenCalled();
        expect(renameNpc).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
    });
});

// Ownership gate + Target Selection audit rows, overlay-hit arming and the
// clear-transition bytes are pinned in target-ownership.test.js; the
// friendly-fire gate in createCreatureHandlers.friendly-fire.test.js. What stays
// here: the GM accept lane's write tail (scoped PATCH, never a full-board POST)
// and the unknown-overlay-id inert lane (cited by friendly-fire).
describe('handleTargetChange', () => {
    it('creature target arms through the scoped PATCH tail — never a full-board POST', () => {
        const { handlers, combatSummary, setCombatSummary } = makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 20 },
        ]);

        handlers.handleTargetChange('Alice', 'Bob');

        expect(setTarget).toHaveBeenCalledWith(combatSummary, 'Alice', 'Bob');
        // Scoped arming write (backlog 2026-11-04 CR): the select's change
        // ships ONLY {creatures:[{name,targetName}]} — never the full
        // {round,creatures[…]} board snapshot, and never a full storage.set.
        expect(storage.patch).toHaveBeenCalledWith('combatSummary', { creatures: [{ name: 'Alice', targetName: 'Bob' }] }, campaignName);
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).toHaveBeenCalledTimes(1);
    });

    it('unknown overlay id arms nothing — the untouched mirror is republished only', () => {
        const { handlers, setCombatSummary } = makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 20 },
        ]);

        handlers.handleTargetChange('Alice', 'overlay-fireball');

        // Nothing armed, nothing written (the legacy lane still POSTed an
        // unchanged full-board snapshot here); the controlled select restores
        // its previous value from the republished mirror.
        expect(setTarget).not.toHaveBeenCalled();
        expect(storage.patch).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).toHaveBeenCalledTimes(1);
    });
});

describe('handleRemoveNpc', () => {
    it.each([
        { desc: 'alive NPC declined — exact HP warning, not removed', name: 'Goblin', type: 'npc', currentHp: 5, initiative: '', confirmed: false, msg: 'Goblin has 5 HP. Remove anyway?', removed: false },
        { desc: '0-HP NPC with initiative declined — exact initiative warning', name: 'Goblin', type: 'npc', currentHp: 0, initiative: '12', confirmed: false, msg: 'Goblin has initiative assigned. Remove anyway?', removed: false },
        { desc: 'confirmed removal runs removeNpc and persists', name: 'Goblin', type: 'npc', currentHp: 5, initiative: '', confirmed: true, msg: 'Goblin has 5 HP. Remove anyway?', removed: true },
        { desc: '0-HP NPC without initiative removes without asking', name: 'Goblin', type: 'npc', currentHp: 0, initiative: '', confirmed: false, msg: null, removed: true },
        { desc: 'player is guarded — never prompted, never removed', name: 'Alice', type: 'player', currentHp: 5, initiative: '12', confirmed: true, msg: null, removed: false },
    ])('$desc', ({ name, type, currentHp, initiative, confirmed, msg, removed }) => {
        window.confirm = vi.fn(() => confirmed);
        const { handlers, combatSummary, setCombatSummary } = makeHandlers([
            { name, type, currentHp, initiative },
        ]);

        handlers.handleRemoveNpc(name);

        if (msg) {
            expect(window.confirm).toHaveBeenCalledWith(msg);
        } else {
            expect(window.confirm).not.toHaveBeenCalled();
        }
        if (removed) {
            expect(removeNpc).toHaveBeenCalledWith(combatSummary, name);
            expect(storage.set).toHaveBeenCalledWith('combatSummary', combatSummary, campaignName);
            expect(setCombatSummary).toHaveBeenCalledTimes(1);
        } else {
            expect(removeNpc).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
        }
    });
});

describe('handleAddNpcFromRoster / confirmUnarmedNpcJoin', () => {
    // The "+ NPC" picker's confirm leg (improve 2026-12-30 — the retired
    // statless-placeholder confirm lane is gone). The join rides the
    // ESTABLISHED NPC-page service (npcCombatService.addNPCToInitiative —
    // mocked here; its bytes are owned by npcCombatService.test.js), so the
    // factory pins only the REPORTING contract: the outcome toasts, the
    // 'needs-weapon' bridge arm, and the honest failure faces. The picker
    // face itself (list filtering, popup, Add press) is
    // QuickNpcSpawn.test.jsx; the DOM legs (hotkey + button open the picker)
    // are initiative-callbacks.test.jsx.
    const gandalf = { name: 'Gandalf', armorClass: 15, hitPoints: '9 (2d8)' };

    it('an accepted join hands the row to the NPC-page lane once and toasts it', async () => {
        addNPCToInitiative.mockResolvedValue('added');
        const showToast = vi.fn();
        const { handlers } = makeHandlers([{ name: 'Alice', type: 'player', currentHp: 20 }], { showToast });

        const ok = await handlers.handleAddNpcFromRoster(gandalf);

        expect(ok).toBe(true);
        expect(addNPCToInitiative).toHaveBeenCalledTimes(1);
        expect(addNPCToInitiative).toHaveBeenCalledWith(campaignName, gandalf);
        expect(showToast).toHaveBeenCalledWith('Gandalf joined initiative');
    });

    it('an already-joined row short-circuits with the already toast — no second join', async () => {
        addNPCToInitiative.mockResolvedValue('already');
        const showToast = vi.fn();
        const { handlers } = makeHandlers([{ name: 'Alice', type: 'player', currentHp: 20 }], { showToast });

        const ok = await handlers.handleAddNpcFromRoster(gandalf);

        expect(ok).toBe(false);
        expect(addNPCToInitiative).toHaveBeenCalledTimes(1);
        expect(showToast).toHaveBeenCalledWith('Gandalf is already in initiative');
    });

    it('needs-weapon arms the host confirm bridge with the row — zero writes, zero toast', async () => {
        addNPCToInitiative.mockResolvedValue('needs-weapon');
        const requestUnarmedConfirm = vi.fn();
        const showToast = vi.fn();
        const { handlers } = makeHandlers([{ name: 'Alice', type: 'player', currentHp: 20 }], { requestUnarmedConfirm, showToast });

        const ok = await handlers.handleAddNpcFromRoster(gandalf);

        expect(ok).toBe(false);
        expect(requestUnarmedConfirm).toHaveBeenCalledTimes(1);
        expect(requestUnarmedConfirm).toHaveBeenCalledWith(gandalf);
        expect(showToast).not.toHaveBeenCalled();
    });

    it('needs-weapon WITHOUT the host bridge fails closed loudly — never a silent drop', async () => {
        addNPCToInitiative.mockResolvedValue('needs-weapon');
        const showToast = vi.fn();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // makeHandlers default: no requestUnarmedConfirm bridge wired.
        const { handlers } = makeHandlers([{ name: 'Alice', type: 'player', currentHp: 20 }], { showToast });

        const ok = await handlers.handleAddNpcFromRoster(gandalf);

        expect(ok).toBe(false);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('no host confirm bridge is wired'));
        expect(showToast).toHaveBeenCalledWith('Gandalf was not added — give them at least one weapon in the Stats tab.', true);
        errorSpy.mockRestore();
    });

    it('a service refusal (throw) toasts the honest failure — zero local writes claimed', async () => {
        addNPCToInitiative.mockRejectedValue(new Error('"Gandalf" needs AC and HP filled in (Stats tab) before joining initiative.'));
        const showToast = vi.fn();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { handlers, setCombatSummary } = makeHandlers([{ name: 'Alice', type: 'player', currentHp: 20 }], { showToast });

        const ok = await handlers.handleAddNpcFromRoster(gandalf);

        expect(ok).toBe(false);
        expect(errorSpy).toHaveBeenCalledWith('[handleAddNpcFromRoster] failed to add NPC:', expect.any(Error));
        expect(showToast).toHaveBeenCalledWith('Failed to add Gandalf', true);
        expect(setCombatSummary).not.toHaveBeenCalled();
        errorSpy.mockRestore();
    });

    it('confirmUnarmedNpcJoin re-runs the lane with the host-confirmed addUnarmed flag', async () => {
        addNPCToInitiative.mockResolvedValue('added');
        const showToast = vi.fn();
        const { handlers } = makeHandlers([{ name: 'Alice', type: 'player', currentHp: 20 }], { showToast });

        const ok = await handlers.confirmUnarmedNpcJoin(gandalf);

        expect(ok).toBe(true);
        expect(addNPCToInitiative).toHaveBeenCalledTimes(1);
        expect(addNPCToInitiative).toHaveBeenCalledWith(campaignName, gandalf, undefined, { addUnarmed: true });
        expect(showToast).toHaveBeenCalledWith('Gandalf joined initiative with an Unarmed Strike');
    });

    it('confirmUnarmedNpcJoin with no row is inert — zero service calls', async () => {
        const { handlers } = makeHandlers([{ name: 'Alice', type: 'player', currentHp: 20 }]);

        expect(await handlers.handleAddNpcFromRoster(null)).toBe(false);
        expect(await handlers.confirmUnarmedNpcJoin(null)).toBe(false);
        expect(addNPCToInitiative).not.toHaveBeenCalled();
    });
});

describe('handleClear / confirmClear', () => {
    // Backlog 2026-11-08 EK: the native window.confirm migrated onto the shared
    // DeleteConfirmModal role="dialog" tier (friendly-fire precedent). The
    // honest dialog copy is pinned in ClearCombatConfirmModal.test.jsx; the DOM
    // faces (trigger → dialog → cancel/confirm) in initiative.test.jsx.
    // handleClear only requests the host prompt; confirmClear runs the body
    // the retired native-confirm lane ran inline.
    it('handleClear routes to the host confirm modal — NO native dialog, zero writes until resumed', () => {
        const requestClearConfirm = vi.fn();
        const { handlers, setCombatSummary, setActiveCreatureName } = makeHandlers(
            [{ name: 'Alice', type: 'player', currentHp: 20 }],
            { requestClearConfirm }
        );

        handlers.handleClear();

        expect(requestClearConfirm).toHaveBeenCalledTimes(1);
        expect(requestClearConfirm).toHaveBeenCalledWith(true); // setter-payload bridge
        expect(window.confirm).not.toHaveBeenCalled();
        expect(clearCombat).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        expect(setActiveCreatureName).not.toHaveBeenCalled();
    });

    it('fail closed: without a wired confirm host the board is NOT cleared (named console.error, no native dialog)', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { handlers, setCombatSummary } = makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 20 },
        ]);

        handlers.handleClear();

        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('clear-confirm host not wired'));
        expect(window.confirm).not.toHaveBeenCalled();
        expect(clearCombat).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        errorSpy.mockRestore();
    });

    it('confirmed (modal accept → confirmClear): fresh summary, active creature, exploration phase, CLA-100 player latches, closing roster rewards', () => {
        const cleared = {
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player' },
                { name: 'Bob', type: 'player' },
            ],
        };
        clearCombat.mockReturnValue(cleared);
        const { handlers, setCombatSummary, setActiveCreatureName, characters } = makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 20 },
            { name: 'Goblin', type: 'npc', currentHp: 5 },
        ]);

        handlers.confirmClear();

        expect(window.confirm).not.toHaveBeenCalled();
        // No placeholder carry-over count (backlog 2026-11-18): the rebuild is
        // characters-only — a bare +NPC slot is never re-baked.
        expect(clearCombat).toHaveBeenCalledWith(characters, expect.any(Function));
        expect(storage.set).toHaveBeenCalledWith('combatSummary', cleared, campaignName);
        expect(setCombatSummary).toHaveBeenCalledWith(cleared);
        expect(storage.set).toHaveBeenCalledWith('activeCreatureName', 'Alice', campaignName);
        expect(setActiveCreatureName).toHaveBeenCalledWith('Alice');
        expect(setSessionPhase).toHaveBeenCalledWith({ campaignName, phase: 'exploration', changedBy: 'initiative tracker', reason: 'combat cleared' });
        // CLA-100: Dread Ambush latch resets for players only.
        expect(setRuntimeValue).toHaveBeenCalledWith('Alice', 'dreadAmbushSpeedActive', null, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('Bob', 'dreadAmbushSpeedActive', null, campaignName);
        // TV-mode victory banner: the closing roster's outcome is stamped BEFORE
        // the wipe (UI key). IMP-1 victory law: NOTHING attacked in this
        // board-generation (the mock store has no campaign lastAttack) → the
        // stamp is written silenced: celebrated:false advances the
        // attack-evidence boundary without a banner. The bank math itself
        // (rounds/foes/defeated/survivors/partySize/wipe) is pinned end-to-end
        // with the REAL clearCombat in placeholder-victory.test.js — not
        // recomputed here.
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastCombatResult', expect.objectContaining({
            celebrated: false,
            attackEvidence: null,
        }), campaignName);
        expect(setRuntimeValue).toHaveBeenCalledTimes(3);
        expect(sweepNewCombatClocks).toHaveBeenCalledWith(campaignName);
        // L5 §10.3: rewards are computed from the CLOSING roster (Goblin included), not the cleared one.
        expect(autoAwardCombatRewards).toHaveBeenCalledWith(expect.objectContaining({
            campaignName,
            combatSummary: expect.objectContaining({
                creatures: expect.arrayContaining([expect.objectContaining({ name: 'Goblin' })]),
            }),
        }));
    });

    // IMP-1 victory law (backlog 2026-11-13): the banner celebrates only a clear
    // whose board-generation actually rolled attacks. Evidence = campaign
    // `lastAttack` (written by every attack lane) differing from the fingerprint
    // the PREVIOUS clear banked; the Clear itself is the generation seam.
    it('victory law (IMP-1): fresh attack evidence this board-generation celebrates (celebrated:true + fingerprint banked)', () => {
        clearCombat.mockReturnValue({ round: 2, creatures: [{ name: 'Alice', type: 'player' }] });
        const attack = { attackerName: 'Alice', targetName: 'Goblin', hit: true, total: 17, timestamp: 1234 };
        getRuntimeValue.mockImplementation((key, prop) => {
            if (prop === 'currentHitPoints') return 10;
            if (key === 'campaign' && prop === 'lastAttack') return attack;
            return null;
        });
        const { handlers } = makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 20 },
            { name: 'Goblin', type: 'npc', currentHp: 0 },
        ]);

        handlers.confirmClear();

        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastCombatResult', expect.objectContaining({
            foes: 1,
            defeated: 1,
            celebrated: true,
            attackEvidence: JSON.stringify(attack),
        }), campaignName);
    });

    it('victory law (IMP-1): attack evidence already banked by the previous clear stays silent (stale lastAttack, new prep board)', () => {
        clearCombat.mockReturnValue({ round: 1, creatures: [{ name: 'Alice', type: 'player' }] });
        const attack = { attackerName: 'Alice', targetName: 'Goblin', hit: true, total: 17, timestamp: 1234 };
        const fingerprint = JSON.stringify(attack);
        getRuntimeValue.mockImplementation((key, prop) => {
            if (prop === 'currentHitPoints') return 10;
            if (key === 'campaign' && prop === 'lastAttack') return attack;
            if (key === 'campaign' && prop === 'lastCombatResult') {
                return { stamp: 99, foes: 1, defeated: 1, celebrated: true, attackEvidence: fingerprint };
            }
            return null;
        });
        const { handlers } = makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 20 },
        ]);

        handlers.confirmClear();

        // The stamp still WRITES (advancing the boundary + outranking any
        // undismissed stale banner) but with the banner suppressed.
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastCombatResult', expect.objectContaining({
            celebrated: false,
            attackEvidence: fingerprint,
        }), campaignName);
    });
});

describe('no-combat guards', () => {
    it('every guarded handler writes nothing without a combat summary', async () => {
        const setCombatSummary = vi.fn();
        const handlers = createCreatureHandlers({
            combatSummary: null,
            campaignName,
            campaignNpcs: [],
            setNpcImages: vi.fn(),
            overlays: [],
            setCombatSummary,
            setActiveCreatureName: vi.fn(),
            characters: [],
            isLocalhost: true,
        });

        handlers.handleCreatureHpChange('Goblin', 5);
        handlers.handleInitiativeChange('Goblin', '12');
        handlers.handleNameChange('Goblin', 'Kobold');
        handlers.handleTargetChange('Goblin', 'Alice');
        handlers.confirmClear();
        handlers.handleRemoveNpc('Goblin');
        await handlers.handleAddNpcFromRoster({ name: 'Goblin', armorClass: 15, hitPoints: 7 });
        await handlers.confirmUnarmedNpcJoin({ name: 'Goblin', armorClass: 15, hitPoints: 7 });
        // unknown creature in a live summary is also inert
        const live = makeHandlers([{ name: 'Goblin', type: 'npc', currentHp: 10 }]);
        live.handlers.handleCreatureHpChange('Nobody', 5);

        expect(storage.set).not.toHaveBeenCalled();
        expect(storage.patch).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        expect(live.setCombatSummary).not.toHaveBeenCalled();
        expect(removeNpc).not.toHaveBeenCalled();
        expect(addNPCToInitiative).not.toHaveBeenCalled();
        expect(setInitiative).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});

describe('Initiative wiring (smoke)', () => {
    it('GM HP + initiative input on a real card reach the store; declined removal does not', async () => {
        window.confirm = vi.fn(() => false);
        vi.mocked(loadCombatSummary).mockResolvedValue({
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player', currentHp: 10, initiative: '', targetName: null },
                { name: 'Goblin', type: 'npc', currentHp: 5, initiative: '', targetName: null },
            ],
        });
        const props = {
            characters: [
                { name: 'Alice', computedStats: { hitPoints: 20, currentHitPoints: 10, armorClass: 15 } },
            ],
            campaignName,
            onNpcsChange: vi.fn(),
            isLocalhost: true,
            mapName: 'test-map',
        };
        await act(async () => { render(<Initiative {...props} />); });
        await waitFor(() => { expect(screen.getByTestId('creature-card-Goblin')).toBeInTheDocument(); });

        await act(async () => {
            fireEvent.change(screen.getByTestId('hp-input-Alice'), { target: { value: '15' } });
        });
        expect(setRuntimeValue).toHaveBeenCalledWith('Alice', 'currentHitPoints', 15, campaignName);

        await act(async () => {
            fireEvent.change(screen.getByTestId('initiative-input-Alice'), { target: { value: '18' } });
        });
        // Wiring pin: the typed value reaches the service against the loaded board.
        expect(setInitiative).toHaveBeenCalledWith(expect.objectContaining({ round: 1 }), 'Alice', '18');
        expect(storage.set).toHaveBeenCalledWith('combatSummary', expect.any(Object), campaignName);

        await act(async () => {
            fireEvent.click(screen.getByTestId('npc-remove-Goblin'));
        });
        expect(window.confirm).toHaveBeenCalledWith('Goblin has 5 HP. Remove anyway?');
        expect(removeNpc).not.toHaveBeenCalled();
    });
});
