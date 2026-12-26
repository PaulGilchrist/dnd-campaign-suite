// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// ── FACADE LANE: automationService buildAttackInfo re-export identity ───────
// S137 (fixpass#1204, Class E — 2026-12-23): the getAutomationInfo facade lane
// was DELETED — ZERO production callers repo-wide (#1181's face-[d] trace,
// re-verified at current bytes: definition + this lane + the EXPECTED_SURFACE
// pin were the ONLY references). The function was deleted from
// automationService.js; its describes went WITH it (they blessed the dead
// facade — honest pin handling, each recorded below, not silently dropped).
// KEPT: the buildAttackInfo re-export identity pin below — the re-export is
// LIVE (rules-fightingStyles.js:4 → :258/:289 ← rules.js:507/:510, the
// getPlayerStats 2024 lane — #1181's face-[d] bar-trace).
// Deleted tests (each blessed the deleted getAutomationInfo ONLY):
//   • 'getAutomationInfo – guard battery' — honest null for every
//     no-buildable-automation input shape
//   • 'getAutomationInfo – builder delegation' → transparency test — envelope
//     passthrough + wiring bytes (routed type, feature.name merge) via the facade
//   • 'getAutomationInfo – array automation scan' — first-truthy-half-wins +
//     unbuildable-half skipping
// Family split (automationService.*): core.test.js — hasAutomation + expression
// helpers + the EXPECTED_SURFACE exact-surface pin (#796); collection.test.js —
// catalog categorization (#957/#960); modifiers.test.js — collectSaveModifiers
// rows (#964); interactive.* — isInteractiveAutomation rows (#961);
// automationPassives.* — passive predicates (#965-#970); automationInfoBuilder.test.js
// — builder facade delegation table (#952-#963); per-type envelope bytes live in
// automationInfoBuilder/<domain>.test.js (attack_rider → attack.test.js,
// auto_effect → core-handlers.test.js).
// Real modules, facade unmocked (#791). Deterministic; zero timers, zero
// network.
import { describe, it, expect } from 'vitest'

import { buildAttackInfo as buildAttackInfoViaService } from './automationService.js'
import { buildAttackInfo } from './automationInfoBuilder.js'

// ── the re-export is the very same builder function, never a wrapper ────────

describe('buildAttackInfo re-export', () => {
  it('re-exports buildAttackInfo as the very same builder function (not a wrapper)', () => {
    expect(buildAttackInfoViaService).toBe(buildAttackInfo)
  })
})
