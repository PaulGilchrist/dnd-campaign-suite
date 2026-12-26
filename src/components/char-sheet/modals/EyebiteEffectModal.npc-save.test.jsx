// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * EyebiteEffectModal — NPC SAVE lane (handleTargetSelected → resolveSave isNpc branch,
 * the immunity gate's aura arm, and the routing decision between them).
 *
 * Ownership map (siblings — do not duplicate here):
 * - .test.jsx                — effect list render, effect→target navigation, target filtering,
 *                             skip/cancel, custom featureName, stage-one mount purity.
 * - .player-save.test.jsx    — prompt dispatch, save-result event handling, listener lifecycle,
 *                             Done-after-player-result, purity through confirm, and the
 *                             immunity gate's shared byte-exact rows + immune-player
 *                             consequence (the gate runs BEFORE the lane split, so it is
 *                             pinned THERE — this file pins only its aura-logging arm).
 * - .save-dismissed.test.jsx — the save-dismissed drain lane (pending-prompt only).
 * - .retire-echo.test.jsx    — the external-clear retire-echo honest exit (fixpass#871;
 *                             it DRIVES the Subscriber SSE lane, which stays inert here).
 * This lane owns: NPC auto-save math (pinned d20, missing-bonus default, >= DC threshold),
 * the shared resolveSave durationRounds loud guard (no-fallback contract, pinned HERE only),
 * LIVE store writes inspected via cells directly (append / never-duplicate / dedupe-by-replace
 * byte-exact, targetEffects written through the shared dedupe builder), the live damageRollback
 * recorder proving rollback state movement by identity, exact full byte-exact log rows with a
 * frozen Date.now (an extra or missing field flips a pin), exact sendSaveResult payloads with
 * the pinned promptId, the immunity gate's aura channel, all three effect variants, popup copy,
 * and the inertness contract of any save-result dispatch on this seam.
 *
 * FIXED (fixpass#728, 2026-12-18 — W3(a) owner ruling: the routing fix + the sibling batch;
 * the pins below are flipped to the fixed behavior and regression-tested):
 * - Routing: isNpc is now `!targetCreature || type !== 'player'` — ONLY an exact 'player'
 *   type takes the player-prompt branch (owned by .player-save.test.jsx — every fixture
 *   there is type 'player'); 'monster'-typed AND type-less creatures auto-roll on the
 *   monster branch. The former `type === 'npc'` allowlist misrouted both into the PLAYER
 *   prompt (the #560-traced quirk); the routing pin below asserts the fixed routing.
 * - The immunity gate now delegates to the shared logCastPreamble — ONE cast-preamble
 *   shape (storeSpellLastAttack + ability_use) for both emission lanes; the gate's
 *   copy-pasted block (the drift-risk face) is gone. The gate's shared rows are
 *   byte-pinned in .player-save.test.jsx; the aura-logging arm is pinned here — the
 *   only place it is covered.
 * - ANSWERED 'save_result' rows now carry `timestamp` (the fleet idiom — TashasLaughter
 *   save_result rows stamp; every row of this modal now does, matching ability_use /
 *   condition rows). The cast-time PENDING row keeps its fixpass#507 face-3 shape
 *   (success: null + timestamp, byte-owned by .player-save.test.jsx).
 * - campaign targetEffects now DEDUPES by replace (the TashasLaughterModal idiom:
 *   findIndex by target+effect+source — an existing row is refreshed in place, a fresh
 *   one pushes); the seeded-recast pin below proves no stacking.
 *
 * FLAG (pins actual behavior, not intent — never invent the catch here):
 * - EyebiteEffectModal.jsx — the save-result listener NEVER registers on this lane
 *   (pendingPrompts stays empty): dispatching even with the matching promptId is a dead
 *   branch. Pinned as a no-op by the inertness test.
 * - The `await getAuraConditionImmunities` cast gate was reviewed by the error-handling
 *   pass (2026-12-17, #507 follow-on) and DELIBERATELY carries no guard — #519 verdict:
 *   the lookup cannot reject at current bytes (lenient inert guard + a fully internally-
 *   defended delegate chain), and a hypothetical rejection is contained by
 *   SecondaryTargetModal's fireCommit (latch release + loud log + picker stays open,
 *   retryable, never fail-open), so a catch leg would be invented dead code. Full
 *   rationale: the verdict comment at the gate in EyebiteEffectModal.jsx. (Inert on THIS
 *   lane regardless — characters=[] here.) Player-fail aura suppression
 *   (resolveFailedPlayerSave) is unreachable from this lane; the player-save lane owns
 *   that arm.
 *
 * Anti-vacuity: live runtime store (a never-issued commit is a missing cell, not a
 * call-recorder echo); live rollback mutators that move lastAttack/results which the tests
 * inspect directly; Date.now frozen (FROZEN_TS); deterministic rollD20 pinned to 15; frozen
 * summary fixtures handed back by identity; role-scoped queries; fresh vi.fn onClose per
 * render; afterEach mockReset + re-arm (never clearAllMocks); no bare setTimeout — no timers
 * of any kind on this seam.
 */
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import EyebiteEffectModal from './EyebiteEffectModal.jsx';

vi.mock('./shared/SecondaryTargetModal.jsx', () => {
    // The commit promise is recorded so tests can OBSERVE an async refusal (the
    // durationRounds guard rejects the commit). The instant no-op catch marks the
    // rejection handled at once, so vitest never sees an unhandled rejection
    // before a test attaches its own handler; the original promise is still
    // pushed for `rejects` assertions.
    const commits = [];
    return {
        commits,
        default: vi.fn(({ title, targets, onTargetSelected, onSkip, description, confirmLabel, confirmIcon }) => {
            const firstTargetName = targets.length > 0 ? (targets[0].name || targets[0].value) : null;
            return (
                <div data-testid="secondary-target-modal">
                    <span data-testid="stm-title">{title}</span>
                    <span data-testid="stm-icon">{confirmIcon}</span>
                    <span data-testid="stm-description">{description}</span>
                    <span data-testid="stm-confirmLabel">{confirmLabel}</span>
                    <span data-testid="stm-targetCount">{targets.length}</span>
                    <button
                        onClick={() => {
                            const commit = onTargetSelected(firstTargetName);
                            if (commit && typeof commit.catch === 'function') commit.catch(() => {});
                            commits.push(commit);
                        }}
                        data-testid="stm-confirm"
                        type="button"
                    >
                        {confirmLabel}
                    </button>
                    <button onClick={onSkip} data-testid="stm-skip" type="button">
                        Skip
                    </button>
                    {targets.map((t, i) => (
                        <span key={i} data-testid={`stm-target-${i}`}>{t.name || t.value}</span>
                    ))}
                </div>
            );
        }),
    };
});

// ── Live runtime store (anti-vacuous): condition/targetEffects writes land here; cells
//    are inspected directly ──

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
    const cells = new Map();
    const read = (key, prop) => cells.get(`${key}|${prop}`) ?? null;
    const write = (key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); };
    return {
        cells,
        getRuntimeValue: vi.fn(read),
        setRuntimeValue: vi.fn(write),
    };
});

