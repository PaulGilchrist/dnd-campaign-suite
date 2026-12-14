/**
 * Level 5 Phase 3 (L5-005, plan §9.2) — AI client wrappers (thin transport).
 *
 * Talks to the server-side AI referee endpoints (server/routes/campaigns-ai.js).
 * The proposal comes back schema-validated; NOTHING is applied here — the
 * referee console confirms, then routes through applyRuling.js which walks
 * the SAME lanes a human click walks (Principle 3).
 */

import { narrationTimeoutMs } from './narrationTimeout.js';

export async function getAiStatus(campaignName) {
    const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/status`)
    if (!res.ok) throw new Error(`ai status returned ${res.status}`)
    return res.json()
}

/**
 * Ask the referee for a ruling. actorStats is the compact projection from
 * actorStats.js (backlog 2026-10-31: stat-blind dice rulings) — omitted from
 * the body when absent, so non-projection asks stay byte-identical.
 * A NETWORK rejection (server down, hiccup) degrades to the SAME ok:false
 * shape the server path produces — refineEntity/dressMapProposal/askAiNarrate
 * are the in-file precedents — so BOTH consumers' error lanes (AiAskConsole's
 * notice, AiReadinessPanel's fail chip) surface it and release their busy
 * state instead of freezing (fixpass#96 follow-on family).
 * @returns {Promise<{ok:boolean, ruling?:object, code?:string, mode?:string}>}
 */
export async function askAiReferee({ campaignName, action, characterName, actorStats = null }) {
    try {
        const payload = { action, characterName }
        if (actorStats) payload.actorStats = actorStats
        const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/referee`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        })
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
        if (!res.ok) return { ok: false, code: res.status === 403 ? 'AI_OFF' : 'AI_ERROR', error: data.error }
        return data
    } catch (e) {
        return { ok: false, code: 'AI_ERROR', error: String(e.message || e) }
    }
}

/**
 * §9.3 — ask the AI director to decide an NPC's turn (proposal only).
 * A NETWORK rejection (server down, hiccup) degrades to the SAME ok:false
 * shape the server path produces — refineEntity is the in-file precedent —
 * so AiDirectorPanel's ask releases askingRef + busy and surfaces the
 * notice: pre-fix the throw skipped the release, askingRef latched TRUE and
 * every future ask early-returned — the panel was permanently dead for the
 * mount (fixpass#96 follow-on family, the census PRIORITY face).
 */
export async function askNpcDirector({ campaignName, creatureName }) {
    try {
        const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/director`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ creatureName }),
        })
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
        if (!res.ok && !data.code) return { ok: false, code: res.status === 403 ? 'AI_OFF' : 'AI_ERROR', error: data.error }
        return data
    } catch (e) {
        return { ok: false, code: 'AI_ERROR', error: String(e.message || e) }
    }
}

/**
 * Combat narration (owner decision 2026-12-07) — ONE spoken sentence for one
 * validated combat event, for the initiative tracker's per-client narration.
 * Ephemeral generation: the narrator hook falls back to its deterministic
 * template line on ANY failure (code AI_OFF/AI_ERROR/throw/timeout) — the
 * table never stalls on the model. Unlike askNpcDirector/askReferee this lane
 * answers EVERY origin (the §12 localhost-authority exception is documented
 * in server/routes/campaigns-ai-narrate.js); the abort bound below is the
 * client half of the two-sided timeout law (allowed no-timers category:
 * network fetch timeout). The budget is NOT a blind constant: pass the
 * campaign's aiConfig and the abort derives from it via the shared
 * narrationTimeoutMs() (src/services/ai/narrationTimeout.js) — the SAME
 * formula the server's model call uses, so a slow-but-healthy (cold) model
 * never aborts client-side before the campaign's own budget (run BU 2026-12-08).
 * @returns {Promise<{ok:boolean, text?:string, code?:string, error?:string}>}
 */
export async function askAiNarrate({ campaignName, event, aiConfig = null }) {
    const controller = new AbortController()
    // Bounds the narration REQUEST only (a failed request, never a game
    // decision) — the narrator falls back to its template line on abort.
    const timeout = setTimeout(() => controller.abort(), narrationTimeoutMs(aiConfig)) // fetch timeout
    try {
        const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/narrate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ event }),
            signal: controller.signal,
        })
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
        if (!res.ok) return { ok: false, code: res.status === 403 ? 'AI_OFF' : 'AI_ERROR', error: data.error }
        return data
    } catch (e) {
        return { ok: false, code: 'AI_ERROR', error: e.name === 'AbortError' ? 'narration timed out' : String(e.message || e) }
    } finally {
        clearTimeout(timeout)
    }
}

/** §9.4 — ask the AI world keeper for campaign-consistent content (proposal only). */
export async function askWorldKeeper({ campaignName, kind, focus = null }) {
    const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/world`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, focus }),
    })
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
    if (!res.ok && !data.code) return { ok: false, code: res.status === 403 ? 'AI_OFF' : 'AI_ERROR', error: data.error }
    return data
}

