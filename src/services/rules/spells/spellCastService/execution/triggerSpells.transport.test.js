// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* ------------------------------------------------------------------ */
/*  #1002 (Class C transport wiring) — the WRAPPER leg of the          */
/*  characters roster transport for the dedicated spellCastService     */
/*  dispatch arms. Each wired wrapper destructures `characters` and    */
/*  rides it into the service metaCtx — the handleStinkingCloud        */
/*  idiom VERBATIM (destructure + spread; the service leg then         */
/*  forwards metaCtx?.characters to executeHandler's 5th arg).         */
/*                                                                     */
/*  Chain coverage (this file owns the MIDDLE link):                   */
/*   - hub leg (execution/index.js call sites → wrapper): pinned in    */
/*     earlyReturns-noDamage.test.js (#1002 transport lane) +          */
/*     earlyReturns-modal.test.js (confusion early leg);               */
/*   - wrapper leg (wrapper spread → trigger metaCtx, SAME reference): */
/*     THIS FILE;                                                      */
/*   - service leg (metaCtx?.characters → executeHandler 5th arg):     */
/*     the *Service.test.js lanes (#1002 transport pins).              */
/*                                                                     */
/*  Ownership split (cited, NEVER re-grown here):                      */
/*   - no-fallback undefined face (no roster → the key stays           */
/*     undefined, never fabricated): spellCastService.noformula-       */
/*     services.test.js — every span row runs the REAL wrapper         */
/*     roster-less and asserts the exact trigger metaCtx (any          */
/*     fabricated roster flips it red), and its Command row pins the   */
/*     modal-payload face explicitly (`characters: undefined` via      */
/*     toStrictEqual).                                                 */
/*   - dominate duel-expiry side-route (exact tuple + count +          */
/*     pre-trigger ordering): noformula-services.test.js (the two      */
/*     `duel: true` rows, REAL wrappers over a spy).                   */
/*   - handleTashasHideousLaughter wrapper leg:                        */
/*     triggerSpells.tasha.test.js (same-reference roster + purity).   */
/*                                                                     */
/*  Mock discipline (DURABLE-INFRA): the service modules ride          */
/*  importActual-spread — Vitest 5.1.2 factory mocks THROW on missing  */
/*  named exports, and the real service bodies (loaded via the spread) */
/*  import executeHandler from automation/index.js; only the trigger   */
/*  under test is overridden. automation/index.js rides the same       */
/*  spread with checkCompelledDuelAttackExpiry stubbed (the dominate   */
/*  wrappers call it pre-trigger; the real store read stays out of      */
/*  this lane).                                                        */
/*                                                                     */
/*  Campaign lockdown: 'test-campaign'. NO-CLOCK: dispatch is          */
/*  instantaneous. Caller purity: the caller's metaCtx is never        */
/*  stamped with characters (the spread builds a fresh object).        */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../features/holdMonsterService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    triggerHoldMonster: vi.fn(async () => null),
}));
vi.mock('../../../features/suggestionService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    triggerSuggestion: vi.fn(async () => null),
}));
vi.mock('../../../features/ottoDanceService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    triggerOttoDance: vi.fn(async () => null),
}));
vi.mock('../../../features/friendsService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    triggerFriends: vi.fn(async () => null),
}));
vi.mock('../../../features/dominateBeastService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    triggerDominateBeast: vi.fn(async () => null),
}));
vi.mock('../../../features/dominateMonsterService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    triggerDominateMonster: vi.fn(async () => null),
}));
vi.mock('../../../features/dominatePersonService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    triggerDominatePerson: vi.fn(async () => null),
}));
vi.mock('../../../features/stinkingCloudService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    triggerStinkingCloud: vi.fn(async () => null),
}));
vi.mock('../../../features/sleetStormService.js', async (importOriginal) => ({
    ...(await importOriginal()),
    triggerSleetStorm: vi.fn(async () => null),
}));
vi.mock('../../../../automation/index.js', async (importOriginal) => ({
    ...(await importOriginal()),
    checkCompelledDuelAttackExpiry: vi.fn(),
}));

import {
    handleHoldMonster,
    handleSuggestion,
    handleCommand,
    handleOttoDance,
    handleFriends,
    handleDominateBeast,
    handleDominateMonster,
    handleDominatePerson,
    handleStinkingCloud,
    handleSleetStorm,
} from './triggerSpells.js';
import { triggerHoldMonster } from '../../../features/holdMonsterService.js';
import { triggerSuggestion } from '../../../features/suggestionService.js';
import { triggerOttoDance } from '../../../features/ottoDanceService.js';
import { triggerFriends } from '../../../features/friendsService.js';
import { triggerDominateBeast } from '../../../features/dominateBeastService.js';
import { triggerDominateMonster } from '../../../features/dominateMonsterService.js';
import { triggerDominatePerson } from '../../../features/dominatePersonService.js';
import { triggerStinkingCloud } from '../../../features/stinkingCloudService.js';
import { triggerSleetStorm } from '../../../features/sleetStormService.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'grid-1';
const PLAYER_STATS = { name: 'TestWizard', proficiency: 4 };
const ROSTER = Object.freeze([{ name: 'Goblin', computedStats: { immunities: ['charmed'] } }]);
const getTargetInfo = vi.fn(async () => ({ name: 'Goblin' }));

