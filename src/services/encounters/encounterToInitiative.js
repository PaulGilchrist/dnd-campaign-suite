import utils from '../ui/utils.js'
import storage from '../ui/storage.js';
import { cloneDeep } from 'lodash';
import { rollD20 } from '../dice/diceRoller.js';
import { stampAuditText } from '../ui/logService.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { loadCombatSummary, setCombatSummaryCacheIfCurrent } from './combatData.js';
import { resolveMonsterIRV } from '../npcs/monsterIrvUtils.js';
import { monsterSpeedToFeet } from '../combat/turnState.js';
import { clearAllPendingOas } from '../combat/pendingOpportunityAttacks.js';
import { isBareNpcPlaceholder } from '../combat/npcPlaceholder.js';

export function getMonsterSaveBonuses(monster) {
  const map = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const bonuses = {};
  // OUTPUT contract: exactly six lowercase-abbreviation keys (CLA-303) —
  // hardcoded readers (applyDamage, sleepHandler, npcStatBlockUtils,
  // npcClickFormHandlers round-trip) all key off this shape; saveType
  // callers normalize to it via normalizeSaveType(). INPUT saving_throws
  // rows are split-shape on disk (58 rows 'dex', 16 rows 'dexterity' —
  // e.g. Adult Blue Dracolich): read both so a real save modifier is never
  // silently replaced by the raw ability modifier.
  for (const [abbr, full] of Object.entries(map)) {
    const saves = monster.saving_throws?.[abbr] ?? monster.saving_throws?.[full.toLowerCase()];
    if (saves?.modifier != null) {
      bonuses[abbr] = saves.modifier;
    } else if (monster.ability_score_modifiers?.[abbr] != null) {
      bonuses[abbr] = monster.ability_score_modifiers[abbr];
    } else {
      bonuses[abbr] = 0;
    }
  }
  return bonuses;
}

function parseInitBonus(monster) {
    const initStr = monster.initiative_details;
    if (!initStr) return 0;
    const match = initStr.match(/^([+-]\d+)/);
    return match ? parseInt(match[1], 10) : 0;
}

function rollNpcInitiative(monster) {
    const bonus = parseInitBonus(monster);
    // §82 ledger law: this row is hard-wired mode:'normal' (no adv/dis source
    // exists on the join lane), so it must carry exactly one d20 — the old
    // pre-rolled second die was a phantom that poisoned the ledger shape.
    const r1 = rollD20();
    const total = r1 + bonus;
    return { roll: r1, total, rolls: [r1], bonus };
}

// Initiative rows carry sign-formatted bonus text (no "7 + -1" readings).
function formatInitiativeBonus(bonus) {
    return bonus >= 0 ? `+ ${bonus}` : `- ${-bonus}`;
}

// EB-join honest-row law (improve 2026-11-18): every join-lane roll row ships
// a self-describing `description` (same convention as the player-lane
// Lucky/Indomitable roll rows, the server-dice rows, and the
// initiative_while_away disclosure) — initiative rolls have no target, so the
// row must name itself instead of dangling as a bare `roll | <Monster>` entry
// in the log API with no description/message/targetName at all.
// Torn-window law (bug-quick-spawn-preack-tear-board-commits-with-zero-log-
// rows): these builders only BUILD the row — the trio no longer rides separate
// post-ack POSTs. `addMonstersToInitiative`/`loadEncounterToInitiative` hand
// the stamped array to the board write's `{ logEntries }` companion, and the
// SERVER commits board + rows in one synchronous tick. A tab torn after the
// board POST flushes used to leave the board durable while the trio was never
// even issued (keepalive can only carry POSTs that were already built); now
// the single request either reaches the server (all land) or is aborted
// (nothing lands). Each row still passes through the client `stampAuditText`
// funnel so its stored bytes match the historical per-row POST shape exactly.
function buildRollEntry(name, rollResult) {
    return {
        type: 'roll',
        characterName: name,
        rollType: 'initiative',
        name: 'Initiative',
        description: `${name} rolled initiative: d20 ${rollResult.roll} `
            + `${formatInitiativeBonus(rollResult.bonus)} = ${rollResult.total}`,
        rolls: rollResult.rolls,
        total: rollResult.roll,
        bonus: rollResult.bonus,
        mode: 'normal',
        isNatural20: rollResult.roll === 20,
        isNatural1: rollResult.roll === 1,
    };
}

