// @maintained-by-ai 2026-12-13
// Deterministic unit tests for savePrompt.js's CONSTRUCTION/DISPATCH lane:
// buildSaveDc arithmetic, createSaveListener's exact sendSavePrompt payload
// (the modal contract) + promptId routing, and the registerLiveSaveListener/
// unregisterLiveSaveListener pair the modal-family arms (SaveAttackAoeModal)
// use to project liveness — the ONLY pin of the pair's suppress/re-arm
// interaction with resolveConsumerlessSavePrompt anywhere (the consequence
// file uses the pair as SETUP for its own module; AreaEffectTargetModalBase
// pins hasLiveSaveListener at component level).
// Downstream lanes live in the sibling files: drain-to-evict
// (savePrompt.drain-evict), dropPendingSavePrompt (…drop-pending),
// consumerless lapse copies + owner-tab stamp/pagehide (…consumerless-
// resolution), dismiss detach (…dismiss-detach), save_result attribution +
// suppressOutcomeLog (…save-result-attribution), logSaveDismissed
// (…log-save-dismissed), NPC auto-resolve (…auto-resolved-save). No timers,
// no network (logService mocked; the real store's fetch is stubbed inert by
// src/test/setup.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    buildSaveDc,
    createSaveListener,
    registerLiveSaveListener,
    unregisterLiveSaveListener,
    resolveConsumerlessSavePrompt,
} from './savePrompt.js';

// ── Dependency mocks ──────────────────────────────────────────────

vi.mock('../../combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({
    default: { guid: vi.fn() },
}));

