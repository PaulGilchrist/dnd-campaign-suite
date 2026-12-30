// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * useLootHandlers — handler-seam contract for the Initiative loot UI.
 *
 * Lane: user-driven loot generate / award / clear handlers (renderHook) plus
 * the campaign-bucket 'loot-draft' scratch-key lifecycle (debounced persist,
 * unmount flush, DELETE-lane wipe, cross-tab echo adoption).
 * Generator internals are owned by src/services/items/lootGenerator*.test.js
 * (mocked here at the boundary); log ROW RENDERING is owned by the Log*.test
 * files; auto-award encounter entries by autoRewardService.test.js — no overlap.
 * Campaign-log + runtime-store writes are boundary-mocked and asserted as
 * exact payload bytes, exact-once.
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useLootHandlers, NO_MONSTERS_LOOT_NOTICE, LOW_DIFFICULTY_LOOT_NOTICE } from './useLootHandlers.js';
import { resolveLootCandidates, generateLootSuggestions } from '../../services/items/lootGenerator.js';
import { adjustCurrency } from '../../services/campaign/inventoryService.js';
import { addEntry } from '../../services/ui/logService.js';
import { getRuntimeValue, setRuntimeValue, notify } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/ui/logService.js', () => ({
    getLog: vi.fn(async () => []),
    addEntry: vi.fn(async () => ({})),
}));

// The generate lane's two seams (improve 2026-12-30): the candidate census
// (resolveLootCandidates — the shared owner the honest-refusal popup reads)
// and the roll itself (generateLootSuggestions). Default face: ONE eligible
// candidate so un-mocked tests roll; the refusal tests pin the census legs.
// vi.hoisted: the factory runs during this file's import phase, before the
// module-body consts initialize.
const { ogreCandidate } = vi.hoisted(() => ({
    ogreCandidate: { name: 'Ogre', qty: 1, xp: 450, challenge_rating: 2 },
}));

vi.mock('../../services/items/lootGenerator.js', async (importOriginal) => ({
    ...await importOriginal(),
    resolveLootCandidates: vi.fn(async () => ({ candidates: [ogreCandidate], allBelowLootThreshold: false })),
    generateLootSuggestions: vi.fn(async () => ({ lootEntries: [], totalEncounterXp: 0 })),
}));

// Deposit boundary: the award seam POSTs parsed currency to /inventory/adjust
// and logs the credit. Never live (campaign lockdown), calls recorded verbatim.
const { depositCalls } = vi.hoisted(() => ({ depositCalls: [] }));

vi.mock('../../services/campaign/inventoryService.js', () => ({
    adjustCurrency: vi.fn(async (campaignName, currency) => {
        depositCalls.push({ campaignName, currency });
        return { currency, items: [] };
    }),
}));

// The hook only touches getRuntimeValue/setRuntimeValue (XP lane) plus the
// campaign-bucket loot-draft lane (getStore/notify); mock the transport
// minimally with a fake campaign store so hydration/persistence/wipe are
// observable, and seed existing XP so the accumulate-on-award contract is pinned.
const xpSeed = new Map();

const { campaignStore } = vi.hoisted(() => ({ campaignStore: new Map() }));

// Campaign-store listener registry: production notify('campaign') fans out to
// addStorageChangeListener subscribers; the cross-tab guard test drives a
// remote key removal through exactly this lane (store.delete + notify).
const { campaignListeners } = vi.hoisted(() => ({ campaignListeners: new Set() }));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((name, key) => {
        if (name === 'campaign') return campaignStore.has(key) ? campaignStore.get(key) : null;
        return key === 'xp' ? xpSeed.get(name) ?? 0 : 0;
    }),
    setRuntimeValue: vi.fn((name, key, value) => {
        if (name === 'campaign') campaignStore.set(key, value);
    }),
    getStore: vi.fn((name) => (name === 'campaign' ? campaignStore : new Map())),
    hasRuntimeValue: vi.fn((name, key) => name === 'campaign' && campaignStore.has(key)),
    notify: vi.fn((name) => {
        if (name === 'campaign') campaignListeners.forEach((fn) => fn());
    }),
    addStorageChangeListener: vi.fn((name, fn) => {
        if (name === 'campaign') campaignListeners.add(fn);
        return () => campaignListeners.delete(fn);
    }),
}));

