// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// L5-003 §8.4 — opportunity-attack trigger engine tests.
// Lane: trigger predicate + per-defender reaction consumption. Defender-detection internals are
// OWNED HERE — consumer hooks (usePlayerDragging/useSelectMove/useItemDragging) mock this module
// and pin only their own commit payloads; sheet resolution lives in
// CharReactions.opportunityAttack.test.jsx; te registry display lives in EffectAdder /
// ConditionEffectBadges tests.
// Constant-cite: MELEE_REACH_FEET (5 ft) and OPPORTUNITY_ATTACK bytes are owned by
// baseCombatActions.test.js #985 — cited here, never re-pinned. The `reachFeet` param is
// default-only (no production caller overrides), so no override leg is authored.
// Reach edge math (from the cited 5 ft default): 1 cell of separation is the inside edge
// (5 <= 5), 2 cells is the just-outside edge (10 > 5) — both legs exercised, hand-derived
// once, PLUS the Chebyshev-vs-Manhattan diagonal leg (a corner-adjacent defender stepped
// away diagonally stays at 5 ft — pins the metric, not just the axis edges).
// Coverage map: away-triggers · within/never-in-reach(it.each) · Chebyshev diagonal ·
// NPC-mover(adjacent NPC never provokes) · player↔player legacy split · enforcement-off
// (it.each, fast-path read census) · cell guards(it.each) · enforced-charge +
// actionEconomy-off(it.each, exact bytes) · spent-reaction(exact bytes, no joined
// advisory) · cannot_make_opportunity_attacks(it.each incl. default reason — the
// W-COND-OA #33 defender-side key) + mover-side no_opportunity_attacks non-block(the
// split's core: the Disengage family self-row never blocks the holder's own trigger) ·
// noOpportunityAttacks boolean-field block(owner ruling 4.7c — the rider-lane
// defender-side denial enforces beside the registry key) + block-predicate negatives
// (one it.each: false-field / other-creature rider / other-creature te) · multi-defender
// loop + joined toast · join phrasing(3-name / mixed-denials) · pendingOAs arm seam
// (marker shape + merge/evict owned by pendingOpportunityAttacks.test.js) · betrayal
// ally-list flip. Trimmed 2026-11-28: all-denied leg (its no-join branch is pinned by
// the spent-reaction test, per-defender denial popups by mixed-faces) and the
// marker-preservation leg (spread-clone merge is owned by pendingOpportunityAttacks.test.js)
// as cross-covered. Trimmed 2026-12-24: economy-off joined-advisory leg (the spend-note
// toggle is pinned byte-exact by the enforced-trigger it.each, the plural join by the
// two-/three-defender tests — the cross-product exercises no new branch); single
// blocked-defender no-marker leg (the multi-defender marker test already excludes the
// blocked defender from the keys, and the sibling pins the empty-arm zero-write); the
// three block-predicate negatives and the marker-arm economy on/off legs each
// consolidated into one it.each.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    // Pending-marker arm (pendingOpportunityAttacks.js, reached via the
    // trigger seam): writers must exist on the mock even where a leg never
    // calls them — vitest throws on property access of an undefined export.
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));
vi.mock('./chargeEconomy.js', () => ({
    chargeSlot: vi.fn(() => true),
}));
vi.mock('../ui/logService.js', () => ({
    addEntry: vi.fn(async () => ({})),
}));

import { findOpportunityDefenders, onTokenMoveLanded } from './opportunityTrigger.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { chargeSlot } from './chargeEconomy.js';
import { addEntry } from '../ui/logService.js';

const ON = { mode: 'on', opportunityAttacks: true, actionEconomy: true };

const ADV_SPENT = "Goblin 1 reacts — Hero left their reach. Reaction spent; Resolve the Opportunity Attack on Goblin 1's sheet.";
const ADV_ADVISORY = "Goblin 1 reacts — Hero left their reach. Resolve the Opportunity Attack on Goblin 1's sheet.";

function mapWith(over = {}) {
    return {
        players: [{ name: 'Hero', gridX: 4, gridY: 4 }],
        placedItems: [{ name: 'Goblin 1', gridX: 5, gridY: 4, type: 'npc' }],
        ...over,
    };
}

