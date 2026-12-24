// @maintained-by-ai 2026-12-13 — deterministic: all dependencies mocked at module
// boundaries (bare vi.fn() factories — default impls installed in beforeEach
// after resetAllMocks, never factory-baked), full-shape result/log pins for
// this handler's own composition (slot expenditure incl. the spellAbilities
// fallback, Magic Missile auto-hit darts, shield block, save/dismissed/attack
// lanes, heal lane — Cure Wounds disk shape: slot → heal ladder at the paid
// level → canonical applyHealingToTarget chokepoint → hp_change row, plus the
// loud data-hole skip; damage-less utility spell skip, weapon-attack rider
// arms), exact-string popup pins, timestamps via expect.any(Number), no
// timers/DOM; no churn required when the app changes.
// CLA-381 twin: the SPELL half (slot payment, weapon-attack rider, casting_time
// token law owned here as the canonical export — the cantrip twin imports it).
// Refusal-popup and save-prompt shapes mirror the cantrip twin
// (warMagicCantripHandler.test.js); this lane pins its own strings/census:
// every warMagic refusal (chooser + confirm) logs exactly one
// '<war_magic>_refused' row via common/refusalLog.js before any spend.
// S319: the Psychic Veil forced-save ender (endPsychicVeil, 2024 PHB Soulknife
// 13) is wired at this lane's save-dispatch seam (resolveSpellSaveDamage) — the
// save lane pins the call on every outcome face (success/failed/dismissed) and
// through the corrupt-roll refusal (outcome-independent of the damage face);
// non-save lanes pin zero calls (SAVE-gated, never cast-gated).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { handle, confirmWarMagicSpell, isActionCastingTime } from './warMagicSpellHandler.js'
import { addEntry } from '../../../ui/logService.js'
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js'
import { getCombatSummary } from '../../../encounters/combatData.js'
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js'
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js'
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js'
import { rollD20, rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js'
import { isWithinRange } from '../../../rules/combat/rangeCheck.js'
import { createSaveListener } from '../../common/savePrompt.js'
import { endInvisibilityOnHostileAction } from '../../../rules/features/invisibilityService.js'
import { endPsychicVeil } from '../../../rules/features/psychicVeilService.js'
import { loadSpellData } from '../../../ui/dataLoader.js'

vi.mock('../../../ui/dataLoader.js', () => ({
    loadSpellData: vi.fn(),
    loadWildMagicSurgeTable: vi.fn(),
}))

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}))

vi.mock('../../../dice/diceRoller.js', () => ({
    rollD20: vi.fn(),
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
}))

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}))

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}))

// NOTE: no getCombatContext here — the spell lane has no once-per-turn latch
// (unlike the cantrip twin); its absence pins that the latch never runs here.
vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getTargetFromAttacker: vi.fn(),
}))

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}))

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}))

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(),
}))

vi.mock('../../common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
    buildSaveDc: vi.fn(),
}))