// EB join fan-out disclosure (party-alive model): joining an encounter seeds
// EVERY saved PC onto the initiative board as a type:player combatant (the
// campaign-select seed plus the Initiative mount merge keep the whole party
// present). The board silently growing by a dozen rows confused GMs — write
// ONE automation row naming the fan-out and its size. Counted off the board
// being committed (PC entries matching a saved character), so a join whose
// write the server refused logs nothing (the companion rows commit only when
// the board does) and a join with no saved party ships no row at all.
function buildPartyFanOutEntry(combatSummary, characters) {
    const boardPlayers = new Set(
        combatSummary.creatures.filter(c => c.type === 'player').map(c => c.name));
    const memberCount = characters.reduce(
        (count, character) => count + (boardPlayers.has(utils.getName(character.name)) ? 1 : 0),
        0);
    if (memberCount === 0) return null;
    return {
        type: 'automation',
        automationType: 'party_joined_initiative',
        characterName: 'Party',
        description: `Party joined initiative (${memberCount} members) — the saved PC party is seeded onto the tracker with the encounter.`,
        timestamp: Date.now(),
    };
}

// Encounter seam opener (owner ruling 2026-12-08, bug-encounter-seam-never-
// stamped-in-live-play): the first real foes joining a foe-free board OPEN the
// narrative encounter seam — the Log trophy chrome (LogEncounterEntry), the
// Chronicle beats (chronicleService STORY_ENCOUNTER_ACTIONS) and the narrator
// (narrationService encounterDescriptor) all render/speak `encounter|started`
// rows and previously had NO live producer. The row mirrors the producer's
// `joined` disclosure shape (encounterName + `N× Name` labels — the renderer's
// showMonsters leg) and rides the SAME board-write companion, so it commits
// atomically with the board it opens. A reinforcements join onto a board that
// already carries foes does NOT re-open the seam: one started row per
// encounter. The foe classifier is the CLEAR BANK'S OWN law (confirmClear in
// createCreatureHandlers.js): bare "+NPC" placeholders are bookkeeping slots,
// monsters and summons count.
function buildEncounterStartedEntry(joinLogEntry) {
    return {
        type: 'encounter',
        action: 'started',
        encounterName: joinLogEntry.encounterName,
        monsters: joinLogEntry.monsters,
    };
}

export async function expandMonstersToCreatures(selectedMonsters, characters, _campaignName) {
    const creatureList = [];
    const npcRollResults = [];

    // Player creatures in combatSummary are minimal by design.
    // Single source of truth for player stats (AC, HP, resistances, etc.) is
    // character.computedStats (playerStats), resolved at read time — NOT stored here.
    const playerChars = await Promise.all(characters.map(async (character) => {
      return {
        name: utils.getName(character.name),
        type: 'player',
        initiative: '',
        targetName: null,
        concentration: null,
      };
      }));
    playerChars.sort((a, b) => a.name.localeCompare(b.name));
    creatureList.push(...playerChars);

    selectedMonsters.forEach(monster => {
      const baseName = monster.name || 'Unnamed';
      const qty = monster.qty || 1;
      let npcHp = monster.hit_points || 10;
      // Phantasmal Creatures: halve HP for Bestial Spirit and Fey Spirit
      const isPhantasmalSummon = ['Bestial Spirit', 'Fey Spirit'].includes(baseName);
      if (isPhantasmalSummon) {
        for (const character of characters) {
          const phantasmalList = getRuntimeValue(character.name, '_phantasmalCreatures_list');
          if (phantasmalList && Array.isArray(phantasmalList) && phantasmalList.includes(baseName)) {
            npcHp = Math.floor(npcHp / 2);
            break;
          }
        }
      }
      for (let i = 0; i < qty; i++) {
          const name = qty === 1 ? baseName : `${baseName} ${i + 1}`;
          const rollResult = rollNpcInitiative(monster);
          const irv = resolveMonsterIRV(monster);
           creatureList.push({
              name,
              type: 'npc',
              monsterType: monster.type,
              // MN-015: size rides onto combatSummary so maneuver size gates
              // (validateSizeLimit) can enforce large_or_smaller etc.
              size: monster.size || null,
              // Movement-budget parity: the authored walk speed (feet) rides
              // onto the row so the economy strip denominator and any budget
              // consumer read the creature's real speed, not the 30 ft default.
              speed: monsterSpeedToFeet(monster),
             initiative: String(rollResult.total),
             targetName: null,
             ac: typeof monster.armor_class === 'number' ? monster.armor_class : (console.error(`[AC] Monster "${name}" has no armor_class defined. Defaulting to 10.`), 10),
             resistances: irv.resistances,
             immunities: irv.immunities,
             vulnerabilities: irv.vulnerabilities,
             concentration: null,
             maxHp: npcHp,
             currentHp: npcHp,
             saveBonuses: getMonsterSaveBonuses(monster),
           });
          npcRollResults.push({ name, rollResult });
          }
      });

    return { creatures: creatureList, npcRollResults };
}

