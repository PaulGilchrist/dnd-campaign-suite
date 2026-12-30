// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Consumerless save-prompt resolution (bug-shieldbash-save-resolved-after-reload-is-a-dead-end).
// A save prompt REPLAYS after a tab reload by design (SSE snapshot law), but the
// createSaveListener continuation that consumes the modal's local `save-result`
// dispatch is a page-local async frame — it died with the previous page. Before
// this lane, resolving a replayed prompt was a silent dead end: NO save_result
// row, NO outcome row (the "must make a STR saving throw" row dangled as the
// last trace), and the FT-082 `_shieldBashBaseAttack` stash + campaign
// lastAttack clobber stayed unrestored. Locks:
//  • a listener-family prompt (row present in pendingSaveListenerPrompts) with
//    NO live same-page consumer resolves honestly: generic save_result row +
//    save_lapsed audit row, and the dangling FT-082 stash is restored
//    store-side (campaign lastAttack ← stash, stash evicted);
//  • a LIVE same-page createSaveListener consumer suppresses the lane entirely
//    (live chain byte-unchanged — one roll, one row pair, no lapse copy) —
//    pinned once, on the richest prompt shape, in the lapsed-gate-advisory
//    describe below; the CROSS-TAB twin (bug-symbol-cross-tab-false-save-lapsed)
//    extends the same suppression to a foreign live owner-tab marker — the
//    producer chain parked on a LIVE peer page consumes the answer itself, so
//    the lane stands down with zero rows (pinned in the liveness describe);
//  • modal-family prompts (never listed in pendingSaveListenerPrompts) are
//    byte-inert;
//  • suppressOutcomeLog (turn-END repeat-save lanes that stamp their own
//    attributed row) skips ONLY the generic save_result row;
//  • the un-rolled Dismiss variant (detail null) writes no save_result, an
//    honest dismissed-lapse row, and still restores the stash;
//  • no stash ⇒ no lastAttack write (self-guarded restore is byte-inert for
//    every non-Shield-Bash lane; the unit face of that guard lives in
//    shieldBash.test.js).
// Cross-tab stand-down (bug-symbol-cross-tab-false-save-lapsed): the
// consumerless rescue runs ONLY when the producer chain genuinely died. The
// truthful signal: createSaveListener stamps an owner-tab token on its armed
// pendingSavePrompts row and the owning page STRIPS its markers via a
// keepalive POST on `pagehide` — so a reloaded/closed producer leaves no
// live marker (the honest reload-worded lapse pair rides, byte-identical)
// while a parked-LIVE peer's foreign token proves a live consumer owns the
// prompt: the lane stands down entirely (zero rows, no advisory, stash
// untouched — the peer's chain/modal consumes the answer and writes the
// outcome rows; a lapse row beside that application contradicts it).
// Uses the REAL useRuntimeState module (store + fetch lane), sibling
// convention to savePrompt.drain-evict.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

let guidCounter = 0;
vi.mock('../../ui/utils.js', () => ({
    default: { guid: vi.fn(() => `cr-${++guidCounter}`) },
}));