/** Server dice oracle (§7.4) — the honest roller when enforcement.serverDice is on. */export async function serverRoll({ campaignName, expression, mode = 'normal', reason = '' }) {
    const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/roll`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expression, mode, reason }),
    })
    if (!res.ok) throw new Error(`server dice refused (${res.status})`)
    return res.json()
}

/**
 * Admin model discovery — asks the LOCAL endpoint (via the server, which
 * attaches the server-local bearer key) for its model list. Returns
 * { ok, models?, error? } so the config row can surface failures honestly.
 * A NETWORK rejection (server down, hiccup) degrades to the SAME
 * { ok:false, error } shape the server path produces — refineEntity is the
 * in-file precedent — so BOTH consumer faces surface: AiReadinessPanel's
 * runEndpoint chip leaves "checking…" for an honest fail, and AiConfigRow's
 * probe effect reaches its existing setModelError branch instead of going
 * silent (fixpass#96 follow-on family).
 */
export async function fetchAiModels({ endpoint, provider }) {
    try {
        const res = await fetch('/api/ai/models', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint, provider }),
        })
        const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }))
        if (!res.ok) return { ok: false, error: data.error || `HTTP ${res.status}` }
        return { ok: true, models: data.models || [] }
    } catch (e) {
        return { ok: false, error: String(e.message || e) }
    }
}

// --- AI Campaign Authoring designer (plan Phase 4) -------------------------
// Thin transport to server/routes/ai-designer.js. Generation lands DRAFTS
// only — the Campaign Builder review flow is what makes content live.

export async function loadDesignerConversation({ campaignName }) {
    const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/designer/conversation`)
    if (!res.ok) throw new Error(`designer conversation returned ${res.status}`)
    return res.json()
}

/**
 * Blank the campaign's designer conversation ledger (backlog 2026-11-07 DJ)
 * through the dedicated clear lane — snapshots and every other campaign file
 * stay untouched. Returns { ok, notes? } so the section can reset from the
 * server's own blank shape.
 * A NETWORK rejection (server down, hiccup) degrades to the SAME
 * { ok:false, error } shape the server path produces — fetchAiModels is the
 * in-file precedent for the codeless shape (this route's 403 is GM-only, not
 * AI-off, so its failures carry no code) — so AiDesignerSection's
 * clearConversation reaches its existing setError strip. Pre-fix the bare
 * fetch REJECTED and the confirm modal's onConfirm (:496) DISCARDED the
 * promise: an unhandled rejection with no error surface (fixpass#97
 * follow-on, the SEVENTH export's silent face — the consumer sets no busy
 * state, so nothing froze; the lane just died silently on network failure).
 */
