// @maintained-by-ai 2026-12-14
// Unit coverage for the LIVE exports of healingRoll.js: applyHealingDirectly +
// logHealingToSSE (heal choke points used by healingHandler, bonusAttacksHandler,
// initiativeHandler, postCastHealService, CharActionModals).
//
// Scope notes (test-suite trim, 2026-12-10):
// - rollHealingForAction tests REMOVED: the export had zero call sites repo-wide
//   and was deleted from healingRoll.js on 2026-12-14 (dead-export tier), along
//   with its diceRoller/automationService/damageUtils/applyHealing imports and
//   their load-guard mocks here.
// - Heal-block refusal via the REAL applyHealingDirectly is covered in
//   src/services/rules/combat/healingBlock.test.js (not duplicated here — the
//   isHealingBlocked mock below is a hermetic load guard only).
// - Infernal Wound close/bleed logic is covered in infernalWoundService.test.js;
//   here we only assert the heal-seam wiring (called iff actualHeal > 0).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    applyHealingDirectly,
    logHealingToSSE,
} from './healingRoll.js';

// ── Dependency mocks ──────────────────────────────────────────────

// Live behavior under test uses: useRuntimeState, logService, healingBlock,
// infernalWoundService.

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../rules/combat/healingBlock.js', () => ({
    isHealingBlocked: vi.fn(),
    isDeadPlayerHealRefused: vi.fn(() => false),
    getHealingBlockEffect: vi.fn(),
    blockedHealResult: vi.fn(),
}));

