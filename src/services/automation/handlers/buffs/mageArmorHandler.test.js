// @maintained-by-ai 2026-12-11
// Handler-contract lane for SP-074 Mage Armor (registry key mage_armor in
// automation/index.js; applyMageArmor is live via the useSimpleSpellHandlers
// direct import). Pins the exact popup payloads of handle() and the exact
// activeBuffs stamp / addExpiration armed-row args / log rows of
// applyMageArmor(). Eligibility gate lives in spellGates.mageArmor lane;
// donning-strip in mageArmorService lane; AC math in rules-armorClass lane;
// the queue SEMANTICS of the derived clock class (4800/'rest' maturity
// boundary + class×seam drain matrix) are canonically owned by
// rules/effects/expirationQueue.test.js, addExpiration.test.js and
// concentrationBackstopDrainMatrix.test.js — deliberately not asserted here
// (same scope split as longstriderHandler.test.js).
// DURATION POLICY (AGENTS.md no-timers, owner law restated 2026-11-29): the
// disk authors '8 hours' BOTH rulesets ⇒ FINITE 8×600 = 4800 rounds at
// 1 round = 6 seconds, carrying the universal elapsed-time ladder class
// until:'rest' (lane C: ≥1h <24h — a short or long rest drains it, an
// initiative roll never does). Spell-duration passthrough: ≥1min ⇒ parser
// finite + ladder class; sub-minute "N rounds" ⇒ finite, no marker;
// unparseable ⇒ NO clock armed (designed-immortal, honest path — the dead
// hold entry is never written; the buff stands until manual removal).
// Class A #1086 (owner adjudication 2026-12-22 — the #1062-fu3 pinned
// contract is RETIRED): the handler NEVER authors a duration — the disk row
// is the sole author. A missing/empty/non-string row duration REFUSES loudly
// (console.error + refusal row + popup, ZERO writes) at BOTH faces; the
// former "defaults to 8 hours when spell is missing" fabrication pin is
// flipped to refusal.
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

// ─── handle ───

describe('mageArmorHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        rangeValidation.rangeToFeet.mockReturnValue(0);
    });

    it('returns target selection popup excluding the caster, with attackerPos null off-map', async () => {
        combatData.getCombatContext.mockReturnValue({
            creatures: [
                { name: 'Ally1', type: 'player' },
                { name: PLAYER_NAME, type: 'player' },
                { name: 'Enemy1', type: 'npc' },
            ],
        });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'mage_armor_target_selection',
                name: 'Mage Armor',
                creatureTargets: ['Ally1', 'Enemy1'],
                range: 'Touch',
                rangeFt: 0,
                duration: '8 hours',
                attackerPos: null,
            },
        });
        expect(combatData.getCombatContext).toHaveBeenCalledWith(CAMPAIGN_NAME);
        expect(rangeValidation.rangeToFeet).toHaveBeenCalledWith('Touch');
    });

    it('passes custom range/duration through verbatim (healthy disk row)', async () => {
        combatData.getCombatContext.mockReturnValue({
            creatures: [{ name: 'Ally1', type: 'player' }],
        });

        rangeValidation.rangeToFeet.mockReturnValueOnce(60);
        const custom = await handle(
            makeAction({ spell: { range: '60 feet', duration: '1 hour' } }),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
        );
        expect(custom.payload.range).toBe('60 feet');
        expect(custom.payload.rangeFt).toBe(60);
        expect(custom.payload.duration).toBe('1 hour');
    });

    // Class A #1086 → S98/#1163 (FLIPPED pin — the retired `|| '8 hours'` tail
    // fabricated the duration for exactly these rows): a duration-less row
    // refuses LOUD with the honest popup (NO spend claim — POST-spend site:
    // the W13=A "Nothing spent." row would be a FALSE claim,
    // #1119/#1157/#1163 doctrine); the picker never carries a fabricated
    // duration. Strongest form: addEntry NOT called.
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
        // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
        // guard writes NOTHING (cast log AND refusal log both absent).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    // Class A #1092 (S16 — FLIPPED pin, the #1086 duration sibling): the
    // retired `|| 'Touch'` tail fabricated the range for exactly this row;
    // owner adjudication 2026-12-22: a duration-bearing row WITHOUT a range is
    // corrupt-only and REFUSES loudly (console.error + refusal row + popup,
    // ZERO writes) — the picker never carries a fabricated 'Touch'.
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
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
            automationType: 'mage_armor_refused',
            reason: 'range_missing',
        }));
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

    it('returns automation_info popup when no combat context', async () => {
        combatData.getCombatContext.mockReturnValue(null);

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('No combat context found');
        expect(result.payload.description).toContain('Mage Armor');
    });

});

