// @maintained-by-ai
// aiConfig override shapes (backlog ai-config-ui-clobbers-api-overrides) +
// strict-keys refusal (backlog 2026-10-31 AR): every shape the config-row UI
// writes must pass the server chokepoint — boolean jsonSchema (on/off),
// numeric temperature (0..2), removal when blanked (key absent). Unknown
// TOP-LEVEL keys are refused by name (the config surface stays honest as
// fields grow); malformed known fields stay refused.
import { validateRuntimeWrite } from './keyValidators.js';
import { ENFORCEMENT_DEFAULTS } from '../../src/services/combat/canTakeAction.js';

// localhost ⇒ authority guard satisfied for engaged (mode !== 'off') writes.
const CTX = { req: { hostname: 'localhost' }, current: {} };
const BASE = { mode: 'suggest', endpoint: 'http://localhost:8000/v1', model: 'm' };
const write = (value) => validateRuntimeWrite('aiConfig', value, CTX);

describe('keyValidators — aiConfig override shapes', () => {
    it('accepts every UI-written shape', () => {
        expect(write(BASE)).toMatchObject({ ok: true }); // untouched save invents nothing
        expect(write({ ...BASE, jsonSchema: true })).toMatchObject({ ok: true }); // decoding "on"
        expect(write({ ...BASE, jsonSchema: false })).toMatchObject({ ok: true }); // decoding "off"
        expect(write({ ...BASE, temperature: 0 })).toMatchObject({ ok: true }); // 0 is legitimate…
        expect(write({ ...BASE, temperature: 0.7 })).toMatchObject({ ok: true });
        expect(write({ ...BASE, temperature: 2 })).toMatchObject({ ok: true }); // …and so is 2
        expect(write({ ...BASE, jsonSchema: true, temperature: 0.3 })).toMatchObject({ ok: true });
        expect(write({ ...BASE, provider: 'openai', timeoutMs: 30000 })).toMatchObject({ ok: true }); // every known field round-trips
    });

    it('refuses unknown top-level keys, naming them (strict-keys, 2026-10-31 AR)', () => {
        const single = write({ ...BASE, futureTuning: 42 });
        expect(single.ok).toBe(false);
        expect(single.reason).toMatch(/futureTuning/); // names the rejected key
        expect(single.reason).toMatch(/known keys/i); // self-documenting: lists the surface
        const multi = write({ ...BASE, futureTuning: 42, anotherJunk: 'x' });
        expect(multi.ok).toBe(false);
        expect(multi.reason).toMatch(/futureTuning.*anotherJunk|anotherJunk.*futureTuning/); // both named
        // Checked BEFORE the mode guard so a junk-only body still names its key.
        const junkOnly = write({ futureTuning: 42 });
        expect(junkOnly.ok).toBe(false);
        expect(junkOnly.reason).toMatch(/futureTuning/);
    });

    it('still refuses malformed overrides (no silent acceptance)', () => {
        expect(write({ ...BASE, jsonSchema: 'true' }).ok).toBe(false); // string, not boolean
        expect(write({ ...BASE, temperature: 3 }).ok).toBe(false); // above 0..2
        expect(write({ ...BASE, temperature: '0.7' }).ok).toBe(false); // string, not number
        expect(write({ ...BASE, temperature: NaN }).ok).toBe(false); // unparsable input
        expect(write({ ...BASE, temperature: -0.1 }).ok).toBe(false);
    });

    it('null (Turn AI off) stays a legal write', () => {
        expect(write(null)).toMatchObject({ ok: true });
    });
});

// Enforcement master-switch law (owner ruling 2026-12-06, backlog 2026-12-06 BG):
// the invariant lives in the SERVER CANONICALIZER — mode 'off' ⇒ EVERY sub-flag
// canonicalizes to false, so the route never persists a blob where the master
// switch lies about its sub-flags. mode 'on' persists sub-flags exactly as
// written (absent ⇒ false, byte-unchanged). Consumers stay unchanged: disk
// truth always matches the master switch.
describe('keyValidators — enforcement master switch zeroes sub-flags', () => {
    const ENF = (value) => validateRuntimeWrite('enforcement', value, CTX);
    // Client mirror of the server's ENFORCEMENT_FLAGS (canTakeAction.js), minus
    // mode — if the two lists ever drift, these pins catch it by name.
    const SUB_FLAGS = Object.keys(ENFORCEMENT_DEFAULTS).filter(key => key !== 'mode');

    it("mode:'off' with stale-true sub-flags stores FULLY OFF (criterion 1)", () => {
        const stale = {
            mode: 'off', turnLock: true, actionEconomy: true, movementBudget: true,
            lineOfSight: true, zones: true, opportunityAttacks: true, serverDice: true,
            tokenMoving: true, autoEncounters: true, autoRewards: true,
        };
        const res = ENF(stale);
        expect(res.ok).toBe(true);
        expect(res.value.mode).toBe('off');
        for (const flag of SUB_FLAGS) {
            expect(res.value[flag]).toBe(false); // canonical value, persisted by the route
        }
        // Every known flag is present in the canonical value (no subset clobber).
        expect(Object.keys(res.value).sort()).toEqual([...SUB_FLAGS, 'mode'].sort());
    });

    it("mode:'on' persists sub-flags exactly as written, absent ⇒ false (criterion 2)", () => {
        const on = ENF({ mode: 'on', turnLock: true, autoEncounters: true });
        expect(on.ok).toBe(true);
        expect(on.value.mode).toBe('on');
        expect(on.value.turnLock).toBe(true);
        expect(on.value.autoEncounters).toBe(true);
        expect(on.value.autoRewards).toBe(false); // absent defaults false
        expect(on.value.serverDice).toBe(false);
        // Full-true under mode:'on' round-trips untouched.
        const allOn = {};
        for (const flag of SUB_FLAGS) allOn[flag] = true;
        const full = ENF({ mode: 'on', ...allOn });
        expect(full.ok).toBe(true);
        for (const flag of SUB_FLAGS) {
            expect(full.value[flag]).toBe(true);
        }
    });

    it('a stale-true mode-off write against the all-false baseline is a no-op, open to any origin', () => {
        // The master-switch law makes sub-flag staging under mode:'off'
        // unrepresentable: canonicalizing to all-false means nothing changed,
        // so no LAN client can pre-seed flags a future engage rides into.
        const res = validateRuntimeWrite('enforcement',
            { mode: 'off', turnLock: true, autoEncounters: true },
            { req: { hostname: '192.168.1.40' }, current: {} });
        expect(res).toMatchObject({ ok: true });
        expect(res.value.turnLock).toBe(false);
        expect(res.value.autoEncounters).toBe(false);
    });
});