// LIVE rollback recorder: lastAttack/results are moved by these mutators and read back
// directly — "recorded" is proven on the store itself, not on a call-args echo.
vi.mock('../../../services/automation/common/damageRollback.js', () => {
    const rollback = { lastAttack: null, results: [] };
    return {
        rollback,
        storeSpellLastAttack: vi.fn((campaign, attack) => { rollback.lastAttack = { campaign, attack }; }),
        addTargetResult: vi.fn((campaign, result) => { rollback.results.push({ campaign, result }); }),
    };
});

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// d20 pinned to 15: pass DC 13 with wis >= -2, fail with less.
vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 15),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: (name) => name,
        guid: vi.fn(() => 'test-guid-123'),
    },
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../services/combat/auras/auraConditionImmunity.js', () => ({
    getAuraConditionImmunities: vi.fn(() => Promise.resolve({ immunities: [], immunitySources: {} })),
    auraCoversCondition: vi.fn(() => false),
    logAuraConditionImmunity: vi.fn(),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as damageRollback from '../../../services/automation/common/damageRollback.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as automationService from '../../../services/combat/automation/automationService.js';
import * as logService from '../../../services/ui/logService.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import * as auraService from '../../../services/combat/auras/auraConditionImmunity.js';
import utils from '../../../services/ui/utils.js';
import * as stm from './shared/SecondaryTargetModal.jsx';

