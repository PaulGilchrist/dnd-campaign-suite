// The Settlements → map deep-link lane (settlement-maps plan §4 item 5.3) —
// hoisted out of App's body per the EmptyCampaignStage statement-ceiling
// precedent. Owns the create-intent state and the two navigation handlers
// the Settlements row chip rides:
//
//   • handleOpenSettlementMap — the 1-hit landing: the ACTIVATE already
//     happened in Settlements (the GM lane); this is the navigate half, the
//     same mapsView contract the manager's Open row uses;
//   • handleCreateSettlementMap — the 0-hit offer: stage the pre-filled
//     generator intent (settlement type + the 1:1 link + the record's size
//     class — the Phase-6 pre-fill contract) and land on the manager;
//     MapsManager consumes the intent once armed (it opens the generator
//     modal pre-filled).
import { useState, useCallback } from 'react';

export default function useSettlementMapNavigation({ setMapsView, setActiveMapName, setActiveView }) {
  const [settlementMapIntent, setSettlementMapIntent] = useState(null);

  const handleOpenSettlementMap = useCallback((mapRow) => {
    setMapsView({ type: 'map', mapName: mapRow.slug, mapDisplayName: mapRow.name });
    setActiveMapName(mapRow.slug);
    setActiveView('mapsManager');
  }, [setMapsView, setActiveMapName, setActiveView]);

  const handleCreateSettlementMap = useCallback((settlementName, sizeClass) => {
    setSettlementMapIntent({ type: 'settlement', settlementId: settlementName, sizeClass });
    // The manager LISTING must be armed alongside the view (the
    // handleMapsClick lockstep law): arriving from another view, mapsView can
    // still be 'none' — and MapsAreaView renders null for the GM on 'none'.
    setMapsView({ type: 'manager' });
    setActiveView('mapsManager');
  }, [setMapsView, setActiveView]);

  const consumeCreateIntent = useCallback(() => setSettlementMapIntent(null), []);

  return { settlementMapIntent, handleOpenSettlementMap, handleCreateSettlementMap, consumeCreateIntent };
}
