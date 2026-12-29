// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 08:07:52
// SP-107 Sleep spell face (BASE lane) of the DUAL-FACE sleepService. Per the
// #1414 split recorded in the breath twin's header
// (sleepService.staged-breath.test.js), THIS lane owns: triggerSleep,
// isSleepImmune, spell defaults (WIS/concentration, the concentrate-true
// staging + already-concentrating skip, the handled:false turn-end matrix —
// plain no-te / already-unconscious / array-target sheds + the sourceless
// refusal, skipSync honour, saveType coercion defaults, wake array-target
// addressing + the wake log catch). The breath twin owns the CON ladder walk,
// DC 18/21 disk rows, the >= tie, takeover legs, the sparse-fallback leak, the
// PC prompt envelope, damage-0/wake-reason bytes, and the strict-lowercase
// stage gate — NOT re-grown here. SleepShakeModal.test.jsx (real-lane e2e)
// owns the "shaken awake" direct-wake door. Coordination cites inline, both
// ways. Live caller evidence (#1370/82): triggerSleep ← SleepModal.jsx
// (mapName null, characters forwarded); isSleepImmune ← sleepHandler.js (sole
// consumer, alive); stageSleepTargets ← sleepHandler.js 4-arg — the
// concentrate:true default is the LIVE spell shape; applySleepTurnEnd ←
// navigationHandlers.js WITHOUT options → skipSync false there (audited in the
// breath lane); the skipSync:true capability itself has no production caller
// yet — pinned here as the SSE-echo reservation. HP-pool RAW (5e text:
// ascending-HP aggregate pool): NOT implemented in this service — grep-clean;
// selection census lives in sleepHandler's lane. Immunity classification read
// PROGRAMMATICALLY from both ruleset disks — invented nothing: the 2024 Sleep
// text laws the exhaustion check ("Immunity to the Exhaustion condition
// automatically succeed[s]") and the no-sleep clause the Trance check
// implements ("Creatures that don't sleep, such as elves"); the registry's
// own sleep_staged description matches the service ("elves, undead,
// constructs, and Exhaustion-immune creatures automatically succeed"). The
// 5e-2014 charm clause ("Undead and creatures immune to being charmed aren't
// affected") IS service-law per owner ruling W12(a) (test-maintain-gated.md
// SESSION 25 Wave 12, :161) — isSleepImmune branches on the creature's rules
// field: 5e-context targets (the Fey Spirit rows; monsters are 5e-shared) are
// charm-gated on the canonical condition_immunities key; the 2024 face is
// UNCHANGED (the 2024 text carries no charm clause).
// Strictly turn-based: no wall-clock in this service — seams only
// (#1285/1332/1405), grep-canary below.
//
// Re-maintain 2026-12-25 (test-maintain pass): trimmed. Dropped the
// sleepStageSpec demotion pin — the spell-face WIS default is already
// byte-pinned by the staging test's spellTe(), the default==explicit
// identity leg was tautological, and the garbage→WIS leg it exercised is a
// silent value-fallback reported to the orchestrator as a no-fallbacks
// charter-A candidate (sleepService.js saveTypeAbbr), not enshrined here.
// Dropped triggerSleep's golden undefined-playerStats TypeError leg (pins
// JS unguarded-deref semantics + an engine message string; a future loud
// guard would fail it on improvement). Removed three pins already enforced
// by stronger neighbors: the hasTranceTrait identity calls-census (the
// identity mock already fails the behavioral assertion), the te
// Object.keys census (toEqual against spellTe() fails on any extra/missing
// key), and two redundant forwarder position re-checks.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/storage.js', () => ({
    default: { set: vi.fn() },
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(),
}));

