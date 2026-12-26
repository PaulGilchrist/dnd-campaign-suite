// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-15
// MA-0895: handlePlainDamage-side WIRING lane for the Goblin Hexer Jinx
// resolve consumer — `consumePendingJinxOnResolve(campaignName, context)` at
// handlePlainDamage.js:1292 (current bytes; the filing's ":1296" cite had
// drifted). The consumer's INTERNALS (stamp match, miss-stamp merge, popup
// bytes, one-shot, inert table) are owned by
// src/services/encounters/monsterJinx.test.js:294-356 — NOT re-litigated
// here. This lane owns handlePlainDamage's side of the contract:
//  (1) the wiring calls the consumer with EXACTLY (campaignName, context) —
//      two args, no combatSummary/deps (contrast the 3-arg redirect twin one
//      line above, :1284 — a DIFFERENT seam);
//  (2) truthy jinxNegated face: the consumer's .popupData rides VERBATIM
//      into setPopupHtml (identity — frozen sentinel) and the handler
//      EARLY-RETURNS before ANY damage collaborator fires — full zero-write
//      census (applyDamageToTarget / setRuntimeValue / addEntry /
//      endInvisibilityOnHostileAction / logEntry all zero);
//  (3) null face: byte-inert legacy path — damage proceeds on the lane the
//      family's base lanes pin (.test.js:154 owns the full apply/log/write
//      census; .popupData.test.js owns the payload bytes). This face pins
//      the CONTRAST only, never re-pins the legacy bytes.
// MOCK CHOICE (family idiom census 2026-12-15): every sibling lane leaves
// BOTH resolve consumers REAL and byte-inert over the mocked store (nobody
// mocks monsterRedirectAttack.js / monsterJinx.js today) — but that idiom
// pins the wiring contract only transitively. This lane takes the folder's
// established seam-control idiom (ma1489-life-drain:92 / ma1645:88):
// vi.mock with importActual preservation, overriding ONLY
// consumePendingJinxOnResolve with a spy — every other monsterJinx export
// stays real (MonsterCardHelpers.js imports resolveMonsterJinxRow from this
// module; the spread makes the mock safe regardless of graph position).
// The redirect twin stays REAL + inert (null pendingRedirect) — its
// inertness rides inside both faces' write censuses.
// ENTRY: direct createPlainDamageHandler (ma1489/ma1645 idiom) — the wiring
// sits at the very top of the handler, so the direct entry reaches it with
// zero intermediate routing (the createLogDamageAndShow entry's gates add
// noise without adding contract coverage).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
    parseConstant: vi.fn(),
    formatDamageFormula: vi.fn((formula) => formula),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
}));

// Census-complete useRuntimeState mock: every named import the transitive
// graph reads (applyHealing → setRuntimeBatch; targetEffectsBucket/savePrompt
// → deleteRuntimeKey; expirationQueue/infernalWoundService → getAllStoreKeys;
// useMetamagic via empoweredSpellService → addStorageChangeListener).
vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
    setRuntimeBatch: vi.fn(),
    deleteRuntimeKey: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
    addStorageChangeListener: vi.fn(),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    playerIsImmuneToCondition: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

// The seam this lane owns: importActual keeps every other monsterJinx export
// real; ONLY the resolve consumer becomes a spy.
vi.mock('../../../services/encounters/monsterJinx.js', async (importActual) => ({
    ...(await importActual()),
    consumePendingJinxOnResolve: vi.fn(),
}));

// Null-face feature flags: the popup leg consults the BI gate
// unconditionally (corrected path — the sibling '../../combat/auras/…' shape
// resolved nowhere and left the mock dormant).
vi.mock('../../../services/combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationOffense: vi.fn(() => false),
    getBardicInspirationDieSize: vi.fn(() => 0),
    getBardicInspirationDieSizeFromClass: vi.fn(() => 0),
}));

