// Combat narration lane (combat-narration Phase 1, owner decision 2026-12-07) —
// the aiConfig hard gate, the any-origin exception, event validation, honest
// degradation ({ok:false} never stalls the table), and the ephemeral law
// (ZERO log writes — narration is spoken once and stored nowhere).
import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    characterChangeData: new Map(),
    publish: vi.fn(),
}));
// services/ai/index.js pulls storyMemory/recapContext, which read the log
// slice through log.js — the mock must supply every named export the real
// module offers here, or the import boundary throws (campaigns-ai.test.js law).
vi.mock('./log.js', () => ({
    addEntry: vi.fn(() => ({})),
    loadLog: vi.fn(() => []),
    activeSessionName: vi.fn(() => null),
}));

import { characterChangeData } from '../utils/changeData.js';
import { addEntry } from './log.js';
import campaignsAiNarrate from './campaigns-ai-narrate.js';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsAiNarrate);
    return app;
}

const CFG = { endpoint: 'http://localhost:11434', model: 'llama3.1:8b', mode: 'suggest' };
const NARRATE_URL = '/api/campaigns/test-campaign/ai/narrate';

function setStore(aiConfig) {
    characterChangeData.set('test-campaign', { aiConfig });
}

// ollama-dialect answer shape (endpoint carries no /v1 → inferProvider 'ollama').
function stubModel(content) {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ message: { content } }) })));
}

function post(app, body, headers = {}) {
    let test = request(app).post(NARRATE_URL);
    for (const [name, value] of Object.entries(headers)) test = test.set(name, value);
    return test.send(body);
}

beforeEach(() => {
    vi.clearAllMocks();
    characterChangeData.set('test-campaign', {});
});

afterEach(() => vi.unstubAllGlobals());

describe('POST /ai/narrate — the aiConfig hard gate', () => {
    it('unconfigured ⇒ 403, zero provider traffic', async () => {
        const fetchFn = vi.fn();
        vi.stubGlobal('fetch', fetchFn);
        const res = await post(createTestApp(), { event: { type: 'round', round: 1 } });
        expect(res.status).toBe(403);
        expect(fetchFn).not.toHaveBeenCalled();
    });

    it("mode 'off' ⇒ 403 (a player can never summon the model on an AI-off campaign)", async () => {
        setStore({ ...CFG, mode: 'off' });
        const res = await post(createTestApp(), { event: { type: 'round', round: 1 } });
        expect(res.status).toBe(403);
    });
});

describe('POST /ai/narrate — the any-origin exception (owner 2026-12-07)', () => {
    it('non-localhost Host header still gets 200 — narration is a per-client listening choice', async () => {
        setStore(CFG);
        stubModel('Round 2 begins.');
        const res = await post(createTestApp(), { event: { type: 'round', round: 2 } }, { Host: '192.168.0.44:5173' });
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ ok: true, text: 'Round 2 begins.' });
    });

    it('localhost origin behaves identically', async () => {
        setStore(CFG);
        stubModel("The goblin's turn.");
        const res = await post(createTestApp(), { event: { type: 'turn', creatureName: 'Goblin', round: 1 } });
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ ok: true, text: "The goblin's turn." });
    });
});

