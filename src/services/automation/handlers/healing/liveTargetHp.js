// Display-side twin of the heal WRITE-lane HP-truth law (playbook §80): heals
// commit to the character bucket `currentHitPoints` (modifyHitPoints' player
// branch + HealingPoolModal's dice commit) and NEVER move the combatSummary
// creature row, so cs row HP goes stale after real heals (EH 2026-11-13 GET-
// proved drift: row 100 vs bucket 134). Heal-target choosers must therefore
// read the bucket FIRST and use the row only as FALLBACK when bucket data is
// missing. Monsters carry their HP truth on the cs row and have no runtime HP
// keys at all, so for them the bucket read is null and the row fallback wins —
// the same precedence the target modal (opened one click later) resolves with,
// which closes the chooser-vs-modal HP contradiction.
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { healTargetIsDead } from '../../../shared/hpModifier.js';
import utils from '../../../ui/utils.js';

// '' and non-numeric bucket values are the app's "no data" fingerprint
// (healingHandler.js selfHealingHpRefusal / massHealUtils resolveStoredCurrentHp
// idiom) — null means "no bucket truth for this half".
function storedNumber(stored) {
    if (stored == null || stored === '') return null;
    const num = Number(stored);
    return Number.isFinite(num) ? num : null;
}

// Returns the display { currentHp, maxHp } pair for a combatSummary creature
// row: bucket `currentHitPoints`/`hitPoints` when available, row values only
// as fallback. Keeps the exact 4-key target shape producers already pin.
// MAX-ONLY INTERLEAVE LAW (bug-heal-picker-interleaved-hp-pair, 2026-12-04):
// a bucket carrying `hitPoints` WITHOUT `currentHitPoints` (the CharSheet
// mount seed POSTs max alone before the async party-stats seed lands, and a
// scoped PATCH or whole-bucket replace can thin one) must NEVER mix its max
// with the row's `currentHp` — on a campaign-select-baked 1/1 skeleton row a
// full-HP character painted `1 of 143 HP (1%)`, the `At full HP` vacancy cue
// suppressed while the commit lane honestly refused. The modal's hasHpValues
// guard only catches the current>max direction, so a half-baked max bucket
// suppresses the WHOLE pair here: both halves null, and every consumer (chip,
// percent lane, aria segment, cue, the hasHpTruth commit gates) degrades to
// the bare-name face — the same no-facts render the inverted-pair law ships.
// The reverse direction stays bucket-current + row-max FALLBACK by design
// (playbook mirror law: thin {currentHitPoints} buckets must tolerate a
// missing max; the honest `60 of 112` dwell face rides it).
export function resolveLiveTargetHp(creature) {
    const bucketCurrentHp = storedNumber(getRuntimeValue(creature.name, 'currentHitPoints'));
    const bucketMaxHp = storedNumber(getRuntimeValue(creature.name, 'hitPoints'));
    if (bucketMaxHp !== null && bucketCurrentHp === null) {
        return { currentHp: null, maxHp: null };
    }
    return {
        currentHp: bucketCurrentHp ?? creature.currentHp,
        maxHp: bucketMaxHp ?? creature.maxHp,
    };
}

// Dead-row stamp (bug-heal-lanes-revive-dead-creatures, 2026-12-06): heal
// choosers must not present a dead creature as a selectable heal target.
// Candidates whose LIVE board row is dead-to-healing (canonical
// healTargetIsDead verdict — monster row at 0 HP, PC with the terminal isDead
// latch; a dying/stable 0-HP PC stays alive-to-healing) gain `dead: true`;
// living and row-less candidates stay byte-identical (producers pin the exact
// target shapes). The stamp mirrors the shared heal seam's refusal predicate,
// so the cue can never contradict the post-commit enforcement — and unlike
// the `At full HP` vacancy cue (informs only) the modal renders dead rows
// DISABLED, because the commit could never land a heal there anyway.
export function markDeadHealTargets(creatureTargets, campaignName) {
    let cs = null;
    try { cs = getCombatSummary(campaignName); } catch { /* no board — nothing to stamp */ }
    if (!cs?.creatures) return creatureTargets;
    return creatureTargets.map(target => (
        healTargetIsDead(cs, target.name, campaignName) ? { ...target, dead: true } : target
    ));
}

// Re-anchor a heal chooser's candidate list onto the LIVE board (moved from
// HandOfHealingModal, LC 2026-11-14 picker-stage echo law, shared 2026-12-04
// run AO vacancy-cue improve so the spell-picker heal lanes ride the same
// leaf): each `{ name, ... }` candidate gains its bucket-first {currentHp,
// maxHp} pair from the current combatSummary row. Candidates with no live row
// (cache absent, left the board) keep their snapshot values byte-identically,
// and a name-only candidate with no row stays name-only — honest degradation
// to the bare-name face, never a fabricated HP pair. Every consumer of this
// leaf is a HEAL picker, so the anchor pass also stamps dead candidates
// (markDeadHealTargets) for the disabled-row cue.
export function reanchorTargetsToLiveBoard(creatureTargets, campaignName) {
    let cs = null;
    try { cs = getCombatSummary(campaignName); } catch { /* no board — snapshot stands */ }
    const rows = cs?.creatures;
    if (!Array.isArray(rows)) return creatureTargets;
    return markDeadHealTargets(creatureTargets.map(target => {
        const row = rows.find(c => utils.getName(c.name) === utils.getName(target.name));
        if (!row) return target;
        const { currentHp, maxHp } = resolveLiveTargetHp(row);
        return { ...target, currentHp: currentHp ?? target.currentHp, maxHp: maxHp ?? target.maxHp };
    }), campaignName);
}
