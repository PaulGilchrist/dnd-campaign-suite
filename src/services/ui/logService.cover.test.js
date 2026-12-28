// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 11:42:24
// Cover-aspect home for the attack-row audit message in src/services/ui/logService.js
// (REAL module, never mocked here — logService.test.js is the canonical whole-file
// home; this file locks the 2026-11-21 DDD backlog fix only). Bug: a covered attack
// row logged `…: 8 +4 (+4 to hit) vs AC 12 — MISS` while the very dice (12) WOULD
// hit raw 12 — the cover truth lived only in structured fields the Log view renders
// as a badge, so getEntryText/log-search/AI consumers saw a self-contradicting
// sentence. Law: when coverAcBonus > 0 the AC named in the message is the EFFECTIVE
// AC (targetAc + coverAcBonus) annotated with the LogRollEntry/DiceRollResult chip
// vocabulary ('1/2 Cover' / '3/4' via the same threeQuarter ternary). No-cover rows
// (coverAcBonus absent/0/null) keep byte-identical legacy text. The FULL tier
// (EEE 2026-11-21 follow-up) rides coverAcBonus 0 + the full-cover reason and
// gains a `(Full Cover)` prose tail — see the third describe below.
import { describe, it, expect } from 'vitest';
import { deriveAuditText, stampAuditText } from './logService.js';

// Real Bulwark-of-Force cover row bytes (DDD rig: monster-chip lane, pinned d20 8,
// +4 to hit, raw AC 12, +2 half cover — verdict flipped to MISS).
const COVERED_ATTACK_ROW = {
    type: 'roll', characterName: 'Goblin', rollType: 'attack', name: 'Longbow',
    rolls: [8], mode: 'normal', total: 8, bonus: 4, bonusDetail: '(+4 to hit)',
    isNatural20: false, isNatural1: false, targetName: 'FeyRanger', targetAc: 12,
    effectiveAc: 14, hit: false, isAutoMiss: false, isCrit: false,
    damageType: 'Piercing', rangeReason: null, resistanceNotice: null,
    coverLevel: 'half', coverAcBonus: 2, coverReason: 'Bulwark of Force',
    advantageReason: null,
};

describe('logService attack message — cover in effect', () => {
    it('names the EFFECTIVE AC with a chip-vocabulary annotation so the verdict reads consistently', () => {
        expect(deriveAuditText(COVERED_ATTACK_ROW)).toBe(
            'Goblin attacks FeyRanger with Longbow: 8 +4 (+4 to hit) vs AC 14 (1/2 Cover +2 AC) — MISS'
        );
    });

    it('renders 3/4 cover via the same threeQuarter ternary as the LogRollEntry badge', () => {
        // d20 10 + 6 = 16 vs raw 12 would HIT; 3/4 cover (+5) → effective 17 → MISS.
        expect(deriveAuditText({ ...COVERED_ATTACK_ROW, total: 10, bonus: 6, bonusDetail: '(+6 to hit)', hit: false, coverAcBonus: 5, coverLevel: 'threeQuarter' }))
            .toBe('Goblin attacks FeyRanger with Longbow: 10 +6 (+6 to hit) vs AC 17 (3/4 Cover +5 AC) — MISS');
    });

    it('stampAuditText stamps the cover-consistent sentence and leaves structured cover fields untouched', () => {
        const stamped = stampAuditText(COVERED_ATTACK_ROW);
        // toEqual pins BOTH: message added, every structured field (incl. the
        // cover channel) byte-identical; no per-field re-checks needed.
        expect(stamped).toEqual({
            ...COVERED_ATTACK_ROW,
            message: 'Goblin attacks FeyRanger with Longbow: 8 +4 (+4 to hit) vs AC 14 (1/2 Cover +2 AC) — MISS',
        });
        expect(COVERED_ATTACK_ROW).not.toHaveProperty('message');
    });

    it('leaves the AC clause alone when there is no AC to name', () => {
        expect(deriveAuditText({ ...COVERED_ATTACK_ROW, targetAc: null }))
            .toBe('Goblin attacks FeyRanger with Longbow: 8 +4 (+4 to hit) — MISS');
    });
});

