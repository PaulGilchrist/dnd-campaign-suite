import { useState, useEffect, useCallback, useRef } from 'react';
import { loadSettlementBoard } from '../../../services/campaign/settlementsService.js';
import { loadNpcBoard } from '../../../services/npcs/npcsService.js';
import { loadQuestBoard } from '../../../services/campaign/questsService.js';
import { loadFactionStandings } from '../../../services/campaign/factionsService.js';

/**
 * POI story data (map-campaign-weave plan §2-3) — the four field-whitelisted
 * BOARD lanes behind the map's story surfaces (POI popover, quest pins,
 * faction/NPC chips). Every lane is visitor-open (the quests.js /board +
 * factions.js /standings pattern; settlements + npcs gained their board
 * lanes in the same change), so GM and player tabs render from ONE code path.
 *
 * Liveness (QuestBoard precedent): the existing `<kind>-list-<campaign>` SSE
 * frames already fan out to every subscriber on the ONE shared connection —
 * HexMap routes them through handleLaneFrame, which RE-FETCHES the changed
 * lane (never merges the frame row: the frame can carry GM draft rows the
 * board lane would filter, and the refetch is the whitelist-honest face). A
 * quest flipped to Completed therefore flips its map pin + popover badge live,
 * with no reload and no second EventSource (one-connection law).
 *
 * Fail-soft: a lane that fails to load stays empty — the popover honestly
 * omits that section and pins stay hidden; the services own the one console
 * line per failed leg.
 */

// lane → the SSE list-frame prefix that invalidates it (server routes publish
// `<prefix>-<campaign>` on every mutation of the lane).
const LANE_FRAME_PREFIXES = {
  settlements: 'settlements-list',
  npcs: 'npcs-list',
  quests: 'quests-list',
  factions: 'factions-list',
};

const LANE_LOADERS = {
  settlements: loadSettlementBoard,
  npcs: loadNpcBoard,
  quests: loadQuestBoard,
  factions: loadFactionStandings,
};

const EMPTY_LANES = { settlements: [], npcs: [], quests: [], factions: [] };

export default function usePoiStoryData(campaignName) {
  const [lanes, setLanes] = useState(EMPTY_LANES);
  // The campaign this instance last loaded for — a late refreshLane resolve
  // from a superseded campaign never lands (the effect resets + reloads).
  const loadedCampaignRef = useRef(campaignName);

  useEffect(() => {
    let cancelled = false;
    loadedCampaignRef.current = campaignName;
    setLanes(EMPTY_LANES);
    Promise.allSettled(Object.values(LANE_LOADERS).map((load) => load(campaignName)))
      .then((results) => {
        if (cancelled || loadedCampaignRef.current !== campaignName) return;
        const [settlements, npcs, quests, factions] = results.map((r) => (
          r.status === 'fulfilled' ? r.value : []
        ));
        setLanes({ settlements, npcs, quests, factions });
      });
    return () => { cancelled = true; };
  }, [campaignName]);

  const refreshLane = useCallback((lane) => {
    const load = LANE_LOADERS[lane];
    if (!load || !campaignName) return;
    load(campaignName).then((rows) => {
      if (loadedCampaignRef.current !== campaignName) return;
      setLanes((prev) => ({ ...prev, [lane]: rows }));
    }).catch(() => { /* the service logged the one line; keep the last rows */ });
  }, [campaignName]);

  // Route ONE SSE frame (HexMap's existing handleSSEEvent) to the lane it
  // invalidates. Frames for other lanes/campaigns are inert here.
  const handleLaneFrame = useCallback((event) => {
    const key = event?.key;
    if (!key || !campaignName) return;
    for (const [lane, prefix] of Object.entries(LANE_FRAME_PREFIXES)) {
      if (key === `${prefix}-${campaignName}`) {
        refreshLane(lane);
        return;
      }
    }
  }, [campaignName, refreshLane]);

  return { lanes, handleLaneFrame };
}