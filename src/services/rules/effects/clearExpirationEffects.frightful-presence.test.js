// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * MA-0048 lane: frightful_presence_immunity_grant expiration type ONLY —
 * the FP ladder clock's grant leg. NB-1 (lane B, 2026-11-29): the leg no
 * longer writes the te inline clockless; it ROUTES through the single
 * canonical emitter frightfulPresenceService.grantFrightfulPresenceImmunity
 * (delegated via registerExpiryLegHandler to keep the ESM graph acyclic).
 * This file pins the DELEGATION lane itself:
 *   - grant fire ⇒ immunity te (24_hours / 14400 / until:'longRest') + ONE
 *     DAY-SCALE pendingExpirations clock + granted log, with foreign te and
 *     activeConditions untouched (#1207 write budget) and the #1368(c)
 *     re-fire dedup;
 *   - the reload-merge RACE REGRESSION: a clock armed mid-dispatch survives
 *     the caller's stale-snapshot rewrite (expirationQueue mergeAfterDispatch);
 *   - an UNREGISTERED fire is a wiring hole: LOUD throw, never a silent skip.
 *
 * Owned elsewhere — do not duplicate here:
 *   - emitter te/clock/log exact bytes + the seam drain matrix
 *     (entryDrainsAtSweepSeam: newCombat/shortRest false, longRest true) and
 *     emitter-level re-grant dedup:
 *     services/rules/features/frightfulPresenceService.test.js
 *   - finite-clock count maturity held/matured silently for every marker
 *     class: expirationQueue.test.js
 *   - FP te/frightened strip + clock wiring on the same expiry list:
 *     hooks/combat/saveProcessing.frightful-presence.test.js (track FP)
 *
 * Cited by: hooks/combat/saveProcessing.frightful-presence.test.js
 * ("immunity_grant expiry — services/rules/effects/
 * clearExpirationEffects.frightful-presence.test.js").
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const logs = [];
// Every runtime write made during a fire, as `${name}.${key}` — the
// write-budget that makes the grant's blast radius explicit.
const writes = [];

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { writes.push(`${name}.${key}`); runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
    setRuntimeObject: (name, obj) => { writes.push(`${name}.object`); Object.entries(obj).forEach(([k, v]) => { runtimeStore[`${name}.${k}`] = v; }); return Promise.resolve(); },
    // Drain-to-evict mirror: the emptied key is removed (census'd once).
    deleteRuntimeKey: (name, key) => { writes.push(`${name}.${key}`); delete runtimeStore[`${name}.${key}`]; return Promise.resolve(); },
    // Reached by the real expirationQueue module (sweep/scan helpers).
    getAllStoreKeys: () => Object.keys(runtimeStore),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: (_campaign, entry) => { logs.push(entry); return Promise.resolve(); },
}));

// Real addExpiration anchors appliedRound at the current round; keep it
// deterministic.
vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: () => null,
    getCurrentCombatRound: () => 1,
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

import { clearExpirationEffects } from './clearExpirationEffects.js';
import { expireForCreature } from './expirationQueue.js';
// NB-1 delegation: the immunity-grant leg fires the emitter the FP service
// registers at module init (registerExpiryLegHandler) — side-effect load so
// the leg is wired.
import '../features/frightfulPresenceService.js';

const CAMPAIGN = 'test-campaign';
const DRACOLICH = 'Adult Blue Dracolich 1';
const TARGET = 'ElderPaladin';

// NB-1 payload shape: the leg carries NO bytes — the former `immunityEffect`
// byte was an unread duplicate of the service's FP_IMMUNITY_TE constant and
// was deleted with the routing (no dead-shape authoring).
const GRANT = { type: 'frightful_presence_immunity_grant' };
// The service's canonical immunity te (grantFrightfulPresenceImmunity —
// duration/rounds/until bytes).
const IMMUNITY_TE = { target: TARGET, effect: 'frightful_presence_immunity', source: DRACOLICH, duration: '24_hours', rounds: 14400, until: 'longRest' };
const GRANT_LOG = {
    type: 'automation',
    automationType: 'frightful_presence_immunity_granted',
    characterName: TARGET,
    sourceName: DRACOLICH,
    abilityName: 'Frightful Presence',
    description: "ElderPaladin is immune to Adult Blue Dracolich 1's Frightful Presence for the next 24 hours (14400 rounds; a long rest ends it early) — Adult Blue Dracolich 1's Frightful Presence effect ended.",
    timestamp: expect.any(Number),
};

const immunityQueue = () => (runtimeStore[`${DRACOLICH}.pendingExpirations`] || []).filter(e => e.target === TARGET);

beforeEach(() => {
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    logs.length = 0;
    writes.length = 0;
    runtimeStore['campaign.targetEffects'] = [];
});

