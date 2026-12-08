// Combat narration context (Phase 1, owner decision 2026-12-07) — the shared
// narration state (mode / setNarrationMode / aiReady) between the app-level
// provider (components/narration/NarrationProvider.jsx) and its consumers
// (NarrationControl). The audio lane's lifetime is the CAMPAIGN SESSION —
// sound outlives every view switch, like the persistent MusicPlayer
// (App.jsx: "the view outlet unmounts views on switch, which used to destroy
// the player and cut audio"). The inert default keeps bare renders honest:
// an OFF button that does nothing outside a provider (Initiative unit tests
// and any view-rendered consumer). DiceRollContext precedent — pure module,
// no components (react-refresh law).

import { createContext, useContext } from 'react';

const INERT_NARRATION = { mode: 'off', setNarrationMode: () => {}, aiReady: null, ttsReady: null, probeTtsEngine: () => {} };

export const NarrationContext = createContext(INERT_NARRATION);

export function useNarrationControl() {
    return useContext(NarrationContext);
}
