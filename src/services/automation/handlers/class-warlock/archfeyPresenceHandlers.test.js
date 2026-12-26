// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// S275 — the 2014 Archfey Fey Presence + Dark Delirium siblings (book-mandated
// build, owner ruling 2026-12-23: "all book written rules to be honestly
// implemented and accurate to those rules"). Both rows carried book rest
// clauses but NO automation block; this file pins the built lane end to end:
//   1. DISK rows — the classes.json automation blocks, field-for-field against
//      the three-mirror book texts (sage5e/dnd5e.wikidot/tgla).
//   2. 2024 PRESERVATION — the 2024 Archfey Patron (majors) ships NO
//      fey_presence / dark_delirium row: the census the no-B2-9-split claim
//      rests on (a 2024 leg would be unreachable dead code, charter Class E).
//   3. BUILDER faces — core-handlers fey_presence / dark_delirium pass EVERY
//      face through VERBATIM (the S282 lesson: a `||`/`??` fallback here would
//      fabricate a face the row never authored — charter Class A).
//   4. REST membership — feyPresenceUses + darkDeliriumUses in BOTH
//      SHORT_REST_RESOURCES and LONG_REST_RESOURCES (the CLA-130 law: a latch
//      missing from the reset lists dies permanently).
//   5. HANDLER faces (the S265 latch shape) — activation + handler-owned
//      spend + the charmed/frightened choice + the finite expiry clocks
//      (Fey Presence: 2 rounds sub-minute, NO marker; Dark Delirium: 10 rounds
//      + 'combat' via clauseDurationClock) + the exhaustion refusal + the
//      corrupt-store (FENCE W) refusal + the corrupt-row entry refusals + the
//      zero-spend no-target refusals + the area geometry + the choice skip +
//      the immunity suppression advisory.
// Deterministic: handle() is pure over the mocked runtime-store / save-prompt /
// combat-context / map-service / condition-service / duration-parser seams.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handleFeyPresence, handleDarkDelirium } from './archfeyPresenceHandlers.js';
import { coreHandlers } from '../../../combat/automation/automationInfoBuilder/core-handlers.js';
import { collectAutomationFromFeatures } from '../../../combat/automation/automationCollector.js';
import { SHORT_REST_RESOURCES, LONG_REST_RESOURCES } from '../../../rules/effects/restRules-constants.js';
import classes5e from '../../../../../public/data/classes.json';
import classes2024 from '../../../../../public/data/2024/classes.json';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 15),
    createSaveListener: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// The REAL parser ('1 minute' → {rounds:10, until:'combat'}) is pinned by its
// own owner tests (zoneDurationClock / concentrationBackstopDrainMatrix); this
// lane pins the HANDLER's contract — it normalizes the authored token, calls
// the parser, and refuses loudly when the parser returns nothing.
vi.mock('../../../rules/effects/zoneDurationClock.js', () => ({
    clauseDurationClock: vi.fn(),
}));

vi.mock('../../../combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(() => ({ suppressed: false })),
}));

vi.mock('../../../maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
}));

