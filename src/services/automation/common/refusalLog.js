// W13=A (owner ruling 2026-11-30): fleet-wide refusal-row pattern for PLAYER-FACING
// refusals. A table event a player/GM experiences — a feature/spell press blocked by
// the rules (resource spent, prerequisite missing, economy exhausted) — must surface
// as a user-visible campaign-log row alongside its popup, mirroring the exemplar
// family (maze_refused / material_refused / warding_bond_refused in
// useSpellMetamagicGates.js, forcecage_teleport_refused in forcecageHandler.js,
// wild_shape_refused in buffHandler.js). Developer-only data-hole guards (unparseable
// authored durations, fabricate-bans) STAY console-only — never route those here.
//
// Row shape (byte-consistent with the exemplars):
//   type 'automation' · automationType '<feature-slug>_refused' · machine `reason`
//   token · characterName · abilityName · human description naming the blocked
//   action + the why, ending "Nothing spent." (every call site here sits BEFORE its
//   resource spend) · timestamp. The addEntry rejection stays a console.error — a
//   failed refusal row never blocks the refusal itself.
import { addEntry } from '../../ui/logService.js';

/**
 * Canonical feature slug: lowercase, apostrophes dropped (Cloud's Jaunt →
 * clouds_jaunt, per the giantAncestryUtils precedent), non-alphanumerics collapse
 * to single underscores, no edge underscores. Fallback 'action' mirrors
 * noTargetRefusal.buildNoTargetRefusalLog.
 */
export function featureSlug(name) {
    return String(name || 'action').toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'action';
}

/**
 * Write one `<feature-slug>_refused` campaign-log row. `why` is the human-readable
 * clause naming the blocker ("no Channel Divinity charges remaining."); the helper
 * frames it as `<featureName> refused: <why> Nothing spent.`
 */
export function logFeatureRefusal(campaignName, { featureName, characterName, reason, why }) {
    const automationType = `${featureSlug(featureName)}_refused`;
    // Promise.resolve wraps the mock-reset hazard (vi resetMocks can leave
    // addEntry returning undefined in tests) — production addEntry always
    // returns a Promise; behavior is identical either way.
    return Promise.resolve(addEntry(campaignName, {
        type: 'automation',
        automationType,
        reason,
        characterName,
        abilityName: featureName,
        description: `${featureName} refused: ${why} Nothing spent.`,
        timestamp: Date.now(),
    })).catch((e) => { console.error(`[refusalLog:${automationType}]`, e); });
}
