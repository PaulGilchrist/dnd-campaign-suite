// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 17:32:23
// RAW no-stacking law (PHB 2024 "Cover": when a target has cover from more
// than one source, only the greatest degree applies) across the COVER
// CHANNEL INTERSECTION: the §8.3 enforcement-zones stamp (campaign
// `_cover_shot`, +2 half cover, read sync by computeTargetAc) vs the
// furniture/prop cover riding the shot context (contextBuilder-map →
// context.coverAcBonus, added by hitResolution's computeEffectiveAc).
// Pre-fix the two lanes SUMMED (+4 on one shot: raw 15 → effective 19,
// live-proved 2026-11-21 EEE) and the stamped audit prose self-contradicted
// (`vs AC 19 (1/2 Cover +2 AC)` — 15 + 2 ≠ 19). Law: a winning stamp folds
// INTO THE CONTEXT COVER CHANNEL (coverAcBonus/coverLevel/coverReason) only
// when it BEATS the context bonus; targetAc always stays RAW, so every
// covered row's own arithmetic (targetAc + coverAcBonus = adjudicated AC)
// reconciles AND the enforcement-only face annotates in the furniture lane's
// chip vocabulary (`vs AC 17 (1/2 Cover +2 AC)`).
//
// Coverage split — do NOT re-add these faces here: lone-stamp reader fold
// (raw preserved, +2/half/blocker reason) end-to-end off a PRODUCED stamp —
// coverService.half-cover-sign.test.js; stamp channel match/write —
// coverService.test.js; Barkskin floor × stamp — targetAcComputation.test.js;
// furniture-lane derivation — contextBuilder-map.test.js; audit-text chip
// vocabulary (1/2 · 3/4 · Full Cover · legacy no-cover bytes) —
// logService.cover.test.js; furniture-only effective AC at the seam —
// hitResolution.soul-blades.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { computeTargetAc } from './targetAcComputation.js';
import { resolveHit } from './hitResolution.js';
import { deriveAuditText } from '../../services/ui/logService.js';

const store = {};

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((name, key) => (store[`${name}.${key}`] ?? null)),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        getName: (n) => n || 'Unknown',
        guid: () => 'test-guid',
    },
    DEBUG_FORCE_CRIT: false,
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    hasAttackerTriggeredMajesty: vi.fn(() => false),
    markAttackerTriggeredMajesty: vi.fn(),
    getUnbreakableMajestySaveDc: vi.fn(),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    getParryAcBonus: vi.fn(() => 0),
    dispatchUnbreakableMajestySave: vi.fn(),
}));

vi.mock('../../services/combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationDefense: vi.fn(() => false),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

// addEntry stays a no-op double; deriveAuditText (the audit-message producer)
// must ride UNMOCKED — the reconciliation under test is its arithmetic.
vi.mock('../../services/ui/logService.js', async () => {
    const actual = await vi.importActual('../../services/ui/logService.js');
    return { ...actual, addEntry: vi.fn(() => Promise.resolve()) };
});

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../services/combat/automation/automationExpressions.js', () => ({
    evaluateAutoExpression: vi.fn(() => 6),
}));

const CAMPAIGN = 'test-campaign';
const ATTACKER = 'EvasiveFighter';
const GOBLIN = { name: 'Goblin', type: 'npc', ac: 15 };

// The exact live EEE stamp: FeyRanger interposes at (6,5), half cover +2.
function stampCoverShot() {
    store['campaign._cover_shot'] = {
        attackerName: ATTACKER, targetName: 'Goblin', ac: 2,
        blocker: 'FeyRanger', cell: '6,5', round: 1,
    };
}

function attackContext(coverAcBonus, coverReason) {
    return {
        rollType: 'attack',
        attackerName: ATTACKER,
        targetName: 'Goblin',
        effectiveBonus: 7,
        bonus: 7,
        playerStats: { name: ATTACKER, level: 5, proficiency: 2 },
        ...(coverAcBonus ? { coverAcBonus, coverLevel: coverAcBonus >= 5 ? 'threeQuarter' : 'half', coverReason } : {}),
    };
}