// Guarded board-write result classification (storage.js combatSummary opts
// lane; same local mirrors as the +NPC lane's classifiers in
// createCreatureHandlers.js — kept module-local so the many storage.js mock
// factories in this graph keep their default-only shape): a plain-object
// { ok, status } arrives only from opted-in writers; undefined/true (legacy
// mocks, fire-and-forget semantics) is success, `false` the honest
// transport-failure signal (26ffb4aa5 contract).
function writeConflict(result) {
    return !!result && typeof result === 'object' && result.ok === false && result.status === 409;
}

function writeFailed(result) {
    return result === false || (!!result && typeof result === 'object' && result.ok === false);
}

/**
 * Whole-board REPLACE as a guarded writer (bug-two-tab-quick-spawn-lost-update-
 * audit-divergence): the load lane replaces the board WITHOUT read-modifying it,
 * but an unguarded replace still loses the last-write race against a
 * simultaneous join — and each request carries its own audit trio, so the
 * chronicle kept rows for the clobbered board. The replace therefore reads the
 * CURRENT board version (strict: a transport failure aborts honestly, EB-join
 * read-blip doctrine), stamps baseVersion+1 on the board it writes, and POSTs
 * with baseVersion. A stale base 409s (nothing committed server-side); because
 * the replace content is base-independent, the single re-apply keeps the SAME
 * rolled board + rows and only re-bases the stamp. A second conflict or any
 * transport/HTTP failure THROWS — callers (autoEncounterService → HexMap accept
 * chain) catch it loudly, so no audit row ever claims a board the server
 * refused. No timers, no silent retry beyond the single re-apply.
 */
async function commitReplacedBoard(combatSummary, stampedEntries, campaignName, attempt) {
    let current = null;
    try {
        current = await loadCombatSummary(campaignName, { strict: true });
    } catch (e) {
        console.error('[loadEncounterToInitiative] initiative board version read failed:', e)
        throw new Error('initiative board could not be read — the encounter was not loaded');
    }
    const baseVersion = Number(current?.boardVersion) || 0;
    combatSummary.boardVersion = baseVersion + 1;
    const result = await storage.set(
        'combatSummary', cloneDeep(combatSummary), campaignName,
        { baseVersion, logEntries: stampedEntries });
    if (writeConflict(result)) {
        if (attempt === 0) return commitReplacedBoard(combatSummary, stampedEntries, campaignName, 1);
        console.error('[loadEncounterToInitiative] board write rejected — the initiative board kept changing in another tab (409)')
        throw new Error('combatSummary board write rejected — the initiative board kept changing in another tab, the encounter was not loaded');
    }
    if (writeFailed(result)) {
        throw new Error('combatSummary board write failed — the server never received the loaded encounter');
    }
    // Board (and, server-side, its companion rows) accepted — publish the
    // replaced truth to sync cache readers (ack-then-publish law, version-gated:
    // a newer echo adopted mid-resume is never rewound).
    setCombatSummaryCacheIfCurrent(combatSummary, campaignName);
}

