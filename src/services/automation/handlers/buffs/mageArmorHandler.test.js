// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:02:56
// Handler-contract lane for SP-074 Mage Armor: the exact picker popup of
// handle() and the stamp / clock / log contract of applyMageArmor().
// Eligibility gate → spellGates.mageArmor lane; donning-strip → mageArmorService
// lane; AC math → rules-armorClass lane; parser encodings → zoneDurationClock
// lane; queue SEMANTICS of the derived clock class → expirationQueue /
// addExpiration / concentrationBackstopDrainMatrix lanes — deliberately not
// asserted here (same scope split as longstriderHandler.test.js).
//
// DURATION POLICY (AGENTS.md no-timers, owner law 2026-11-29): the disk authors
// '8 hours' BOTH rulesets ⇒ FINITE 8×600 = 4800 rounds at 1 round = 6 seconds,
// ladder class until:'rest' (≥1h <24h — a rest drains it, an initiative roll
// never does). Class A #1086 (owner adjudication 2026-12-22): the handler
// NEVER authors a duration or range — the disk row is the sole author; a
// missing/empty/non-string row value REFUSES loudly at BOTH faces
// (console.error + honest popup, ZERO writes).
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyMageArmor } from './mageArmorHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../../services/rules/combat/damageUtils.js';
import * as rangeValidation from '../../../../services/rules/combat/rangeValidation.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as logService from '../../../../services/ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveMapPositions: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
    KEY: 'pendingExpirations',
}));

const CAMPAIGN_NAME = 'test-campaign';
const MAP_NAME = 'test-map';
const PLAYER_NAME = 'TestWizard';

// The exact buff the handler stamps onto activeBuffs.
const MAGE_ARMOR_STAMP = {
    name: 'Mage Armor',
    effect: 'mage_armor',
    baseAc: 13,
    duration: '8 hours',
    sourceCharacter: PLAYER_NAME,
};

function makePlayerStats(overrides = {}) {
    return { name: PLAYER_NAME, level: 5, ...overrides };
}

function makeAction(overrides = {}) {
    return {
        name: 'Mage Armor',
        spell: { range: 'Touch', duration: '8 hours', ...overrides.spell },
        automation: { type: 'mage_armor', ...overrides.automation },
    };
}

function emptyBuffsOnRead() {
    // fresh [] per read — the handler splices the returned array in place
    runtimeState.getRuntimeValue.mockImplementation(() => []);
}

// ─── handle (picker face) ───

describe('mageArmorHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        rangeValidation.rangeToFeet.mockReturnValue(0);
    });

    it('returns the target-selection popup with the row range/duration passed through verbatim, excluding the caster, attackerPos null off-map', async () => {
        combatData.getCombatContext.mockReturnValue({
            creatures: [
                { name: 'Ally1', type: 'player' },
                { name: PLAYER_NAME, type: 'player' },
                { name: 'Enemy1', type: 'npc' },
            ],
        });
        rangeValidation.rangeToFeet.mockReturnValue(60);

        const result = await handle(
            makeAction({ spell: { range: '60 feet', duration: '1 hour' } }),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
        );

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'mage_armor_target_selection',
                name: 'Mage Armor',
                creatureTargets: ['Ally1', 'Enemy1'],
                range: '60 feet',
                rangeFt: 60,
                duration: '1 hour',
                attackerPos: null,
            },
        });
        expect(combatData.getCombatContext).toHaveBeenCalledWith(CAMPAIGN_NAME);
        expect(rangeValidation.rangeToFeet).toHaveBeenCalledWith('60 feet');
    });

    // Class A #1086 → S98/#1163 (the retired `|| '8 hours'` tail fabricated the
    // duration for exactly these rows): a duration-less row refuses LOUD with
    // the honest popup and ZERO writes — no fabricated duration on the picker,
    // no log row (post-spend site: a "Nothing spent." row would be a false
    // claim, #1119/#1157/#1163 doctrine).
    it.each([
        { label: 'empty spell object', action: { name: 'Mage Armor', spell: {} } },
        { label: 'absent spell object', action: { name: 'Mage Armor', automation: { type: 'mage_armor' } } },
    ])('refuses with zero writes when the $label', async ({ action }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Mage Armor',
                description: "Mage Armor refused: the spell row's duration could not be resolved — zero writes.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[mageArmorHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            action.spell,
        );
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    // Class A #1092 (the #1086 duration sibling): a duration-bearing row
    // WITHOUT a range is corrupt-only and refuses loudly (owner adjudication
    // 2026-12-22 — the picker never carries a fabricated 'Touch'). Class C
    // W13-A alignment (owner ruling 2026-12-29): developer data-hole guard —
    // console-only, NO mage_armor_refused row (the 'range_missing' machine
    // token retired with the row).
    it('refuses with zero writes when a duration-bearing row carries no range', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(
            { name: 'Mage Armor', spell: { duration: '1 hour' } },
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
        );

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Mage Armor',
                description: "Mage Armor refused: the spell row's range could not be resolved. Nothing spent.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[mageArmorHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):',
            { duration: '1 hour' },
        );
        // W13-A (refusalLog.js:7-8): a corrupt spell row is NOT a rules
        // refusal row — console-only, NO mage_armor_refused row (owner
        // ruling 2026-12-29; the 'range_missing' machine token retired with
        // the row).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it('includes attackerPos when mapName is provided', async () => {
        combatData.getCombatContext.mockReturnValue({
            creatures: [{ name: 'Ally1', type: 'player' }],
        });
        targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: { x: 1, y: 2 } });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, MAP_NAME);

        expect(result.payload.attackerPos).toEqual({ x: 1, y: 2 });
        expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(
            CAMPAIGN_NAME,
            MAP_NAME,
            PLAYER_NAME,
        );
    });

    it('returns an honest automation_info popup when no combat context', async () => {
        combatData.getCombatContext.mockReturnValue(null);

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Mage Armor',
                description: 'No combat context found. Cannot apply Mage Armor.',
            },
        });
    });

});

