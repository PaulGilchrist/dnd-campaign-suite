// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// ── INTERACTIVE LANE: fey_reinforcements row clickability (CLA-138, #961 family) ──
// Dead-button regression guard. 'fey_reinforcements' must stay a member of
// INTERACTIVE_HANDLER_TYPES (automationService.js:71) so the Special Actions
// "Fey Reinforcements:" row renders a clickable button that dispatches through
// HANDLER_MAP fey_reinforcements → handleFeyReinforcements (automation/index.js:438).
// If the type is ever dropped from the set the row goes inert again (the original
// "Special Actions button not wired up" defect). This lane is the ONLY pin of THIS
// type's membership — the framework lane pins the generic mechanic with OTHER
// representative types (teleport / mage_hand_control / kit_stabilize /
// elemental_attunement), never fey_reinforcements, so it would not catch a fey drop.
//
// Trimmed to the unique fact: every generic half this lane used to duplicate is owned
// by automationService.interactive.test.js and is NOT re-pinned here —
//   • bare-type lookup / row-entry envelope irrelevance / array `.some` scan
//     (incl. interactive half behind passive halves) → framework interactive-faces
//   • absent/null automation + unknown-type → false → framework full-zero battery
//   • a "<type>_confirm" modal-dispatched falsifier → framework (animate_dead_confirm).
//     Fey has NO confirm automation type: FeyReinforcementsModal imports and calls
//     confirmFeyReinforcement DIRECTLY (FeyReinforcementsModal.jsx:2,36); there is no
//     fey_reinforcements_confirm in HANDLER_MAP, so a fey confirm falsifier would test
//     a phantom type (unknown-type → false, already covered) — removed, not re-pinned.
// Handler/confirm internals, free-cast latch, no-Concentration choice, and verbatim
// disk-byte fidelity are owned by handlers/class-warlock/feyReinforcementsHandler.test.js
// + spellPreparationService.cla138-fey-reinforcements.test.js (the latter validates the
// classes.json row at runtime, drift-proof). NOT re-pinned here.
// Pure predicate: zero mocks, zero timers, zero writes; turn-based row-click only.
import { describe, it, expect } from 'vitest'
import { isInteractiveAutomation } from './automationService.js'

// Authored automation for the 2024 Ranger lv11 "Fey Reinforcements" feature
// (public/data/2024/classes.json — a single-object automation, the sole prod
// fey_reinforcements row). Used here only as a realistic fixture; byte fidelity is
// validated drift-proof by spellPreparationService.cla138-fey-reinforcements.test.js.
const AUTHORED_FEY_AUTOMATION = {
  type: 'fey_reinforcements',
  spell: 'Summon Fey',
  uses_expression: '1',
  usesMax: 1,
  recharge: 'long_rest',
  action: 'action',
  duration: 'Concentration, up to 1 hour',
  casting_time: 'passive',
}

describe('isInteractiveAutomation — fey_reinforcements (CLA-138)', () => {
  it('makes the authored Fey Reinforcements row clickable (dead-button regression guard)', () => {
    // Row-entry envelope shape CharSpecialActions passes to the predicate; only
    // feature.automation is consulted (envelope irrelevance pinned by framework).
    const feyRow = { name: 'Fey Reinforcements', hasAutomation: true, automation: AUTHORED_FEY_AUTOMATION }
    expect(isInteractiveAutomation(feyRow)).toBe(true)
  })
})