vi.mock('../../common/refusalLog.js', () => ({
    logFeatureRefusal: vi.fn(),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');
const { buildSaveDc, createSaveListener } = await import('../../common/savePrompt.js');
const { resolveTarget } = await import('../../common/targetResolver.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { addExpiration } = await import('../../../rules/effects/expirations.js');
const { clauseDurationClock } = await import('../../../rules/effects/zoneDurationClock.js');
const { addCondition } = await import('../../../combat/conditions/conditionSaveService.js');
const { loadMapData } = await import('../../../maps/mapsService.js');
const { logFeatureRefusal } = await import('../../common/refusalLog.js');

const campaignName = 'test-campaign';
const playerName = 'WarlockGirl';

// The 2014 disk row shape (classes.json) — the RAW automation block the action
// lane hands the handler (CharActions display rows carry item.automation
// verbatim; featureCategorizationUtils.buildItemSummary).
function makeFeyPresenceAction(automationOverrides = {}) {
    return {
        name: 'Fey Presence',
        automation: {
            type: 'fey_presence',
            casting_time: '1 action',
            saveType: 'WIS',
            saveDc: 'ability',
            saveAbility: 'CHA',
            condition: 'Charmed or Frightened',
            range: '10 ft',
            duration: 'until_end_of_next_turn',
            uses: 1,
            recharge: 'short_or_long_rest',
            ...automationOverrides,
        },
    };
}

function makeDarkDeliriumAction(automationOverrides = {}) {
    return {
        name: 'Dark Delirium',
        automation: {
            type: 'dark_delirium',
            casting_time: '1 action',
            saveType: 'WIS',
            saveDc: 'ability',
            saveAbility: 'CHA',
            condition: 'Charmed or Frightened',
            range: '60 ft',
            duration: '1_minute',
            uses: 1,
            recharge: 'short_or_long_rest',
            ...automationOverrides,
        },
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        abilities: [{ name: 'CHA', bonus: 4 }],
        proficiency: 3,
        ...overrides,
    };
}

const goblin = { name: 'Goblin 1' };
const orc = { name: 'Orc 1' };

// One queued save result per createSaveListener call (the fearHandler
// sequential-loop face: prompts fire one at a time).
function queueSaveResults(results) {
    let callIndex = 0;
    createSaveListener.mockImplementation(() => {
        const idx = callIndex++;
        return {
            promptId: `mock-p-${idx}`,
            promise: Promise.resolve(results[Math.min(idx, results.length - 1)]),
        };
    });
}

function nextChoiceShow() {
    return new Promise(resolve => {
        window.addEventListener('condition-choice-show', resolve, { once: true });
    });
}

function answerChoice(event, condition) {
    window.dispatchEvent(new CustomEvent('condition-choice-selected', {
        detail: { promptId: event.detail.promptId, condition },
    }));
}

let consoleErrorSpy;

beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Neutral baselines (each test overrides what it exercises).
    getRuntimeValue.mockReturnValue(null); // latch absent → the row's maxUses
    getCombatContext.mockResolvedValue({ creatures: [goblin, orc] });
    resolveTarget.mockResolvedValue({ target: goblin, cs: { creatures: [goblin, orc] } });
    loadMapData.mockResolvedValue(null);
    clauseDurationClock.mockReturnValue({ rounds: 10, until: 'combat' });
    queueSaveResults([{ success: true, roll: 18, total: 18 }]);
});

afterEach(() => {
    consoleErrorSpy.mockRestore();
});

// ── 1. DISK rows (the book-mandated automation blocks) ─────────────────────

describe('S275 disk rows — classes.json 2014 Archfey', () => {
    const archfey = classes5e
        .find(c => c.name === 'Warlock')
        .subclasses.find(s => s.name === 'The Archfey');

    it('Fey Presence lv1 carries the book automation block (three mirrors: sage5e/dnd5e.wikidot/tgla)', () => {
        const row = archfey.class_levels.find(cl => cl.level === 1).features.find(f => f.name === 'Fey Presence');
        expect(row.automation).toEqual({
            // "As an action" (three mirrors)
            type: 'fey_presence',
            casting_time: '1 action',
            // "a Wisdom saving throw against your warlock spell save DC" — the
            // 2014 Beguiling Defenses row's save-face shape (classes.json).
            saveType: 'WIS',
            saveDc: 'ability',
            saveAbility: 'CHA',
            // "charmed or frightened by you (your choice)" — the 2024 Glamour
            // riderSave token (2024/classes.json:1946).
            condition: 'Charmed or Frightened',
            // "each creature in a 10-foot cube originating from you"
            range: '10 ft',
            // "until the end of your next turn" — the canonical token
            // (conditionHandler.resolveDurationRounds branch).
            duration: 'until_end_of_next_turn',
            // "Once you use this feature, you can't use it again until you
            // finish a short or long rest." — the S265 Misty Escape row shape.
            uses: 1,
            recharge: 'short_or_long_rest',
        });
    });

    it('Dark Delirium lv14 carries the book automation block (three mirrors)', () => {
        const row = archfey.class_levels.find(cl => cl.level === 14).features.find(f => f.name === 'Dark Delirium');
        expect(row.automation).toEqual({
            // "As an action"
            type: 'dark_delirium',
            casting_time: '1 action',
            // "a Wisdom saving throw against your warlock spell save DC"
            saveType: 'WIS',
            saveDc: 'ability',
            saveAbility: 'CHA',
            // "charmed or frightened by you (your choice)"
            condition: 'Charmed or Frightened',
            // "a creature that you can see within 60 feet of you"
            range: '60 ft',
            // "for 1 minute" — the canonical token (postCastRider riderSave).
            duration: '1_minute',
            // "You must finish a short or long rest before you can use this
            // feature again."
            uses: 1,
            recharge: 'short_or_long_rest',
        });
    });
});

// ── 2. 2024 preservation (the no-B2-9-split census) ────────────────────────

describe('S275 2024 preservation', () => {
    it('the 2024 Archfey Patron (majors) ships NO fey_presence / dark_delirium row — the 2014-only census', () => {
        const archfey2024 = classes2024
            .find(c => c.name === 'Warlock')
            .majors.find(s => s.name === 'Archfey Patron');
        const types = (archfey2024.features || []).flatMap(f =>
            (Array.isArray(f.automation) ? f.automation : [f.automation]).map(a => a?.type));
        expect(types).not.toContain('fey_presence');
        expect(types).not.toContain('dark_delirium');
    });
});

// ── 2b. The full collector lane on REAL disk bytes ─────────────────────────

describe('S275 collector integration — the real disk rows through DISPATCH + ROUTES', () => {
    it('both real 2014 rows collect into the actions bucket with uses/recharge/condition VERBATIM (the S282 lesson end-to-end)', () => {
        const archfey = classes5e
            .find(c => c.name === 'Warlock')
            .subclasses.find(s => s.name === 'The Archfey');
        const feyPresenceRow = archfey.class_levels.find(cl => cl.level === 1).features.find(f => f.name === 'Fey Presence');
        const darkDeliriumRow = archfey.class_levels.find(cl => cl.level === 14).features.find(f => f.name === 'Dark Delirium');

        const result = collectAutomationFromFeatures([feyPresenceRow, darkDeliriumRow], makePlayerStats());

        const fpInfo = result.actions.find(a => a.type === 'fey_presence');
        const ddInfo = result.actions.find(a => a.type === 'dark_delirium');
        expect(fpInfo).toBeDefined();
        expect(ddInfo).toBeDefined();
        // The production action lane hands the handler the RAW row, but the
        // collector bucket must carry the same faces verbatim (S282: a dropped
        // pair here refuses any lane that wraps the info row).
        expect(fpInfo.uses).toBe(1);
        expect(fpInfo.recharge).toBe('short_or_long_rest');
        expect(fpInfo.condition).toBe('Charmed or Frightened');
        expect(fpInfo.saveType).toBe('WIS');
        expect(fpInfo.saveDc).toBe('ability');
        expect(fpInfo.saveAbility).toBe('CHA');
        expect(ddInfo.uses).toBe(1);
        expect(ddInfo.recharge).toBe('short_or_long_rest');
        expect(ddInfo.condition).toBe('Charmed or Frightened');
        // Nothing else collected (the rows carry no other automation faces).
        expect(result.specialActions).toEqual([]);
        expect(result.reactions).toEqual([]);
        expect(result.bonusActions).toEqual([]);
    });
});

// ── 3. BUILDER faces (the S282 verbatim lesson) ────────────────────────────

describe('S275 builder faces — core-handlers verbatim pass-through', () => {
    it('fey_presence passes every authored face through VERBATIM (no fallback)', () => {
        const feature = { name: 'Fey Presence', automation: makeFeyPresenceAction().automation };
        expect(coreHandlers.fey_presence(feature, makePlayerStats())).toEqual({
            type: 'fey_presence',
            name: 'Fey Presence',
            uses: 1,
            recharge: 'short_or_long_rest',
            saveType: 'WIS',
            saveDc: 'ability',
            saveAbility: 'CHA',
            condition: 'Charmed or Frightened',
            range: '10 ft',
            duration: 'until_end_of_next_turn',
            casting_time: '1 action',
            hasAutomation: true,
        });
    });

    it('dark_delirium passes every authored face through VERBATIM (no fallback)', () => {
        const feature = { name: 'Dark Delirium', automation: makeDarkDeliriumAction().automation };
        expect(coreHandlers.dark_delirium(feature, makePlayerStats())).toEqual({
            type: 'dark_delirium',
            name: 'Dark Delirium',
            uses: 1,
            recharge: 'short_or_long_rest',
            saveType: 'WIS',
            saveDc: 'ability',
            saveAbility: 'CHA',
            condition: 'Charmed or Frightened',
            range: '60 ft',
            duration: '1_minute',
            casting_time: '1 action',
            hasAutomation: true,
        });
    });

    it('a corrupt row rides ABSENT faces through — the builder fabricates nothing (the handler entry validation is the defect gate)', () => {
        const info = coreHandlers.fey_presence({ name: 'Fey Presence', automation: {} }, makePlayerStats());
        expect(info.uses).toBeUndefined();
        expect(info.recharge).toBeUndefined();
        expect(info.saveType).toBeUndefined();
        expect(info.saveDc).toBeUndefined();
        expect(info.saveAbility).toBeUndefined();
        expect(info.condition).toBeUndefined();
        expect(info.range).toBeUndefined();
        expect(info.duration).toBeUndefined();
        expect(info.casting_time).toBeUndefined();
    });
});

// ── 4. REST membership (the CLA-130 law) ───────────────────────────────────

describe('S275 rest membership — both latch keys in both seams', () => {
    it('SHORT_REST_RESOURCES carries feyPresenceUses + darkDeliriumUses (the short-rest half of the short-OR-long cadence)', () => {
        expect(SHORT_REST_RESOURCES).toContain('feyPresenceUses');
        expect(SHORT_REST_RESOURCES).toContain('darkDeliriumUses');
    });

    it('LONG_REST_RESOURCES carries feyPresenceUses + darkDeliriumUses (the long-rest half)', () => {
        expect(LONG_REST_RESOURCES).toContain('feyPresenceUses');
        expect(LONG_REST_RESOURCES).toContain('darkDeliriumUses');
    });
});

// ── 5a. Fey Presence handler face ──────────────────────────────────────────

describe('handleFeyPresence — the S265 latch shape + the fearHandler area face', () => {
    it('activates: spends the latch at activation, logs ability_use, prompts the save, applies the chosen condition with the 2-round sub-minute clock', async () => {
        getCombatContext.mockResolvedValue({ creatures: [goblin] });
        queueSaveResults([{ success: false, roll: 4, total: 4 }]);
        const action = makeFeyPresenceAction();
        const stats = makePlayerStats();

        const resultPromise = handleFeyPresence(action, stats, campaignName, undefined, []);
        const choiceEvent = await nextChoiceShow();
        expect(choiceEvent.detail.targetName).toBe('Goblin 1');
        expect(choiceEvent.detail.conditions).toEqual(['charmed', 'frightened']);
        answerChoice(choiceEvent, 'frightened');

        const result = await resultPromise;

        // The handler-owned spend (the activation IS the use): 1 → 0.
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'feyPresenceUses', 0, campaignName);
        // The save prompt: WIS vs the row's DC, both choice conditions threaded
        // (the CLA-034 saveConditions face).
        expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
            targetName: 'Goblin 1',
            saveType: 'WIS',
            saveDc: 15,
            saveConditions: ['charmed', 'frightened'],
        });
        expect(buildSaveDc).toHaveBeenCalledWith(action.automation, stats);
        // The canonical apply face (aura suppression + target immunity ride inside).
        expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({
            creatureName: 'Goblin 1',
            conditionDef: { key: 'frightened', label: 'Frightened' },
            dc: 15,
            ability: 'WIS',
            campaignName,
        }));
        // The owner-duration-law clock: "until the end of your next turn" → 2
        // rounds, sub-minute ⇒ NO sweep marker (plain finite count).
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            attackerName: playerName,
            targetName: 'Goblin 1',
            effects: [{ type: 'condition', condition: 'frightened' }],
            campaignName,
            rounds: 2,
        }));
        const expirationCall = addExpiration.mock.calls[0][0];
        expect(expirationCall.until ?? null).toBeNull();
        // The activation + condition rows.
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Fey Presence',
            description: expect.stringContaining('10-foot cube originating from you'),
        }));
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'condition',
            action: 'applied',
            characterName: 'Goblin 1',
            condition: 'Frightened',
        }));
        expect(result.payload.description).toContain('1 creature(s) affected');
    });

    it('a successful save applies nothing (no choice, no condition, no clock) and the use still stamps', async () => {
        getCombatContext.mockResolvedValue({ creatures: [goblin] });
        queueSaveResults([{ success: true, roll: 18, total: 18 }]);
        const choiceShowSpy = vi.fn();
        window.addEventListener('condition-choice-show', choiceShowSpy);

        const result = await handleFeyPresence(makeFeyPresenceAction(), makePlayerStats(), campaignName, undefined, []);

        expect(choiceShowSpy).not.toHaveBeenCalled();
        expect(addCondition).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'feyPresenceUses', 0, campaignName);
        expect(result.payload.description).toContain('1 saved');
        window.removeEventListener('condition-choice-show', choiceShowSpy);
    });

    it('a skipped choice applies nothing (no condition, no clock) — the book has no skip, the modal escape hatch is honest absence', async () => {
        getCombatContext.mockResolvedValue({ creatures: [goblin] });
        queueSaveResults([{ success: false, roll: 4, total: 4 }]);
        const resultPromise = handleFeyPresence(makeFeyPresenceAction(), makePlayerStats(), campaignName, undefined, []);
        const choiceEvent = await nextChoiceShow();
        window.dispatchEvent(new CustomEvent('condition-choice-skipped', {
            detail: { promptId: choiceEvent.detail.promptId },
        }));
        const result = await resultPromise;

        expect(addCondition).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(result.payload.description).toContain('no condition chosen');
    });

    it('exhaustion refusal: a stored 0 refuses with the W13=G12c row + the Short-or-Long popup, ZERO writes, no prompt', async () => {
        getRuntimeValue.mockReturnValue(0);

        const result = await handleFeyPresence(makeFeyPresenceAction(), makePlayerStats(), campaignName, undefined, []);

        expect(logFeatureRefusal).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            featureName: 'Fey Presence',
            reason: 'no_uses_remaining',
        }));
        expect(result.payload.description).toBe('Fey Presence has no uses remaining. Recharges on a Short or Long Rest.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('corrupt-store refusal (FENCE W): a present non-finite latch refuses loudly, ZERO writes, NO refusal row (a corrupt store is NOT an exhaustion face)', async () => {
        getRuntimeValue.mockReturnValue('abc');

        const result = await handleFeyPresence(makeFeyPresenceAction(), makePlayerStats(), campaignName, undefined, []);

        expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('feyPresenceUses'), expect.anything(), expect.anything());
        expect(result.payload.description).toContain('stored feyPresenceUses counter is invalid');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(logFeatureRefusal).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('corrupt uses face: an absent uses count refuses at ENTRY (before the combat read) with the uses_invalid row, ZERO writes', async () => {
        const result = await handleFeyPresence(makeFeyPresenceAction({ uses: undefined }), makePlayerStats(), campaignName, undefined, []);

        expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('no usable uses count'), expect.anything());
        expect(logFeatureRefusal).toHaveBeenCalledWith(campaignName, expect.objectContaining({ reason: 'uses_invalid' }));
        expect(result.payload.description).toContain('use count could not be resolved');
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('corrupt condition face: a non-Charmed-or-Frightened token refuses at ENTRY (never fabricate a single-condition grant)', async () => {
        const result = await handleFeyPresence(makeFeyPresenceAction({ condition: 'Sleep' }), makePlayerStats(), campaignName, undefined, []);

        expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('condition face'), expect.anything());
        expect(logFeatureRefusal).toHaveBeenCalledWith(campaignName, expect.objectContaining({ reason: 'condition_invalid' }));
        expect(result.payload.description).toContain('condition face could not be resolved');
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('corrupt duration face: an unparseable duration refuses (console-only data-hole guard — never a table refusal row), ZERO writes', async () => {
        const result = await handleFeyPresence(makeFeyPresenceAction({ duration: 'whenever' }), makePlayerStats(), campaignName, undefined, []);

        expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('no parseable duration'), expect.anything());
        expect(result.payload.description).toContain('duration could not be resolved');
        expect(logFeatureRefusal).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(getCombatContext).not.toHaveBeenCalled();
    });

    it('corrupt range face: an unparseable range refuses at ENTRY (the area filter never fabricates a distance)', async () => {
        const result = await handleFeyPresence(makeFeyPresenceAction({ range: 'lots' }), makePlayerStats(), campaignName, undefined, []);

        expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('no usable range'), expect.anything());
        expect(result.payload.description).toContain('range could not be resolved');
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('no-targets refusal: an empty area effects nothing and charges nothing (the zero-spend ruling — the spend-first misty shape fits a SELF-effect feature)', async () => {
        getCombatContext.mockResolvedValue({ creatures: [{ name: playerName }] });

        const result = await handleFeyPresence(makeFeyPresenceAction(), makePlayerStats(), campaignName, undefined, []);

        expect(logFeatureRefusal).toHaveBeenCalledWith(campaignName, expect.objectContaining({ reason: 'no_targets_in_area' }));
        expect(result.payload.description).toContain('Nothing spent');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('the area geometry: with token positions, a creature beyond 10 feet is excluded; the caster is never a target', async () => {
        loadMapData.mockResolvedValue({
            players: [
                { name: playerName, gridX: 0, gridY: 0 },
                { name: 'Ally 1', gridX: 0, gridY: 1 },
            ],
            placedItems: [{ name: 'Orc 1', type: 'npc', gridX: 4, gridY: 0 }],
        });
        getCombatContext.mockResolvedValue({
            creatures: [{ name: playerName }, goblin, { name: 'Ally 1' }, orc],
        });
        // Positions: Goblin 1 unplaced (included — gridless idiom per creature),
        // Ally 1 at 5 ft (in), Orc 1 at 20 ft (out).
        queueSaveResults([{ success: true, roll: 18, total: 18 }]);

        await handleFeyPresence(makeFeyPresenceAction(), makePlayerStats(), campaignName, 'battlemap', []);

        const prompted = createSaveListener.mock.calls.map(call => call[1].targetName);
        expect(prompted).toContain('Goblin 1');
        expect(prompted).toContain('Ally 1');
        expect(prompted).not.toContain('Orc 1');
        expect(prompted).not.toContain(playerName);
    });

    it('the gridless idiom: with no map data every present non-self creature is eligible (the table adjudicates the cube)', async () => {
        loadMapData.mockResolvedValue(null);
        getCombatContext.mockResolvedValue({
            creatures: [
                { name: playerName },
                goblin,
                orc,
                { name: 'PlayerAlly', type: 'player', away: true },
            ],
        });
        queueSaveResults([{ success: true, roll: 18, total: 18 }]);

        await handleFeyPresence(makeFeyPresenceAction(), makePlayerStats(), campaignName, 'battlemap', []);

        const prompted = createSaveListener.mock.calls.map(call => call[1].targetName);
        expect(prompted).toEqual(['Goblin 1', 'Orc 1']); // away player excluded, self excluded
    });

    it('immunity suppression: addCondition suppressed → the honest advisory row, NO clock, NO condition write', async () => {
        getCombatContext.mockResolvedValue({ creatures: [goblin] });
        addCondition.mockReturnValueOnce({ suppressed: true });
        queueSaveResults([{ success: false, roll: 4, total: 4 }]);

        const resultPromise = handleFeyPresence(makeFeyPresenceAction(), makePlayerStats(), campaignName, undefined, []);
        const choiceEvent = await nextChoiceShow();
        answerChoice(choiceEvent, 'charmed');
        await resultPromise;

        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'condition_immune_advisory',
            characterName: 'Goblin 1',
            description: expect.stringContaining('immune to Charmed — condition not applied'),
        }));
    });

    it('multi-target: every eligible creature is prompted sequentially (one at a time — the fearHandler shape)', async () => {
        queueSaveResults([
            { success: false, roll: 4, total: 4 },
            { success: true, roll: 18, total: 18 },
        ]);

        const resultPromise = handleFeyPresence(makeFeyPresenceAction(), makePlayerStats(), campaignName, undefined, []);
        const choiceEvent = await nextChoiceShow();
        answerChoice(choiceEvent, 'frightened');
        const result = await resultPromise;

        expect(createSaveListener).toHaveBeenCalledTimes(2);
        expect(result.payload.description).toContain('1 creature(s) affected');
        expect(result.payload.description).toContain('1 saved');
    });
});

