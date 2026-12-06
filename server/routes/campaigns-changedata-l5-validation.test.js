import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    characterChangeData: new Map(),
    publish: vi.fn(),
    saveFile: vi.fn(),
    debouncedSave: vi.fn(),
    markDirty: vi.fn(),
}));

import { characterChangeData, publish, markDirty } from '../utils/changeData.js';
import campaignsChangedata from './campaigns-changedata.js';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsChangedata);
    return app;
}

const VALID_ENFORCEMENT = { mode: 'on', turnLock: true, actionEconomy: true };
// Canonical persisted shape for the flag set in `overrides` — every accepted
// enforcement write stores the FULL 11-key blob (subset-clobber fix, backlog
// 2026-10-25): absent keys default to mode 'off' / sub-flag false.
const ALL_FLAGS = ['mode', 'turnLock', 'actionEconomy', 'movementBudget', 'tokenMoving',
    'autoEncounters', 'autoRewards', 'zones', 'lineOfSight', 'opportunityAttacks', 'serverDice'];
const canonical = (overrides = {}) => Object.fromEntries(
    ALL_FLAGS.map(f => [f, overrides[f] ?? (f === 'mode' ? 'off' : false)]),
);
const VALID_TURN_STATE = {
    Rakan: { actionsUsed: 1, bonusActionsUsed: 0, reactionsUsed: 0, movementUsedFeet: 10, hasMoved: true, turnActive: true },
};

beforeEach(() => {
    vi.mocked(markDirty).mockClear();
    vi.mocked(publish).mockClear();
    characterChangeData.set('test-campaign', {});
});

