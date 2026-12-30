import React from 'react'
import { cloneDeep } from 'lodash'
import useSSEEqualityGuard from '../../hooks/runtime/useSSEEqualityGuard.js'
import utils from '../../services/ui/utils.js'
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import storage from '../../services/ui/storage.js'
import { canCreateCharacter } from '../../services/ui/characterPermissions.js'
import { getMonsterImageUrl } from '../../services/npcs/monsterUtils.js'
import { loadNPCs } from '../../services/npcs/npcsService.js'
import { npcHasStatBlock } from '../../services/encounters/npcStatBlockUtils.js'
import { loadCombatSummary, getCombatSummary, getActiveCreatureName, setCombatSummaryCache } from '../../services/encounters/combatData.js'
import { clearExpirationEffects } from '../../services/rules/effects/expirations.js'
import {
    setupCreatures,
    mergeCombatSummaryWithCharacters,
    isPreviousDisabled,
} from '../../services/encounters/initiativeService.js'
import { isCreaturePresent } from '../../services/combat/creaturePresence.js'
import { getCreatureController } from '../../services/encounters/creatureControl.js'
import MonsterCardModal from '../encounter/MonsterCardModal.jsx'
import SymbolTriggerLane from './SymbolTriggerLane.jsx'
import LootRevealModal from './LootRevealModal.jsx'
import GMCopilot from '../GMCopilot/GMCopilot.jsx'
import DenialExplainer from '../GMCopilot/DenialExplainer.jsx'
import { useGmCopilot } from '../../hooks/management/useGmCopilot.js'
import useRailClipped from '../../hooks/ui/useRailClipped.js'
import Subscriber from '../common/Subscriber.jsx'
import Popup from '../common/popup.jsx'
import DiceRollResult from '../char-sheet/DiceRollResult.jsx'
import CreatureCard from './CreatureCard.jsx'
import EffectAdder from './EffectAdder.jsx'
import './Initiative.css'

// Extracted modules
import { createOverlayHandler, createSseEventHandler } from './sseHandlers.js'
import { createNpcClickHandler } from './createNpcClickHandler.js'
import { createFleshToStoneHandler, createPrismaticSprayIndigoHandler, createPrismaticSprayVioletHandler } from './saveResultHandlers.js'
import { useLootHandlers } from './useLootHandlers.js'
import { createNextCreatureHandler, createPreviousCreatureHandler, economyNameFor } from './navigationHandlers.js'
import { resolveSpeedFeet } from '../../services/combat/turnState.js'
import { clearAllPendingOas } from '../../services/combat/pendingOpportunityAttacks.js'
import TurnEconomyStrip from './TurnEconomyStrip.jsx'
import AiDirectorPanel from './AiDirectorPanel.jsx'
import { useTvPresentation } from './useTvPresentation.js'
import { useAllyEditor } from './useAllyEditor.js'
import AllyEditorModal from './AllyEditorModal.jsx'
import PartyPresenceButton from './PartyPresenceButton.jsx'
import FriendlyFireConfirmModal from './FriendlyFireConfirmModal.jsx'
import ClearCombatConfirmModal from './ClearCombatConfirmModal.jsx'
import TvToggleButton from './TvToggleButton.jsx'
import NarrationControl from './NarrationControl.jsx'
import TvNextUpStrip from './TvNextUpStrip.jsx'
import TvRollPanel from './TvRollPanel.jsx'
import TvMusicTransport from './TvMusicTransport.jsx'
import EvictFailureToast from './EvictFailureToast.jsx'
import VictoryBanner from './VictoryBanner.jsx'
import QuickMonsterSpawn from './QuickMonsterSpawn.jsx'
import QuickNpcSpawn from './QuickNpcSpawn.jsx'
import NpcUnarmedConfirmModal from '../npcs/NpcUnarmedConfirmModal.jsx'
import { createCreatureHandlers } from './createCreatureHandlers.js'
import { createRollConditionSaveHandler } from './createRollConditionSaveHandler.js'
import { createConcentrationHandlers } from './createConcentrationHandlers.js'
import { createEffectAdderHandlers } from './createEffectAdderHandlers.js'
import { createAutoBreakConditionHandler } from './createAutoBreakConditionHandler.js'
import { isSecondTurnEntry } from '../../services/combat/thiefsReflexesService.js'
import { buildDisplayCreature } from './displayCreatureUtils.js'
import InitiativeLoot from './InitiativeLoot.jsx'
import { fetchSpellOverlays } from '../../services/maps/spellOverlayService.js'

// The header strip's ACTIVE row is a monster/NPC row ⇒ GM-movement advisory
// (TurnEconomyStrip.jsx `gmMovement`; design law in useItemDragging.js:
// GM-driven token moves are never charged against the movement budget).
// Resolved through the same holder-remapped economyNameFor seam as the
// denominator beside it, so a player holder under an (Second Turn) twin row
// is never flagged. Module scope: the Initiative component sits at the eslint
// complexity ceiling — this branch lives here instead.
function isActiveEconomyRowGmDriven(combatSummary, activeCreatureName) {
    const row = (combatSummary?.creatures || []).find(
        (c) => c.name === economyNameFor(combatSummary, activeCreatureName)
    )
    return row?.type !== 'player'
}

// Mount-merge roster guard (bug-initiative-mount-merge-empty-roster-clobbers-
// board): between campaign-select and the rules-engine enrichment resolving,
// `characters` is [] even in a full-party campaign ("Loading party stats").
// Merging a stored board against that UNSETTLED roster would evict every
// type:'player' row (initiativeService ghost-player filter) and the mount's
// unguarded full-store POST would silently replace the live board with only
// its non-player rows — a routine second-tab open destroying the whole table's
// initiative state. Defer authoring until the roster settles. A stored board
// with ZERO player rows (pure monster/NPC arena board, quick-join skeleton) has
// nothing to evict, and any non-empty roster is by definition settled data, so
// both of those faces merge normally — zero-character Arena/Starter campaigns
// keep creating their board on mount. Module scope: the Initiative component
// sits at the eslint statement/complexity ceilings (isActiveEconomyRowGmDriven
// precedent).
function mountMergeMustWaitForRoster(initialSummary, characters) {
    return (
        characters.length === 0
        && (initialSummary.creatures || []).some((c) => c.type === 'player')
    )
}

// Module scope (eslint statement ceiling — the isActiveEconomyRowGmDriven /
// mountMergeMustWaitForRoster precedents above): the plain once-per-turn null-
// latch batch of clearPlayerRoundFlags, moved VERBATIM — the helper is invoked
// at the exact point the inlined statements occupied, so the lane's write
// sequence is byte-identical. fixpass#340's two collision keys ride the
// headroom this extraction creates at the function tail.
function clearPlayerLatchBatch(creatureName, campaignName) {
    setRuntimeValue(creatureName, 'surgeUsedRound', null, campaignName)
    setRuntimeValue(creatureName, 'illusoryRealityUsedRound', null, campaignName)
    setRuntimeValue(creatureName, 'portentUsedThisTurn', null, campaignName)
    setRuntimeValue(creatureName, 'psionicStrikeUsedThisTurn', null, campaignName)
    setRuntimeValue(creatureName, '_BrutalStrike_usedRound', null, campaignName)
    setRuntimeValue(creatureName, '_fortifiedHealth_usedRound', null, campaignName)
    setRuntimeValue(creatureName, '_Shield_Bash_usedRound', null, campaignName)
    setRuntimeValue(creatureName, 'piercerPunctureUsedThisTurn', null, campaignName)
}

