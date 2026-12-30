/* ------------------------------------------------------------------ */
/*  Owner ruling 2026-12-30 (gate on V component) — the spell-cast    */
/*  reveal seam reveals a hidden caster ONLY when the cast spell      */
/*  carries the verbal ('V') component (2024 PHB p.368: "you cast a  */
/*  spell with a verbal component"). Ruleset-UNIFORM: one gate, no    */
/*  per-ruleset split — both rulesets' spell rows carry `components`  */
/*  as arrays of 'V'/'S'/'M' from the same canonical catalog shape    */
/*  (2024 census 394/394, 5e 343/344 rows; the lone 5e exception is   */
/*  the homebrew monster-only Jallarsi's Storm of Radiance).          */
/*  Faces:                                                            */
/*   - V cast reveals — every V-carrying set, order-independent       */
/*     ('V', 'V,S', 'S,V', 'V,S,M'), on BOTH state shapes the gate    */
/*     serves (the 2014 hidden-te leg + the 2024 Hide-granted         */
/*     Invisible leg).                                                */
/*   - non-V cast ('S', 'S,M', 'M') — the BOOK-TRUE no-reveal: the    */
/*     hidden te rows, the Hide marker, the conditions and every      */
/*     badge stay untouched; zero writes, zero logs.                  */
/*   - missing/corrupt components (undefined, null, [], strings,      */
/*     objects) — Class A no-fallback law: loud console.error +       */
/*     honest refusal, zero writes; never a fabricated 'V'.           */
/*   - the guard sits BEHIND the inert check: a NON-hidden caster is   */
/*     a zero-noise no-op even with corrupt components (the seam's     */
/*     pinned zero-writes-zero-logs contract for non-hidden casters).  */
/*                                                                     */
/*  NO TIMERS — the seam fires only on the cast COMMIT event.          */
/*  Campaign lockdown: test-campaign.                                   */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));
vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { revealHiddenOnSpellCast } from './hiddenRevealService.js';

const CAMPAIGN = 'test-campaign';
const ROGUE = 'HalfElfRogue';
const HIDE_BUFF = { name: 'Hide', effect: 'advantage_on_stealth' };
// The 2014 grant shape: per-observer hidden te rows (the hideCheckService
// .writeHiddenState producer) + the same Hide marker every grant stamps.
const HIDDEN_TE = { target: ROGUE, effect: 'hidden', source: 'Hide', observers: ['Goblin 1'] };

function seedStore({ targetEffects = null, activeBuffs = null, activeConditions = null } = {}) {
    getRuntimeValue.mockImplementation((charKey, key) => {
        if (charKey === 'campaign' && key === 'targetEffects') return targetEffects;
        if (key === 'activeBuffs') return activeBuffs;
        if (key === 'activeConditions') return activeConditions;
        return null;
    });
}

let errorSpy;
beforeEach(() => {
    vi.clearAllMocks();
    seedStore();
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    errorSpy.mockRestore();
});

describe('the V gate — a verbal-component cast reveals (order-independent)', () => {
    it.each([
        { components: ['V'] },
        { components: ['V', 'S'] },
        { components: ['S', 'V'] },
        { components: ['V', 'S', 'M'] },
    ])('components $components reveal the hidden caster — the cycle-5 witnessed shape, unchanged', ({ components }) => {
        seedStore({
            targetEffects: [HIDDEN_TE, { target: ROGUE, effect: 'disadvantage_next_attack', source: 'Sneak Attack' }],
            activeBuffs: [HIDE_BUFF],
            activeConditions: ['invisible'],
        });
        expect(revealHiddenOnSpellCast(ROGUE, CAMPAIGN, components)).toBe(true);
        // Leg 1 — the hidden te rows stripped, survivors keep the bucket.
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
            { target: ROGUE, effect: 'disadvantage_next_attack', source: 'Sneak Attack' },
        ], CAMPAIGN);
        // Leg 2 — the Hide marker + the bare invisible condition stripped.
        expect(setRuntimeValue).toHaveBeenCalledWith(ROGUE, 'activeBuffs', [], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith(ROGUE, 'activeConditions', [], CAMPAIGN);
        // The log rows — the unchanged cast-seam reason + condition|removed|Hidden.
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'condition',
            action: 'removed',
            characterName: ROGUE,
            condition: 'Hidden',
            reason: 'Hidden ends (cast a spell)',
            sourceName: 'Hide',
        }));
    });

    it('the 2024 state shape (Invisible condition + marker, NO hidden te) reveals on a V cast', () => {
        seedStore({ activeBuffs: [HIDE_BUFF], activeConditions: ['invisible'] });
        expect(revealHiddenOnSpellCast(ROGUE, CAMPAIGN, ['V'])).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledWith(ROGUE, 'activeBuffs', [], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith(ROGUE, 'activeConditions', [], CAMPAIGN);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            reason: 'Hidden ends (cast a spell)',
        }));
    });

    it('a V cast evicts the targetEffects bucket outright when the hidden row was the only one', () => {
        seedStore({ targetEffects: [HIDDEN_TE] });
        expect(revealHiddenOnSpellCast(ROGUE, CAMPAIGN, ['V', 'S', 'M'])).toBe(true);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
    });
});

describe('the V gate — a non-V cast is the BOOK-TRUE no-reveal', () => {
    it.each([
        { components: ['S'] },
        { components: ['S', 'M'] },
        { components: ['M'] },
    ])('components $components leave the hidden state, the Hide marker and every badge untouched — zero writes, zero logs', ({ components }) => {
        seedStore({
            targetEffects: [HIDDEN_TE],
            activeBuffs: [HIDE_BUFF],
            activeConditions: ['invisible'],
        });
        expect(revealHiddenOnSpellCast(ROGUE, CAMPAIGN, components)).toBe(false);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(errorSpy).not.toHaveBeenCalled();
        // The seeded state is what the store still holds — nothing was rewritten.
        expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
    });
});

describe('the V gate — missing/corrupt components: loud refusal, zero writes (Class A)', () => {
    it.each([
        ['undefined', undefined],
        ['null', null],
        ['empty array', []],
        ['string "V, S"', 'V, S'],
        ['string "V"', 'V'],
        ['object', { V: true }],
    ])('a HIDDEN caster with %s components is refused loudly — no fabricated reveal', (_label, components) => {
        seedStore({ targetEffects: [HIDDEN_TE], activeBuffs: [HIDE_BUFF], activeConditions: ['invisible'] });
        expect(revealHiddenOnSpellCast(ROGUE, CAMPAIGN, components)).toBe(false);
        expect(errorSpy).toHaveBeenCalledWith(
            expect.stringContaining('verbal-component gate cannot verify'),
            ROGUE,
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a NON-hidden caster is the zero-noise inert no-op even with corrupt components', () => {
        seedStore();
        expect(revealHiddenOnSpellCast(ROGUE, CAMPAIGN, undefined)).toBe(false);
        expect(errorSpy).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a missing creature name is a safe no-op before any components read', () => {
        expect(revealHiddenOnSpellCast(undefined, CAMPAIGN, ['V'])).toBe(false);
        expect(revealHiddenOnSpellCast(null, CAMPAIGN, undefined)).toBe(false);
        expect(errorSpy).not.toHaveBeenCalled();
    });
});