describe('L5-001 change-data validation chokepoint', () => {
    describe('pass-through guarantee (L1–4)', () => {
        it('unregistered keys write exactly as before', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/combatSummary')
                .send({ value: { round: 2, activeCreatureName: 'Rakan' } });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').combatSummary.round).toBe(2);
        });

        it('mode-off sub-flag staging from a LAN origin is a stored no-op (master-switch law 2026-12-06)', async () => {
            // Pre-law this lane was 400-GM-only because a pre-seeded true could
            // ride into the GM's next engage. The canonicalizer now zeroes EVERY
            // sub-flag under mode:'off', so an off+true blob carries NO state:
            // canonical(new) === canonical(current) — authority passes and the
            // persisted blob is fully-off. Staging is unrepresentable, not gated.
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .set('Host', '10.0.0.5')
                .send({ value: { mode: 'off', turnLock: true, autoRewards: true } });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').enforcement)
                .toEqual(canonical()); // every sub-flag false on disk
        });

        it('canonical-equal subset no-op re-post from a LAN origin stays 200 AND persists the full canonical blob', async () => {
            // The one open LAN lane: an honest SSE-heal echo of the current state.
            // Canonical comparison is over the full flag set, so key order and
            // partial shapes of the SAME state are no-ops too. The subset-clobber
            // fix (backlog 2026-10-25): the no-op now RE-WRITES the canonical full
            // blob instead of the raw subset — persisted shape is always 11 keys.
            const app = createTestApp();
            characterChangeData.get('test-campaign').enforcement = { mode: 'off', turnLock: false };
            const res = await request(app)
                .post('/api/campaigns/test-campaign/enforcement')
                .set('Host', '10.0.0.5')
                .send({ value: { turnLock: false, mode: 'off' } });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').enforcement).toEqual(canonical());
        });

        it('localhost master-off writes also store fully-off — stale true sub-flags never survive (2026-12-06)', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .send({ value: { mode: 'off', turnLock: true, autoRewards: true } });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').enforcement)
                .toEqual(canonical());
        });
    });

    // Enforcement-master ENGAGE gate (mirrors the aiConfig engage-guard): a write
    // that turns enforcement ON is itself an act of authority. Pre-fix, a LAN
    // client could engage table-wide turn-lock from a curl while disengaged (200),
    // then only the localhost GM tab could un-ring it (400) — the grief window.
    describe('enforcement engage gate (engaging counts as authority)', () => {
        it('ENGAGE from a non-localhost origin ⇒ 400, enforcement stays OFF on disk', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .set('Host', '10.0.0.5')
                .send({ value: VALID_ENFORCEMENT });
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/localhost \(the GM\)/);
            expect(characterChangeData.get('test-campaign').enforcement).toBeUndefined();
            expect(publish).toHaveBeenCalledWith(
                'denied-test-campaign-enforcement',
                expect.objectContaining({ key: 'enforcement' }),
                'test-campaign',
            );
        });

        it('localhost (GM) ENGAGE ⇒ 200 — the Admin-panel lane is unchanged', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .send({ value: VALID_ENFORCEMENT });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').enforcement)
                .toEqual(canonical({ mode: 'on', turnLock: true, actionEconomy: true }));
        });

        it('non-localhost cannot even stage sub-flags once engaged (existing gate preserved)', async () => {
            const app = createTestApp();
            characterChangeData.get('test-campaign').enforcement = VALID_ENFORCEMENT;
            const res = await request(app)
                .post('/api/campaigns/test-campaign/enforcement')
                .set('Host', '10.0.0.5')
                .send({ value: { mode: 'off' } });
            expect(res.status).toBe(400);
            expect(characterChangeData.get('test-campaign').enforcement.mode).toBe('on');
        });

        it('ENGAGE from LAN stays refused; a mode-off staging blob is a zero-state no-op (2026-12-06 law)', async () => {
            // The 2026-10-25 law ("every enforcement write that CHANGES the blob
            // is GM-only") stands — but under the master-switch law a mode:'off'
            // blob carrying stale true sub-flags no longer CHANGES anything: it
            // canonicalizes to the same all-false state, so it is the open
            // no-op lane and stores fully-off, never a staged flag.
            const app = createTestApp();
            const engage = await request(app)
                .post('/api/campaigns/test-campaign/enforcement')
                .set('Host', '10.0.0.5')
                .send({ value: VALID_ENFORCEMENT });
            expect(engage.status).toBe(400);
            expect(characterChangeData.get('test-campaign').enforcement).toBeUndefined();
            const staging = await request(app)
                .post('/api/campaigns/test-campaign/enforcement')
                .set('Host', '10.0.0.5')
                .send({ value: { mode: 'off', autoRewards: true } });
            expect(staging.status).toBe(200);
            expect(characterChangeData.get('test-campaign').enforcement)
                .toEqual(canonical()); // autoRewards zeroed by the canonicalizer
        });
    });

    describe('enforcement shape', () => {
        it('rejects unknown flags', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .send({ value: { mode: 'on', cheatMode: true } });
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/unknown enforcement flag/);
            expect(characterChangeData.get('test-campaign').enforcement).toBeUndefined();
        });

        it('rejects invalid mode', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .send({ value: { mode: 'yes' } });
            expect(res.status).toBe(400);
        });

        it('rejects non-boolean flags', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .send({ value: { mode: 'on', turnLock: 'true' } });
            expect(res.status).toBe(400);
        });
    });

    // Backlog 2026-10-25: accepted enforcement writes persist the canonical
    // FULL blob (mode + all 10 sub-flags, absent keys defaulted) — a valid
    // key-subset used to REPLACE the stored 11-key blob with its 1-key shape.
    describe('enforcement canonicalization (subset-clobber fix)', () => {
        it('canonical-equal subset from localhost persists ALL 11 canonical keys', async () => {
            const app = createTestApp();
            const res = await request(app)
                .post('/api/campaigns/test-campaign/enforcement')
                .send({ value: { mode: 'off' } });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').enforcement).toEqual(canonical());
            expect(Object.keys(characterChangeData.get('test-campaign').enforcement)).toHaveLength(11);
            // The SSE broadcast carries the same canonical truth the store holds.
            expect(publish).toHaveBeenCalledWith(
                'change-test-campaign-enforcement', canonical(), 'test-campaign',
            );
        });

        it('non-canonical subset is applied AND persisted as the full 11-key shape', async () => {
            // mode:'on' arm — sub-flags persist exactly as written (absent ⇒
            // false). The master-switch law only zeroes flags under mode:'off'.
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .send({ value: { turnLock: true, mode: 'on' } });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').enforcement).toEqual(canonical({ mode: 'on', turnLock: true }));
        });

        it('master-switch law: mode:"off" with ALL sub-flags true stores every sub-flag false', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .send({ value: canonical({ mode: 'off', turnLock: true, actionEconomy: true, movementBudget: true, lineOfSight: true, zones: true, opportunityAttacks: true, serverDice: true, tokenMoving: true, autoEncounters: true, autoRewards: true }) });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').enforcement).toEqual(canonical());
            // The SSE echo carries the same fully-off truth the store holds.
            expect(publish).toHaveBeenCalledWith(
                'change-test-campaign-enforcement', canonical(), 'test-campaign',
            );
        });

        it('canonical-equal subset no-op from any origin never clobbers a stored full blob', async () => {
            const app = createTestApp();
            characterChangeData.get('test-campaign').enforcement = canonical();
            const res = await request(app)
                .post('/api/campaigns/test-campaign/enforcement')
                .set('Host', '100.92.171.80')
                .send({ value: { mode: 'off' } });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').enforcement).toEqual(canonical());
        });

        it('master-off subset disengage zeroes every flag into the full shape', async () => {
            const app = createTestApp();
            characterChangeData.get('test-campaign').enforcement = canonical({ mode: 'on', turnLock: true, zones: true });
            const res = await request(app)
                .post('/api/campaigns/test-campaign/enforcement')
                .send({ value: { mode: 'off' } });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').enforcement).toEqual(canonical());
        });
    });

    describe('turnState shape + sanity caps', () => {
        it('accepts a well-formed economy', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/turnState')
                .send({ value: VALID_TURN_STATE });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').turnState.Rakan.movementUsedFeet).toBe(10);
        });

        it('rejects negative budget counters', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/turnState')
                .send({ value: { Goblin: { ...VALID_TURN_STATE.Rakan, actionsUsed: -1 } } });
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/actionsUsed/);
        });

        it('rejects fabricated over-cap budgets', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/turnState')
                .send({ value: { Goblin: { ...VALID_TURN_STATE.Rakan, actionsUsed: 7 } } });
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/sanity cap/);
        });

        it('rejects garbage entries', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/turnState')
                .send({ value: { Goblin: 'whatever' } });
            expect(res.status).toBe(400);
        });
    });

    describe('localhost (GM) authority while enforcement is ON', () => {
        beforeEach(() => {
            characterChangeData.get('test-campaign').enforcement = VALID_ENFORCEMENT;
        });

        it('non-localhost anonymous write ⇒ 400 + denied SSE event', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .set('Host', '10.0.0.5')
                .send({ value: { mode: 'off' } });
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/localhost \(the GM\)/);
            expect(characterChangeData.get('test-campaign').enforcement.mode).toBe('on'); // unchanged
            expect(publish).toHaveBeenCalledWith(
                'denied-test-campaign-enforcement',
                expect.objectContaining({ key: 'enforcement' }),
                'test-campaign',
            );
        });

        it('non-localhost with any client id header ⇒ still denied (no delegable referee)', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .set('Host', '10.0.0.5')
                .set('X-Client-Id', 'cid-ref-1')
                .send({ value: { mode: 'off' } });
            expect(res.status).toBe(400);
            expect(characterChangeData.get('test-campaign').enforcement.mode).toBe('on'); // unchanged
        });

        it('localhost retains authority to disengage enforcement', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/enforcement')
                .send({ value: { mode: 'off' } });
            expect(res.status).toBe(200);
            // Subset disengage is canonicalized: engage-era flags zero out and
            // the FULL 11-key blob lands (no 1-key clobber, backlog 2026-10-25).
            expect(characterChangeData.get('test-campaign').enforcement).toEqual(canonical());
        });
    });

    describe('aiConfig (Phase 3 §9, D3 privacy contract)', () => {
        const LOCAL = { endpoint: 'http://localhost:11434', model: 'llama3.1:8b', mode: 'suggest' };

        function proxyApp() {
            const app = createTestApp();
            app.set('trust proxy', true);
            return app;
        }

        it('null ⇒ allowed (AI unset = today)', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/aiConfig')
                .send({ value: null });
            expect(res.status).toBe(200);
        });

        it('local endpoint + known mode ⇒ accepted from localhost', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/aiConfig')
                .send({ value: LOCAL });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').aiConfig.mode).toBe('suggest');
        });

        it('REMOTE endpoint ⇒ 400 — campaign/world data must never leave the machine', async () => {
            for (const mode of ['suggest', 'autopilot']) {
                const res = await request(createTestApp())
                    .post('/api/campaigns/test-campaign/aiConfig')
                    .send({ value: { ...LOCAL, mode, endpoint: 'https://api.openai.com' } });
                expect(res.status).toBe(400);
                expect(res.body.reason || JSON.stringify(res.body)).toMatch(/LOCAL/i);
            }
        });

        it('unknown mode / bad temperature / missing model ⇒ 400', async () => {
            const bad = [
                { ...LOCAL, mode: 'yolo' },
                { ...LOCAL, temperature: 9 },
                { endpoint: 'http://localhost:11434', mode: 'suggest' },
                { ...LOCAL, provider: 'claude' },
            ];
            for (const value of bad) {
                const res = await request(createTestApp())
                    .post('/api/campaigns/test-campaign/aiConfig')
                    .send({ value });
                expect(res.status).toBe(400);
            }
        });

        // Strict-keys refusal (backlog 2026-10-31 AR): unknown top-level keys
        // are refused by name; known-field writes keep merging/saving as before.
        it('unknown top-level key ⇒ 400 naming it, stored config untouched', async () => {
            characterChangeData.get('test-campaign').aiConfig = LOCAL;
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/aiConfig')
                .send({ value: { ...LOCAL, futureTuning: 42 } });
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/futureTuning/);
            expect(characterChangeData.get('test-campaign').aiConfig).toEqual(LOCAL);
        });

        it('known-field write still saves (temperature override round-trips)', async () => {
            characterChangeData.get('test-campaign').aiConfig = LOCAL;
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/aiConfig')
                .send({ value: { ...LOCAL, temperature: 0.5 } });
            expect(res.status).toBe(200);
            expect(characterChangeData.get('test-campaign').aiConfig.temperature).toBe(0.5);
        });

        it('ENGAGING the AI from a non-localhost anonymous client ⇒ 400 (a write that turns AI on is an act of authority)', async () => {
            const res = await request(proxyApp())
                .post('/api/campaigns/test-campaign/aiConfig')
                .set('Host', '203.0.113.7')
                .send({ value: LOCAL });
            expect(res.status).toBe(400);
        });

        it('engaged aiConfig change from a non-localhost client ⇒ denied even with a client id header', async () => {
            characterChangeData.get('test-campaign').aiConfig = LOCAL;
            const res = await request(proxyApp())
                .post('/api/campaigns/test-campaign/aiConfig')
                .set('Host', '203.0.113.7')
                .set('X-Client-Id', 'ref-1')
                .send({ value: { ...LOCAL, mode: 'autopilot' } });
            expect(res.status).toBe(400);
            expect(characterChangeData.get('test-campaign').aiConfig.mode).toBe('suggest'); // unchanged
        });
    });
});

