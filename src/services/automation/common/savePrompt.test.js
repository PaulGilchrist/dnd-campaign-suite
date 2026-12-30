// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 17:42:56
// Deterministic unit tests for savePrompt.js's CONSTRUCTION/DISPATCH lane:
// buildSaveDc arithmetic, createSaveListener's exact sendSavePrompt payload
// (the modal contract) + promptId routing, and the registerLiveSaveListener/
// unregisterLiveSaveListener pair the modal-family arms (SaveAttackAoeModal)
// use to project liveness — the ONLY pin of the pair's suppress/re-arm
// interaction with resolveConsumerlessSavePrompt anywhere (the consequence
// file uses the pair as SETUP for its own module; AreaEffectTargetModalBase
// pins hasLiveSaveListener at component level). The middle blocks pin DISK
// CANON at buildSaveDc's consumer boundary: the migrated races.json rows
// (fixpass#1238) and the 5e Radiance of the Dawn row (fixpass#1242) must
// author their book-verified saveAbility faces — this file is the ONLY
// test-side reader of those disk rows (the handler tests use mirrored
// fixtures).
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
// fixpass#1238 — the migrated races.json rows (disk-canon, the consumer
// boundary of the RAW lane's DC resolution; see the pin block below).
import races5e from '../../../../public/data/races.json';
import races2024 from '../../../../public/data/2024/races.json';
// fixpass#1242 — the authored 5e Radiance of the Dawn row (disk-canon
// falsifier at radianceOfDawnHandler's seam; see the pin block below).
import classes5e from '../../../../public/data/classes.json';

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
        // B5-13 no-fallback (charter Class A — #1244, the #1242-banked guard
        // shape): the retired `|| 'CON'` tail fabricated a Constitution face
        // for any 'ability' row that named none. The guard refuses LOUDLY with
        // this function's own error-sentinel idiom. Strongest form — sentinel
        // 10 + console.error + ZERO ability lookups — is decisive against the
        // old CON face 13 (8+2+3, and it ASKED for 'CON'), any silent-0
        // fabrication (a lookup returning 0 lands 11, not 10 — and every
        // lookup-based number is excluded outright by the zero-lookups leg),
        // and a silent return-10 (fails the console.error leg).
        it('refuses a typeless row — sentinel 10 + loud console.error + ZERO ability lookups (the retired CON default is gone)', () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const dc = buildSaveDc({ saveDc: 'ability' }, basePlayerStats);

                expect(dc).toBe(10);
                expect(errSpy).toHaveBeenCalledTimes(1);
                expect(String(errSpy.mock.calls[0][0])).toContain('no saveAbility');
                expect(getAbilityModifier).not.toHaveBeenCalled();
            } finally {
                errSpy.mockRestore();
            }
        });

        it.each([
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

    describe('numeric saveDc passthrough + corrupt/missing-face refusal (#481)', () => {
        it('returns numeric saveDc as-is, including 0 (never a truthiness demotion)', () => {
            expect(buildSaveDc({ saveDc: 15 }, basePlayerStats)).toBe(15);
            expect(buildSaveDc({ saveDc: 0 }, basePlayerStats)).toBe(0);
        });

        // Batch #481 (charter Class A — the #2-lane DC-face family): the retired
        // sentinel `return 10` on a no-saveDc/corrupt-saveDc row baked a DC-10 no
        // rule authorizes — fixed to the loud-gate shape (loud console.error +
        // honest NULL, the spellPreparationService concentration-gate /
        // saveAttackHandler getEmanationRange idiom). Strongest form: toBeNull()
        // is decisive against ANY fabricated number (a resurrected sentinel-10, a
        // silent 0, a lookup-derived value), the per-row errSpy count + message
        // against a silent refusal, the zero-lookups leg against lookup-based
        // fabrication.
        it('refuses a missing/empty saveDc with honest null — loud console.error per row, NEVER a fabricated DC-10', () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                expect(buildSaveDc({}, basePlayerStats)).toBeNull();
                expect(buildSaveDc({ saveDc: null }, basePlayerStats)).toBeNull();
                expect(buildSaveDc({ saveDc: '' }, basePlayerStats)).toBeNull();
                expect(errSpy).toHaveBeenCalledTimes(3);
                expect(String(errSpy.mock.calls[0][0])).toContain('no saveDc defined');
                expect(getAbilityModifier).not.toHaveBeenCalled();
            } finally {
                errSpy.mockRestore();
            }
        });

        it('refuses a missing playerStats with honest null — loud console.error guard with ZERO ability lookups, NEVER a fabricated DC-10', () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                expect(buildSaveDc({ saveDc: 'ability' }, null)).toBeNull();
                expect(buildSaveDc({ saveDc: 'spell_save_dc' }, undefined)).toBeNull();
                expect(errSpy).toHaveBeenCalledTimes(2);
                expect(String(errSpy.mock.calls[0][0])).toContain('playerStats');
                expect(getAbilityModifier).not.toHaveBeenCalled();
            } finally {
                errSpy.mockRestore();
            }
        });

        // Owner ruling 2026-12-29 (A3): BOTH prof-null faces (the spell_save_dc
        // recompute + the ability face) convert to the #481 honest-absence
        // shape — a missing/non-finite PB is a DATA BUG: validatedProficiency
        // logs it loudly (the discoverability mechanism for e2e exploration)
        // and the face returns honest NULL, NEVER the retired sentinel-10.
        // Strongest form: toBeNull() is decisive against the resurrected
        // sentinel-10 AND a silent 0-PB fabrication (8+mod+0); the per-row
        // errSpy count + message leg against a silent refusal.
        it.each([
            ['spell_save_dc face', { saveDc: 'spell_save_dc' }],
            ['ability face', { saveDc: 'ability', saveAbility: 'STR' }],
        ])('refuses a missing/non-finite PB with honest null + loud console.error — the %s', (_label, auto) => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                expect(buildSaveDc(auto, makePlayerStats({ proficiency: undefined }))).toBeNull();
                expect(buildSaveDc(auto, makePlayerStats({ proficiency: NaN }))).toBeNull();
                expect(errSpy).toHaveBeenCalledTimes(2);
                for (const [msg] of errSpy.mock.calls) {
                    expect(String(msg)).toContain('missing or corrupt proficiency');
                }
            } finally {
                errSpy.mockRestore();
            }
        });
    });
});