describe('POST /ai/narrate — event validation', () => {
    beforeEach(() => { setStore(CFG); stubModel('unused'); });

    it('missing body ⇒ 400 naming the valid types', async () => {
        const res = await post(createTestApp(), {});
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('round, turn, damage, healing, spell, deathSave, encounter');
    });

    it('unknown type ⇒ 400', async () => {
        const res = await post(createTestApp(), { event: { type: 'telepathy' } });
        expect(res.status).toBe(400);
    });

    it('damage without targetName/amount ⇒ 400', async () => {
        const res = await post(createTestApp(), { event: { type: 'damage', amount: 7 } });
        expect(res.status).toBe(400);
    });

    it('negative damage amount ⇒ 400', async () => {
        const res = await post(createTestApp(), { event: { type: 'damage', targetName: 'Goblin', amount: -3 } });
        expect(res.status).toBe(400);
    });

    it('oversized name (>120 chars) ⇒ 400 — never silently truncated', async () => {
        const res = await post(createTestApp(), { event: { type: 'turn', creatureName: 'x'.repeat(121), round: 1 } });
        expect(res.status).toBe(400);
    });

    it('deathSave with no outcome signal ⇒ 400', async () => {
        const res = await post(createTestApp(), { event: { type: 'deathSave', creatureName: 'Thorin' } });
        expect(res.status).toBe(400);
    });

    it('encounter with an action outside started/completed ⇒ 400', async () => {
        const res = await post(createTestApp(), { event: { type: 'encounter', action: 'joined' } });
        expect(res.status).toBe(400);
    });

    it('unknown extra fields are dropped while the canonical legs ride the prompt', async () => {
        const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ message: { content: 'The shield drinks the blow.' } }) }));
        vi.stubGlobal('fetch', fetchFn);
        const res = await post(createTestApp(), {
            event: { type: 'damage', targetName: 'ElderPaladin', amount: 0, tempHpAbsorbed: 8, fullyAbsorbed: true, isPlayer: true, injected: 'evil' },
        });
        expect(res.status).toBe(200);
        const sentBody = JSON.parse(fetchFn.mock.calls[0][1].body);
        const userMessage = sentBody.messages.find((m) => m.role === 'user').content;
        expect(userMessage).toContain('absorbed by temporary HP');
        expect(JSON.stringify(sentBody.messages)).not.toContain('evil');
    });
});

describe('POST /ai/narrate — honest degradation', () => {
    it('model down ⇒ 200 {ok:false, code:AI_ERROR} (the client speaks its template)', async () => {
        setStore(CFG);
        vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNREFUSED'); }));
        const res = await post(createTestApp(), { event: { type: 'round', round: 1 } });
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ ok: false, code: 'AI_ERROR' });
    });

    it('empty model content ⇒ AI_ERROR', async () => {
        setStore(CFG);
        stubModel('   ');
        const res = await post(createTestApp(), { event: { type: 'round', round: 1 } });
        expect(res.body).toMatchObject({ ok: false, code: 'AI_ERROR' });
    });

    it('ramble past the 220-char cap ⇒ AI_EMPTY (fail closed to the template, never a truncated line)', async () => {
        setStore(CFG);
        stubModel('word '.repeat(60));
        const res = await post(createTestApp(), { event: { type: 'round', round: 1 } });
        expect(res.body).toMatchObject({ ok: false, code: 'AI_EMPTY' });
    });
});