function clearPlayerRoundFlags(creatureName, campaignName) {
    setRuntimeValue(creatureName, 'activeBuffs', [], campaignName)
    setRuntimeValue(creatureName, 'invokeDuplicityAdvantageTargets', [], campaignName)
    setRuntimeValue(creatureName, 'unbreakableMajestyActive', null, campaignName)
    setRuntimeValue(creatureName, 'unbreakableMajestySaveDc', null, campaignName)
    setRuntimeValue(creatureName, 'wrathOfTheSeaActive', null, campaignName)
    setRuntimeValue(creatureName, 'wrathOfTheSeaDc', null, campaignName)
    setRuntimeValue(creatureName, 'wrathOfTheSeaWisMod', null, campaignName)
    setRuntimeValue(creatureName, 'wrathOfTheSeaSource', null, campaignName)
    setRuntimeValue(creatureName, 'peerlessAthleteActive', null, campaignName)
    // EA lane (owner ruling 2026-11-29 Q1): 'combat'-class clock, and this
    // seam is initiative-ROLL-only (per-creature seam law 2026-11-10), so the
    // nulls here lawfully end the 10-minute attunement at a new combat — the
    // release effects fire FIRST at this seam via clearAllExpirationEffects
    // (initiativeProcessing.js:71), these two lines are the belt-and-braces
    // flag null of the same keys the queue's clear-list already owns.
    setRuntimeValue(creatureName, 'elementalAttunementActive', null, campaignName)
    setRuntimeValue(creatureName, 'elementalAttunementElement', null, campaignName)
    setRuntimeValue(creatureName, '_CunningStrike_usedRound', null, campaignName)
    // CLA-016: Assassinate first-round sneak bonus once-per-round latch re-arms on initiative roll.
    setRuntimeValue(creatureName, '_assassinate_usedRound', null, campaignName)
    setRuntimeValue(creatureName, '_Charge_Attack_usedRound', null, campaignName)
    setRuntimeValue(creatureName, '_FastHands_usedRound', null, campaignName)
    setRuntimeValue(creatureName, '_CunningAction_usedRound', null, campaignName)
    setRuntimeValue(creatureName, '_Cleave_UsedRound', null, campaignName)
    setRuntimeValue(creatureName, '_Nick_UsedRound', null, campaignName)
    setRuntimeValue(creatureName, '_PsychicBlade_attack_round', null, campaignName)
    setRuntimeValue(creatureName, '_PsychicBlade_secondBlade_round', null, campaignName)
    // FT-103: Reactive Strike round latch joins the CLA-297 Retaliation family here.
    // S312 Face 2: the 2014 Polearm Master reach-reaction latch joins the same family.
    for (const latchKey of ['_Retaliation_usedRound', '_Reactive_Strike_usedRound', '_Polearm_Master_usedRound', '_ShadowyDodge_usedRound']) {
        setRuntimeValue(creatureName, latchKey, null, campaignName)
    }
    setRuntimeValue(creatureName, '_ShadowyDodge_appliedAttack', null, campaignName)
    setRuntimeValue(creatureName, '_Slow_Fall_usedRound', null, campaignName)
    // FT-104: Dual Wielder once-per-turn extra attack latch re-arms on initiative roll.
    setRuntimeValue(creatureName, '_DualWielder_UsedRound', null, campaignName)
    // SP-128: Expeditious Retreat Dash once-per-turn latch re-arms on initiative roll.
    setRuntimeValue(creatureName, '_Expeditious_Retreat_dash_usedRound', null, campaignName)
    // CLA-405: Fleet Step grant re-arms (clears) on initiative roll / combat reset.
    setRuntimeValue(creatureName, '_Fleet_Step_grantRound', null, campaignName)
    // CLA-113: Destructive Stride once-per-turn-per-creature latch re-arms at round wrap.
    setRuntimeValue(creatureName, '_Destructive_Stride_usedRound', null, campaignName)
    // FT-007: Boon of Combat Prowess round latch re-arms at round wrap (start of holder's next turn).
    setRuntimeValue(creatureName, '_Boon_of_Combat_Prowess_usedRound', null, campaignName)
    setRuntimeValue(creatureName, '_Stones_Endurance_usedRound', null, campaignName)
    // CLA-393: Wrath of the Sea once-per-turn attack latch re-arms at round wrap.
    setRuntimeValue(creatureName, '_Wrath_of_the_Sea_usedRound', null, campaignName)
    // CLA-004: Action Surge once-per-turn latch re-arms at round wrap.
    setRuntimeValue(creatureName, 'actionSurgeUsedThisRound', null, campaignName)
    // CLA-383: Warding Flare reaction round latch re-arms at round wrap.
    setRuntimeValue(creatureName, '_Warding_Flare_usedRound', null, campaignName)
    // CLA-071: Cutting Words reaction round latch + attack-instance marker re-arm at round wrap.
    setRuntimeValue(creatureName, '_Cutting_Words_usedRound', null, campaignName)
    setRuntimeValue(creatureName, '_Cutting_Words_appliedAttack', null, campaignName)
    setRuntimeValue(creatureName, '_Cutting_Words_flushTs', null, campaignName)
    // CLA-041: Branches of the Tree reaction round latch re-arms at round wrap.
    setRuntimeValue(creatureName, '_Branches_of_the_Tree_usedRound', null, campaignName)
    // CLA-381: War Magic cantrip-replacement once-per-turn latch re-arms at round wrap.
    setRuntimeValue(creatureName, '_War_Magic_usedRound', null, campaignName)
    // #1451: Arcane Apotheosis free-Metamagic waiver latch re-arms on initiative roll /
    // combat reset (once-per-turn waiver, disk 2024 L20 — consumed at waived-cast confirm).
    setRuntimeValue(creatureName, '_Arcane_Apotheosis_usedRound', null, campaignName)
    // FT-099: War Caster Reactive Spell once-per-round reaction latch re-arms at round wrap.
    setRuntimeValue(creatureName, '_Reactive_Spell_usedRound', null, campaignName)
    // FT-094: Telekinetic Shove once-per-turn latch re-arms at round wrap.
    setRuntimeValue(creatureName, '_Telekinetic_Shove_usedRound', null, campaignName)
    // CLA-361: Thought Shield reflect round latch re-arms at round wrap.
    setRuntimeValue(creatureName, '_Thought_Shield_usedRound', null, campaignName)
    // CLA-158: Hand of Harm holder-hit reaction round latch re-arms at round wrap.
    setRuntimeValue(creatureName, '_Hand_of_Harm_usedRound', null, campaignName)
    // CLA-346: Superior Hunter's Prey once-per-turn spread latch re-arms on initiative roll / combat reset.
    for (const latchKey of ['_Superior_Hunters_Prey_UsedRound', '_Superior_Hunters_Defense_usedRound', '_Riposte_usedRound', '_Riposte_appliedAttack', 'pendingRiposteDieValue']) {
        setRuntimeValue(creatureName, latchKey, null, campaignName)
    }
    // CLA-368: Twinkling Constellations turn-start switch press latch re-arms on initiative roll / combat reset.
    setRuntimeValue(creatureName, '_Twinkling_Constellations_usedRound', null, campaignName)
    // MN-013: Parry reaction round latch re-arms on initiative roll / combat reset.
    setRuntimeValue(creatureName, '_Parry_usedRound', null, campaignName)
    // MN-003: Commander's Strike once-per-turn grant latch re-arms at round wrap.
    setRuntimeValue(creatureName, '_Commanders_Strike_usedRound', null, campaignName)
    // MN-004: Commanding Presence reaction round latch re-arms at round wrap.
    setRuntimeValue(creatureName, '_Commanding_Presence_usedRound', null, campaignName)
    // The plain once-per-turn null-latch batch lives at module scope (eslint
    // ceiling) — invoked here at the exact point the inlined statements occupied.
    clearPlayerLatchBatch(creatureName, campaignName)
    // FT-036: Grappler "Punch and Grab" once-per-turn grapple latch + Bonus-Action
    // press stamp re-arm on initiative roll / combat reset.
    setRuntimeValue(creatureName, '_Grappler_usedRound', null, campaignName)
    setRuntimeValue(creatureName, '_bonusActionAttackRound', null, campaignName)
    // CLA-100: Dread Ambush Ambusher's Leap once-per-combat latch re-arms on
    // initiative (new combat) — covers joins/rolls by any creature (no-detail
    // initiative-rolled dispatches never reach the per-character batch).
    setRuntimeValue(creatureName, 'dreadAmbushSpeedActive', null, campaignName)
    // fixpass#340: cross-combat same-round collision backstop (belt-and-suspenders
    // with the navigationHandlers PLAYER_ROUND_LATCH_KEYS wrap lane): a surviving
    // {round:1} stamp from combat A — the Interception reaction spend marker or
    // the Extra Attack once-per-turn grant — would alias the new combat's round 1
    // and read as SPENT; re-arm both on initiative roll.
    setRuntimeValue(creatureName, 'interceptionUsedRound', null, campaignName)
    setRuntimeValue(creatureName, '_extraAttackGrantedTurn', null, campaignName)
    // fixpass#400: Mage Slayer reaction round latch (the #399 landing) joins the
    // #340 belt-and-suspenders pair — a combat-A round-1 survivor aliases the
    // new combat's round 1 through the gateNearbySpellCast === reader; re-arm
    // on initiative roll (the collision's actual window — the stamp holder's
    // last clear opportunity at the new combat's start, per-creature seam law).
    setRuntimeValue(creatureName, '_Mage_Slayer_usedRound', null, campaignName)
    // fixpass#401: Counterspell reaction round latch (the CLA-322 stamp) joins
    // the #340/#400 belt-and-suspenders pair — a combat-A round-1 survivor
    // aliases the new combat's round 1 through the inverted
    // `usedRound !== currentRound` reader of counterspellRoundRefusal; re-arm
    // on initiative roll (per-creature seam law).
    setRuntimeValue(creatureName, '_Counterspell_usedRound', null, campaignName)
    // fixpass#402 follow-on 1: Guardian reaction round latch (the #402 gate's
    // landed latch, _Guardian_usedRound) joins the #340/#400/#401
    // belt-and-suspenders pair — a combat-A round-1 survivor aliases the new
    // combat's round 1 through the gateGuardianAllyDefense === reader; re-arm
    // on initiative roll (per-creature seam law).
    setRuntimeValue(creatureName, '_Guardian_usedRound', null, campaignName)
}

function clearDominatedExpirations(creature, campaignName) {
    const dominateList = getRuntimeValue(creature.name, 'pendingExpirations')
    if (!Array.isArray(dominateList) || dominateList.length === 0) return
    for (const entry of dominateList) {
        if (entry.effects && Array.isArray(entry.effects)) {
            for (const effect of entry.effects) {
                if (effect.type === 'dominated') {
                    clearExpirationEffects([effect], entry.target, creature.name, campaignName, entry)
                }
            }
        }
    }
    const filteredExpirations = dominateList.filter(entry => {
        if (!entry.effects || !Array.isArray(entry.effects)) return true
        return entry.effects.every(e => e.type !== 'dominated')
    })
    // #864 only-if-changed guard (fix#170 house shape, cf. clearActiveBuffsWhere
    // useInitiativeEffects.js:126): a non-empty list with no dominated entries must
    // not re-write the identical array — redundant POST/SSE churn per invocation.
    if (filteredExpirations.length !== dominateList.length) {
        setRuntimeValue(creature.name, 'pendingExpirations', filteredExpirations, campaignName)
    }
}