// ─── Migrated races.json rows — authored-face resolution (fixpass#1238) ───
// Disk-canon pins at the consumer boundary of the RAW lane: CharActions →
// executeHandler → saveAttackHandler.js:551 buildSaveDc(auto) — the disk
// automation rides through UNCHANGED, so a row's authored saveAbility IS the
// DC face it rolls. #1233 face (c) left the `|| 'CON'` fallback
// load-bearing on these rows — the 2024 Aasimar face BOOK-WRONG (the
// fallback rolled 8+CON+prof against the book's 8+CHA+prof). #1238 migrated
// them to their book-verified authored faces (2024 PHB: Necrotic Shroud
// "DC 8 plus your Charisma modifier and Proficiency Bonus"; Dragonborn
// Breath Weapon "DC 8 plus your Constitution modifier and Proficiency
// Bonus" — both editions). These pins are the migration falsifiers:
// reverting a row to the pre-migration shape (no saveAbility) reddens the
// structural leg, and the behavioral leg proves the resolution reads the
// AUTHORED face. The CON fallback itself is RETIRED (#1244 — the B5-13
// guard landed: a typeless 'ability' row refuses with the sentinel 10 + a
// loud console.error + ZERO ability lookups, pinned in the buildSaveDc
// block above); no pin depends on the fallback anymore.
describe('migrated races.json rows resolve their authored saveAbility (fixpass#1238)', () => {
    // A trait's automation is a single row object or an array of rows; the
    // save-bearing row is the one the DC lane reads (first for arrays).
    const findSaveAutomation = (races, raceName, traitName) => {
        const race = races.find((r) => r.name === raceName);
        const trait = race.traits.find((t) => t.name === traitName);
        return Array.isArray(trait.automation) ? trait.automation[0] : trait.automation;
    };

    // Stand-in modifiers make every face discriminating: the authored face
    // rolls +2 (DC 13 = 8 + 2 + 3); ANY other face rolls +9 (DC 20) — a
    // misroute, a re-authored row, or a resurrected fallback redden the DC
    // AND the exact-call leg together.
    it.each([
        ['2024 Aasimar Necrotic Shroud rolls 8 + CHA + prof — the book face, never the CON fallback', races2024, 'Aasimar', 'Necrotic Shroud', 'CHA'],
        ['5e Dragonborn Breath Weapon rolls 8 + CON + prof from the AUTHORED face — decoupled from the retired fallback coincidence', races5e, 'Dragonborn', 'Breath Weapon', 'CON'],
        ['2024 Dragonborn Breath Weapon rolls 8 + CON + prof from the AUTHORED face — decoupled from the retired fallback coincidence', races2024, 'Dragonborn', 'Breath Weapon', 'CON'],
    ])('%s', (_label, races, raceName, traitName, authoredFace) => {
        const auto = findSaveAutomation(races, raceName, traitName);

        // Structural leg — the migration itself: the row authors its face.
        expect(auto.saveDc).toBe('ability');
        expect(auto.saveAbility).toBe(authoredFace);

        // Behavioral leg — the resolution reads the AUTHORED face, exactly once.
        getAbilityModifier.mockImplementation((_abilities, ability) => (ability === authoredFace ? 2 : 9));
        const stats = makePlayerStats();
        expect(buildSaveDc(auto, stats)).toBe(13); // 8 + 2 + 3
        expect(getAbilityModifier).toHaveBeenCalledTimes(1);
        expect(getAbilityModifier).toHaveBeenCalledWith(stats.abilities, authoredFace);
    });
});