// The wired wrapper rows: name gate + the trigger spy it must feed. The
// metaCtx carrier keys differ per arm (targetName rides the friends/dominate
// spreads) — asserted per row where the arm stamps it.
const SERVICE_ARMS = [
    { label: 'handleHoldMonster', wrapper: handleHoldMonster, trigger: triggerHoldMonster, spell: { name: 'Hold Monster', level: 5 } },
    { label: 'handleSuggestion', wrapper: handleSuggestion, trigger: triggerSuggestion, spell: { name: 'Suggestion', level: 2 } },
    { label: "handleOttoDance", wrapper: handleOttoDance, trigger: triggerOttoDance, spell: { name: "Otto's Irresistible Dance", level: 6 } },
    // The idiom's OWN precedent arm — its wrapper leg is covered ONLY here
    // (the hub-leg file mocks the wrapper; stinkingCloudService.test.js owns
    // the service leg; the noformula-services roster stops at Dominate Person).
    { label: 'handleStinkingCloud', wrapper: handleStinkingCloud, trigger: triggerStinkingCloud, spell: { name: 'Stinking Cloud', level: 3 } },
    // #34(iii) service-lane threading: the sleet arm feeds the handler's
    // cast-time Prone immunity gate (sleetStormHandler.handle 5th arg) —
    // same spread-only idiom as the rows above.
    { label: 'handleSleetStorm', wrapper: handleSleetStorm, trigger: triggerSleetStorm, spell: { name: 'Sleet Storm', level: 3 } },
];

describe('#1002 wrapper transport — the spread-only arms carry characters into the service metaCtx BY REFERENCE', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each(SERVICE_ARMS)('$label spreads characters into the trigger metaCtx (same reference, caller untouched)', async ({ wrapper, trigger, spell }) => {
        const callerMeta = Object.freeze({ targetName: 'Goblin', slotLevel: 3 });

        const result = await wrapper({ spell, metaCtx: callerMeta, spellSaveDc: 17, playerStats: PLAYER_STATS, campaignName: CAMPAIGN, mapName: MAP, getTargetInfo, characters: ROSTER });

        expect(result).toEqual({ handled: true });
        expect(trigger).toHaveBeenCalledTimes(1);
        const [spellArg, metaArg, statsArg, campaignArg, mapArg] = trigger.mock.calls[0];
        expect(spellArg).toBe(spell);
        // The transport face: same-reference roster on the service metaCtx.
        expect(metaArg.characters).toBe(ROSTER);
        // The idiom's pre-existing spread keys stay intact.
        expect(metaArg.spellSaveDc).toBe(17);
        expect(metaArg.targetName).toBe('Goblin');
        expect(metaArg.slotLevel).toBe(3);
        expect(statsArg).toBe(PLAYER_STATS);
        expect(campaignArg).toBe(CAMPAIGN);
        expect(mapArg).toBe(MAP);
        // Caller purity: the caller's metaCtx is never stamped with characters.
        expect(callerMeta).not.toHaveProperty('characters');
    });
});

describe('#1002 wrapper transport — the getTargetInfo arms stamp targetName AND characters into the service metaCtx', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    const TARGET_ARMS = [
        { label: 'handleFriends', wrapper: handleFriends, trigger: triggerFriends, spell: { name: 'Friends', level: 1 } },
        { label: 'handleDominateBeast', wrapper: handleDominateBeast, trigger: triggerDominateBeast, spell: { name: 'Dominate Beast', level: 4 } },
        { label: 'handleDominateMonster', wrapper: handleDominateMonster, trigger: triggerDominateMonster, spell: { name: 'Dominate Monster', level: 8 } },
        { label: 'handleDominatePerson', wrapper: handleDominatePerson, trigger: triggerDominatePerson, spell: { name: 'Dominate Person', level: 5 } },
    ];

    it.each(TARGET_ARMS)('$label carries characters + the resolved targetName into the trigger metaCtx (same reference)', async ({ wrapper, trigger, spell }) => {
        await wrapper({ spell, metaCtx: {}, spellSaveDc: 17, playerStats: PLAYER_STATS, campaignName: CAMPAIGN, mapName: MAP, getTargetInfo, characters: ROSTER });

        expect(trigger).toHaveBeenCalledTimes(1);
        const [spellArg, metaArg] = trigger.mock.calls[0];
        expect(spellArg).toBe(spell);
        expect(metaArg.characters).toBe(ROSTER); // the transport face
        expect(metaArg.targetName).toBe('Goblin'); // the arm's own stamp rides beside it
        expect(metaArg.spellSaveDc).toBe(17);
    });
});

describe('#1002 wrapper transport — handleCommand rides characters in the modal payload metaCtx (CommandModal forwards verbatim)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('the commandChoice payload metaCtx carries the roster BY REFERENCE beside spellSaveDc', async () => {
        const callerMeta = Object.freeze({ slotLevel: 1 });

        const result = await handleCommand({ spell: { name: 'Command', level: 1 }, metaCtx: callerMeta, spellSaveDc: 15, getTargetInfo, playerStats: PLAYER_STATS, campaignName: CAMPAIGN, mapName: MAP, characters: ROSTER });

        expect(result.handled).toBe(true);
        const popup = result.result.automationPopup;
        expect(popup.type).toBe('modal');
        expect(popup.modalName).toBe('commandChoice');
        const payloadMeta = popup.payload.metaCtx;
        // The transport face: same-reference roster on the payload metaCtx.
        expect(payloadMeta.characters).toBe(ROSTER);
        expect(payloadMeta.spellSaveDc).toBe(15);
        expect(payloadMeta.slotLevel).toBe(1);
        expect(popup.payload.targetName).toBe('Goblin');
        // Caller purity: the caller's metaCtx is never stamped.
        expect(callerMeta).not.toHaveProperty('characters');
    });
});
