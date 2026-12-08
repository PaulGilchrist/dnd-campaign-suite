/**
 * The narration request budget (backlog 2026-12-08 run BU) — the ONE shared
 * source behind the two-sided timeout law. Before this module the client
 * `askAiNarrate` hard-defaulted 4000 ms while the server `askNarrator` allowed
 * 20 s capped by the campaign's `aiConfig.timeoutMs`, so a cold-but-healthy
 * local model (measured 4.35 s first call) systematically aborted CLIENT-side
 * and every early event spoke the template with an AI_ERROR red line.
 *
 * Both halves now derive the SAME budget from the SAME formula: the server
 * imports this file for its model-call bound (server/services/ai/index.js,
 * shared-src precedent: SpellOverlay.js, entityNameLaw.js) and the client
 * imports it for its fetch-abort bound (src/services/ai/aiClient.js) — the
 * client's abort can therefore never fire before the campaign's own model
 * budget, and remains the honest belt against a hung server.
 *
 * A fetch-abort timeout is an allowed no-timers category (it bounds a failed
 * REQUEST, never a game decision) — see AGENTS.md "No Game Timers".
 */
export const NARRATION_TIMEOUT_MS = 20_000;

/**
 * Effective narration budget: the campaign's configured model timeout
 * (`aiConfig.timeoutMs`, a canonical aiConfig field per keyValidators.js)
 * clamped to the narration cap; unset/invalid configs ride the cap — the
 * same shape the server's bound has always used.
 */
export function narrationTimeoutMs(aiConfig) {
    const configured = Number.isFinite(aiConfig?.timeoutMs) && aiConfig.timeoutMs > 0
        ? aiConfig.timeoutMs
        : NARRATION_TIMEOUT_MS;
    return Math.min(configured, NARRATION_TIMEOUT_MS);
}
