/**
 * Class-colour rings (map-visual-polish Phase 3, audit item 16) — the DERIVED
 * ring for player tokens: when a character's token carries no personal
 * cosmetics ring (config/tokenCosmetics.js), the disc wears its CLASS colour
 * instead, so a board reads class identity at a glance instead of a sea of
 * identical blue discs (the audit's "letter-fallback circles plain" finding).
 *
 * Lane rules:
 *   • Derived, never authored — one lookup off the campaign roster's
 *     `class.name`; an unknown or absent class simply wears no ring (the
 *     known-rules palette IS the domain, no invented defaults).
 *   • Cosmetics WIN — a personal ring is a deliberate choice and outranks the
 *     derived one; Players.jsx resolves the single winner before the class
 *     list is built, so the two never fight over the CSS variable.
 *   • Same ring language as cosmetics: the class carries the
 *     --token-ring / --token-ring-deep custom properties and the class name
 *     matches tokenCosmetics.css's `[class*="token-ring-"]` stroke rule, so
 *     the disc stroke, the light-theme deep variant and the drag/selected
 *     override order all come from the ONE existing ring stylesheet.
 */

// Hue separation per the owner's palette ruling (2026-12-09): twelve
// distinguishable slots, bright face for the dark board + deep face for the
// light/paper theme (mirrors the tokenCosmetics.css two-face law).
export const CLASS_RING_PALETTE = {
    barbarian: { bright: '#c2410c', deep: '#7c2d12' },
    bard: { bright: '#d946ef', deep: '#86198f' },
    cleric: { bright: '#e8e0c8', deep: '#6b6250' },
    druid: { bright: '#65a30d', deep: '#3f6212' },
    fighter: { bright: '#b91c1c', deep: '#7f1d1d' },
    monk: { bright: '#0d9488', deep: '#115e59' },
    paladin: { bright: '#eab308', deep: '#854d0e' },
    ranger: { bright: '#16a34a', deep: '#14532d' },
    rogue: { bright: '#64748b', deep: '#334155' },
    sorcerer: { bright: '#f472b6', deep: '#9d174d' },
    warlock: { bright: '#7c3aed', deep: '#4c1d95' },
    wizard: { bright: '#3b82f6', deep: '#1e40af' },
};

/** Class display name → palette slug (letters only, lowercased); null when unknown. */
export function classRingSlug(className) {
    if (typeof className !== 'string') return null;
    const slug = className.toLowerCase().replace(/[^a-z]/g, '');
    return CLASS_RING_PALETTE[slug] ? slug : null;
}

/**
 * The disc's class-ring CSS class for a roster character row, or null when the
 * character (or its class) is absent/unknown. The `token-ring-` prefix makes
 * the tokenCosmetics.css stroke + light-theme rules pick it up untouched.
 */
export function classRingClass(character) {
    const slug = classRingSlug(character?.class?.name);
    return slug ? `token-ring-class-${slug}` : null;
}
