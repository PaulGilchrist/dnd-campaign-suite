// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:57:46
// compulsionEffect lane — the multi-target CONFIRM side of the Compulsion family:
// gateCompulsion → pendingCompulsion → handleCompulsionConfirm → applyCompulsionEffect
// (wiring into this export is pinned by confirm-payloads.test.js, which mocks it wholesale;
// this file owns its internals). The single-target NPC auto-roll handler lane is
// compulsionHandler.test.js (split recorded there, compelledDuel #24). Charmed-condition clearing /
// concentration seams are NOT this lane's bytes — they ride useInitiativeEffects.concentrationClearing
// (concentrationClearing2.test.js).
// Disk canon (public/data/spells.json + 2024/spells.json, read 2026-10-20): Compulsion is
// level 4, Wisdom save, Concentration up to 1 minute — the >=1-minute duration is combat-scoped
// per the no-timers policy (no clock here: expiration/condition clear at turn seams).
// #1348 (2026-10-22): the DEAD triggerCompulsion export and its compulsionTrigger.test.js twin
// were deleted (zero production callers; double-fetched getCombatContext; app-fabricated
// automation.advantage). Disk prose grants NO advantage on either ruleset — the straight-save
// stamp (advantage:false / disadvantage:false) pinned below IS the disk-honest shape; the 5e
// auto-succeed-if-can't-be-charmed clause is immunity adjudication at the prompt/GM seam.
// fetch-times-1 ledger pin: exactly one getCombatContext read per failed-save charm leg.
// 2026-12-12 trim: dropped the redundant 'undefined' guard case and the spellAbilities:{} DC
// case (same branch as their kept twins), and folded the all-succeeds test into the mixed
// multi-target test (success-leg wording + no-writes-on-success now pinned there).
// 2026-12-25 trim: folded the FALSIFIER (oracle-false) test into the single-failed-save test
// (its only unique pin — the no-roster oracle call face — moves there); the log-rejection test
// now exercises ALL FIVE catch arms via an immune target (the auto-save arm was previously
// unpinned, making its "every log rejection" claim false).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyCompulsionEffect } from './compulsionService.js';
import { getCombatContext } from '../combat/damageUtils.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { addEntry } from '../../ui/logService.js';
import { addExpiration } from '../effects/expirations.js';
import { addCondition } from '../../combat/conditions/conditionSaveService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { isCharmedImmune } from './charmImmunity.js';

vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

// B2-4 charm-immunity-service-law: the oracle is mocked wholesale here — this
// file owns the service's CONSULTATION of the gate (immune → auto-success), not
// the oracle's two faces (charmImmunity.test.js owns those). Default false keeps
// every pre-existing pin byte-identical (resetAllMocks restores this factory impl).
vi.mock('./charmImmunity.js', () => ({
    isCharmedImmune: vi.fn(() => Promise.resolve(false)),
}));