// H1 hardening (§17): monster-side economy property scan at the chokepoint.
describe('H1 monster-economy shape validation (§17)', () => {
    const monster = (props) => request(createTestApp())
        .post('/api/campaigns/test-campaign/Goblin%201')
        .send({ value: props });

    it('accepts honest legendary/recharge state (byte pass-through)', async () => {
        const res = await monster({
            activeConditions: ['prone'],
            monsterLegendaryUses: { max: 3, used: 1 },
            _legendaryUses_usedRound: { round: 2, activeCreature: 'Rakan' },
            monsterLegendaryActionCooldowns: { scorching_sands: { round: 2, usedBefore: 0 } },
            monsterRecharge: { 'Fire Breath': { recharged: false, threshold: 5 } },
        });
        expect(res.status).toBe(200);
        expect(characterChangeData.get('test-campaign')['Goblin 1'].monsterLegendaryUses.used).toBe(1);
    });

    it('refuses legendary used > max — a client cannot self-forgery past exhaustion', async () => {
        const res = await monster({ monsterLegendaryUses: { max: 3, used: 4 } });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/exceeds max/);
    });

    it('refuses negative/fractional legendary spends', async () => {
        expect((await monster({ monsterLegendaryUses: { max: 3, used: -1 } })).status).toBe(400);
        expect((await monster({ monsterLegendaryUses: { max: 3, used: 1.5 } })).status).toBe(400);
    });

    it('refuses recharge thresholds outside the authored d6 range 1..6', async () => {
        expect((await monster({ monsterRecharge: { 'Breath': { recharged: false, threshold: 9 } } })).status).toBe(400);
        expect((await monster({ monsterRecharge: { 'Breath': { recharged: 'yes' } } })).status).toBe(400);
    });

    it('accepts authored low thresholds (1 and 3 exist in monsters.json)', async () => {
        const res = await monster({ monsterRecharge: { 'Breath': { recharged: true, threshold: 1 } } });
        expect(res.status).toBe(200);
    });

    it('null-cleared economy state stays legal (regain/clear seams)', async () => {
        const res = await monster({
            monsterLegendaryUses: null,
            _legendaryUses_usedRound: null,
            monsterLegendaryActionCooldowns: null,
            monsterRecharge: null,
        });
        expect(res.status).toBe(200);
    });

    it('stores without economy props are untouched by the scan', async () => {
        const res = await monster({ activeConditions: ['stunned'], hitPoints: 7 });
        expect(res.status).toBe(200);
    });
});

