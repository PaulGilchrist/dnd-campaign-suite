/**
 * L5 Phase 4 (§10.3) — auto rewards (loot + XP).
 *
 * The manual lane already exists: the Initiative loot panel generates loot
 * (lootGenerator) and Award splits encounter XP evenly across the party
 * through normal runtime character state (`xp` per character + log entries).
 * This service is the same lane, fired once at the GM's Clear-Combat gesture
 * (the double-consent close of an encounter): generate loot, award XP, audit.
 *
 * Gated on `enforcement.autoRewards` (default OFF): off ⇒ zero writes,
 * zero traffic — the GM keeps clicking Generate/Award exactly as today.
 * XP semantics are copied from the manual Award lane (floor(total/party)) —
 * no fabricated rules. Downtime progression stays on the existing rest
 * flows (§10.3 note: days of downtime remain GM-kept, see §16 [E]).
 * No timers, engine arithmetic only.
 */
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { resolveEnforcement } from '../combat/canTakeAction.js';
import { PLAYTEST_KEY } from '../automation/common/campaignKeys.js';
import { generateLootFromCombatSummary, filterNoLootSentinel, resolveLootEncounterName } from './lootGenerator.js';
import * as logService from '../ui/logService.js';

// Kills-only honesty: a Clear after a RETREAT must not pay out. Only
// NPCs on 0 HP count toward loot + XP; the loot generator receives just
// the fallen roster.
function isDefeatedNpc(c) {
    return c.type === 'npc' && Number(c.currentHp ?? c.maxHp ?? 1) <= 0;
}

function pluralize(count, word) {
    return `${count} ${word}${count === 1 ? '' : 's'}`;
}

// Single refusal gate for the Clear-seam auto-reward lane (the reasons are
// stable strings pinned by autoRewardService.test.js). Module-level so the
// async body keeps its statement budget for the payout itself. The playtest
// guard (plan 2026-11-25): a live playtest session pays NOTHING even on a
// campaign with autoRewards ON — the GM is rehearsing a fight, and while the
// End rollback would undo an award anyway, this keeps the XP writes + audit
// rows from ever being offered.
function rewardsRefusalReason(campaignName, combatSummary) {
    if (!campaignName || !combatSummary) return 'no campaign/combat';
    if (getRuntimeValue('campaign', PLAYTEST_KEY)?.active === true) return 'playtest mode';
    const flags = resolveEnforcement(getRuntimeValue('campaign', 'enforcement', campaignName));
    if (!flags.autoRewards) return 'autoRewards off';
    return null;
}

/**
 * @returns {Promise<{awarded:boolean, reason?:string, xpPerChar?:number}>}
 */
export async function autoAwardCombatRewards({ campaignName, combatSummary, characters = [] }) {
    const refusal = rewardsRefusalReason(campaignName, combatSummary);
    if (refusal) return { awarded: false, reason: refusal };

    const defeated = (combatSummary.creatures || []).filter(isDefeatedNpc);
    if (defeated.length === 0) return { awarded: false, reason: 'no defeated npcs on the tracker' };
    const closingRoster = { ...combatSummary, creatures: defeated };

    const loot = await generateLootFromCombatSummary(closingRoster, characters, campaignName);
    const numChars = characters.length > 0 ? characters.length : 1;
    const xpPerChar = Math.floor((loot?.totalEncounterXp || 0) / numChars);
    const lootItems = filterNoLootSentinel(loot?.lootEntries);

    // Loot-ledger name law (backlog 2026-12-06 BK, parity with the manual
    // Award lane): the closing roster keeps the board's saved-encounter stamp
    // (top-level spread), so auto-awards over an EB-joined board name the real
    // encounter; an un-stamped board keeps the generic 'Combat' label.
    const awardEncounterName = resolveLootEncounterName(closingRoster);

    const lootRowWritten = lootItems.length > 0;
    if (lootRowWritten) {
        await logService.addEntry(campaignName, {
            type: 'loot',
            encounterName: awardEncounterName,
            lootItems,
            xpPerChar,
            totalEncounterXp: loot.totalEncounterXp,
        }).catch((e) => { console.error('[autoRewards] loot log failed:', e); });
    }
    // Producer-side suppression (2026-10-29-AC parity with useLootHandlers):
    // the 'loot' row owns the per-line reward record, so the award row keeps
    // only the xp fields — still a rewards record when no loot row was written.
    await logService.addEntry(campaignName, {
        type: 'encounter',
        action: 'loot_awarded',
        encounterName: awardEncounterName,
        xpPerChar,
        totalEncounterXp: loot.totalEncounterXp,
        auto: true,
    }).catch((e) => { console.error('[autoRewards] award log failed:', e); });

    // Normal character-management lane: same runtime 'xp' key the manual
    // Award button writes through.
    for (const charData of characters) {
        const currentXp = getRuntimeValue(charData.name, 'xp', campaignName) || 0;
        setRuntimeValue(charData.name, 'xp', currentXp + xpPerChar, campaignName);
    }

    await logService.addEntry(campaignName, {
        type: 'automation',
        automationType: 'auto_rewards_awarded',
        description: `Auto-rewards at combat close: ${xpPerChar} XP each to ${pluralize(characters.length, 'character')}`
            + ` (encounter ${loot.totalEncounterXp} XP, ${pluralize(lootItems.length, 'loot item')}).`,
    }).catch((e) => { console.error('[autoRewards] audit failed:', e); });

    return { awarded: true, xpPerChar };
}
