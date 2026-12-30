import React from 'react'
import { parseCurrencyFromLootText, filterNoLootSentinel } from '../../services/items/lootGenerator.js'
import { useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { PLAYTEST_KEY } from '../../services/automation/common/campaignKeys.js'
import Popup from '../common/popup.jsx'

// TV display tier (owner decision 2026-11-23 — Paul verbatim: "nor
// generate loot, prev, next, etc. All that is done in initiative tracker
// only"): Generate/Award/Clear Loot are tracker authoring writes (XP +
// party-inventory), so the whole panel is absent on the table-mounted TV
// face. The gate rides a thin wrapper because the panel body sits AT the
// eslint complexity ceiling (PlayerLocalhostHpRow precedent), and the
// Initiative call site stays branch-free (AlliesButton self-gate law).
//
// The wrapper also owns the playtest soft gate (plan 2026-11-25): while the
// campaign carries an active `playtest` stamp the Generate/Award CTAs lock
// with the cause in their title — their writes (party inventory, XP, audit
// rows) would evaporate at the End rollback anyway. All disabled/title
// decisions are resolved here so LootPanel stays under its ceiling.
//
// Sentinel-only relabel (backlog 2026-12-07 BL): a draft whose only line is
// the generator's 'No loot for these monsters' sentinel has no goods to
// award — pressing through the two-step runs the SAME shared award handler
// as a real haul (no sentinel branch in useLootHandlers): the per-PC `xp`
// bucket writes land, plus one `encounter|loot_awarded` audit row and the
// draft DELETE (zero currency/inventory writes). The CTA therefore says
// `Record XP only` there, with an honest confirm note, instead of promising
// a loot award. Write behavior is untouched; real-loot drafts keep the
// `Award Loot` copy verbatim. Same wrapper-resolves-copy doctrine as the
// playtest gate above.
const XP_ONLY_LABEL = 'Record XP only'
const XP_ONLY_AWARDING_LABEL = 'Recording...'
const XP_ONLY_TITLE = 'Award the encounter XP to every character — this draft has no goods to award'
const XP_ONLY_CONFIRM_NOTE = 'Adds XP to every character — no goods move'

// A draft is sentinel-only when every non-empty line of the effective draft
// text (the textarea value, or the generated entries when it is untouched —
// the exact same source the award handler filters) is the no-loot sentinel.
function isSentinelOnlyDraft(lootData, lootTextValue) {
    const entries = Array.isArray(lootData?.lootEntries) ? lootData.lootEntries : []
    const lines = (lootTextValue || entries.join('\n'))
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0)
    return lines.length > 0 && filterNoLootSentinel(lines).length === 0
}

// Honest-refusal popup (improve 2026-12-30): the two deterministic Generate
// Loot refusals (no defeated monsters / none high enough difficulty) explain
// themselves here instead of a silently empty panel. UI-local state owned by
// useLootHandlers; Done/Escape/backdrop dismiss it via the shared popup tier.
// Module-scope hoist — the wrapper sits AT the eslint complexity ceiling
// (PlayerLocalhostHpRow precedent), so the `notice &&` branch lives here
// instead of inside InitiativeLoot.
function LootNoticePopup({ notice, onDismiss }) {
    if (!notice) return null
    return (
        <Popup onClickOrKeyDown={onDismiss}>
            <div className='initiative-loot-notice'>
                <h3>
                    <i className="fa-solid fa-coins" aria-hidden="true"></i> No loot to generate
                </h3>
                <p>{notice}</p>
            </div>
        </Popup>
    )
}

export default function InitiativeLoot({ tvMode = false, campaignName, playtestActive: forced = null, lootNotice = null, onDismissLootNotice, ...panelProps }) {
    if (tvMode) return null
    return (
        <>
            <LootGate campaignName={campaignName} forced={forced} {...panelProps} />
            <LootNoticePopup notice={lootNotice} onDismiss={onDismissLootNotice} />
        </>
    )
}