function mockCampaignStore(enforcement = ON, targetEffects = []) {
    getRuntimeValue.mockImplementation((store, key) => {
        if (store === 'campaign' && key === 'enforcement') return enforcement;
        if (store === 'campaign' && key === 'targetEffects') return targetEffects;
        return null;
    });
}

const loggedEntries = () => addEntry.mock.calls.map(c => c[1]);

beforeEach(() => {
    vi.clearAllMocks();
    // Explicit falsy defaults so keyed mockImplementations from earlier tests never leak.
    getRuntimeValue.mockReturnValue(null);
    chargeSlot.mockReturnValue(true);
});

describe('findOpportunityDefenders (pure)', () => {
    it('player moving away across the reach edge ⇒ exactly the adjacent NPC reacts', () => {
        const defenders = findOpportunityDefenders({
            mapData: mapWith(),
            moverName: 'Hero',
            moverIsPlayer: true,
            fromCell: { gridX: 4, gridY: 4 }, // 1 cell (5 ft) from Goblin 1 — inside edge
            toCell: { gridX: 7, gridY: 4 }, // 2 cells (10 ft) — just outside edge
        });
        expect(defenders.map(d => d.name)).toEqual(['Goblin 1']);
    });

    it.each([
        ['stays within reach after the move', { gridX: 4, gridY: 4 }, { gridX: 4, gridY: 5 }],
        ['starts already outside reach', { gridX: 7, gridY: 4 }, { gridX: 9, gridY: 4 }],
    ])('%s ⇒ never provokes', (_desc, fromCell, toCell) => {
        const defenders = findOpportunityDefenders({
            mapData: mapWith(),
            moverName: 'Hero',
            moverIsPlayer: true,
            fromCell,
            toCell,
        });
        expect(defenders).toEqual([]);
    });

    it('reach is Chebyshev, not Manhattan — a diagonally stepped-away corner defender stays at 5 ft and never provokes', () => {
        const mapData = {
            players: [{ name: 'Hero', gridX: 4, gridY: 4 }],
            placedItems: [{ name: 'Goblin 1', gridX: 5, gridY: 4, type: 'npc' }],
        };
        const defenders = findOpportunityDefenders({
            mapData,
            moverName: 'Hero',
            moverIsPlayer: true,
            fromCell: { gridX: 4, gridY: 4 },
            toCell: { gridX: 6, gridY: 5 }, // diagonal step: the corner stays 1 Chebyshev cell (5 ft) away — a Manhattan metric would wrongly call 10 ft and trigger
        });
        expect(defenders).toEqual([]);
    });

    it('NPC mover retreating from a player ⇒ exactly that player reacts; adjacent NPCs never provoke', () => {
        const mapData = {
            players: [{ name: 'Hero', gridX: 4, gridY: 4 }],
            placedItems: [
                { name: 'Goblin 1', gridX: 5, gridY: 4 }, // the mover
                { name: 'Goblin 2', gridX: 6, gridY: 4 }, // in-reach-at-from, outside-at-to — must not appear
            ],
        };
        const defenders = findOpportunityDefenders({
            mapData,
            moverName: 'Goblin 1',
            moverIsPlayer: false,
            fromCell: { gridX: 5, gridY: 4 },
            toCell: { gridX: 8, gridY: 4 },
        });
        expect(defenders.map(d => d.name)).toEqual(['Hero']);
    });

    it('player-type tokens in placedItems never provoke a player mover', () => {
        const mapData = {
            players: [{ name: 'Hero', gridX: 4, gridY: 4 }],
            placedItems: [
                { name: 'Ally', gridX: 5, gridY: 4, type: 'player' }, // same-side; geometrically would provoke
                { name: 'Goblin 2', gridX: 3, gridY: 4, type: 'npc' },
            ],
        };
        const defenders = findOpportunityDefenders({
            mapData,
            moverName: 'Hero',
            moverIsPlayer: true,
            fromCell: { gridX: 4, gridY: 4 },
            toCell: { gridX: 10, gridY: 4 },
        });
        expect(defenders.map(d => d.name)).toEqual(['Goblin 2']);
    });
});