vi.mock('../../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { endInvisibilityOnHostileAction } from '../../../services/rules/features/invisibilityService.js';
import { consumePendingJinxOnResolve } from '../../../services/encounters/monsterJinx.js';
import { createPlainDamageHandler } from './handlePlainDamage.js';

const CAMPAIGN = 'test-campaign';

// Production-faithful scenario: TestFighter's Shortbow hit on the Goblin
// Hexer rides the Done popup while campaign.pendingJinx is armed — the
// consumer returns the auto-miss face (its payload BYTES are owned by
// monsterJinx.test.js:316). The sentinel mirrors that shape but is frozen so
// the IDENTITY assertion is the pin: replacement or mutation of the payload
// anywhere in the wiring lane fails loud.
const JINX_POPUP = Object.freeze({
    type: 'auto-miss',
    rollType: 'attack',
    computedHit: false,
    name: 'Shortbow',
    targetName: 'Goblin Hexer',
    jinxNegated: true,
    attackerName: 'TestFighter',
    total: 12,
    targetAc: 13,
    saveType: 'WIS',
    saveDc: 13,
    saveTotal: 9,
    finalDamage: 0,
    damageApplied: false,
    note: 'attack negated — Jinx',
});

describe('MA-0895 handlePlainDamage — consumePendingJinxOnResolve wiring', () => {
    const deps = {
        characterName: 'TestFighter',
        campaignName: CAMPAIGN,
        characters: [{ name: 'TestFighter' }, { name: 'Goblin Hexer' }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
    };

    const combatSummary = {
        round: 1,
        creatures: [{ name: 'Goblin Hexer', type: 'npc', ac: 13, currentHp: 13, maxHp: 13 }],
    };

    function jinxedShortbow() {
        return {
            name: 'Shortbow', formula: '1d8+3', total: 12, rolls: [7, 5], modifier: 3,
            adjustedTotal: 12, combatSummary,
            displayRolls: [7, 5], gwfBaseRolls: [7, 5], gwfDisplayRolls: [7, 5],
            context: { targetName: 'Goblin Hexer', damageType: 'piercing', attackerName: 'TestFighter', attackName: 'Shortbow' },
        };
    }

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
        applyDamageToTarget.mockResolvedValue({ finalDamage: 8, newHp: 5, damageReduced: false });
    });

    it('armed jinx: consumer consulted with EXACTLY (campaignName, context), popupData rides verbatim, early return before ANY damage collaborator fires', async () => {
        consumePendingJinxOnResolve.mockResolvedValue({ negated: true, popupData: JINX_POPUP });
        const attack = jinxedShortbow();

        await createPlainDamageHandler(deps)(attack);

        // (1) Exact call contract: once, TWO args, the handler's own
        // campaignName + the resolve context. The length pin kills a
        // third-arg drift (the :1284 redirect twin takes combatSummary —
        // the jinx seam must never grow it); toHaveBeenCalledWith is an
        // exact argument-list match, so wrong campaignName/context fails.
        expect(consumePendingJinxOnResolve).toHaveBeenCalledTimes(1);
        expect(consumePendingJinxOnResolve.mock.calls[0]).toHaveLength(2);
        expect(consumePendingJinxOnResolve).toHaveBeenCalledWith(CAMPAIGN, attack.context);

        // (2) Popup identity: the consumer's .popupData rides VERBATIM —
        // frozen sentinel under toBe (not deep-equal): passing the wrapper
        // object instead of .popupData, or mutating the payload, fails.
        expect(deps.setPopupHtml).toHaveBeenCalledTimes(1);
        expect(deps.setPopupHtml.mock.calls[0][0]).toBe(JINX_POPUP);

        // (3) EARLY RETURN — zero-write census on every damage
        // collaborator: no apply, no store write of any kind (the REAL
        // redirect twin is inert on the null pendingRedirect — its zero
        // rides here too), no hp_change/log rows, no invisibility teardown.
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
        expect(deps.logEntry).not.toHaveBeenCalled();
    });

    it('no armed jinx: null face is byte-inert — same call contract, then damage proceeds on the legacy path', async () => {
        consumePendingJinxOnResolve.mockResolvedValue(null);
        const attack = jinxedShortbow();

        await createPlainDamageHandler(deps)(attack);

        // Same wiring contract on the null face — the consumer is consulted
        // on EVERY resolve, armed or not.
        expect(consumePendingJinxOnResolve).toHaveBeenCalledTimes(1);
        expect(consumePendingJinxOnResolve).toHaveBeenCalledWith(CAMPAIGN, attack.context);

        // Legacy path proceeds (full byte census owned by .test.js:154 /
        // .popupData.test.js — contrast only here): apply fires once, the
        // damage-roll line + hp_change row land, the lastAttack merge
        // writes, invisibility ends — and the popup is the legacy damage
        // popup, never the jinx sentinel.
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(deps.logEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ type: 'hp_change', targetName: 'Goblin Hexer' }));
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(endInvisibilityOnHostileAction).toHaveBeenCalledTimes(1);
        expect(deps.setPopupHtml).toHaveBeenCalledTimes(1);
        const popup = deps.setPopupHtml.mock.calls[0][0];
        expect(popup).not.toBe(JINX_POPUP);
        expect(popup).toMatchObject({ type: 'damage', targetName: 'Goblin Hexer' });
    });
});