vi.mock('../effects/tranceRules.js', () => ({
    hasTranceTrait: vi.fn(() => false),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

vi.mock('../effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

import storage from '../../ui/storage.js';
import {
    triggerSleep,
    isSleepImmune,
    stageSleepTargets,
    applySleepTurnEnd,
    wakeSleepOnDamage,
    SLEEP_TE_EFFECT,
} from './sleepService.js';
import { executeHandler } from '../../automation/index.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { addConcentration } from '../../combat/concentration/concentrationService.js';
import { addEntry } from '../../ui/logService.js';
import { getMonsterData } from '../../npcs/monsterUtils.js';
import { hasTranceTrait } from '../effects/tranceRules.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { addExpiration } from '../effects/expirationQueue.js';

// ── Disk canon, programmatic, both rulesets (canary-tested in lane below) ───
const rosterOf = (p) => {
    const j = JSON.parse(readFileSync(p, 'utf8'));
    return Array.isArray(j) ? j : (j.spells || j.monsters || Object.values(j));
};
const diskMonsters = rosterOf('public/data/monsters.json');
const sleep2024 = rosterOf('public/data/2024/spells.json').find(s => s.name === 'Sleep');
const sleep5eText = rosterOf('public/data/spells.json').find(s => s.name === 'Sleep').description.join(' ');
const monsterRow = (name) => diskMonsters.find(m => m.name === name) || null;
const ciHas = (row, cond) => ((row?.condition_immunities || []).map(s => String(s).toLowerCase()).includes(cond));

// Strictly turn-based: no wall-clock in this service — seams only (#1285/1332/1405).
const src = readFileSync('src/services/rules/features/sleepService.js', 'utf8');
expect(src).not.toMatch(/Date\.now\(|setTimeout\(|setInterval\(/);

const campaignName = 'test-campaign';
const CASTER = 'Wizard';
const T1 = 'Thug 1';
const T2 = 'Bandit 2';
const PC = 'ElfWizard';
const DC = 16; // this lane's spell DC — distinct from the breath twin's 18/21

const SPI = { saveDc: DC, modifier: 3, spellCastingAbility: 'Intelligence', toHit: 8 };
const PS_FULL = { name: CASTER, spellAbilities: SPI, proficiency: 2 };
const CHARS = [{ name: PC, computedStats: { name: PC } }];

function spellTe(overrides = {}) {
    return {
        target: T1,
        effect: SLEEP_TE_EFFECT,
        source: CASTER,
        condition: 'incapacitated',
        stage: 'incapacitated',
        dc: DC,
        saveType: 'WIS',
        duration: 'concentration',
        label: 'Sleep',
        logLabel: 'Sleep spell',
        unconsciousMinutes: 1,
        until: 'combat',
        ...overrides,
    };
}

// Bystander from the OTHER producer on the SAME te key (registry fronts both
// by design, discriminator saveType+duration #1378). Fixed fixture — the
// breath twin's disk-driven breathTe mirror is theirs, not re-derived here.
const BREATH_BST = {
    target: T1,
    effect: SLEEP_TE_EFFECT,
    source: 'Adult Brass Dragon 1',
    condition: 'incapacitated',
    stage: 'incapacitated',
    dc: 18,
    saveType: 'CON',
    duration: 'staged_until_repeat_save',
    label: 'Sleep Breath',
    logLabel: 'Sleep Breath',
    unconsciousMinutes: 10,
    until: 'combat',
};
const HEX = { target: T2, effect: 'hex', source: 'Someone' };

// ── Strict argument-keyed STATEFUL runtime store fake (#1372/84/93/1400) ───
let store, cs, writes, reads, logs, expirations, rolls, consulted, executeCalls, storageCalls, consoleSpy;

const jclone = (v) => JSON.parse(JSON.stringify(v));

function assertScope(owner, key, campaign, op) {
    if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on ${op}`);
    const ok = owner === 'campaign' ? key === 'targetEffects' : key === 'activeConditions';
    if (!ok) throw new Error(`[test-fake] unexpected ${op} ${owner}.${key} (no concentration/damage reads in this lane)`);
}

beforeEach(() => {
    vi.resetAllMocks(); // explicit re-seed below (#1312)
    store = { campaign: { targetEffects: [] } };
    cs = { creatures: [] };
    writes = [];
    reads = [];
    logs = [];
    expirations = [];
    rolls = [];
    consulted = [];
    executeCalls = [];
    storageCalls = [];

    getRuntimeValue.mockImplementation((owner, key, campaign) => {
        assertScope(owner, key, campaign, 'read');
        reads.push([owner, key]);
        const bucket = store[owner];
        return bucket && bucket[key] !== undefined ? jclone(bucket[key]) : null;
    });
    setRuntimeValue.mockImplementation((owner, key, value, campaign, skipSync) => {
        assertScope(owner, key, campaign, 'write');
        if (!Array.isArray(value)) throw new Error(`[test-fake] write ${owner}.${key} must be an array, got ${typeof value}`);
        if (!store[owner]) store[owner] = {};
        store[owner][key] = jclone(value);
        writes.push({ owner, key, value: jclone(value), skipSync });
        return Promise.resolve();
    });
    // Drain-to-evict: the last-row drain DELETEs the key — the store mirror
    // faithfully loses the bucket (reads answer null; consumers guard with a
    // falsy fallback); the mutation census records the evict as an empty entry.
    deleteRuntimeKey.mockImplementation((owner, key, campaign) => {
        assertScope(owner, key, campaign, 'delete');
        if (store[owner]) delete store[owner][key];
        writes.push({ owner, key, value: [], skipSync: false });
        return Promise.resolve();
    });
    addEntry.mockImplementation((campaign, entry) => {
        if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on addEntry`);
        logs.push(jclone(entry));
        return Promise.resolve();
    });
    getCombatSummary.mockImplementation((campaign) => {
        if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on getCombatSummary`);
        return cs;
    });
    // monsters.json consults are recorded against the REAL disk rows — any
    // unrecorded path is a test bug (no silent undefined branch). The lookup
    // is FAITHFUL to monsterUtils.getMonsterData: strip a trailing instance
    // number, match case-insensitively — an exact-match fake would silently
    // answer the unknown-row path for every "Thug 1"-shaped consult.
    getMonsterData.mockImplementation((name) => {
        consulted.push(name);
        const base = String(name ?? '').replace(/\s+\d+$/, '');
        return Promise.resolve(diskMonsters.find(m => m.name.toLowerCase() === base.toLowerCase()) || null);
    });
    addConcentration.mockImplementation((summary) => {
        if (summary !== cs) throw new Error('[test-fake] addConcentration must receive the getCombatSummary object');
    });
    storage.set.mockImplementation((key, value, campaign) => {
        if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on storage.set`);
        storageCalls.push([key, value]);
    });
    // The BASE lane never prompts a player — the breath twin owns the PC leg.
    // An unexpected prompt THROWS instead of hanging.
    createSaveListener.mockImplementation(() => {
        throw new Error('[test-fake] unexpected save prompt — the PC-prompt face lives in the breath twin');
    });
    // Raw reference (NOT jclone): the escalation clock rides a raw-arg
    // capture, so a missing until:'combat' byte can never slip through.
    addExpiration.mockImplementation((entry) => { expirations.push(entry); });
    executeHandler.mockImplementation((action, playerStats, campaign, mapName, characters) => {
        if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on executeHandler`);
        executeCalls.push([action, playerStats, campaign, mapName, characters]);
        return Promise.resolve({ type: 'popup' });
    });
    hasTranceTrait.mockImplementation(() => false);
    // Fixed-natural d20 queue; an unstubbed roll is a test bug — THROW (#1380).
    vi.spyOn(Math, 'random').mockImplementation(() => {
        if (!rolls.length) throw new Error('[test-fake] unstubbed d20 roll — seed dice(n) first');
        return (rolls.shift() - 1) / 20;
    });
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks(); // release Math.random + console spies
});

const dice = (...naturals) => rolls.push(...naturals);
const tuples = (from = 0) => writes.slice(from).map(w => [w.owner, w.key, w.value, w.skipSync]);

describe('sleepService — SP-107 Sleep spell face (base lane)', () => {
    it('triggerSleep is a pure forwarder: builds the byte-exact action envelope across the full saveDc/slot coercion spectrum (metaCtx.spellSaveDc wins; then spellAbilities.saveDc — the retired 8+proficiency fallback is DEAD, a DC-less row refuses loudly in the guard-rail test; spellSlotLevel metaCtx-then-spell precedence; live-SleepModal mapName-null + characters forward), broadcasts, writes nothing, logs nothing', async () => {
        const spell = { index: 'sleep', name: 'Sleep', level: 1, school: 'Enchantment' };

        // A — LIVE SleepModal.jsx shape (mapName null, characters identity,
        // selectedTargets ride the metaCtx spread untouched).
        const ctxA = { spellSaveDc: 19, selectedTargets: [T1] };
        await expect(triggerSleep({ spell, metaCtx: ctxA, playerStats: PS_FULL, campaignName, mapName: null, characters: CHARS })).resolves.toEqual({ type: 'popup' });

        // B — empty metaCtx → spellAbilities.saveDc 16; slot from spell.level.
        await triggerSleep({ spell, metaCtx: {}, playerStats: PS_FULL, campaignName, mapName: 'm', characters: undefined });

        // D — slot precedence + input purity: injected spellSaveDc lands on the
        // COPY; the caller's ctx is never mutated (#1395).
        const ctxD = { slotLevel: 5 };
        await triggerSleep({ spell, metaCtx: ctxD, playerStats: PS_FULL, campaignName, mapName: 'm' });

        // E — :0-swallow both sides (#1345): slotLevel 0 is eaten by the `||`
        // in the slot IIFE (spell.level survives) while spellSaveDc 0 is
        // PRESERVED by the ==null guard in triggerSleep — zero is a legitimate
        // DC, zero is not a slot.
        await triggerSleep({ spell, metaCtx: { spellSaveDc: 0, slotLevel: 0 }, playerStats: PS_FULL, campaignName, mapName: 'm' });

        // E2 — both-zero: slotLevel 0 || no spell.level → undefined written.
        await triggerSleep({ spell: { name: 'Sleep' }, metaCtx: { slotLevel: 0 }, playerStats: PS_FULL, campaignName, mapName: 'm' });

        // F — metaCtx.slotLevel 3 over spell.level 1.
        await triggerSleep({ spell, metaCtx: { slotLevel: 3 }, playerStats: PS_FULL, campaignName, mapName: 'm' });

        const envs = executeCalls.map(([a]) => ({
            name: a.name, saveDc: a.automation.saveDc, saveType: a.automation.saveType,
            slot: a.spellSlotLevel, meta: a.metaCtx,
        }));
        expect(envs).toEqual([
            { name: 'Sleep', saveDc: 19, saveType: 'WIS', slot: 1, meta: { spellSaveDc: 19, selectedTargets: [T1] } },
            { name: 'Sleep', saveDc: 16, saveType: 'WIS', slot: 1, meta: { spellSaveDc: 16 } },
            { name: 'Sleep', saveDc: 16, saveType: 'WIS', slot: 5, meta: { slotLevel: 5, spellSaveDc: 16 } },
            { name: 'Sleep', saveDc: 0, saveType: 'WIS', slot: 1, meta: { spellSaveDc: 0, slotLevel: 0 } },
            { name: 'Sleep', saveDc: 16, saveType: 'WIS', slot: undefined, meta: { spellSaveDc: 16, slotLevel: 0 } },
            { name: 'Sleep', saveDc: 16, saveType: 'WIS', slot: 3, meta: { slotLevel: 3, spellSaveDc: 16 } },
        ]);
        expect(Object.keys(executeCalls[0][0])).toEqual(['name', 'automation', 'spell', 'metaCtx', 'spellSlotLevel']);
        expect(executeCalls[0][0].spell).toBe(spell); // identity forwarded, never cloned
        expect(executeCalls[0][0].metaCtx).not.toBe(ctxA); // spread makes a fresh envelope
        expect(ctxA).toEqual({ spellSaveDc: 19, selectedTargets: [T1] }); // caller ctx pure
        expect(executeCalls.map(c => [c[1], c[2], c[3], c[4]])).toEqual([
            [PS_FULL, campaignName, null, CHARS],
            [PS_FULL, campaignName, 'm', undefined],
            [PS_FULL, campaignName, 'm', undefined],
            [PS_FULL, campaignName, 'm', undefined],
            [PS_FULL, campaignName, 'm', undefined],
            [PS_FULL, campaignName, 'm', undefined],
        ]);
        expect(writes).toHaveLength(0); // forwarder: zero production store writes (#1357 class)
        expect(logs).toHaveLength(0);
        expect(consoleSpy).not.toHaveBeenCalled();
    });

    it('triggerSleep guard rails throw with exact console bytes before any dispatch (no DC face — the retired 8+proficiency fabrication REFUSED on every corrupt shape, slot missing BOTH sides) (#1360); a rejecting handler swallows to null with the exact-prefix identical Error (#1385)', async () => {
        const spell = { name: 'Sleep', level: 1 };

        // Class A (gated item 2 — spell-save-DC formula family): the retired
        // `8 + proficiency` tail DROPPED the spellcasting-ability modifier and
        // fabricated a lower DC on a DC-less row (proficiency 2 → DC 10, silently).
        // The builder caches spellAbilities.saveDc for EVERY spellcaster, so
        // absence is corrupt-only — every corrupt shape now refuses LOUDLY and
        // proficiency presence is IRRELEVANT (the old shape threw only when
        // proficiency was ALSO absent; the fabrication fired whenever it was).
        const corruptRows = [
            { label: 'no spellAbilities, no proficiency', stats: { name: CASTER } },
            { label: 'no spellAbilities, proficiency 2 (the old tail fabricated 10)', stats: { name: CASTER, proficiency: 2 } },
            { label: 'empty spellAbilities container, proficiency 2', stats: { name: CASTER, spellAbilities: {}, proficiency: 2 } },
            { label: 'null spellAbilities, proficiency 3', stats: { name: CASTER, spellAbilities: null, proficiency: 3 } },
        ];
        for (const { label, stats } of corruptRows) {
            await expect(triggerSleep({ spell, metaCtx: {}, playerStats: stats, campaignName, mapName: 'm' }), label)
                .rejects.toThrow('spell save DC is required for sleep spell');
        }
        expect(executeCalls).toHaveLength(0); // refusal lands BEFORE any dispatch
        expect(consoleSpy.mock.calls).toEqual(corruptRows.map(() => [
            '[sleepService] triggerSleep: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):',
            CASTER,
        ]));

        consoleSpy.mockClear();
        await expect(triggerSleep({ spell: { name: 'Sleep' }, metaCtx: {}, playerStats: PS_FULL, campaignName, mapName: 'm' }))
            .rejects.toThrow('slot level is required for sleep spell');
        expect(consoleSpy.mock.calls).toEqual([['[sleepService] triggerSleep: slot level is missing (metaCtx.slotLevel and spell.level)']]);

        consoleSpy.mockClear();
        const boom = new Error('log-boom');
        executeHandler.mockRejectedValueOnce(boom);
        await expect(triggerSleep({ spell, metaCtx: {}, playerStats: PS_FULL, campaignName, mapName: 'm' })).resolves.toBeNull();
        expect(consoleSpy.mock.calls).toEqual([['[sleepService] Failed to execute Sleep handler:', boom]]);
        expect(consoleSpy.mock.calls[0][1]).toBe(boom); // identical instance, not re-wrapped
        expect(writes).toHaveLength(0);
    });

    it('isSleepImmune consults NOTHING that a short-circuit can answer: disk-driven type gate (real mixed-case rows Zombie "Undead"/Dracolich "undead"/Iron Golem "Construct" — the TYPE gate implements the 5e text), cs-level Exhaustion/Magical-Sleep immunity pre-gate, exact-match monsterType (the real "Humanoid" Bard row is NOT gated), the exhaustion oracle answered from disk on the canonical condition_immunities key (no-legacy sweep 2026-11-16 retired the mixed-`immunities` fallback), and the 5e charm clause (owner ruling W12(a)) gating the charmed-only Fey Spirit rows on that same canonical key', async () => {
        // Disk canaries — invented nothing (#1362). The 2024 text laws the
        // exhaustion check and the no-sleep clause the Trance check
        // implements; the 5e-2014 charm clause is service-law per owner
        // ruling W12(a) (test-maintain-gated.md :161) — rules-field branch.
        const zombieRow = monsterRow('Zombie');
        expect(zombieRow.type).toBe('Undead');
        expect(zombieRow.condition_immunities).toContain('Exhaustion');
        expect(monsterRow('Iron Golem').type).toBe('Construct');
        expect(monsterRow('Adult Blue Dracolich').type).toBe('undead');
        expect(ciHas(monsterRow('Adult Blue Dracolich'), 'exhaustion')).toBe(true);
        expect(monsterRow('Thug').type).toBe('humanoid');
        expect(ciHas(monsterRow('Thug'), 'exhaustion')).toBe(false);
        expect(sleep5eText).toContain('Undead and creatures immune to being charmed');
        const sleep2024Text = sleep2024.description.join(' ');
        expect(sleep2024Text).toContain('Immunity to the Exhaustion condition');
        expect(sleep2024Text).toContain("Creatures that don't sleep, such as elves");
        // The 5e charm clause, pinned at the row level (W12(a)): the Fey
        // Spirit rows are charmed-immune with NO exhaustion immunity (the
        // sweep made their mixed `immunities: ["charmed"]` visible on the
        // canonical key) — the 5e context (monsters carry no rules field →
        // the absent-field '5e' default) gates them; the 2024 text (no charm
        // clause) does not. The behavioral answer rides the consult leg below.
        const feySpirit = monsterRow('Fey Spirit');
        expect(ciHas(feySpirit, 'charmed')).toBe(true);
        expect(ciHas(feySpirit, 'exhaustion')).toBe(false);

        expect(await isSleepImmune(campaignName, { name: 'Zombie 1', type: 'npc', monsterType: monsterRow('Zombie').type })).toBe(true);
        expect(await isSleepImmune(campaignName, { name: 'Adult Blue Dracolich 1', type: 'npc', monsterType: monsterRow('Adult Blue Dracolich').type })).toBe(true);
        expect(await isSleepImmune(campaignName, { name: 'Iron Golem 1', type: 'npc', monsterType: monsterRow('Iron Golem').type })).toBe(true);
        expect(await isSleepImmune(campaignName, { name: 'Custom Bot', type: 'npc', monsterType: 'CONSTRUCT' })).toBe(true); // lower() gate
        expect(await isSleepImmune(campaignName, { name: 'Guard', type: 'npc', immunities: ['Exhaustion'] })).toBe(true); // cs pre-gate, capital matches
        expect(await isSleepImmune(campaignName, { name: 'Guard', type: 'npc', immunities: ['Magical Sleep'] })).toBe(true);
        expect(consulted).toEqual([]); // six rows short-circuit before any lookup

        // Exact-match gate: real disk type "Humanoid" (the Bard row — normalized
        // from "humanoid (any race)" 2026-12-11 per dnd-tools QA
        // bug-monster-type-filter-vocabulary) is NOT in ['undead','construct']
        // → falls through to the consult.
        expect(monsterRow('Bard').type).toBe('Humanoid');
        expect(await isSleepImmune(campaignName, { name: 'Bard', type: 'npc', monsterType: 'Humanoid' })).toBe(ciHas(monsterRow('Bard'), 'exhaustion'));

        // Consult path answers from disk: exhaustion-immune true; 'Thug 1'
        // strips to the REAL Thug row under the faithful fake (exhaustion
        // oracle false — distinct from the unknown-name null row); a charmed-
        // only Fey Spirit TRUE — the 5e charm clause is service-law (W12(a);
        // monster rows carry no rules field → the absent-field '5e' default
        // gates them on the canonical condition_immunities key).
        expect(await isSleepImmune(campaignName, { name: 'Fey Spirit 1', type: 'npc' })).toBe(true);
        expect(await isSleepImmune(campaignName, { name: 'Adult Blue Dracolich', type: 'npc' })).toBe(true);
        expect(await isSleepImmune(campaignName, { name: 'Thug 1', type: 'npc' })).toBe(false);
        expect(await isSleepImmune(campaignName, { name: 'Not A Monster', type: 'npc' })).toBe(false);

        // Canonical single-shape: the sweep split Zombie's mixed `immunities`
        // into damage_immunities + condition_immunities (canopy above), so the
        // exhaustion oracle answers from condition_immunities for every row.
        expect(await isSleepImmune(campaignName, { name: 'Zombie', type: 'npc' })).toBe(true);
        expect(await isSleepImmune(campaignName, null)).toBe(false);
        expect(consulted).toEqual(['Bard', 'Fey Spirit 1', 'Adult Blue Dracolich', 'Thug 1', 'Not A Monster', 'Zombie']);
        expect(reads).toHaveLength(0); // immunity gate is pure cs + disk, store-inert
    });

    it('isSleepImmune player face: Trance trait rides the EXACT computedStats identity into hasTranceTrait; computedStats/character-fallback immunities match case-insensitively; the 5e charm clause (W12(a)) gates charm-immune characters on the roster rules field — explicit 5e AND the absent-field default honor it, 2024 skips it (2024 behavior UNCHANGED); plain players and characters-list misses fall through false without ever consulting monsters.json (players never hit the bestiary lane)', async () => {
        const tranceStats = { name: PC, race: { traits: [{ name: 'Trance' }] } };
        hasTranceTrait.mockImplementation((stats) => stats === tranceStats); // identity-gated: any other arg answers false
        expect(await isSleepImmune(campaignName, { name: PC, type: 'player', immunities: [] }, [{ name: PC, computedStats: tranceStats }])).toBe(true);

        hasTranceTrait.mockImplementation(() => false);
        expect(await isSleepImmune(campaignName, { name: PC, type: 'player', immunities: [] }, [{ name: PC, computedStats: { immunities: ['Magical Sleep'] } }])).toBe(true);
        expect(await isSleepImmune(campaignName, { name: 'Hill', type: 'player', immunities: [] }, [{ name: 'Hill', immunities: ['exhaustion'] }])).toBe(true); // computedStats-less fallback identity

        // 5e charm clause (W12(a)): the character's OWN rules field decides —
        // explicit '5e' + charmed immunity → immune; ABSENT rules → the '5e'
        // default (rulesFactory.js:27 idiom) + mixed-case 'Charmed' → immune.
        expect(await isSleepImmune(campaignName, { name: PC, type: 'player', immunities: [] }, [{ name: PC, rules: '5e', computedStats: { immunities: ['charmed'] } }])).toBe(true);
        expect(await isSleepImmune(campaignName, { name: PC, type: 'player', immunities: [] }, [{ name: PC, computedStats: { immunities: ['Charmed'] } }])).toBe(true);
        // '2024' skips the clause — the 2024 Sleep text carries NO charm
        // clause, so a 2024 charmed-immune character still saves (the 2024
        // gate behavior is UNCHANGED where it already lawed its gates).
        expect(await isSleepImmune(campaignName, { name: PC, type: 'player', immunities: [] }, [{ name: PC, rules: '2024', computedStats: { immunities: ['charmed'] } }])).toBe(false);

        expect(await isSleepImmune(campaignName, { name: PC, type: 'player', immunities: [] }, CHARS)).toBe(false);
        expect(await isSleepImmune(campaignName, { name: 'Ghost', type: 'player', immunities: [] }, [])).toBe(false); // name miss → not found → false
        expect(consulted).toEqual([]); // the player branch returns before getMonsterData
    });

    it('stageSleepTargets with NO options (live sleepHandler.js shape) writes the byte-exact SPELL te disk-canonical to the 2024 row (WIS + concentration-derived duration, owner-law spell-face default: authored 1 minute + until:combat marker — the escalation counts it at 1 round = 6 seconds, never a laundered constant) per target in order, appends Incapacitated without clobbering pre-existing conditions, registers caster concentration at the real DC, and its single te write is the 4-arg broadcast (#1341)', async () => {
        // 2024 disk canaries: concentration:true, dc WIS — the shape service defaults mirror.
        expect(sleep2024.level).toBe(1);
        expect(sleep2024.school).toBe('Enchantment');
        expect(sleep2024.concentration).toBe(true);
        expect(sleep2024.duration).toBe('Concentration, up to 1 minute');
        expect(sleep2024.dc.dc_type).toBe('WIS');
        expect(sleep2024.automation.type).toBe('sleep');

        cs.creatures = [{ name: CASTER, type: 'player', concentration: null }]; // fresh caster, nothing concentrating
        store.campaign.targetEffects = [HEX]; // bystander ladder on T2 survives untouched
        store[T2] = { activeConditions: ['poisoned'] }; // survives the append
        const staged = await stageSleepTargets(campaignName, CASTER, [T1, T2], DC);

        expect(staged).toEqual([T1, T2]);
        expect(store[T1].activeConditions).toEqual(['incapacitated']);
        expect(store[T2].activeConditions).toEqual(['poisoned', 'incapacitated']);
        expect(store.campaign.targetEffects).toEqual([HEX, spellTe(), spellTe({ target: T2 })]);
        // (toEqual against spellTe() fails on ANY extra/missing key — the te's
        // byte-exact key set is pinned by that deep-equality, no key census.)
        expect(tuples()).toEqual([
            [T1, 'activeConditions', ['incapacitated'], false], // the staging applyCondition call passes explicit false
            [T2, 'activeConditions', ['poisoned', 'incapacitated'], false],
            ['campaign', 'targetEffects', [HEX, spellTe(), spellTe({ target: T2 })], undefined], // 4-arg → broadcasts
        ]);
        expect(reads).toEqual([
            ['campaign', 'targetEffects'],
            [T1, 'activeConditions'],
            [T2, 'activeConditions'],
        ]);
        expect(getCombatSummary).toHaveBeenCalledTimes(1);
        expect(getCombatSummary).toHaveBeenCalledWith(campaignName);
        expect(addConcentration).toHaveBeenCalledTimes(1);
        expect(addConcentration).toHaveBeenCalledWith(cs, CASTER, 'Sleep', DC); // same-object identity enforced by the fake
        expect(addConcentration.mock.calls[0][0]).toBe(cs);
        expect(storageCalls).toEqual([['combatSummary', cs]]);
        expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, campaignName);
        expect(storage.set.mock.calls[0][1]).toBe(cs);
        expect(expirations).toHaveLength(0); // clocks register only at the escalation seam (breath lane pins both)
        expect(logs).toHaveLength(0); // staging itself is silent
        expect(consoleSpy).not.toHaveBeenCalled();
    });

    it('concentration block is name-keyed on the literal "Sleep" only: already-concentrating-on-Sleep skips addConcentration + storage.set entirely (te write still commits — fix#343 flips the #1295 takeover: a same-target BREATH te from ANOTHER source now COEXISTS, the spell APPENDS its own ladder instead of clobbering the dragon ladder); concentrating on anything else still registers; a cs without the caster is inert', async () => {
        store.campaign.targetEffects = [BREATH_BST, HEX];
        store[T2] = { activeConditions: ['slowed'] };
        cs.creatures = [{ name: CASTER, concentration: { spell: 'Sleep', dc: DC } }];

        const staged = await stageSleepTargets(campaignName, CASTER, [T1, T2], DC);

        expect(staged).toEqual([T1, T2]);
        // fix#343: BREATH_BST (source 'Adult Brass Dragon 1') survives the spell
        // staging untouched — identity is target+effect+source (registry law:
        // registerTargetEffect dedups target+effect+source), two ladders ride
        // the same key.
        expect(store.campaign.targetEffects).toEqual([BREATH_BST, HEX, spellTe(), spellTe({ target: T2 })]); // append; saveType/duration stay the per-ladder faces (#1378)
        expect(addConcentration).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(tuples()).toEqual([
            [T1, 'activeConditions', ['incapacitated'], false],
            [T2, 'activeConditions', ['slowed', 'incapacitated'], false],
            ['campaign', 'targetEffects', [BREATH_BST, HEX, spellTe(), spellTe({ target: T2 })], undefined],
        ]);

        cs.creatures = [{ name: CASTER, concentration: { spell: 'Invisibility', dc: DC } }];
        const w0 = writes.length;
        await stageSleepTargets(campaignName, CASTER, [T1], DC);
        expect(addConcentration).toHaveBeenCalledTimes(1); // 'Sleep' literal check — rename-drift detector
        expect(addConcentration).toHaveBeenCalledWith(cs, CASTER, 'Sleep', DC);
        expect(storageCalls).toEqual([['combatSummary', cs]]);
        // Same-source re-cast REPLACES the wizard's own row (ladder reset);
        // BREATH_BST still untouched at idx 0.
        expect(tuples(w0)).toEqual([
            [T1, 'activeConditions', ['incapacitated'], false],
            ['campaign', 'targetEffects', [BREATH_BST, HEX, spellTe(), spellTe({ target: T2 })], undefined],
        ]);

        cs.creatures = [];
        await stageSleepTargets(campaignName, CASTER, [T1], DC);
        expect(addConcentration).toHaveBeenCalledTimes(1); // cs-miss caster lookup is inert
        expect(storage.set).toHaveBeenCalledTimes(1);
    });

    it('applySleepTurnEnd handled:false matrix — no-te, already-unconscious, and second-element array-target sheds are pre-combat (exactly ONE pool read each, zero writes/logs/prompts/clocks, NO getCombatSummary consult — the empty dice queue would THROW on any roll; te.target arrays are addressed only at [0]); a SOURCELESS te is refused LOUDLY instead (fix#343 reader law: exact console bytes, cs consulted, te untouched, zero writes/rolls)', async () => {
        const readCount = () => reads.length;
        const inert = () => {
            expect(writes).toHaveLength(0);
            expect(logs).toHaveLength(0);
            expect(expirations).toHaveLength(0);
            expect(getCombatSummary).not.toHaveBeenCalled();
        };

        expect(await applySleepTurnEnd(campaignName, T1)).toEqual({ handled: false });
        inert();
        expect(readCount()).toBe(1); // exactly one pool read per shed

        store.campaign.targetEffects = [spellTe({ stage: 'unconscious', condition: 'unconscious' })];
        expect(await applySleepTurnEnd(campaignName, T1)).toEqual({ handled: false });
        inert();
        expect(readCount()).toBe(2);

        store.campaign.targetEffects = [spellTe({ target: [T2, T1] }), HEX];
        expect(await applySleepTurnEnd(campaignName, T1)).toEqual({ handled: false });
        inert();
        expect(readCount()).toBe(3); // the strict lowercase stage gate itself is pinned by the breath twin's capital-stage leg — byte not re-grown here; targetOf returns te.target[0] — element [1] is invisible to the ladder
        expect(reads).toEqual([
            ['campaign', 'targetEffects'],
            ['campaign', 'targetEffects'],
            ['campaign', 'targetEffects'],
        ]);
        expect(rolls).toEqual([]); // queue never consumed
        expect(consoleSpy).not.toHaveBeenCalled();

        // Sourceless refusal: producers always stamp te.source (the staging
        // effect builder), so a sourceless te is a producer bug — refused
        // loudly, never adjudicated. The cs consult happens BEFORE the
        // per-instance loop, so this is the one handled:false shape that
        // reaches it; cs.creatures makes the NPC auto-roll lane reachable —
        // a regression that adjudicated anyway would THROW on the empty dice
        // queue instead of passing quietly.
        const orphan = { target: T1, effect: SLEEP_TE_EFFECT, condition: 'incapacitated', stage: 'incapacitated', dc: DC, saveType: 'WIS' }; // NO source
        store.campaign.targetEffects = [orphan];
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { wis: 3 } }];
        expect(await applySleepTurnEnd(campaignName, T1)).toEqual({ handled: false });
        expect(consoleSpy.mock.calls).toEqual([
            [`[sleepService] sourceless ${SLEEP_TE_EFFECT} te on ${T1} — refusing to adjudicate its ladder`],
        ]);
        expect(store.campaign.targetEffects).toEqual([orphan]); // never edited
        expect(writes).toHaveLength(0);
        expect(expirations).toHaveLength(0);
        expect(rolls).toEqual([]); // refused ladder never rolls
        expect(getCombatSummary).toHaveBeenCalledTimes(1);
    });

    it('NPC repeat-save success consumes saveBonuses.WIS (abbrev key, live cross-cite test-maintain-bugs.md:222 — a CON-consuming bug compiles 15 + (-2) = 13 < 16 and would falsely escalate), splices ONLY the spell te past bystanders, logs the exact em-dash success bytes with NO sourceName (asymmetry cited to the breath twin), never registers a clock, and propagates skipSync:true through the 5-arg write positions (dormant SSE-echo reservation — the live navigationHandlers caller omits options → false, audited in the breath lane)', async () => {
        cs.creatures = [
            { name: CASTER, type: 'player', concentration: { spell: 'Sleep', dc: DC } },
            { name: T1, type: 'npc', saveBonuses: { wis: 3, con: -2 } }, // distinct from the twin's {con:1, wis:9} (#1348)
        ];
        store.campaign.targetEffects = [spellTe(), HEX];
        store[T1] = { activeConditions: ['incapacitated'] };

        dice(15); // 15 + 3 = 18 ≥ DC 16 (a >-bug is the breath twin's tie leg)
        const result = await applySleepTurnEnd(campaignName, T1, { skipSync: true });

        expect(result).toEqual({ handled: true, results: [{ source: CASTER, success: true, roll: 15, total: 18 }] });
        expect(tuples()).toEqual([
            ['campaign', 'targetEffects', [HEX], true],
            [T1, 'activeConditions', [], true], // ONE condition write — both shed
        ]);
        expect(reads).toEqual([
            ['campaign', 'targetEffects'],
            ['campaign', 'targetEffects'],
            [T1, 'activeConditions'],
        ]);
        expect(expirations).toHaveLength(0);
        expect(createSaveListener).not.toHaveBeenCalled(); // NPC auto-roll leg
        expect(rolls).toEqual([]);
        expect(logs).toEqual([
            {
                type: 'save_result', characterName: CASTER, rollType: 'save-sleep-repeat', targetName: T1,
                saveDc: DC, saveType: 'WIS', success: true, roll: 15, total: 18, saveBonus: 3,
                description: `${T1} succeeded on its repeat Wisdom save (DC ${DC}, rolled 15 + 3 = 18) — Sleep ends.`,
            },
            {
                type: 'condition', action: 'removed', characterName: T1, condition: 'Incapacitated',
                reason: 'Sleep spell ends (repeat save succeeded)', // no sourceName — endSleepOnSaveSuccess (the breath twin's tie test cites the same asymmetry)
            },
        ]);
        expect(consoleSpy).not.toHaveBeenCalled();
    });

    it('wake face: array te wakes ONLY its [0] element (element [1] is invisible to targetOf — exactly one pool read, zero writes); the wake-path log catch fires the exact prefix with the identical Error while the drain-to-evict strip commits. Ownership: damage-0 inertness + the "target took damage" wake bytes ride the breath twin\'s ladder walk; the "shaken awake" direct-wake door (live since the 2026-11-29 Q5-C ruling: SleepShakeModal confirm → wakeSleepTarget strips the te, handleConfirm owns conditions/log) rides SleepShakeModal.test.jsx\'s real-lane e2e — none re-grown here', async () => {
        store.campaign.targetEffects = [spellTe({ target: [T2, T1], stage: 'unconscious', condition: 'unconscious' })];
        store[T2] = { activeConditions: ['unconscious'] };
        const w0 = writes.length, r0 = reads.length;
        expect(wakeSleepOnDamage(campaignName, T1, 9)).toBe(false); // element [1] invisible to targetOf
        expect(reads.length).toBe(r0 + 1);
        expect(writes.length).toBe(w0);

        // Log-failure leg: the wakeSleepTarget log catch is pinned nowhere else.
        store.campaign.targetEffects = [spellTe()];
        store[T1] = { activeConditions: ['incapacitated'] };
        const err = new Error('log-boom');
        addEntry.mockRejectedValueOnce(err);
        expect(wakeSleepOnDamage(campaignName, T1, 2)).toBe(true);
        await Promise.resolve(); // flush the settled-rejection .catch microtask (#1401 catches are async)
        expect(store.campaign.targetEffects).toBeUndefined(); // drain-to-evict: key gone
        expect(consoleSpy.mock.calls).toEqual([['[sleepService] Error logging sleep wake:', err]]);
        expect(consoleSpy.mock.calls[0][1]).toBe(err); // identical instance (#1385)
    });

    // Lane-1 no-fallbacks producer contract: an EXPLICIT bad clock byte on the
    // staging transport throws LOUD with ZERO state written — the retired
    // `?? 10`/`?? 100` backstops are dead. (ABSENT bytes stay legal: the
    // fix#343-C sparse-te census reads a keyless te as the rule-defined SPELL
    // face — concentration, up to 1 minute — hence the until:'combat' marker
    // + rule-defined 1-minute default, not a fabricated countdown.)
    it.each([
        ['the retired numeric rounds byte (silently defaulting would stage the 1-minute SPELL face while the caller believes it armed the breath)', { unconsciousRounds: 100 }, /never unconsciousRounds/],
        ['a wrong until marker', { until: 'day', unconsciousMinutes: 10 }, /until: "combat" only/],
        ['sub-minute authored value (this seam implements no finite clock — loud refusal is the pinned conservative contract)', { until: 'combat', unconsciousMinutes: 0 }, /unconsciousMinutes >= 1/],
        ['non-numeric minutes', { until: 'combat', unconsciousMinutes: 'ten' }, /unconsciousMinutes >= 1/],
    ])('stageSleepTargets with %s rejects loudly and writes ZERO state', async (_label, options, expectedError) => {
        await expect(stageSleepTargets(campaignName, CASTER, [T1], DC, options)).rejects.toThrow(expectedError);
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('[sleepService]'), expect.anything());
        expect(store[T1]).toBeUndefined(); // never half-staged Incapacitated
        expect(store.campaign.targetEffects).toEqual([]);
        expect(writes).toHaveLength(0);
        expect(expirations).toHaveLength(0);
        expect(addConcentration).not.toHaveBeenCalled();
    });
});