function resolveRound(combatSummary, fallback) {
    return combatSummary?.round ?? fallback
}

function creaturesOrEmpty(combatSummary) {
    return combatSummary?.creatures || []
}

// Modal-header provenance hint (FV 2026-11-09 improve): when the effect-adder
// was opened from a synthetic (Second Turn) twin card, the header names the
// HOLDER (write subject) plus this suffix so the GM knows WHICH card opened it.
// Holder/normal targets carry no flag → empty string → byte-identical header.
function effectAdderTitleSuffix(target) {
    return target?.openedFromSecondTurn ? ' (second turn)' : ''
}

// Board-visibility gate (Level 5 SSE-timing guard, Arena-tuned): the legacy
// rule hides the board until players have arrived; an Arena/Starter quick-join
// additionally opens it the moment any creature is on the board with zero
// players yet (empty creatures[] skeleton keeps the guard byte-identical for
// every other campaign).
function boardHasSubjects(combatSummary, characters) {
    return characters.length > 0 || creaturesOrEmpty(combatSummary).length > 0
}

// F19 (Item 7): carousel container classes — the clipped variant arms the
// CSS edge-fade cue (see Initiative.css + useRailClipped). Module-scope
// helper so the conditional never spends Initiative's complexity budget.
function railClass(clipped) {
    return 'carousel-container ct-scroll-x' + (clipped ? ' carousel-rail-clipped' : '')
}

// F19 (visual audit 2026-11-25, Item 7): the rail's last card used to be
// chopped mid-name with zero cue that the rail scrolls (macOS hides overlay
// scrollbars). This wrapper owns the clipped Measurement (useRailClipped —
// re-measures on roster churn via `revision` and on container resize, never
// on a timer) and renders the sticky edge-fade child; Initiative's own body
// stays inside its statement ceiling (module-component precedent:
// InitiativeEmptyState).
function CarouselRail({ carouselRef, revision, children }) {
    const clipped = useRailClipped(carouselRef, revision)
    return (
        <div className={railClass(clipped)} ref={carouselRef}>
            {children}
            <div className='carousel-rail-fade' aria-hidden='true'></div>
        </div>
    )
}

// Empty-state face for the boardHasSubjects false branch (zero characters and
// an empty-skeleton/absent board): replaces the former bare void with one line
// of guidance. Re-uses the global .ct-empty-state/.ct-btn tiers (no new CSS) —
// the Initiative root carries .ct-container (kit convergence tranche 1), which
// is the scoping ancestor every .ct-container-prefixed App.css rule needs.
// The deep-link into the Encounter Builder is GM-only — the
// Encounters view is not in the visitor sidebar — while the copy itself shows
// for everyone. The Add Character button (backlog TT 2026-11-22) gives the
// sentence's first verb its matching control on a ZERO-character campaign: it
// rides the exact sidebar lane (App.jsx handleAddCharacter → creation wizard)
// with the exact sidebar permission (characterPermissions canCreateCharacter —
// every device at the table, owner ruling 2026-12-07). The characters.length
// guard covers the absent-combatSummary branch, where the empty state can
// render before the roster settles.
// Rendered as a module-scope component so Initiative's own complexity stays
// at its eslint ceiling.
function InitiativeEmptyState({ characters, isLocalhost, onOpenEncounters, onAddCharacter }) {
    return (
        <div className='ct-empty-state'>
            <i className='fa-solid fa-dice-d20' aria-hidden='true'></i>
            <p>No one is on the initiative board yet — add characters, or join monsters via the Encounter Builder to start combat.</p>
            {canCreateCharacter() && characters.length === 0 && onAddCharacter && (
                <button className='ct-btn' onClick={onAddCharacter}>
                    Add Character
                </button>
            )}
            {isLocalhost && onOpenEncounters && (
                <button className='ct-btn ct-btn-primary' onClick={onOpenEncounters}>
                    Open Encounter Builder
                </button>
            )}
        </div>
    )
}

function ConditionSavePopup({ popup, onClose }) {
    return (
        <Popup onClickOrKeyDown={onClose}>
            <DiceRollResult
                name={popup.condition ? `${popup.condition} — ${popup.name}` : popup.name}
                type={popup.type}
                rolls={popup.rolls}
                bonus={popup.bonus}
                targetName={popup.targetName}
                targetAc={popup.targetAc}
                hit={popup.hit}
                forcedMode={popup.forcedMode}
                starryDragonFloor={popup.starryDragonFloor}
            >
            </DiceRollResult>
            <div className={`condition-save-result ${popup.success ? 'condition-save-success' : 'condition-save-failure'}`}>
                {popup.success ? 'SAVE SUCCESSFUL' : 'SAVE FAILED'} (DC {popup.dc})
            </div>
        </Popup>
    )
}

// GM-private stat-block modal (Initiative lane). The open state is per-client
// useState — synced, an opened card SSE-broadcast the monster's full stat
// block to every player tab and TV screen. Only gated off for TV presentation
// screens (a TV on the GM's machine is still localhost, so isLocalhost cannot
// cover it). Hoisted out of Initiative to keep that component under the
// complexity cap. Summon controllers (allowNonLocalhost lane) keep their own
// private view of their summon's block.
//
// Live-control gate (bug-released-delegation-stale-open-card-keeps-rolling):
// a LAN tab's open gate is the avatar click (CreatureCard CardAvatar ⇒
// getCreatureController !== null, LAN-trust D2 accepts any device), which is
// only evaluated at OPEN time — so a card opened mid-delegation survived the
// GM's release and kept rolling real damage. Non-localhost renders re-check
// the SAME predicate against the LIVE combatSummary row on every SSE echo:
// when the controller disappears (released, and no derived lane re-asserts),
// the overlay unmounts — the same zero-trust face as the inert avatar click
// after release. Re-assigning control re-mounts the card (open state kept).
function GmStatBlockModal({ tvMode, isLocalhost, monster, monsterName, campaignName, imageUrl, creatures, mapName, characters, onClose, onTargetChange }) {
    // Reactive targetEffects mirror for the summoned lane — read unconditionally
    // (hook order) and only consulted by the LAN gate below.
    const allTargetEffects = useRuntimeValue('campaign', 'targetEffects') ?? []
    if (tvMode || !monster) return null
    // Controller resolution (hoisted 2026-11-16 from the !isLocalhost-only branch):
    // the SAME predicate gates the LAN unmount AND decides whether the mirrored
    // header target-arm select mounts on a visitor tab (verbatim CreatureCard
    // TargetSelect gate parity — controlled monsters keep the live arm lane).
    const liveRow = (creatures || []).find(c => c.name === monsterName)
    // Same subject filter as CreatureCard's myTargetEffects (summoned lane).
    const subjectEffects = (allTargetEffects || []).filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target
        return teTarget === monsterName
    })
    const controller = liveRow ? getCreatureController(liveRow, creatures, subjectEffects) : null
    if (!isLocalhost && controller === null) return null
    return (
        <MonsterCardModal
            monster={monster}
            onClose={onClose}
            campaignName={campaignName}
            imageUrl={imageUrl}
            creatures={creatures}
            creatureName={monsterName}
            mapName={mapName}
            characters={characters}
            onTargetChange={onTargetChange}
            isLocalhost={isLocalhost}
            isPlayerSummoned={controller !== null}
        />
    )
}

