// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Unit-canonical home for src/services/ui/logService.js — REAL module, never mocked here.
// Contract (verified against server/routes/log.js): the client is a fetch wrapper over
// GET/POST /api/campaigns/:campaign/log. It performs NO batching, NO buffering, NO
// id/timestamp stamping and NO sorting — the server owns id + numeric Date.now() stamps,
// the last-500 cap, disk persistence (1s save-debounce) and SSE publish. It DOES stamp a
// derived audit `message` onto textless structured rows (bug-log-schema-gate-rejects-app-
// own-combat-rows): the server POST gate 400s any row without canonical readable text, and
// the app's structured combat producers render from structured fields, never prose — the
// one shared POST lane stamps plain-English audit text so real rows land while forged hand-
// POSTs (which never run this code) still 400. Entries carrying canonical text pass through
// byte-identically. NO-CLOCK: this client module contains zero timers; all fixture
// timestamps are inert numbers carried verbatim (log-stamp-only category), never windowed/
// sorted. Error law: both wrappers THROW descriptive Errors before reading the body on
// !ok; fetch rejections propagate untouched. Fire-and-forget .catch() chains live in
// consumers (e.g. autoRewardService, applyRuling), not here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getLog, addEntry, stampAuditText } from './logService.js';

// REAL producer bodies captured live 2026-11-20 via a fetch spy on the bug repro
// (Goblin Scimitar chip commit in test-campaign) — byte-exact wire bodies, including
// the null/zero passthrough fields no hand-written fixture thought to include.
const REAL_ATTACK_BODY = {
    type: 'roll', characterName: 'Goblin', rollType: 'attack', name: 'Scimitar',
    rolls: [15], mode: 'normal', total: 15, bonus: 4, bonusDetail: '(+4 to hit)',
    baneRoll: null, baneDisplayLabel: 'Bane', subtractDieRoll: null,
    subtractDieDisplayLabel: null, subtractDie: null, blessRoll: null,
    isNatural20: false, isNatural1: false, targetName: 'ElderPaladin', targetAc: 19,
    effectiveAc: 19, shieldAcBonus: 0, shieldOfFaithAcBonus: 0, wardingBondAcBonus: 0,
    slowAcPenalty: 0, parryAcBonus: 0, guardianProtectionAcBonus: 0, hit: true,
    isAutoMiss: false, isCrit: false, damageType: 'Slashing', rangeReason: null,
    resistanceNotice: null, coverLevel: null, coverAcBonus: 0, coverReason: null,
    advantageReason: null,
};
const REAL_DAMAGE_BODY = {
    type: 'roll', characterName: 'Goblin', rollType: 'damage', name: 'Scimitar',
    formula: '1d6 + 2', rolls: [6], total: 8, modifier: 2, damageType: 'Slashing',
    targetName: 'ElderPaladin', finalDamage: 8, note: 'combined_damage_roll',
    isCrit: false, gwfApplied: false, gwfOriginalRolls: null, gwfDisplayRolls: [6],
    rayOfEnfeebleReduction: 0, rayOfEnfeebleRoll: null, weakeningBreathReduction: 0,
    weakeningBreathRoll: null, resistanceReduction: 0, resistanceRoll: null,
};
const REAL_HP_CHANGE_BODY = {
    type: 'hp_change', targetName: 'ElderPaladin', delta: -8, currentHp: 216,
    maxHp: 224, isHealing: false, isUnconscious: false,
    damageBreakdown: [{ damageType: 'Slashing', amount: 8, resisted: false, status: null }],
    isPlayer: true,
};
// Quick-spawn join row (src/services/encounters/quickMonsterSpawn.js) — 400'd live
// with `[quickMonsterSpawn] joined log failed`.
const REAL_JOIN_BODY = {
    type: 'encounter', action: 'joined', encounterName: 'Quick spawn',
    monsters: ['1x Goblin'],
};
// Death-save finality row (DeathSavePromptModal.jsx logFinalityRow / sheet twin in
// DeathSavingThrows.jsx) — the player-death cue lane.
const REAL_DEATH_SAVE_DEAD_BODY = {
    type: 'death_save', characterName: 'EvasiveFighter', result: 'dead',
    totalSuccesses: 1, totalFailures: 3,
};
// Condition leg from the damage lane (handlePlainDamage.js) — carries only the
// non-canonical reason/note prose fields.
const REAL_CONDITION_BODY = {
    type: 'condition', action: 'applied', characterName: 'ElderPaladin',
    condition: 'Prone', reason: 'Scimitar — until the start of Goblin’s next turn',
    note: 'Falls prone.',
};