// `encounterLogEntry` (optional): the producer's seam row for a WHOLE-BOARD
// new combat (auto-encounter passes its `encounter/started` opener — an
// initiative re-roll IS a new encounter, so unlike a reinforcements join it
// always opens the seam). Like the join lane's rows it rides the board write's
// companion and commits atomically with the replaced board.
export async function loadEncounterToInitiative(selectedMonsters, characters, campaignName, encounterLogEntry = null) {
    const { creatures, npcRollResults } = await expandMonstersToCreatures(selectedMonsters, characters, campaignName);
    creatures.sort((a, b) => b.initiative - a.initiative);

    const combatSummary = { round: 1, creatures };

    // Roll rows ride the board write's companion (see the builder header): the
    // server commits board + rows in one tick, so this lane can no longer log
    // rolls for a board the server never accepted either. Disclosure parity
    // (backlog 2026-12-08 run CD): the whole-board replace seeds the saved PC
    // party onto the tracker exactly like a join, so the SAME party-fan-out
    // row the join lanes mint rides this companion too — the three
    // encounter|started producers now disclose identically. Unlike the join
    // lane's single seam-open gate, the replace is a NEW combat every time, so
    // every accepted replace mints its own party row, mirroring its started
    // row. Zero saved party on the committed board ⇒ no row (builder law).
    const logEntries = npcRollResults
        .map(({ name, rollResult }) => buildRollEntry(name, rollResult));
    if (encounterLogEntry) logEntries.unshift(encounterLogEntry);
    const partyEntry = buildPartyFanOutEntry(combatSummary, characters);
    if (partyEntry) logEntries.push(partyEntry);
    // The companion rides a direct POST (not logService.addEntry), so it pays
    // the same stampAuditText funnel the per-row lane applied (log POST
    // schema-gate law: every direct /log-shaped writer stamps its own rows).
    const stampedEntries = logEntries.map(stampAuditText);

    await commitReplacedBoard(combatSummary, stampedEntries, campaignName, 0);

    // Per-creature seam law (owner ruling 2026-11-10): loading/joining an
    // encounter is NOT a board-wide new-combat seam — the joining monsters
    // rolled, but every already-present creature (and the seeded party) did
    // not, so their conditions, expirations and combat-scoped entries must
    // stay untouched. Joiners are fresh, so there is nothing of theirs to
    // sweep either; the old sweepNewCombatClocks board wipe is removed.
    const firstName = creatures[0]?.name;
    storage.set('activeCreatureName', firstName, campaignName);

    // Pending-OA drop law: a new initiative roll retires every pending trigger
    // marker (the old provocation no longer stands; the spent reaction is NOT
    // refunded). Written at the PRODUCER because this lane dispatches
    // `initiative-rolled` from the Encounters page while the Initiative view —
    // the event's only listener — is unmounted (bug-new-initiative-roll-
    // pendingoa-drop-never-fires), so the event alone could never reach it. It
    // is a shared runtime-store DELETE, so the null echo evicts the bucket in
    // every tab. Zero writes when nothing is pending.
    clearAllPendingOas(campaignName);

    window.dispatchEvent(new CustomEvent('initiative-rolled'));

    return { combatSummary, firstName };
}

export function hasMonsterVariant(baseName, creatures) {
    const escaped = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`^${escaped}( \\d+)?$`);
    return creatures.some(c => pattern.test(c.name));
}

export function getNextUniqueMonsterName(baseName, creatures) {
    const escaped = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactMatch = new RegExp(`^${escaped}$`).test(baseName);
    const numberedPattern = new RegExp(`^${escaped} (\\d+)$`);
    let maxNum = 0;
    let hasExact = false;
    for (const creature of creatures) {
        if (exactMatch && creature.name === baseName) {
            hasExact = true;
        }
        const match = creature.name.match(numberedPattern);
        if (match) {
            const num = parseInt(match[1], 10);
            if (num > maxNum) maxNum = num;
        }
    }
    if (hasExact && maxNum === 0) {
        return `${baseName} 1`;
    }
    return `${baseName} ${maxNum + 1}`;
}

