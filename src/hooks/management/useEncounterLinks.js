// Encounter dungeon/quest links (dungeons-lane plan Phase 1) — the state +
// lane-loading seam for the Encounter Builder's Links section, hoisted out of
// EncounterBuilder's body per its statement-ceiling (the same hoist precedent
// as usePoiWeave / App's map-navigation hooks).
//
// The encounter is the REFERENCING side: dungeonId (a dungeons-lane row name)
// + questIds (quest row uuids) ride the saved encounter row. The dropdown
// options read the GM-only dungeons + quests lanes (the builder view is
// localhostOnly, so both are reachable); a failed leg leaves the options empty
// (the service owns the one console line).
import { useState, useEffect } from 'react';
import { loadDungeons } from '../../services/campaign/dungeonsService.js';
import { loadQuests } from '../../services/campaign/questsService.js';

export default function useEncounterLinks(campaignName) {
  const [dungeonId, setDungeonId] = useState('');
  const [questIds, setQuestIds] = useState([]);
  const [roomId, setRoomId] = useState('');
  const [dungeonOptions, setDungeonOptions] = useState([]);
  const [questOptions, setQuestOptions] = useState([]);

  useEffect(() => {
    if (!campaignName) return undefined;
    let cancelled = false;
    loadDungeons(campaignName)
      .then((data) => { if (!cancelled) setDungeonOptions(data.dungeons || []); })
      .catch(() => { if (!cancelled) setDungeonOptions([]); });
    loadQuests(campaignName)
      .then((rows) => { if (!cancelled) setQuestOptions(rows); })
      .catch(() => { if (!cancelled) setQuestOptions([]); });
    return () => { cancelled = true; };
  }, [campaignName]);

  return {
    dungeonId, setDungeonId,
    questIds, setQuestIds,
    roomId, setRoomId,
    dungeonOptions, questOptions,
  };
}