describe('onTokenMoveLanded', () => {
    const base = {
        campaignName: 'test-campaign',
        moverName: 'Hero',
        moverIsPlayer: true,
        fromCell: { gridX: 4, gridY: 4 },
        toCell: { gridX: 7, gridY: 4 },
        mapData: mapWith(),
    };

    it.each([
        ['enforcement unset', null],
        ['enforcement mode off', { mode: 'off', opportunityAttacks: true, actionEconomy: true }],
        ['opportunityAttacks flag off', { mode: 'on', opportunityAttacks: false, actionEconomy: true }],
    ])('off-switch — %s ⇒ zero charges, zero logs, and only the enforcement flag is read', async (_desc, enforcement) => {
        mockCampaignStore(enforcement);
        await onTokenMoveLanded(base);
        expect(getRuntimeValue).toHaveBeenCalledTimes(1);
        expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'enforcement');
        expect(chargeSlot).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it.each([
        ['same-cell move (zero distance)', { gridX: 4, gridY: 4 }, { gridX: 4, gridY: 4 }],
        ['fromCell without finite coordinates', { gridX: 'x', gridY: 4 }, { gridX: 7, gridY: 4 }],
        ['missing toCell', { gridX: 4, gridY: 4 }, null],
    ])('guards — %s ⇒ no-op even when enforced', async (_desc, fromCell, toCell) => {
        mockCampaignStore();
        await onTokenMoveLanded({ ...base, fromCell, toCell });
        expect(chargeSlot).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it.each([
        [true, ADV_SPENT],
        [false, ADV_ADVISORY],
    ])('enforced trigger — actionEconomy %s ⇒ exact advisory log + popup; reaction charged only while the economy is live', async (actionEconomy, reason) => {
        mockCampaignStore({ ...ON, actionEconomy });
        const setPopupHtml = vi.fn();
        await onTokenMoveLanded({ ...base, setPopupHtml });
        expect(chargeSlot).toHaveBeenCalledTimes(actionEconomy ? 1 : 0);
        if (actionEconomy) {
            expect(chargeSlot).toHaveBeenCalledWith({ creatureName: 'Goblin 1', bucket: 'reaction', campaignName: 'test-campaign' });
        }
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        // OA advisories request sticky display (backlog 2026-11-03 CN) —
        // the toast waits for an explicit dismiss instead of a 4s timer.
        expect(setPopupHtml).toHaveBeenCalledWith(reason, { sticky: true });
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'enforcement_triggered',
            creature: 'Goblin 1',
            target: 'Hero',
            bucket: 'opportunityAttack',
            source: 'token-move',
            reason,
        });
    });

    it('reaction already spent ⇒ charge attempted once, exact denied log, no triggered advisory', async () => {
        mockCampaignStore();
        chargeSlot.mockReturnValue(false);
        const setPopupHtml = vi.fn();
        await onTokenMoveLanded({ ...base, setPopupHtml });
        expect(chargeSlot).toHaveBeenCalledTimes(1);
        // Denied face rides the same board channel — verbatim log reason.
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith(
            "Goblin 1's reaction is already used — no opportunity attack on Hero.",
            { sticky: true }
        );
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'enforcement_denied',
            creature: 'Goblin 1',
            target: 'Hero',
            bucket: 'reaction',
            rule: 'opportunityAttack',
            source: 'opportunity-attack-trigger',
            reason: "Goblin 1's reaction is already used — no opportunity attack on Hero.",
        });
    });

    it.each([
        ['te carries its own reason', 'Watched by a spell.', 'Watched by a spell.'],
        ['te carries no reason', undefined, 'A condition prevents opportunity attacks.'],
    ])('defender under cannot_make_opportunity_attacks (%s) ⇒ no charge, exact denied log + board advisory', async (_desc, teReason, blockedNote) => {
        mockCampaignStore(ON, [{ target: 'Goblin 1', effect: 'cannot_make_opportunity_attacks', reason: teReason }]);
        const setPopupHtml = vi.fn();
        await onTokenMoveLanded({ ...base, setPopupHtml });
        expect(chargeSlot).not.toHaveBeenCalled();
        // te block (te.reason rides) surfaces on the SAME board channel.
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith(`Hero left Goblin 1's reach — ${blockedNote}`, { sticky: true });
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'enforcement_denied',
            creature: 'Goblin 1',
            target: 'Hero',
            bucket: 'opportunityAttack',
            rule: 'opportunityAttack',
            source: 'token-move',
            reason: `Hero left Goblin 1's reach — ${blockedNote}`,
        });
    });

    // W-COND-OA #33 (owner ruling 2026-12-20 — the te-key SPLIT): the mover-side
    // `no_opportunity_attacks` row (the Disengage family self-row) NEVER blocks
    // the holder's own OA trigger — Disengage governs the disengager's MOVEMENT,
    // not their later OAs. The pre-split overloading denied here (RAW-wrong).
    it('a mover-side no_opportunity_attacks row on the DEFENDER does not block their own trigger (the #33 split)', async () => {
        mockCampaignStore(ON, [{ target: 'Goblin 1', effect: 'no_opportunity_attacks', source: 'Disengage', duration: 'until_start_of_next_turn' }]);
        await onTokenMoveLanded(base);
        expect(chargeSlot).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(loggedEntries()[0].type).toBe('enforcement_triggered');
    });

    // Owner ruling 4.7(c) (2026-12-21): the rider-lane defender-side denial —
    // the `noOpportunityAttacks` boolean field (Open Hand Addle both editions;
    // Improved Brutal Strike Staggering Blow — book-verbatim "can't make
    // Opportunity Attacks") ENFORCES at the block-check beside the registry
    // key. The SAME strict predicate lights the 'No OA' badge (the
    // conditionEffects fold) — display matches enforcement, no lie either way.
    it('a defender carrying a noOpportunityAttacks:true rider row is blocked — no charge, exact denied log + board advisory (4.7c)', async () => {
        mockCampaignStore(ON, [{ target: 'Goblin 1', effect: 'addled', source: 'Open Hand Technique', option: 'Addle', noOpportunityAttacks: true, duration: 'until_start_of_next_turn' }]);
        const setPopupHtml = vi.fn();
        await onTokenMoveLanded({ ...base, setPopupHtml });
        expect(chargeSlot).not.toHaveBeenCalled();
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith("Hero left Goblin 1's reach — A condition prevents opportunity attacks.", { sticky: true });
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'enforcement_denied',
            creature: 'Goblin 1',
            target: 'Hero',
            bucket: 'opportunityAttack',
            rule: 'opportunityAttack',
            source: 'token-move',
            reason: "Hero left Goblin 1's reach — A condition prevents opportunity attacks.",
        });
    });

    // Negative faces of the block predicates (owner ruling 4.7c strictness +
    // target-scoping): none of these may block the defender.
    it.each([
        ['a noOpportunityAttacks:false rider row on the defender', [{ target: 'Goblin 1', effect: 'addled', noOpportunityAttacks: false }]],
        ['a noOpportunityAttacks:true rider row on ANOTHER creature', [{ target: 'Somebody Else', effect: 'addled', noOpportunityAttacks: true }]],
        ['cannot_make_opportunity_attacks on ANOTHER creature', [{ target: 'Somebody Else', effect: 'cannot_make_opportunity_attacks', reason: 'Not them.' }]],
    ])('block-predicate negative — %s ⇒ trigger proceeds unblocked', async (_desc, targetEffects) => {
        mockCampaignStore(ON, targetEffects);
        await onTokenMoveLanded(base);
        expect(chargeSlot).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(loggedEntries()[0].type).toBe('enforcement_triggered');
    });

    it('two adjacent NPCs left behind ⇒ each charged and logged independently, in map order; ONE joined toast names both', async () => {
        mockCampaignStore();
        const setPopupHtml = vi.fn();
        const mapData = {
            players: [{ name: 'Hero', gridX: 4, gridY: 4 }],
            placedItems: [
                { name: 'Goblin 1', gridX: 5, gridY: 4, type: 'npc' },
                { name: 'Ogre', gridX: 4, gridY: 5, type: 'npc' },
            ],
        };
        await onTokenMoveLanded({ ...base, mapData, setPopupHtml });
        expect(chargeSlot.mock.calls.map(c => c[0].creatureName)).toEqual(['Goblin 1', 'Ogre']);
        expect(loggedEntries().map(e => e.reason)).toEqual([
            ADV_SPENT,
            "Ogre reacts — Hero left their reach. Reaction spent; Resolve the Opportunity Attack on Ogre's sheet.",
        ]);
        // Multi-defender join (backlog 2026-11-09): the single .map-toast node
        // used to show only the LAST defender's copy — now one sticky advisory
        // names EVERY triggering defender.
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith(
            "Goblin 1 and Ogre react — Hero left their reach. Reaction spent; Resolve the Opportunity Attack on their sheets.",
            { sticky: true }
        );
    });

    // Join-phrasing legs for the multi-defender advisory (trigger-log rows
    // stay per-defender singular verbatim — pinned above and in #11).
    describe('multi-defender joined advisory (backlog 2026-11-09)', () => {
        const npc = (name, gridX, gridY) => ({ name, gridX, gridY, type: 'npc' });
        const threeDefenderMap = {
            players: [{ name: 'Hero', gridX: 4, gridY: 4 }],
            placedItems: [
                npc('Goblin 1', 5, 4),
                npc('Ogre', 4, 5),
                npc('Bugbear', 3, 4),
            ],
        };

        it('three defenders ⇒ "A, B and C react" join, one toast, no Oxford comma', async () => {
            mockCampaignStore();
            const setPopupHtml = vi.fn();
            await onTokenMoveLanded({ ...base, mapData: threeDefenderMap, setPopupHtml });
            expect(setPopupHtml).toHaveBeenCalledTimes(1);
            expect(setPopupHtml).toHaveBeenCalledWith(
                "Goblin 1, Ogre and Bugbear react — Hero left their reach. Reaction spent; Resolve the Opportunity Attack on their sheets.",
                { sticky: true }
            );
            expect(loggedEntries()).toHaveLength(3); // one row per defender, unchanged
        });

        // The economy-off joined-advisory leg is deliberately NOT re-pinned: the
        // spend-note toggle is byte-exact in the enforced-trigger it.each above and
        // the plural join in the two-/three-defender tests — the cross-product
        // exercises no new branch.

        it('mixed faces ⇒ denials keep their per-defender popup; the FINAL toast names every TRIGGERED defender only', async () => {
            // Goblin 1 blocked (cannot_make_opportunity_attacks) · Ogre spent reaction
            // · Bugbear triggers clean.
            mockCampaignStore(ON, [
                { target: 'Goblin 1', effect: 'cannot_make_opportunity_attacks', reason: 'Watched by a spell.' },
            ]);
            chargeSlot.mockImplementation(({ creatureName }) => creatureName !== 'Ogre');
            const setPopupHtml = vi.fn();
            await onTokenMoveLanded({ ...base, mapData: threeDefenderMap, setPopupHtml });
            // Per-defender denial copies first (existing semantics), then the
            // single joined trigger advisory last.
            expect(setPopupHtml.mock.calls.map(c => c[0])).toEqual([
                "Hero left Goblin 1's reach — Watched by a spell.",
                "Ogre's reaction is already used — no opportunity attack on Hero.",
                "Bugbear reacts — Hero left their reach. Reaction spent; Resolve the Opportunity Attack on Bugbear's sheet.",
            ]);
            expect(setPopupHtml.mock.calls.map(c => c[1]))
                .toEqual([{ sticky: true }, { sticky: true }, { sticky: true }]);
            expect(loggedEntries().map(e => e.type)).toEqual([
                'enforcement_denied',
                'enforcement_denied',
                'enforcement_triggered',
            ]);
        });
        // All-denied (no joined advisory) needs no leg: the spent-reaction test
        // above already pins one denied defender ⇒ exactly one popup, no join;
        // mixed-faces pins per-defender denial popups in multi runs.
    });

    // Pending-resolution markers (bug-monster-oa-resolution-auto-missed-by-
    // melee-range-gate): the trigger parks one `pendingOAs` entry per
    // triggering defender naming the mover — the resolution lanes' proof of
    // trigger-time adjacency. Lifecycle math (clear/prune/evict) is owned by
    // pendingOpportunityAttacks.test.js; this seam pins ONLY the arm write.
    describe('pendingOAs marker arm at the trigger seam', () => {
        const npc = (name, gridX, gridY) => ({ name, gridX, gridY, type: 'npc' });
        const oaWrites = () => setRuntimeValue.mock.calls.filter(c => c[0] === 'campaign' && c[1] === 'pendingOAs');

        // Marker SHAPE {defender, mover, promptId}, merge/preservation and the
        // empty-arm zero-write are owned by pendingOpportunityAttacks.test.js —
        // the seam pins only that the RIGHT defenders/mover flow into the arm.
        it.each([
            ['actionEconomy on', ON],
            ['actionEconomy off (advisory trigger)', { ...ON, actionEconomy: false }],
        ])('triggered defender ⇒ exactly ONE marker write, keyed by the defender, naming the mover (%s)', async (_desc, enforcement) => {
            mockCampaignStore(enforcement);
            await onTokenMoveLanded(base);
            const writes = oaWrites();
            expect(writes).toHaveLength(1);
            expect(writes[0][3]).toBe('test-campaign');
            expect(Object.keys(writes[0][2])).toEqual(['Goblin 1']);
            expect(writes[0][2]['Goblin 1'].mover).toBe('Hero');
        });

        it('spent-reaction denial ⇒ zero marker writes', async () => {
            mockCampaignStore();
            chargeSlot.mockReturnValue(false);
            await onTokenMoveLanded(base);
            expect(oaWrites()).toHaveLength(0);
        });

        it('multi-defender ⇒ one marker per CLEAN defender; a blocked defender is excluded', async () => {
            mockCampaignStore(ON, [
                { target: 'Goblin 1', effect: 'cannot_make_opportunity_attacks', reason: 'Watched by a spell.' },
            ]);
            await onTokenMoveLanded({
                ...base,
                mapData: {
                    players: [{ name: 'Hero', gridX: 4, gridY: 4 }],
                    placedItems: [npc('Goblin 1', 5, 4), npc('Ogre', 4, 5), npc('Bugbear', 3, 4)],
                },
            });
            const writes = oaWrites();
            expect(writes).toHaveLength(1); // single merged bucket write
            const map = writes[0][2];
            expect(Object.keys(map).sort()).toEqual(['Bugbear', 'Ogre']); // blocked Goblin 1 excluded
            expect(map.Ogre.mover).toBe('Hero');
            expect(map.Bugbear.mover).toBe('Hero');
        });
    });
});