// P4-a (§10.1): session orchestration truth at the chokepoint.
describe('P4-a sessionState validation (§10.1)', () => {
    const post = (value) => request(createTestApp())
        .post('/api/campaigns/test-campaign/sessionState')
        .send({ value });

    it('accepts the four authored phases, then null clears to unset', async () => {
        for (const phase of ['exploration', 'encounter', 'travel', 'roleplay']) {
            expect((await post({ phase, changedBy: 'referee console' })).status).toBe(200);
        }
        expect(characterChangeData.get('test-campaign').sessionState.phase).toBe('roleplay');
        // Unset write ⇒ null lands (readSessionPhase defaults to exploration).
        expect((await post(null)).status).toBe(200);
        expect(characterChangeData.get('test-campaign').sessionState).toBeNull();
    });

    it('refuses an unknown phase — the enum is the contract', async () => {
        const res = await post({ phase: 'murderhobo-carnival' });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/phase must be one of/);
    });

    it('refuses non-object shapes and junk timestamps', async () => {
        expect((await post('encounter')).status).toBe(400);
        expect((await post({ phase: 'encounter', changedAt: 'soon' })).status).toBe(400);
    });

    it('accepts an active-session name (string or null) and refuses junk (log memory stamp, 2026-11-21)', async () => {
        expect((await post({ phase: 'exploration', name: 'Session 3 — The Long Dark' })).status).toBe(200);
        expect(characterChangeData.get('test-campaign').sessionState.name).toBe('Session 3 — The Long Dark');
        expect((await post({ phase: 'exploration', name: null })).status).toBe(200);
        expect(characterChangeData.get('test-campaign').sessionState.name).toBeNull();
        const junk = await post({ phase: 'exploration', name: 42 });
        expect(junk.status).toBe(400);
        expect(junk.body.error).toMatch(/name must be a string or null/);
    });
});

