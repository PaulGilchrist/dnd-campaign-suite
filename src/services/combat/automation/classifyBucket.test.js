// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * Base lane — classifyBucket generic decision-order rules, authoritative single
 * taxonomy (L5-002 §7.2). Synthetic fixtures only; zero mocks (classifier is
 * pure); golden buckets hand-derived from the documented order, never
 * recomputed from the implementation (#815).
 *
 * Twin split (#983):
 *   - this lane    = generic rules: every table row once, precedence edges,
 *                    honest default (#945), the chargeable partition (#800).
 *                    Gate consumption lives in canTakeAction.test.js /
 *                    turnState.test.js — never re-driven here (gates take a
 *                    resolved bucket string).
 *   - audit lane (./classifyBucket.2024-audit.test.js) owns dialects on disk:
 *                    real-file / dual-dataset censuses (every canonical
 *                    casting-time spelling '1 bonus action' / '1 reaction' /
 *                    '1 action' / 'Bonus Action' …), the real passive family,
 *                    compound REACTION shapes, the non-lane 'special' gap, and
 *                    the focus_points guard. Underscore row dialects
 *                    ('bonus_action') are real-data faces → audit lane.
 *
 * Branch census (classifyBucket.js; order: row lane → action lane → casting
 * lane → safe default):
 *   1. row lane    — typeKey from subject.type || automation.type → ROW_BUCKET (10 tokens)
 *   2. action lane — automation.action → ACTION_BUCKET (5 tokens)
 *   3. casting lane— normalizeCastingTime(casting_time | castTime) → CASTING_BUCKET
 *                    (3) + leading-form regex (bonus leg here; reaction leg → audit lane)
 *   4. default     — unmatched / non-object → chargeable 'action' (#945)
 *   plus accepted subject shapes + the isChargeableBucket / BUCKETS partition
 *   (#800) + the turnState FREE_BUCKETS mirror contract (#409).
 *
 * Trim rationale (2026-12-24) — do NOT re-add these here:
 *   - casting '1 bonus action' / '1 reaction' / '1 action' / bare 'bonus action':
 *     the leading-form regex resolves the same inputs to the same buckets
 *     without the table keys (indistinguishable at the bucket level), the
 *     byte-exact real-row census lives in the audit lane, and the normalizer
 *     itself is pinned exhaustively in castingTimeUtils.test.js. Kept here:
 *     'passive' (the one CASTING_BUCKET key with no regex fallback — the only
 *     falsifiable table row) and the compound bonus leading form (not on disk).
 *   - default-block 'undefined' / 'nope' / '1 minute': same guard branch as
 *     null; unknown-duration dialects are audit-lane censuses.
 *   - multi-attack fixture: the classifier never reads `attacks` (it is the
 *     default branch); the unknown-action-token fall-through is pinned by the
 *     audit lane's focus_points test ('cast_spell').
 *   - dedicated 'none' / 'legendary' free-token tests: membership is pinned
 *     transitively by the mirror contract below + turnState.test.js's exact
 *     byte pin of the referent set; isChargeableBucket is a membership
 *     negation, so no coverage is lost.
 */
import { describe, it, expect } from 'vitest';
import { classifyBucket, isChargeableBucket, FREE_BUCKETS, BUCKETS } from './classifyBucket.js';
import { FREE_BUCKETS as TURN_FREE_BUCKETS } from '../turnState.js';

describe('classifyBucket row lane (typeKey → ROW_BUCKET)', () => {
    // Every ROW_BUCKET token once, canonical sheet dialect.
    it.each([
        ['Bonus Action', 'bonusAction'],
        ['Reaction', 'reaction'],
        ['Free Interaction', 'free'],
        ['Special Action', 'special'],
        ['Passive', 'passive'],
        // Passive family (§18 D3): prose rows never charge a slot.
        ['Passive Rule', 'passive'],
        ['Passive Buff', 'passive'],
        ['Passive Immunity', 'passive'],
        ['Save Proficiency', 'passive'],
        ['Conditional Advantage', 'passive'],
    ])('row type %s → %s', (type, bucket) => {
        expect(classifyBucket({ type })).toBe(bucket);
    });
});

describe('classifyBucket action lane (automation.action → ACTION_BUCKET)', () => {
    // Every ACTION_BUCKET token once; row lane kept silent.
    it.each([
        ['bonus_action', 'bonusAction'],
        ['reaction', 'reaction'],
        ['passive', 'passive'],
        ['none', 'free'],
        ['free', 'free'],
    ])('automation.action %s → %s', (action, bucket) => {
        expect(classifyBucket({ automation: { action } })).toBe(bucket);
    });
});

describe('classifyBucket casting lane (the CASTING_BUCKET/regex inputs this lane owns)', () => {
    // Only the inputs the leading-form regex does NOT subsume are pinned here
    // (see trim rationale in the file header); every other casting-time
    // dialect is a real-row census in the audit lane.
    it.each([
        ['passive', 'passive', 'the one CASTING_BUCKET key with no regex fallback'],
        ['1 bonus action (ritual)', 'bonusAction', 'compound leading bonus form (reaction compounds → audit lane)'],
    ])('casting_time %s → %s (%s)', (casting_time, bucket, _why) => {
        expect(classifyBucket({ casting_time })).toBe(bucket);
    });
});

describe('classifyBucket accepted subject shapes', () => {
    it.each([
        ['bare automation-info object', { action: 'bonus_action' }, 'bonusAction'],
        ['camelCase castTime key', { automation: { castTime: '1 reaction' } }, 'reaction'],
    ])('%s is read directly', (_label, subject, bucket) => {
        expect(classifyBucket(subject)).toBe(bucket);
    });
});

describe('classifyBucket precedence chain (#842: one falsifiable leg per edge)', () => {
    it.each([
        ['row lane beats action lane', { type: 'Reaction', automation: { action: 'bonus_action' } }, 'reaction'],
        ['row lane beats casting lane', { type: 'Bonus Action', casting_time: '1 action' }, 'bonusAction'],
        ['automation.type beats automation.action', { automation: { type: 'Reaction', action: 'bonus_action' } }, 'reaction'],
        ['action lane beats casting lane', { automation: { action: 'none', casting_time: '1 bonus action' } }, 'free'],
    ])('%s', (_label, subject, bucket) => {
        expect(classifyBucket(subject)).toBe(bucket);
    });
});

describe('classifyBucket honest default (#945)', () => {
    // The two inputs that falsify the two default exits: the non-object guard
    // and the full three-lane fall-through. Unknown-token dialects are
    // audit-lane censuses.
    it.each([
        ['null', null],
        ['named row, no signals', { name: 'Mystery' }],
    ])('%s → action (safe chargeable direction)', (_label, subject) => {
        expect(classifyBucket(subject)).toBe('action');
    });
});

describe('isChargeableBucket / FREE_BUCKETS partition', () => {
    const CHARGEABLE_GOLDEN = [
        ['action', true],
        ['bonusAction', true],
        ['reaction', true],
        ['free', false],
        ['special', false],
        ['passive', false],
    ];

    it('the golden table covers the whole BUCKETS taxonomy (tripwire for new buckets)', () => {
        expect(CHARGEABLE_GOLDEN.map(([b]) => b).sort()).toEqual([...BUCKETS].sort());
    });

    it.each(CHARGEABLE_GOLDEN)('charges %s → %s', (bucket, chargeable) => {
        expect(isChargeableBucket(bucket)).toBe(chargeable);
    });

    it('an unknown token charges (safe direction — only known-free tokens are exempt)', () => {
        expect(isChargeableBucket('not-a-bucket')).toBe(true);
    });

    it("mirror contract: the two never-charge vocabularies are the SAME set (fixpass#409)", () => {
        // classifyBucket.js's FREE_BUCKETS claims to mirror turnState's set —
        // exact set equality, either side's drift fails this pin. The
        // referent set's exact bytes are pinned in turnState.test.js.
        expect([...FREE_BUCKETS].sort()).toEqual([...TURN_FREE_BUCKETS].sort());
    });
});