describe('applyCompulsionEffect (multi-target confirm lane)', () => {
    const campaignName = 'TestCampaign';
    // spell row mirrors disk canon: spells.json index 'compulsion' → level 4, WIS, concentration
    const spell = { name: 'Compulsion', level: 4 };
    const playerStats = {
        name: 'Wizard',
        spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Intelligence' },
        proficiency: 4,
    };
    const combatContext = { creatures: [{ name: 'Goblin' }, { name: 'Orc' }, { name: 'Troll' }] };

    const promptSeq = { n: 0 };

    // Deterministic per-target save outcomes: listed targets fail, everyone else succeeds.
    // Ids are unique-per-mint (mirrors the real utils.guid() issuance at
    // savePrompt.js:106): the old prompt-<targetName> ids LATENT-COLLIDED —
    // two listeners for one target in flight would share a single id and
    // resolving one would misroute the other (fix#1426/#1431 family).
    // Return shape stays the real { promptId, promise } (savePrompt.js:144).
    const seedSaves = (failures = []) => {
        createSaveListener.mockImplementation((_campaign, config) => ({
            promptId: `prompt-${config.targetName}-${++promptSeq.n}`,
            promise: Promise.resolve({ success: !failures.includes(config.targetName) }),
        }));
    };

    beforeEach(() => {
        vi.resetAllMocks();
        // explicit re-seed of factory behavior destroyed by resetAllMocks
        addEntry.mockResolvedValue({});
        getCombatContext.mockResolvedValue(combatContext);
        seedSaves();
    });

    // one case per guard clause: falsy (!targetNames), empty (length === 0), non-array
    it.each([
        ['null', null],
        ['empty array', []],
        ['non-array string', 'Goblin'],
    ])('returns null and touches no collaborator for %s targetNames', async (_label, targetNames) => {
        const result = await applyCompulsionEffect(spell, playerStats, campaignName, targetNames);

        expect(result).toBeNull();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(addCondition).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
    });

    // The cached builder face is the ONLY DC the service reads (Class A — gated
    // item 2, #2 formula family: the builder caches 8 + PB + spellcasting mod —
    // the book formula — for EVERY spellcaster). The retired `|| 8 + (proficiency || 2)`
    // fabrication tail is STRUCK: a corrupt row with no cached DC refuses loudly.
    it('derives the DC from the cached builder face — spellAbilities.saveDc 15 verbatim', async () => {
        await applyCompulsionEffect(spell, playerStats, campaignName, ['Goblin']);

        // exact envelope — no objectContaining slack on the WIS save-or-suck contract
        expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
            targetName: 'Goblin',
            saveType: 'WIS',
            saveDc: 15,
            dcSuccess: 'none',
            advantage: false,
            disadvantage: false,
            condition: 'charmed',
        });
    });

    it.each([
        ['proficiency but no cached DC', { name: 'Wizard', proficiency: 3 }],
        ['empty stats', {}],
    ])('refuses a fabricated DC on %s — loud console.error + throw BEFORE any write, zero collaborator touches (Class A, gated item 2)', async (_label, stats) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await expect(applyCompulsionEffect(spell, stats, campaignName, ['Goblin']))
                .rejects.toThrow('spell save DC is required for compulsion');

            expect(errSpy).toHaveBeenCalledWith(
                '[compulsionService] defaultSpellSaveDc: spell save DC is missing (spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):',
                stats.name
            );
            // throw-before-write: no prompt, no log row, no condition/expiration, no context read
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(addCondition).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(getCombatContext).not.toHaveBeenCalled();
        } finally {
            errSpy.mockRestore();
        }
    });

    // ── B2-4 charm-immunity-service-law (W12(a) precedent) ───────────────────
    it('a charm-immune target AUTOMATICALLY SUCCEEDS — no save prompt, save_result success, counted saved, NO charmed/expiration write', async () => {
        isCharmedImmune.mockResolvedValue(true);
        // #34(ii) roster transport (the #1002 threading shape): the picker-confirm
        // lane THREADS the App roster into the service (the runner forwards
        // d.characters), so the oracle's PLAYER face is consultable. The roster
        // reaches isCharmedImmune BY REFERENCE — the strongest form: the gate
        // consults the threaded roster, not just the bestiary.
        const roster = [{ name: 'Goblin', rules: '5e', immunities: ['charmed'] }];

        const result = await applyCompulsionEffect(spell, playerStats, campaignName, ['Goblin'], roster);

        // The oracle is consulted with the NAME row + the THREADED ROSTER (no cs
        // row — this lane's fetch-times-1 ledger pin forbids an extra
        // getCombatContext read; the roster is passed in, never fetched).
        expect(isCharmedImmune).toHaveBeenCalledWith({ name: 'Goblin' }, roster);
        // No save prompt is armed for an immune target.
        expect(createSaveListener).not.toHaveBeenCalled();
        // Auto-success save_result; NO charmed condition, NO expiration.
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'save_result',
            rollType: 'save-compulsion',
            targetName: 'Goblin',
            success: true,
            description: 'Goblin automatically succeeds on the save against Compulsion (immune to being charmed).',
        }));
        expect(addCondition).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        // The summary counts the immune target as saved (0 affected of 1).
        expect(result.payload.description).toBe('0 of 1 target(s) affected by Compulsion and became Charmed.');
    });

    it('single failed save: pins every log entry, condition write, expiration and popup', async () => {
        // FALSIFIER folded in (2026-12-25): the no-roster oracle face — with no
        // roster threaded, the gate is consulted with `undefined` as its 2nd arg
        // (the threaded-roster face is pinned in the immunity test above).
        seedSaves(['Goblin']);

        const result = await applyCompulsionEffect(spell, playerStats, campaignName, ['Goblin']);
        // Pin the log against the id the mock actually minted (unique-per-mint,
        // mirroring savePrompt.js:106) instead of a hardcoded shared name-id.
        const goblinPromptId = createSaveListener.mock.results[0].value.promptId;

        // The non-immune face of the gate (oracle false → normal save path taken).
        expect(isCharmedImmune).toHaveBeenCalledWith({ name: 'Goblin' }, undefined);

        expect(addEntry).toHaveBeenCalledTimes(4);
        const [castLog, saveLog, conditionLog, summaryLog] = addEntry.mock.calls.map(c => c[1]);
        expect(castLog).toEqual({
            type: 'ability_use',
            characterName: 'Wizard',
            abilityName: 'Compulsion',
            description: 'Wizard casts Compulsion on Goblin! Goblin must make a WIS save (DC 15) or become Charmed.',
            promptId: goblinPromptId,
            timestamp: expect.any(Number),
        });
        expect(saveLog).toEqual({
            type: 'save_result',
            characterName: 'Wizard',
            rollType: 'save-compulsion',
            targetName: 'Goblin',
            saveDc: 15,
            saveType: 'WIS',
            success: false,
            description: 'Goblin failed on WIS save against Compulsion (DC 15).',
            timestamp: expect.any(Number),
        });
        expect(conditionLog).toEqual({
            type: 'condition',
            action: 'applied',
            characterName: 'Goblin',
            condition: 'Charmed',
            reason: 'Compulsion spell',
            note: 'Goblin is Charmed by Wizard. As a bonus action on each of its turns, Goblin must use its movement to travel to the nearest space that is furthest away from Wizard.',
            timestamp: expect.any(Number),
        });
        expect(summaryLog).toEqual({
            type: 'ability_use',
            characterName: 'Wizard',
            abilityName: 'Compulsion',
            description: 'Compulsion cast: 1 of 1 target(s) affected. Targets: Goblin. 0 succeeded on WIS save.',
            timestamp: expect.any(Number),
        });

        expect(addCondition).toHaveBeenCalledWith({
            combatSummary: combatContext,
            creatureName: 'Goblin',
            conditionDef: { key: 'charmed', label: 'Charmed' },
            dc: 15,
            ability: 'WIS',
            getRuntimeValue,
            setRuntimeValue,
            campaignName,
            playerStats,
        });

        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'Wizard',
            targetName: 'Goblin',
            effects: [{ type: 'charmed', condition: 'charmed' }],
            campaignName,
            // G2 D1=B (owner ruling 2026-11-29): the confirm-lane designed-hold
            // is now the authored-minute fix#32-Hex BACKSTOP clock {10,'combat'}
            // (disk 5e 'Up to 1 minute' / 2024 'Concentration, up to 1 minute';
            // canonical parser ×10). Concentration stays the primary ender.
            rounds: 10,
            until: 'combat',
        });

        // #1348 fetch-times-1 ledger: the failed-save charm leg reads combat context EXACTLY once
        // (the dead trigger's :11/:36 double-fetch died with triggerCompulsion — no refetch).
        expect(getCombatContext).toHaveBeenCalledTimes(1);
        expect(getCombatContext).toHaveBeenCalledWith(campaignName);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Compulsion',
                description: '1 of 1 target(s) affected by Compulsion and became Charmed.',
            },
        });
    });

    // All-succeeds leg folded into the mixed test below (its unique assertions — no
    // condition/expiration writes, no context re-read on success, count math — are
    // already proven by the 2-of-3 mixed run; the success-leg log wording moves there).
    it('processes targets sequentially with independent saves and exact partial counts', async () => {
        seedSaves(['Goblin', 'Troll']);

        const result = await applyCompulsionEffect(spell, playerStats, campaignName, ['Goblin', 'Orc', 'Troll']);

        expect(createSaveListener).toHaveBeenCalledTimes(3);
        expect(createSaveListener.mock.calls.map(([, cfg]) => cfg.targetName)).toEqual(['Goblin', 'Orc', 'Troll']);

        const saveLogs = addEntry.mock.calls.filter(c => c[1].type === 'save_result').map(c => c[1]);
        expect(saveLogs.map(l => [l.targetName, l.success])).toEqual([
            ['Goblin', false],
            ['Orc', true],
            ['Troll', false],
        ]);
        // success-leg log wording (folded from the removed all-succeeds test; failure
        // wording is pinned exactly in the single-failed-save test above)
        expect(saveLogs[1].description).toBe('Orc succeeded on WIS save against Compulsion (DC 15).');

        // Orc (the successful save) gets NO charm writes — the success leg writes nothing
        expect(addCondition.mock.calls.map(c => c[0].creatureName)).toEqual(['Goblin', 'Troll']);
        expect(addExpiration.mock.calls.map(c => c[0].targetName)).toEqual(['Goblin', 'Troll']);

        // #1348 fetch ledger, multi-target leg: one combat-context read per FAILED save only
        // (2 of 3 failed -> 2 reads; the success leg never re-reads).
        expect(getCombatContext).toHaveBeenCalledTimes(2);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Compulsion',
                description: '2 of 3 target(s) affected by Compulsion and became Charmed.',
            },
        });
        const summary = addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use' && e.description.startsWith('Compulsion cast:'));
        expect(summary.description).toBe('Compulsion cast: 2 of 3 target(s) affected. Targets: Goblin, Orc, Troll. 1 succeeded on WIS save.');
    });

    it('every log rejection is caught: enforcement still completes and each of the FIVE catch arms logs once', async () => {
        addEntry.mockRejectedValue(new Error('Log failed'));
        // An immune target arms the auto-save log arm too, so this one run
        // exercises ALL five catch arms (auto-save / cast / save / condition /
        // summary) — the 2026-12-25 strengthening.
        isCharmedImmune.mockImplementation(async ({ name }) => name === 'Elf');
        seedSaves(['Goblin']);
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await applyCompulsionEffect(spell, playerStats, campaignName, ['Goblin', 'Elf']);

        // a broken log service must never block the charm write or the popup
        expect(addCondition).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Compulsion',
                description: '1 of 2 target(s) affected by Compulsion and became Charmed.',
            },
        });

        const arms = consoleError.mock.calls.map(c => String(c[0]));
        expect(arms.sort()).toEqual([
            '[compulsionService] Error logging auto-save:',
            '[compulsionService] Error logging cast:',
            '[compulsionService] Error logging condition:',
            '[compulsionService] Error logging save:',
            '[compulsionService] Error logging summary:',
        ]);
    });
});