// P4-b (§10.2): auto-encounters rides the enforcement flag set.
describe('P4-b enforcement.autoEncounters flag (§10.2)', () => {
    const post = (enforcement) => request(createTestApp())
        .post('/api/campaigns/test-campaign/enforcement')
        .send({ value: enforcement });

    it('accepts autoEncounters with the same honesty contract as the other flags', async () => {
        const good = await post({ mode: 'off', autoEncounters: true });
        expect(good.status).toBe(200);
        // Master-switch law (2026-12-06): accepted, but the stored blob is
        // fully-off — a mode:'off' write can never stage an armed auto-encounter.
        expect(characterChangeData.get('test-campaign').enforcement)
            .toEqual(canonical());
        const junk = await post({ mode: 'on', autoEncounters: 'sure' });
        expect(junk.status).toBe(400);
    });
});

// P4-c (§10.3): auto-rewards rides the enforcement flag set.
describe('P4-c enforcement.autoRewards flag (§10.3)', () => {
    it('accepts autoRewards; refuses junk', async () => {
        const post = (enforcement) => request(createTestApp())
            .post('/api/campaigns/test-campaign/enforcement')
            .send({ value: enforcement });
        expect((await post({ mode: 'off', autoRewards: true })).status).toBe(200);
        expect(characterChangeData.get('test-campaign').enforcement)
            .toEqual(canonical()); // master-switch law zeroes the stale true
        expect((await post({ mode: 'on', autoRewards: 'free xp' })).status).toBe(400);
    });
});