// ── 5b. Dark Delirium handler face ─────────────────────────────────────────

describe('handleDarkDelirium — the S265 latch shape + the postCastRider single-target face', () => {
    it('activates: spends the latch, logs the book-true activation line, applies the chosen condition with the 10-round combat clock', async () => {
        queueSaveResults([{ success: false, roll: 4, total: 4 }]);
        const action = makeDarkDeliriumAction();
        const stats = makePlayerStats();

        const resultPromise = handleDarkDelirium(action, stats, campaignName, undefined, []);
        const choiceEvent = await nextChoiceShow();
        expect(choiceEvent.detail.targetName).toBe('Goblin 1');
        answerChoice(choiceEvent, 'charmed');

        const result = await resultPromise;

        // The handler-owned spend.
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'darkDeliriumUses', 0, campaignName);
        // The duration normalization: '1_minute' → the canonical parser's
        // '1 minute' token → {rounds:10, until:'combat'} (owner duration law).
        expect(clauseDurationClock).toHaveBeenCalledWith('1 minute');
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            attackerName: playerName,
            targetName: 'Goblin 1',
            effects: [{ type: 'condition', condition: 'charmed' }],
            campaignName,
            rounds: 10,
            until: 'combat',
        }));
        // The activation line carries the book's early-end clauses.
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            abilityName: 'Dark Delirium',
            description: expect.stringContaining('concentration is broken'),
        }));
        // The condition row carries the GM-adjudicated early-end note.
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'condition',
            action: 'applied',
            characterName: 'Goblin 1',
            condition: 'Charmed',
            note: expect.stringContaining('GM-adjudicated'),
        }));
        expect(result.payload.description).toContain('charmed');
    });

    it('a successful save applies nothing and the use still stamps', async () => {
        queueSaveResults([{ success: true, roll: 18, total: 18 }]);
        const choiceShowSpy = vi.fn();
        window.addEventListener('condition-choice-show', choiceShowSpy);

        const result = await handleDarkDelirium(makeDarkDeliriumAction(), makePlayerStats(), campaignName, undefined, []);

        expect(choiceShowSpy).not.toHaveBeenCalled();
        expect(addCondition).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'darkDeliriumUses', 0, campaignName);
        expect(result.payload.description).toContain('succeeded');
        window.removeEventListener('condition-choice-show', choiceShowSpy);
    });

    it('no-target refusal: an unselected target refuses with the no_target row, ZERO writes, no prompt (the saveOnlyHandler face — no "Unknown" fallback)', async () => {
        resolveTarget.mockResolvedValue(null);

        const result = await handleDarkDelirium(makeDarkDeliriumAction(), makePlayerStats(), campaignName, undefined, []);

        expect(logFeatureRefusal).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            featureName: 'Dark Delirium',
            reason: 'no_target',
        }));
        expect(result.payload.description).toContain('No target selected');
        expect(result.payload.description).toContain('Nothing spent');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('exhaustion refusal: a stored 0 refuses with the W13=G12c row + the Short-or-Long popup, ZERO writes', async () => {
        getRuntimeValue.mockReturnValue(0);

        const result = await handleDarkDelirium(makeDarkDeliriumAction(), makePlayerStats(), campaignName, undefined, []);

        expect(logFeatureRefusal).toHaveBeenCalledWith(campaignName, expect.objectContaining({ reason: 'no_uses_remaining' }));
        expect(result.payload.description).toBe('Dark Delirium has no uses remaining. Recharges on a Short or Long Rest.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('corrupt-store refusal (FENCE W): a present non-finite latch refuses loudly, ZERO writes, NO refusal row', async () => {
        getRuntimeValue.mockReturnValue('NaN-ish');

        const result = await handleDarkDelirium(makeDarkDeliriumAction(), makePlayerStats(), campaignName, undefined, []);

        expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('darkDeliriumUses'), expect.anything(), expect.anything());
        expect(result.payload.description).toContain('stored darkDeliriumUses counter is invalid');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(logFeatureRefusal).not.toHaveBeenCalled();
    });

    it('corrupt uses face: refuses at ENTRY (before the target read), ZERO writes', async () => {
        const result = await handleDarkDelirium(makeDarkDeliriumAction({ uses: 0 }), makePlayerStats(), campaignName, undefined, []);

        expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('no usable uses count'), expect.anything());
        expect(logFeatureRefusal).toHaveBeenCalledWith(campaignName, expect.objectContaining({ reason: 'uses_invalid' }));
        expect(result.payload.description).toContain('use count could not be resolved');
        expect(resolveTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('corrupt duration face: a parser-null duration refuses (console-only), ZERO writes, before any spend', async () => {
        clauseDurationClock.mockReturnValue(undefined);

        const result = await handleDarkDelirium(makeDarkDeliriumAction(), makePlayerStats(), campaignName, undefined, []);

        expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('no parseable duration'), expect.anything());
        expect(result.payload.description).toContain('duration could not be resolved');
        expect(resolveTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('immunity suppression: addCondition suppressed → the advisory row + the honest popup, NO clock', async () => {
        addCondition.mockReturnValueOnce({ suppressed: true });
        queueSaveResults([{ success: false, roll: 4, total: 4 }]);

        const resultPromise = handleDarkDelirium(makeDarkDeliriumAction(), makePlayerStats(), campaignName, undefined, []);
        const choiceEvent = await nextChoiceShow();
        answerChoice(choiceEvent, 'frightened');
        const result = await resultPromise;

        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'condition_immune_advisory',
        }));
        expect(result.payload.description).toContain('immune to frightened');
    });

    it('a skipped choice applies nothing (honest absence)', async () => {
        queueSaveResults([{ success: false, roll: 4, total: 4 }]);

        const resultPromise = handleDarkDelirium(makeDarkDeliriumAction(), makePlayerStats(), campaignName, undefined, []);
        const choiceEvent = await nextChoiceShow();
        window.dispatchEvent(new CustomEvent('condition-choice-skipped', {
            detail: { promptId: choiceEvent.detail.promptId },
        }));
        const result = await resultPromise;

        expect(addCondition).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(result.payload.description).toContain('no condition chosen');
    });

    it('the target stats ride the immunity face (SetConditionModal.applyConditionToCreature shape)', async () => {
        const characters = [{ name: 'Goblin 1', computedStats: { name: 'Goblin 1', level: 2 } }];
        queueSaveResults([{ success: false, roll: 4, total: 4 }]);

        const resultPromise = handleDarkDelirium(makeDarkDeliriumAction(), makePlayerStats(), campaignName, undefined, characters);
        const choiceEvent = await nextChoiceShow();
        answerChoice(choiceEvent, 'charmed');
        await resultPromise;

        expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({
            creatureName: 'Goblin 1',
            playerStats: { name: 'Goblin 1', level: 2 },
        }));
    });
});