/**
 * Level 5 (L5-002) — persistence wrapper for economy charging (plan §7.2/§7.3).
 *
 * Bridges the pure turnState math to the runtime store, mirroring the
 * applyTurnStateTransition persistence pattern in navigationHandlers
 * (cloneDeep + setRuntimeValue('campaign','turnState')) so charges ride the
 * same SSE broadcast as turn transitions.
 *
 * Off-switches: enforcement off ⇒ every function is a zero-write no-op —
 * the L1–4 guarantee, refunds included. actionEconomy gates slot charges
 * AND refunds (off never charged ⇒ nothing for this bridge to refund —
 * refundSlot refuses false, symmetric with chargeSlot; fix#62 adjudication
 * of the doc/impl divergence, honest-pin #989 flipped to doc-conform).
 * movementBudget gates movement charges. The modal-cancel / GM-correction
 * un-charge seam (turnState.js refund, L5-002) is honored only WHILE
 * actionEconomy enforcement is on.
 */
import { cloneDeep } from 'lodash'
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { spend, refund, spendMovement } from './turnState.js'
import { isChargeableBucket } from './automation/classifyBucket.js'

function enforcementFlag(flag) {
    const enforcement = getRuntimeValue('campaign', 'enforcement')
    return !!(enforcement && enforcement.mode === 'on' && enforcement[flag])
}

function persist(next, campaignName) {
    setRuntimeValue('campaign', 'turnState', next, campaignName)
}

/**
 * Charge one economy slot for a creature. Returns true when the slot was
 * charged. Refuses (false) when enforcement/economy is off, the bucket is
 * free, or the budget is exhausted (race backstop — the caller gated first).
 */
export function chargeSlot({ creatureName, bucket, campaignName }) {
    if (!creatureName || !campaignName) return false
    if (!enforcementFlag('actionEconomy')) return false
    if (!isChargeableBucket(bucket)) return true // free actions "succeed" without writing
    const ts = cloneDeep(getRuntimeValue('campaign', 'turnState') || {})
    const res = spend(ts, creatureName, bucket)
    if (!res.ok) return false
    persist(res.turnState, campaignName)
    return true
}

/**
 * G8a=B (lane GY, owner ruling 2026-11-30) — read-only charge FORECAST for
 * confirm-time denial. chargeSlot's boolean return cannot distinguish
 * "refused: economy exhausted" from "no-op: enforcement off" (both false),
 * and its two truthiness-checking consumers (assertCanAct.js:191,
 * opportunityTrigger.js:126) pin that shape — so instead of re-typing the
 * return, this pure predicate reads the same seams chargeSlot does and
 * classifies them:
 *   'inactive'   — enforcement/actionEconomy off or unusable args: a charge
 *                  is a zero-write no-op; callers must NOT deny on this.
 *   'available'  — a chargeSlot call right now would report success
 *                  (free/special buckets count as available, mirroring the
 *                  "succeed without writing" leg).
 *   'exhausted'  — enforcement ON, chargeable bucket, budget spent:
 *                  chargeSlot would refuse; a gated affordance must refuse
 *                  the action instead of silently spending nothing.
 * Pure: reads the store, cloneDeep's it (same posture as chargeSlot), never
 * persists, zero writes.
 */
export function chargeSlotState({ creatureName, bucket, campaignName }) {
    if (!creatureName || !campaignName) return 'inactive'
    if (!enforcementFlag('actionEconomy')) return 'inactive'
    if (!isChargeableBucket(bucket)) return 'available'
    const ts = cloneDeep(getRuntimeValue('campaign', 'turnState') || {})
    return spend(ts, creatureName, bucket).ok ? 'available' : 'exhausted'
}

/**
 * Un-charge one economy slot at the modal-cancel / GM-correction seam.
 * Enforcement off ⇒ false with zero writes (nothing was ever charged here);
 * on ⇒ false only when nothing is spent to refund (no phantom credit).
 */
export function refundSlot({ creatureName, bucket, campaignName }) {
    if (!creatureName || !campaignName) return false
    if (!enforcementFlag('actionEconomy')) return false
    if (!isChargeableBucket(bucket)) return true
    const ts = cloneDeep(getRuntimeValue('campaign', 'turnState') || {})
    const res = refund(ts, creatureName, bucket)
    if (!res.ok) return false
    persist(res.turnState, campaignName)
    return true
}

/** Charge movement feet on drop. Returns feet actually charged (may be 0). */
export function chargeMovement({ creatureName, feet, campaignName }) {
    if (!creatureName || !campaignName) return 0
    if (!enforcementFlag('movementBudget')) return 0
    const ts = cloneDeep(getRuntimeValue('campaign', 'turnState') || {})
    const res = spendMovement(ts, creatureName, feet)
    if (!res.ok || res.feetCharged === 0) return 0
    persist(res.turnState, campaignName)
    return res.feetCharged
}