// ─── The 5e Radiance of the Dawn row — authored WIS face (fixpass#1242) ───
// Disk-canon falsifier at radianceOfDawnHandler's consumer seam. The 5e
// classes.json row authors NO saveDc — resolveRadianceSaveDc
// (radianceOfDawnHandler.js:20-25) synthesizes `saveDc: auto.saveDc ??
// 'ability'` as its declared contract — so the pin reproduces the handler's
// EXACT input shape: the row's authored saveAbility IS the DC face it rolls.
// Pre-#1242 the row named NO saveAbility → buildSaveDc's `|| 'CON'` fallback
// rolled 8+CON+prof (BOOK-WRONG: the 2014 PHB Channel Divinity rule sets the
// DC to the cleric's spell save DC — 8 + prof + Wisdom — and PHB'14 p.205
// grants the CASTER's spellcasting ability to the DC; the app's own 2024
// twin row authors saveAbility:'WIS'). Reverting the row to the
// pre-authoring shape (no saveAbility) reddens BOTH legs: the structural leg
// first, and the behavioral leg now meets the #1244 B5-13 guard's refusal
// (sentinel 10 + console.error, zero lookups — not 16; under the retired CON
// fallback it rolled 12, the non-WIS stand-in 1).
describe('the 5e Radiance of the Dawn row rolls 8 + WIS + prof — the book face, never the CON fallback (fixpass#1242)', () => {
    const findRadianceAutomations = (classes) => {
        const found = [];
        const walk = (node) => {
            if (Array.isArray(node)) { node.forEach(walk); return; }
            if (!node || typeof node !== 'object') return;
            if (node.type === 'radiance_of_dawn') found.push(node);
            Object.values(node).forEach(walk);
        };
        walk(classes);
        return found;
    };

    it('authors saveAbility WIS and resolves 8 + WIS + prof through the handler synth — the CON fallback never fires', () => {
        const rows = findRadianceAutomations(classes5e);
        expect(rows).toHaveLength(1); // the 5e file carries exactly ONE Radiance row
        const row = rows[0];

        // Structural leg — the authoring itself: the row names its DC ability.
        expect(row.saveAbility).toBe('WIS');

        // Behavioral leg — the resolution reads the AUTHORED face (a non-WIS
        // modifier stands in at 1: the pre-#1242 CON fallback rolled 12, not 16).
        getAbilityModifier.mockImplementation((_abilities, ability) => (ability === 'WIS' ? 5 : 1));
        const stats = makePlayerStats();
        expect(buildSaveDc({ ...row, saveDc: row.saveDc ?? 'ability' }, stats)).toBe(16); // 8 + 5 + 3
        expect(getAbilityModifier).toHaveBeenCalledWith(stats.abilities, 'WIS');
        expect(getAbilityModifier).not.toHaveBeenCalledWith(stats.abilities, 'CON');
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
        registerLiveSaveListener('modal-1', campaignName);
        resolveConsumerlessSavePrompt(campaignName, MODAL_PROMPT, DETAIL);
        expect(addEntry).not.toHaveBeenCalled();

        unregisterLiveSaveListener('modal-1');
        resolveConsumerlessSavePrompt(campaignName, MODAL_PROMPT, DETAIL);

        const rows = addEntry.mock.calls.map(([, entry]) => entry);
        expect(rows.filter((e) => e.type === 'save_result')).toHaveLength(1);
        expect(rows.filter((e) => e.automationType === 'save_lapsed')).toHaveLength(1);
    });
});