// P4-d (§10.4): server-validator denials are PERSISTENT audit, not just
// an SSE moment — the audit ledger must be able to show refusals later.
// GC improve 2026-11-10: refusals log their OWN type 'write_rejected' so
// the gameplay-lane 'enforcement_denied' filter stays rules-only.
describe('P4-d denial persistence (§10.4)', () => {
    // The debounced server flush must never touch the real campaign log from
    // a test process — evict the cache key when done (flush loops cache keys).
    let realLog;
    beforeEach(async () => {
        const { logCache } = await import('./log.js');
        realLog = logCache.get('test-campaign');
    });
    afterEach(async () => {
        const { logCache } = await import('./log.js');
        if (realLog) logCache.set('test-campaign', realLog); else logCache.delete('test-campaign');
    });

    it('a refused write lands in the campaign log as a write_rejected server-validator row', async () => {
        const { logCache } = await import('./log.js');
        logCache.set('test-campaign', []);
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/sessionState')
            .send({ value: { phase: 'chaos-mode' } });
        expect(res.status).toBe(400);
        const entry = (logCache.get('test-campaign') || []).find(e => e.origin === 'server-validator');
        expect(entry).toBeTruthy();
        expect(entry).toMatchObject({ type: 'write_rejected', key: 'sessionState' });
        expect(entry.description).toContain('phase must be one of');
        // Split law: never the gameplay type again, and the SSE/400 lanes stay.
        expect(entry.type).not.toBe('enforcement_denied');
        expect(res.body).toEqual({ error: expect.stringContaining('phase must be one of') });
    });

    it('an accepted write does NOT log a denial', async () => {
        const { logCache } = await import('./log.js');
        logCache.set('test-campaign', []);
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/sessionState')
            .send({ value: { phase: 'encounter' } });
        expect(res.status).toBe(200);
        expect((logCache.get('test-campaign') || []).some(e => e.origin === 'server-validator')).toBe(false);
    });
});