vi.mock('../../shared/abilityLookup.js', () => ({
    getAbilityModifier: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue, setRuntimeValue, clearRuntimeState, getAllStoreKeys, listeners } from '../../../hooks/runtime/useRuntimeState.js';
import { createSaveListener, resolveConsumerlessSavePrompt, unregisterLiveSaveListener, SAVE_LISTENER_LIVENESS_KEY } from './savePrompt.js';
import { addEntry } from '../../ui/logService.js';

const CAMPAIGN = 'test-campaign';

const flush = () => new Promise(r => setTimeout(r, 0));

let fetchSpy;

function clearAllStores() {
    for (const key of getAllStoreKeys()) clearRuntimeState(key);
    listeners.clear();
}

function seedReplay(promptId, { stashHolder, stash, ownerTab } = {}) {
    // Store truth as it exists after a reload: the prompt was armed by a chain
    // that has since died, so the books carry its rows but no local consumer
    // (and no live owner-tab marker — a reloaded/closed producer stripped it
    // on pagehide). Pass ownerTab to project a parked-LIVE peer page instead.
    setRuntimeValue('campaign', 'pendingSavePrompts', {
        [promptId]: { promptId, campaignName: CAMPAIGN, ...(ownerTab ? { ownerTab } : {}) },
    }, CAMPAIGN);
    setRuntimeValue('campaign', 'pendingSaveListenerPrompts', [promptId], CAMPAIGN);
    if (stashHolder) {
        setRuntimeValue(stashHolder, '_shieldBashBaseAttack', stash, CAMPAIGN);
    }
    fetchSpy.mockClear();
    addEntry.mockClear();
}

function replayedPrompt(promptId, extra = {}) {
    return {
        promptId,
        targetName: 'Goblin',
        attackerName: 'EvasiveFighter',
        saveType: 'STR',
        saveDc: 17,
        dcSuccess: false,
        sourceName: 'Shield Bash',
        ...extra,
    };
}

const FAILED_DETAIL = { promptId: 'unused', success: false, roll: 7, total: 6, saveBonus: -1 };
const GLAIVE_STASH = { attackerName: 'EvasiveFighter', targetName: 'Goblin', attackName: 'Glaive', damageType: 'Slashing', total: 12, hit: true };

// Byte-exact reload-face lapse copies (backlog 2026-11-18 NB): byte-identical
// to the original fix wording — the ONLY lapse face left after the cross-tab
// stand-down (bug-symbol-cross-tab-false-save-lapsed retired the "from
// another window" copies with the lane's live-peer stand-down).
const RELOAD_ROLLED_COPY = "Goblin's STR save (DC 17) against Shield Bash was resolved after a page reload — the Shield Bash awaiting it lapsed with the lost page (effect not applied, no chooser available).";
const RELOAD_DISMISSED_COPY = "Goblin's STR save (DC 17) against Shield Bash was dismissed after a page reload before rolling — the Shield Bash lapsed with the lost page (no effect).";

beforeEach(() => {
    clearAllStores();
    vi.clearAllMocks();
    fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(undefined);
});

describe('resolveConsumerlessSavePrompt — replayed rider prompt, chain dead with the previous page', () => {
    it('rolled: writes the generic save_result row + a save_lapsed audit row (byte-exact reload copy) and restores the dangling FT-082 stash', async () => {
        const promptId = 'orphan-1';
        seedReplay(promptId, { stashHolder: 'EvasiveFighter', stash: { ...GLAIVE_STASH } });

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId), { ...FAILED_DETAIL, promptId });
        await flush();

        const rows = addEntry.mock.calls.map(([, entry]) => entry);
        const saveResultRow = rows.find(e => e.type === 'save_result');
        const lapseRow = rows.find(e => e.type === 'automation' && e.automationType === 'save_lapsed');
        expect(saveResultRow).toMatchObject({
            characterName: 'EvasiveFighter',
            targetName: 'Goblin',
            saveType: 'STR',
            saveDc: 17,
            success: false,
        });
        expect(saveResultRow.description).toContain('Goblin failed STR save (DC 17');
        expect(saveResultRow.description).toContain('rolled 7');
        expect(lapseRow).toMatchObject({
            automationDetail: 'save_lapsed',
            characterName: 'EvasiveFighter',
            abilityName: 'Shield Bash',
            targetName: 'Goblin',
            saveType: 'STR',
            saveDc: 17,
        });
        expect(lapseRow.description).toBe(RELOAD_ROLLED_COPY);
        // FT-082: campaign lastAttack re-stamped to the base weapon attack and
        // the stash evicted — store-side, with the producing page gone.
        expect(getRuntimeValue('campaign', 'lastAttack', CAMPAIGN)).toMatchObject({ attackName: 'Glaive' });
        expect(getRuntimeValue('EvasiveFighter', '_shieldBashBaseAttack', CAMPAIGN)).toBeNull();
    });

    it('is byte-inert for modal-family prompts (no pendingSaveListenerPrompts row)', async () => {
        seedReplay('family-1');
        setRuntimeValue('campaign', 'pendingSaveListenerPrompts', ['someone-else'], CAMPAIGN);
        fetchSpy.mockClear();
        addEntry.mockClear();

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt('family-1'), { ...FAILED_DETAIL, promptId: 'family-1' });
        await flush();

        expect(addEntry).not.toHaveBeenCalled();
    });

    it('honors suppressOutcomeLog — own-attributed lanes skip only the generic save_result row', async () => {
        const promptId = 'repeat-1';
        seedReplay(promptId);

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId, { suppressOutcomeLog: true }), { ...FAILED_DETAIL, promptId });
        await flush();

        const rows = addEntry.mock.calls.map(([, entry]) => entry);
        expect(rows.some(e => e.type === 'save_result')).toBe(false);
        expect(rows.filter(e => e.automationType === 'save_lapsed')).toHaveLength(1);
    });

    it('un-rolled Dismiss (null detail): no save_result row, an honest dismissed-lapse row (byte-exact reload copy), stash still restored', async () => {
        const promptId = 'orphan-2';
        seedReplay(promptId, { stashHolder: 'EvasiveFighter', stash: { ...GLAIVE_STASH } });

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId), null);
        await flush();

        const rows = addEntry.mock.calls.map(([, entry]) => entry);
        expect(rows.some(e => e.type === 'save_result')).toBe(false);
        const lapseRow = rows.find(e => e.automationType === 'save_lapsed');
        expect(lapseRow.description).toBe(RELOAD_DISMISSED_COPY);
        expect(getRuntimeValue('campaign', 'lastAttack', CAMPAIGN)).toMatchObject({ attackName: 'Glaive' });
        expect(getRuntimeValue('EvasiveFighter', '_shieldBashBaseAttack', CAMPAIGN)).toBeNull();
    });

    it('no dangling stash ⇒ no lastAttack write (self-guarded restore is inert for other lanes)', async () => {
        const promptId = 'orphan-3';
        seedReplay(promptId);

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId, { sourceName: 'Poison' }), { ...FAILED_DETAIL, promptId });
        await flush();

        // The rescue lane still ran (the honest rows above pin that), but the
        // restore self-guard keeps a non-bash save from touching lastAttack.
        expect(getRuntimeValue('campaign', 'lastAttack', CAMPAIGN)).toBeNull();
    });

    // Cross-tab stand-down (bug-symbol-cross-tab-false-save-lapsed): the
    // two-tab face — the armed row still carries a FOREIGN owner-tab marker,
    // so the producer chain is parked on a LIVE peer page that consumes the
    // answer itself. The lane must stand down ENTIRELY (the same suppression
    // the same-page registry gives): no save_result, no save_lapsed, no
    // stash restore — a lapse row beside the peer's real application is the
    // false "effect not applied, no chooser available" record this bug filed.
    it.each([
        ['rolled', { ...FAILED_DETAIL }],
        ['dismissed', null],
    ])('producer parked on a LIVE peer page — %s: the lane stands down entirely (zero rows, stash untouched)', async (_label, detail) => {
        const promptId = `live-peer-${_label}`;
        seedReplay(promptId, { stashHolder: 'EvasiveFighter', stash: { ...GLAIVE_STASH }, ownerTab: 'tab-some-other-page' });

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId), detail && { ...detail, promptId });
        await flush();

        expect(addEntry).not.toHaveBeenCalled();
        expect(getRuntimeValue('campaign', 'lastAttack', CAMPAIGN)).toBeNull();
        expect(getRuntimeValue('EvasiveFighter', '_shieldBashBaseAttack', CAMPAIGN)).toMatchObject({ attackName: 'Glaive' });
    });

    // The filed bug's exact shape: a Symbol player-save prompt booked through
    // createSaveListener (suppressOutcomeLog — the symbol lane stamps its own
    // attributed verdict; attacker + source set) answered on a tab whose
    // registry is empty while the producer's SymbolTriggerModal is parked on
    // a live peer. Pre-fix this lane stamped the false save_lapsed beside the
    // peer's verdict + hp_change rows; post-fix it writes ZERO rows.
    it('Symbol cross-tab shape (suppressOutcomeLog + attacker): rolled answer writes ZERO rows while the producer modal is parked on a live peer', async () => {
        const promptId = 'symbol-cross-tab-1';
        seedReplay(promptId, { ownerTab: 'tab-the-gm-page' });

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId, {
            targetName: 'ElderPaladin',
            attackerName: 'DivinationWizard',
            saveType: 'CON',
            saveDc: 19,
            sourceName: 'DivinationWizard',
            suppressOutcomeLog: true,
        }), { promptId, targetName: 'ElderPaladin', success: true, roll: 19, total: 29, saveBonus: 10 });
        await flush();

        expect(addEntry).not.toHaveBeenCalled();
    });
});

