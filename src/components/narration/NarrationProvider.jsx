// Combat narration provider (Phase 1, owner decision 2026-12-07) — mounts
// useNarration ONCE per campaign session, ABOVE the view outlet in App.jsx,
// so the spoken-narration lane outlives every view switch (the MusicPlayer
// persistence law: "the view outlet unmounts views on switch, which used to
// destroy the player and cut audio"). Damage rolled from a monster card, a
// character sheet, or any other view still speaks. The header button
// (NarrationControl) is a pure consumer via useNarrationControl — component-
// only file per the react-refresh law.

import { NarrationContext } from '../../hooks/ui/NarrationContext.js';
import useNarration from '../../hooks/ui/useNarration.js';

export function NarrationProvider({ campaignName, children }) {
    const narration = useNarration(campaignName);
    return <NarrationContext.Provider value={narration}>{children}</NarrationContext.Provider>;
}
