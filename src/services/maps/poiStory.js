// POI story bindings — the pure read helpers over the map document's POI rows
// and the four board lanes (map-campaign-weave plan §1–3).
//
// Binding shape (server-validated by poiBindingShapeError in maps.js — the
// canonical UNBOUND shape is the key's ABSENCE; there is no second shape):
//   settlementId?  string   — settlements lane row name (idField 'name')
//   questIds?      string[] — quests lane row ids (uuids)
//   npcIds?        string[] — npcs lane row names (idField 'name')
//   factionTags?   string[] — factions lane row ids
//
// The popover/pins/trail render SOLELY off these helpers — never off raw row
// fields — so a dangling binding id (an entity deleted after the GM bound it)
// resolves to nothing and the surface honestly omits that section instead of
// rendering a ghost.

// True when a POI row carries at least one binding field (the row-LEVEL test —
// resolution happens in buildPoiStory, so a bound-but-dangling POI still reads
// as bound here: the GM authored a link and the card should say something).
export function hasAnyBinding(poi) {
  if (!poi) return false;
  return !!poi.settlementId
    || (Array.isArray(poi.questIds) && poi.questIds.length > 0)
    || (Array.isArray(poi.npcIds) && poi.npcIds.length > 0)
    || (Array.isArray(poi.factionTags) && poi.factionTags.length > 0);
}

const stringList = (value) => (Array.isArray(value) ? value.filter((entry) => typeof entry === 'string' && entry !== '') : []);

// The bind-editor apply merge (settlement-maps plan §4 item 5.4 generalizes
// this past POI rows): copy the row, write each binding key when the draft
// carries one and DELETE the key when it doesn't — the canonical unbound
// shape is absence, so the stored row and the in-memory row never carry a
// second "empty" shape (the usePoiWeave law, now shared by the POI menu and
// the settlement building inspector).
export function rowWithBindings(row, draft) {
  const next = { ...row };
  if (draft.settlementId) next.settlementId = draft.settlementId; else delete next.settlementId;
  if (draft.questIds.length > 0) next.questIds = [...draft.questIds]; else delete next.questIds;
  if (draft.npcIds.length > 0) next.npcIds = [...draft.npcIds]; else delete next.npcIds;
  if (draft.factionTags.length > 0) next.factionTags = [...draft.factionTags]; else delete next.factionTags;
  return next;
}

// Build the story index every weave surface reads from. `lanes` carries the
// four board-lane row arrays ({ settlements, npcs, quests, factions } — each
// already field-whitelisted server-side). Returns:
//   boundPoiIds — Set of POI ids whose row carries ≥1 binding field
//   byPoi       — Map poiId → { settlement, quests, npcs, factions } resolved
//                 rows (dangling ids resolve to null/[] — never ghosts)
//   questPins   — [{ quest, poi }] for every RESOLVED quest bound to a POI
//                 (any status — the pin layer colors/fades by status)
export function buildPoiStory(pois, lanes) {
  const settlements = new Map((lanes?.settlements || []).filter((s) => s && s.name).map((s) => [s.name, s]));
  const npcs = new Map((lanes?.npcs || []).filter((n) => n && n.name).map((n) => [n.name, n]));
  const quests = new Map((lanes?.quests || []).filter((q) => q && q.id).map((q) => [q.id, q]));
  const factions = new Map((lanes?.factions || []).filter((f) => f && f.id).map((f) => [f.id, f]));

  const boundPoiIds = new Set();
  const byPoi = new Map();
  const questPins = [];

  for (const poi of pois || []) {
    if (!hasAnyBinding(poi)) continue;
    boundPoiIds.add(poi.id);
    const settlement = poi.settlementId ? settlements.get(poi.settlementId) || null : null;
    const resolvedQuests = stringList(poi.questIds)
      .map((id) => quests.get(id))
      .filter(Boolean);
    const resolvedNpcs = stringList(poi.npcIds)
      .map((name) => npcs.get(name))
      .filter(Boolean);
    const resolvedFactions = stringList(poi.factionTags)
      .map((id) => factions.get(id))
      .filter(Boolean);
    byPoi.set(poi.id, {
      settlement,
      quests: resolvedQuests,
      npcs: resolvedNpcs,
      factions: resolvedFactions,
    });
    for (const quest of resolvedQuests) questPins.push({ quest, poi });
  }

  return { boundPoiIds, byPoi, questPins };
}