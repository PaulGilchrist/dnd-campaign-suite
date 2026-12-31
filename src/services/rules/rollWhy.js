// P5-01 (visual-enhancement plan, owner scope 2027-01-01): the rules-as-
// written "why" registry for rolls and saves. PURE data + builder — no DOM,
// no game state. Each entry is one plain-English statement of the underlying
// core rule plus a book citation (section title only — never a page number,
// never an invented chapter; every title below exists in BOTH the 2014 and
// the 2024 Player's Handbook under that name).
//
// Owner law (P4-02b): every string here is human English — no code
// identifiers in any casing.
//
// Honesty law (Class A / no-fallback): buildRollWhy emits a line ONLY for a
// mechanic that actually fired on THIS roll. A plain d20 with no mode and no
// crit still gets its base-mechanic line (that IS the "why" of the roll);
// nothing is ever fabricated for a mechanic that did not fire.

const CITATION_PHB = 'Player\u2019s Handbook \u2014 ';

export const ROLL_WHY = {
    attackRoll: {
        text: 'An attack roll is a d20 plus the attack\u2019s ability modifier and, when you are proficient with the attack, your proficiency bonus \u2014 it hits if the total meets or beats the target\u2019s Armor Class.',
        citation: `${CITATION_PHB}\u201CMaking an Attack\u201D`,
    },
    savingThrow: {
        text: 'A saving throw is a d20 plus the modifier of the ability it is named for (plus your proficiency bonus when the effect grants proficiency) \u2014 it succeeds if the total meets or beats the stated difficulty class.',
        citation: `${CITATION_PHB}\u201CSaving Throws\u201D`,
    },
    advantage: {
        text: 'With Advantage you roll two d20s and use the higher result.',
        citation: `${CITATION_PHB}\u201CAdvantage/Disadvantage\u201D`,
    },
    disadvantage: {
        text: 'With Disadvantage you roll two d20s and use the lower result.',
        citation: `${CITATION_PHB}\u201CAdvantage/Disadvantage\u201D`,
    },
    criticalHit: {
        text: 'A natural 20 on the attack die is an automatic hit and a critical hit \u2014 roll the attack\u2019s damage dice twice.',
        citation: `${CITATION_PHB}\u201CMaking an Attack\u201D`,
    },
};

/**
 * Build the "why" lines for one roll.
 *
 * @param {object} facts
 *   @param {'attack'|'save'} facts.surface  which v1 surface this roll is on
 *   @param {string} [facts.mode]           'advantage' | 'disadvantage' | anything else = none
 *   @param {boolean} [facts.isCrit]        the roll fired a critical hit
 * @returns {Array<{text: string, citation: string}>} the lines that fired,
 *   base mechanic first — empty only when the surface is unknown (a loud
 *   console line, never a fabricated line).
 */
export function buildRollWhy({ surface, mode, isCrit = false }) {
    const base = surface === 'attack' ? ROLL_WHY.attackRoll
        : surface === 'save' ? ROLL_WHY.savingThrow
            : null;
    if (!base) {
        console.error(`[rollWhy] Unknown roll surface "${surface}" — no why lines built (never fabricate a rule line).`);
        return [];
    }
    const lines = [base];
    if (mode === 'advantage') lines.push(ROLL_WHY.advantage);
    else if (mode === 'disadvantage') lines.push(ROLL_WHY.disadvantage);
    // The critical-hit rule is an ATTACK-roll rule — a save never crits, so
    // the line can only ever fire on the attack surface (never fabricate it
    // elsewhere even if a caller passes a stray flag).
    if (isCrit && surface === 'attack') lines.push(ROLL_WHY.criticalHit);
    return lines;
}