// Playtest gate + sentinel relabel — hoisted out of the wrapper's former body
// (the panel body sits AT the eslint complexity ceiling, PlayerLocalhostHpRow
// precedent; the wrapper stays branch-thin so future loot-lane additions never
// trip it). Same resolved disabled/title/copy decisions, same bytes handed to
// LootPanel — the hook rides here so a TV-mode InitiativeLoot never mounts it.
function LootGate({ campaignName, forced = null, ...panelProps }) {
    const stamp = useRuntimeValue('campaign', PLAYTEST_KEY, campaignName)
    const playtestActive = forced !== null ? forced : stamp?.active === true
    const sentinelOnly = isSentinelOnlyDraft(panelProps.lootData, panelProps.lootTextValue)
    const awardLabel = panelProps.awardingLoot
        ? (sentinelOnly ? XP_ONLY_AWARDING_LABEL : 'Awarding...')
        : (sentinelOnly ? XP_ONLY_LABEL : 'Award Loot')
    return (
        <LootPanel
            {...panelProps}
            generateDisabled={panelProps.generatingLoot || playtestActive}
            generateTitle={playtestActive ? 'Disabled during playtest' : 'Generate loot from defeated monsters in combat'}
            awardDisabled={panelProps.awardingLoot || playtestActive}
            awardOpenDisabled={playtestActive}
            awardTitle={playtestActive
                ? 'Disabled during playtest'
                : (sentinelOnly ? XP_ONLY_TITLE : 'Award loot and XP to party')}
            awardLabel={awardLabel}
            awardConfirmNote={sentinelOnly ? XP_ONLY_CONFIRM_NOTE : ''}
        />
    )
}

function LootPanel({
    lootData,
    generatingLoot,
    lootTextValue,
    setLootTextValue,
    showAwardLoot,
    setShowAwardLoot,
    handleGenerateLoot,
    handleAwardLoot,
    handleClearLoot,
    characters,
    generateDisabled,
    generateTitle,
    awardDisabled,
    awardOpenDisabled,
    awardTitle,
    awardLabel,
    awardConfirmNote,
}) {
    const hasLoot = lootData.lootEntries.length > 0 || lootTextValue.length > 0
    const xpPerCharacter = Math.floor(lootData.totalEncounterXp / (characters && characters.length > 0 ? characters.length : 1))
    const depositParts = Object.entries(parseCurrencyFromLootText(lootTextValue)).filter(([, amount]) => amount > 0)
    const depositNote = depositParts.map(([key, amount]) => `${amount} ${key}`).join(', ')
    return (
        <div className='initiative-loot-section'>
            <div className='initiative-loot-header'>
                <i className="fa-solid fa-gem"></i>&nbsp; Loot
                {hasLoot && (
                  <button
                    className='ct-btn ct-btn-sm ct-btn-danger'
                    onClick={handleClearLoot}
                    title="Clear loot suggestions"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
            </div>
            <button
              className='ct-generate-btn'
              onClick={handleGenerateLoot}
              disabled={generateDisabled}
              title={generateTitle}
            >
              <i className="fa-solid fa-coins"></i>&nbsp; {generatingLoot ? 'Generating...' : 'Generate Loot'}
            </button>
            {hasLoot && (
              <>
                <textarea
                  className='initiative-loot-textarea'
                  value={lootTextValue || lootData.lootEntries.join('\n')}
                  onChange={(e) => setLootTextValue(e.target.value)}
                  placeholder="Loot will appear here..."
                  rows={6}
                />
                {lootData.totalEncounterXp > 0 && (
                  <div className='initiative-xp-summary'>
                    <span className='initiative-xp-label'>
                      <i className="fa-solid fa-star"></i>&nbsp; Encounter XP: {lootData.totalEncounterXp.toLocaleString()} total &middot; {xpPerCharacter} per character
                    </span>
                    {showAwardLoot && (
                      <div className='initiative-award-loot-actions'>
                        {depositNote && (
                          <span
                            className='initiative-loot-deposit-note'
                            title="Currency from the loot lines will be credited to party inventory"
                          >
                            <i className="fa-solid fa-sack-dollar"></i>&nbsp;+{depositNote} to party inventory
                          </span>
                        )}
                        {awardConfirmNote && (
                          <span
                            className='initiative-loot-deposit-note'
                            title="The draft holds only the no-loot sentinel"
                          >
                            <i className="fa-solid fa-scroll"></i>&nbsp;{awardConfirmNote}
                          </span>
                        )}
                        <button
                          className='ct-btn ct-btn-primary'
                          onClick={handleAwardLoot}
                          disabled={awardDisabled}
                          title={awardTitle}
                        >
                          <i className="fa-solid fa-trophy"></i>{awardLabel}
                        </button>
                        <button
                          className='ct-btn'
                          onClick={() => setShowAwardLoot(false)}
                          title="Cancel"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                    {!showAwardLoot && lootTextValue.length > 0 && (
                      <button
                        className='ct-btn ct-btn-primary'
                        onClick={() => setShowAwardLoot(true)}
                        disabled={awardOpenDisabled}
                        title={awardTitle}
                      >
                        <i className="fa-solid fa-trophy"></i>{awardLabel}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
        </div>
    )
}
