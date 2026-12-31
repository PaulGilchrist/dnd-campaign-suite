// P5-02 (visual-enhancement plan, owner revision 2027-01-01): the
// section-heading turn notes. Owner ruling after the first build: a guide at
// the top of the sheet costs scroll on the stats that matter — instead, each
// section heading (Actions / Bonus Actions / Reactions) carries a click that
// opens an explanation of THAT section and how the three relate to one
// another. PURE data — plain-English rules-as-written lines, each cited to a
// book section title verified to exist in BOTH the 2014 and the 2024
// Player's Handbook ("Your Turn", "Bonus Actions", "Reactions"); never a page
// number.
//
// Owner law (P4-02b): human English — no code identifiers in any casing.
export const TURN_SECTION_NOTES = {
    actions: {
        title: 'Actions',
        lines: [
            {
                text: 'One action on your turn — attack, cast a spell, Dash, Disengage, Dodge, Hide, Ready — or any feature that says it takes an action. This column lists every action your character has.',
                citation: 'Player’s Handbook — “Your Turn”',
            },
            {
                text: 'How it relates: a Bonus Action is a separate budget that only exists when a feature grants it, and a Reaction responds to a trigger on anyone’s turn — spending your action never spends either of the other two.',
                citation: 'Player’s Handbook — “Your Turn”',
            },
        ],
    },
    bonusActions: {
        title: 'Bonus Actions',
        lines: [
            {
                text: 'A Bonus Action exists only when a feature, spell, or item grants one — at most one per turn, even if several offer it. This column lists the ones your character has.',
                citation: 'Player’s Handbook — “Bonus Actions”',
            },
            {
                text: 'How it relates: it is not a second action — your one action and your one Reaction are separate budgets on the same turn.',
                citation: 'Player’s Handbook — “Bonus Actions”',
            },
        ],
    },
    reactions: {
        title: 'Reactions',
        lines: [
            {
                text: 'A Reaction is an instant response to a trigger, on your turn or anyone else’s — you have one, and it returns at the start of your next turn. This column lists yours.',
                citation: 'Player’s Handbook — “Reactions”',
            },
            {
                text: 'How it relates: unlike your action and Bonus Action, a Reaction usually fires on someone else’s turn — an Opportunity Attack is the classic example.',
                citation: 'Player’s Handbook — “Reactions”',
            },
        ],
    },
};