vi.mock('../../rules/features/infernalWoundService.js', () => ({
    removeInfernalWoundOnHeal: vi.fn(() => Promise.resolve(false)),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

// Re-import after mocking
const { getRuntimeValue, setRuntimeValue } = await import(
    '../../../hooks/runtime/useRuntimeState.js'
);
const { isHealingBlocked, isDeadPlayerHealRefused } = await import('../../rules/combat/healingBlock.js');
const { removeInfernalWoundOnHeal } = await import(
    '../../rules/features/infernalWoundService.js'
);
const { addEntry } = await import('../../ui/logService.js');

// ── Test fixtures ─────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
    return { name: 'Hero', hitPoints: 30, ...overrides };
}

// Collect window event details of `type` fired while fn() runs.
function eventsDuring(fn, type) {
    const events = [];
    const handler = (e) => events.push(e.detail);
    window.addEventListener(type, handler);
    try {
        fn();
    } finally {
        window.removeEventListener(type, handler);
    }
    return events;
}

// ── Setup ─────────────────────────────────────────────────────────

beforeEach(() => {
    vi.clearAllMocks();
    isHealingBlocked.mockReturnValue(null);
    isDeadPlayerHealRefused.mockReturnValue(false);
    removeInfernalWoundOnHeal.mockReturnValue(Promise.resolve(false));
    addEntry.mockReturnValue(Promise.resolve());
});

// ─── applyHealingDirectly ────────────────────────────────────────

describe('applyHealingDirectly', () => {
    const playerStats = makePlayerStats();
    const targetName = 'Ally';

    describe('HP calculation', () => {
        it.each([
            // [storedHp, amount, expectedNewHp, expectedActualHeal]
            [15, 10, 25, 10], // full heal under max
            [27, 10, 30, 3],  // capped at max, partial heal
            [30, 10, 30, 0],  // already at max — nothing healed
        ])('stored %i + %i → newHp %i (actualHeal %i)', (storedHp, amount, newHp, actualHeal) => {
            getRuntimeValue.mockReturnValue(storedHp);

            const result = applyHealingDirectly(playerStats, targetName, amount, campaignName);

            expect(result).toEqual({ maxHp: 30, newHp, actualHeal });
        });

        it.each([
            // [storedHp, amount, expectedNewHp, expectedActualHeal]
            [null, 10, 30, 0], // missing store entry → treated as full HP
            ['', 10, 30, 0],
            ['20', 7, 27, 7],  // numeric string coerced (heal 7, not 10, proves parsing)
        ])('coerces stored HP %s + %i → newHp %i (actualHeal %i)', (storedHp, amount, newHp, actualHeal) => {
            getRuntimeValue.mockReturnValue(storedHp);

            const result = applyHealingDirectly(playerStats, targetName, amount, campaignName);

            expect(result).toEqual({ maxHp: 30, newHp, actualHeal });
        });

        it('targetMaxHp argument overrides playerStats.hitPoints', () => {
            getRuntimeValue.mockReturnValue(100);

            const result = applyHealingDirectly(playerStats, targetName, 10, campaignName, 143);

            expect(result.maxHp).toBe(143);
            expect(result.newHp).toBe(110);
            expect(result.actualHeal).toBe(10);

            // cap uses targetMaxHp, not playerStats.hitPoints (30)
            getRuntimeValue.mockReturnValue(140);
            const capped = applyHealingDirectly(playerStats, targetName, 10, campaignName, 143);
            expect(capped.maxHp).toBe(143);
            expect(capped.newHp).toBe(143);
            expect(capped.actualHeal).toBe(3);
        });
    });

    describe('side effects', () => {
        it('persists new HP via setRuntimeValue', () => {
            getRuntimeValue.mockReturnValue(10);
            applyHealingDirectly(playerStats, targetName, 15, campaignName);

            expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'currentHitPoints', 25, campaignName);
        });

        // NaN-GATE family corrupt-face pins (fixpass#18 idiom, #361 pattern) — the
        // validate-first guard at the coercion site: a PRESENT non-finite currentHitPoints
        // bucket refuses with the blocked-leg shape (actualHeal 0 — callers' gates fail
        // closed), ZERO writes, no W13=A row, and never reaches the block gates.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses loudly with zero writes when currentHitPoints is %s', (_label, corrupt) => {
            getRuntimeValue.mockReturnValue(corrupt);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = applyHealingDirectly(playerStats, targetName, 10, campaignName);

                expect(result.actualHeal).toBe(0);
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[healingRoll] Refusing heal — stored currentHitPoints bucket is not a finite number:',
                    targetName, corrupt,
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                // Validate-first placement: the corrupt face never reaches the gates.
                expect(isHealingBlocked).not.toHaveBeenCalled();
                expect(isDeadPlayerHealRefused).not.toHaveBeenCalled();
                expect(removeInfernalWoundOnHeal).not.toHaveBeenCalled();
                // A corrupt store is NOT a W13 refusal row — no campaign-log row.
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('finite numeric-string face rides the historical path untouched', () => {
            getRuntimeValue.mockReturnValue('20');
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = applyHealingDirectly(playerStats, targetName, 7, campaignName);
                expect(result).toEqual({ maxHp: 30, newHp: 27, actualHeal: 7 });
                expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'currentHitPoints', 27, campaignName);
                expect(consoleErrorSpy).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('refuses a dead PC (bug-heal-lanes-revive-dead-creatures): zero-heal shape, no HP write', () => {
            getRuntimeValue.mockReturnValue(0);
            isDeadPlayerHealRefused.mockReturnValue(true);

            expect(applyHealingDirectly(playerStats, targetName, 15, campaignName)).toEqual({
                maxHp: 30, newHp: 0, actualHeal: 0,
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(removeInfernalWoundOnHeal).not.toHaveBeenCalled();
        });

        it('dispatches combat-summary-updated', () => {
            getRuntimeValue.mockReturnValue(10);

            const events = eventsDuring(
                () => applyHealingDirectly(playerStats, targetName, 5, campaignName),
                'combat-summary-updated'
            );

            expect(events).toHaveLength(1);
        });

        it('closes Infernal Wound on positive heal only', () => {
            getRuntimeValue.mockReturnValue(10);
            applyHealingDirectly(playerStats, targetName, 5, campaignName);
            expect(removeInfernalWoundOnHeal).toHaveBeenCalledWith(targetName, campaignName);

            removeInfernalWoundOnHeal.mockClear();
            getRuntimeValue.mockReturnValue(30); // already at max → actualHeal 0
            applyHealingDirectly(playerStats, targetName, 5, campaignName);
            expect(removeInfernalWoundOnHeal).not.toHaveBeenCalled();
        });
    });
});

// ─── logHealingToSSE ─────────────────────────────────────────────

describe('logHealingToSSE', () => {
    it('posts correct hp_change log entry with all fields', () => {
        logHealingToSSE(campaignName, {
            targetName: 'Goblin',
            sourceName: 'Cleric',
            actualHeal: 12,
            newHp: 27,
            maxHp: 30,
        });

        expect(addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'hp_change',
            targetName: 'Goblin',
            sourceName: 'Cleric',
            delta: 12,
            currentHp: 27,
            maxHp: 30,
            isHealing: true,
            isUnconscious: false,
            rollInfo: null,
            maximizeHealingDice: false,
        });
    });

    it('passes bonusDetails through to the log entry', () => {
        logHealingToSSE(campaignName, {
            targetName: 'Ally',
            sourceName: 'Divine Favor',
            actualHeal: 8,
            newHp: 28,
            maxHp: 30,
            rollInfo: '1d8=8',
            bonusDetails: [{ amount: 3, name: 'Divine Favor' }],
        });

        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            rollInfo: '1d8=8',
            bonusDetails: [{ amount: 3, name: 'Divine Favor' }],
        }));
    });

    it('dispatches combat-summary-updated', () => {
        const events = eventsDuring(() => logHealingToSSE(campaignName, {
            targetName: 'T',
            sourceName: 'S',
            actualHeal: 5,
            newHp: 20,
            maxHp: 30,
        }), 'combat-summary-updated');

        expect(events).toHaveLength(1);
    });

    it('dispatches healing-popup with maximized note and no-uses suffix', () => {
        const popups = eventsDuring(() => logHealingToSSE(campaignName, {
            targetName: 'Goblin',
            sourceName: 'Healing Hands',
            actualHeal: 24,
            newHp: 49,
            maxHp: 163,
            rollInfo: '6d4=24 (maximized)',
            maximize: true,
            healingName: 'Healing Hands',
            remainingUses: 0,
            maxUses: 1,
        }), 'healing-popup');

        expect(popups).toHaveLength(1);
        expect(popups[0].popupText).toContain('Healing Hands on Goblin');
        expect(popups[0].popupText).toContain('24');
        expect(popups[0].popupText).toContain('maximized');
        expect(popups[0].popupText).toContain('no uses remaining');
    });

    it('popup without rollInfo/maximize defaults to null/false in detail', () => {
        const popups = eventsDuring(() => logHealingToSSE(campaignName, {
            targetName: 'Ally',
            sourceName: 'Cure Wounds',
            actualHeal: 8,
            newHp: 28,
            maxHp: 30,
            healingName: 'Cure Wounds',
        }), 'healing-popup');

        expect(popups).toHaveLength(1);
        expect(popups[0].popupText).toContain('Cure Wounds on Ally');
        expect(popups[0].popupText).toContain('Regained 8 HP');
        expect(popups[0].rollInfo).toBeNull();
        expect(popups[0].maximizeHealingDice).toBe(false);
    });

    it('includes bonusDetails suffix in popup text', () => {
        const popups = eventsDuring(() => logHealingToSSE(campaignName, {
            targetName: 'Ally',
            sourceName: 'Divine Favor',
            actualHeal: 8,
            newHp: 28,
            maxHp: 30,
            rollInfo: '1d8=8',
            maximize: false,
            healingName: 'Divine Favor',
            bonusDetails: [{ amount: 3, name: 'Divine Favor' }],
        }), 'healing-popup');

        expect(popups).toHaveLength(1);
        expect(popups[0].popupText).toContain('plus 3 [Divine Favor]');
    });

    it('formats uses remaining singular and plural', () => {
        const popups = eventsDuring(() => {
            logHealingToSSE(campaignName, {
                targetName: 'Ally',
                sourceName: 'Lay on Hands',
                actualHeal: 5,
                newHp: 25,
                maxHp: 30,
                healingName: 'Lay on Hands',
                remainingUses: 1,
            });
            logHealingToSSE(campaignName, {
                targetName: 'Friend',
                sourceName: 'Lay on Hands',
                actualHeal: 5,
                newHp: 25,
                maxHp: 30,
                healingName: 'Lay on Hands',
                remainingUses: 3,
            });
        }, 'healing-popup');

        expect(popups).toHaveLength(2);
        expect(popups[0].popupText).toContain('(1 use remaining)');
        expect(popups[1].popupText).toContain('(3 uses remaining)');
    });

    it('shows "Already at full HP" and stamps isHealing:false when actualHeal is 0', () => {
        const popups = eventsDuring(() => logHealingToSSE(campaignName, {
            targetName: 'Ally',
            sourceName: 'Cure Wounds',
            actualHeal: 0,
            newHp: 30,
            maxHp: 30,
            healingName: 'Cure Wounds',
        }), 'healing-popup');

        expect(popups).toHaveLength(1);
        expect(popups[0].popupText).toContain('Already at full HP');
        // Sign-stamp law (bug-hoh-negative-heal-stale-snapshot-clamp): a heal
        // clamped to zero must never stamp isHealing:true in the log row.
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            delta: 0,
            isHealing: false,
        }));
    });

    it('skips popup when skipPopup is true', () => {
        const popups = eventsDuring(() => logHealingToSSE(campaignName, {
            targetName: 'Ally',
            sourceName: 'Cure Wounds',
            actualHeal: 7,
            newHp: 27,
            maxHp: 30,
            healingName: 'Cure Wounds',
            skipPopup: true,
        }), 'healing-popup');

        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(popups).toHaveLength(0);
    });

    it('logs error when addEntry rejects', async () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockReturnValue();
        addEntry.mockReturnValue(Promise.reject(new Error('log fail')));

        logHealingToSSE(campaignName, {
            targetName: 'Ally',
            sourceName: 'Cure Wounds',
            actualHeal: 5,
            newHp: 25,
            maxHp: 30,
        });

        await new Promise(r => setTimeout(r, 0));

        expect(consoleErrorSpy).toHaveBeenCalledWith('[healingRoll] Error:', expect.any(Error));
        consoleErrorSpy.mockRestore();
    });
});