// ─── applyMageArmor ───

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

    // Class A #1086 → S98/#1163 (the #1062 idiom — the apply face refuses LOUD
    // with ZERO writes when the spell row carries no duration; the retired
    // `|| '8 hours'` tail launders the fabrication into the buff row + clock).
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
        // Post-spend site (the confirm lane pays BEFORE applyFn): the false
        // "Nothing spent." W13=A row is GONE — ZERO log rows (cast log AND
        // refusal log both absent).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it('stamps the exact mage_armor buff on the target and returns exact info popup', async () => {
        emptyBuffsOnRead();

        const result = await applyMageArmor(
            makeAction(),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
            ['Ally1'],
        );

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Mage Armor',
                description: '1 target(s) received Mage Armor from Mage Armor. Base AC becomes 13 + Dexterity modifier.',
            },
        });
        expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            CAMPAIGN_NAME,
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            [MAGE_ARMOR_STAMP],
            CAMPAIGN_NAME,
        );
    });

    it('target already wearing Mage Armor: no activeBuffs write, no expiration clock, popup still returned', async () => {
        runtimeState.getRuntimeValue.mockReturnValue([MAGE_ARMOR_STAMP]);

        const result = await applyMageArmor(
            makeAction(),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
            ['Ally1'],
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('1 target(s)');
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('skips targets that already have Mage Armor mid-mixed-list (no buff write, no clock for them)', async () => {
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'activeBuffs') {
                if (name === 'Ally1') return [MAGE_ARMOR_STAMP];
                return [];
            }
            return null;
        });

        const result = await applyMageArmor(
            makeAction(),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
            ['Ally1', 'Ally2'],
        );

        expect(result.payload.description).toContain('2 target(s)');
        // Loop reaches every target: the fresh one is stamped exactly.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally2',
            'activeBuffs',
            [MAGE_ARMOR_STAMP],
            CAMPAIGN_NAME,
        );
        // The already-worn target registers NO second clock in the same pass.
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith(
            expect.objectContaining({ targetName: 'Ally2' }),
        );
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
    });

    it('SP-074 D3: registers ONE owner-law addExpiration clock (4800 + until:rest — 8 hours × 600 rounds/hour at 1 round = 6 s, ≥24h? no: 8 h ⇒ ladder class rest) per stamped target', async () => {
        emptyBuffsOnRead();

        await applyMageArmor(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: PLAYER_NAME,
            targetName: 'Ally1',
            effects: [{ type: 'remove_active_buff', buffName: 'Mage Armor' }],
            campaignName: CAMPAIGN_NAME,
            rounds: 4800,
            until: 'rest',
        });
    });

    it('spell duration flows to the armed row: ≥1min ⇒ parser finite+ladder class / sub-minute ⇒ finite no-marker / unparseable ⇒ NO clock (designed-immortal)', async () => {
        emptyBuffsOnRead();

        // Passthrough proof: a non-default spell duration reaches the clock —
        // the exact 100/'combat' encoding is zoneDurationClock.test.js's pin;
        // here it proves the handler delegates instead of hardcoding '8 hours'.
        await applyMageArmor(makeAction({ spell: { duration: '10 minutes' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);
        expect(expirations.addExpiration.mock.calls[0][0].rounds).toBe(100);
        expect(expirations.addExpiration.mock.calls[0][0].until).toBe('combat');

        // Sub-minute "N rounds" stays a FINITE no-marker clock (owner law).
        await applyMageArmor(makeAction({ spell: { duration: '2 rounds' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally2']);
        expect(expirations.addExpiration.mock.calls[1][0].rounds).toBe(2);
        expect(expirations.addExpiration.mock.calls[1][0].until).toBeNull();

        // Unparseable ⇒ NO clock armed (designed-immortal dead-hold ruling,
        // backlog :367 / fixpass#30): the former rounds:undefined pin wrote
        // addExpiration's DEAD never-maturing Infinity hold (store pollution)
        // — the no-arm shape writes NOTHING. The buff itself still lands.
        await applyMageArmor(makeAction({ spell: { duration: 'special' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally3']);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(2);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Ally3', 'activeBuffs', [expect.objectContaining({ name: 'Mage Armor', duration: 'special' })], CAMPAIGN_NAME);
    });

    it('posts an exact ability_use log entry for each target', async () => {
        emptyBuffsOnRead();

        await applyMageArmor(
            makeAction(),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
            ['Ally1', 'Ally2'],
        );

        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
            type: 'ability_use',
            characterName: PLAYER_NAME,
            abilityName: 'Mage Armor',
            description: `${PLAYER_NAME} cast Mage Armor on Ally1. Target's base AC becomes 13 + Dexterity modifier.`,
        });
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
            type: 'ability_use',
            characterName: PLAYER_NAME,
            abilityName: 'Mage Armor',
            description: `${PLAYER_NAME} cast Mage Armor on Ally2. Target's base AC becomes 13 + Dexterity modifier.`,
        });
    });
});

// ─── S73 clock-replace-on-stamp (fixpass #1139 — owner ruling 2026-12-22 #4→(a)) ───
// The skip-if-exists lingering-clock hazard: the buff is consumed EARLY (manual
// removal — the deathWard 0-HP intercept twin) and its clock entry rides on in
// the caster's store; a re-cast arms a SECOND clock and the older one matures
// first — stripping the fresh buff at its older seam. The fix: drop the
// (buff, target) entry BEFORE arming (the foresight re-grant-hygiene shape,
// extended to the skip-if-exists lanes). Ruling pins: re-grant after early
// consumption → exactly ONE live clock for the buff; the fresh buff keeps its
// FULL duration; foreign clock entries (other buff names) AND sibling-target
// clocks of the SAME buff survive byte-identical; no lingering entry ⇒
// zero-write no-op (idempotent — the #1105 remove_active_buff-leg trace).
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
        // target's live clock (same buff, DIFFERENT target — not stale) and
        // the foreign buff-name clock survive byte-identical in ONE kept-list
        // write on the caster store.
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