const { cells, getRuntimeValue } = runtime;
const { rollback } = damageRollback;

const NPC = 'Goblin1';
const CASTER = 'Witch1';
const CAMPAIGN = 'test-campaign';
const SAVE_DC = 13;
const PROMPT_ID = 'test-guid-123';
const FROZEN_TS = 1737000000000;
const ROLL = 15; // rollD20 pinned
const DEFAULT_AURA = Object.freeze({ immunities: Object.freeze([]), immunitySources: Object.freeze({}) });

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Fixtures (frozen; handed back by identity so assertions prove THIS creature was used) ──

function makeTarget({ type = 'npc', saveBonuses = { wis: -10 } } = {}) {
    const npc = { name: NPC, type };
    if (saveBonuses) npc.saveBonuses = Object.freeze(saveBonuses);
    return Object.freeze(npc);
}

function summaryOf(...creatures) {
    return Object.freeze({ creatures: Object.freeze(creatures) });
}

// Fresh vi.fn per render (house rule: no shared module-level onClose).
function makeProps(overrides = {}) {
    return {
        combatSummary: summaryOf(makeTarget()),
        attackerName: CASTER,
        saveDc: SAVE_DC,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        characters: [],
        featureName: 'Eyebite',
        rangeFeet: 60,
        // Owner duration law (2026-11-29): the handler threads the authored '1_minute'
        // clock bytes (FINITE 10 rounds at 1 round = 6 s + until:'combat' marker).
        durationRounds: 10,
        expirationUntil: 'combat',
        ...overrides,
    };
}

// ── Byte-exact row builders (frozen ts; every row stamps — the answered
//    save_result rows carry the timestamp since fixpass#728, matching the
//    pending row's fixpass#507 face-3 shape) ──

const attackFor = (dc = SAVE_DC) => ({
    casterName: CASTER,
    spellName: 'Eyebite',
    saveType: 'WIS',
    saveDc: dc,
    attackScope: 'single',
});

const abilityUseRow = (label, condLabel, dc = SAVE_DC) => ({
    type: 'ability_use',
    characterName: CASTER,
    abilityName: 'Eyebite',
    description: `${CASTER} casts Eyebite (${label})! ${NPC} must make a WIS save (DC ${dc}) or gain the ${condLabel} condition.`,
    timestamp: FROZEN_TS,
});

const saveResultRow = (success, label, dc = SAVE_DC) => ({
    type: 'save_result',
    characterName: CASTER,
    rollType: 'save-eyebite',
    targetName: NPC,
    saveDc: dc,
    saveType: 'WIS',
    success,
    description: `${NPC} ${success ? 'succeeded on' : 'failed'} WIS save against Eyebite (${label}).`,
    timestamp: FROZEN_TS,
});

const conditionRow = (condLabel) => ({
    type: 'condition',
    action: 'applied',
    characterName: NPC,
    condition: condLabel,
    reason: 'Eyebite spell',
    note: `${NPC} gains the ${condLabel} condition from Eyebite.`,
    timestamp: FROZEN_TS,
});

