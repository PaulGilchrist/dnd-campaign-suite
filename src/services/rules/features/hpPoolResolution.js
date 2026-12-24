// HP-pool resolution machinery (S247 FACE 2 — owner ruling 2026-12-23 "all book
// written rules to be honestly implemented and accurate to those rules").
//
// The 2014 book's hit-point-pool spells share ONE resolution shape:
//   • 5e Sleep (PHB p.276): "Roll 5d8; the total is how many hit points of
//     creatures this spell can affect. Creatures within 20 feet of a point you
//     choose within range are affected in ascending order of their current hit
//     points (ignoring unconscious creatures). Starting with the creature that
//     has the lowest current hit points, each creature affected by this spell
//     falls unconscious... Subtract each creature's hit points from the total
//     before moving on to the creature with the next lowest hit points. A
//     creature's hit points must be equal to or less than the remaining total
//     for that creature to be affected."
//   • 2014 Color Spray (PHB p.222): "Roll 6d10... Creatures in a 15-foot cone
//     originating from you are affected in ascending order of their current hit
//     points (ignoring unconscious creatures and creatures that can't see)...
//     blinded until the spell ends. Subtract each creature's hit points from the
//     total before moving on... A creature's hit points must be equal to or less
//     than the remaining total for that creature to be affected."
// (#1264 stripped both disk rows to exactly this no-save HP-pool face — the
// fabricated save blocks were verbatim copies of the 2024 rows and were removed
// markers-only.)
//
// This module is the PURE resolution core — no I/O, no dice, no condition writes.
// The CALLER rolls the pool (diceRoller.rollDice — the canonical dice lane), assembles
// the candidates (reading currentHp + applying the spell's OWN area/immunity gates:
// Sleep ignores unconscious + undead/charm-immune; Color Spray also ignores
// creatures that can't see), and applies the effect to the returned `affected`
// names. The per-spell differences (dice, area shape, gates, effect) stay with the
// caller, so the ascending-order/subtract resolution stays ONE copy — shared by 5e
// Sleep (this face) and, when its own cast face is wired, 2014 Color Spray.

/**
 * Resolve a hit-point pool over the candidates in ascending current-HP order.
 *
 * @param {Array<{ name: string, currentHp: number }>} candidates — pre-filtered by
 *   the caller (the spell's own gates: unconscious / immune / out-of-area / caster
 *   already excluded). Each carries the creature's CURRENT hit points (the book
 *   orders + subtracts on CURRENT hp, not max).
 * @param {number} poolTotal — the rolled pool total (the caller rolls via
 *   diceRoller; this module never rolls).
 * @returns {{ affected: string[], remaining: number }} — the affected creature names
 *   in ascending-HP application order, and the pool left over (for the cast log).
 */
export function resolveHpPool({ candidates, poolTotal }) {
    // Validate-first (no-fallbacks law / Class A): a non-finite pool is a producer
    // bug — never fabricate a pool. Loud refusal + honest empty result, zero writes.
    if (!Number.isFinite(poolTotal)) {
        console.error('[hpPoolResolution] resolveHpPool: poolTotal is not a finite number — refusing to fabricate a pool; got', poolTotal);
        return { affected: [], remaining: 0 };
    }
    // Ascending order of current hit points (the book's application order:
    // "Starting with the creature that has the lowest current hit points"). A
    // stable sort preserves the caller's order for equal-HP ties (the book does
    // not order equal-HP creatures — the table's selection order stands).
    const ordered = [...candidates].sort((a, b) => a.currentHp - b.currentHp);
    const affected = [];
    let remaining = poolTotal;
    for (const candidate of ordered) {
        // "A creature's hit points must be equal to or less than the remaining
        // total for that creature to be affected." The walk is ascending, so once
        // one creature's hit points exceed the remaining pool, EVERY higher-HP
        // creature does too — the walk stops (the book: "before moving on to the
        // creature with the next lowest hit points").
        if (candidate.currentHp > remaining) break;
        affected.push(candidate.name);
        // "Subtract each creature's hit points from the total before moving on."
        remaining -= candidate.currentHp;
    }
    return { affected, remaining };
}