// The EEE repro: pinned d20 11, +7 to hit → total 18. The context object is
// returned so tests read the cover channel exactly as the log/popup builders
// do after the seam.
function resolveAttack(coverAcBonus, coverReason) {
    const context = attackContext(coverAcBonus, coverReason);
    return resolveHit({
        characterName: ATTACKER,
        campaignName: CAMPAIGN,
        context,
        bonus: 7,
        effectiveD20Roll: 11,
        target: GOBLIN,
        combatSummary: { creatures: [] },
        characters: [],
        logEntry: vi.fn(),
    }).then((result) => ({ result, context }));
}

// A row built from the seam (raw targetAc + the cover channel fields, exactly
// what useLoggedDiceRollAttack's buildRollLogEntry/buildPopupData read after
// the seam) — the audit-message producer consumes this shape.
function seamRow({ result, context }) {
    return {
        type: 'roll', rollType: 'attack', characterName: ATTACKER,
        targetName: 'Goblin', name: 'Shortbow', total: 11, bonus: 7,
        bonusDetail: '(+7 to hit)',
        targetAc: result.targetAc, effectiveAc: result.effectiveAc,
        coverLevel: context.coverLevel, coverAcBonus: context.coverAcBonus,
        coverReason: context.coverReason, hit: result.hit,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(store)) delete store[k];
});

describe('computeTargetAc — a decided (AUTO-MISS) line never gains cover', () => {
    it('leaves an auto-denied line untouched — the stamp cannot half-cover a decided shot', () => {
        stampCoverShot();
        const ctx = { ...attackContext(), isAutoMiss: true };
        expect(computeTargetAc(ctx, GOBLIN, [], CAMPAIGN)).toBe(15);
        expect(ctx).not.toHaveProperty('coverAcBonus');
        expect(ctx).not.toHaveProperty('coverLevel');
        expect(ctx).not.toHaveProperty('coverReason');
    });
});

describe('resolveHit — stamp × context-cover intersection: only the greatest degree applies, never a sum', () => {
    it.each([
        ['equal furniture cover (+2 Barrel): 18 vs 17 — HIT', 2, 'Barrel', 'half', 17, true],
        ['stronger three-quarter furniture cover (+5 Altar): 18 vs 20 — MISS', 5, 'Altar', 'threeQuarter', 20, false],
    ])('the stamp never adds on top — %s', async (_label, coverAcBonus, coverReason, coverLevel, effectiveAc, hit) => {
        stampCoverShot();
        const { result, context } = await resolveAttack(coverAcBonus, coverReason);
        // Raw AC never moves; the single greatest cover is what the resolver adds.
        expect(result.targetAc).toBe(15);
        expect(result.effectiveAc).toBe(effectiveAc);
        expect(result.hit).toBe(hit);
        // The winning source rides the channel alone — never a sum, and the
        // furniture reason is never clobbered by the losing stamp.
        expect(context.coverAcBonus).toBe(coverAcBonus);
        expect(context.coverLevel).toBe(coverLevel);
        expect(context.coverReason).toBe(coverReason);
    });
});

describe('audit-message reconciliation on the stored row pair', () => {
    it('the enforcement-folded row self-annotates (no bare bumped vs AC 17)', async () => {
        stampCoverShot();
        const { result, context } = await resolveAttack();
        // Seam verdict: RAW 15 + folded +2 = 17; d20 11 +7 = 18 ⇒ HIT.
        expect(result.targetAc).toBe(15);
        expect(result.effectiveAc).toBe(17);
        expect(result.hit).toBe(true);
        // The stored row reconciles (raw + stated bonus = adjudicated AC) and
        // annotates in the furniture lane's chip vocabulary — the enforcement-
        // folded row tells its own cover story.
        const row = seamRow({ result, context });
        expect(row.targetAc + row.coverAcBonus).toBe(row.effectiveAc);
        expect(deriveAuditText(row))
            .toBe('EvasiveFighter attacks Goblin with Shortbow: 11 +7 (+7 to hit) vs AC 17 (1/2 Cover +2 AC) — HIT');
    });
});