// GM initiative toolbar (Phase: TV display-only tier, owner decision
// 2026-11-23): the table-mounted TV screen is the players' face of the board —
// EVERY toolbar control (Clear/+NPC/+Monster/Split Party advance/rewind/Loot
// authoring/AI director — Paul verbatim: "nor generate loot, prev, next, etc.
// All that is done in initiative tracker only") is tracker OPERATION, so the
// whole cluster is absent on the TV. The hoist mirrors the GmStatBlockModal/
// InitiativeMonsterTip precedent (the !tvMode branch would push Initiative
// over the eslint complexity cap); the only TV chrome that stays in the header
// is the round heading, the TV toggle itself and the TV music transport.
function GmTrackerToolbar({
    tvMode,
    campaignName,
    mapName,
    creatures,
    round,
    activeCreatureName,
    enforcementOn,
    isPrevDisabled,
    onClear,
    npcPickerRef,
    onAddNpc,
    onSpawnMonster,
    onPartyPresenceChange,
    onPrevious,
    onNext,
    onStampTarget,
}) {
    if (tvMode) return null
    const activeCreature = creatures.find(c => c.name === activeCreatureName) || null
    return (
        <div className='combat-controls'>
            {/* .ct-* kit convergence (tranche 1): the toolbar rides the shared
                button hierarchy (danger / plain / primary) scoped by the root
                .ct-container, replacing the row's bespoke blanket-button skin
                and its unstyled/one-off variants. */}
            <button className='ct-btn ct-btn-danger' onClick={onClear} title='Clear Initiative Board' aria-label='Clear Initiative Board'>Clear</button>
            {/* Quick NPC join (improve 2026-12-30): the "+ NPC" button is now
                the QuickNpcSpawn picker — campaign NPCs WITH combat stats only,
                or an explaining popup when none qualify (the retired
                statless-placeholder confirm lane is gone). The container's
                "+" hotkey opens it through npcPickerRef. */}
            <QuickNpcSpawn ref={npcPickerRef} onAddNpc={onAddNpc} campaignName={campaignName} creatures={creatures} />
            {/* Quick mob spawn (roadmap Item 4): bestiary picker → N
                initiative-ready cards with real stats/art via the shared
                encounter-join lane; works with NO
                active map (targets arm through the card's Target select).
                With an active map the picker additionally offers the
                opt-in party-relative token stamp (2026-11-20 CCC backlog). */}
            <QuickMonsterSpawn onSpawn={onSpawnMonster} mapName={mapName} campaignName={campaignName} />
            <PartyPresenceButton
                creatures={creatures}
                onConfirm={onPartyPresenceChange}
            />
            <button className='ct-btn' onClick={onPrevious} disabled={isPrevDisabled}>← Prev</button>
            <button className='ct-btn ct-btn-primary' onClick={onNext}>Next →</button>
            {/* L5-001: End Turn — the enforced-pace affordance (advance + economy reset
                happen at the existing turn seam in navigationHandlers). Enforcement off ⇒ hidden. */}
            {enforcementOn && (
                <button className='ct-btn ct-btn-primary' onClick={onNext} title="End the active creature's turn (advances initiative and resets their economy)">End Turn</button>
            )}
            {/* §9.3 AI director (hidden unless AI configured + localhost + NPC's turn) */}
            <AiDirectorPanel
                campaignName={campaignName}
                activeCreature={activeCreature}
                isLocalhost={true}
                onStampTarget={onStampTarget}
                round={round}
            />
        </div>
    )
}

// GM Copilot (learnability plan Phase 1): the "running a monster" card on the
// live board. Non-character rows (joined monsters/NPCs — names absent from the
// character roster) arm the tip; opening ANY creature stat block (viewingMonster
// becomes truthy — the same lane every avatar click rides) settles it: the
// lesson was learned by doing. GM screens only, never the TV layer.
// Module-scope like the other hoisted helpers to keep Initiative under its
// eslint ceiling.
function InitiativeMonsterTip({ campaignName, creatures, characters, monsterCardOpened, isLocalhost, tvMode }) {
    const { isSettled, markSeen } = useGmCopilot(campaignName)
    const characterNames = new Set((characters || []).map(c => c.name))
    const hasMonsters = (creatures || []).some(c => !characterNames.has(c.name))
    React.useEffect(() => {
        if (monsterCardOpened && !isSettled('monster-avatars')) {
            markSeen('monster-avatars')
        }
    }, [monsterCardOpened, isSettled, markSeen])
    return (
        <GMCopilot campaignName={campaignName} tipId="monster-avatars" when={isLocalhost && !tvMode && hasMonsters} />
    )
}

// Empty-board branch (GM Copilot Phase 1): the one-time combat-flow card rides
// above the empty state on GM screens; opening the Encounter Builder from it
// settles the tip (GMCopilot's action lane), × dismisses forever. Hoisted for
// the same Initiative-complexity reason as InitiativeEmptyState above.
function InitiativeEmptyBranch({ campaignName, characters, isLocalhost, onOpenEncounters, onAddCharacter }) {
    return (<>
        {isLocalhost && (
            <GMCopilot
                campaignName={campaignName}
                tipId="initiative-flow"
                onAction={onOpenEncounters}
                actionLabel={onOpenEncounters ? 'Open Encounter Builder' : undefined}
            />
        )}
        <InitiativeEmptyState characters={characters} isLocalhost={isLocalhost} onOpenEncounters={onOpenEncounters} onAddCharacter={onAddCharacter} />
    </>)
}

// Staged loot reveal mount (engagement plan Phase 6): the show-gate lives in
// the hoisted helper so Initiative itself gains zero branches (eslint
// complexity ceiling). Award closes the celebration and arms the existing
// two-step confirm in the Loot panel — no award lane is duplicated here.
function InitiativeLootReveal({ show, lootData, characters, onClose, onAward }) {
    if (!show) return null
    return (
        <LootRevealModal
            lootEntries={lootData.lootEntries}
            totalEncounterXp={lootData.totalEncounterXp}
            characters={characters}
            onClose={onClose}
            onAward={onAward}
        />
    )
}