const failPopup = (condLabel) => `${NPC} failed on WIS save against Eyebite. ${NPC} gains the ${condLabel} condition.`;
const successPopup = `${NPC} succeeded on WIS save against Eyebite. Unaffected.`;

// ── Flow helpers ──

async function selectAndConfirm(effectLabel) {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${effectLabel}`) }));
    // Register-before-dispatch: wait for the target stage to exist in the DOM, THEN confirm.
    const confirm = await screen.findByTestId('stm-confirm');
    await act(async () => {
        fireEvent.click(confirm);
    });
}

function dispatchSaveResult(detail) {
    act(() => {
        window.dispatchEvent(new CustomEvent('save-result', { detail }));
    });
}

// ── Setup / teardown ──

beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_TS);
});

// House rule: mockReset (not clearAllMocks/resetAllMocks) + re-arm; live cells wiped.
afterEach(() => {
    cleanup();
    cells.clear();
    stm.commits.length = 0;
    rollback.lastAttack = null;
    rollback.results.length = 0;
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockImplementation((key, prop) => cells.get(`${key}|${prop}`) ?? null);
    runtime.setRuntimeValue.mockReset().mockImplementation((key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); });
    damageRollback.storeSpellLastAttack.mockReset().mockImplementation((campaign, attack) => { rollback.lastAttack = { campaign, attack }; });
    damageRollback.addTargetResult.mockReset().mockImplementation((campaign, result) => { rollback.results.push({ campaign, result }); });
    expirations.addExpiration.mockReset();
    diceRoller.rollD20.mockReset().mockReturnValue(ROLL);
    automationService.playerIsImmuneToCondition.mockReset().mockReturnValue(false);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    savePromptService.sendSavePrompt.mockReset();
    savePromptService.sendSaveResult.mockReset();
    utils.guid.mockReset().mockReturnValue(PROMPT_ID);
    auraService.getAuraConditionImmunities.mockReset().mockResolvedValue(DEFAULT_AURA);
    auraService.auraCoversCondition.mockReset().mockReturnValue(false);
    auraService.logAuraConditionImmunity.mockReset();
});

describe('EyebiteEffectModal — NPC save resolution', () => {

    describe('resolveSave — NPC auto-roll math and payloads', () => {
        // All three effects fail on -10 (total 5 < 13), pinning each condition mapping and
        // eyebite_<key> entry; the boundary arm 15 + -2 = 13 === DC pins the >= threshold and
        // the success path. The success branch is otherwise identical across effects — its
        // label/condition copy rides the same templates the fail rows already pin.
        it.each([
            { label: 'Asleep', key: 'asleep', condition: 'unconscious', wis: -10, success: false },
            { label: 'Panicked', key: 'panicked', condition: 'frightened', wis: -10, success: false },
            { label: 'Sickened', key: 'sickened', condition: 'poisoned', wis: -10, success: false },
            { label: 'Panicked', key: 'panicked', condition: 'frightened', wis: -2, success: true },
        ])('$label vs WIS $wis → $success: exact roll, rollback, LIVE store, full log rows, popup', async ({ label, key, condition, wis, success }) => {
            const condLabel = cap(condition);
            const npc = makeTarget({ saveBonuses: { wis } });
            const props = makeProps({ combatSummary: summaryOf(npc) });
            render(<EyebiteEffectModal {...props} />);
            await selectAndConfirm(label);

            const total = ROLL + wis;

            // One d20, one save result — exact payload, pinned promptId, no prompt on this lane.
            expect(diceRoller.rollD20).toHaveBeenCalledTimes(1);
            expect(savePromptService.sendSaveResult.mock.calls).toEqual([[CAMPAIGN, NPC, {
                promptId: PROMPT_ID, success, roll: ROLL, total, saveBonus: wis, rawRolls: [ROLL, ROLL],
            }]]);
            expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();

            // Rollback: last attack stored once, and the LIVE recorder holds it.
            expect(damageRollback.storeSpellLastAttack.mock.calls).toEqual([[CAMPAIGN, attackFor()]]);
            expect(rollback.lastAttack).toEqual({ campaign: CAMPAIGN, attack: attackFor() });

            // Target result recorded ONCE on the LIVE recorder, exact.
            expect(damageRollback.addTargetResult.mock.calls).toEqual([[CAMPAIGN, {
                targetName: NPC,
                saveResult: success ? 'success' : 'failure',
                roll: ROLL,
                total,
                conditions: success ? [] : [condition],
                appliedDamage: 0,
            }]]);
            expect(rollback.results).toHaveLength(1);
            expect(rollback.results[0].campaign).toBe(CAMPAIGN);
            expect(rollback.results[0].result.conditions).toEqual(success ? [] : [condition]);

            // CLA-019 gate rode the flow with the inert default aura.
            expect(auraService.getAuraConditionImmunities).toHaveBeenCalledWith({ targetName: NPC, characters: [] });
            expect(automationService.playerIsImmuneToCondition).toHaveBeenCalledWith({
                conditionKey: condition,
                playerStats: npc,
                getRuntimeValue,
                campaignName: CAMPAIGN,
                auraImmunities: DEFAULT_AURA.immunities, // gate receives the immunities ARRAY, not the wrapper
            });
            expect(auraService.logAuraConditionImmunity).not.toHaveBeenCalled();

            // Every log row, byte-exact, in order, nothing extra (every row
            // stamps — fixpass#728).
            expect(logService.addEntry.mock.calls).toEqual(success
                ? [[CAMPAIGN, abilityUseRow(label, condLabel)], [CAMPAIGN, saveResultRow(true, label)]]
                : [[CAMPAIGN, abilityUseRow(label, condLabel)], [CAMPAIGN, saveResultRow(false, label)], [CAMPAIGN, conditionRow(condLabel)]]);

            // LIVE store: exactly the cells the branch should have written — no more, no less.
            if (success) {
                expect(cells.size).toBe(0);
                expect(expirations.addExpiration).not.toHaveBeenCalled();
                expect(await screen.findByText(successPopup)).toBeInTheDocument();
            } else {
                expect(Array.from(cells.keys()).sort()).toEqual([`${NPC}|activeConditions`, 'campaign|targetEffects']);
                expect(cells.get(`${NPC}|activeConditions`)).toEqual([condition]);
                expect(cells.get('campaign|targetEffects')).toEqual([{
                    target: NPC, effect: `eyebite_${key}`, source: CASTER, condition, duration: 'concentration',
                }]);
                expect(expirations.addExpiration).toHaveBeenCalledWith({
                    attackerName: CASTER, targetName: NPC, effects: [{ type: condition, condition }], campaignName: CAMPAIGN,
                    rounds: 10, until: 'combat',
                });
                expect(await screen.findByText(failPopup(condLabel))).toBeInTheDocument();
            }

            // Popup is terminal for this lane: stays open until Done; nothing auto-closes.
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
            expect(props.onClose).not.toHaveBeenCalled();
        });

        it('NPC with no saveBonuses property: bonus defaults to 0 — d20 15 still fails DC 16, exact payload and store write', async () => {
            const npc = makeTarget({ saveBonuses: null });
            const props = makeProps({ combatSummary: summaryOf(npc), saveDc: 16 });
            render(<EyebiteEffectModal {...props} />);
            await selectAndConfirm('Asleep');

            expect(savePromptService.sendSaveResult.mock.calls).toEqual([[CAMPAIGN, NPC, {
                promptId: PROMPT_ID, success: false, roll: ROLL, total: ROLL, saveBonus: 0, rawRolls: [ROLL, ROLL],
            }]]);
            expect(damageRollback.storeSpellLastAttack.mock.calls).toEqual([[CAMPAIGN, attackFor(16)]]);
            expect(cells.get(`${NPC}|activeConditions`)).toEqual(['unconscious']);
            expect(logService.addEntry.mock.calls).toEqual([
                [CAMPAIGN, abilityUseRow('Asleep', 'Unconscious', 16)],
                [CAMPAIGN, saveResultRow(false, 'Asleep', 16)],
                [CAMPAIGN, conditionRow('Unconscious')],
            ]);
        });

        // The shared resolveSave no-fallback guard (owner duration law mirror,
        // :214-217) — pinned HERE only (no sibling covers it): a missing authored
        // clock byte must refuse LOUD before ANY state write, never fabricate one.
        // The STM mock records the commit promise (with an instant no-op catch so
        // vitest never sees an unhandled rejection) so the refusal is observable.
        it('durationRounds guard: missing authored clock byte refuses LOUD — console.error, rejected commit, ZERO writes', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const props = makeProps({ durationRounds: undefined });
            render(<EyebiteEffectModal {...props} />);
            await selectAndConfirm('Asleep');

            await expect(stm.commits.at(-1)).rejects.toThrow(/refusing to arm a fabricated clock/);
            expect(errSpy).toHaveBeenCalledWith(
                expect.stringContaining('refusing to fabricate one'),
                undefined,
            );

            // Loud refusal = zero writes on every channel: no store cells, no log
            // rows, no rollback store, no prompt or save-result dispatch.
            expect(cells.size).toBe(0);
            expect(logService.addEntry.mock.calls).toHaveLength(0);
            expect(rollback.lastAttack).toBeNull();
            expect(rollback.results).toHaveLength(0);
            expect(damageRollback.storeSpellLastAttack).not.toHaveBeenCalled();
            expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
            expect(savePromptService.sendSaveResult).not.toHaveBeenCalled();
        });
    });

    // Escaped-render regression (injection-audit Wave C #18, 2026-12-15): the
    // popup face renders the description as JSX text (the old
    // dangerouslySetInnerHTML sink is gone) — a markup-laden targetName (the
    // GM-authored-data face every popup build interpolates) must render
    // LITERALLY, never as injected elements. Mutant-discriminating against a
    // sink regression: the raw literal copy fails findByText (text split
    // across injected elements) and the element census bites independently.
    it('popup copy escapes markup in targetName — literal text, zero element injection', async () => {
        const hostileName = '<b>Bolgor</b>';
        const hostileNpc = Object.freeze({ name: hostileName, type: 'npc', saveBonuses: Object.freeze({ wis: -10 }) });
        render(<EyebiteEffectModal {...makeProps({ combatSummary: summaryOf(hostileNpc) })} />);
        await selectAndConfirm('Asleep');

        const expected = `${hostileName} failed on WIS save against Eyebite. ${hostileName} gains the Unconscious condition.`;
        const body = document.querySelector('.sp-body');
        expect(body).not.toBeNull();
        expect(await screen.findByText(expected)).toBeInTheDocument();
        expect(body.innerHTML).toContain('&lt;');
        expect(body.querySelector('b, i, img, script')).toBeNull();
    });

    describe('LIVE store condition bookkeeping', () => {
        // One seed proves BOTH faces of the filter+re-append idiom (:240-242):
        // the OTHER conditions survive byte-exact in order AND a stale
        // unconscious is replaced, never stacked. Mutant kills: plain-append →
        // 4 entries; replace-whole → ['unconscious']; prepend → wrong order;
        // no-write at all → the setRuntimeValue call pin fails. The fresh
        // empty-cell write is pinned by the main table above.
        it('activeConditions: existing conditions survive, a stale unconscious is replaced not stacked, exactly one lands last', async () => {
            cells.set(`${NPC}|activeConditions`, ['frightened', 'poisoned', 'unconscious']);
            render(<EyebiteEffectModal {...makeProps()} />);
            await selectAndConfirm('Asleep');

            expect(runtime.setRuntimeValue).toHaveBeenCalledWith(NPC, 'activeConditions', ['frightened', 'poisoned', 'unconscious'], CAMPAIGN);
            expect(cells.get(`${NPC}|activeConditions`)).toEqual(['frightened', 'poisoned', 'unconscious']);
        });

        // fixpass#728 (W3(a) sibling batch): the append is now the shared
        // dedupe writer (TashasLaughter idiom) — a matching eyebrow row (same
        // target + effect + source) is REFRESHED IN PLACE, never stacked.
        it('targetEffects DEDUPES by replace — a re-cast refreshes the matching eyebrow row in place (fixpass#728)', async () => {
            const seedEntry = { target: NPC, effect: 'eyebite_asleep', source: CASTER, condition: 'unconscious', duration: 'concentration' };
            cells.set('campaign|targetEffects', [seedEntry]);
            render(<EyebiteEffectModal {...makeProps()} />);
            await selectAndConfirm('Asleep');

            const effects = cells.get('campaign|targetEffects');
            expect(effects).toHaveLength(1);
            expect(effects[0]).toEqual({ target: NPC, effect: 'eyebite_asleep', source: CASTER, condition: 'unconscious', duration: 'concentration' });
        });

        // The dedupe predicate is SOURCE-scoped (the fleet idiom): a second
        // caster's same target+effect row is a distinct instance and pushes.
        it('targetEffects dedupe is source-scoped — a DIFFERENT caster stacking the same effect pushes its own row', async () => {
            const seedEntry = { target: NPC, effect: 'eyebite_asleep', source: 'OtherWarlock', condition: 'unconscious', duration: 'concentration' };
            cells.set('campaign|targetEffects', [seedEntry]);
            render(<EyebiteEffectModal {...makeProps()} />);
            await selectAndConfirm('Asleep');

            const effects = cells.get('campaign|targetEffects');
            expect(effects).toHaveLength(2);
            expect(effects[0]).toBe(seedEntry); // the other caster's row survives by identity
            expect(effects[1]).toEqual({ target: NPC, effect: 'eyebite_asleep', source: CASTER, condition: 'unconscious', duration: 'concentration' });
        });
    });

    it('inertness contract — no prompt issued; dispatched save-results (even matching promptId) are dead and never re-resolve', async () => {
        render(<EyebiteEffectModal {...makeProps()} />);
        await selectAndConfirm('Asleep');
        await screen.findByText(failPopup('Unconscious'));

        expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
        const logCallsBefore = logService.addEntry.mock.calls.slice();
        const conditionsBefore = cells.get(`${NPC}|activeConditions`);
        const resultsBefore = rollback.results.slice();

        dispatchSaveResult({ promptId: PROMPT_ID, success: false, roll: 1, total: 1 });
        dispatchSaveResult(null);
        dispatchSaveResult({ promptId: 'unknown-guid', success: false, roll: 1, total: 1 });

        expect(logService.addEntry.mock.calls).toEqual(logCallsBefore);
        expect(cells.get(`${NPC}|activeConditions`)).toBe(conditionsBefore);
        expect(rollback.results).toEqual(resultsBefore);
        expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(2); // the two cast-time writes, nothing more
        expect(await screen.findByText(failPopup('Unconscious'))).toBeInTheDocument();

        // Listener-leak guard: after unmount a late dispatch still resolves nothing.
        cleanup();
        dispatchSaveResult({ promptId: PROMPT_ID, success: false, roll: 1, total: 1 });
        expect(logService.addEntry.mock.calls).toEqual(logCallsBefore);
        expect(rollback.results).toHaveLength(1);
    });

    it('immune NPC that would have FAILED (wis -10) with an aura-covered condition: no roll, aura immunity logged by identity, store empty, onClose once', async () => {
        const aura = Object.freeze({
            immunities: Object.freeze(['unconscious']),
            immunitySources: Object.freeze({ unconscious: 'Paladin1' }),
        });
        auraService.getAuraConditionImmunities.mockResolvedValueOnce(aura);
        auraService.auraCoversCondition.mockImplementation((auraImmunities, conditionKey) =>
            (auraImmunities?.immunities || []).includes(conditionKey));
        automationService.playerIsImmuneToCondition.mockReturnValue(true);
        const props = makeProps(); // default fixture wis -10: immunity beats even a certain failure
        render(<EyebiteEffectModal {...props} />);
        await selectAndConfirm('Asleep');

        // The gate short-circuits before the roll — immunity beats even a certain failure.
        expect(diceRoller.rollD20).not.toHaveBeenCalled();
        expect(savePromptService.sendSaveResult).not.toHaveBeenCalled();

        // The aura channel fires with the resolved aura BY IDENTITY (this is the gate's
        // aura-logging arm, :227-229 — covered nowhere else; the gate's shared rows are
        // byte-pinned in .player-save.test.jsx).
        expect(auraService.getAuraConditionImmunities).toHaveBeenCalledWith({ targetName: NPC, characters: [] });
        expect(auraService.logAuraConditionImmunity).toHaveBeenCalledTimes(1);
        expect(auraService.logAuraConditionImmunity.mock.calls[0][0]).toEqual({
            campaignName: CAMPAIGN, targetName: NPC, conditionKey: 'unconscious', auraImmunities: aura, sourceAbility: 'Eyebite',
        });
        expect(auraService.logAuraConditionImmunity.mock.calls[0][0].auraImmunities).toBe(aura);

        // The aura channel is recorded on its own mock; the log channel stays at core rows.
        expect(logService.addEntry.mock.calls).toHaveLength(2);
        expect(logService.addEntry.mock.calls[1][1].description).toBe(`${NPC} is immune to unconscious and automatically succeeds on the save against Eyebite (Asleep).`);
        expect(cells.size).toBe(0);
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    // fixpass#728 (W3(a) FIX THE ROUTING — owner ruling 2026-12-18): ONLY an
    // exact 'player' type takes the player-prompt branch — that arm is owned by
    // .player-save.test.jsx (every fixture there is type 'player' and its prompt-
    // dispatch test pins the prompt lane). This table pins the fixed routing for
    // the two former misroute classes: 'monster'-typed AND type-less creatures
    // auto-roll on the MONSTER branch (the old `type === 'npc'` allowlist sent
    // both into the player prompt — the #560-traced quirk).
    it.each([
        { label: 'a "monster"-typed creature', creature: Object.freeze({ name: NPC, type: 'monster', saveBonuses: Object.freeze({ wis: -10 }) }) },
        { label: 'a type-less creature', creature: Object.freeze({ name: NPC, saveBonuses: Object.freeze({ wis: -10 }) }) },
    ])('routing: $label auto-rolls on the MONSTER branch — no prompt, exact save-result, condition applied', async ({ creature }) => {
        const props = makeProps({ combatSummary: summaryOf(creature) });
        render(<EyebiteEffectModal {...props} />);
        await selectAndConfirm('Asleep');

        // The MONSTER-branch routing contract: one pinned d20, one exact auto
        // save-result, NO player prompt, condition landed. The branch's downstream
        // resolution (byte-exact rows, targetEffects, popup, Done/no-close) is
        // byte-pinned by the main table above for this same isNpc branch — the
        // routing decision is the only variable under test here, so it is not
        // re-asserted (the selectAndConfirm act flush settles the whole chain).
        expect(diceRoller.rollD20).toHaveBeenCalledTimes(1);
        expect(savePromptService.sendSaveResult.mock.calls).toEqual([[CAMPAIGN, NPC, {
            promptId: PROMPT_ID, success: false, roll: ROLL, total: ROLL - 10, saveBonus: -10, rawRolls: [ROLL, ROLL],
        }]]);
        expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
        expect(cells.get(`${NPC}|activeConditions`)).toEqual(['unconscious']);
    });
});