vi.mock('../../shared/abilityLookup.js', () => ({
    getAbilityModifier: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Re-import mocked modules ─────────────────────────────────────

const { sendSavePrompt } = await import(
    '../../combat/conditions/savePromptService.js'
);
const utils = await import('../../ui/utils.js').then((m) => m.default);
const { getAbilityModifier } = await import(
    '../../shared/abilityLookup.js'
);
const { addEntry } = await import('../../ui/logService.js');

// Real runtime store for the liveness-pair test (sibling convention,
// savePrompt.drain-evict / …consumerless-resolution).
import {
    setRuntimeValue,
    clearRuntimeState,
    getAllStoreKeys,
    listeners,
} from '../../../hooks/runtime/useRuntimeState.js';

// ── Test fixtures ─────────────────────────────────────────────────

function makePlayerStats(overrides = {}) {
    return {
        name: 'Hero',
        abilities: [
            { name: 'Strength', bonus: 3 },
            { name: 'Dexterity', bonus: 1 },
            { name: 'Constitution', bonus: 2 },
            { name: 'Intelligence', bonus: -1 },
            { name: 'Wisdom', bonus: 0 },
            { name: 'Charisma', bonus: 4 },
        ],
        proficiency: 3,
        ...overrides,
    };
}

// ── Tests ─────────────────────────────────────────────────────────

beforeEach(() => {
    vi.clearAllMocks();
    for (const key of getAllStoreKeys()) clearRuntimeState(key);
    listeners.clear();
});

// ─── buildSaveDc ─────────────────────────────────────────────────

describe('buildSaveDc', () => {
    const basePlayerStats = makePlayerStats();

    describe('saveDc === "ability"', () => {
        it.each([
            ['defaults to CON ability when saveAbility is not set', { saveDc: 'ability' }, 2, 13, 'CON'],
            ['uses a string saveAbility', { saveDc: 'ability', saveAbility: 'STR' }, 3, 14, 'STR'],
            ['uses the first saveAbility when provided as an array', { saveDc: 'ability', saveAbility: ['STR', 'DEX'] }, 3, 14, 'STR'],
            ['propagates a negative ability modifier without clamping', { saveDc: 'ability', saveAbility: 'INT' }, -1, 10, 'INT'],
        ])('%s', (_label, auto, mod, expectedDc, expectedAbility) => {
            getAbilityModifier.mockReturnValue(mod);

            const dc = buildSaveDc(auto, basePlayerStats);

            expect(dc).toBe(expectedDc);
            // Seam contract: WHICH ability modifier the lookup is asked for.
            expect(getAbilityModifier).toHaveBeenCalledWith(
                basePlayerStats.abilities,
                expectedAbility
            );
        });
    });

    describe('saveDc === "spell_save_dc"', () => {
        it('uses CHA ability modifier with proficiency', () => {
            getAbilityModifier.mockReturnValue(4);

            const dc = buildSaveDc({ saveDc: 'spell_save_dc' }, basePlayerStats);

            expect(dc).toBe(15); // 8 + 4 + 3
            expect(getAbilityModifier).toHaveBeenCalledWith(
                basePlayerStats.abilities,
                'CHA'
            );
        });

        it.each([
            ['prefers an explicit spellAbilities.saveDc over recomputing', { spellAbilities: { saveDc: 18 } }, 18],
            ['uses spellAbilities.modifier when present instead of the ability lookup', { spellAbilities: { modifier: 5 } }, 16],
        ])('spell_save_dc — %s', (_label, overrides, expectedDc) => {
            const stats = makePlayerStats(overrides);

            expect(buildSaveDc({ saveDc: 'spell_save_dc' }, stats)).toBe(expectedDc);
            expect(getAbilityModifier).not.toHaveBeenCalled();
        });
    });

    describe('fallback (numeric or missing saveDc)', () => {
        it('returns numeric saveDc as-is, including 0 (never a truthiness demotion)', () => {
            expect(buildSaveDc({ saveDc: 15 }, basePlayerStats)).toBe(15);
            expect(buildSaveDc({ saveDc: 0 }, basePlayerStats)).toBe(0);
        });

        it('returns default 10 when saveDc is undefined, null, or empty', () => {
            expect(buildSaveDc({}, basePlayerStats)).toBe(10);
            expect(buildSaveDc({ saveDc: null }, basePlayerStats)).toBe(10);
            expect(buildSaveDc({ saveDc: '' }, basePlayerStats)).toBe(10);
        });

        it('returns default 10 for a missing playerStats (guard branch)', () => {
            expect(buildSaveDc({ saveDc: 'ability' }, null)).toBe(10);
            expect(buildSaveDc({ saveDc: 'spell_save_dc' }, undefined)).toBe(10);
        });
    });
});

// ─── createSaveListener ────────────────────────────────────────────

describe('createSaveListener', () => {
    const campaignName = 'TestCampaign';

    it('dispatches the exact prompt payload with defaults for an unadorned config', () => {
        utils.guid.mockReturnValue('prompt-abc');

        createSaveListener(campaignName, { targetName: 'Orc' });

        expect(sendSavePrompt).toHaveBeenLastCalledWith(campaignName, {
            promptId: 'prompt-abc',
            targetName: 'Orc',
            attackerName: null,
            saveType: 'CON',
            advantage: false,
            disadvantage: false,
            condition: null,
            damageFormula: null,
            damageType: null,
            rawDamage: 0,
            sourceName: null,
            secondaryFormula: null,
            secondaryDamageType: null,
            secondaryRawDamage: 0,
            isSpellDamage: false,
            saveConditions: null,
            suppressOutcomeLog: false,
            gateEffect: null,
        });
    });

    // CLA-034: saveConditions (e.g. ['frightened'] from a Fear Ray) must be
    // threaded onto the prompt payload so conditional_advantage passives can
    // key on the SAVE's own condition. Full-mirror contract: EVERY threadable
    // config field rides the payload unchanged (the defaults half is pinned by
    // the unadorned-config test above).
    it('threads every provided config field onto the payload unchanged', () => {
        utils.guid.mockReturnValue('prompt-full');

        createSaveListener(campaignName, {
            targetName: 'Orc',
            attackerName: 'EvasiveFighter',
            saveType: 'DEX',
            saveDc: 15,
            dcSuccess: 'The orc falls prone.',
            advantage: true,
            condition: 'poisoned',
            saveConditions: ['frightened'],
            damageFormula: '2d6',
            damageType: 'thunder',
            rawDamage: 7,
            sourceName: 'Fear Ray',
            secondaryFormula: '1d4',
            secondaryDamageType: 'poison',
            secondaryRawDamage: 3,
            isSpellDamage: true,
            suppressOutcomeLog: true,
            gateEffect: { effect: 'forcecage', target: 'Orc', source: 'ElderPaladin' },
        });

        expect(sendSavePrompt).toHaveBeenLastCalledWith(campaignName, {
            promptId: 'prompt-full',
            targetName: 'Orc',
            attackerName: 'EvasiveFighter',
            saveType: 'DEX',
            saveDc: 15,
            dcSuccess: 'The orc falls prone.',
            advantage: true,
            disadvantage: false,
            condition: 'poisoned',
            saveConditions: ['frightened'],
            damageFormula: '2d6',
            damageType: 'thunder',
            rawDamage: 7,
            sourceName: 'Fear Ray',
            secondaryFormula: '1d4',
            secondaryDamageType: 'poison',
            secondaryRawDamage: 3,
            isSpellDamage: true,
            suppressOutcomeLog: true,
            gateEffect: { effect: 'forcecage', target: 'Orc', source: 'ElderPaladin' },
        });
    });

    it('ignores save-result events with a non-matching promptId and resolves with event.detail on match', async () => {
        utils.guid.mockReturnValue('my-guid');

        const { promise } = createSaveListener(campaignName, {
            targetName: 'Goblin',
        });

        // A mismatched id must leave the listener parked — only the matching
        // event resolves it. (A wrong-id resolution would surface below as a
        // wrong awaited result.)
        window.dispatchEvent(
            new CustomEvent('save-result', {
                detail: { promptId: 'wrong-guid', rolled: 1 },
            })
        );

        window.dispatchEvent(
            new CustomEvent('save-result', {
                detail: {
                    promptId: 'my-guid',
                    rolled: 17,
                    success: true,
                },
            })
        );

        const result = await promise;

        expect(result).toEqual({
            promptId: 'my-guid',
            rolled: 17,
            success: true,
        });
    });
});

// ─── Modal-family liveness pair ────────────────────────────────────
// SaveAttackAoeModal / the condition modals arm prompts WITHOUT
// createSaveListener — their live consumer is a page-local React listener,
// so they project liveness through register/unregisterLiveSaveListener.
// While registered, resolveConsumerlessSavePrompt must no-op (a live chain
// writes the outcome rows); after detach the honest lapse pair rides again
// (lapse-copy wording itself is pinned by …consumerless-resolution).

describe('registerLiveSaveListener / unregisterLiveSaveListener', () => {
    const campaignName = 'TestCampaign';
    const MODAL_PROMPT = {
        promptId: 'modal-1',
        targetName: 'Goblin',
        saveType: 'DEX',
        saveDc: 14,
        sourceName: 'Fear Ray',
    };
    const DETAIL = { promptId: 'modal-1', success: true, roll: 15, saveBonus: 4, total: 19 };

    beforeEach(() => {
        // Modal-family shape: listener-book row WITHOUT a createSaveListener
        // arm (this page never ran createSaveListener for 'modal-1').
        setRuntimeValue('campaign', 'pendingSaveListenerPrompts', ['modal-1'], campaignName);
    });

    it('suppresses the consumerless rescue while registered and re-arms the honest rows after unregister', () => {
        registerLiveSaveListener('modal-1');
        resolveConsumerlessSavePrompt(campaignName, MODAL_PROMPT, DETAIL);
        expect(addEntry).not.toHaveBeenCalled();

        unregisterLiveSaveListener('modal-1');
        resolveConsumerlessSavePrompt(campaignName, MODAL_PROMPT, DETAIL);

        const rows = addEntry.mock.calls.map(([, entry]) => entry);
        expect(rows.filter((e) => e.type === 'save_result')).toHaveLength(1);
        expect(rows.filter((e) => e.automationType === 'save_lapsed')).toHaveLength(1);
    });
});