describe('logService', () => {
    let fetchSpy;

    beforeEach(() => {
        fetchSpy = vi.spyOn(globalThis, 'fetch');
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getLog', () => {
        it('GETs the campaign log with no fetch options and resolves the parsed payload verbatim', async () => {
            // Server-truth entry shape: server prepends id + numeric-ms timestamp.
            const payload = [
                { id: 'e1', timestamp: 1700000000000, type: 'roll', name: 'Test roll', total: 17 },
                { id: 'e2', timestamp: 1700000000001, type: 'loot', name: 'Combat', xpPerChar: 0 }
            ];
            fetchSpy.mockReturnValueOnce(jsonResponse({ data: payload }));

            const result = await getLog('test-campaign');

            expect(fetchSpy).toHaveBeenCalledTimes(1);
            // Single-argument call pins GET-by-default: any init object would fail this.
            expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns/test-campaign/log');
            // Verbatim passthrough: no client-side slice, sort, dedupe or reshape.
            expect(result).toStrictEqual(payload);

            // Fresh-campaign arm: server returns [] — client resolves [] verbatim.
            fetchSpy.mockReturnValueOnce(jsonResponse({ data: [] }));
            await expect(getLog('test-campaign')).resolves.toStrictEqual([]);
            expect(fetchSpy).toHaveBeenCalledTimes(2);
        });
    });

    describe('addEntry', () => {
        it('POSTs the audit-text lane: a textless entry gains a stamped message, a text-carrying entry passes through byte-identically', async () => {
            // Lane 1 — textless real producer body (exact live-captured
            // roll:attack wire body, see REAL_ATTACK_BODY header): wire body =
            // every original byte + exactly one derived message key; still no
            // client-fabricated id/timestamp; the caller's object is never
            // mutated; the server response resolves verbatim.
            const entry = REAL_ATTACK_BODY;
            const stamped = { ...entry, message: 'Goblin attacks ElderPaladin with Scimitar: 15 +4 (+4 to hit) vs AC 19 — HIT' };
            const stored = { id: 'e1', timestamp: 1700000000000, ...stamped };
            fetchSpy.mockReturnValueOnce(jsonResponse({ data: stored }));

            const result = await addEntry('test-campaign', entry);

            expect(fetchSpy).toHaveBeenCalledTimes(1);
            const [url, init] = fetchSpy.mock.calls[0];
            expect(url).toBe('/api/campaigns/test-campaign/log');
            expect(init.method).toBe('POST');
            expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
            expect(JSON.parse(init.body)).toStrictEqual(stamped);
            expect(entry).not.toHaveProperty('message');
            expect(result).toStrictEqual(stored);

            // Lane 2 — entry already carries canonical readable text: the wire
            // body is byte-identical to the caller's object, no message added.
            const noteEntry = { type: 'note', noteText: 'GM note', characterName: 'Anonymous' };
            fetchSpy.mockReturnValueOnce(jsonResponse({ data: { id: 'e2', timestamp: 1700000000001, ...noteEntry } }));

            await addEntry('test-campaign', noteEntry);

            expect(fetchSpy).toHaveBeenNthCalledWith(2, '/api/campaigns/test-campaign/log', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(noteEntry)
            });
        });
    });

    it('both wrappers throw a descriptive Error on non-ok without reading the body', async () => {
        const getRes = jsonResponse({ ok: false });
        fetchSpy.mockReturnValueOnce(getRes);
        await expect(getLog('test-campaign')).rejects.toThrow(new Error('Failed to fetch log'));
        expect(getRes.json).not.toHaveBeenCalled();

        const addRes = jsonResponse({ ok: false });
        fetchSpy.mockReturnValueOnce(addRes);
        await expect(addEntry('test-campaign', { type: 'roll' })).rejects.toThrow(new Error('Failed to add log entry'));
        expect(addRes.json).not.toHaveBeenCalled();
    });

    it('URI-encodes campaign names on both routes', async () => {
        fetchSpy.mockReturnValue(jsonResponse({ data: [] }));

        await getLog('test campaign!');
        await addEntry('test campaign!', { type: 'roll' });

        expect(fetchSpy).toHaveBeenNthCalledWith(1, '/api/campaigns/test%20campaign!/log');
        expect(fetchSpy).toHaveBeenNthCalledWith(2, '/api/campaigns/test%20campaign!/log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{"type":"roll","message":"Roll"}'
        });
    });

    it('propagates fetch rejections untouched, attempting each route exactly once (no retry, no swallow)', async () => {
        const networkError = new Error('Network down');
        fetchSpy.mockRejectedValue(networkError);

        await expect(getLog('test-campaign')).rejects.toBe(networkError);
        await expect(addEntry('test-campaign', { type: 'roll' })).rejects.toBe(networkError);
        expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    // ── stampAuditText — the POST-lane gate companion ─────────────────────────
    describe('stampAuditText', () => {
        it('returns an entry carrying ANY canonical text field unchanged (same object identity) — all five gate fields', () => {
            // LOG_TEXT_FIELDS mirrors the server gate's canonical list verbatim;
            // a field dropped from the mirror would stamp a redundant message
            // onto a row the gate already accepts. One iteration per field.
            const canonical = [
                ['message', { type: 'roll', message: 'kept verbatim', total: 3 }],
                ['description', { type: 'automation', description: 'Feature fired', characterName: 'X' }],
                ['noteText', { type: 'note', noteText: 'GM note' }],
                ['summary', { type: 'info', summary: 'Summary row' }],
                ['text', { type: 'info', text: 'Maze blocked the attack' }],
            ];
            for (const [field, entry] of canonical) {
                expect(stampAuditText(entry), field).toBe(entry);
            }
        });

        it('treats empty/whitespace-only canonical fields as textless and stamps a message', () => {
            const stamped = stampAuditText({ type: 'note', message: '   ', noteText: '' });
            expect(stamped.message).toBe('Note');
        });

        it('non-entry inputs pass through untouched (null, primitives, arrays)', () => {
            expect(stampAuditText(null)).toBe(null);
            expect(stampAuditText(undefined)).toBe(undefined);
            expect(stampAuditText('nope')).toBe('nope');
            // Arrays ARE objects: the Array.isArray guard must keep them verbatim
            // instead of spreading one into a message-stamped {message: 'Log'} shell.
            const arr = [{ type: 'note' }];
            expect(stampAuditText(arr)).toBe(arr);
        });

        // Regression pin (the filed bug): every REAL captured producer body gains
        // plain-English audit text while keeping every original byte.
        it.each([
            ['roll:attack', REAL_ATTACK_BODY,
                'Goblin attacks ElderPaladin with Scimitar: 15 +4 (+4 to hit) vs AC 19 — HIT'],
            ['roll:damage', REAL_DAMAGE_BODY,
                'Goblin rolls Scimitar damage: 8 (1d6 + 2) Slashing'],
            ['hp_change (damage, no threshold)', REAL_HP_CHANGE_BODY,
                'ElderPaladin takes 8 damage (216/224 HP)'],
            ['encounter joined (quick-spawn)', REAL_JOIN_BODY,
                'Encounter Joined — Quick spawn: 1x Goblin'],
            ['death_save finality dead', REAL_DEATH_SAVE_DEAD_BODY,
                'EvasiveFighter Has Perished — three death save failures (1 successes, 3 failures)'],
            // Symmetric twin of the captured dead row from the SAME logFinalityRow
            // producer (DeathSavePromptModal.jsx:57-64, sheet twin
            // DeathSavingThrows.jsx:129-135) — the player-death cue lane's other
            // terminal shape, same {result, totalSuccesses, totalFailures} body.
            ['death_save finality stable', { type: 'death_save', characterName: 'EvasiveFighter', result: 'stable', totalSuccesses: 3, totalFailures: 1 },
                'EvasiveFighter is Stabilized — three death save successes (3 successes, 1 failures)'],
            ['condition applied (reason/note only)', REAL_CONDITION_BODY,
                'Condition Applied for ElderPaladin — Prone'],
        ])('stamps %s with its derived audit sentence, originals byte-intact', (_label, entry, expected) => {
            const stamped = stampAuditText(entry);
            expect(stamped.message).toBe(expected);
            // Only ONE key added; every original field preserved byte-identically.
            expect({ ...stamped }).toEqual({ ...entry, message: expected });
            expect(entry).not.toHaveProperty('message');
        });

        it('voices death thresholds in the renderer family voice', () => {
            expect(stampAuditText({ type: 'hp_change', targetName: 'Goblin', delta: -7, currentHp: 0, maxHp: 7, threshold: 'dead' }).message)
                .toBe('Goblin takes 7 damage (0/7 HP) — Defeated');
            expect(stampAuditText({ type: 'hp_change', targetName: 'EvasiveFighter', delta: -112, currentHp: 0, maxHp: 112, isPlayer: true, isUnconscious: true, threshold: 'dead' }).message)
                .toBe('EvasiveFighter takes 112 damage (0/112 HP) — falls unconscious');
            expect(stampAuditText({ type: 'hp_change', targetName: 'Thorin', delta: -60, currentHp: 40, maxHp: 120, threshold: 'bloodied' }).message)
                .toBe('Thorin takes 60 damage (40/120 HP) — Bloodied');
            // Threshold-less isUnconscious fallback leg is TYPE-SPLIT too
            // (ZA 2026-11-23 backlog): 'Knocked Unconscious' is reserved for
            // players; an unstamped monster row never reads player-down copy.
            expect(stampAuditText({ type: 'hp_change', targetName: 'Orc', delta: -4, currentHp: 0, maxHp: 7, isUnconscious: true }).message)
                .toBe('Orc takes 4 damage (0/7 HP) — Defeated');
            expect(stampAuditText({ type: 'hp_change', targetName: 'Thorin', delta: -4, currentHp: 0, maxHp: 120, isUnconscious: true, isPlayer: true }).message)
                .toBe('Thorin takes 4 damage (0/120 HP) — Knocked Unconscious');
        });

        // Temp-HP absorb disclosure (2026-11-30 temp-HP-absorb-copy backlog):
        // producers stamp tempHpAbsorbed/tempHpBefore/tempHpAfter and delta
        // carries only the real-HP movement. A fully absorbed hit (delta 0)
        // must NOT render the misleading '(103/103 HP)' damage face; a partial
        // absorb discloses both legs with every figure truthful.
        it('discloses temp-HP absorbs instead of damage-against-untouched-HP copy', () => {
            expect(stampAuditText({ type: 'hp_change', targetName: 'HexWarlock', delta: 0, currentHp: 103, maxHp: 103, tempHpAbsorbed: 8, tempHpBefore: 25, tempHpAfter: 17 }).message)
                .toBe('HexWarlock takes 8 damage — all absorbed by temp HP (25→17)');
            expect(stampAuditText({ type: 'hp_change', targetName: 'Thorin', delta: -3, currentHp: 100, maxHp: 120, tempHpAbsorbed: 5, tempHpBefore: 5, tempHpAfter: 0 }).message)
                .toBe('Thorin takes 8 damage — 5 absorbed by temp HP (5→0), 3 HP lost (100/120 HP)');
            // Partial absorb crossing the bloodied threshold keeps the clause.
            expect(stampAuditText({ type: 'hp_change', targetName: 'Thorin', delta: -40, currentHp: 40, maxHp: 120, threshold: 'bloodied', tempHpAbsorbed: 20, tempHpBefore: 20, tempHpAfter: 0 }).message)
                .toBe('Thorin takes 60 damage — 20 absorbed by temp HP (20→0), 40 HP lost (40/120 HP) — Bloodied');
            // sourceName rides the disclosure face like the legacy damage face.
            expect(stampAuditText({ type: 'hp_change', targetName: 'HexWarlock', delta: 0, currentHp: 103, maxHp: 103, sourceName: 'Goblin', tempHpAbsorbed: 8, tempHpBefore: 25, tempHpAfter: 17 }).message)
                .toBe('HexWarlock takes 8 damage from Goblin — all absorbed by temp HP (25→17)');
        });

        it('describes saves, healing and initiative in the badges family voice', () => {
            expect(stampAuditText({ type: 'roll', characterName: 'Thorin', rollType: 'save', saveType: 'dex', name: 'Fireball', total: 15, bonus: 3, saveDc: 13, saveResult: 'success' }).message)
                .toBe('Thorin makes the DEX saving throw against Fireball: 15 +3 vs DC 13 — SUCCESS');
            // saveOutcomeLabel's third explicit branch (the Soulstitch pin below
            // covers the auto-success token; the raw-token String() fallback is
            // not a producer shape — every live saveResult is one of the three).
            expect(stampAuditText({ type: 'roll', characterName: 'Orc', rollType: 'save', saveType: 'wis', name: 'Hold Person', total: 8, bonus: 1, saveDc: 15, saveResult: 'failure' }).message)
                .toBe('Orc makes the WIS saving throw against Hold Person: 8 +1 vs DC 15 — FAILURE');
            expect(stampAuditText({ type: 'hp_change', targetName: 'Thorin', delta: 7, currentHp: 30, maxHp: 30, isHealing: true }).message)
                .toBe('Thorin heals 7 HP (30/30 HP)');
            expect(stampAuditText({ type: 'roll', characterName: 'Goblin', rollType: 'initiative', name: 'Initiative', rolls: [4], total: 4, bonus: 0, mode: 'normal' }).message)
                .toBe('Goblin rolls initiative: 4 (+0)');
        });

        // CLA-321 Soulstitch auto-success prose lane (owner ruling W13(b),
        // 2026-12-18; fixpass#46 family — the badge face was fixed first via
        // the LogRollEntry.jsx SAVE_SUCCESS_RESULTS allowlist; this is the
        // sibling PROSE lane). The protection resolves the save WITHOUT a roll;
        // producers stamp saveResult:'soulstitch_auto_success'. saveOutcomeLabel
        // must render the ruled human-readable 'Auto-success' label — never the
        // raw machine token — at BOTH consumers the ruling cites:
        // describeSaveRoll (:125, rollType:'save' rows) and describeOtherRoll
        // (:137, any other row carrying saveResult). Census note: every live
        // token-carrying producer stamps rollType:'save-damage' rows, which
        // route to describeDamageRoll (prose = damage equation; the save face
        // is the badge) — these pins guard the shared helper's contract where
        // the label actually runs.
        it('labels Soulstitch auto-success saves in prose, never the raw machine token', () => {
            // describeSaveRoll lane: save-row shape (the live rollType:'save'
            // producers stamp saveResult/saveType/saveDc — SavePromptModal.jsx
            // :233-236) carrying the ruled token value.
            expect(stampAuditText({
                type: 'roll', characterName: 'EvasiveFighter', rollType: 'save',
                saveType: 'con', name: 'Hold Person', total: 16, bonus: 3, saveDc: 15,
                saveResult: 'soulstitch_auto_success',
            }).message)
                .toBe('EvasiveFighter makes the CON saving throw against Hold Person: 16 +3 vs DC 15 — Auto-success');
            // describeOtherRoll lane: the helper's second cited consumer. Row
            // shape mirrors the live evasion row (logEvasionRoll,
            // handleNpcSaveDamage.js:658-672 — the only live describeOtherRoll
            // rollType carrying saveResult; its producer computes
            // success/failure), carrying the ruled token value.
            expect(stampAuditText({
                type: 'roll', characterName: 'EvasiveFighter', rollType: 'evasion',
                name: 'Evasion', targetName: 'EvasiveFighter', saveType: 'dex', saveDc: 15,
                saveResult: 'soulstitch_auto_success', dcSuccess: 'none',
            }).message)
                .toBe('EvasiveFighter rolls Evasion — Auto-success');
        });

        // Anonymous-face pins (2027-01-01 backlog — 'The roll rolls' double-verb
        // copy collision): rows WITHOUT characterName used to stamp 'The roll …'
        // into the `${who} rolls …` templates ("The roll rolls …" — witnessed
        // live by the zero-char qa-arena visitor Dice Tray row). ONE anonymous
        // subject ('Someone', logService.js ANONYMOUS_ROLL_SUBJECT) is shared by
        // ALL FIVE describe functions so every lane's verb reads as English.
        // Named rows keep byte-identical legacy text (the REAL_*_BODY pins above
        // + logService.cover.test.js); these guard the anonymous face only.
        it('stamps the anonymous roll face with ONE grammatical subject across all five lanes', () => {
            const anonymousFaces = [
                // The three COLLIDING lanes (the `${who} rolls …` verb templates).
                ['damage', { type: 'roll', rollType: 'damage', name: 'Scimitar', total: 8 },
                    'Someone rolls Scimitar damage: 8'],
                ['initiative', { type: 'roll', rollType: 'initiative', total: 12 },
                    'Someone rolls initiative: 12'],
                // The exact qa-arena witness shape (the row that stored the collision).
                ['other (qa-arena witness)', { type: 'roll', name: 'Dice Tray d20', total: 10 },
                    'Someone rolls Dice Tray d20: 10'],
                // The two non-colliding twins (AC2 family extension — same subject,
                // grammatical with 'attacks' / 'makes the … saving throw').
                ['attack twin', { type: 'roll', rollType: 'attack', name: 'Scimitar', total: 15 },
                    'Someone attacks with Scimitar: 15'],
                ['save twin', { type: 'roll', rollType: 'save', saveType: 'dex', total: 12 },
                    'Someone makes the DEX saving throw: 12'],
            ];
            for (const [lane, entry, expected] of anonymousFaces) {
                const message = stampAuditText(entry).message;
                expect(message, lane).toBe(expected);
                expect(message, lane).not.toContain('The roll rolls');
            }
        });

        it('never yields empty text for a bare typed entry (no producer can be text-rejected again)', () => {
            for (const type of ['buff', 'summons', 'spell_effect', 'music', 'write_rejected']) {
                const stamped = stampAuditText({ type });
                expect(stamped.message.trim().length).toBeGreaterThan(0);
            }
        });
    });
});

// Minimal response stub: the service reads exactly two members — .ok and .json().
// Nothing else (no status/headers) is stubbed: mock-completeness census = 2.
function jsonResponse({ ok = true, data = null } = {}) {
    const json = vi.fn(async () => data);
    return { ok, json };
}
