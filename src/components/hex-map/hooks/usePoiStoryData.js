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
  // Per-lane request-generation counters (SESSION 21 addendum 9 ruling):
  // loadedCampaignRef discriminates campaign IDENTITY, but two overlapping
  // reads for the SAME campaign (back-to-back list frames on one lane, a
  // frame racing the mount board load) share the name — the earlier-issued,
  // slower response can still win by resolution order. A monotonic request
  // sequence per lane (NOT a clock): only the LATEST issued read for a lane
  // may set that lane's rows. PER-LANE on purpose: the mount load is one
  // allSettled over all four lanes while refreshLane supersedes ONE lane —
  // a single counter would strand the three non-superseded lanes when one
  // lane's refresh interleaves mid-mount.
  const laneGenRef = useRef({ settlements: 0, npcs: 0, quests: 0, factions: 0 });

  useEffect(() => {
    let cancelled = false;
    loadedCampaignRef.current = campaignName;
    setLanes(EMPTY_LANES);
    // Claim the latest generation for ALL FOUR lanes before issuing, so a
    // refreshLane interleaving mid-mount supersedes the mount's rows lane
    // by lane.
    const generation = {
      settlements: ++laneGenRef.current.settlements,
      npcs: ++laneGenRef.current.npcs,
      quests: ++laneGenRef.current.quests,
      factions: ++laneGenRef.current.factions,
    };
    Promise.allSettled(Object.values(LANE_LOADERS).map((load) => load(campaignName)))
      .then((results) => {
        if (cancelled || loadedCampaignRef.current !== campaignName) return;
        const [settlements, npcs, quests, factions] = results.map((r) => (
          r.status === 'fulfilled' ? r.value : []
        ));
        // Per-lane latest-wins: a lane whose generation moved (a refreshLane
        // issued after this mount began) keeps the rows that lane's newer
        // request already applied; the other lanes mount as normal.
        setLanes((prev) => ({
          settlements: laneGenRef.current.settlements === generation.settlements ? settlements : prev.settlements,
          npcs: laneGenRef.current.npcs === generation.npcs ? npcs : prev.npcs,
          quests: laneGenRef.current.quests === generation.quests ? quests : prev.quests,
          factions: laneGenRef.current.factions === generation.factions ? factions : prev.factions,
        }));
      });
    return () => { cancelled = true; };
  }, [campaignName]);

  const refreshLane = useCallback((lane) => {
    const load = LANE_LOADERS[lane];
    if (!load || !campaignName) return;
    const generation = ++laneGenRef.current[lane];
    load(campaignName).then((rows) => {
      if (loadedCampaignRef.current !== campaignName) return;
      if (laneGenRef.current[lane] !== generation) return;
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