export async function clearDesignerConversation({ campaignName }) {
    try {
        const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/designer/clear-conversation`, {
            method: 'POST',
        })
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
        if (!res.ok) return { ok: false, error: data.error }
        return data
    } catch (e) {
        return { ok: false, error: String(e.message || e) }
    }
}

/**
 * Persist (or clear, with scope:null) the GM's pending build plan + count
 * edits so view navigation/reload rehydrates the PlanEditor from design-notes.
 * `savedAt` echoes the server stamp this tab loaded (freshness contract,
 * backlog 2026-11-22): the route 409s when it no longer matches the stored
 * plan, and the caller keys its inline conflict notice off `conflict === true`
 * (mirrors the NPC lane's stale-form 409 handling).
 */
export async function saveDesignerPendingPlan({ campaignName, scope, savedAt = null }) {
    const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/designer/pending-plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope, savedAt }),
    })
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
    if (!res.ok) return { ok: false, error: data.error, conflict: data.conflict === true }
    return data
}

// The three designer exports below share one degrade law (fixpass#96
// follow-on family): a NETWORK rejection (server down, hiccup) resolves to
// the SAME ok:false shape the server path produces — refineEntity is the
// in-file precedent — so AiDesignerSection's send/proposePlan/generate
// surface the error strip and release busy instead of freezing.

/**
 * One designer chat turn. Degrades network rejections per the lane law above.
 * @returns {Promise<{ok:boolean, reply?:string, code?:string, error?:string}>}
 */
export async function designerChat({ campaignName, message }) {
    try {
        const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/designer/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message }),
        })
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
        if (!res.ok && !data.code) return { ok: false, code: res.status === 403 ? 'AI_OFF' : 'AI_ERROR', error: data.error }
        return data
    } catch (e) {
        return { ok: false, code: 'AI_ERROR', error: String(e.message || e) }
    }
}

/**
 * Ask for a fresh build-plan proposal. Degrades network rejections per the
 * lane law above.
 * @returns {Promise<{ok:boolean, scope?:object, savedAt?:number, code?:string, error?:string}>}
 */
export async function designerPlan({ campaignName }) {
    try {
        const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/designer/plan`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
        })
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
        if (!res.ok && !data.code) return { ok: false, code: res.status === 403 ? 'AI_OFF' : 'AI_ERROR', error: data.error }
        return data
    } catch (e) {
        return { ok: false, code: 'AI_ERROR', error: String(e.message || e) }
    }
}

/**
 * Draft every planned entity from the pending scope. Degrades network
 * rejections per the lane law above.
 * @returns {Promise<{ok:boolean, created?:object, snapshot?:string, errors?:string[], code?:string, error?:string}>}
 */
export async function designerGenerate({ campaignName, scope }) {
    try {
        const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/designer/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scope }),
        })
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
        if (!res.ok && !data.code) return { ok: false, code: res.status === 403 ? 'AI_OFF' : 'AI_ERROR', error: data.error }
        return data
    } catch (e) {
        return { ok: false, code: 'AI_ERROR', error: String(e.message || e) }
    }
}

/**
 * Phase 6 per-entity refine: PROPOSAL ONLY — the caller feeds the returned
 * replacement into the editor form; the GM's normal save (with their echoed
 * stamp) is what persists, so concurrent-tab 409s keep protecting edits.
 * A NETWORK rejection (server down, hiccup) degrades to the SAME ok:false
 * shape the server path produces — askAiNarrate is the in-file precedent —
 * so the caller's error lane surfaces it and releases its busy state instead
 * of hanging (run2#3066: a stuck "Thinking…" modal).
 * @returns {Promise<{ok:true, replacement}|{ok:false, errors?|code?}>}
 */
export async function refineEntity({ campaignName, kind, entity, instruction }) {
    try {
        const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/refine/${encodeURIComponent(kind)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ entity, instruction }),
        })
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
        if (!res.ok && !data.code) return { ok: false, code: res.status === 403 ? 'AI_OFF' : 'AI_ERROR', error: data.error }
        return data
    } catch (e) {
        return { ok: false, code: 'AI_ERROR', error: String(e.message || e) }
    }
}

/**
 * AI Dress (campaign-authoring residual item 2): PROPOSAL ONLY — the server
 * validates every in-place op against the live map document and returns the
 * op list + human-readable preview + pre-validated merged document. Nothing
 * is saved here; the caller PUTs `updated` through the normal map lane only
 * after the GM applies the preview.
 * A NETWORK rejection (server down, hiccup) degrades to the SAME ok:false
 * shape the server path produces — refineEntity/askAiNarrate are the
 * in-file precedents — so the caller's error lane surfaces it and releases
 * its busy state instead of hanging (fixpass#76 follow-on: the twin of the
 * run2#3066 stuck "Thinking…" modal — AiDressButton.ask releases busy and
 * renders the error strip the moment this resolves).
 * @returns {Promise<{ok:true, map, ops, preview, updated}|{ok:false, errors?|code?}>}
 */
export async function dressMapProposal({ campaignName, mapName, instruction }) {
    try {
        const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/ai/dress/${encodeURIComponent(mapName)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ instruction }),
        })
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
        if (!res.ok && !data.code) return { ok: false, code: res.status === 403 ? 'AI_OFF' : 'AI_ERROR', error: data.error }
        return data
    } catch (e) {
        return { ok: false, code: 'AI_ERROR', error: String(e.message || e) }
    }
}