// bug-save-lapsed-false-attribution-family: the modal family (issuePlayerSavePrompt)
// books into pendingSaveListenerPrompts but NEVER an armed pendingSavePrompts row,
// so the ownerTab stand-down cannot fire for it — its cross-tab liveness signal is
// the campaign-level listener-liveness book (registerLiveSaveListener stamps it at
// mount, the pagehide sweep strips it on death). Item 2: the createSaveListener
// family's own-page consumer-closed face must attribute honestly (no false reload).
describe('modal-family cross-tab stand-down + own-page attribution (bug-save-lapsed-false-attribution-family)', () => {
    // Item 1 stand-down: a FOREIGN live liveness stamp means a peer-tab modal
    // listener owns the prompt and will consume the answer — the consumerless
    // lane writes ZERO rows (pre-fix it stamped the false lapse pair).
    it('modal-family prompt with a FOREIGN live liveness stamp: the lane stands down (zero rows)', async () => {
        const promptId = 'modal-family-cross-tab-1';
        setRuntimeValue('campaign', 'pendingSaveListenerPrompts', [promptId], CAMPAIGN);
        setRuntimeValue('campaign', SAVE_LISTENER_LIVENESS_KEY, { [promptId]: 'tab-the-caster-page' }, CAMPAIGN);
        fetchSpy.mockClear();
        addEntry.mockClear();

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId), { ...FAILED_DETAIL, promptId });
        await flush();

        expect(addEntry).not.toHaveBeenCalled();
    });

    // Item 1 reload leg preserved: NO foreign stamp (the peer page closed and
    // its pagehide sweep stripped its marker) ⇒ the honest reload-worded lapse
    // pair still rides — the stand-down never swallows a genuine dead chain.
    it('modal-family prompt with NO liveness stamp (peer truly dead): the honest reload-worded lapse pair rides', async () => {
        const promptId = 'modal-family-reload-1';
        setRuntimeValue('campaign', 'pendingSaveListenerPrompts', [promptId], CAMPAIGN);
        fetchSpy.mockClear();
        addEntry.mockClear();

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId), { ...FAILED_DETAIL, promptId });
        await flush();

        const rows = addEntry.mock.calls.map(([, entry]) => entry);
        expect(rows.some(e => e.type === 'save_result')).toBe(true);
        const lapseRow = rows.find(e => e.automationType === 'save_lapsed');
        expect(lapseRow.description).toContain('was resolved after a page reload');
        expect(lapseRow.description).not.toContain('closed on this page');
    });

    // Item 2 — own-page consumer-closed attribution: the armed row carries
    // THIS page's live ownerTab marker and the registry is empty ⇒ the consumer
    // (e.g. the SymbolTriggerModal) was CLOSED on a live page, not lost to a
    // reload. The lapse copy must say so; the old reload-worded copy was a
    // false attribution here.
    it('own-page consumer closed (own live ownerTab marker + empty registry): the lapse copy claims NO reload', async () => {
        // createSaveListener arms the row with the REAL owner-tab token and
        // registers it; unregisterLiveSaveListener empties the registry (the
        // SymbolTriggerModal-close shape) WITHOUT touching the armed row — the
        // exact post-close state the false "page reload" attribution described.
        const { promptId } = createSaveListener(CAMPAIGN, {
            targetName: 'Goblin', attackerName: 'EvasiveFighter', saveType: 'STR', saveDc: 17, sourceName: 'Shield Bash',
        });
        unregisterLiveSaveListener(promptId);
        fetchSpy.mockClear();
        addEntry.mockClear();

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId), { ...FAILED_DETAIL, promptId });
        await flush();

        const rows = addEntry.mock.calls.map(([, entry]) => entry);
        const lapseRow = rows.find(e => e.automationType === 'save_lapsed');
        expect(lapseRow.description).toContain('was closed on this page');
        expect(lapseRow.description).toContain('without a reload');
        expect(lapseRow.description).not.toContain('after a page reload');
        expect(lapseRow.description).not.toContain('with the lost page');
        expect(lapseRow.reason).toContain('no reload');
    });
});

