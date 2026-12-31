import { formatTimestamp } from './log-utils.js';

// Encounter entry action presentation (#878 producer census — every `action` value
// emitted on a type:'encounter' log row; actions are inline literals at emit sites):
//   'joined'        EncounterBuilder.jsx:315 handleJoinEncounter — players join an
//                   in-progress encounter; payload carries encounterName + monsters
//                   roster (render the roster, NEVER the completion trophy/xp/loot).
//   'loot_awarded'  useLootHandlers.js, autoRewardService.js — rewards pushed
//                   onto a running encounter; payload carries xpPerChar (+
//                   totalEncounterXp + auto on the auto lane). Rewards leg.
//   'started'       Encounter-seam opener (owner ruling 2026-12-08, wired by
//                   bug-encounter-seam-never-stamped-in-live-play):
//                   encounterToInitiative.js joinMonstersAttempt stamps it as
//                   the FIRST foes join a foe-free board (Quick spawn / EB
//                   Join; reinforcements never re-open the seam) and
//                   loadEncounterToInitiative carries the auto-encounter
//                   accept's opener (autoEncounterService). Payload mirrors
//                   'joined': encounterName + monsters roster.
//   'completed'     Encounter-seam closer: createCreatureHandlers.js
//                   confirmClear stamps it on a celebrated clear over a board
//                   that carried real foes; payload carries encounterName,
//                   the honest closing bank (rounds/foes/defeated/survivors/
//                   partySize/wipe) and xpPerChar where rewards paid out.
//                   Owns the trophy/xp end leg; fa-trophy stays reserved.
// Producer payloads also duplicate onto type:'loot' (LogLootEntry.jsx owns those rows;
// 'fa-coins' + 'Loot & XP Awarded' is that component's family voice — mirrored here
// for the encounter-typed award leg).
// Family voice (fix#46/#47): Title-Case past participle — 'Condition Broken'
// LogConditionEntry.jsx:21, 'Effect Removed' LogDeathSaveEntry.jsx:22.
// Joined icon: someone-enters idiom fa-right-to-bracket (PartyInventory.jsx:316,676);
// the Join Encounter toolbar button itself is fa-skull (EncounterBuilder.jsx:579) but
// fa-skull is already the 'started' leg icon — arms must stay mutually
// distinguishable (#1348). Tone classes are unstyled in Log.css (status quo, same as
// log-encounter-start/end pre-fix — honest class names, no CSS bleed; fix#47
// unstyled-but-honest precedent).
const ENCOUNTER_PRESENTATION = {
  'started': { label: 'Encounter Started', cls: 'log-encounter-start', icon: 'fa-skull', showMonsters: true, showRewards: false },
  'joined': { label: 'Encounter Joined', cls: 'log-encounter-joined', icon: 'fa-right-to-bracket', showMonsters: true, showRewards: false },
  'completed': { label: 'Encounter Completed', cls: 'log-encounter-end', icon: 'fa-trophy', showMonsters: false, showRewards: true },
  'loot_awarded': { label: 'Loot Awarded', cls: 'log-encounter-rewards', icon: 'fa-coins', showMonsters: false, showRewards: true },
};

// No-fallbacks convention (mirrors LogConditionEntry.jsx:28 #876): unknown actions
// log loudly and render a neutral generic label — never silently 'Completed'+trophy.
const UNKNOWN_PRESENTATION = { label: 'Encounter Update', cls: 'log-encounter-neutral', icon: 'fa-circle-info', showMonsters: false, showRewards: false };

export function EncounterEntry({ entry, entityLinks = null }) {
  const presentation = ENCOUNTER_PRESENTATION[entry.action];
  if (!presentation) {
    console.error(`[EncounterEntry] Unhandled encounter action: ${entry.action}`, entry);
  }
  const { label, cls, icon, showMonsters, showRewards } = presentation ?? UNKNOWN_PRESENTATION;
  // P4-02 structured door: the encounter name is an exact field — it doors
  // straight to the Encounter Builder whenever the handler is wired (GM
  // gating by the handler), and stays plain ink for a player client.
  const door = entityLinks?.onNavigate;
  return (
    <div className={`log-entry log-encounter ${cls}`}>
      <div className="log-entry-header">
        <span className="log-icon">
          <i className={`fas ${icon}`}></i>
        </span>
        <span className="log-name">{label}</span>
        <span className="log-time">{formatTimestamp(entry.timestamp)}</span>
      </div>
      <div className="log-encounter-details">
        {door ? (
          <button
            type="button"
            className="log-entity-door"
            onClick={() => door('encounter')}
            title="Open the Encounter Builder"
          >
            {entry.encounterName}
          </button>
        ) : (
          <span className="log-encounter-name">{entry.encounterName}</span>
        )}
        {showMonsters && entry.monsters && entry.monsters.length > 0 && (
          <div className="log-encounter-monsters">
            {entry.monsters.map((m, i) => (
              <span key={i} className="log-encounter-monster">{m}{i < entry.monsters.length-1 ? ',' : ''}&nbsp;</span>
            ))}
          </div>
        )}
        {showRewards && entry.xpPerChar > 0 && (
          <span className="log-encounter-xp">
            <i className="fas fa-star"></i>&nbsp;{entry.xpPerChar.toLocaleString()} XP per character
          </span>
        )}
      </div>
    </div>
  );
}
