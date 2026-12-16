// @maintained-by-ai 2026-12-16
// Roster-portrait resolution shared by the 3D diorama wrappers (indoor
// Map3D.jsx + settlement Settlement3D.jsx): a token row carries {id, name}
// and NOTHING else, so the portrait is joined from the campaign roster by
// NAME and resolved to a URL the TextureLoader can fetch — campaign-relative
// or absolute http. Extracted from Map3D.jsx verbatim when Phase 5 of the
// settlement-maps plan gave the settlement board its own 3D view.
export function computePlayerAvatars(players, characters, campaignName) {
    const avatars = {};
    for (const player of players || []) {
        const character = (characters || []).find((c) => c.name === player.name);
        const relativePath = character?.imagePath;
        if (!relativePath) continue;
        if (relativePath.startsWith('http')) {
            avatars[player.id] = relativePath;
        } else if (campaignName) {
            avatars[player.id] = `campaigns/${campaignName}/${relativePath}`;
        }
    }
    return avatars;
}