// bug-write-rejected-audit-missing-on-patch-lane: the scoped PATCH lane pays
// the SAME validateRuntimeWrite chokepoint (on merged truth) as the wildcard
// POST, so its refusal branch must leave the identical audit trail — denied-*
// SSE moment + persistent write_rejected ledger row — never console-only.
describe('P4-d denial persistence — scoped PATCH lane (§10.4)', () => {
    // Same logCache evict ritual as the POST suite above: the debounced
    // server flush must never touch the real campaign log from a test.
    let realLog;
    beforeEach(async () => {
        const { logCache } = await import('./log.js');
        realLog = logCache.get('test-campaign');
    });
    afterEach(async () => {
        const { logCache } = await import('./log.js');
        if (realLog) logCache.set('test-campaign', realLog); else logCache.delete('test-campaign');
    });

    it('a refused PATCH (live repro payload) broadcasts denied-* SSE AND logs a write_rejected row, merged truth never stored', async () => {
        const { logCache } = await import('./log.js');
        logCache.set('test-campaign', []);
        const app = createTestApp();
        characterChangeData.get('test-campaign').FeyRanger = { hitPoints: 20 };
        const res = await request(app)
            .patch('/api/campaigns/test-campaign/FeyRanger')
            .send({ value: { activeConditions: [{ key: 'poisoned', name: 'Poisoned' }] } });
        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: expect.stringContaining('must contain only condition-key strings') });
        // The refused merge never reaches the store — prior truth stands.
        expect(characterChangeData.get('test-campaign').FeyRanger).toEqual({ hitPoints: 20 });
        expect(publish).toHaveBeenCalledWith(
            'denied-test-campaign-FeyRanger',
            expect.objectContaining({ key: 'FeyRanger', reason: expect.stringContaining('condition-key strings') }),
            'test-campaign',
        );
        const entry = (logCache.get('test-campaign') || []).find(e => e.origin === 'server-validator');
        expect(entry).toBeTruthy();
        expect(entry).toMatchObject({ type: 'write_rejected', key: 'FeyRanger' });
        expect(entry.description).toContain('Server rejected write to FeyRanger');
        // Split law preserved: never the gameplay type, and no change-* echo.
        expect(entry.type).not.toBe('enforcement_denied');
        expect(publish).not.toHaveBeenCalledWith(
            'change-test-campaign-FeyRanger', expect.anything(), 'test-campaign',
        );
    });

    it('PATCH denial audit payload is byte-identical to the POST lane (400 body + row fields)', async () => {
        const { logCache } = await import('./log.js');
        logCache.set('test-campaign', []);
        const app = createTestApp();
        characterChangeData.get('test-campaign').sessionState = { phase: 'exploration' };
        const res = await request(app)
            .patch('/api/campaigns/test-campaign/sessionState')
            .send({ value: { phase: 'chaos-mode' } });
        expect(res.status).toBe(400);
        const entry = (logCache.get('test-campaign') || []).find(e => e.origin === 'server-validator');
        expect(entry).toMatchObject({
            type: 'write_rejected',
            origin: 'server-validator',
            key: 'sessionState',
            reason: res.body.error,
        });
        expect(entry.description).toBe(`Server rejected write to sessionState: ${res.body.error}`);
        expect(characterChangeData.get('test-campaign').sessionState.phase).toBe('exploration');
    });

    it('an accepted PATCH does NOT log a denial (happy lane stays silent)', async () => {
        const { logCache } = await import('./log.js');
        logCache.set('test-campaign', []);
        const app = createTestApp();
        characterChangeData.get('test-campaign').sessionState = { phase: 'exploration' };
        const res = await request(app)
            .patch('/api/campaigns/test-campaign/sessionState')
            .send({ value: { phase: 'encounter' } });
        expect(res.status).toBe(200);
        expect((logCache.get('test-campaign') || []).some(e => e.origin === 'server-validator')).toBe(false);
        expect(characterChangeData.get('test-campaign').sessionState.phase).toBe('encounter');
    });
});