// ─── applyMageArmor (confirm face) ───

describe('mageArmorHandler.applyMageArmor', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns null with zero side effects when targets is empty, null, or not an array', async () => {
        for (const targets of [[], null, 'Ally1']) {
            expect(
                await applyMageArmor(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, targets),
            ).toBeNull();
        }

        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    // Class A #1086 (the apply face): refuses LOUD with ZERO writes when the
    // spell row carries no duration — the fabrication never launders into the
    // buff row + clock, and the post-spend "Nothing spent." log row is absent.
    it('refuses with zero writes when the spell row carries no duration', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await applyMageArmor({ name: 'Mage Armor' }, makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

        expect(result.payload.description).toBe("Mage Armor refused: the spell row's duration could not be resolved — zero writes.");
        expect(errSpy).toHaveBeenCalledWith(
            '[mageArmorHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            undefined,
        );
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it('happy path: stamps the exact buff, arms the exact owner-law clock (4800 + until:rest), logs the exact row, returns the exact popup', async () => {
        emptyBuffsOnRead();

        const result = await applyMageArmor(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Mage Armor',
                description: '1 target(s) received Mage Armor from Mage Armor. Base AC becomes 13 + Dexterity modifier.',
            },
        });
        // The stamped buff row (exact shape; a single-element write also proves
        // the read-merge against the target's existing buffs happened).
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            [MAGE_ARMOR_STAMP],
            CAMPAIGN_NAME,
        );
        // SP-074 D3: ONE addExpiration clock in the same pass as the stamp —
        // '8 hours' ⇒ 8×600 = 4800 rounds + until:'rest' ladder class.
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: PLAYER_NAME,
            targetName: 'Ally1',
            effects: [{ type: 'remove_active_buff', buffName: 'Mage Armor' }],
            campaignName: CAMPAIGN_NAME,
            rounds: 4800,
            until: 'rest',
        });
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
            type: 'ability_use',
            characterName: PLAYER_NAME,
            abilityName: 'Mage Armor',
            description: `${PLAYER_NAME} cast Mage Armor on Ally1. Target's base AC becomes 13 + Dexterity modifier.`,
        });
    });

    it.each([
        { label: 'every target already wears it', targets: ['Ally1'], worn: ['Ally1'], stamped: [] },
        { label: 'a mixed list stamps only the fresh target', targets: ['Ally1', 'Ally2'], worn: ['Ally1'], stamped: ['Ally2'] },
    ])('skip-if-exists: $label', async ({ targets, worn, stamped }) => {
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'activeBuffs') return worn.includes(name) ? [MAGE_ARMOR_STAMP] : [];
            return [];
        });

        const result = await applyMageArmor(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, targets);

        expect(result.payload.description).toContain(`${targets.length} target(s)`);
        // The already-worn target gets NO buff write and NO second clock;
        // every fresh target is stamped exactly.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(stamped.length);
        for (const name of stamped) {
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                name, 'activeBuffs', [MAGE_ARMOR_STAMP], CAMPAIGN_NAME,
            );
            expect(expirations.addExpiration).toHaveBeenCalledWith(
                expect.objectContaining({ targetName: name }),
            );
        }
        expect(expirations.addExpiration).toHaveBeenCalledTimes(stamped.length);
    });

    it('replaces null or non-array activeBuffs reads with a clean [stamp] array', async () => {
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'activeBuffs') {
                return name === 'Ally1' ? null : 'not-an-array';
            }
            return null;
        });

        await applyMageArmor(
            makeAction(),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
            ['Ally1', 'Ally2'],
        );

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            [MAGE_ARMOR_STAMP],
            CAMPAIGN_NAME,
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally2',
            'activeBuffs',
            [MAGE_ARMOR_STAMP],
            CAMPAIGN_NAME,
        );
        // One log row per target — the loop logs every stamped target.
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
    });

    it('spell duration flows to the armed row: ≥1min ⇒ parser finite+ladder class / sub-minute ⇒ finite no-marker / unparseable ⇒ NO clock (designed-immortal)', async () => {
        emptyBuffsOnRead();

        // Passthrough proof: a non-default spell duration reaches the clock —
        // the handler delegates to the parser instead of hardcoding '8 hours'.
        await applyMageArmor(makeAction({ spell: { duration: '10 minutes' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);
        expect(expirations.addExpiration.mock.calls[0][0].rounds).toBe(100);
        expect(expirations.addExpiration.mock.calls[0][0].until).toBe('combat');

        // Sub-minute "N rounds" stays a FINITE no-marker clock (owner law).
        await applyMageArmor(makeAction({ spell: { duration: '2 rounds' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally2']);
        expect(expirations.addExpiration.mock.calls[1][0].rounds).toBe(2);
        expect(expirations.addExpiration.mock.calls[1][0].until).toBeNull();

        // Unparseable ⇒ NO clock armed (designed-immortal dead-hold ruling):
        // no hold entry is written at all; the buff itself still lands.
        await applyMageArmor(makeAction({ spell: { duration: 'special' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally3']);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(2);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Ally3', 'activeBuffs', [expect.objectContaining({ name: 'Mage Armor', duration: 'special' })], CAMPAIGN_NAME);
    });
});

// ─── S73 clock-replace-on-stamp (fixpass #1139 — owner ruling 2026-12-22 #4→(a)) ───
// The skip-if-exists lingering-clock hazard: the buff is consumed EARLY (manual
// removal) and its clock entry rides on in the caster's store; a re-cast would
// arm a SECOND clock and the older one matures first — stripping the fresh buff
// at its older seam. The fix: drop the (buff, target) entry BEFORE arming.
// Scoped to (targetName, buffName): sibling-target + foreign-buff clocks
// survive byte-identical; no lingering entry ⇒ zero-write no-op.
describe('mageArmorHandler S73 clock-replace-on-stamp', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('re-grant after early consumption: the lingering (buff, target) clock is dropped BEFORE the fresh arm — ONE live clock, sibling-target + foreign-buff clocks survive byte-identical, fresh buff keeps FULL duration', async () => {
        // Early-consumed state: the buff row is GONE (manual removal), but the
        // first cast's clock still rides the caster's pendingExpirations.
        const OLD_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Mage Armor' }], appliedRound: 1, expiryRounds: 4800, until: 'rest', expireOnCreatureName: null };
        const SIBLING_CLOCK = { target: 'Ally2', effects: [{ type: 'remove_active_buff', buffName: 'Mage Armor' }], appliedRound: 2, expiryRounds: 4800, until: 'rest', expireOnCreatureName: null };
        const FOREIGN_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Bless' }], appliedRound: 1, expiryRounds: 100, until: 'combat', expireOnCreatureName: null };
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations' && name === PLAYER_NAME) return [OLD_CLOCK, SIBLING_CLOCK, FOREIGN_CLOCK];
            return []; // fresh grant — the buff was consumed early
        });

        await applyMageArmor(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

        // The drop leg: OLD_CLOCK gone (same buff + same target); the sibling
        // target's live clock and the foreign buff-name clock survive
        // byte-identical in ONE kept-list write on the caster store.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            PLAYER_NAME, 'pendingExpirations', [SIBLING_CLOCK, FOREIGN_CLOCK], CAMPAIGN_NAME);
        // The fresh arm: exactly ONE addExpiration carrying the FULL duration
        // (owner law: '8 hours' ⇒ 4800 rounds + 'rest' ladder class).
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: PLAYER_NAME,
            targetName: 'Ally1',
            effects: [{ type: 'remove_active_buff', buffName: 'Mage Armor' }],
            campaignName: CAMPAIGN_NAME,
            rounds: 4800,
            until: 'rest',
        });
        // The fresh buff row still lands with its full duration text.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', [MAGE_ARMOR_STAMP], CAMPAIGN_NAME);
    });

    it('no lingering entry ⇒ the drop leg is a zero-write no-op and the arm proceeds (idempotent)', async () => {
        for (const stored of [[], null, undefined]) {
            vi.clearAllMocks();
            runtimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'pendingExpirations' && name === PLAYER_NAME) return stored;
                return [];
            });

            await applyMageArmor(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                PLAYER_NAME, 'pendingExpirations', expect.any(Array), CAMPAIGN_NAME);
            expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        }
    });
});