describe('MA-0048 / NB-1 frightful_presence_immunity_grant expiration type', () => {
    it('grant routes through the canonical emitter — immunity te + ONE until:longRest clock + granted log; foreign te and conditions untouched; re-fire DEDUPES with zero writes', () => {
        // Foreign survivors: the active frightful_presence te (stripped by
        // the clock's other leg, not this one) and another creature's
        // immunity from another source must both survive verbatim.
        const foreignFp = { target: TARGET, effect: 'frightful_presence', source: DRACOLICH };
        const foreignImmunity = { target: 'OtherPaladin', effect: 'frightful_presence_immunity', source: 'Ancient Black Dragon', duration: '24_hours', rounds: 14400, until: 'longRest' };
        runtimeStore['campaign.targetEffects'] = [foreignFp, foreignImmunity];
        runtimeStore[`${TARGET}.activeConditions`] = ['frightened', 'charmed'];

        clearExpirationEffects([GRANT], TARGET, DRACOLICH, CAMPAIGN);

        expect(runtimeStore['campaign.targetEffects']).toEqual([foreignFp, foreignImmunity, IMMUNITY_TE]);
        expect(logs).toEqual([GRANT_LOG]);
        // The DAY-SCALE clock the old inline leg never armed (NB-1 fix):
        // registered on the ATTACKER's store, finite 14400 + until longRest.
        expect(immunityQueue()).toHaveLength(1);
        expect(immunityQueue()[0]).toMatchObject({
            target: TARGET,
            effects: [{ type: 'remove_target_effect', effectKey: 'frightful_presence_immunity', source: DRACOLICH, target: TARGET }],
            appliedRound: 1,
            expiryRounds: 14400,
            until: 'longRest',
        });
        // #1207 guard: the grant writes ONLY the te board + the attacker's
        // queue — activeConditions is never written from this lane.
        expect(writes).toEqual(['campaign.targetEffects', `${DRACOLICH}.pendingExpirations`]);
        expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(['frightened', 'charmed']);

        // #1368(c) re-fire dedup (e.g. a twin clock's grant leg): the
        // emitter's live-te guard skips ALL writes — no duplicate te, clock,
        // or log. The pre-fix unconditional two-fire posture stacked
        // duplicate clocks + granted logs; dedup is the strongest form.
        clearExpirationEffects([GRANT], TARGET, DRACOLICH, CAMPAIGN);
        expect(runtimeStore['campaign.targetEffects']).toEqual([foreignFp, foreignImmunity, IMMUNITY_TE]);
        expect(immunityQueue()).toHaveLength(1);
        expect(logs).toEqual([GRANT_LOG]);
        expect(writes).toEqual(['campaign.targetEffects', `${DRACOLICH}.pendingExpirations`]);
    });

    it('RACE REGRESSION: a maturing FP ladder clock drains its legs AND the immunity clock its grant leg arms mid-dispatch SURVIVES the queue rewrite (reload-merge, mergeAfterDispatch)', () => {
        // The exact ladder entry trackFrightfulPresence arms (bytes pinned in
        // saveProcessing.frightful-presence.test.js): FINITE 10 rounds +
        // until:combat, three legs ending in the immunity grant.
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const ladderEntry = {
            target: TARGET,
            effects: [
                { type: 'remove_target_effect', effectKey: 'frightful_presence', source: DRACOLICH, target: TARGET },
                { type: 'condition', condition: 'frightened' },
                { type: 'frightful_presence_immunity_grant' },
            ],
            appliedRound: 1,
            expiryRounds: 10,
            expireOnCreatureName: null,
            until: 'combat',
        };
        runtimeStore['campaign.targetEffects'] = [
            { target: TARGET, effect: 'frightful_presence', source: DRACOLICH },
        ];
        runtimeStore[`${TARGET}.activeConditions`] = ['frightened'];
        runtimeStore[`${DRACOLICH}.pendingExpirations`] = [ladderEntry];

        // Round 11: the count matures on the REAL consumer. Pre-NB-1 the
        // grant leg's nested addExpiration wrote [original list + immunity
        // clock] and expireForCreature's stale `processed` rewrite silently
        // SQUASHED it — the immunity stood as a clockless class-5 hold.
        expect(expireForCreature(DRACOLICH, 11, CAMPAIGN)).toBe(true);
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();

        // The fired ladder entry is gone; the clock armed INSIDE its dispatch
        // survived the merge.
        const remaining = runtimeStore[`${DRACOLICH}.pendingExpirations`];
        expect(remaining).toHaveLength(1);
        expect(remaining[0]).not.toBe(ladderEntry);
        expect(remaining[0]).toMatchObject({ target: TARGET, expiryRounds: 14400, until: 'longRest' });
        // The fired ladder entry's other legs landed too: FP te stripped,
        // immunity te registered.
        expect(runtimeStore['campaign.targetEffects']).toEqual([IMMUNITY_TE]);
    });

    // LAST in the file: vi.resetModules hands back a FRESH module graph in
    // which frightfulPresenceService never loaded, so the delegated-leg
    // registry is empty. The leg must refuse LOUDLY (clearExpirationEffects
    // design law: "an unregistered fire is a wiring hole: LOUD, never
    // silent") instead of dropping the 24h immunity without a trace.
    it('unregistered fire is LOUD — a wiring hole throws, never a silent skip', async () => {
        vi.resetModules();
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const fresh = await import('./clearExpirationEffects.js');
        expect(() => fresh.clearExpirationEffects([GRANT], TARGET, DRACOLICH, CAMPAIGN)).toThrow(/unregistered/);
        expect(spy).toHaveBeenCalled();
        spy.mockRestore();
    });
});