// Saved/refined monster-ref hydration (bug-map-door-join-fabricates-
// monster-stats): moved VERBATIM out of EncounterBuilder.jsx so the ONE
// hydration rule serves every consumer — the EB load lane + AI-refine
// proposal lane AND the map-side start-encounter engine
// (startSavedEncounterFromMap), which cannot import a component-level
// helper without inverting the dependency. Same idiom as the
// monsterBestiarySearch.js move (2026-11-19): the shared rule lives in
// services/encounters/ so every lane rides the exact same narrowing/
// hydration bytes.
//
// Resolve saved/refined monster refs back into JOINABLE rows (owner ruling
// 2027-01-01 — no-fallback law; bug-unresolved-monster-index-loud-refusal).
// Bestiary-first: a ref whose index matches a bestiary row comes back as
// that full row carrying the ref's qty — byte-identical to the pre-ruling
// hydration. The old ref-fallback face (an unknown index staying the raw
// {index,name,qty} ref, "joinable") is SUPERSEDED: the join lane
// fabricates stats for a raw ref (loud [AC] default-10 + silent
// hit_points || 10 → AC 10 / HP 10 / null size+speed / all-zero saves), so
// an unresolved row REFUSES LOUDLY here — validate-first: the whole ask
// rejects BEFORE any caller board write (one loud console.error naming the
// row + an honest throw; zero rows returned, never a false join claim).
// The ONE exception (owner ruling): the row resolves as a campaign NPC
// carrying the minimum required combat stats — the established predicate
// npcHasStatBlock (numeric AC + positive HP; the QuickNpcSpawn picker's
// gate) — matched through findNPCByName's idiom (case-insensitive,
// trailing-qty-suffix strip). It joins with the NPC's REAL stats via the
// established npcToMonsterFormat conversion, with the dice-formatted HP
// ("9 (2d8)") resolved to its leading total by resolveNPCHitPoints, so the
// join lane never carries a dice string as HP.
import { loadNPCs } from '../npcs/npcsService.js';
import { findNPCByName, npcToMonsterFormat, resolveNPCHitPoints } from './npcStatBlockUtils.js';

export async function resolveMonsterRefs(refs, monsters, campaignName) {
  const list = refs || [];
  const bestiary = monsters || [];
  // The NPC lane is consulted ONLY when a miss exists — the fully-
  // resolvable happy path pays no extra fetch and returns byte-identical
  // rows to the pre-ruling hydration.
  const hasMiss = list.some(ref => !bestiary.find(m => m.index === ref.index));
  let npcs = null;
  if (hasMiss) {
    // loadNPCs owns its own network/console line (single-layer canon); a
    // failed fetch rejects this ask untouched — never a silent no-NPC view.
    const response = await loadNPCs(campaignName);
    npcs = response?.npcs;
  }
  return list.map(ref => {
    const full = bestiary.find(m => m.index === ref.index);
    if (full) return { ...full, qty: ref.qty || 1 };
    const npc = npcs ? findNPCByName(ref.name, npcs) : null;
    if (npc) {
      const monster = npcToMonsterFormat(npc);
      // The conversion passes hit_points VERBATIM — a dice-formatted
      // "9 (2d8)" is truthy and would ride into the join lane's
      // `hit_points || 10` as a STRING. The ruling's shape law: the NPC
      // row's HP lands as the RESOLVED number (npcHasStatBlock already
      // guaranteed it resolves finite + positive).
      monster.hit_points = resolveNPCHitPoints(npc.hitPoints);
      return { ...monster, qty: ref.qty || 1 };
    }
    // Loud refusal (no-fallback law): the row is neither a bestiary entry
    // nor a stat-bearing campaign NPC — never a fabricated join. The
    // encounterRosterRefused marker lets each consumer tell this ruling's
    // refusal (honest copy naming the row) apart from its other failures
    // (which keep their own generic face; the failing layer owns its line).
    console.error(`[monsterRefHydration] refused — "${ref.name}" (index "${ref.index}") matches no bestiary row and no campaign NPC with combat stats (numeric AC + positive HP)`);
    const refusal = new Error(`Encounter refused — "${ref.name}" is not in the bestiary and matches no campaign NPC with combat stats`);
    refusal.encounterRosterRefused = true;
    throw refusal;
  });
}