// Series renumbering law (owner decision 2026-11-09): once a SECOND creature of
// the same species joins, the whole series must be numbered — a plain row may
// never coexist with suffixed rows after a join ('Kobold' next to 'Kobold 1'
// made cards/log rows ambiguous about which was which). This renames a legacy
// plain row to the lowest free number in its series BEFORE new instances draw
// their names, so the join's getNextUniqueMonsterName calls naturally land on
// 'Kobold 2', 'Kobold 3', … and a third-or-later join that finds a re-appeared
// plain row re-normalizes it the same way.
// Renaming changes ONLY `name`: initiative/HP/AC/controller/away/monsterIndex/
// size and array position are row-local and survive untouched (the join's
// existing initiative sort stays the only reorderer). PC rows are never
// renamed (player rows are skipped), and '+NPC' placeholders are safe: their
// names are always 'NPC N', never the plain base name a candidate needs.
export function normalizeMonsterSeries(baseName, creatures) {
    const plainRow = creatures.find(c => c.type !== 'player' && c.name === baseName);
    if (!plainRow) return false;
    const escaped = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const seriesNumber = new RegExp(`^${escaped} (\\d+)$`);
    const used = new Set(creatures
        .filter(c => c !== plainRow)
        .map(c => c.name.match(seriesNumber)?.[1])
        .filter(Boolean));
    let next = 1;
    while (used.has(String(next))) next += 1;
    plainRow.name = `${baseName} ${next}`;
    return true;
}

// `joinLogEntry` (optional): the producer's `encounter/joined` disclosure row
// (Quick spawn / Encounter Builder Join). Together with the initiative-roll
// rows and the party-fan-out disclosure it rides the board write's
// `{ logEntries }` companion (see the builder header): the server commits the
// board and every row in one synchronous tick, so no tear — pre-ack or
// post-ack — can ever split the trio from the board. The post-ack law holds
// stronger than before: a write the server refuses (409/400/validation) stores
// board AND rows nowhere, so failure toasts and the durable log cannot
// diverge even if the refusal response itself never reaches the torn client.
// `joinOptions.savedEncounterName` (optional, loot-ledger law 2026-12-06 BK):
// the Encounter Builder passes the loaded/saved encounter's display name and
// the join stamps it onto the board (`combatSummary.encounterName`) so the
// Loot Awarded ledger rows name the real encounter (resolveLootEncounterName).
// Quick spawn and every other join omit it — their award rows keep the
// generic label (an options bag keeps the attempt fn under max-params).
export async function addMonstersToInitiative(selectedMonsters, characters, campaignName, joinLogEntry = null, joinOptions = {}) {
    return joinMonstersAttempt(selectedMonsters, characters, campaignName, {
        joinLogEntry,
        savedEncounterName: joinOptions.savedEncounterName ?? null,
        attempt: 0,
    });
}

