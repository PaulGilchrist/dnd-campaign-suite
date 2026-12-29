// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:52:32
/**
 * LANE: canTakeAction.js awayDenial — the split-party away gate (pure).
 * Exact verdict bytes (#829) including the rule:'away' classification tag the
 * audit row / DenialExplainer consume, the away>condition short-circuit order,
 * and the master-switch exemption (enforcement OFF ⇒ away stays advisory).
 * Siblings own the rest: base gate rows in canTakeAction.test.js (explicit
 * isAway:false there), the impure wrapper / mirror-row read in
 * assertCanAct.away.test.js. Non-away allow rows are NOT duplicated here.
 */
import { describe, it, expect } from 'vitest';
import { canTakeAction } from './canTakeAction.js';

const ALLOW = { allowed: true, reason: null };
const AWAY_REASON = 'Ann is away from the party — the GM must rejoin them to the initiative tracker first.';
const AWAY_DENY = { allowed: false, rule: 'away', reason: AWAY_REASON };

describe('canTakeAction — split-party away gate', () => {
    it.each([
        ['enforcement ON + away ⇒ exact denial bytes with rule "away"',
            { enforcement: { mode: 'on', turnLock: true }, creatureName: 'Ann', isAway: true },
            AWAY_DENY],
        ['away outranks the condition gate (right reason first)',
            { enforcement: { mode: 'on', turnLock: true }, creatureName: 'Ann', isAway: true,
                cannotAct: true, cannotActReason: 'Stunned' },
            AWAY_DENY],
        ['enforcement OFF ⇒ away is advisory, byte-identical allow (Levels 1–4 untouched)',
            { enforcement: { mode: 'off' }, creatureName: 'Ann', isAway: true },
            ALLOW],
    ])('%s', (_title, ctx, expected) => {
        expect(canTakeAction(ctx), _title).toEqual(expected);
    });
});
