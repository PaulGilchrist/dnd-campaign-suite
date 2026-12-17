/**
 * Level 5 Phase 3 (plan §9.4) — confirmed world-keeper proposal apply.
 *
 * The referee console calls this ONLY after a human confirm. Confirmed
 * payloads ride the SAME lanes the GM's own actions ride:
 *  - recap / rumor / event / npc_dialogue → campaign log entry (the log
 *    IS the record of the fiction; mutates nothing else)
 *  - quest_draft → the normal quests CRUD lane (loadQuests → append →
 *    saveQuests, exactly what the Quest Manager does), stamped as
 *    AI-drafted so provenance is visible in the ledger
 * Nothing here runs unconfirmed. Audit contract (exact): any proposal passing
 * the guard below audit-logs as ai_world_applied — applied or refused (unknown
 * kinds refuse WITH a row). Null/missing-kind and needs_human proposals are
 * dismissal-only by design (the console gates the needs_human card to Dismiss —
 * no Confirm exists): they return BEFORE audit() — nothing was proposed and
 * nothing applied, so no row is written to any lane.
 */
import { addEntry } from '../ui/logService.js'
import { loadQuests, saveQuests } from '../campaign/questsService.js'
import utils from '../ui/utils.js'
import { applyFailureDetail } from './applyFailureCopy.js'

function audit(campaignName, proposal, outcome, detail) {
    return addEntry(campaignName, {
        type: 'ai_world_applied',
        characterName: 'AI world keeper',
        description: `AI world keeper ${outcome}: ${proposal.kind} — ${String(detail).slice(0, 220)}`,
    }).catch((e) => { console.error('[applyWorldProposal:audit]', e) })
}

async function addQuestDraft(campaignName, proposal) {
    const quests = await loadQuests(campaignName)
    const quest = {
        // Every Quests CRUD consumer keys rows by id (list key, DELETE route,
        // edit-map match) — stamp one exactly like the manual create lane
        // (Quests.jsx handleSave) or the row is undeletable and collides.
        id: utils.safeUuid(),
        name: proposal.name,
        status: 'active',
        description: proposal.description,
        rewards: proposal.rewards || '',
        notes: 'AI-drafted — confirmed by the referee',
    }
    await saveQuests(campaignName, [...(quests || []), quest])
    // Receipt copy (backlog YB 2026-11-13): the row lands LIVE in the ledger
    // (status active, no draft flag), so the receipt must say so plainly —
    // never wording that implies draft-pending-approval semantics.
    return { applied: true, detail: `quest '${proposal.name}' added directly to the ledger` }
}

function narrativeApply(campaignName, proposal) {
    const who = proposal.kind === 'npc_dialogue' ? `${proposal.npcName}: ` : ''
    return { applied: true, detail: `${who}${String(proposal.text || '').slice(0, 400)}` }
}

const KIND_APPLY = {
    quest_draft: addQuestDraft,
    recap: narrativeApply,
    rumor: narrativeApply,
    event: narrativeApply,
    npc_dialogue: narrativeApply,
}

/**
 * @param {{ campaignName: string, proposal: object }} args
 * @returns {Promise<{applied:boolean, detail:string}>}
 */
export async function applyWorldProposal({ campaignName, proposal }) {
    if (!proposal || !proposal.kind || proposal.kind === 'needs_human') {
        return { applied: false, detail: proposal?.text || 'no proposal to apply' }
    }
    const apply = KIND_APPLY[proposal.kind]
    let result
    if (!apply) {
        result = { applied: false, detail: `unknown kind '${proposal.kind}' — refused` }
    } else {
        try {
            result = await apply(campaignName, proposal)
        } catch (e) {
            console.error('[applyWorldProposal]', e)
            result = { applied: false, detail: applyFailureDetail(e) }
        }
    }
    if (result.applied && proposal.kind !== 'quest_draft') {
        await addEntry(campaignName, {
            type: 'narrative',
            // The AI narrates AS the GM (owner ruling 2026-11-21): this lane
            // runs on the GM machine, and the server manual-author gate
            // requires every narrative row to name a real author.
            characterName: 'GM',
            name: proposal.kind === 'npc_dialogue' ? proposal.npcName : 'World keeper',
            description: result.detail,
        }).catch((e) => { console.error('[applyWorldProposal:log]', e) })
    }
    await audit(campaignName, proposal, result.applied ? 'applied' : 'refused', result.detail)
    return result
}