describe('logService attack message — no cover (byte-identity regression pins)', () => {
    const NO_COVER = 'Goblin attacks ElderPaladin with Scimitar: 15 +4 (+4 to hit) vs AC 19 — HIT';

    // The explicit-null producer shape is pinned canonically in logService.test.js
    // (REAL_ATTACK_BODY → same NO_COVER bytes); here only the cover-field ABSENCE
    // variants matter — they guard the `Number(coverAcBonus) || 0` coercion.
    it.each([
        ['coverAcBonus absent', {}],
        ['coverAcBonus 0', { coverAcBonus: 0 }],
        ['coverAcBonus null', { coverAcBonus: null }],
    ])('keeps the legacy sentence byte-identical when %s', (_label, coverFields) => {
        expect(deriveAuditText({
            type: 'roll', characterName: 'Goblin', rollType: 'attack', name: 'Scimitar',
            total: 15, bonus: 4, bonusDetail: '(+4 to hit)', targetName: 'ElderPaladin',
            targetAc: 19, hit: true, ...coverFields,
        })).toBe(NO_COVER);
    });
});

// FULL-tier prose parity (2026-11-21 EEE backlog): a closed-door shot adjudicates
// as isAutoMiss with coverAcBonus 0 (full cover never bumps the AC — it slays the
// attack outright, nat-20 folded NON-crit) and the reason rides the structured
// channel only (finalizeCover stamps coverReason 'Target has full cover'; no
// coverLevel). Law: the FULL cover CHANNEL adds a chip-vocabulary `(Full Cover)`
// tail to the AC clause — `vs AC 15 (Full Cover) — AUTO-MISS`. The marker keys
// off coverLevel 'full' / the full-cover reason, NEVER off isAutoMiss alone:
// an out-of-range AUTO-MISS keeps its bare legacy bytes.
describe('logService attack message — full cover AUTO-MISS prose parity', () => {
    // Real closed-door sheet-lane shape (EEE rig): raw AC 15 kept, bonus 0,
    // pinning a nat-20 that folded NON-crit (full cover slays the crit honestly).
    const FULL_COVER_ROW = {
        ...COVERED_ATTACK_ROW,
        total: 20, isNatural20: true,
        targetAc: 15, effectiveAc: 15,
        hit: false, isAutoMiss: true, isCrit: false,
        coverLevel: null, coverAcBonus: 0, coverReason: 'Target has full cover',
    };

    it('names the full-cover reason in the prose before the AUTO-MISS tail', () => {
        expect(deriveAuditText(FULL_COVER_ROW)).toBe(
            'Goblin attacks FeyRanger with Longbow: 20 +4 (+4 to hit) vs AC 15 (Full Cover) — AUTO-MISS'
        );
    });

    it('marks the row via the coverLevel full discriminator alone (no reason stamped)', () => {
        expect(deriveAuditText({ ...FULL_COVER_ROW, coverLevel: 'full', coverReason: null }))
            .toBe('Goblin attacks FeyRanger with Longbow: 20 +4 (+4 to hit) vs AC 15 (Full Cover) — AUTO-MISS');
    });

    // describeAttackRoll never reads isAutoMiss/rangeReason for the cover channel —
    // an AUTO-MISS row is annotated (or not) by its cover fields ALONE.
    it.each([
        ['a cover-clear AUTO-MISS keeps bare legacy bytes', { coverLevel: null, coverAcBonus: 0, coverReason: null },
            'Goblin attacks FeyRanger with Longbow: 20 +4 (+4 to hit) vs AC 15 — AUTO-MISS'],
        ['a half-cover AUTO-MISS keeps its annotated effective-AC face', { coverLevel: 'half', coverAcBonus: 2, coverReason: 'Bulwark of Force' },
            'Goblin attacks FeyRanger with Longbow: 20 +4 (+4 to hit) vs AC 17 (1/2 Cover +2 AC) — AUTO-MISS'],
    ])('does NOT attach the (Full Cover) marker: %s', (_label, coverFields, expected) => {
        const text = deriveAuditText({
            ...COVERED_ATTACK_ROW, total: 20, isNatural20: true, targetAc: 15,
            effectiveAc: 15, hit: false, isAutoMiss: true, isCrit: false, ...coverFields,
        });
        expect(text).not.toContain('(Full Cover)');
        expect(text).toBe(expected);
    });
});
