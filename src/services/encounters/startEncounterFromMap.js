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

  const title = formatEncounterName(encounterName);
  const monsterLabels = roster.map(m => `${m.qty || 1}x ${m.name}`);
  await addMonstersToInitiative(roster, characters, campaignName, {
    type: 'encounter',
    action: 'joined',
    encounterName: title,
    monsters: monsterLabels,
  }, { savedEncounterName: title });

  return { title, count: roster.length };
}