// Phase 3.2 betrayal validation (arena-starter §4): an EDITED ally list on the
// mover re-draws hostility immediately — former allies provoke (PvP flips on)
// and listed allies never do, overriding the legacy players-vs-NPC split.
describe('findOpportunityDefenders — betrayal ally-list flip', () => {
    const pvpMap = {
        players: [
            { name: 'Hero', gridX: 4, gridY: 4 },
            { name: 'Mia', gridX: 5, gridY: 4 },
        ],
        placedItems: [{ name: 'Goblin 1', gridX: 6, gridY: 4, type: 'npc' }],
    };

    function editedAllies(list) {
        getRuntimeValue.mockImplementation((store, key) =>
            (key === 'selectedAllies' && store === 'Hero') ? list : null);
    }

    it('defector (self-only list) retreating past a former ally PC ⇒ exactly that PC provokes', () => {
        editedAllies(['Hero']);
        const defenders = findOpportunityDefenders({
            mapData: pvpMap,
            moverName: 'Hero',
            moverIsPlayer: true,
            fromCell: { gridX: 4, gridY: 4 },
            toCell: { gridX: 8, gridY: 4 }, // Goblin 1 sits 2 cells from BOTH cells — never in reach
        });
        expect(defenders.map(d => d.name)).toEqual(['Mia']);
    });

    it('edited list that still includes the adjacent PC ⇒ that ally never provokes', () => {
        editedAllies(['Hero', 'Mia']);
        const defenders = findOpportunityDefenders({
            mapData: pvpMap,
            moverName: 'Hero',
            moverIsPlayer: true,
            fromCell: { gridX: 4, gridY: 4 }, // Mia adjacent; Goblin 1 is 2 cells (out of reach at start)
            toCell: { gridX: 1, gridY: 4 },
        });
        expect(defenders).toEqual([]);
    });
    // Unedited-mover leg needs no re-pin: with `selectedAllies` null (the
    // beforeEach default every describe above runs under), the legacy
    // players-vs-NPC split is already pinned by the pure predicate's
    // NPC-mover and player-token tests.
});