// The liveness signal itself (backlog 2026-11-18 NB): an owner-tab token
// rides the armed pendingSavePrompts row (arm-time write) and the owning page
// strips its markers on `pagehide` via a keepalive POST — the EVENT-DRIVEN
// seam that makes "producer dead" and "producer parked on a live peer"
// distinguishable cross-tab without any wall-clock wait. The same arm-time
// write persists the gateEffect linkage so a REPLAYED prompt keeps the
// address the lapsed-gate advisory needs.
describe('save-listener liveness marker — arm-time stamp + pagehide strip', () => {
    const SAVES_URL = `/api/campaigns/${CAMPAIGN}/pendingSavePrompts`;

    it('createSaveListener stamps its owner-tab token AND persists the gateEffect linkage onto the armed pendingSavePrompts row', () => {
        const gateEffect = { effect: 'forcecage', target: 'DustWisp', source: 'ElderPaladin' };
        const { promptId } = createSaveListener(CAMPAIGN, {
            targetName: 'DustWisp', saveType: 'CHA', saveDc: 19, sourceName: 'Forcecage (ElderPaladin)', gateEffect,
        });

        const posts = fetchSpy.mock.calls.filter(([u, opts]) => u === SAVES_URL && opts?.method === 'POST');
        const armedRow = JSON.parse(posts.at(-1)[1].body).value[promptId];
        expect(typeof armedRow.ownerTab).toBe('string');
        expect(armedRow.ownerTab.length).toBeGreaterThan(0);
        expect(armedRow.gateEffect).toEqual(gateEffect);
    });

    it('pagehide strips ONLY this page\'s markers via a keepalive POST (peer markers ride untouched)', () => {
        setRuntimeValue('campaign', 'pendingSavePrompts', {
            'peer-1': { promptId: 'peer-1', campaignName: CAMPAIGN, ownerTab: 'tab-some-other-page' },
        }, CAMPAIGN);
        const { promptId } = createSaveListener(CAMPAIGN, {
            targetName: 'Goblin', saveType: 'STR', saveDc: 17, sourceName: 'Shield Bash',
        });
        fetchSpy.mockClear();

        window.dispatchEvent(new Event('pagehide'));

        const strips = fetchSpy.mock.calls.filter(([u, opts]) => u === SAVES_URL && opts?.method === 'POST');
        expect(strips).toHaveLength(1);
        expect(strips[0][1].keepalive).toBe(true);
        const next = JSON.parse(strips[0][1].body).value;
        const strippedRow = next[promptId];
        expect(strippedRow).toBeTruthy();
        expect(strippedRow.ownerTab).toBeUndefined();
        expect(strippedRow.targetName).toBe('Goblin'); // prompt payload fields ride untouched
        expect(next['peer-1'].ownerTab).toBe('tab-some-other-page'); // foreign marker untouched
    });
});

