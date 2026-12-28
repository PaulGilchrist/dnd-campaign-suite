import { useState, useEffect, useCallback, useRef } from 'react';
import { loadSettlementBoard } from '../../../services/campaign/settlementsService.js';
import { loadNpcBoard } from '../../../services/npcs/npcsService.js';
import { loadQuestBoard } from '../../../services/campaign/questsService.js';
import { loadFactionStandings } from '../../../services/campaign/factionsService.js';
import { loadDungeons } from '../../../services/campaign/dungeonsService.js';
import { loadEncounters } from '../../../services/encounters/encountersService.js';
import { isLocalhostBrowser } from '../../../services/ui/isLocalhostBrowser.js';

// The dungeons lane is GM-only (no player board read — owner ruling
// 2026-12-26). A visitor fetch of /dungeons would 403 and the service would log
// a spurious error, so the story loader returns an EMPTY lane for visitors —
// the popover honestly omits the dungeon section. GMs fetch the full lane.
const loadDungeonsForStory = async (campaignName) => {
  if (!isLocalhostBrowser()) return [];
  const data = await loadDungeons(campaignName);
  return data.dungeons || [];
};

// The encounters lane follows the dungeons law exactly (encounter-map-bindings
// Phase 2): GM-only in the story surfaces — a visitor gets the EMPTY lane
// (never a fetch of the GM face), so the popover's encounter section is a
// GM-only face. The server already filters drafts by origin; this gate keeps
// the visitor off the GM list entirely.
const loadEncountersForStory = async (campaignName) => {
  if (!isLocalhostBrowser()) return [];
  const data = await loadEncounters(campaignName);
  return data.encounters || [];
};

/**
 * POI story data (map-campaign-weave plan §2-3) — the field-whitelisted BOARD
 * lanes behind the map's story surfaces (POI popover, quest pins, faction/NPC
 * chips). Four lanes are visitor-open (the quests.js /board + factions.js
 * /standings pattern; settlements + npcs gained their board lanes in the same
 * change), so GM and player tabs render from ONE code path. The FIFTH and
 * SIXTH lanes — dungeons (dungeons-lane plan Phase 2) and encounters
 * (encounter-map-bindings Phase 2) — are GM-only (no board read; owner
 * ruling 2026-12-26): loadDungeonsForStory / loadEncountersForStory return an
 * empty lane for visitors (never a 403), so the popover's dungeon and
 * encounter sections are GM-only faces.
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
  dungeons: 'dungeons-list',
  encounters: 'encounters-list',
};

const LANE_LOADERS = {
  settlements: loadSettlementBoard,
  npcs: loadNpcBoard,
  quests: loadQuestBoard,
  factions: loadFactionStandings,
  // LAST TWO on purpose — the mount effect destructures the allSettled results
  // positionally, so the lane order here is the destructure order there.
  dungeons: loadDungeonsForStory,
  encounters: loadEncountersForStory,
};

const EMPTY_LANES = { settlements: [], npcs: [], quests: [], factions: [], dungeons: [], encounters: [] };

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
  const laneGenRef = useRef({ settlements: 0, npcs: 0, quests: 0, factions: 0, dungeons: 0, encounters: 0 });

  useEffect(() => {
    let cancelled = false;
    loadedCampaignRef.current = campaignName;
    setLanes(EMPTY_LANES);
    // Claim the latest generation for ALL lanes before issuing, so a
    // refreshLane interleaving mid-mount supersedes the mount's rows lane
    // by lane.
    const generation = {
      settlements: ++laneGenRef.current.settlements,
      npcs: ++laneGenRef.current.npcs,
      quests: ++laneGenRef.current.quests,
      factions: ++laneGenRef.current.factions,
      dungeons: ++laneGenRef.current.dungeons,
      encounters: ++laneGenRef.current.encounters,
    };
    Promise.allSettled(Object.values(LANE_LOADERS).map((load) => load(campaignName)))
      .then((results) => {
        if (cancelled || loadedCampaignRef.current !== campaignName) return;
        const [settlements, npcs, quests, factions, dungeons, encounters] = results.map((r) => (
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
          dungeons: laneGenRef.current.dungeons === generation.dungeons ? dungeons : prev.dungeons,
          encounters: laneGenRef.current.encounters === generation.encounters ? encounters : prev.encounters,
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