async function joinMonstersAttempt(selectedMonsters, characters, campaignName, join) {
    const { joinLogEntry, savedEncounterName, attempt } = join;
    // Strict read (bug-eb-join-swallowed-network-fail-phantom-row): a failed
    // READ must surface as an error, never be conflated with "no combat" —
    // otherwise a GET blip + successful POST would silently REPLACE a live
    // initiative board with just the joining monsters for every player.
    let combatSummary = await loadCombatSummary(campaignName, { strict: true });
    // A missing OR creature-less summary (e.g. a corrupted `{}` in the store)
    // is exactly a new combat — same self-heal seam as the Initiative mount
    // guard (Initiative.jsx `initialSummary && initialSummary.creatures`).
    // Without the Array check a `{}` store crashed below at
    // `combatSummary.creatures.some(...)` (TypeError reading 'some').
    if (!combatSummary || !Array.isArray(combatSummary.creatures)) {
        combatSummary = { round: 1, creatures: [] };
        // Per-creature seam law (owner ruling 2026-11-10): a fresh join is NOT
        // a board-wide clear seam either — the joining monsters rolled (and are
        // fresh, so a self-sweep would be a no-op), while any off-board
        // creature's conditions/expirations/combat-scoped entries must survive.
        // The old sweepNewCombatClocks wipe for this branch is removed.
    } else {
        // Join onto a COPY: loadCombatSummary cached the shared object for
        // sync readers (getCombatSummary). Mutating it in place left a
        // phantom joined row in every reader's view when the board write
        // below later failed. The cache is refreshed only on ack (below).
        combatSummary = cloneDeep(combatSummary);
    }
    // The version this join's base was built from (+NPC-lane doctrine,
    // createCreatureHandlers.js spawnNpc): carried on the POST so the server
    // 409s a stale base instead of letting two simultaneous joins both commit
    // their audit trios onto one last-write-wins board
    // (bug-two-tab-quick-spawn-lost-update-audit-divergence).
    const baseVersion = Number(combatSummary.boardVersion) || 0;
    // Seam-open gate (see buildEncounterStartedEntry): evaluated on the
    // PRE-join board — reinforcements onto a live encounter never re-open it.
    const boardHadFoes = combatSummary.creatures.some(
        c => c.type === 'npc' && !isBareNpcPlaceholder(c));

    const npcRollResults = [];

    selectedMonsters.forEach(monster => {
        const baseName = monster.name || 'Unnamed';
        const qty = monster.qty || 1;
        let npcHp = monster.hit_points || 10;
        const isPhantasmalSummon = ['Bestial Spirit', 'Fey Spirit'].includes(baseName);
        if (isPhantasmalSummon) {
            for (const character of characters) {
                const phantasmalList = getRuntimeValue(character.name, '_phantasmalCreatures_list');
                if (phantasmalList && Array.isArray(phantasmalList) && phantasmalList.includes(baseName)) {
                    npcHp = Math.floor(npcHp / 2);
                    break;
                }
            }
        }
        // Number instances only when there are 2+ of this monster or the
        // tracker already carries this monster's name/series (e.g. a later
        // join continues 'Goblin 1, Goblin 2' → 'Goblin 3'). A lone monster
        // joining a tracker where its name is new keeps its plain name.
        const needsNumbering = qty > 1 || hasMonsterVariant(baseName, combatSummary.creatures);
        // Series-renumber law (owner 2026-11-09): a plain row may never
        // coexist with suffixed rows after a join, so rename a legacy plain
        // row ('Kobold' → 'Kobold 1') BEFORE the new instances draw their
        // names below. Unconditional is equivalent to gating on
        // needsNumbering: the helper only acts when the plain row exists,
        // which already forces needsNumbering true.
        normalizeMonsterSeries(baseName, combatSummary.creatures);
        for (let i = 0; i < qty; i++) {
            const name = needsNumbering
                ? getNextUniqueMonsterName(baseName, combatSummary.creatures)
                : baseName;
            const rollResult = rollNpcInitiative(monster);
            const irv = resolveMonsterIRV(monster);
             combatSummary.creatures.push({
                 name,
                 type: 'npc',
                 monsterType: monster.type,
                 // MN-015: size rides onto combatSummary so maneuver size gates
                 // (validateSizeLimit) can enforce large_or_smaller etc.
                 size: monster.size || null,
                 // Movement-budget parity (see expandMonstersToCreatures): the
                 // authored walk speed rides onto the joined row.
                 speed: monsterSpeedToFeet(monster),
                 initiative: String(rollResult.total),
                 targetName: null,
                 ac: typeof monster.armor_class === 'number' ? monster.armor_class : (console.error(`[AC] Monster "${name}" has no armor_class defined. Defaulting to 10.`), 10),
                 resistances: irv.resistances,
                 immunities: irv.immunities,
                 vulnerabilities: irv.vulnerabilities,
                 concentration: null,
                 maxHp: npcHp,
                 currentHp: npcHp,
                 saveBonuses: getMonsterSaveBonuses(monster),
                 monsterIndex: monster.index || null,
             });
            npcRollResults.push({ name, rollResult });
        }
    });

    combatSummary.creatures.sort((a, b) => b.initiative - a.initiative);
    // Loot-ledger name stamp (backlog 2026-12-06 BK): a saved-encounter join
    // rides its display name onto the board itself, so the Loot Awarded rows
    // generated later over this board name the real encounter. Absent name ⇒
    // no key ever written (generic-label law, resolveLootEncounterName).
    if (savedEncounterName) combatSummary.encounterName = savedEncounterName;
    // Stamp the successor version INTO the board (spawnNpc precedent): guarded
    // writers read this stamp, and full-board writes that carry no stamp of
    // their own inherit the current one server-side so the chain is never
    // erased (campaigns-changedata.js stamp-carry).
    combatSummary.boardVersion = baseVersion + 1;

    // Authoritative board write (bug-eb-join-swallowed-network-fail-phantom-row):
    // storage.set('combatSummary') resolves an ack object/TRUE only when the
    // server accepted. A rejected write must THROW before the event below, so
    // handleJoinEncounter's catch shows the failure toast and keeps the draft
    // — no log/board divergence. The audit trio rides the write's
    // `{ logEntries }` companion: the server validates every row up-front
    // (one malformed row 400s the whole request, board untouched) and, on
    // success, stores the board and appends the rows in the SAME synchronous
    // tick — the join is now atomic across a torn tab (see the builder header
    // for the pre-ack tear law).
    // (`false` is the honest-failure signal; legacy mocks resolving
    // undefined/true keep the historical success semantics.)
    const logEntries = npcRollResults
        .map(({ name, rollResult }) => buildRollEntry(name, rollResult));
    const partyEntry = buildPartyFanOutEntry(combatSummary, characters);
    if (partyEntry) logEntries.push(partyEntry);
    if (joinLogEntry) {
        if (!boardHadFoes) logEntries.push(buildEncounterStartedEntry(joinLogEntry));
        logEntries.push(joinLogEntry);
    }
    // The companion rides a direct POST (not logService.addEntry), so it pays
    // the same stampAuditText funnel the per-row lane applied (log POST
    // schema-gate law: every direct /log-shaped writer stamps its own rows).
    const stampedEntries = logEntries.map(stampAuditText);

    const result = await storage.set(
        'combatSummary', cloneDeep(combatSummary), campaignName,
        { baseVersion, logEntries: stampedEntries });
    // Guarded-writer doctrine (bug-two-tab-quick-spawn-lost-update-audit-
    // divergence, mirroring spawnNpc in createCreatureHandlers.js): two GM tabs
    // clicking the same spawn in one millisecond both read-modify-wrote off
    // pre-commit boards, so the last POST silently won the board while BOTH
    // companion trios appended — the chronicle claimed joins and initiative
    // rolls for a vanished creature and the loser saw success. A stale base now
    // 409s with NOTHING committed server-side; the loser re-reads the fresh
    // board and re-applies its join ONCE (the numbering helpers continue the
    // series off the fresh names — the raced pair lands 'Goblin 1'/'Goblin 2').
    // A second conflict, or any transport/HTTP failure, THROWS: the callers'
    // existing failure toasts (handleQuickSpawnMonster, handleJoinEncounter)
    // can never diverge from the durable log. No timers, no retry beyond the
    // single re-apply.
    if (writeConflict(result)) {
        if (attempt === 0) {
            return joinMonstersAttempt(selectedMonsters, characters, campaignName, { ...join, attempt: 1 });
        }
        console.error('[addMonstersToInitiative] join write rejected — the initiative board kept changing in another tab (409)');
        throw new Error('combatSummary board write rejected — the initiative board kept changing in another tab, the joined creatures were not added');
    }
    if (writeFailed(result)) {
        // fixpass#94 follow-on 2026-12-14 (c5d784d1f single-layer canon): a
        // plain HTTP rejection (non-409) had ZERO console loggers at any layer
        // — storage.set logs only its network catch ([storage:error]), the 409
        // branch above owns the conflict line, and the builder's catch is
        // console-silent by the same canon. The service owns the one line HERE,
        // gated to the rejection class: status 0 is the network shape storage's
        // network catch already logged (never double-log), and the legacy
        // `false` mock shape represents that same network failure. The throw
        // below is untouched — handleJoinEncounter's toast is unchanged.
        if (result && result.status !== 0) {
            console.error(`[addMonstersToInitiative] join write failed — the server rejected the board write with HTTP ${result.status}`);
        }
        throw new Error('combatSummary board write failed — the server never received the joined creatures');
    }
    // Board (and, server-side, its companion rows) accepted — publish the
    // joined truth to sync cache readers. Version-gated (combatData publish-
    // current law): when the raced pair's newer echo was already adopted
    // mid-resume, the stale local clone is never rewound into the cache.

    setCombatSummaryCacheIfCurrent(combatSummary, campaignName);

    const firstName = combatSummary.creatures[0]?.name;
    await storage.set('activeCreatureName', firstName, campaignName);

    // Pending-OA drop law (see loadEncounterToInitiative): the join re-rolls
    // initiative and re-anchors the active creature, so every pending trigger
    // marker retires here. Producer-side because the Initiative listener is
    // unmounted on this lane. Unconditional, matching the dispatch below (the
    // mounted listener drops markers on a mid-round join too).
    clearAllPendingOas(campaignName);

    window.dispatchEvent(new CustomEvent('initiative-rolled'));

    return combatSummary;
}