describe('useLootHandlers', () => {
    const campaignName = 'test-campaign';
    const characters = [
        { name: 'Alice' },
        { name: 'Bob' },
    ];
    const combatSummary = { round: 1, creatures: [] };
    const EMPTY = { lootEntries: [], totalEncounterXp: 0 };

    beforeEach(() => {
        vi.clearAllMocks(); // preserves implementations, clears calls
        vi.useFakeTimers(); // loot-draft save-debounce must never leak across tests
        xpSeed.clear();
        campaignStore.clear();
        campaignListeners.clear();
        depositCalls.length = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('handleGenerateLoot', () => {
        it('raises the pending flag, rolls the census once and the suggestions once, and populates loot state', async () => {
            let resolveGen;
            generateLootSuggestions.mockReturnValueOnce(
                new Promise(resolve => { resolveGen = resolve; })
            );
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            act(() => { result.current.handleGenerateLoot(); });
            expect(result.current.generatingLoot).toBe(true);

            await act(async () => {
                resolveGen({ lootEntries: ['Gold coins (100)', 'Silver sword'], totalEncounterXp: 200 });
            });

            expect(resolveLootCandidates).toHaveBeenCalledTimes(1);
            expect(resolveLootCandidates).toHaveBeenCalledWith(combatSummary, characters);
            expect(generateLootSuggestions).toHaveBeenCalledTimes(1);
            // The roll rides the SAME census the popup refusals describe —
            // the exact candidate rows the census returned.
            expect(generateLootSuggestions).toHaveBeenCalledWith([ogreCandidate]);
            expect(result.current.generatingLoot).toBe(false);
            expect(result.current.lootData).toEqual({ lootEntries: ['Gold coins (100)', 'Silver sword'], totalEncounterXp: 200 });
            expect(result.current.lootTextValue).toBe('Gold coins (100)\nSilver sword');
            // Generating loot must not touch persisted game state
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('a real haul raises the loot-reveal ceremony; an honest empty roll does not', async () => {
            const { result: withLoot } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));
            generateLootSuggestions.mockResolvedValueOnce(
                { lootEntries: ['Pearl ring (25 gp)'], totalEncounterXp: 100 });
            await act(async () => { withLoot.current.handleGenerateLoot(); });
            expect(withLoot.current.showLootReveal).toBe(true);

            generateLootSuggestions.mockResolvedValueOnce(
                { lootEntries: ['No loot for these monsters'], totalEncounterXp: 450 });
            const { result: emptyRoll } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));
            await act(async () => { emptyRoll.current.handleGenerateLoot(); });
            // The sentinel row keeps the plain panel — blank dice is never
            // celebrated as "spoils" (XP rides the panel's own summary). The
            // generator's random treasure-frequency skip is NOT a popup lane:
            // only the deterministic pre-roll refusals explain themselves.
            expect(emptyRoll.current.showLootReveal).toBe(false);
            expect(emptyRoll.current.lootNotice).toBe(null);
        });

        // Lawful-shape pin (flipped from the old honest-crash-through-catch pin,
        // #875): the handler normalizes the producer result once, so null and
        // absent-key shapes resolve to honest zero-loot values WITHOUT throwing —
        // the catch (whose sole statement is console.error) must never be entered
        // on these arms. Two shapes cover every branch outcome of the
        // `lootResult?.field || fallback` normalization: null (both fields fall
        // back) and a partial shape (entries falls back while xp passes through).
        it.each([
            ['null', null, EMPTY, ''],
            ['a partial shape with absent lootEntries (#1348)', { totalEncounterXp: 120 }, { lootEntries: [], totalEncounterXp: 120 }, ''],
        ])('populates honest zero-loot state and never enters the catch when the generator resolves %s', async (_label, resolution, expectedData, expectedText) => {
            generateLootSuggestions.mockResolvedValueOnce(resolution);
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();

            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            await act(async () => {
                await result.current.handleGenerateLoot();
            });

            // Guard short-circuits — the incidental catcher stays silent.
            expect(consoleSpy).not.toHaveBeenCalled();
            expect(result.current.generatingLoot).toBe(false);
            expect(result.current.lootData).toEqual(expectedData);
            expect(result.current.lootTextValue).toBe(expectedText);
            expect(setRuntimeValue).not.toHaveBeenCalled();

            consoleSpy.mockRestore();
        });

        it('logs the error and leaves loot state untouched when the roll rejects', async () => {
            generateLootSuggestions.mockRejectedValueOnce(new Error('Generation failed'));
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();

            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            await act(async () => {
                await result.current.handleGenerateLoot();
            });

            expect(consoleSpy).toHaveBeenCalledWith('Failed to generate loot:', expect.any(Error));
            expect(result.current.generatingLoot).toBe(false);
            expect(result.current.lootData).toEqual(EMPTY);
            expect(result.current.lootTextValue).toBe('');
            expect(setRuntimeValue).not.toHaveBeenCalled();

            consoleSpy.mockRestore();
        });

        // Honest-refusal popups (improve 2026-12-30): the two DETERMINISTIC
        // empty-roll causes explain themselves through lootNotice instead of a
        // silently empty panel — and never reach the roll at all.
        it('no defeated candidates → the no-monsters notice; zero generation, zero loot state', async () => {
            resolveLootCandidates.mockResolvedValueOnce({ candidates: [], allBelowLootThreshold: false });
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            await act(async () => {
                await result.current.handleGenerateLoot();
            });

            expect(result.current.lootNotice).toBe(NO_MONSTERS_LOOT_NOTICE);
            expect(generateLootSuggestions).not.toHaveBeenCalled();
            expect(result.current.lootData).toEqual(EMPTY);
            expect(result.current.lootTextValue).toBe('');
            expect(result.current.generatingLoot).toBe(false);
        });

        it('every candidate below the loot threshold → the low-difficulty notice; zero generation', async () => {
            resolveLootCandidates.mockResolvedValueOnce({
                candidates: [{ name: 'Goblin', qty: 2, xp: 50, challenge_rating: 0.25 }],
                allBelowLootThreshold: true,
            });
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            await act(async () => {
                await result.current.handleGenerateLoot();
            });

            expect(result.current.lootNotice).toBe(LOW_DIFFICULTY_LOOT_NOTICE);
            expect(generateLootSuggestions).not.toHaveBeenCalled();
            expect(result.current.lootData).toEqual(EMPTY);
        });

        it('a roll that proceeds leaves no refusal notice behind, and dismissLootNotice clears one', async () => {
            // Refusal first (arms the notice), then a fresh attempt that rolls:
            // the new generation supersedes the stale popup…
            resolveLootCandidates.mockResolvedValueOnce({ candidates: [], allBelowLootThreshold: false });
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));
            await act(async () => { await result.current.handleGenerateLoot(); });
            expect(result.current.lootNotice).toBe(NO_MONSTERS_LOOT_NOTICE);

            generateLootSuggestions.mockResolvedValueOnce({ lootEntries: ['Pearl necklace'], totalEncounterXp: 500 });
            await act(async () => { await result.current.handleGenerateLoot(); });
            expect(result.current.lootNotice).toBe(null);
            expect(result.current.lootData).toEqual({ lootEntries: ['Pearl necklace'], totalEncounterXp: 500 });

            // …and the popup's Done lane clears the notice state directly.
            resolveLootCandidates.mockResolvedValueOnce({ candidates: [], allBelowLootThreshold: false });
            await act(async () => { await result.current.handleGenerateLoot(); });
            expect(result.current.lootNotice).toBe(NO_MONSTERS_LOOT_NOTICE);
            act(() => { result.current.dismissLootNotice(); });
            expect(result.current.lootNotice).toBe(null);
        });
    });

    describe('handleAwardLoot', () => {
        it('floor-splits XP, accumulates onto existing XP, logs both entries verbatim, and resets loot state', async () => {
            xpSeed.set('Alice', 500); // Bob starts at 0 via getRuntimeValue default

            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            await act(async () => {
                result.current.setLootData({ lootEntries: ['Gold coins (100)', 'Silver sword'], totalEncounterXp: 201 });
                result.current.setLootTextValue('Gold coins (100)\nSilver sword');
                result.current.setShowAwardLoot(true);
            });

            await act(async () => {
                await result.current.handleAwardLoot();
            });

            // floor(201 / 2) = 100 XP per character, added to whatever is stored
            expect(setRuntimeValue).toHaveBeenCalledTimes(2);
            expect(setRuntimeValue).toHaveBeenNthCalledWith(1, 'Alice', 'xp', 600, campaignName);
            expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'Bob', 'xp', 100, campaignName);

            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(addEntry).toHaveBeenNthCalledWith(1, campaignName, {
                type: 'loot',
                encounterName: 'Combat',
                lootItems: ['Gold coins (100)', 'Silver sword'],
                xpPerChar: 100,
                totalEncounterXp: 201,
            });
            expect(addEntry).toHaveBeenNthCalledWith(2, campaignName, {
                type: 'encounter',
                action: 'loot_awarded',
                encounterName: 'Combat',
                xpPerChar: 100,
                totalEncounterXp: 201,
                // 2026-10-29-AC: the 'loot' row above owns the per-line record;
                // the paired award row suppresses the duplicate lootItems list.
            });

            expect(result.current.lootData).toEqual(EMPTY);
            expect(result.current.lootTextValue).toBe('');
            expect(result.current.showAwardLoot).toBe(false);
            expect(result.current.awardingLoot).toBe(false);
            // Non-currency item lines must never touch the party ledger
            // (also pins the no-currency-lines branch of the deposit guard).
            expect(adjustCurrency).not.toHaveBeenCalled();
            expect(depositCalls).toEqual([]);
        });

        // Loot-ledger name law (backlog 2026-12-06 BK): a board populated by
        // an Encounter Builder join of a SAVED encounter carries its name
        // (combatSummary.encounterName); both award rows must read it so the
        // ledger says `Loot Awarded — <Name>`. An un-stamped board keeps the
        // generic 'Combat' label — already pinned by every case above.
        it('names both award rows with the saved-encounter stamp on the board', async () => {
            const namedBoard = { round: 1, creatures: [], encounterName: 'Crag Mole Lair' };
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, namedBoard));

            await act(async () => {
                result.current.setLootData({ lootEntries: ['Silver sword'], totalEncounterXp: 100 });
                result.current.setLootTextValue('Silver sword');
            });
            await act(async () => {
                await result.current.handleAwardLoot();
            });

            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(addEntry).toHaveBeenNthCalledWith(1, campaignName, {
                type: 'loot',
                encounterName: 'Crag Mole Lair',
                lootItems: ['Silver sword'],
                xpPerChar: 50,
                totalEncounterXp: 100,
            });
            expect(addEntry).toHaveBeenNthCalledWith(2, campaignName, {
                type: 'encounter',
                action: 'loot_awarded',
                encounterName: 'Crag Mole Lair',
                xpPerChar: 50,
                totalEncounterXp: 100,
            });
        });

        it('skips the loot log entry when every item is "No loot", and logs only real items when mixed', async () => {
            // Case A: all "No loot" -> no loot entry, but XP is still awarded
            const first = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));
            await act(async () => {
                first.result.current.setLootData({ lootEntries: ['No loot for these monsters'], totalEncounterXp: 50 });
                first.result.current.setLootTextValue('No loot for these monsters');
            });
            await act(async () => {
                await first.result.current.handleAwardLoot();
            });

            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'encounter',
                action: 'loot_awarded',
                encounterName: 'Combat',
                xpPerChar: 25,
                totalEncounterXp: 50,
                // 2026-10-29-AC criteria 2+3: no loot row was written, so the
                // award row still carries the xp fields, and the sentinel is
                // never persisted on ANY row (previously lootItems held it).
            });
            expect(JSON.stringify(addEntry.mock.calls)).not.toContain('No loot for these monsters');
            expect(setRuntimeValue).toHaveBeenCalledWith('Alice', 'xp', 25, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith('Bob', 'xp', 25, campaignName);

            addEntry.mockClear();
            setRuntimeValue.mockClear();

            // Case B: mixed -> loot entry contains only the real items
            const second = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));
            await act(async () => {
                second.result.current.setLootData({ lootEntries: ['No loot for these monsters', 'Gold coins'], totalEncounterXp: 100 });
                second.result.current.setLootTextValue('No loot for these monsters\nGold coins');
            });
            await act(async () => {
                await second.result.current.handleAwardLoot();
            });

            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(addEntry).toHaveBeenNthCalledWith(1, campaignName, {
                type: 'loot',
                encounterName: 'Combat',
                lootItems: ['Gold coins'],
                xpPerChar: 50,
                totalEncounterXp: 100,
            });
            // Criterion 1: paired award row carries only the xp fields.
            expect(addEntry).toHaveBeenNthCalledWith(2, campaignName, {
                type: 'encounter',
                action: 'loot_awarded',
                encounterName: 'Combat',
                xpPerChar: 50,
                totalEncounterXp: 100,
            });
            // Criterion 3: sentinel never persisted on any row.
            expect(JSON.stringify(addEntry.mock.calls)).not.toContain('No loot for these monsters');
        });

        it('with characters null writes no XP but still logs the encounter award', async () => {
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, null, combatSummary));

            await act(async () => {
                result.current.setLootData({ lootEntries: ['Gold'], totalEncounterXp: 200 });
                result.current.setLootTextValue('Gold');
                result.current.setShowAwardLoot(true);
            });

            await act(async () => {
                await result.current.handleAwardLoot();
            });

            // characters null ⇒ zero XP-lane traffic. (getRuntimeValue is also
            // called by loot-draft hydration — only the XP reads are forbidden.)
            expect(getRuntimeValue.mock.calls.filter(([, key]) => key === 'xp')).toEqual([]);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(addEntry).toHaveBeenNthCalledWith(2, campaignName, {
                type: 'encounter',
                action: 'loot_awarded',
                encounterName: 'Combat',
                xpPerChar: 200, // full pool, no one to split with
                totalEncounterXp: 200,
                // 2026-10-29-AC: lootItems suppressed (loot row owns the lines).
            });
            expect(result.current.showAwardLoot).toBe(false);
        });

        it('logs the error and preserves loot state for retry when the log write fails', async () => {
            addEntry.mockRejectedValueOnce(new Error('Log failed'));
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();

            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            await act(async () => {
                result.current.setLootData({ lootEntries: ['Gold'], totalEncounterXp: 100 });
                result.current.setLootTextValue('Gold');
                result.current.setShowAwardLoot(true);
            });

            await act(async () => {
                await result.current.handleAwardLoot();
            });

            expect(consoleSpy).toHaveBeenCalledWith('Failed to award loot:', expect.any(Error));
            // Failure happened on the loot entry; nothing downstream executed
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // State preserved so the GM can retry the award
            expect(result.current.lootData).toEqual({ lootEntries: ['Gold'], totalEncounterXp: 100 });
            expect(result.current.lootTextValue).toBe('Gold');
            expect(result.current.showAwardLoot).toBe(true);
            expect(result.current.awardingLoot).toBe(false);

            consoleSpy.mockRestore();
        });

        it('deposits pp/gp/sp/cp parsed from currency lines into party inventory and logs the credit', async () => {
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            await act(async () => {
                result.current.setLootData({ lootEntries: ['70 platinum pieces, 3 gold pieces, 2 silver coins'], totalEncounterXp: 200 });
                result.current.setLootTextValue('70 platinum pieces, 3 gold pieces, 2 silver coins\n"Shield +1" (Rare, Shield)\nNo loot for these monsters');
                result.current.setShowAwardLoot(true);
            });

            await act(async () => {
                await result.current.handleAwardLoot();
            });

            // Currency credited once, exact amounts, through the server deposit route
            expect(adjustCurrency).toHaveBeenCalledTimes(1);
            expect(depositCalls).toEqual([{
                campaignName,
                currency: { pp: 70, gp: 3, sp: 2, cp: 0 },
            }]);

            // Existing award logs untouched (loot + loot_awarded), deposit appended
            expect(addEntry).toHaveBeenCalledTimes(3);
            // 2026-10-29-AC: loot row owns the per-line record, sentinel-filtered.
            expect(addEntry).toHaveBeenNthCalledWith(1, campaignName, expect.objectContaining({
                type: 'loot',
                lootItems: ['70 platinum pieces, 3 gold pieces, 2 silver coins', '"Shield +1" (Rare, Shield)'],
            }));
            expect(addEntry).toHaveBeenNthCalledWith(2, campaignName, expect.objectContaining({ type: 'encounter', action: 'loot_awarded' }));
            expect(addEntry.mock.calls[1][1]).not.toHaveProperty('lootItems'); // suppression
            expect(JSON.stringify(addEntry.mock.calls)).not.toContain('No loot for these monsters');
            const depositLog = addEntry.mock.calls[2][1];
            expect(depositLog.type).toBe('inventory_transfer');
            expect(depositLog.message).toContain('Loot currency deposited to party inventory');
            expect(depositLog.message).toContain('70 pp');
            expect(depositLog.message).toContain('3 gp');
            expect(depositLog.message).toContain('2 sp');

            // XP grant + panel clear preserved unchanged (criterion 3)
            expect(setRuntimeValue).toHaveBeenCalledTimes(2);
            expect(result.current.lootTextValue).toBe('');
            expect(result.current.showAwardLoot).toBe(false);
        });

        it('completes the award and clears the panel when the deposit route fails', async () => {
            adjustCurrency.mockRejectedValueOnce(new Error('deposit down'));
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();

            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            await act(async () => {
                result.current.setLootData({ lootEntries: ['50 gp'], totalEncounterXp: 100 });
                result.current.setLootTextValue('50 gp');
                result.current.setShowAwardLoot(true);
            });

            await act(async () => {
                await result.current.handleAwardLoot();
            });

            // Award (logs + XP) still completes; failure is loud, not swallowed.
            // 2026-10-29-AC: '50 gp' is a currency-only award — the 'loot' row
            // is skipped (criteria 2/6), so with the deposit down the single
            // surviving row is the loot_awarded rewards record.
            expect(consoleSpy).toHaveBeenCalledWith('Failed to deposit loot currency to party inventory:', expect.any(Error));
            expect(addEntry).toHaveBeenCalledTimes(1); // no phantom deposit log
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({ type: 'encounter', action: 'loot_awarded' }));
            expect(setRuntimeValue).toHaveBeenCalledTimes(2);
            expect(result.current.showAwardLoot).toBe(false);
            expect(result.current.lootTextValue).toBe('');

            consoleSpy.mockRestore();
        });
    });

    describe('handleClearLoot', () => {
        it('clearing a never-persisted panel is a local no-op — full state reset, zero store/DELETE traffic', () => {
            const fetchSpy = vi.spyOn(globalThis, 'fetch');
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            act(() => {
                result.current.setLootData({ lootEntries: ['Gold'], totalEncounterXp: 100 });
                result.current.setLootTextValue('Gold coins');
                result.current.setShowAwardLoot(true);
                result.current.setShowLootReveal(true);
            });

            act(() => { result.current.handleClearLoot(); });

            expect(result.current.lootData).toEqual(EMPTY);
            expect(result.current.lootTextValue).toBe('');
            expect(result.current.showAwardLoot).toBe(false);
            expect(result.current.showLootReveal).toBe(false);
            expect(addEntry).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // Nothing was ever committed (the debounced save never fired), so the
            // clear must not fire a phantom DELETE/notify for an absent key —
            // that would spam the server's eviction-rejection log rows.
            expect(notify).not.toHaveBeenCalled();
            expect(fetchSpy).not.toHaveBeenCalled();
            fetchSpy.mockRestore();
        });
    });

    // 2026-10-29 improve: the loot panel is GM scratch state — text + generated
    // lootData persist through the runtime store's campaign-bucket 'loot-draft'
    // key so a view-switch (unmount → remount) re-displays the panel verbatim;
    // award-complete and clear-× wipe the key via the per-key DELETE lane.
    describe('loot draft persistence (campaign scratch key)', () => {
        const DRAFT = { text: 'Gold coins (100)', lootEntries: ['Gold coins (100)'], totalEncounterXp: 200 };

        it('hydrates text + generated lootData from the persisted draft on mount, without echo-writing', () => {
            campaignStore.set('loot-draft', DRAFT);
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            expect(result.current.lootTextValue).toBe('Gold coins (100)');
            expect(result.current.lootData).toEqual({ lootEntries: ['Gold coins (100)'], totalEncounterXp: 200 });
            // Hydration is a read: mounting must never write the draft back.
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(notify).not.toHaveBeenCalled();
        });

        it('persists typed draft text to the campaign store after the save-debounce (not per keystroke)', () => {
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            act(() => { result.current.setLootTextValue('A hand-typed gem'); });
            expect(setRuntimeValue).not.toHaveBeenCalled(); // debounced

            act(() => { vi.advanceTimersByTime(500); });
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'loot-draft', {
                text: 'A hand-typed gem', lootEntries: [], totalEncounterXp: 0,
            }, campaignName);
        });

        it('flushes a pending draft synchronously on unmount, and the next mount re-hydrates it verbatim', () => {
            const { result, unmount } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            act(() => { result.current.setLootTextValue('Switching views mid-debounce'); });
            unmount(); // no timer advanced — the flush must be synchronous

            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'loot-draft', {
                text: 'Switching views mid-debounce', lootEntries: [], totalEncounterXp: 0,
            }, campaignName);

            const remount = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));
            expect(remount.result.current.lootTextValue).toBe('Switching views mid-debounce');
        });

        // Remount-hydration of these fields is owned by the two tests above;
        // this one pins that a COMMIT carries the full generated shape (text +
        // entries + xp), not just the typed text.
        it('a generated haul commits text + lootEntries + xp to the persisted draft', async () => {
            generateLootSuggestions.mockResolvedValueOnce({ lootEntries: ['Pearl necklace'], totalEncounterXp: 500 });
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            await act(async () => { await result.current.handleGenerateLoot(); });
            act(() => { vi.advanceTimersByTime(500); });
            expect(campaignStore.get('loot-draft')).toEqual({ text: 'Pearl necklace', lootEntries: ['Pearl necklace'], totalEncounterXp: 500 });
        });

        it('clear-× wipes the persisted draft via store-key removal + per-key DELETE, and a fresh mount shows empty', () => {
            campaignStore.set('loot-draft', DRAFT);
            const fetchSpy = vi.spyOn(globalThis, 'fetch');
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            act(() => { result.current.handleClearLoot(); });

            expect(campaignStore.has('loot-draft')).toBe(false);
            expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns/test-campaign/loot-draft', { method: 'DELETE' });
            expect(notify).toHaveBeenCalledWith('campaign');
            expect(result.current.lootTextValue).toBe('');
            expect(result.current.lootData).toEqual(EMPTY);

            // Fresh mount post-wipe: honest empty panel, zero store writes.
            const remount = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));
            expect(remount.result.current.lootTextValue).toBe('');
            expect(remount.result.current.lootData).toEqual(EMPTY);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            fetchSpy.mockRestore();
        });

        it('award-complete wipes the persisted draft — XP grants stay the only setRuntimeValue writes', async () => {
            campaignStore.set('loot-draft', DRAFT);
            const fetchSpy = vi.spyOn(globalThis, 'fetch');
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            await act(async () => { await result.current.handleAwardLoot(); });

            // Draft exits via the DELETE lane, never an empty-value POST.
            expect(setRuntimeValue).toHaveBeenCalledTimes(2); // 2 × XP grants
            expect(setRuntimeValue).toHaveBeenNthCalledWith(1, 'Alice', 'xp', 100, campaignName);
            expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'Bob', 'xp', 100, campaignName);
            expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns/test-campaign/loot-draft', { method: 'DELETE' });
            expect(campaignStore.has('loot-draft')).toBe(false);
            expect(result.current.lootTextValue).toBe('');
            expect(result.current.lootData).toEqual(EMPTY);
            fetchSpy.mockRestore();
        });
    });

    // Cross-tab staleness guard (bug-loot-panel-stale-cross-tab-double-award):
    // another client's clear/award DELETEs the server key; the App.jsx
    // clear-key lane mirrors it into the local campaign store (key remove +
    // notify('campaign')). The mounted panel must ADOPT that change — a stale
    // tab can no longer keep an armed award stage and grant XP a second time.
    describe('cross-tab stale draft mirror', () => {
        const DRAFT = { text: 'No loot for these monsters', lootEntries: ['No loot for these monsters'], totalEncounterXp: 50 };

        it('live-retires the armed award stage when another client removes the draft key', async () => {
            campaignStore.set('loot-draft', DRAFT);
            const fetchSpy = vi.spyOn(globalThis, 'fetch');
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            // Panel fully armed from the hydrated draft (repro step 5's face).
            act(() => { result.current.setShowAwardLoot(true); });
            expect(result.current.lootTextValue).toBe('No loot for these monsters');
            expect(result.current.showAwardLoot).toBe(true);

            // Remote clear echo: App.jsx stores it as key-REMOVE + notify.
            act(() => {
                campaignStore.delete('loot-draft');
                notify('campaign');
            });

            // Panel retires: no text, no XP, no award stage…
            expect(result.current.lootTextValue).toBe('');
            expect(result.current.lootData).toEqual(EMPTY);
            expect(result.current.showAwardLoot).toBe(false);
            // …and retiring is local-only: the key is already gone server-side,
            // so no resurrecting POST/DELETE may follow the echo.
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(fetchSpy).not.toHaveBeenCalled();

            // The retired panel cannot re-grant the vanished 50-XP draft: an
            // award pass on the emptied state moves each character by exactly
            // 0 XP (the double-award lane is dead).
            await act(async () => { await result.current.handleAwardLoot(); });
            expect(setRuntimeValue.mock.calls.filter(([, key]) => key === 'xp')).toEqual([
                ['Alice', 'xp', 0, campaignName],
                ['Bob', 'xp', 0, campaignName],
            ]);
            fetchSpy.mockRestore();
        });

        it('live-mirrors a replacement draft written by another client', () => {
            campaignStore.set('loot-draft', DRAFT);
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            const REMOTE = { text: 'Pearl necklace', lootEntries: ['Pearl necklace'], totalEncounterXp: 500 };
            act(() => {
                campaignStore.set('loot-draft', REMOTE);
                notify('campaign');
            });

            expect(result.current.lootTextValue).toBe('Pearl necklace');
            expect(result.current.lootData).toEqual({ lootEntries: ['Pearl necklace'], totalEncounterXp: 500 });
            expect(result.current.showAwardLoot).toBe(false);
            // Adoption is a read — never echo the remote value back.
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('a campaign notify carrying this client’s own committed draft cannot retire the armed award stage', () => {
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            act(() => { result.current.setLootTextValue('Local typed gem'); });
            act(() => { vi.advanceTimersByTime(500); }); // commits + real lane notifies

            // GM arms the award stage over the just-committed draft.
            act(() => { result.current.setShowAwardLoot(true); });

            // The same notify the production setRuntimeValue/SSE-echo lanes fire
            // (every campaign-bucket write fans out to 'campaign' listeners):
            // store value equals lastWrittenRef → the self-echo guard must no-op.
            act(() => { notify('campaign'); });

            // Text, draft, AND the armed stage survive undisturbed — without the
            // guard the adoption arm would re-state the panel and disarm it.
            expect(result.current.lootTextValue).toBe('Local typed gem');
            expect(result.current.showAwardLoot).toBe(true);
            expect(campaignStore.get('loot-draft')).toEqual({
                text: 'Local typed gem', lootEntries: [], totalEncounterXp: 0,
            });
        });

        it('an un-flushed local edit wins over a remote removal (skip-while-editing)', () => {
            campaignStore.set('loot-draft', DRAFT);
            const { result } = renderHook(() =>
                useLootHandlers(campaignName, characters, combatSummary));

            // Local keystroke inside the debounce window (draftRef ≠ lastWritten).
            act(() => { result.current.setLootTextValue('GM mid-edit rescue'); });
            act(() => {
                campaignStore.delete('loot-draft');
                notify('campaign');
            });

            // The in-flight edit survives the echo and re-commits on debounce
            // (the edit only touched text — the hydrated loot/XP half rides along).
            expect(result.current.lootTextValue).toBe('GM mid-edit rescue');
            act(() => { vi.advanceTimersByTime(500); });
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'loot-draft', {
                text: 'GM mid-edit rescue',
                lootEntries: ['No loot for these monsters'],
                totalEncounterXp: 50,
            }, campaignName);
        });
    });
});