describe('POST /ai/narrate — the ephemeral law + sanitizing', () => {
    it('sanitizes markdown-wrapped answers and writes ZERO log rows', async () => {
        setStore(CFG);
        stubModel('**The goblin** shrieks as your shield drinks the blow — 7 damage!');
        const res = await post(createTestApp(), {
            event: { type: 'damage', targetName: 'Goblin', amount: 7, sourceName: 'ElderPaladin', threshold: 'bloodied' },
        });
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ ok: true, text: 'The goblin shrieks as your shield drinks the blow — 7 damage!' });
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a turn event carries NO round leg — the prompt never sees a round on a turn (owner listen 2026-12-07)', async () => {
        setStore(CFG);
        const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ message: { content: 'The orc steps forward.' } }) }));
        vi.stubGlobal('fetch', fetchFn);
        // The client's current shape (no round) validates…
        let res = await post(createTestApp(), { event: { type: 'turn', creatureName: 'Goblin' } });
        expect(res.status).toBe(200);
        // …and a round field on an incoming turn event is DROPPED by
        // normalization — it never reaches the model prompt.
        res = await post(createTestApp(), { event: { type: 'turn', creatureName: 'Goblin', round: 2 } });
        expect(res.status).toBe(200);
        const userMessage = JSON.parse(fetchFn.mock.calls.at(-1)[1].body).messages.find((m) => m.role === 'user').content;
        expect(userMessage).toContain('Creature whose turn begins: Goblin');
        expect(userMessage).not.toContain('Round');
    });

    it('every event type reaches the model with its facts (prompt carries the validated fields)', async () => {
        setStore(CFG);
        const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ message: { content: 'A moment of grace.' } }) }));
        vi.stubGlobal('fetch', fetchFn);
        const events = [
            { type: 'round', round: 2 },
            { type: 'turn', creatureName: 'Goblin', round: 2 },
            { type: 'damage', targetName: 'Thorin', amount: 12, threshold: 'dead', currentHp: 0, maxHp: 12 },
            { type: 'damage', targetName: 'ElderPaladin', amount: 0, tempHpAbsorbed: 8, fullyAbsorbed: true, isPlayer: true },
            { type: 'damage', targetName: 'Goblin', amount: 5, tempHpAbsorbed: 3, threshold: 'bloodied' },
            { type: 'healing', targetName: 'Thorin', amount: 5 },
            { type: 'healing', targetName: 'Thorin', amount: 5, temporary: true },
            { type: 'spell', casterName: 'Gandalf', spellName: 'Fire Bolt', targetName: 'Goblin' },
            { type: 'deathSave', creatureName: 'Thorin', success: false, roll: 6 },
            { type: 'deathSave', creatureName: 'Thorin', result: 'stable' },
            { type: 'encounter', action: 'started', encounterName: 'Orc Ambush' },
            { type: 'encounter', action: 'completed' },
        ];
        for (const event of events) {
            const res = await post(createTestApp(), { event });
            expect(res.status).toBe(200);
            expect(res.body.ok).toBe(true);
        }
        expect(fetchFn).toHaveBeenCalledTimes(events.length);
    });
});

