// Start-from-map engine (encounter-map-bindings, owner ruling 2026-12-28):
// ONE code path behind the three map-side "Start Encounter" doors — the
// indoor encounter-token menu, the hex placed-encounter marker menu, and the
// POI/settlement-building popover. It resolves the SAVED encounter's roster
// and joins it to the initiative board through the Encounter Builder's own
// "Join Encounter" lane (addMonstersToInitiative), with the byte-identical
// log-row + loot-ledger stamp shape (owner: "ALL monsters from that encounter
// are then added to the initiative tracker just like if the GM clicked
// Join Encounter from the encounter builder").
//
// The doors own their confirm tier + success/failure toast (the EB
// handleJoinEncounter precedent: the caller catches and toasts — NO
// console.error stacking, the failing layer below owns the one app line).
import { loadEncounter, formatEncounterName } from './encountersService.js';
import { addMonstersToInitiative } from './encounterToInitiative.js';
import { resolveMonsterRefs } from './monsterRefHydration.js';
import { loadMonsters } from '../ui/dataLoader.js';

export async function startSavedEncounterFromMap({ campaignName, encounterName, characters }) {
  // Validate-first (no-fallback law): a malformed ask is a loud refusal with
  // zero writes — never a fabricated join.
  if (typeof campaignName !== 'string' || campaignName.trim() === ''
    || typeof encounterName !== 'string' || encounterName.trim() === '') {
    console.error('[startEncounterFromMap] refused — campaignName and encounterName must be non-empty strings');
    throw new Error('Start Encounter refused — the campaign and encounter names are required');
  }
  if (!Array.isArray(characters)) {
    console.error('[startEncounterFromMap] refused — characters must be the campaign roster array');
    throw new Error('Start Encounter refused — the campaign character roster is unavailable');
  }

  // The saved row is the roster's ONLY source (the map-side tokens are
  // staging, never the truth — a set-delete or a rename never changes what
  // joins). loadEncounter owns its own 404/network line (single-layer
  // logging canon); the refusal below is THIS layer's verdict on a row that
  // exists but carries no fight.
  const saved = await loadEncounter(campaignName, encounterName);
  const roster = saved?.selectedMonsters;
  if (!Array.isArray(roster) || roster.length === 0) {
    console.error('[startEncounterFromMap] refused — no saved encounter with a monster roster named', encounterName);
    throw new Error(`Start Encounter refused — "${formatEncounterName(encounterName)}" has no monster roster`);
  }

  // The saved row carries RAW {index,name,qty} refs — the join lane reads its
  // stat fields (armor_class, hit_points, size, speed, saves) off the rows it
  // is given, so raw refs would fabricate stats (AC 10 / HP 10 / null size+
  // speed, loud [AC] console.error). Hydrate through the ONE hydration rule
  // the EB load path uses (the same /data/monsters.json source the EB's
  // useMonstersData hook feeds it), so the owner ruling's "just like if the
  // GM clicked Join Encounter from the encounter builder" holds on the stats
  // axis too (bug-map-door-join-fabricates-monster-stats). Owner ruling
  // 2027-01-01 (no-fallback law): the rule is ALSO the refusal seam — a row
  // that resolves to neither a bestiary entry nor a stat-bearing campaign
  // NPC throws here (loud console.error + honest copy naming the row),
  // BEFORE the join lane is ever reached: zero board writes, never a
  // fabricated join (bug-unresolved-monster-index-loud-refusal).
  const bestiary = await loadMonsters();
  const monsters = await resolveMonsterRefs(roster, bestiary, campaignName);

  const title = formatEncounterName(encounterName);
  const monsterLabels = monsters.map(m => `${m.qty || 1}x ${m.name}`);
  await addMonstersToInitiative(monsters, characters, campaignName, {
    type: 'encounter',
    action: 'joined',
    encounterName: title,
    monsters: monsterLabels,
  }, { savedEncounterName: title });

  return { title, count: monsters.length };
}
