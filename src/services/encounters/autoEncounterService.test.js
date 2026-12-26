// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// autoEncounterService contract lane: auto-start on GM Accept (§10.2).
// Encounters family map: THIS file owns the auto-trigger predicate and the
// full Accept→dispatch request bytes (enforcement gate, roster hydration,
// one-dispatch, campaign pinning, audit prose). The phase state machine
// itself (sessionState read/write, session_phase log) is owned by
// combat/sessionService.test.js (#1021); initiative rolling belongs to
// encounterToInitiative/initiativeService lanes (#862-#875) — here the
// tracker is stubbed and only the exact call tuple is pinned.
// Trigger is the human Accept gesture in HexMap (move-driven event) —
// never a polling timer (§ No Game Timers; repo guard: npm run guard:no-timers).
//
// Branch map (one arm per guard in autoEncounterService.js): missing/disarmed
// enforcement → 'disarmed' test; no campaign/event, no roster → 'refuses
// degenerate events'; nothing hydratable → 'unknown monster is skipped
// loudly'; audit with/without battle map and log-write failure → the three
// armed-audit tests.
const store = {};
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((who, key) => store[`${who}::${key}`] ?? null),
    setRuntimeValue: vi.fn(async (who, key, value) => { store[`${who}::${key}`] = value; }),
}));
const logs = [];
vi.mock('../ui/logService.js', () => ({ addEntry: vi.fn(async (c, e) => { logs.push(e); }) }));
const trackerCalls = [];
vi.mock('./encounterToInitiative.js', () => ({
    loadEncounterToInitiative: vi.fn(async (selected, characters) => {
        trackerCalls.push({ selected, characters });
        return {
            combatSummary: {
                creatures: [
                    ...characters.map((c) => ({ name: c.name, type: 'player' })),
                    ...selected.flatMap((m) => Array.from({ length: m.qty }, (_, i) => ({ name: `${m.name} ${i + 1}`, type: 'npc' }))),
                ],
            },
        };
    }),
}));
const MONSTERS = [
    { index: 'goblin', name: 'Goblin', armor_class: 15, hit_points: 7, initiative: 2 },
    { index: 'wolf', name: 'Wolf', armor_class: 13, hit_points: 11 },
];
vi.mock('../ui/dataLoader.js', () => ({
    loadMonsters: vi.fn(async () => MONSTERS),
}));

import { autoStartEncounterFromEvent } from './autoEncounterService.js';
import { loadEncounterToInitiative } from './encounterToInitiative.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { loadMonsters } from '../ui/dataLoader.js';
import { addEntry } from '../ui/logService.js';

const CN = 'test-campaign';
const EVENT = {
    type: 'combat',
    title: 'Ambush on the road',
    encounter: { monsters: [{ index: 'goblin', name: 'Goblin', qty: 2 }], difficultyLabel: 'Medium', totalXP: 200 },
};
const CHARACTERS = [{ name: 'FeyRanger', level: 3 }];

beforeEach(() => {
    Object.keys(store).forEach((k) => delete store[k]);
    logs.length = 0;
    trackerCalls.length = 0;
    vi.mocked(loadEncounterToInitiative).mockClear();
    // Re-establish the default impl: a test may override it (log-failure lane).
    vi.mocked(addEntry).mockImplementation(async (c, e) => { logs.push(e); });
    setRuntimeValue.mockClear();
    getRuntimeValue.mockClear();
    loadMonsters.mockClear();
});

describe('autoEncounters disarmed (default OFF)', () => {
    it('disarmed ⇒ exact refusal and zero traffic', async () => {
        // No enforcement row at all, mode off, mode on without the
        // autoEncounters sub-flag (default OFF), and explicit false — all
        // short-circuit before hydrating anything.
        for (const enforcement of [null, { mode: 'off' }, { mode: 'on' }, { mode: 'on', autoEncounters: false }]) {
            if (enforcement) store['campaign::enforcement'] = enforcement;
            else delete store['campaign::enforcement'];
            const r = await autoStartEncounterFromEvent({ campaignName: CN, event: EVENT, characters: CHARACTERS });
            expect(r).toEqual({ started: false, reason: 'autoEncounters off' });
        }
        expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'enforcement', CN);
        expect(loadMonsters).not.toHaveBeenCalled();
        expect(loadEncounterToInitiative).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(logs).toHaveLength(0);
    });
});

