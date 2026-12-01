// @maintained-by-ai 2026-11-29
/**
 * MA-0048 lane: frightful_presence_immunity_grant expiration type ONLY —
 * the FP ladder clock's grant leg. NB-1 (lane B, 2026-11-29): the leg no
 * longer writes the te inline clockless ("te stands until admin clear" was
 * an ACCIDENTAL class-5 hold for a DAY-SCALE authored immunity — an
 * AGENTS.md Duration-policy violation). It now ROUTES through the single
 * canonical emitter, frightfulPresenceService.grantFrightfulPresenceImmunity:
 * immunity te (24_hours / 14400 / until:'longRest') + ONE pendingExpirations
 * clock carrying the DAY-SCALE until:'longRest' marker + the #1368(c) re-grant
 * dedup + the granted log. The mid-expiry nested-addExpiration race the old
 * inline comment avoided is fixed by the reload-merge writers
 * (expirationQueue mergeAfterDispatch) — the drain-leg regression below feeds
 * a maturing FP ladder clock through the REAL queue and proves the
 * just-armed immunity clock SURVIVES the outer stale-snapshot rewrite AND
 * drains at NO seam except a long rest.
 *
 * Pins below keep the #1207 guard: this lane NEVER touches activeConditions
 * (the grant side stays te+queue+log only).
 *
 * Owned elsewhere — do not duplicate here:
 *   - FP te/frightened strip + clock wiring on the same expiry list:
 *     hooks/combat/saveProcessing.frightful-presence.test.js (track FP),
 *     services/rules/features/frightfulPresenceService.test.js (turn-END
 *     consumer + the emitter's exact te/clock/log bytes)
 *   - registerTargetEffect merge semantics themselves: targetEffectDefinitions.test.js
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
import { entryDrainsAtSweepSeam, expireForCreature } from './expirationQueue.js';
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
// The service's canonical immunity te (frightfulPresenceService.js
// :145-149 — duration/rounds/until bytes).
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
    it('expiry routes the grant through the single canonical emitter: immunity te + ONE until:longRest clock + granted log; foreign te and conditions untouched', () => {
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
    });

    it('re-fire while the immunity te is live is DEDUPED (no duplicate te, clock, or log) — #1368(c) posture replaces the old unconditional-write pin', () => {
        clearExpirationEffects([GRANT], TARGET, DRACOLICH, CAMPAIGN);
        // Second fire (e.g. a twin clock's grant leg): the service's live-te
        // guard skips ALL writes — #1368(c): the te write dedup paired with
        // append-on-write addExpiration meant twins stacked duplicate clocks
        // + duplicate granted logs. The fix#40-era unconditional two-fire pin
        // was retired WITH that defect; dedup is the strongest form.
        clearExpirationEffects([GRANT], TARGET, DRACOLICH, CAMPAIGN);

        expect(runtimeStore['campaign.targetEffects']).toEqual([IMMUNITY_TE]);
        expect(immunityQueue()).toHaveLength(1);
        expect(logs).toEqual([GRANT_LOG]);
        expect(writes).toEqual(['campaign.targetEffects', `${DRACOLICH}.pendingExpirations`]);
    });

    it('DRAIN MATRIX: the granted immunity clock survives newCombat + shortRest and never ticks early; it drains ONLY at the longRest seam (AGENTS.md day-scale class)', async () => {
        clearExpirationEffects([GRANT], TARGET, DRACOLICH, CAMPAIGN);
        const entry = immunityQueue()[0];

        // Class ladder (expirationQueue SWEEP_CLASS_SEAMS, fix#40): day-scale
        // ⇒ long rest ONLY. An initiative roll or a short rest must NEVER
        // drain it; nor may a round tick before its 14,400 count matures.
        expect(entryDrainsAtSweepSeam(entry, 'newCombat')).toBe(false);
        expect(entryDrainsAtSweepSeam(entry, 'shortRest')).toBe(false);
        expect(entryDrainsAtSweepSeam(entry, 'longRest')).toBe(true);

        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(expireForCreature(DRACOLICH, 9999, CAMPAIGN)).toBe(false);
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
        expect(immunityQueue()).toHaveLength(1); // still armed — never ticked, never swept
    });

    it('RACE REGRESSION: a maturing FP ladder clock drains its legs AND the immunity clock its grant leg arms mid-dispatch SURVIVES the queue rewrite (reload-merge, mergeAfterDispatch)', () => {
        // The exact ladder entry trackFrightfulPresence arms
        // (saveProcessing.frightful-presence.test.js:149-157 bytes): FINITE
        // 10 rounds + until:combat, three legs ending in the immunity grant.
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
});
