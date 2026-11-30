import { isForcecageBlocked } from '../../services/automation/handlers/spells/forcecageHandler.js';
import { isMazeBlocked } from '../../services/automation/handlers/spells/mazeHandler.js';
import { isBanishmentBlocked } from '../../services/automation/handlers/spells/banishmentHandler.js';
import { isImprisonmentBlocked } from '../../services/automation/handlers/spells/imprisonmentHandler.js';
import { isPrismaticSprayBlocked } from '../../services/automation/handlers/spells/prismaticSprayHandler.js';
// LANE WW2 W3 (owner dispatch 2026-11-30): gaseous-form attacker gate. The
// disk rows' prose (BOTH rulesets): "The only actions a target can take in
// this form are the Dash action or … revert[ing] to its normal form" — the
// byte is actionRestriction 'dash_or_revert'. This chokepoint (shared by the
// PC sheet and the GM monster lane via createLogAndShow) refuses the attack
// press; the refusal ROW rides the W13=A refusalLog family (the five spatial
// blockers above predate that law and keep their type:'info' copy).
import { isWindWalkGaseousBlocked } from '../../services/automation/handlers/spells/windWalkService.js';
import { logFeatureRefusal } from '../../services/automation/common/refusalLog.js';

const BLOCKERS = [
    { check: isForcecageBlocked, name: 'Forcecage', logMsg: 'Forcecage' },
    { check: isMazeBlocked, name: 'Maze', logMsg: 'Maze' },
    { check: isBanishmentBlocked, name: 'Banishment', logMsg: 'Banishment' },
    { check: isImprisonmentBlocked, name: 'Imprisonment', logMsg: 'Imprisonment' },
    { check: isPrismaticSprayBlocked, name: 'Prismatic Spray', logMsg: 'Prismatic Spray' },
    {
        check: isWindWalkGaseousBlocked,
        name: 'Wind Walk',
        refusal: (campaignName, attackerName) => logFeatureRefusal(campaignName, {
            featureName: 'Wind Walk',
            characterName: attackerName,
            reason: 'gaseous_form_dash_or_revert_only',
            why: 'in gaseous cloud form the only actions available are the Dash action or reverting to normal form.',
        }),
    },
];

const BLOCK_DESCRIPTIONS = {
    Forcecage: (a, t) => `${a}'s attack on ${t} is blocked by Forcecage. No attack, spell, or effect can pass between inside and outside the prison.`,
    Maze: (a, t) => `${a}'s attack on ${t} is blocked by Maze. No attack, spell, or effect can pass between inside and outside the demiplane.`,
    Banishment: (a, t) => `${a}'s attack on ${t} is blocked by Banishment. No attack, spell, or effect can pass between inside and outside the demiplane.`,
    Imprisonment: (a, t) => `${a}'s attack on ${t} is blocked by Imprisonment. No attack, spell, or effect can pass between inside and outside the prison.`,
    'Prismatic Spray': (a, t) => `${a}'s attack on ${t} is blocked by Prismatic Spray. No attack, spell, or effect can pass between inside and outside the demiplane.`,
    'Wind Walk': (a, t) => `${a}'s attack on ${t} is refused — in gaseous cloud form (Wind Walk) the only actions available are the Dash action or reverting to normal form.`,
};

const BLOCK_LOG_MESSAGES = {
    Forcecage: (a, t) => `${a}'s attack on ${t} was blocked by Forcecage.`,
    Maze: (a, t) => `${a}'s attack on ${t} was blocked by Maze.`,
    Banishment: (a, t) => `${a}'s attack on ${t} was blocked by Banishment.`,
    Imprisonment: (a, t) => `${a}'s attack on ${t} was blocked by Imprisonment.`,
    'Prismatic Spray': (a, t) => `${a}'s attack on ${t} was blocked by Prismatic Spray.`,
};

export function checkAttackBlockers(attackerName, targetName, campaignName, setPopupHtml, addEntry) {
    for (const blocker of BLOCKERS) {
        if (blocker.check(attackerName, targetName, campaignName)) {
            const description = BLOCK_DESCRIPTIONS[blocker.name](attackerName, targetName);
            setPopupHtml({ type: 'automation_info', name: blocker.name, description });
            if (blocker.refusal) {
                // W13=A refusal-row family (Wind Walk): the helper owns its
                // <feature>_refused row; legacy spatial blockers keep the
                // pre-W13 type:'info' copy above.
                blocker.refusal(campaignName, attackerName);
            } else {
                addEntry(campaignName, { type: 'info', text: BLOCK_LOG_MESSAGES[blocker.name](attackerName, targetName) });
            }
            return true;
        }
    }
    return false;
}