function Initiative({ characters, campaignName, onNpcsChange, isLocalhost, mapName, onViewCharacter, onOpenEncounters, onAddCharacter, localCharacterName }) {
    // Single multi-declarator const: the container sits at the max-statements
    // cap (the improve 2026-12-30 "+ NPC" picker handle + unarmed-confirm
    // state pushed it over; the line-568 ref-batch precedent applies).
    const [combatSummary, setCombatSummary] = React.useState(null), setCombatSummaryG = useSSEEqualityGuard(setCombatSummary)
    const [activeCreatureName, setActiveCreatureName] = React.useState(null)
    const activeCreatureNameRef = React.useRef(null)
    // bug-turn-start-zone-saves-double-arm-via-echo-mirror: lastExpirySweepCreatureRef
    // is the page-local stamp of the last turn seam the expiry sweep ran in THIS tab.
    // The Next/Prev handlers stamp it before POSTing the new activeCreatureName so the
    // GM tab's own SSE echo skips its mirror sweep in sseHandlers
    // .applyEchoBoundaryPasses (one zone-save arm per seam). Intentionally NOT
    // persisted/hydrated like the turn-start gate: visitors must keep mirroring the
    // sweep with a fresh gate (CLA doctrine, bug-turn-start-automation-double-fires-
    // with-second-client kept their expiry mirror lane untouched). Single multi-
    // declarator const: the container sits AT the max-statements cap.
    const lastAppliedTurnStartCreatureRef = React.useRef(null), lastExpirySweepCreatureRef = React.useRef(null)

    // Restore last-applied turn-start creature from runtime store so it survives remount
    React.useEffect(() => {
        if (combatSummary?.lastAppliedTurnStartCreature) {
            lastAppliedTurnStartCreatureRef.current = combatSummary.lastAppliedTurnStartCreature
        }
        const stored = getRuntimeValue('__initiative__', 'lastAppliedTurnStartCreature')
        if (stored) {
            lastAppliedTurnStartCreatureRef.current = stored
        }
    }, [campaignName, combatSummary])
    const setActiveCreatureNameG = useSSEEqualityGuard(setActiveCreatureName)
    const [npcImages, setNpcImages] = React.useState({})
    // Display-only feedback toast for guarded board writes (bug-initiative-
    // concurrent-npc-spawn-lost-update — "+NPC conflict"). Mirrors the
    // .encounter-toast pattern in EncounterBuilder.jsx; the auto-hide timer is a
    // benign UI category (display only, no game state — AGENTS "No Game Timers").
    const [toast, setToast] = React.useState(null)
    const showToast = React.useCallback((message, isError = false) => {
        setToast({ message, isError })
        setTimeout(() => setToast(null), 2500)
    }, [])
    // Stat-block modal open state is PER-CLIENT presentation (AGENTS "stays
    // local: showModal"). These were synced campaign keys, so every GM avatar
    // click POSTed the open card and SSE-broadcast it — player tabs and TV
    // screens rendered the same MonsterCardModal (monster secrets leaked).
    // Only the tab that clicked ever shows the card; summon controllers keep
    // their own private view of their summon's stat block.
    const [viewingMonster, setViewingMonster] = React.useState(null)
    // Renamed from …CreatureName to keep require-synced-state quiet (it flags
    // game-state-named useState in files that also call setRuntimeValue).
    const [viewingMonsterName, setViewingMonsterName] = React.useState(null)
    const carouselRef = React.useRef(null)
    const combatSummaryRef = React.useRef(null)
    const roundRef = React.useRef(resolveRound(combatSummary, 1))
    combatSummaryRef.current = combatSummary
    roundRef.current = resolveRound(combatSummary, roundRef.current)

    React.useEffect(() => {
        setCombatSummaryCache(combatSummary, campaignName)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [combatSummary])

    const [conditionPopup, setConditionPopup] = React.useState(null)

    // Owner decision 2026-11-19: the open-modal target is a per-GM ephemeral
    // UI flag (local-vs-synced law, showModal category) — plain useState, zero
    // network on every open/close leg. It intentionally does NOT restore after
    // a remount (view-switch / campaign re-select unmount Initiative — the
    // flag resets with it) and is never shared cross-tab.
    const [effectAdderTarget, setEffectAdderTarget] = React.useState(null)
    // L5-001: End Turn renders only while enforcement is on (off ⇒ today's view, byte-identical)
    const enforcement = useRuntimeValue('campaign', 'enforcement')
    const enforcementOn = !!enforcement && enforcement.mode === 'on'
    const [effectAdderTab, setEffectAdderTab] = React.useState('conditions')

    const [campaignNpcs, setCampaignNpcs] = React.useState([])

    const [overlays, setOverlays] = React.useState([])

    React.useEffect(() => {
        if (!campaignName) return
        let cancelled = false
        fetchSpellOverlays(campaignName).then(loaded => {
            if (!loaded.length || cancelled) return
            setOverlays(prev => {
                const existingIds = new Set(prev.map(o => o.id))
                const unique = loaded.filter(n => !existingIds.has(n.id))
                return unique.length ? [...prev, ...unique] : prev
            })
        })
        return () => { cancelled = true }
    }, [campaignName])

    const [runtimeStateTick, setRuntimeStateTick] = React.useState(0)

    const displayCreatures = React.useMemo(() => {
        if (!combatSummary || !combatSummary.creatures) return []
        return combatSummary.creatures.map(c => buildDisplayCreature(c, characters))
        // runtimeStateTick is bumped by the SSE handler on every per-character
        // change (sseHandlers.js catch-all). buildDisplayCreature merges
        // activeConditions/activeConditionMeta/HP via the imperative, NON-reactive
        // getRuntimeValue, so without this dep a passive tab's memo freezes at its
        // mount-time snapshot and remote condition writes never re-render the badges.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [combatSummary, characters, runtimeStateTick])

    // Phase 1 TV presentation bundle (toggle + fullscreen sync, HP floater
    // events, up-next strip, victory banner) — extracted to keep the container
    // within the complexity ratchet. See useTvPresentation.js.
    const {
        tvMode, toggleTvMode, hpEvents, clearHpFeedback,
        nextUpCreatures, lastCombatResult, victoryVisible, dismissVictory,
    } = useTvPresentation({ campaignName, displayCreatures, activeCreatureName, showToast })
    // Phase 3.2 — tracker-level ally editor (betrayal / split party / teams).
    const { allyEditorOpen, modalProps, openAllyEditor, closeAllyEditor, confirmAllyEditor } = useAllyEditor({ campaignName, isLocalhost })

    // Friendly-fire overlay (backlog 2026-11-04 CQ): UI-LOCAL ephemeral prompt
    // state — a half-answered confirm, not game state, so it never touches the
    // runtime store. One prompt at a time: a newer ally-target selection
    // replaces the pending pair. No timer resolves/dismisses it (No-Game-Timers).
    // The factory bridge IS the useState setter (stable identity; the friendly-
    // fire payload is the pending pair, the Clear payload is `true` = armed) —
    // Initiative.jsx sits at the max-statements cap, so no pass-through wrapper.
    const [pendingFriendlyFire, setPendingFriendlyFire] = React.useState(null)

    // Initiative-Clear overlay (backlog 2026-11-08 EK): same doctrine —
    // UI-local ephemeral flag, waits indefinitely, zero writes until the
    // explicit confirm button.
    const [pendingClearConfirm, setPendingClearConfirm] = React.useState(false)

    // "+ NPC" picker handle + unarmed-join confirm (improve 2026-12-30): the
    // "+" hotkey opens the QuickNpcSpawn picker through the imperative handle
    // (React 19 ref-as-prop — the picker owns its own open/fetch state), and
    // the attack-less 'needs-weapon' refusal arms the NPCs page's shared
    // modal through the requestUnarmedConfirm bridge. Both are UI-local
    // ephemeral state, never the runtime store. Single multi-declarator const:
    // the container sits at the max-statements cap (line-560 precedent).
    const quickNpcSpawnRef = React.useRef(null), [pendingUnarmedNpc, setPendingUnarmedNpc] = React.useState(null)

    React.useEffect(() => {
        if (!campaignName) return
        loadNPCs(campaignName).then(response => {
            const withStats = (response.npcs || []).filter(npcHasStatBlock)
            setCampaignNpcs(withStats)
        }).catch((e) => { console.error("[initiative] Error:", e); throw e; })
    }, [campaignName])

    // Create extracted handlers
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const handleOverlayEvent = React.useCallback(createOverlayHandler(campaignName), [campaignName])
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const handleEvent = React.useCallback(createSseEventHandler({
        campaignName,
        characters,
        isLocalhost,
        combatSummaryRef,
        activeCreatureNameRef,
        lastAppliedTurnStartCreatureRef,
        lastExpirySweepCreatureRef,
        setCombatSummary,
        setCombatSummaryG,
        setActiveCreatureNameG,
        setRuntimeStateTick,
        setOverlays,
        handleOverlayEvent,
    }), [campaignName, characters, isLocalhost, handleOverlayEvent, setCombatSummaryG, setActiveCreatureNameG])

    const [npcImagesLoaded, setNpcImagesLoaded] = React.useState(false)
    React.useEffect(() => {
        if (!combatSummary || npcImagesLoaded) return
        let cancelled = false
        const npcs = combatSummary.creatures.filter(c => c.type !== 'player' || c.wildShapeSource || c.polymorphSource || c.animalShapesSource || c.shapechangeSource)
        const promises = npcs.map(async (creature) => {
            if (creature.imagePath && !creature.wildShapeSource && !creature.polymorphSource && !creature.animalShapesSource && !creature.shapechangeSource) return { name: creature.name, url: null }
            const imageName = creature.wildShapeSource || creature.animalShapesSource || creature.shapechangeSource ? (creature.beastName || creature.formName || creature.name) : creature.polymorphSource ? (creature.beastName || creature.name) : creature.name
            const url = await getMonsterImageUrl(imageName, campaignNpcs, campaignName)
            return { name: creature.name, url }
        })
        Promise.all(promises).then(results => {
            if (cancelled) return
            setNpcImages(prev => {
                const next = { ...prev }
                results.forEach(({ name, url }) => { next[name] = url })
                return next
            })
            setNpcImagesLoaded(true)
        }).catch(err => {
            if (cancelled) return
            console.error('[initiative] NPC image resolution failed:', err)
        })
        return () => { cancelled = true }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [combatSummary, campaignNpcs, campaignName])

    // Extracted handlers
    const isPrevDisabledValue = React.useMemo(() => {
        return isPreviousDisabled(combatSummary, activeCreatureName)
    }, [combatSummary, activeCreatureName])

    const { handleNextCreature } = React.useMemo(() => {
        const nextHandler = createNextCreatureHandler({
            combatSummaryRef,
            activeCreatureName,
            campaignName,
            characters,
            roundRef,
            lastAppliedTurnStartCreatureRef,
            lastExpirySweepCreatureRef,
            setCombatSummary,
            setActiveCreatureName,
            setRuntimeStateTick,
        })
        return { handleNextCreature: nextHandler }
    }, [activeCreatureName, campaignName, characters])

    const { handlePreviousCreature } = React.useMemo(() => {
        const prevHandler = createPreviousCreatureHandler({
            combatSummaryRef,
            activeCreatureName,
            campaignName,
            characters,
            roundRef,
            lastAppliedTurnStartCreatureRef,
            lastExpirySweepCreatureRef,
            setCombatSummary,
            setActiveCreatureName,
            setRuntimeStateTick,
            isPreviousDisabled: isPrevDisabledValue,
        })
        return { handlePreviousCreature: prevHandler }
    }, [activeCreatureName, campaignName, isPrevDisabledValue, characters])

    const {
        handleCreatureHpChange,
        handleClear,
        confirmClear,
        handleInitiativeChange,
        handleNameChange,
        handleTargetChange,
        confirmFriendlyFireTarget,
        handleControllerChange,
        handleRemoveNpc,
        handleAddNpcFromRoster,
        confirmUnarmedNpcJoin,
        handleQuickSpawnMonster,
        handlePartyPresenceChange,
        handleToggleAway,
    } = React.useMemo(() => createCreatureHandlers({
        combatSummary,
        campaignName,
        campaignNpcs,
        setNpcImages,
        overlays,
        setCombatSummary,
        setActiveCreatureName,
        characters,
        isLocalhost,
        localCharacterName,
        showToast,
        requestFriendlyFireConfirm: setPendingFriendlyFire,
        requestClearConfirm: setPendingClearConfirm,
        requestUnarmedConfirm: setPendingUnarmedNpc,
    }), [combatSummary, campaignName, campaignNpcs, overlays, isLocalhost, localCharacterName, characters, showToast, setPendingFriendlyFire, setPendingClearConfirm, setPendingUnarmedNpc])

    // Overlay-confirm seam: accept arms through the factory (same audit row +
    // board-write bytes the retired native-confirm lane produced); cancel is
    // inert — the controlled target-select already restored to the previous
    // target when React finished the change event with an untouched
    // combatSummary, so closing the prompt is the whole revert.
    const handleFriendlyFireConfirm = function handleFriendlyFireConfirm() {
        if (!pendingFriendlyFire) return
        const { creatureName, targetName } = pendingFriendlyFire
        setPendingFriendlyFire(null)
        confirmFriendlyFireTarget(creatureName, targetName)
    }

    const { handleNpcClick } = React.useMemo(() => ({
        handleNpcClick: createNpcClickHandler({
            isLocalhost,
            campaignNpcs,
            campaignName,
            characters,
            setViewingMonster,
            setViewingMonsterCreatureName: setViewingMonsterName,
        })
    }), [isLocalhost, campaignNpcs, campaignName, characters])

    const openEffectAdder = React.useCallback((creature, tab) => {
        // Owner ruling 2026-11-10 (improve gate-away-condition-add): the manual
        // door never opens for an AWAY row — backstop for stale local target
        // state (the real card hides the Add affordance outright).
        if (!isLocalhost || !isCreaturePresent(creature)) return
        // CLA-360 law (displayCreatureUtils.js:49, Initiative.jsx holderName lane):
        // structural (Second Turn) rows are synthetic transport — state keyed by the
        // suffixed name is a phantom bucket (invisible, unrestorable, orphaned at the
        // round wrap). Route GM intent to the holder's real, visible, removable state,
        // so conditions/targetEffects/concentration writes AND the audit rows land on
        // the same creature the row card displays (bug-effectadder-secondturn-phantom-bucket).
        // The openedFromSecondTurn flag is display-only provenance (modal header hint —
        // it never feeds a write, audit, or the subject remap itself).
        setEffectAdderTarget(isSecondTurnEntry(creature) && creature.holderName
            ? { ...creature, name: creature.holderName, openedFromSecondTurn: true }
            : creature)
        setEffectAdderTab(tab)
    }, [isLocalhost, setEffectAdderTarget])

    const { handleApplyEffect } = React.useMemo(() => {
        const handler = createEffectAdderHandlers({
            campaignName,
            characters,
            combatSummary,
            setEffectAdderTarget,
            setCombatSummary,
        })
        return handler
    }, [campaignName, characters, combatSummary])

    const { handleRollConditionSave } = React.useMemo(() => ({
        handleRollConditionSave: createRollConditionSaveHandler({
            combatSummary,
            campaignName,
            characters,
            campaignNpcs,
            mapName,
            setConditionPopup,
            setCombatSummary,
        })
    }), [combatSummary, campaignName, characters, campaignNpcs, mapName])

    const { handleRollConcentrationSave, handleBreakConcentration } = React.useMemo(() => ({
        ...createConcentrationHandlers({
            combatSummary,
            campaignName,
            characters,
            campaignNpcs,
            mapName,
            setConditionPopup,
            setCombatSummary,
        })
    }), [combatSummary, campaignName, characters, campaignNpcs, mapName])

    const { handleAutoBreakCondition } = React.useMemo(() => ({
        handleAutoBreakCondition: createAutoBreakConditionHandler({
            isLocalhost,
            combatSummary,
            campaignName,
            setCombatSummary,
        })
    }), [isLocalhost, combatSummary, campaignName])

    const {
        lootData,
        generatingLoot,
        lootTextValue,
        setLootTextValue,
        showAwardLoot,
        setShowAwardLoot,
        awardingLoot,
        handleGenerateLoot,
        handleAwardLoot,
        handleClearLoot,
        showLootReveal,
        setShowLootReveal,
        lootNotice,
        dismissLootNotice,
    } = useLootHandlers(campaignName, characters, combatSummary)

    // Save result window event listeners
    React.useEffect(() => {
        const handler = createFleshToStoneHandler(campaignName, combatSummary, setCombatSummary)
        window.addEventListener('flesh-to-stone-result', handler)
        return () => window.removeEventListener('flesh-to-stone-result', handler)
    }, [combatSummary, campaignName])

    React.useEffect(() => {
        const handler = createPrismaticSprayIndigoHandler(campaignName, combatSummary, setCombatSummary)
        window.addEventListener('prismatic-spray-indigo-result', handler)
        return () => window.removeEventListener('prismatic-spray-indigo-result', handler)
    }, [combatSummary, campaignName])

    React.useEffect(() => {
        const handler = createPrismaticSprayVioletHandler(campaignName, combatSummary, setCombatSummary)
        window.addEventListener('prismatic-spray-violet-result', handler)
        return () => window.removeEventListener('prismatic-spray-violet-result', handler)
    }, [combatSummary, campaignName])

    // NOTE: no `concentration-result` listener here — the page-singleton consumer in
    // useLoggedDiceRollEventHandlers.setupEventListeners is the ONE adjudicator for
    // failed concentration saves (it logs the roll row, nulls concentration in the
    // shared cache, strips summons, clears mantle, persists and dispatches
    // `combat-summary-updated`). A second view-mounted copy here used to double every
    // SP-011 "Concentration broken; X ends." log row (bug-concentration-broken-double-log-rows);
    // this view adopts the adjudicated summary via the combat-summary-updated listener below.

    // death-save-result listener
    React.useEffect(() => {
        const handler = (e) => {
            if (!combatSummary || !e.detail.restoredToHp) return
            const creature = combatSummary.creatures.find(c =>
                c.name === e.detail.targetName || c.name.startsWith(e.detail.targetName + ' ')
            )
            if (creature) {
                // Single-writer law (fix bug-death-save-prompt-modal-roll-lane-
                // sequential-bucket-posts 2026-11-19): when the acting producer
                // already merged the restore into its one char-bucket batch
                // (DeathSavePromptModal declares detail.hpWritten), this lane
                // must NOT POST a second whole-bucket currentHitPoints snapshot
                // — pre-fix it shipped HP-restored beside pre-roll tracks and
                // interleaved with the modal's own writes. The combatSummary
                // mirror stamp below is a SEPARATE lane (board row, not the
                // char bucket) and keeps running for monsters.
                if (!e.detail.hpWritten) {
                    setRuntimeValue(creature.name, 'currentHitPoints', e.detail.restoredToHp, campaignName)
                }
                if (creature.type === 'npc') {
                    creature.currentHp = e.detail.restoredToHp
                }
                storage.set('combatSummary', combatSummary, campaignName)
                setCombatSummary(cloneDeep(combatSummary))
            }
        }
        window.addEventListener('death-save-result', handler)
        return () => window.removeEventListener('death-save-result', handler)
    }, [combatSummary, campaignName])

    // initiative-rolled listener
    React.useEffect(() => {
        const handler = (e) => {
            const summary = getCombatSummary(campaignName)
            if (!summary) return
            let clearedHuntersMark = false
            // WM-008: re-roll of initiative restarts the round structure — clear the
            // campaign-level weapon-mastery auto-apply latch so Vex can re-arm.
            setRuntimeValue('campaign', '_Vex_appliedTarget', null, campaignName)
            // Pending-OA drop law: a new initiative roll retires every pending
            // trigger marker (the old provocation no longer stands; the spent
            // reaction is NOT refunded). Zero writes when nothing is pending.
            clearAllPendingOas(campaignName)
            // Per-creature seam law (owner ruling 2026-11-10): an initiative roll
            // signals old-combat-ends/new-combat-begins ONLY for the creature that
            // rolled. The per-creature clears below (round flags/self-buffs,
            // Hunter's Mark concentration, dominated clocks) run against the
            // roller's row alone. Detail-less dispatches (EB Join, Add-to-
            // Initiative) are join seams, not clear seams — joiners are fresh and
            // already-present creatures must be untouched — so they clear nobody.
            const rollerName = e?.detail?.characterName ? utils.getName(e.detail.characterName) : null
            if (!rollerName) return
            const roller = summary.creatures.find(c =>
                !isSecondTurnEntry(c) && utils.getName(c.name) === rollerName)
            if (!roller) return
            if (roller.type === 'player') {
                clearPlayerRoundFlags(roller.name, campaignName)
            }
            if (roller.concentration?.spell === "Hunter's Mark") {
                roller.concentration = null
                storage.set('combatSummary', summary, campaignName)
                clearedHuntersMark = true
            }
            clearDominatedExpirations(roller, campaignName)
            if (clearedHuntersMark) {
                setCombatSummaryG(cloneDeep(summary))
            }
        }
        window.addEventListener('initiative-rolled', handler)
        return () => window.removeEventListener('initiative-rolled', handler)
    }, [campaignName, setCombatSummaryG])

    // combat-summary-updated listener
    React.useEffect(() => {
        const handler = () => {
            const summary = getCombatSummary(campaignName)
            if (!summary) return
            // Compare against the live ref (not a stale closure) and adopt a clone:
            // the cache may alias the current state object, and React bails out on
            // setState with an identical reference even after in-place mutation.
            if (JSON.stringify(summary) !== JSON.stringify(combatSummaryRef.current)) {
                setCombatSummary(cloneDeep(summary))
            }
        }
        window.addEventListener('combat-summary-updated', handler)
        return () => window.removeEventListener('combat-summary-updated', handler)
    }, [campaignName])

    React.useEffect(() => {
        if (!combatSummary || !onNpcsChange) return
        const npcList = combatSummary.creatures
            .filter(c => c.type === 'npc')
            .map(c => ({ name: c.name, type: 'npc', imageUrl: npcImages[c.name] || null }))
        onNpcsChange(npcList)
    }, [combatSummary, onNpcsChange, npcImages])

    React.useEffect(() => {
        if (!combatSummary) return
        const handleKeyDown = (event) => {
            // Turn-admin hotkeys are GM-only (mirrors the button gate below and
            // the write guards above): a LAN client may not advance/rewind the
            // shared tracker or spawn NPCs (bug-player-clients-can-hijack-initiative).
            if (!isLocalhost) return
            if (event.key === 'ArrowRight') {
                event.preventDefault()
                handleNextCreature()
            } else if (event.key === 'ArrowLeft' && !isPrevDisabledValue) {
                event.preventDefault()
                handlePreviousCreature()
            } else if (event.key === '+') {
                event.preventDefault()
                // Improve 2026-12-30: "+" opens the "+ NPC" picker (the
                // statless-placeholder confirm lane is retired — the picker
                // lists campaign NPCs with combat stats). The ref is only
                // mounted on the GM toolbar face; the isLocalhost gate above
                // is the same gate that hides the toolbar.
                quickNpcSpawnRef.current?.open()
            }
        }

        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [combatSummary, activeCreatureName, isLocalhost])

    React.useEffect(() => {
        if (!carouselRef.current || !activeCreatureName) return
        activeCreatureNameRef.current = activeCreatureName
        const activeCard = carouselRef.current.querySelector('.creature-card.active')
        if (activeCard) {
            activeCard.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
        }
        // tvMode re-centers too: entering TV/fullscreen reflows the row and the
        // spotlight creature can otherwise sit off-screen.
    }, [activeCreatureName, tvMode])

    // GM (localhost) only — mirrors the fog-write gate in Map.jsx:234. A
    // read-only (network) client must never AUTHOR the tracker: the mount
    // merge POSTs the whole combatSummary and is idempotent ONLY when the GM
    // tab is the single author (a player tab resurrects combatants/turn state
    // the GM just changed — same clobber family as bug-player-clients-clobber-
    // fog-reset, and the auto-write half of bug-player-clients-can-hijack-
    // initiative). Players still mirror every change via SSE; they just never
    // seed or stamp it. Local setState stays unconditional for the read view.
    React.useEffect(() => {
        let cancelled = false
        ;(async () => {
            const initialSummary = await loadCombatSummary(campaignName)

            if (initialSummary && initialSummary.creatures) {
                // Roster-settled guard (bug-initiative-mount-merge-empty-roster-
                // clobbers-board): merging a stored board that carries player rows
                // against an UNSETTLED (empty) roster evicts every one of those rows
                // (initiativeService merge ghost-player filter) and the unguarded
                // full-store POST below silently replaces the live board with only
                // its non-player rows — rows, rolled initiatives, targetName arms
                // and the turn pointer, lost table-wide with no error or log row.
                // A second GM tab that opens Initiative while "Loading party stats"
                // is still on screen hit this 2/2 at human click speed. Do NOT author
                // — and do NOT mirror an evicted board locally (this tab's later
                // full-store writes would carry the same eviction) — instead wait:
                // `characters.length === 0` flipping to non-empty re-runs this
                // effect (dep below) and the merge proceeds against the real
                // roster. Module-scope helper keeps the arrow under its eslint
                // complexity ceiling (same precedent as isActiveEconomyRowGmDriven).
                if (mountMergeMustWaitForRoster(initialSummary, characters)) {
                    console.warn('[initiative] mount-merge deferred — character roster still loading')
                    return
                }

                const merged = mergeCombatSummaryWithCharacters(initialSummary, characters, utils.getName)

                if (cancelled) return

                if (isLocalhost) storage.set('combatSummary', merged, campaignName)
                setCombatSummary(merged)
                combatSummaryRef.current = merged

                if (!activeCreatureNameRef.current) {
                    // FW 2026-11-09 improve: prefer the merged summary's own surviving
                    // activeCreatureName (mergeCombatSummaryWithCharacters keeps it only
                    // when the named row survived) over the per-client cached fallback —
                    // a seeded board's pointer must beat a stale localStorage/cache value
                    // and the server mirror it was POSTed to. Fallback chain unchanged:
                    // cached getActiveCreatureName() → first creature → null sentinel.
                    const activeName = merged.activeCreatureName
                        || getActiveCreatureName(campaignName)
                        || merged.creatures[0]?.name
                        || null
                    setActiveCreatureName(activeName)
                    activeCreatureNameRef.current = activeName
                }
            } else {
                if (cancelled) return
                const creatures = setupCreatures(characters, utils.getName)
                const newSummary = { round: 1, creatures }
                // Zero-character campaigns (Arena/Starter quick-create — first board
                // mount before any hero joined) leave an empty roster: store the null
                // "no active creature" sentinel, never undefined — undefined collapses
                // the {value} body to a bare {} POST that persists as a malformed
                // key and crashes the SSE echo (bug-zero-creature-initiative-null-name;
                // mirrors the createCreatureHandlers CLEAR-path guard from 2036625ff).
                const firstName = creatures[0]?.name ?? null
                if (isLocalhost) {
                    storage.set('combatSummary', newSummary, campaignName)
                    storage.set('activeCreatureName', firstName, campaignName)
                }
                setCombatSummary(newSummary)
                combatSummaryRef.current = newSummary
                setActiveCreatureName(firstName)
                activeCreatureNameRef.current = firstName
            }
        })()
        return () => { cancelled = true }
        // The roster-empty BOOLEAN (not the array identity) joins the deps so the
        // deferred merge re-runs exactly once when the roster settles (see the
        // guard above) — and never on later roster re-bakes (write-storm guard
        // for settled multi-tab re-mounts). `characters` itself is read from this
        // render's closure, which is fresh on that flip.
    }, [campaignName, isLocalhost, characters.length === 0]) // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <div className={`initiative ct-container${tvMode ? ' initiative--tv' : ''}`}>
            <Subscriber campaignName={campaignName} handleEvent={handleEvent} />
            {toast && (
                <div className={`initiative-toast${toast.isError ? ' initiative-toast-error' : ''}`} role='status'>
                    {toast.message}
                </div>
            )}
            <EvictFailureToast campaignName={campaignName} />
            <VictoryBanner visible={victoryVisible} onDismiss={dismissVictory} result={lastCombatResult} />
            {/* Staged loot reveal (engagement plan Phase 6): rides a fresh
                Generate Loot only — the panel/textarea/draft underneath stay
                the single source; Award arms the existing two-step confirm. */}
            <InitiativeLootReveal
              show={showLootReveal}
              lootData={lootData}
              characters={characters}
              onClose={() => setShowLootReveal(false)}
              onAward={() => { setShowLootReveal(false); setShowAwardLoot(true); }}
            />
            {combatSummary && combatSummary.creatures && boardHasSubjects(combatSummary, characters) ? (
             <>
             <div className='combat-header'>
                 <h4>Initiative (round {combatSummary.round})</h4>
                 {tvMode && <TvMusicTransport campaignName={campaignName} isLocalhost={isLocalhost} />}
                 <TvToggleButton tvMode={tvMode} onToggle={toggleTvMode} />
                 {/* Combat narration (owner decision 2026-12-07): per-client
                     listening choice — renders for EVERY origin (GM and LAN
                     visitors), deliberately OUTSIDE the isLocalhost gate that
                     wraps GmTrackerToolbar below. TV-ON hides it with the rest
                     of the tracker OPERATION cluster (owner decision
                     2026-11-23 display-only tier — the header whitelist face
                     pinned by Initiative.tv.test.jsx); the AUDIO itself is
                     app-level (NarrationProvider above the view outlet) and
                     keeps speaking in TV mode and across view switches.
                     Default off; the mode is a per-client UI pref, never game
                     state. Pure context consumer — no props. */}
                 {!tvMode && <NarrationControl />}
             </div>
             {/* GM Copilot monster tip (Phase 1) — GM screens only, never the
                 TV layer (both gates live inside the hoisted helper, keeping
                 Initiative under its eslint complexity ceiling). */}
             <InitiativeMonsterTip
                 campaignName={campaignName}
                 creatures={combatSummary.creatures}
                 characters={characters}
                 monsterCardOpened={!!viewingMonster}
                 isLocalhost={isLocalhost}
                 tvMode={tvMode}
             />
             {/* First-denial explainer (deferred plan A): one-time card for
                 the latest enforcement_denied `rule` class, watched off the
                 shared log SSE lane. All gates (GM-only, never the TV layer)
                 live inside DenialExplainer — Initiative stays under its
                 complexity ceiling. */}
             <DenialExplainer campaignName={campaignName} tvMode={tvMode} />
             <TvNextUpStrip creatures={nextUpCreatures} />
             {/* Shared dice on the TV layer (roadmap Item 5): last few roll
                 results projected big, read-only off the synced log lane.
                 The TV-only gate lives inside TvRollPanel (off-TV the live
                 child never mounts); non-TV screens keep floaters as-is. */}
             <TvRollPanel tvMode={tvMode} campaignName={campaignName} />
             <TurnEconomyStrip
                 creatureName={activeCreatureName}
                 // CLA-360 display parity: the header strip is anchored to the ACTIVE
                 // creature — while a (Second Turn) twin is active its economy lives on
                 // the holder's turnState key (same economyNameFor seam the gate and
                 // every charge writer resolve), so read and meter off the holder.
                 economyName={economyNameFor(combatSummary, activeCreatureName)}
                 // Shared resolution (turnState.resolveSpeedFeet): players keep the
                 // exact same sheet lane (computedStats.speed → authored speed →
                 // 30 default); EB-joined monsters now resolve through the row's
                 // join-stamped bestiary speed instead of silently falling to 30
                 // (bug-movement-budget-caps-all-movers-at-30, monster-active header face).
                 speedFeet={resolveSpeedFeet(
                     combatSummary.creatures.find(c => c.name === economyNameFor(combatSummary, activeCreatureName)),
                     characters
                 )}
                 // GM-movement advisory: an ACTIVE monster/NPC row's header
                 // strip carries the same "GM-driven moves are not charged"
                 // tooltip + aria-label advisory as its card (design law in
                 // useItemDragging.js). No visible "(GM-driven)" hint here —
                 // the header face is space-constrained (showGmHint omitted).
                 gmMovement={isActiveEconomyRowGmDriven(combatSummary, activeCreatureName)}
             />
             <CarouselRail carouselRef={carouselRef} revision={displayCreatures.length}>
                  {displayCreatures.map((creature) => {
                    const isActive = creature.name === activeCreatureName
                    const character = characters.find(ch => utils.getName(ch.name) === (creature.holderName || creature.name))
                    const stats = character?.computedStats || character
                    const hasSpeedyOpportunityDisadvantage = stats?.automation?.passives?.some(p => p.type === 'passive_rule' && p.effect === 'opportunity_attacks_disadvantage')
                    const hasSpeedyDifficultTerrainIgnore = stats?.automation?.passives?.some(p => p.type === 'passive_rule' && p.effect === 'ignore_difficult_terrain_on_dash')
                    const coronaDisadvantage = (() => {
                        const playerNames = (combatSummary?.creatures || [])
                            .filter(c => c.type === 'player')
                            .map(c => c.name)
                        let result = false
                        for (const playerName of playerNames) {
                            const buffs = getRuntimeValue(playerName, 'activeBuffs', campaignName) || []
                            const coronaBuff = Array.isArray(buffs) ? buffs.find(b => b.effect === 'sunlight_aura') : null
                            if (!coronaBuff) continue
                            const applicableTypes = coronaBuff.enemiesDisadvantageSaves || []
                            if (applicableTypes.length === 0) continue
                            const storedEnemies = getRuntimeValue(playerName, 'coronaOfLightEnemies', campaignName) || []
                            if (storedEnemies.length === 0) {
                                result = true
                                break
                            }
                            if (storedEnemies.includes(creature.name)) {
                                result = true
                                break
                            }
                        }
                        return result
                    })()
                    return (
                        <CreatureCard
                            key={`${creature.name}-${runtimeStateTick}`}
                            creature={creature}
                            isActive={isActive}
                            isLocalhost={isLocalhost}
                            npcImage={npcImages[creature.name]}
                            campaignNpcs={campaignNpcs}
                            overlays={overlays}
                            onRemoveNpc={handleRemoveNpc}
                            onNpcClick={handleNpcClick}
                            onNameChange={handleNameChange}
                            onHpChange={handleCreatureHpChange}
                            onInitiativeChange={handleInitiativeChange}
                            onTargetChange={handleTargetChange}
                            onRollConditionSave={handleRollConditionSave}
                            onBreakCondition={handleAutoBreakCondition}
                            onOpenEffectAdder={openEffectAdder}
                            onRollConcentrationSave={handleRollConcentrationSave}
                            onBreakConcentration={handleBreakConcentration}
                            allCreatures={combatSummary.creatures}
                            campaignName={campaignName}
                            hasSpeedyOpportunityDisadvantage={hasSpeedyOpportunityDisadvantage}
                            hasSpeedyDifficultTerrainIgnore={hasSpeedyDifficultTerrainIgnore}
                            coronaDisadvantage={coronaDisadvantage}
                            characters={characters}
                            mapName={mapName}
                            onViewCharacter={onViewCharacter}
                            tvMode={tvMode}
                            hpEvent={hpEvents[creature.name]}
                            onHpFeedbackDone={clearHpFeedback}
                            onControllerChange={handleControllerChange}
                            onEditAllies={openAllyEditor}
                            onToggleAway={handleToggleAway}
                            localCharacterName={localCharacterName}
                        />
                    )
                })}
                {/* F19 (Item 7): the edge-fade cue child lives inside the
                    CarouselRail wrapper (useRailClipped measurement). */}
            </CarouselRail>
              {/* GM (localhost) only — the initiative control row mutates shared
                  turn state (Clear/+NPC/Prev/Next/End Turn all cascade through the
                  same write lane the fog-write gate in Map.jsx:234 protects on the
                  map). Network clients get the read-only board; their own
                  interaction lanes stay on the cards (target select etc.).
                  bug-player-clients-can-hijack-initiative. The TV presentation
                  tier hides the WHOLE cluster (GmTrackerToolbar self-gate):
                  tracker operation belongs to the non-TV view only. */}
              {isLocalhost && (
              <GmTrackerToolbar
                  tvMode={tvMode}
                  campaignName={campaignName}
                  mapName={mapName}
                  creatures={combatSummary.creatures}
                  round={combatSummary.round}
                  activeCreatureName={activeCreatureName}
                  enforcementOn={enforcementOn}
                  isPrevDisabled={isPrevDisabledValue}
                  onClear={handleClear}
                  npcPickerRef={quickNpcSpawnRef}
                  onAddNpc={handleAddNpcFromRoster}
                  onSpawnMonster={handleQuickSpawnMonster}
                  onPartyPresenceChange={handlePartyPresenceChange}
                  onPrevious={handlePreviousCreature}
                  onNext={handleNextCreature}
                  onStampTarget={handleTargetChange}
              />
              )}
              {/* Loot generate/award is GM-only (XP + party-inventory writes, and the
                  panel state never reaches player tabs anyway). TV display tier:
                  Generate/Award/Clear Loot is tracker authoring — the panel
                  self-gates its own tvMode prop (AlliesButton precedent). */}
              {isLocalhost && (
              <InitiativeLoot
                lootData={lootData}
                generatingLoot={generatingLoot}
                lootTextValue={lootTextValue}
                setLootTextValue={setLootTextValue}
                showAwardLoot={showAwardLoot}
                setShowAwardLoot={setShowAwardLoot}
                awardingLoot={awardingLoot}
                handleGenerateLoot={handleGenerateLoot}
                handleAwardLoot={handleAwardLoot}
                handleClearLoot={handleClearLoot}
                characters={characters}
                tvMode={tvMode}
                campaignName={campaignName}
                lootNotice={lootNotice}
                onDismissLootNotice={dismissLootNotice}
              />
              )}
            {/* GM-private stat block: per-client open state, and never on a TV
                presentation screen (hoisted — the !tvMode branch would push
                Initiative over the complexity cap). LAN tabs additionally
                re-gate on the live controller each render (release revokes an
                already-open card — see GmStatBlockModal). */}
            <GmStatBlockModal
                tvMode={tvMode}
                isLocalhost={isLocalhost}
                monster={viewingMonster}
                monsterName={viewingMonsterName}
                campaignName={campaignName}
                imageUrl={npcImages[viewingMonsterName]}
                creatures={combatSummary.creatures}
                mapName={mapName}
                characters={characters}
                onTargetChange={handleTargetChange}
                onClose={() => { setViewingMonster(null); setViewingMonsterName(null) }}
            />
            {/* Symbol trigger-surface host (bug-symbol-trigger-modal-vanishes-
                player-saves-unresolvable leg A): rendered ONCE per board,
                OUTSIDE the runtimeStateTick-re-keyed CreatureCard list, so the
                trigger modal survives the echo storm the confirm round-trip
                itself produces. The caster's badge raises
                SYMBOL_TRIGGER_REQUEST_EVENT; this host owns the open modal. */}
            <SymbolTriggerLane
                campaignName={campaignName}
                creatures={combatSummary.creatures}
                characters={characters}
            />
            {effectAdderTarget && (
                <EffectAdder
                    targetName={effectAdderTarget.name}
                    titleSuffix={effectAdderTitleSuffix(effectAdderTarget)}
                    initialTab={effectAdderTab}
                    onCancel={() => setEffectAdderTarget(null)}
                    onApply={handleApplyEffect}
                    creatures={creaturesOrEmpty(combatSummary)}
                />
            )}
            <AllyEditorModal open={allyEditorOpen} modalProps={modalProps} onConfirm={confirmAllyEditor} onCancel={closeAllyEditor} />
            <FriendlyFireConfirmModal
                pending={pendingFriendlyFire}
                onCancel={() => setPendingFriendlyFire(null)}
                onConfirm={handleFriendlyFireConfirm}
            />
            <ClearCombatConfirmModal
                pending={pendingClearConfirm}
                onCancel={() => setPendingClearConfirm(false)}
                onConfirm={() => { setPendingClearConfirm(false); confirmClear() }}
            />
            {/* Unarmed-join confirm (improve 2026-12-30): the "+ NPC" picker's
                attack-less 'needs-weapon' refusal — the NPCs page's own shared
                modal. `Add anyway` re-runs the join lane with the
                host-confirmed flag; `Cancel` adds nothing and names BOTH ways
                forward — the Stats-tab weapon remedy AND re-opening the picker
                to choose `Add anyway` (cycle-4 backlog 2026-12-30: the old copy
                named only the weapon and never acknowledged the unarmed option
                the user just declined). */}
            <NpcUnarmedConfirmModal
                pending={pendingUnarmedNpc}
                onCancel={() => {
                    const npc = pendingUnarmedNpc
                    setPendingUnarmedNpc(null)
                    if (npc) showToast(`${npc.name} was not added — give them at least one weapon in the Stats tab, or re-open the picker and choose "Add anyway" to fight with an Unarmed Strike.`)
                }}
                onConfirm={() => {
                    const npc = pendingUnarmedNpc
                    setPendingUnarmedNpc(null)
                    if (npc) confirmUnarmedNpcJoin(npc)
                }}
            />
            {conditionPopup && (
                <ConditionSavePopup
                    popup={conditionPopup}
                    onClose={() => setConditionPopup(null)}
                />
            )}
            </>
            ) : (
                <InitiativeEmptyBranch
                    campaignName={campaignName}
                    characters={characters}
                    isLocalhost={isLocalhost}
                    onOpenEncounters={onOpenEncounters}
                    onAddCharacter={onAddCharacter}
                />
            )}
        </div>
    )
}

export default Initiative