describe('autoEncounters armed', () => {
    beforeEach(() => {
        store['campaign::enforcement'] = { mode: 'on', autoEncounters: true };
        store['campaign::sessionState'] = { phase: 'travel' };
    });

    it('armed Accept: hydrates, dispatches once, moves phase, audits — exact bytes', async () => {
        const r = await autoStartEncounterFromEvent({
            campaignName: CN, event: EVENT, characters: CHARACTERS,
            battleMapName: 'Test Map - Ambush on the road at (15,8)',
        });
        expect(r).toEqual({ started: true });
        // ONE dispatch (#951), campaign pinned (#934), full hydrated stat block.
        expect(trackerCalls).toHaveLength(1);
        expect(loadEncounterToInitiative).toHaveBeenCalledWith(
            [{ index: 'goblin', name: 'Goblin', armor_class: 15, hit_points: 7, initiative: 2, qty: 2 }],
            CHARACTERS,
            CN,
            // Encounter-seam opener (owner ruling 2026-12-08): the accept rides
            // its started row into the replace's atomic companion — event
            // title as the encounter name, `N× Name` roster labels.
            {
                type: 'encounter',
                action: 'started',
                encounterName: 'Ambush on the road',
                monsters: ['2x Goblin'],
            },
        );
        // Phase move (contract owned by sessionService #1021; here just the seam).
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'sessionState',
            expect.objectContaining({ phase: 'encounter', changedBy: 'auto-encounter' }), CN);
        // Audit entry, description hand-derived once (#815): 1 player + 2 goblins = 3.
        // The line names the spawned battle map by its readable label (Maps-list
        // parity, backlog 2026-10-25 pm) so the GM can find the arena.
        const auto = logs.find((l) => l.automationType === 'auto_encounter_started');
        expect(logs.filter((l) => l.automationType === 'auto_encounter_started')).toHaveLength(1);
        expect(auto).toEqual({
            type: 'automation',
            automationType: 'auto_encounter_started',
            difficulty: 'Medium',
            totalXP: 200,
            battleMap: 'Test Map - Ambush on the road at (15,8)',
            description: 'Auto-encounter started: 2x Goblin (3 on the tracker, initiative rolled by the engine).'
                + ' Battle map spawned: "Test Map - Ambush on the road at (15,8)" — find it in the Maps list.',
        });
    });

    it('no battle map spawned ⇒ audit omits the spawned-map clause, battleMap null', async () => {
        const r = await autoStartEncounterFromEvent({ campaignName: CN, event: EVENT, characters: CHARACTERS });
        expect(r).toEqual({ started: true });
        const auto = logs.find((l) => l.automationType === 'auto_encounter_started');
        expect(auto).toEqual({
            type: 'automation',
            automationType: 'auto_encounter_started',
            difficulty: 'Medium',
            totalXP: 200,
            battleMap: null,
            description: 'Auto-encounter started: 2x Goblin (3 on the tracker, initiative rolled by the engine).',
        });
    });

    it('audit log write failure is logged but does not unwind the encounter', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        // Reject the automation audit row BY CONTENT (order-independent) —
        // setSessionPhase's session_phase row still succeeds.
        vi.mocked(addEntry).mockImplementation(async (c, e) => {
            if (e.automationType === 'auto_encounter_started') throw new Error('disk full');
            logs.push(e);
        });
        const r = await autoStartEncounterFromEvent({ campaignName: CN, event: EVENT, characters: CHARACTERS });
        // The encounter still starts: one dispatch, no audit row, honest console error.
        expect(r).toEqual({ started: true });
        expect(trackerCalls).toHaveLength(1);
        expect(logs.some((l) => l.automationType === 'auto_encounter_started')).toBe(false);
        expect(err).toHaveBeenCalledWith('[autoEncounter] log failed:', expect.any(Error));
        err.mockRestore();
    });

    it('refuses degenerate events with exact reasons, then re-arms', async () => {
        const refusals = [
            [{ event: EVENT }, { started: false, reason: 'no campaign/event' }],
            [{ campaignName: CN }, { started: false, reason: 'no campaign/event' }],
            [{ campaignName: CN, event: { type: 'weatherChange' } }, { started: false, reason: 'event has no encounter roster' }],
            [{ campaignName: CN, event: { type: 'combat', encounter: { monsters: [] } } }, { started: false, reason: 'event has no encounter roster' }],
        ];
        for (const [args, expected] of refusals) {
            expect(await autoStartEncounterFromEvent(args)).toEqual(expected);
        }
        expect(loadEncounterToInitiative).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(store['campaign::sessionState']).toEqual({ phase: 'travel' });
        expect(logs).toHaveLength(0);
        // Determinism re-arm (#1057): refusals are not sticky — a real armed
        // Accept after near-misses still dispatches exactly once.
        const r = await autoStartEncounterFromEvent({ campaignName: CN, event: EVENT, characters: [] });
        expect(r).toEqual({ started: true });
        expect(trackerCalls).toHaveLength(1);
    });

    it('unknown monster is skipped loudly with exact bytes; nothing rosterable ⇒ no tracker', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r = await autoStartEncounterFromEvent({
            campaignName: CN,
            event: { type: 'combat', encounter: { monsters: [{ index: 'tarrasque-clone', name: 'Nope', qty: 1 }] } },
            characters: [],
        });
        expect(r).toEqual({ started: false, reason: 'no hydratable monsters' });
        expect(err).toHaveBeenCalledWith('[autoEncounter] unknown monster index/name: tarrasque-clone — skipped');
        expect(loadEncounterToInitiative).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        err.mockRestore();
    });

    it('partial hydration: name-only match and qty default survive; unknown dropped from payload', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r = await autoStartEncounterFromEvent({
            campaignName: CN,
            // name-only ref (no index) exercises the by-name leg; qty omitted ⇒ 1.
            event: { type: 'combat', encounter: { monsters: [{ name: 'Wolf' }, { index: 'ghost', name: 'Ghost', qty: 2 }] } },
            characters: [],
        });
        expect(r).toEqual({ started: true });
        expect(loadEncounterToInitiative).toHaveBeenCalledWith(
            [{ index: 'wolf', name: 'Wolf', armor_class: 13, hit_points: 11, qty: 1 }], [], CN,
            // Title-less event ⇒ the honest 'Auto-encounter' fallback name.
            { type: 'encounter', action: 'started', encounterName: 'Auto-encounter', monsters: ['1x Wolf'] },
        );
        expect(err).toHaveBeenCalledWith('[autoEncounter] unknown monster index/name: ghost — skipped');
        const auto = logs.find((l) => l.automationType === 'auto_encounter_started');
        expect(auto.description).toBe('Auto-encounter started: 1x Wolf (1 on the tracker, initiative rolled by the engine).');
        err.mockRestore();
    });
});