// Lapsed-gate advisory (backlog 2026-12-01 run F): when a replayed escape-gate
// save is WON but the continuation that would have released the owning te row
// died with the page, the rescue lane stamps an informational `advisory:
// 'save_lapsed'` byte on that te row (server-first, survives reload) so the
// badge stops misreading as "awaiting adjudication". Census laws here: the
// rolled-SUCCESS branch stamps the row AND still writes exactly one
// save_result + one save_lapsed log row (unchanged); the failed-save branch
// (effect correctly continues), the un-rolled Dismiss, lanes without a
// gateEffect linkage, and live same-page chains stamp NOTHING.
describe('resolveConsumerlessSavePrompt — lapsed-gate advisory on the owning te row', () => {
    const GATE_DETAIL = { promptId: 'unused', success: true, roll: 16, total: 20, saveBonus: 4 };
    const GATE_PROMPT_EXTRA = {
        targetName: 'DustWisp',
        attackerName: null,
        saveType: 'CHA',
        saveDc: 19,
        sourceName: 'Forcecage (ElderPaladin)',
        gateEffect: { effect: 'forcecage', target: 'DustWisp', source: 'ElderPaladin' },
    };

    function gateCage(overrides = {}) {
        return { target: 'DustWisp', effect: 'forcecage', source: 'ElderPaladin', dc: 19, saveAbility: 'CHA', duration: 'concentration', concentration: true, ...overrides };
    }

    function seedGate(ownTe) {
        setRuntimeValue('campaign', 'targetEffects', ownTe ? [ownTe, { target: 'Goblin', effect: 'forcecage', source: 'ElderPaladin', dc: 19 }] : [], CAMPAIGN);
        fetchSpy.mockClear();
        addEntry.mockClear();
    }

    const tePosts = () => fetchSpy.mock.calls.filter(([u, opts]) => String(u).endsWith('/targetEffects') && opts?.method === 'POST');

    it('rolled SUCCESS on a linked gate te row: stamps advisory save_lapsed on the owning row, foreign rows byte-untouched, log census unchanged (one save_result + one save_lapsed)', async () => {
        const promptId = 'gate-1';
        seedReplay(promptId);
        const own = gateCage();
        seedGate(own);

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId, GATE_PROMPT_EXTRA), { ...GATE_DETAIL, promptId });
        await flush();

        const stored = getRuntimeValue('campaign', 'targetEffects', CAMPAIGN);
        expect(stored[0]).toEqual({ ...own, advisory: 'save_lapsed' });
        expect(stored[1]).toEqual({ target: 'Goblin', effect: 'forcecage', source: 'ElderPaladin', dc: 19 });
        expect(tePosts()).toHaveLength(1);
        expect(JSON.parse(tePosts()[0][1].body).value[0].advisory).toBe('save_lapsed');

        const rows = addEntry.mock.calls.map(([, entry]) => entry);
        expect(rows.filter(e => e.type === 'save_result')).toHaveLength(1);
        expect(rows.filter(e => e.automationType === 'save_lapsed')).toHaveLength(1);
    });

    it.each([
        { label: 'rolled FAIL on a linked gate (save lost — the effect correctly continues)', promptExtra: GATE_PROMPT_EXTRA, detail: { ...GATE_DETAIL, success: false, roll: 3, total: 2 } },
        { label: 'un-rolled Dismiss (null detail — still awaiting adjudication)', promptExtra: GATE_PROMPT_EXTRA, detail: null },
        { label: 'rolled SUCCESS with no gateEffect linkage (a non-gate lane)', promptExtra: null, detail: GATE_DETAIL },
    ])('$label: the owning te row stays byte-untouched, no write', async ({ promptExtra, detail }) => {
        const promptId = 'gate-neg';
        seedReplay(promptId);
        const own = gateCage();
        seedGate(own);

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId, promptExtra || {}), detail && { ...detail, promptId });
        await flush();

        expect(getRuntimeValue('campaign', 'targetEffects', CAMPAIGN)[0]).toEqual(own);
        expect(tePosts()).toHaveLength(0);
    });

    it('the owning te row is already gone (peer resuming its chain released it): no write, the advisory never resurrects a row', async () => {
        const promptId = 'gate-4';
        seedReplay(promptId);
        seedGate(null);

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId, GATE_PROMPT_EXTRA), { ...GATE_DETAIL, promptId });
        await flush();

        expect(tePosts()).toHaveLength(0);
        // the honest lapse pair still rides (log census unchanged)
        const rows = addEntry.mock.calls.map(([, entry]) => entry);
        expect(rows.filter(e => e.type === 'save_result')).toHaveLength(1);
        expect(rows.filter(e => e.automationType === 'save_lapsed')).toHaveLength(1);
    });

    it('idempotent: an already-stamped row re-resolved writes nothing new', async () => {
        const promptId = 'gate-6';
        seedReplay(promptId);
        seedGate(gateCage({ advisory: 'save_lapsed' }));

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId, GATE_PROMPT_EXTRA), { ...GATE_DETAIL, promptId });
        await flush();

        expect(tePosts()).toHaveLength(0);
    });

    // The live-chain suppression lock for the WHOLE FILE, pinned once on the
    // richest prompt shape (gate-linked + attacker + stash): the registry
    // early-return precedes every rescue-lane write — rows, advisory and
    // stash restore alike.
    it('a LIVE same-page createSaveListener chain suppresses the lane entirely — no rows, no advisory, stash untouched', async () => {
        const { promptId } = createSaveListener(CAMPAIGN, {
            targetName: 'DustWisp', attackerName: 'EvasiveFighter', saveType: 'CHA', saveDc: 19, sourceName: 'Forcecage (ElderPaladin)',
            resolveOnDismiss: true, gateEffect: { effect: 'forcecage', target: 'DustWisp', source: 'ElderPaladin' },
        });
        seedReplay(promptId, { stashHolder: 'EvasiveFighter', stash: { ...GLAIVE_STASH } });
        const own = gateCage();
        seedGate(own);

        resolveConsumerlessSavePrompt(CAMPAIGN, replayedPrompt(promptId, GATE_PROMPT_EXTRA), { ...GATE_DETAIL, promptId });
        await flush();

        expect(addEntry).not.toHaveBeenCalled();
        expect(getRuntimeValue('campaign', 'targetEffects', CAMPAIGN)[0]).toEqual(own);
        expect(tePosts()).toHaveLength(0);
        expect(getRuntimeValue('campaign', 'lastAttack', CAMPAIGN)).toBeNull();
        expect(getRuntimeValue('EvasiveFighter', '_shieldBashBaseAttack', CAMPAIGN)).toMatchObject({ attackName: 'Glaive' });
    });
});