vi.mock('../../../rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}))

// S319: the veil ender is mocked at the module boundary like the invisibility
// ender above — the handler suite pins the WIRING (called with holder +
// campaign + forced-save reason on save lanes; never on non-save lanes);
// the ender's own full contract is pinned in psychicVeilService.test.js (S316)
// and savePath.psychic-veil.test.js (S317).
vi.mock('../../../rules/features/psychicVeilService.js', () => ({
    endPsychicVeil: vi.fn(),
}))

vi.mock('../../../ui/utils.js', () => ({
    DEBUG_FORCE_CRIT: false,
}))

const mockCampaignName = 'test-campaign'

const magicMissile = {
    name: 'Magic Missile',
    level: 1,
    casting_time: 'Action',
    range: '120 feet',
    description: 'Three darts of force.',
    // Canonical disk aggregate ladder (public/data/spells.json): '3d4 + 3' at
    // lv1 decomposes into 3 darts of '1d4 + 1' — the run-BK 2026-12-06
    // derivation reads dart count off this row (no hardcoded ladder).
    damage: { damage_type: 'Force', damage_at_slot_level: { 1: '3d4 + 3' } },
    dc: null,
}

// Level 2 so the save lane also pins own-slot payment (spell_slots_level_2).
const burningHands = {
    name: 'Burning Hands',
    level: 2,
    casting_time: 'Action',
    range: 'Self (15-foot cone)',
    description: 'A fan of flame.',
    damage: { damage_type: 'Fire', damage_at_slot_level: { 2: '4d6' } },
    dc: { dc_type: 'DEX', dc_success: 'half' },
}

// No dc, not auto-hit → spell-attack lane.
const scorchingRay = {
    name: 'Scorching Ray',
    level: 2,
    casting_time: 'Action',
    range: '120 feet',
    description: 'Rays of fire.',
    damage: { damage_type: 'Fire', damage_at_slot_level: { 2: '2d6' } },
    dc: null,
}

// Damage-less level-1 action spell (chooser-legal — disk Detect Magic shape):
// slot still pays, no spell resolution runs, weapon rider still fires.
const detectMagic = {
    name: 'Detect Magic',
    level: 1,
    casting_time: '1 action',
    range: 'Self',
    description: 'Senses magic.',
    dc: null,
}

// Disk Cure Wounds (public/data/spells.json:2446 — level 1, '1 action',
// heal_at_slot_level ladder, NO damage field). The War Magic law on BOTH
// disks makes every level 1-2 action-casting Wizard spell eligible
// (classes.json:6351 "When you use your action to cast a spell…" /
// 2024/classes.json:5515 "Replace two attacks with level 1 or 2 Wizard
// spells") — the rider never required spell damage, so a heal cast through
// War Magic must HEAL through the canonical chokepoint + fire the rider.
const cureWounds = {
    name: 'Cure Wounds',
    level: 1,
    casting_time: '1 action',
    range: 'Touch',
    description: 'A creature you touch regains 1d8 + your spellcasting ability modifier.',
    heal_at_slot_level: { 1: '1d8 + MOD' },
    dc: null,
}

// Disk Vampiric Touch shape (public/data/2024/spells.json — the ONLY
// damage+heal row on either disk): level 3 melee spell attack, Necrotic
// ladder + the 'half_damage' dynamic heal ("you regain Hit Points equal to
// half the amount of Necrotic damage dealt"). fixpass#300 #22 ruling A: a
// damage+heal row does BOTH — the spell-attack damage lane runs and its
// post-damage seam dispatches the dynamic-heal capability onto the CASTER.
const vampiricTouch = {
    name: 'Vampiric Touch',
    level: 3,
    casting_time: 'Action',
    range: 'Self',
    description: 'The touch of your shadow-wreathed hand siphons life force.',
    attack_type: 'melee',
    damage: { damage_type: 'Necrotic', damage_at_slot_level: { 3: '3d6' } },
    heal_at_slot_level: { 3: 'half_damage' },
    dc: null,
}

const combatSummary = {
    creatures: [
        { name: 'TestFighter', targetName: 'Wight 1' },
        { name: 'Wight 1', ac: 12, currentHp: 50, maxHp: 58 },
    ],
}

const attacks = [{ hitBonus: 5, damage: '1d6+2', damageType: 'Piercing' }]

const applyOpts = { campaignName: mockCampaignName, characters: [], ignoreResistance: false, attackerName: 'TestFighter' }

function makeAction(overrides = {}) {
    return {
        name: 'War Magic',
        automation: { type: 'war_magic_spell', maxSpellLevel: 2 },
        ...overrides,
    }
}

function makePlayerStats(overrides = {}) {
    return { name: 'TestFighter', rules: '2024', ...overrides }
}

const logEntries = () => addEntry.mock.calls.map(c => c[1])

// W13=G12c (G11-a promotion): every warMagic refusal (chooser + confirm) logs
// exactly one '<war_magic>_refused' row via common/refusalLog.js before any
// spend — game-state writes stay zero, every refusal popup carries its census row.
const refusalRow = (reason) => ({
    type: 'automation',
    automationType: 'war_magic_refused',
    reason,
    characterName: 'TestFighter',
    abilityName: 'War Magic',
    description: expect.stringContaining('War Magic refused:'),
    timestamp: expect.any(Number),
})

// `slots: null` leaves the runtime slot key UNSET, exercising the
// spellAbilities-table fallback in expendSpellSlot.
function setupConfirm({ spells = [magicMissile], target = { name: 'Wight 1' }, inRange = true, slots = 3, targetBuffs = [] } = {}) {
    loadSpellData.mockResolvedValue(spells)
    getCombatSummary.mockReturnValue(combatSummary)
    getTargetFromAttacker.mockReturnValue(target)
    isWithinRange.mockResolvedValue(inRange)
    getRuntimeValue.mockImplementation((key, subKey) => {
        if (subKey.startsWith('spell_slots_level_')) return slots
        if (subKey === 'characters') return []
        if (subKey === 'activeBuffs') return key === 'Wight 1' ? targetBuffs : []
        return null
    })
    rollD20.mockReturnValue(15)
    rollExpression.mockImplementation(() => ({ total: 5, rolls: [4, 1], modifier: 1 }))
    rollExpressionDoubled.mockImplementation(() => ({ total: 12, rolls: [4, 1, 4, 1], modifier: 2 }))
    applyDamageToTarget.mockImplementation((_cs, _t, raw) => ({ finalDamage: raw }))
    // Canonical heal chokepoint stub — honest against the Wight 1 fixture row
    // (currentHp 50 / maxHp 58): a rolled 5 lands as 50 → 55.
    applyHealingToTarget.mockReturnValue({ actualHeal: 5, oldHp: 50, newHp: 55, maxHp: 58 })
}

describe('warMagicSpellHandler', () => {
    beforeEach(() => {
        vi.resetAllMocks()
        addEntry.mockResolvedValue(undefined)
        setRuntimeValue.mockResolvedValue(undefined)
        isWithinRange.mockResolvedValue(true)
        getRuntimeValue.mockReturnValue(null)
    })

    describe('handle (chooser)', () => {
        it('opens the chooser with a full-shape payload: level 1-2 action-casting spells only, detail defaults applied, malformed rows excluded loudly', async () => {
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
            loadSpellData.mockResolvedValue([
                { name: 'Burning Hands', level: 1, casting_time: 'Action', range: 'Self (15-foot cone)', description: 'A fan of flame.', damage: '3d6 fire' },
                { name: 'Old Spell', level: 1, casting_time: '1 action' }, // 5e token; optional fields default
                { name: 'Web', level: 2, casting_time: 'Action or Ritual', description: 'Mass of webs.' },
                { name: 'Ray of Frost', level: 0, casting_time: 'Action' },        // cantrip — cantrip lane
                { name: 'Fireball', level: 3, casting_time: 'Action' },            // above maxSpellLevel
                { name: 'Mystery Spell', casting_time: 'Action' },                 // level undefined
                { name: 'Negative Spell', level: -1, casting_time: 'Action' },     // malformed level
                { name: 'Shield', level: 1, casting_time: 'Reaction' },            // gate
                { name: 'Healing Word', level: 1, casting_time: '1 bonus action' },// gate
                { name: 'Ghost Spell', level: 1 },                                 // malformed: no casting_time
            ])
            const action = makeAction()
            const playerStats = makePlayerStats()

            const result = await handle(action, playerStats, mockCampaignName)

            expect(result).toEqual({
                type: 'modal',
                modalName: 'warMagicSpell',
                payload: {
                    action,
                    playerStats,
                    campaignName: mockCampaignName,
                    options: ['Burning Hands', 'Old Spell', 'Web'],
                    optionDetails: {
                        'Burning Hands': {
                            name: 'Burning Hands', level: 1, casting_time: 'Action',
                            range: 'Self (15-foot cone)', description: 'A fan of flame.', damage: '3d6 fire',
                        },
                        'Old Spell': {
                            name: 'Old Spell', level: 1, casting_time: '1 action',
                            range: '', description: '', damage: null,
                        },
                        'Web': {
                            name: 'Web', level: 2, casting_time: 'Action or Ritual',
                            range: '', description: 'Mass of webs.', damage: null,
                        },
                    },
                    spellListKey: 'wizard_spells',
                    maxSpellLevel: 2,
                },
            })
            // malformed row excluded LOUDLY (no-fallbacks law), not silently offered
            expect(spy).toHaveBeenCalledWith(expect.stringContaining('Ghost Spell'))
            spy.mockRestore()
        })

        it.each([
            ['Action', true],           // 2024 token
            ['1 action', true],         // 5e token
            ['Action or Ritual', true], // ritual variants still cast as an Action
            ['Reaction', false],
            ['Bonus Action', false],
        ])('isActionCastingTime(%j) is %s', (castingTime, expected) => {
            // Canonical token law shared by the cantrip twin (it imports this):
            // an 'action' token qualifies only when every other token is
            // '1'/'or'/'ritual' — case variants and the other failing shapes
            // ('1 reaction', '1 bonus action') hit the same two branches.
            expect(isActionCastingTime(castingTime)).toBe(expected)
        })

        it.each([null, []])('refuses to open when the spell list is %j (full-shape popup, nothing logged)', async (spellList) => {
            loadSpellData.mockResolvedValue(spellList)

            const result = await handle(makeAction(), makePlayerStats(), mockCampaignName)

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'War Magic',
                    description: 'No Wizard spells available.',
                },
            })
            expect(addEntry.mock.calls).toEqual([[mockCampaignName, refusalRow('no_spells_available')]])
        })

        it('refuses the chooser when no spell passes the filters, with the level 1-2 wording and its refusal row', async () => {
            loadSpellData.mockResolvedValue([
                { name: 'Ray of Frost', level: 0, casting_time: 'Action' }, // cantrip — level filter
                { name: 'Fireball', level: 3, casting_time: 'Action' },     // above maxSpellLevel
            ])

            const result = await handle(makeAction(), makePlayerStats(), mockCampaignName)

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'War Magic',
                    description: 'No Wizard spells of level 1-2 available.',
                },
            })
            expect(addEntry.mock.calls).toEqual([[mockCampaignName, refusalRow('no_eligible_spells')]])
        })

        it('refuses the chooser with the CONFIGURED level wording (1-3) when maxSpellLevel is non-default, consistent with the refusal row', async () => {
            // Non-default face of the chooser refusal (bug-ledger: the popup
            // used to hardcode '1-2' regardless of config while the reason
            // string correctly derived maxLevel). Fixtures fail the filters
            // at maxSpellLevel 3: a cantrip (level 0) and a reaction spell.
            loadSpellData.mockResolvedValue([
                { name: 'Ray of Frost', level: 0, casting_time: 'Action' }, // cantrip — level filter
                { name: 'Shield', level: 1, casting_time: 'Reaction' },     // casting-time gate
            ])

            const result = await handle(
                makeAction({ automation: { type: 'war_magic_spell', maxSpellLevel: 3 } }),
                makePlayerStats(),
                mockCampaignName
            )

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'War Magic',
                    description: 'No Wizard spells of level 1-3 available.',
                },
            })
            // Popup wording and the no_eligible_spels row's reason string name
            // the SAME configured range (popup ↔ log consistency).
            expect(addEntry.mock.calls).toEqual([[mockCampaignName, {
                ...refusalRow('no_eligible_spells'),
                description: 'War Magic refused: no Wizard spells of level 1-3 available. Nothing spent.',
            }]])
        })

        it('honors custom spellList and maxSpellLevel from automation config', async () => {
            loadSpellData.mockResolvedValue([
                { name: 'Burning Hands', level: 1, casting_time: 'Action' },
                { name: 'Fireball', level: 3, casting_time: 'Action' },
            ])

            const result = await handle(
                makeAction({ automation: { type: 'war_magic_spell', maxSpellLevel: 3, spellList: 'sorcerer_spells' } }),
                makePlayerStats(),
                mockCampaignName
            )

            expect(result.payload.spellListKey).toBe('sorcerer_spells')
            expect(result.payload.maxSpellLevel).toBe(3)
            expect(result.payload.options).toEqual(['Burning Hands', 'Fireball'])
        })
    })

    describe('confirmWarMagicSpell', () => {
        it('refuses a missing selection before touching spell data', async () => {
            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats(), mockCampaignName, null)

            expect(result).toEqual({
                type: 'popup',
                payload: { type: 'automation_info', name: 'War Magic', description: 'No spell selected.' },
            })
            expect(loadSpellData.mock.calls).toEqual([])
            expect(addEntry.mock.calls).toEqual([[mockCampaignName, refusalRow('no_spell_selected')]])
            expect(setRuntimeValue.mock.calls).toEqual([])
            expect(applyDamageToTarget.mock.calls).toEqual([])
        })

        it('refuses an unknown spell name with a not-found popup and writes nothing', async () => {
            loadSpellData.mockResolvedValue([])

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats(), mockCampaignName, 'Unknown Spell')

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'War Magic',
                    description: 'Spell "Unknown Spell" not found.',
                },
            })
            expect(addEntry.mock.calls).toEqual([[mockCampaignName, refusalRow('spell_not_found')]])
            expect(setRuntimeValue.mock.calls).toEqual([])
            expect(applyDamageToTarget.mock.calls).toEqual([])
        })

        it.each([
            {
                label: 'a non-action spell (before the target check)',
                setup: { spells: [{ ...magicMissile, name: 'Shield', casting_time: 'Reaction' }] },
                spellName: 'Shield',
                description: 'Shield casts as Reaction — War Magic replaces the Attack action, so only action-casting spells qualify.',
                reason: 'non_action_casting_time',
                noCombatLookup: true,
            },
            {
                label: 'no target armed on the initiative card',
                setup: { target: null },
                spellName: 'Magic Missile',
                description: 'War Magic requires a target — set the Target dropdown on your initiative card first.',
                reason: 'no_armed_target',
            },
            {
                label: 'an armed target out of range',
                setup: { inRange: false },
                spellName: 'Magic Missile',
                description: 'Wight 1 is out of range for Magic Missile (120 feet).',
                reason: 'out_of_range',
                expectRangeFeet: 120,
            },
            {
                label: 'no spell slots of the spell level',
                setup: { slots: 0 },
                spellName: 'Magic Missile',
                description: 'No level 1 spell slots available to cast Magic Missile.',
                reason: 'no_spell_slots',
            },
        ])('refuses $label with a side-effect-free popup and zero spend', async ({ setup, spellName, description, reason, noCombatLookup, expectRangeFeet }) => {
            setupConfirm(setup)

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, spellName)

            expect(result).toEqual({
                type: 'popup',
                payload: { type: 'automation_info', name: 'War Magic', description },
            })
            expect(addEntry.mock.calls).toEqual([[mockCampaignName, refusalRow(reason)]])
            expect(setRuntimeValue.mock.calls).toEqual([])
            expect(applyDamageToTarget.mock.calls).toEqual([])
            if (noCombatLookup) {
                // The casting gate runs before any combat state is touched.
                expect(getCombatSummary.mock.calls).toEqual([])
                expect(getTargetFromAttacker.mock.calls).toEqual([])
            }
            if (expectRangeFeet !== undefined) {
                expect(isWithinRange).toHaveBeenCalledWith('TestFighter', 'Wight 1', expectRangeFeet)
            }
        })

        // NaN-GATE family PART 2(1) (fixpass⚠#360): a non-numeric slot counter
        // coerces to NaN through Number(), and `NaN <= 0` is FALSE — pre-fix a
        // corrupt bucket sailed expendSpellSlot's gate and the spend wrote
        // NaN−1 into the slot key. The guard returns this leg's own refusal
        // (false → the caller's no_spell_slots popup + refusal row), with a
        // loud console.error and ZERO writes. Finiteness, not typeof.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses with the no_spell_slots popup and zero writes when the stored slot counter is %s — NaN would sail past `<= 0` into the spend', async (_label, slots) => {
            setupConfirm({ slots })
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Magic Missile')

                expect(result).toEqual({
                    type: 'popup',
                    payload: { type: 'automation_info', name: 'War Magic', description: 'No level 1 spell slots available to cast Magic Missile.' },
                })
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[warMagicSpell] Refusing slot spend — stored spell-slot counter is not a finite number:',
                    'TestFighter', 'spell_slots_level_1',
                );
                expect(setRuntimeValue.mock.calls).toEqual([])
                expect(applyDamageToTarget.mock.calls).toEqual([])
            } finally {
                consoleErrorSpy.mockRestore();
            }
        })

        it('finite coercion faces are untouched: a numeric-string slot counter still pays the slot', async () => {
            // The guard checks FINITENESS, not typeof — '3' coerces finite and pays 3 → 2.
            setupConfirm({ slots: '3' })

            await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Magic Missile')

            expect(setRuntimeValue.mock.calls[0]).toEqual(['TestFighter', 'spell_slots_level_1', 2, mockCampaignName])
        })

        // No-fallback law (charter Class A — fixpass#1054, the #1045/#1027
        // sibling shape): the resolver's `hitBonus ?? 0` / `damage ?? '1d4+0'`
        // / `damageType || 'Slashing'` faces FABRICATED a weapon rider for a
        // missing/corrupt attack row. Every builder row authors all three faces
        // (the weapon-less case rides the canonical fallback Unarmed Strike
        // row — attackWeaponUtils.buildFallbackUnarmedAttacks), so
        // absence/corruption is a defect, never a book-legal weapon-less face.
        // The guard refuses BEFORE the slot spend (ZERO writes): loud
        // console.error naming the defect + the corrupt row, refusal popup +
        // census row, nothing spent, nothing rolled.
        it.each([
            ['the attacks array is absent', undefined],
            ['the attacks array is empty', []],
            ['the weapon row carries no hitBonus', [{ damage: '1d6+2', damageType: 'Piercing' }]],
            ['the weapon row carries no damage', [{ hitBonus: 5, damageType: 'Piercing' }]],
            ['the weapon row carries no damageType', [{ hitBonus: 5, damage: '1d6+2' }]],
        ])('refuses %s before the slot spend — never fabricates 0/1d4+0/Slashing (Class A #1054)', async (_label, attacks) => {
            setupConfirm()
            const consoleSpy = vi.spyOn(console, 'error')

            try {
                const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Magic Missile')

                expect(result).toEqual({
                    type: 'popup',
                    payload: { type: 'automation_info', name: 'War Magic', description: 'No usable weapon attack on the character sheet — the attack could not be made.' },
                })
                expect(addEntry.mock.calls).toEqual([[mockCampaignName, refusalRow('no_weapon_attack')]])
                // The loud face fired naming the defect (the exact message
                // args differ per face — the absent-row face logs the raw
                // undefined/[] attacks, the corrupt-field faces the row — so
                // the marker is pinned on the first arg; the dedicated
                // spell-lane refusal pins below pin exact console args).
                expect(consoleSpy).toHaveBeenCalled()
                expect(consoleSpy.mock.calls[0][0]).toContain('[warMagicSpellHandler] Refusing')
                // ZERO writes on the corrupt face: no slot spend, no rolls, no
                // damage application, no runtime writes.
                expect(setRuntimeValue).not.toHaveBeenCalled()
                expect(rollD20).not.toHaveBeenCalled()
                expect(rollExpression).not.toHaveBeenCalled()
                expect(applyDamageToTarget).not.toHaveBeenCalled()
            } finally {
                consoleSpy.mockRestore()
            }
        })

        it('resolves Magic Missile end-to-end: pays the slot, 3 auto-hit darts, weapon rider, ordered full-shape logs', async () => {
            setupConfirm()
            const action = makeAction()
            const playerStats = makePlayerStats({ attacks })

            const result = await confirmWarMagicSpell(action, playerStats, mockCampaignName, 'Magic Missile')

            expect(isWithinRange).toHaveBeenCalledWith('TestFighter', 'Wight 1', 120)
            // Slot paid at the spell's own level before any resolution.
            expect(setRuntimeValue.mock.calls).toEqual([['TestFighter', 'spell_slots_level_1', 2, mockCampaignName]])
            // 3 darts × (1d4+1 → 5) = 15 Force, then the weapon attack — in order.
            expect(rollExpression.mock.calls).toEqual([['1d4 + 1'], ['1d4 + 1'], ['1d4 + 1'], ['1d6+2']])
            expect(rollExpressionDoubled.mock.calls).toEqual([])
            expect(applyDamageToTarget.mock.calls).toEqual([
                [combatSummary, 'Wight 1', 15, ['Force'], applyOpts],
                [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
            ])
            expect(endInvisibilityOnHostileAction.mock.calls).toEqual([
                ['TestFighter', mockCampaignName],
                ['TestFighter', mockCampaignName],
            ])
            // Full-shape ordered commit census: ability_use → spell damage → attack → weapon damage.
            expect(logEntries()).toEqual([
                {
                    type: 'ability_use',
                    characterName: 'TestFighter',
                    abilityName: 'War Magic',
                    description: 'War Magic: Expended a level 1 spell slot to cast "Magic Missile" at Wight 1.',
                },
                {
                    type: 'roll',
                    characterName: 'TestFighter',
                    rollType: 'damage',
                    name: 'Magic Missile (Wight 1)',
                    formula: '3× 1d4 + 1',
                    rolls: [5, 5, 5],
                    total: 15,
                    damageType: 'Force',
                    targetName: 'Wight 1',
                    finalDamage: 15,
                    isAutoHit: true,
                    timestamp: expect.any(Number),
                },
                {
                    type: 'roll',
                    characterName: 'TestFighter',
                    rollType: 'attack',
                    name: 'War Magic (weapon attack)',
                    rolls: [15],
                    total: 20,
                    bonus: 5,
                    isNatural20: false,
                    isNatural1: false,
                    targetName: 'Wight 1',
                    targetAc: 12,
                    damageType: 'Piercing',
                    hit: true,
                    isCrit: false,
                    timestamp: expect.any(Number),
                },
                {
                    type: 'roll',
                    characterName: 'TestFighter',
                    rollType: 'damage',
                    name: 'War Magic (weapon attack)',
                    formula: '1d6+2',
                    rolls: [4, 1],
                    total: 5,
                    modifier: 1,
                    damageType: 'Piercing',
                    targetName: 'Wight 1',
                    finalDamage: 5,
                    isCrit: false,
                    timestamp: expect.any(Number),
                },
            ])
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'War Magic',
                    automationType: 'war_magic_spell',
                    description: '<b>War Magic</b>: Cast <b>Magic Missile</b> (level 1 spell slot expended) at <b>Wight 1</b>. Spell dealt <b>15</b> Force damage.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage',
                    automation: action.automation,
                },
            })
        })

        it('blocks Magic Missile entirely against a Shield-buffed target — slot still paid, weapon rider still fires', async () => {
            setupConfirm({ targetBuffs: [{ effect: 'shield' }] })

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Magic Missile')

            // Blocked before any dart is rolled; slot and weapon attack proceed.
            expect(rollExpression.mock.calls).toEqual([['1d6+2']])
            expect(setRuntimeValue.mock.calls).toEqual([['TestFighter', 'spell_slots_level_1', 2, mockCampaignName]])
            expect(applyDamageToTarget.mock.calls).toEqual([
                [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
            ])
            expect(result.payload.description).toBe('<b>War Magic</b>: Cast <b>Magic Missile</b> (level 1 spell slot expended) at <b>Wight 1</b>. Spell dealt no damage.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage')
        })

        it.each([
            {
                label: 'a successful save rolls no spell damage but still pays and attacks',
                promise: () => Promise.resolve({ success: true }),
                expectedRolls: [['1d6+2']],
                expectedApply: [
                    [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
                ],
                description: '<b>War Magic</b>: Cast <b>Burning Hands</b> (level 2 spell slot expended) at <b>Wight 1</b>. Spell dealt no damage.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage',
            },
            {
                label: 'a failed half save applies floor-halved damage (4d6 → 5 → 2)',
                promise: () => Promise.resolve({ success: false }),
                // real resolveSpellDamageAtLevel picks the level-2 formula '4d6'
                expectedRolls: [['4d6'], ['1d6+2']],
                expectedApply: [
                    [combatSummary, 'Wight 1', 2, ['Fire'], applyOpts],
                    [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
                ],
                description: '<b>War Magic</b>: Cast <b>Burning Hands</b> (level 2 spell slot expended) at <b>Wight 1</b>. Spell dealt <b>2</b> Fire damage.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage',
            },
            {
                label: 'a dismissed prompt deals nothing but the slot stays spent and the weapon still fires',
                promise: () => Promise.reject(new Error('dismissed')),
                expectedRolls: [['1d6+2']],
                expectedApply: [
                    [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
                ],
                description: '<b>War Magic</b>: Cast <b>Burning Hands</b> (level 2 spell slot expended) at <b>Wight 1</b>. Spell dealt no damage.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage',
            },
        ])('runs the save lane for save spells: $label', async ({ promise, expectedRolls, expectedApply, description }) => {
            setupConfirm({ spells: [burningHands] })
            createSaveListener.mockReturnValue({ promptId: 'p', promise: promise() })

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Burning Hands')

            expect(result.payload.description).toBe(description)
            expect(rollExpression.mock.calls).toEqual(expectedRolls)
            expect(applyDamageToTarget.mock.calls).toEqual(expectedApply)
            expect(setRuntimeValue.mock.calls).toEqual([['TestFighter', 'spell_slots_level_2', 2, mockCampaignName]])
            // Self range parses to null — no feet passed to the range check.
            expect(isWithinRange).toHaveBeenCalledWith('TestFighter', 'Wight 1', null)
            // saveDc falls back to 8 + proficiency (unset here → 8)
            expect(createSaveListener).toHaveBeenCalledTimes(1)
            expect(createSaveListener).toHaveBeenCalledWith(mockCampaignName, {
                targetName: 'Wight 1',
                attackerName: 'TestFighter',
                saveType: 'DEX',
                saveDc: 8,
                sourceName: 'War Magic — Burning Hands',
            })
            // S319: the ACT of forcing the save ends the veil — the ender fires
            // identically on every outcome face (success / failed / dismissed):
            // outcome-independent, keyed on the veil's own buff row.
            expect(endPsychicVeil).toHaveBeenCalledWith('TestFighter', mockCampaignName, 'target forced a creature to make a saving throw')
        })

        // No-fallback law (charter Class A — fixpass#1054, the #1047 A13
        // roll-tail shape / #945 null contract — the #1051 weapon-rider twin on
        // the spell legs): the save lane's `result?.total || 0` tail FABRICATED
        // a 0-damage roll for an unparseable spell formula — indistinguishable
        // from a legal 0. The spell leg now refuses: loud console.error, the
        // honest-null spellDamage takes the caller's no-damage path (no apply,
        // no damage row, no siphon heal), the slot stays paid (the cast
        // executed), and the weapon rider (independent face) still resolves.
        it('refuses a corrupt spell damage roll on the save lane — no apply, no damage row, weapon rider unaffected', async () => {
            setupConfirm({ spells: [burningHands] })
            createSaveListener.mockReturnValue({ promptId: 'p', promise: Promise.resolve({ success: false }) })
            // The spell formula '4d6' rolls null (the #945 contract); the
            // weapon rider's '1d6+2' still rolls.
            rollExpression.mockImplementation(f => (f === '4d6' ? null : { total: 5, rolls: [4, 1], modifier: 1 }))
            const consoleSpy = vi.spyOn(console, 'error')

            try {
                const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Burning Hands')

                expect(consoleSpy).toHaveBeenCalledWith('[warMagicSpellHandler] Refusing spell damage roll — rollExpression returned no valid result (unparseable damage formula):', '4d6', null)
                // Zero writes on the corrupt spell face: the ONLY apply is the
                // weapon rider's (the spell damage never applied).
                expect(applyDamageToTarget.mock.calls).toEqual([
                    [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
                ])
                // No spell damage row — the roll never happened.
                expect(logEntries().some(e => e.rollType === 'damage' && e.damageType === 'Fire')).toBe(false)
                // The slot stays paid; the weapon rider resolves normally (its
                // hit is the only invisibility break).
                expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'spell_slots_level_2', 2, mockCampaignName)
                expect(endInvisibilityOnHostileAction.mock.calls).toEqual([['TestFighter', mockCampaignName]])
                // S319: the veil ender is outcome-INDEPENDENT of the damage
                // face — the save was forced before the corrupt roll refused,
                // so the veil still ends.
                expect(endPsychicVeil).toHaveBeenCalledWith('TestFighter', mockCampaignName, 'target forced a creature to make a saving throw')
                expect(result.payload.description).toBe('<b>War Magic</b>: Cast <b>Burning Hands</b> (level 2 spell slot expended) at <b>Wight 1</b>. Spell dealt no damage.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage')
            } finally {
                consoleSpy.mockRestore()
            }
        })

        it('resolves a spell-attack spell against the card target AC and skips the save prompt', async () => {
            setupConfirm({ spells: [scorchingRay] })

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ spellAbilities: { toHit: 7 }, attacks }), mockCampaignName, 'Scorching Ray')

            // d20(15) + 7 = 22 vs AC 12 → hit, 2d6 (→ 5) Fire applied; d20 rolls for
            // the spell attack and again for the weapon rider.
            expect(rollD20.mock.calls).toEqual([[], []])
            expect(createSaveListener.mock.calls).toEqual([])
            // S319 save-gating proof: a NON-save spell (dc: null — spell-attack
            // face) never reaches the save-dispatch seam, so the veil ender stays
            // inert (book: attack/cast do NOT end the veil).
            expect(endPsychicVeil.mock.calls).toEqual([])
            expect(rollExpression.mock.calls).toEqual([['2d6'], ['1d6+2']])
            expect(applyDamageToTarget.mock.calls).toEqual([
                [combatSummary, 'Wight 1', 5, ['Fire'], applyOpts],
                [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
            ])
            const spellDamageLog = logEntries().find(e => e.rollType === 'damage' && e.damageType === 'Fire')
            expect(spellDamageLog).toEqual({
                type: 'roll',
                characterName: 'TestFighter',
                rollType: 'damage',
                name: 'Scorching Ray (Wight 1)',
                formula: '2d6 (spell attack hit)',
                rolls: [4, 1],
                total: 5,
                damageType: 'Fire',
                targetName: 'Wight 1',
                finalDamage: 5,
                isAutoHit: false,
                timestamp: expect.any(Number),
            })
            expect(result.payload.description).toContain('Spell dealt <b>5</b> Fire damage.')
        })

        // No-fallback law (charter Class A — fixpass#1054, the #1047 A13
        // roll-tail shape / #945 null contract): the spell-attack lane's
        // `result?.total || 0` tail FABRICATED a 0-damage roll for an
        // unparseable spell formula. The attack hit is real and stays; the
        // damage face refuses loudly with the honest-null spellDamage (no
        // apply, no damage row), the slot stays paid, the weapon rider still
        // resolves.
        it('refuses a corrupt spell damage roll on the spell-attack lane — no apply, no damage row, weapon rider unaffected', async () => {
            setupConfirm({ spells: [scorchingRay] })
            // The spell formula '2d6' rolls null (the #945 contract); the
            // weapon rider's '1d6+2' still rolls.
            rollExpression.mockImplementation(f => (f === '2d6' ? null : { total: 5, rolls: [4, 1], modifier: 1 }))
            const consoleSpy = vi.spyOn(console, 'error')

            try {
                const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks, spellAbilities: { toHit: 7 } }), mockCampaignName, 'Scorching Ray')

                expect(consoleSpy).toHaveBeenCalledWith('[warMagicSpellHandler] Refusing spell damage roll — rollExpression returned no valid result (unparseable damage formula):', '2d6', null)
                // Zero writes on the corrupt spell face: the ONLY apply is the
                // weapon rider's.
                expect(applyDamageToTarget.mock.calls).toEqual([
                    [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
                ])
                // No spell damage row — the roll never happened.
                expect(logEntries().some(e => e.rollType === 'damage' && e.damageType === 'Fire')).toBe(false)
                // The slot stays paid; the weapon rider resolves normally.
                expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'spell_slots_level_2', 2, mockCampaignName)
                expect(result.payload.description).toBe('<b>War Magic</b>: Cast <b>Scorching Ray</b> (level 2 spell slot expended) at <b>Wight 1</b>. Spell dealt no damage.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage')
            } finally {
                consoleSpy.mockRestore()
            }
        })

        // fixpass⚠#310 canonical pin pair (PP39 tri-state + PP48 legal-0): the
        // retired `?.ac || 10` fabrication faces (the spell-attack verdict and
        // the weapon rider). A player row carries NO ac on the combat summary
        // (the character record is the player-AC source — targetAcComputation.js);
        // a legal ac: 0 must keep computing.
        it('resolves no verdict against a target with no AC — spell and weapon both unconfirmed, zero damage', async () => {
            const noAcSummary = {
                creatures: [
                    { name: 'TestFighter', targetName: 'Ally1' },
                    { name: 'Ally1', type: 'player', targetName: null },
                ],
            }
            setupConfirm({ spells: [scorchingRay], target: { name: 'Ally1' } })
            getCombatSummary.mockReturnValue(noAcSummary)

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ spellAbilities: { toHit: 7 }, attacks }), mockCampaignName, 'Scorching Ray')

            // d20(15)+7=22 vs AC unknown → spell verdict null; weapon d20(15)+5=20
            // vs AC unknown → null. No damage rolls on either face.
            expect(applyDamageToTarget.mock.calls).toEqual([])
            expect(createSaveListener.mock.calls).toEqual([])
            expect(result.payload.description).toBe('<b>War Magic</b>: Cast <b>Scorching Ray</b> (level 2 spell slot expended) at <b>Ally1</b>. Spell dealt no damage.<br/>Weapon attack: N/A — d20(15) + 5 = 20 vs AC —')
        })

        it('computes against a legal AC-0 target instead of falling it through to 10', async () => {
            const acZeroSummary = {
                creatures: [
                    { name: 'TestFighter', targetName: 'Wight 1' },
                    { name: 'Wight 1', ac: 0, currentHp: 50, maxHp: 58 },
                ],
            }
            setupConfirm({ spells: [scorchingRay], target: { name: 'Wight 1' } })
            getCombatSummary.mockReturnValue(acZeroSummary)

            // Spell d20(2)+7=9 and weapon d20(2)+5=7 both land BELOW the
            // fabricated 10: under the retired `|| 10` both read as MISSes; the
            // legal AC-0 verdicts are 9 >= 0 and 7 >= 0 → HITs (PP48 law — `||`
            // fell a legal 0 through to 10).
            rollD20.mockReturnValue(2)

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ spellAbilities: { toHit: 7 }, attacks }), mockCampaignName, 'Scorching Ray')

            expect(applyDamageToTarget.mock.calls).toEqual([
                [acZeroSummary, 'Wight 1', 5, ['Fire'], applyOpts],
                [acZeroSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
            ])
            expect(result.payload.description).toBe('<b>War Magic</b>: Cast <b>Scorching Ray</b> (level 2 spell slot expended) at <b>Wight 1</b>. Spell dealt <b>5</b> Fire damage.<br/>Weapon attack: Hit — d20(2) + 5 = 7 vs AC 0, 5 Piercing damage')
        })

        it('pays the slot and fires only the weapon rider for a damage-less spell — no spell resolution, no spell-damage log', async () => {
            setupConfirm({ spells: [detectMagic] })

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Detect Magic')

            expect(setRuntimeValue.mock.calls).toEqual([['TestFighter', 'spell_slots_level_1', 2, mockCampaignName]])
            // Weapon only: no spell formula, no save prompt, single d20 (the rider).
            expect(rollExpression.mock.calls).toEqual([['1d6+2']])
            expect(rollD20.mock.calls).toEqual([[]])
            expect(createSaveListener.mock.calls).toEqual([])
            expect(applyDamageToTarget.mock.calls).toEqual([
                [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
            ])
            expect(endInvisibilityOnHostileAction.mock.calls).toEqual([['TestFighter', mockCampaignName]])
            expect(logEntries().some(e => e.name === 'Detect Magic (Wight 1)')).toBe(false)
            // Utility face stays a pay → rider: the heal chokepoint never runs
            // for a spell with no heal_at_slot_level row either.
            expect(applyHealingToTarget.mock.calls).toEqual([])
            // No damage part in the popup sentence (spell.damage is falsy).
            expect(result.payload.description).toBe('<b>War Magic</b>: Cast <b>Detect Magic</b> (level 1 spell slot expended) at <b>Wight 1</b>.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage')
        })

        it('resolves a heal spell end-to-end: pays the slot, rolls the heal ladder at the paid level, HEALS through the canonical chokepoint, then fires the weapon rider', async () => {
            setupConfirm({ spells: [cureWounds] })
            const action = makeAction()
            const playerStats = makePlayerStats({ attacks, spellAbilities: { modifier: 3 } })

            const result = await confirmWarMagicSpell(action, playerStats, mockCampaignName, 'Cure Wounds')

            // Slot paid at the spell's own level before any resolution.
            expect(setRuntimeValue.mock.calls).toEqual([['TestFighter', 'spell_slots_level_1', 2, mockCampaignName]])
            // Heal ladder reads at the paid level (base key '1', MOD → 3), then the weapon formula.
            expect(rollExpression.mock.calls).toEqual([['1d8+3'], ['1d6+2']])
            // Heal rides the canonical applyHealingToTarget chokepoint BEFORE the weapon.
            expect(applyHealingToTarget.mock.calls).toEqual([[combatSummary, 'Wight 1', 5, mockCampaignName]])
            // No spell attack / save for a heal; the single d20 is the weapon rider.
            expect(rollD20.mock.calls).toEqual([[]])
            expect(createSaveListener.mock.calls).toEqual([])
            expect(applyDamageToTarget.mock.calls).toEqual([
                [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
            ])
            // Healing is not a hostile action — only the weapon hit ends invisibility.
            expect(endInvisibilityOnHostileAction.mock.calls).toEqual([['TestFighter', mockCampaignName]])
            // Touch range parses to no feet — no distance passed to the range check.
            expect(isWithinRange).toHaveBeenCalledWith('TestFighter', 'Wight 1', null)
            // Full-shape ordered commit census: ability_use → hp_change → attack → weapon damage.
            expect(logEntries()).toEqual([
                {
                    type: 'ability_use',
                    characterName: 'TestFighter',
                    abilityName: 'War Magic',
                    description: 'War Magic: Expended a level 1 spell slot to cast "Cure Wounds" at Wight 1.',
                },
                {
                    type: 'hp_change',
                    targetName: 'Wight 1',
                    delta: 5,
                    currentHp: 55,
                    maxHp: 58,
                    isHealing: true,
                    sourceName: 'TestFighter',
                    note: 'Cure Wounds',
                    formula: '1d8+3',
                    timestamp: expect.any(Number),
                },
                {
                    type: 'roll',
                    characterName: 'TestFighter',
                    rollType: 'attack',
                    name: 'War Magic (weapon attack)',
                    rolls: [15],
                    total: 20,
                    bonus: 5,
                    isNatural20: false,
                    isNatural1: false,
                    targetName: 'Wight 1',
                    targetAc: 12,
                    damageType: 'Piercing',
                    hit: true,
                    isCrit: false,
                    timestamp: expect.any(Number),
                },
                {
                    type: 'roll',
                    characterName: 'TestFighter',
                    rollType: 'damage',
                    name: 'War Magic (weapon attack)',
                    formula: '1d6+2',
                    rolls: [4, 1],
                    total: 5,
                    modifier: 1,
                    damageType: 'Piercing',
                    targetName: 'Wight 1',
                    finalDamage: 5,
                    isCrit: false,
                    timestamp: expect.any(Number),
                },
            ])
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'War Magic',
                    automationType: 'war_magic_spell',
                    description: '<b>War Magic</b>: Cast <b>Cure Wounds</b> (level 1 spell slot expended) at <b>Wight 1</b>. Spell healed <b>5</b> hit points.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage',
                    automation: action.automation,
                },
            })
        })

        it('resolves the heal MOD through the named spellcasting ability when stamped (fleet heal MOD law: named row wins, else spellAbilities.modifier)', async () => {
            setupConfirm({ spells: [cureWounds] })
            const playerStats = makePlayerStats({
                spellAbilities: { spellCastingAbility: 'Intelligence', modifier: 99 },
                abilities: [{ name: 'Intelligence', bonus: 4 }],
                attacks,
            })

            await confirmWarMagicSpell(makeAction(), playerStats, mockCampaignName, 'Cure Wounds')

            expect(rollExpression.mock.calls).toEqual([['1d8+4'], ['1d6+2']])
        })

        // fixpass#300 (#22 warMagic trio — ruling A): the damage+heal row does
        // BOTH. Before the fix the exclusive `if (spell.damage) … else if
        // (heal_at_slot_level)` branch dropped the heal half entirely (and
        // isAutoHitSpell blanked the melee spell attack into auto-hit damage).
        it('resolves a damage+heal row end-to-end: the spell attack lands damage AND the dynamic heal lands floor(finalDamage/2) on the caster', async () => {
            setupConfirm({ spells: [vampiricTouch], slots: 3 })
            applyHealingToTarget.mockReturnValue({ actualHeal: 2, oldHp: 20, newHp: 22, maxHp: 30 })
            const action = makeAction()
            const playerStats = makePlayerStats({ attacks, spellAbilities: { toHit: 7 } })

            const result = await confirmWarMagicSpell(action, playerStats, mockCampaignName, 'Vampiric Touch')

            // Slot paid at the spell's own level (3) before any resolution.
            expect(setRuntimeValue.mock.calls).toEqual([['TestFighter', 'spell_slots_level_3', 2, mockCampaignName]])
            // NOT auto-hit (damage+heal row): the authored melee spell attack
            // rolls against the card target AC — d20(15) + 7 = 22 vs 12 → hit.
            expect(rollD20.mock.calls).toEqual([[], []])
            expect(createSaveListener.mock.calls).toEqual([])
            expect(rollExpression.mock.calls).toEqual([['3d6'], ['1d6+2']])
            expect(applyDamageToTarget.mock.calls).toEqual([
                [combatSummary, 'Wight 1', 5, ['Necrotic'], applyOpts],
                [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
            ])
            // The dynamic heal: floor(5/2) = 2 to the CASTER (not the damage
            // target) through the canonical chokepoint, AFTER the damage.
            expect(applyHealingToTarget.mock.calls).toEqual([[combatSummary, 'TestFighter', 2, mockCampaignName]])
            // Healing is not a hostile action — the two hostile hits (spell +
            // weapon) end invisibility; the heal never does.
            expect(endInvisibilityOnHostileAction.mock.calls).toEqual([
                ['TestFighter', mockCampaignName],
                ['TestFighter', mockCampaignName],
            ])
            // Ordered commit census: ability_use → spell damage → hp_change
            // (dynamic heal) → attack → weapon damage.
            const entries = logEntries()
            expect(entries[0]).toMatchObject({
                type: 'ability_use',
                description: 'War Magic: Expended a level 3 spell slot to cast "Vampiric Touch" at Wight 1.',
            })
            expect(entries[1]).toMatchObject({
                rollType: 'damage',
                name: 'Vampiric Touch (Wight 1)',
                formula: '3d6 (spell attack hit)',
                total: 5,
                damageType: 'Necrotic',
                finalDamage: 5,
                isAutoHit: false,
            })
            expect(entries[2]).toEqual({
                type: 'hp_change',
                targetName: 'TestFighter',
                delta: 2,
                currentHp: 22,
                maxHp: 30,
                isHealing: true,
                sourceName: 'TestFighter',
                note: 'Vampiric Touch',
                formula: 'half_damage',
                timestamp: expect.any(Number),
            })
            // Both halves compose in the popup sentence.
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'War Magic',
                    automationType: 'war_magic_spell',
                    description: '<b>War Magic</b>: Cast <b>Vampiric Touch</b> (level 3 spell slot expended) at <b>Wight 1</b>. Spell dealt <b>5</b> Necrotic damage. Spell healed <b>2</b> hit points.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage',
                    automation: action.automation,
                },
            })
        })

        it('dispatches NO dynamic heal on a missed spell attack — half of nothing is nothing', async () => {
            setupConfirm({ spells: [vampiricTouch], slots: 3 })
            rollD20.mockReturnValueOnce(1) // spell attack natural 1 → auto-miss; the weapon rider rolls the default 15

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks, spellAbilities: { toHit: 7 } }), mockCampaignName, 'Vampiric Touch')

            // Weapon only: no spell damage, no heal, no heal chokepoint call.
            expect(applyDamageToTarget.mock.calls).toEqual([
                [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
            ])
            expect(applyHealingToTarget.mock.calls).toEqual([])
            expect(logEntries().some(e => e.type === 'hp_change')).toBe(false)
            expect(result.payload.description).toBe('<b>War Magic</b>: Cast <b>Vampiric Touch</b> (level 3 spell slot expended) at <b>Wight 1</b>. Spell dealt no damage.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage')
        })

        // fixpass#660 (??-raw face — the #628/#646/#652 family law): the
        // engine-refusal leg of resolveWarMagicSpellDamage. The retired
        // `applyResult?.finalDamage ?? spellDamage` claimed the RAW rolled 15
        // (Magic Missile's three darts) on a null applyResult — a 'Spell dealt
        // 15' popup + damage log row + invisibility break for damage the engine
        // NEVER applied. The honest read (resolveAppliedDamage) is null on
        // refusal: no claim anywhere. fixpass#667 extended the SAME contract to
        // the weapon leg (INTERCEPT-BLIND face class): the retired
        // `applyResult?.finalDamage || 0` fabricated a resolved zero there too
        // — the null face now claims NOTHING on either leg.
        it('claims no damage on an engine refusal — no popup claim, no damage numbers, no invisibility break', async () => {
            setupConfirm()
            applyDamageToTarget.mockResolvedValue(null)
            const consoleSpy = vi.spyOn(console, 'error')

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Magic Missile')

            expect(applyDamageToTarget).toHaveBeenCalled()
            // The fleet honest-null contract speaks for the refusal — once per
            // leg (spell + weapon), both loud...
            expect(consoleSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.')
            // ...and the handler claims NOTHING for either leg: no 'Spell
            // dealt N' sentence, no spell damage row, no weapon damage number
            // in the popup (the null face claims nothing, never a fabricated
            // zero), no invisibility break.
            expect(result.payload.description).toBe('<b>War Magic</b>: Cast <b>Magic Missile</b> (level 1 spell slot expended) at <b>Wight 1</b>. Spell dealt no damage.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12')
            expect(logEntries().some(e => e.name === 'Magic Missile (Wight 1)')).toBe(false)
            // The weapon damage row still commits (the roll happened) but its
            // finalDamage is the honest null — no fabricated zero.
            expect(logEntries().find(e => e.rollType === 'damage' && e.name === 'War Magic (weapon attack)')).toMatchObject({ finalDamage: null })
            expect(endInvisibilityOnHostileAction.mock.calls).toEqual([])

            consoleSpy.mockRestore()
        })

        // fixpass#667 (INTERCEPT-BLIND face class): the weapon leg on an
        // INTERCEPTED row — the engine APPLIED the damage, then a feature
        // intercepted the drop-to-0 (applyDamage.js:852 stamps damageDealt on
        // every intercept row; the synchronous interceptors' spread leaves a
        // DECOY finalDamage: 0). The dealt amount belongs to the claim: the
        // damage row, the popup, AND the invisibility break all ride
        // damageDealt — a hostile action that dealt damage broke it.
        it('claims the INTERCEPTED weapon damage (damageDealt) — damage row, popup, and invisibility break ride the dealt amount, never the decoy finalDamage: 0', async () => {
            setupConfirm()
            // Spell leg resolves normally (15 Force); the weapon leg (raw 5)
            // lands on a Relentless Endurance intercept row.
            applyDamageToTarget
                .mockResolvedValueOnce({ finalDamage: 15 })
                .mockResolvedValueOnce({ newHp: 1, intercepted: true, finalDamage: 0, damageDealt: 5, oldHp: 50, interceptedFeature: 'Relentless Endurance' })

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Magic Missile')

            // The weapon damage row + popup claim the intercept's DEALT 5 —
            // the decoy finalDamage: 0 never surfaces.
            expect(logEntries().find(e => e.rollType === 'damage' && e.name === 'War Magic (weapon attack)')).toMatchObject({ finalDamage: 5, total: 5 })
            expect(result.payload.description).toContain('Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage')
            // The intercept mitigated the drop-to-0, NOT the application: a
            // hostile action that dealt damage still breaks invisibility —
            // spell leg + weapon leg, two breaks.
            expect(endInvisibilityOnHostileAction.mock.calls).toEqual([
                ['TestFighter', mockCampaignName],
                ['TestFighter', mockCampaignName],
            ])
        })

        // No-fallback law (charter Class A — fixpass#1051, the #1047 A13
        // roll-tail shape): the weapon rider's `rollResult?.total || 0` tail
        // FABRICATED a 0-damage roll for an unparseable damage formula (the
        // #945 contract returns NULL — "must never fabricate a {total: 0}
        // roll"). The weapon leg now refuses: loud console.error, NO apply
        // call, NO damage row, and the popup weapon line claims NOTHING (the
        // honest-null face — never a fabricated zero indistinguishable from a
        // real immunity 0). The attack roll is real and still logs; the slot
        // stays paid (the spell resolved). Detect Magic (damage-less) keeps
        // the weapon rider the ONLY roll lane.
        it('refuses the weapon damage roll on a corrupt formula — no apply, no damage row, no popup damage claim', async () => {
            setupConfirm({ spells: [detectMagic] })
            rollExpression.mockReturnValue(null)
            const consoleSpy = vi.spyOn(console, 'error')

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Detect Magic')

            expect(consoleSpy).toHaveBeenCalledWith('[warMagicSpellHandler] Refusing weapon damage roll — rollExpression returned no valid result (unparseable damage formula):', '1d6+2', null)
            // Zero writes on the corrupt face: the apply never runs, no damage
            // row commits (the roll never happened).
            expect(applyDamageToTarget).not.toHaveBeenCalled()
            expect(logEntries().some(e => e.rollType === 'damage')).toBe(false)
            // The attack roll is real and still logs; the slot stays paid.
            expect(logEntries().some(e => e.rollType === 'attack' && e.name === 'War Magic (weapon attack)')).toBe(true)
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'spell_slots_level_1', 2, mockCampaignName)
            // The popup weapon line claims NOTHING for the damage face.
            expect(result.payload.description).toBe('<b>War Magic</b>: Cast <b>Detect Magic</b> (level 1 spell slot expended) at <b>Wight 1</b>.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12')
            // No invisibility break — the weapon leg dealt nothing.
            expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled()

            consoleSpy.mockRestore()
        })

        // PP48 legal-0: a LEGAL total: 0 weapon roll (die 1 + modifier -1) is
        // a real roll — it rides through untouched: the apply runs with raw 0,
        // the damage row commits with total/finalDamage 0, no refusal fires.
        it('rides a legal total: 0 weapon roll through untouched — no refusal, the apply runs with raw 0', async () => {
            setupConfirm({ spells: [detectMagic] })
            rollExpression.mockReturnValue({ total: 0, rolls: [1], modifier: -1 })
            const consoleSpy = vi.spyOn(console, 'error')

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Detect Magic')

            expect(consoleSpy).not.toHaveBeenCalled()
            expect(applyDamageToTarget).toHaveBeenCalledWith(combatSummary, 'Wight 1', 0, ['Piercing'], applyOpts)
            expect(logEntries().find(e => e.rollType === 'damage' && e.name === 'War Magic (weapon attack)')).toMatchObject({ total: 0, finalDamage: 0, rolls: [1], modifier: -1 })
            expect(result.payload.description).toContain('Hit — d20(15) + 5 = 20 vs AC 12, 0 Piercing damage')

            consoleSpy.mockRestore()
        })

        // fixpass#660 (??-raw face, siphon-heal leg): on an engine refusal the
        // fabricated RAW finalDamage fed the 'half_damage' dispatch — Vampiric
        // Touch healed floor(raw/2) for damage that was NEVER applied. The
        // honest null reaches the dynamic-heal dispatch, which refuses a
        // non-finite finalDamage loudly per its own no-fallback law: NO heal,
        // NO hp_change row, NO 'Spell healed' sentence.
        it('dispatches NO siphon heal on an engine refusal — the half_damage dispatch refuses the null loudly', async () => {
            setupConfirm({ spells: [vampiricTouch], slots: 3 })
            applyDamageToTarget.mockResolvedValue(null)
            const consoleSpy = vi.spyOn(console, 'error')

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks, spellAbilities: { toHit: 7 } }), mockCampaignName, 'Vampiric Touch')

            expect(applyDamageToTarget).toHaveBeenCalled()
            expect(consoleSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.')
            // The dynamic-heal capability's own no-fallback law refuses the
            // non-finite finalDamage — no heal amount fabricated.
            expect(consoleSpy).toHaveBeenCalledWith('[dynamicHeal] half_damage heal refused: finalDamage is not finite (null) — no heal amount fabricated.')
            expect(applyHealingToTarget.mock.calls).toEqual([])
            expect(logEntries().some(e => e.type === 'hp_change')).toBe(false)
            expect(result.payload.description).toContain('Spell dealt no damage.')
            expect(result.payload.description).not.toContain('Spell healed')

            consoleSpy.mockRestore()
        })

        // B3-1 (owner ruling 2026-12-20, fixpass#394 follow-on 1): the corrupt
        // face (unresolvable heal expression = developer/data issue) is
        // console-only per family law (the #810/PP143 guard idiom) — the
        // retired 'war_magic_refused'/'unresolved_heal_expression' row
        // surfaced the data hole to the player. The genuine confirm-time
        // refusal gates (popup + census row, refusalRow above) stay untouched.
        it('loud-skips a heal spell whose expression resolves to nothing — corrupt face console-only: slot stays spent, ZERO refusal rows, weapon still fires', async () => {
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
            setupConfirm({ spells: [{ ...cureWounds, name: 'Broken Heal', heal_at_slot_level: {} }] })

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Broken Heal')

            // Slot stays spent (paid before resolution); the loud console.error
            // names the hole — the corrupt face's ONLY surface.
            expect(setRuntimeValue.mock.calls).toEqual([['TestFighter', 'spell_slots_level_1', 2, mockCampaignName]])
            expect(spy).toHaveBeenCalledWith(expect.stringContaining('Broken Heal'))
            // Zero player-facing refusal rows: a corrupt store is NOT a
            // war_magic_refused face (PP143 family law).
            expect(logEntries().filter(e => e.automationType === 'war_magic_refused')).toEqual([])
            // Zero heal writes: the chokepoint never runs, no heal formula rolls.
            expect(applyHealingToTarget.mock.calls).toEqual([])
            expect(rollExpression.mock.calls).toEqual([['1d6+2']])
            // Weapon rider still fires.
            expect(applyDamageToTarget.mock.calls).toEqual([
                [combatSummary, 'Wight 1', 5, ['Piercing'], applyOpts],
            ])
            // The cast popup is the honest execution report (slot paid, nothing
            // healed, weapon fired) — not a refusal surface, so it stays.
            expect(result.payload.description).toBe('<b>War Magic</b>: Cast <b>Broken Heal</b> (level 1 spell slot expended) at <b>Wight 1</b>. Spell healed no hit points.<br/>Weapon attack: Hit — d20(15) + 5 = 20 vs AC 12, 5 Piercing damage')
            spy.mockRestore()
        })

        it('falls back to the character slot table when the runtime slot key is unset', async () => {
            setupConfirm({ slots: null })

            const result = await confirmWarMagicSpell(
                makeAction(),
                makePlayerStats({ spellAbilities: { spell_slots_level_1: 2 }, attacks }),
                mockCampaignName,
                'Magic Missile'
            )

            // 2 (table max) - 1 paid at the runtime key.
            expect(setRuntimeValue.mock.calls).toEqual([['TestFighter', 'spell_slots_level_1', 1, mockCampaignName]])
            expect(result.type).toBe('popup')
        })

        it.each([
            {
                label: 'a natural 1',
                d20: 1,
                weaponLine: 'Weapon attack: Miss — d20(1) + 5 = 6 vs AC 12',
                expectedRolls: [['1d4 + 1'], ['1d4 + 1'], ['1d4 + 1']],
                expectedApply: [
                    [combatSummary, 'Wight 1', 15, ['Force'], applyOpts],
                ],
            },
            {
                label: 'a critical hit',
                d20: 20,
                weaponLine: 'Weapon attack: CRITICAL HIT — d20(20) + 5 = 25 vs AC 12, 12 Piercing damage',
                expectedRolls: [['1d4 + 1'], ['1d4 + 1'], ['1d4 + 1']],
                expectedApply: [
                    [combatSummary, 'Wight 1', 15, ['Force'], applyOpts],
                    [combatSummary, 'Wight 1', 12, ['Piercing'], applyOpts],
                ],
                expectedDoubled: [['1d6+2']],
            },
        ])('rolls the weapon rider arms: $label (spell damage resolves either way)', async ({ d20, weaponLine, expectedRolls, expectedApply, expectedDoubled }) => {
            setupConfirm()
            rollD20.mockReturnValue(d20)

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Magic Missile')

            expect(rollExpression.mock.calls).toEqual(expectedRolls)
            expect(rollExpressionDoubled.mock.calls).toEqual(expectedDoubled || [])
            expect(applyDamageToTarget.mock.calls).toEqual(expectedApply)
            expect(result.payload.description).toBe('<b>War Magic</b>: Cast <b>Magic Missile</b> (level 1 spell slot expended) at <b>Wight 1</b>. Spell dealt <b>15</b> Force damage.<br/>' + weaponLine)
        })

        it('does not throw when addEntry rejects', async () => {
            setupConfirm()
            addEntry.mockRejectedValue(new Error('log failed'))

            const result = await confirmWarMagicSpell(makeAction(), makePlayerStats({ attacks }), mockCampaignName, 'Magic Missile')

            expect(result.type).toBe('popup')
            expect(result.payload.type).toBe('automation_info')
        })
    })
})