// §18 D1/D2: reaction caps and companion links at the chokepoint.
describe('D1/D2 turnState extensions (§18)', () => {
    const post = (entry) => request(createTestApp())
        .post('/api/campaigns/test-campaign/turnState')
        .send({ value: { Rakan: { ...VALID_TURN_STATE.Rakan, ...entry } } });

    it('accepts feature-granted reaction caps and companion ownership', async () => {
        expect((await post({ reactionCap: 2 })).status).toBe(200);
        expect((await post({ companionOf: 'FeyRanger' })).status).toBe(200);
        expect((await post({ reactionCap: 3, reactionsUsed: 3, companionOf: 'FeyRanger' })).status).toBe(200); // D1: 3 legit at cap 3
    });

    it('refuses unlimited caps and junk ownership', async () => {
        expect((await post({ reactionCap: 7 })).status).toBe(400);
        expect((await post({ reactionCap: 'infinite' })).status).toBe(400);
        expect((await post({ companionOf: 42 })).status).toBe(400);
        expect((await post({ companionOf: '   ' })).status).toBe(400);
    });
});

// bug-player-clients-can-hijack-initiative: turn-admin truth is GM-owned
// (engaged ALWAYS — there is no campaign state in which a read-only client
// legitimately moves the initiative pointer), mirroring the '__map__' lane.
// Server backstop only — honest player tabs never POST these keys (their card
// lanes ride combatSummary target writes; the client UI strips the controls).
describe('turn-admin GM authority (initiative hijack gate)', () => {
    const post = (key, value) => request(createTestApp())
        .post(`/api/campaigns/test-campaign/${key}`)
        .send({ value });
    const postFromLan = (key, value) => post(key, value).set('Host', '10.0.0.5');

    beforeEach(() => {
        characterChangeData.get('test-campaign').activeCreatureName = 'Alice';
        characterChangeData.get('test-campaign').lastAppliedTurnStartCreature = '1:Alice';
    });

    it('LAN client cannot move the turn: activeCreatureName ⇒ 400, prior truth stands', async () => {
        const res = await postFromLan('activeCreatureName', 'Bob');
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/localhost \(the GM\)/);
        expect(characterChangeData.get('test-campaign').activeCreatureName).toBe('Alice');
        expect(publish).toHaveBeenCalledWith(
            'denied-test-campaign-activeCreatureName',
            expect.objectContaining({ key: 'activeCreatureName' }),
            'test-campaign',
        );
    });

    it('LAN client cannot forge the turn-start stamp: lastAppliedTurnStartCreature ⇒ 400', async () => {
        const res = await postFromLan('lastAppliedTurnStartCreature', '2:Bob');
        expect(res.status).toBe(400);
        expect(characterChangeData.get('test-campaign').lastAppliedTurnStartCreature).toBe('1:Alice');
    });

    it('authority is unconditional — no enforcement flag needed to refuse a hijack', async () => {
        // enforcement stays OFF (default): the __map__-style engaged=true gate
        // still bites, unlike the enforcement-scoped authority lane above.
        expect(characterChangeData.get('test-campaign').enforcement).toBeUndefined();
        expect((await postFromLan('activeCreatureName', 'Mallory')).status).toBe(400);
    });

    it('localhost GM keeps full turn authority (both keys, byte pass-through)', async () => {
        expect((await post('activeCreatureName', 'Bob')).status).toBe(200);
        expect(characterChangeData.get('test-campaign').activeCreatureName).toBe('Bob');
        expect((await post('lastAppliedTurnStartCreature', '1:Bob')).status).toBe(200);
        expect(characterChangeData.get('test-campaign').lastAppliedTurnStartCreature).toBe('1:Bob');
    });

    it('combatSummary stays open to LAN clients (target-select lane) — unregistered key byte pass-through', async () => {
        const res = await postFromLan('combatSummary', { round: 1, creatures: [{ name: 'Alice', targetName: 'Goblin' }] });
        expect(res.status).toBe(200);
        expect(characterChangeData.get('test-campaign').combatSummary.creatures[0].targetName).toBe('Goblin');
    });
});