// Travel narration lane (travel-narration plan §2) — the travel descriptor
// kinds join the SAME allowlist, validators, and ephemeral law; the prompt
// picks the road-worn chronicler system for them and the combat narrator
// stays byte-identical for combat types.
describe('POST /ai/narrate — the travel family (validation + facts)', () => {
    beforeEach(() => { setStore(CFG); stubModel('The road wears on.'); });

    const userMessageOf = (fetchFn, callIndex = -1) => {
        const sentBody = JSON.parse(fetchFn.mock.calls.at(callIndex)[1].body);
        return {
            user: sentBody.messages.find((m) => m.role === 'user').content,
            system: sentBody.messages.find((m) => m.role === 'system').content,
        };
    };

    it('every travel type reaches the model with its facts', async () => {
        const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ message: { content: 'The road wears on.' } }) }));
        vi.stubGlobal('fetch', fetchFn);
        const events = [
            { type: 'advance', terrain: 'plains' },
            { type: 'advance' },
            { type: 'terrain', terrain: 'forest', fromTerrain: 'plains' },
            { type: 'weather', weather: 'Extreme' },
            { type: 'event', phase: 'accepted', eventType: 'combat', eventTitle: 'Wolves on the Hunt', terrain: 'forest' },
            { type: 'route', routeName: 'High Pass' },
            { type: 'challenge', phase: 'opened', title: 'The Door of Three Minds' },
            { type: 'challenge', phase: 'resolved', title: 'Forage for the Party', outcome: 'success' },
            { type: 'camp', terrain: 'plains', weather: 'Clear' },
            { type: 'arrival', terrain: 'plains' },
        ];
        for (const event of events) {
            const res = await post(createTestApp(), { event });
            expect(res.status).toBe(200);
            expect(res.body.ok).toBe(true);
        }
        expect(fetchFn).toHaveBeenCalledTimes(events.length);
        // Spot-check the facts legs the chronicler receives.
        expect(userMessageOf(fetchFn, 2).user).toContain('New terrain: forest');
        expect(userMessageOf(fetchFn, 2).user).toContain('Previous terrain: plains');
        expect(userMessageOf(fetchFn, 4).user).toContain('travel event accepted');
        expect(userMessageOf(fetchFn, 4).user).toContain('Title: Wolves on the Hunt');
        expect(userMessageOf(fetchFn, 5).user).toContain('Route: High Pass');
        expect(userMessageOf(fetchFn, 7).user).toContain('Outcome: success');
        expect(userMessageOf(fetchFn, 8).user).toContain('Event: camp');
    });

    it('travel events get the road-worn chronicler system; combat keeps the Phase 1 narrator', async () => {
        const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ message: { content: 'x' } }) }));
        vi.stubGlobal('fetch', fetchFn);
        await post(createTestApp(), { event: { type: 'terrain', terrain: 'forest' } });
        expect(userMessageOf(fetchFn).system).toContain('road-worn chronicler');
        expect(userMessageOf(fetchFn).system).toContain('Never mention dice');
        await post(createTestApp(), { event: { type: 'round', round: 1 } });
        expect(userMessageOf(fetchFn).system).toContain('narrator of a D&D combat tracker');
    });

    it('terrain without the new terrain ⇒ 400 (a terrain change says WHAT changed)', async () => {
        const res = await post(createTestApp(), { event: { type: 'terrain' } });
        expect(res.status).toBe(400);
    });

    it('event with a phase outside accepted ⇒ 400 (the trigger phase is retired — bug fix 2027-01-02)', async () => {
        // 'triggered' is the pinned regression face: the client used to narrate
        // the event BEFORE the Accept press; the validator now refuses it.
        const res = await post(createTestApp(), { event: { type: 'event', phase: 'triggered' } });
        expect(res.status).toBe(400);
        const resolved = await post(createTestApp(), { event: { type: 'event', phase: 'resolved' } });
        expect(resolved.status).toBe(400);
    });

    it('challenge with a phase outside opened/resolved ⇒ 400', async () => {
        const res = await post(createTestApp(), { event: { type: 'challenge', phase: 'skipped' } });
        expect(res.status).toBe(400);
    });

    it('challenge with an unknown outcome DROPS the leg (the neutral resolved line speaks)', async () => {
        const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ message: { content: 'x' } }) }));
        vi.stubGlobal('fetch', fetchFn);
        const res = await post(createTestApp(), {
            event: { type: 'challenge', phase: 'resolved', title: 'Forage for the Party', outcome: 'victory' },
        });
        expect(res.status).toBe(200);
        const user = userMessageOf(fetchFn).user;
        expect(user).toContain('journey challenge resolved');
        expect(user).not.toContain('Outcome');
    });

    it('route without routeName ⇒ 400', async () => {
        const res = await post(createTestApp(), { event: { type: 'route' } });
        expect(res.status).toBe(400);
    });

    it('oversized travel name (>120 chars) ⇒ 400 — never silently truncated', async () => {
        const res = await post(createTestApp(), { event: { type: 'route', routeName: 'x'.repeat(121) } });
        expect(res.status).toBe(400);
    });

    it('unknown extra fields on travel events are dropped (no-legacy law)', async () => {
        const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ message: { content: 'x' } }) }));
        vi.stubGlobal('fetch', fetchFn);
        const res = await post(createTestApp(), {
            event: { type: 'camp', terrain: 'plains', weather: 'Clear', injected: 'evil' },
        });
        expect(res.status).toBe(200);
        expect(JSON.stringify(fetchFn.mock.calls[0][1].body)).not.toContain('evil');
    });

    it('travel narration is EPHEMERAL too — zero log rows written', async () => {
        await post(createTestApp(), { event: { type: 'arrival', terrain: 'plains' } });
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('AI-off campaigns 403 travel events for EVERY origin (the hard gate is type-blind)', async () => {
        setStore({ ...CFG, mode: 'off' });
        const res = await post(createTestApp(), { event: { type: 'advance', terrain: 'plains' } }, { Host: '192.168.0.44:5173' });
        expect(res.status).toBe(403);
    });
});
