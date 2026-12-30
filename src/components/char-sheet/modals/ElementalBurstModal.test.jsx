// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 17:48:59
/**
 * ElementalBurstModal — single-file lane (jsx:1-128, the whole modal). No siblings: this is the
 * ONLY lane for ElementalBurst (elementalBurstHandler.test.js owns how the modal is OPENED;
 * CharActionModals.async-confirm-handlers.test.jsx MOCKS this component, never tests it).
 * The modal is a two-phase pass-through: element-type chooser → payload snapshot →
 * SaveAttackAoeModal handoff. Lanes that own the other side of each seam:
 * - SaveAttackAoeModal.* (46 lanes) — everything INSIDE the AOE modal (saves, damage, targets).
 *   Consumed here ONLY as a captured boundary: exact payload shape, identities, DC, die, phase gate.
 *   Its corrupt-damage-gate lane owns the refusal face for '3d0'/'3dundefined' payloads.
 * - savePrompt.test.js — buildSaveDc arithmetic with a MOCKED modifier (:132-147, negative arm
 *   :135) and numeric passthrough (:175-177). The REAL getAbilityModifier chain
 *   (abilityLookup.js:22 `?? 0` negative survival) and the validate-first proficiency guard
 *   (savePrompt.js:45-50 validatedProficiency — Class A loud refusal, #2 formula family)
 *   have NO other integration pin — this file is the only lane that executes
 *   the real chain (modal → buildSaveDc → real getAbilityModifier).
 * - useOverlayEntranceFocus — its own hook lane; not pinned here.
 *
 * Owned here (nothing else can show it):
 * - Element-phase exact copy (DC sentence, note sentence, header, five buttons + icons in authored
 *   order), DC resolution arms via the row's saveDc token → buildSaveDc (B2-6: real-chain
 *   negative-DEX survival, loudly-refused proficiency → honest null abstain (A3), WIS token-read
 *   proving the modal consumes buildSaveDc output instead of re-deriving inline),
 *   martial-arts-die
 *   (level-varying die; absent/0-byte die ride through BOTH surfaces with NO d4 fabrication), the
 *   synchronous element→aoe commit (processing phase is UNOBSERVABLE — one act flush, zero
 *   stranded frames), the full-shape payload toEqual + reference identity (#1890:
 *   action/playerStats forwarded BY IDENTITY, frozen fixtures prove inertness), live-vs-snapshot
 *   split (characters prop is LIVE through rerenders; the payload is frozen), exact full-line
 *   addEntry payloads (byte-exact description + frozen timestamp, synchronous, campaign/action
 *   names route verbatim), Cancel/overlay/close wiring asymmetry (Cancel forwards the click
 *   event; AOE close strips args).
 *
 * CLUSTER AUDIT (run2#1978 handoff, three predicted classes — all CLEAN on this component):
 * - Unreachable modal mocks: none. SaveAttackAoeModal is the phase-'aoe' mount and IS reached by
 *   every chooseType flow; logService.addEntry is called at jsx:42. Nothing mocked is dead.
 * - setCombatSummaryCache phantom: N/A — the component imports NO combatData module at all
 *   (imports are logService, buildSaveDc, SaveAttackAoeModal, useOverlayEntranceFocus only).
 * - applyDamage mirror overrides: N/A — the AOE mock is a render-capture stub (call-args
 *   census), it re-implements zero rules math.
 * - Double-roll redisplay (rolls!=total): N/A — this modal renders no save-result summary;
 *   result display is entirely SaveAttackAoeModal's surface.
 *
 * TRIMMED (2026-11-27 audit; same-branch deletions with rationale, 50 tests → 33):
 * - 'is inert on frozen props' — exact duplicate of the full-shape payload test's toBe identity
 *   pins for action/playerStats.
 * - DC it.each 3 operand arms → 1 arm (dex 6/prof 4 → 18): all three arms exercised the ONE
 *   expression `8 + dex + proficiency`; the kept arm varies BOTH operands to a sum (18) distinct
 *   from base (15), proving neither operand is ignored. Base 15 is pinned by the mount copy test.
 * - DC it.each 4 default-abilities arms → 2: 'empty array' and 'Dexterity without bonus' land on
 *   the identical undefined→`|| 0` branch already proven by 'no Dexterity entry' (find miss) and
 *   'undefined abilities' (`?.` chain on abilities itself).
 * - 'proficiency 0' arm — same output (12) and same coercion branch as 'proficiency null'.
 * - 'the computed DC is the numeric saveDc 18 in the payload' — saveDc COMPUTATION is pinned by
 *   the NaN flag arm (varied proficiency → payload NaN) and saveDc 15 lands in the full-shape
 *   payload toEqual; the 18-arm re-ran an already-pinned branch.
 * - Martial-die arms 'level 5 → d4 (base)' (exact duplicate of the mount note-sentence test) and
 *   'class {} → d4' (class_levels undefined → `|| []` find-miss — same branch as 'level 99, []').
 * - DAMAGE_TYPES it.each (5 renders × identical template) → ONE Cold arm: description is one
 *   interpolation already byte-pinned by the Fire test, damageType is one `toLowerCase()` path;
 *   the five NAMES are census-pinned by the ordered button test.
 * - Object.keys() JSX-order census — absorbed: full-shape toEqual demands the identical key SET
 *   (missing/renamed keys fail); spread ORDER is not a contract (child destructures).
 * - 'characters defaults to null' — absorbed into the full-shape toEqual (characters: null); its
 *   rendered-span check asserted the MOCK's own template, not the component.
 * - 'second click structurally impossible' — subsumed by the detached-node re-click test (a
 *   strictly stronger double-fire detector) + the transition test's button-gone assertion.
 * - overlay-background click + modal-content click → merged (one render, both nodes clicked —
 *   both are the same no-listener absence witness).
 * - Log-commit test 1: mockImplementation campaign-capture array dropped — full-args
 *   toEqual([CAMPAIGN, entry]) pins the campaign argument identically (call-only mirrors #1964).
 * - objectContaining rows → exact full entries (markup test, custom-campaign test): every
 *   remaining entry pin is a complete 5-key toEqual; every pin below fails if its owned byte
 *   changes (masked-row pass #1962).
 *
 * TRIMMED (2026-12-24 audit; lower-layer duplicates + same-branch/vacuous deletions):
 * - DC it.each default-abilities arms (undefined abilities / no Dexterity → DC 11) —
 *   getAbilityModifier's `?? 0` missing-default is owned by the REAL-function contract
 *   lane (automationService.test-utils.mocks.test.js:73-85); base DC 15 already proves
 *   the modal forwards playerStats.abilities through buildSaveDc unchanged.
 * - 'DC 18 (DEX 6 + PROF 4)' — pure `8 + mod + prof` re-test; base DC 15 proves both
 *   operands flow (either dropped ≠ 15) and savePrompt.test.js:127-142 pins the sum.
 * - 'proficiency null' — same buildSaveDc `|| 0` branch as 'proficiency undefined',
 *   which is strictly stronger (also pins the payload saveDc).
 * - Martial-die 'find() takes the FIRST matching level' arm — JS `.find()` tiebreak,
 *   not modal logic.
 * - 'resolved die reaches the payload as 3d8 at level 17' — the level-17 NOTE arm proves
 *   the die resolves to d8; the payload formula `3d${die}` is pinned by base '3d4' +
 *   absent '3dundefined' + 0-byte '3d0' (three values, two of them the no-fab edges).
 * - Absent-die note 'no class_levels entry matches' arm — folded into 'class undefined'
 *   (identical "3d" output); the find-miss guard stays pinned payload-side ('3dundefined'),
 *   the `class?.` guard note-side.
 * - 'markup in an action name is passed RAW' — the component NEVER renders action.name
 *   (header is hardcoded), so the no-HTML-sink leg was vacuous and the aoe-action leg
 *   tested the SaveAttackAoeModal MOCK (action identity is already pinned by the
 *   custom-action test); only the trivially-true raw-log-name leg remained. AOE mock
 *   trimmed to its used render surface (container testid + Close button) — every payload
 *   value is pinned on call-args via aoeProps(), never the mock's DOM.
 *
 * TRIMMED (2026-12-26 audit; 29 → 21 — same-branch merges, lower-layer duplicates,
 * mock-artifact pin removed, one guard leg strengthened):
 * - Mount copy tests (DC sentence + 3d4 note) → ONE exact-copy test: same render, two exact
 *   toBe legs; each contract keeps its own assertion line and failure message.
 * - 'numeric row contract rides the same lane (DC 17 verbatim)' — savePrompt.test.js:175-177
 *   pins numeric passthrough outright, and the WIS arm already proves the modal consumes
 *   buildSaveDc output instead of re-deriving inline (inline DEX math would yield 15, not 16).
 * - Martial-die 0-byte + absent-die note/payload pairs → ONE test per edge asserting BOTH
 *   surfaces (note copy + payload) in a single render: resolveMartialArtsDie is shared, so one
 *   fixture pins both faces of the no-fabrication law. The absent arm now uses the
 *   class-undefined fixture ONLY — it exercises the `class?.` guard AND the `|| []` fallback
 *   AND the find-miss (removing either guard throws there), strictly stronger than the
 *   empty-class_levels shape whose only unique claim — find on [] misses — is JS semantics.
 * - Log tests (Fire entry + Cold entry) → ONE Cold-entry test: the description is one
 *   type-independent interpolation, and Cold (not Fire) falsifies a hardcoded 'Chose Fire
 *   damage type.'; the payload damageType lowercase path stays pinned by the full-shape
 *   toEqual ('fire'). Custom-campaign + custom-action tests → ONE verbatim-routing test (both
 *   probes are the same "inputs route verbatim, never constants" claim); the payload
 *   action-identity line dropped — the full-shape toEqual's toBe already pins identity
 *   forwarding (same for the nameless-action test's identity line).
 * - Rejection test's `saveDc 15` leg dropped — the AOE-commit-not-blocked claim is proven by
 *   modal presence + damageType; saveDc belongs to the full-shape toEqual.
 * - 're-clicking a detached button node dispatches nothing' — React's detached-node
 *   semantics, not component logic: the flush test proves the chooser unmounts (buttons gone,
 *   overlay gone), from which double-fire immunity follows structurally.
 * - 'double AOE-close forwards TWICE' FLAG pin — MOCK ARTIFACT, removed: the real parent
 *   unmounts the modal on close (CharActionModals.SecondaryModals.jsx:366
 *   setModalState({ elementalBurstModal: null })) and that handler is idempotent, so no
 *   production surface can observe a second forward; the mock simply never unmounts. The
 *   REAL asymmetry — handleAoeClose strips args while Cancel forwards the event — stays
 *   pinned by the single-close tests.
 * - Undefined-action edge test STRENGTHENED: the honest "(DC )." abstain copy is now asserted
 *   (React renders null as nothing), making the #629 absent-renders-null guard leg observable
 *   at the copy surface instead of only render-safe.
 *
 * FLAGS (pinned or probe-verified; product fixes belong to the component, not this lane;
 * line refs re-verified against current component bytes 2026-12-26):
 * - jsx:40 + jsx:45-46 (PROBE-VERIFIED live 2026-10-17): clicking a damage type with `action`
 *   undefined throws TypeError "Cannot read properties of undefined (reading 'name')" inside the
 *   async handleTypeChoice AFTER setPhase('processing') has committed (:40). Result: SILENT
 *   STRAND — modal renders null (:125; phase 'processing', payload null), Cancel is gone, nothing
 *   is logged, the rejection is unhandled. Pinned as far as safely possible (safe-undefined
 *   render + honest "(DC )." abstain copy, :edge-cases — the render itself stays safe under B2-6
 *   via the `action?.automation` guard at :37); the click itself would fail the run at vitest's
 *   unhandled-rejection collector. Product fix: guard `action?.name` or render Cancel during
 *   'processing'.
 * - jsx:79: header hardcodes 'Elemental Burst' even for custom action names — custom names appear
 *   ONLY in the log and payload. Pinned below; harmless but silently drifts from the action label.
 * - jsx:82: the DC sentence hardcodes the WORD 'Dexterity' even when the row's saveAbility names
 *   another ability — the WIS arm pins the DC following the row (16) while the copy still reads
 *   'Dexterity saving throw'. Harmless in production (elemental burst rows are always DEX per
 *   owner ruling B2-6) but the same hardcode family as the header.
 * - B2-6 (owner ruling: DEX) — the inline `8 + DEX + proficiency` computation (old jsx:37/:71)
 *   is GONE: the DC is derived ONCE at :37 via buildSaveDc(action.automation, playerStats) — the
 *   canonical resolution lane reading the row's saveDc token — and feeds BOTH the copy (:82) and
 *   the payload (:59). Proficiency is validate-first (Class A, gated item 2 — #2 formula family):
 *   the retired `|| 0` fabrication tail is STRUCK — validatedProficiency (savePrompt.js:45-50)
 *   refuses a corrupt/absent PB with a loud console.error + the #481 honest NULL: A3 (owner
 *   ruling 2026-12-29, landed) struck the DC-10 sentinel idiom too; the undefined-proficiency
 *   arm pins the honest null on BOTH surfaces + the loud refusal (the old DC-12 fabrication
 *   pin — then the DC-10 sentinel pin — are flipped). A contract-less row (undefined action / no
 *   automation) abstains honestly (null — the #629 absent-renders-null idiom, :37 guard);
 *   production rows always carry automation.
 * - jsx:20-23 (fixpass#935, owner ruling 2026-12-21 THEME 1.1 — FLIPPED): the
 *   `classLevel?.martial_arts_die || 4` fabrication is DELETED — an absent/0 die rides through
 *   ABSENT ('3dundefined' / '3d0') to the shared SaveAttackAoeModal corrupt-damage gate, which
 *   refuses it loudly with zero writes (never a silent 0-damage roll after the Focus cost is
 *   paid). Both no-fab edges are pinned on BOTH surfaces; a negative ability bonus now survives
 *   via getAbilityModifier's `?? 0` (abilityLookup.js:22 — ?? defaults only nullish; −3 stays
 *   −3 → DC 8), pinned through the REAL chain (no lane mocks getAbilityModifier here).
 * - jsx:67-69: handleAoeClose strips args (`onClose()` with zero args) while Cancel
 *   (`onClick={onClose}`, jsx:108) forwards the raw click event. Both arms pinned — the arg
 *   asymmetry is real. (The no-idempotency double-close flag is NOT pinned: unreachable in
 *   production — the parent unmounts on close, SecondaryModals.jsx:366.)
 * - The element-chooser block's inline styles (no-inline-styles house rule) —
 *   MIGRATED 2026-12-29 (inline-style sweep batch 2f): all three static style
 *   objects now live in ElementalBurstModal.css (elemental-burst-* classes,
 *   compound .sp-roll-btn.elemental-burst-element-btn for the buttons); this
 *   component ships ZERO inline styles. The icon className pin above gained the
 *   migrated elemental-burst-element-icon class (strongest-form update, never
 *   a deletion). This lane's render helpers use NO inline styles.
 *
 * Anti-vacuity: fixtures are deep-frozen (mutation attempts throw); payload action/playerStats
 * pinned by IDENTITY (toBe) inside a full-shape toEqual; Date.now frozen to FROZEN_TS — verified
 * stamping outlet at jsx:47 — so every timestamp in every exact entry is deterministic; exact
 * full-line text everywhere (no objectContaining on owned keys); role-scoped queries; fresh vi.fn
 * onClose per makeProps; afterEach mockReset + re-arm (never clearAllMocks); zero bare setTimeout
 * — the synchronous post-fireEvent assertions ARE the transition proof; waitFor ONLY for the
 * genuine addEntry-rejection .catch seam.
 */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ElementalBurstModal from './ElementalBurstModal.jsx';

// ── Mocks (both paths verified on disk; factory keys = the component's actual imports:
// { addEntry } from logService.js:274, default export from SaveAttackAoeModal.jsx) ──

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

// Captured boundary: every AOE render is recorded; the payload contract is pinned on call-args,
// its internals are SaveAttackAoeModal's 46 lanes. Zero AOE-internal logic — and zero rules
// math mirrors (#1978) — lives in this file.
vi.mock('./shared/SaveAttackAoeModal.jsx', () => ({
    // Capture boundary: vi.fn records every render's props — payload values are pinned on
    // CALL-ARGS via aoeProps() below, never the mock's DOM. The render surface only needs
    // the container testid (phase-presence checks) and the Close button (close-wiring tests).
    default: vi.fn(({ onClose }) => (
        <div data-testid="save-attack-aoe-modal">
            <button onClick={onClose}>Close AOE Modal</button>
        </div>
    )),
}));

// ── Re-import mocked modules ──

import * as logService from '../../../services/ui/logService.js';
import * as SaveAttackAoeModalMock from './shared/SaveAttackAoeModal.jsx';

// Stable stub implementation for afterEach re-arm (mockReset then re-arm, house rule).
const AOE_STUB = SaveAttackAoeModalMock.default.getMockImplementation();

// ── Fixtures (deep-frozen: the component MUST NOT mutate them; attempts throw) ──

const CAMPAIGN = 'test-campaign';
const PLAYER = 'Monk1';
const FROZEN_TS = 1737000000000;

// B2-6: the row's automation carries the saveDc contract (post-migration
// production shape: 'ability' token + DEX ability — the owner's DEX ruling).
// The modal resolves the DC via buildSaveDc(row token), never inline math.
const baseAction = Object.freeze({
    name: 'Elemental Burst',
    automation: Object.freeze({
        type: 'elemental_burst',
        saveType: 'DEX',
        saveDc: 'ability',
        saveAbility: 'DEX',
    }),
});

// DC = 8 + DEX 4 + PROF 3 = 15 (row token ability/DEX → buildSaveDc); martial die at level 5 = d4 → '3d4'.
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    proficiency: 3,
    abilities: Object.freeze([
        Object.freeze({ name: 'Strength', bonus: 2 }),
        Object.freeze({ name: 'Dexterity', bonus: 4 }),
        Object.freeze({ name: 'Constitution', bonus: 1 }),
        Object.freeze({ name: 'Intelligence', bonus: 0 }),
        Object.freeze({ name: 'Wisdom', bonus: 1 }),
        Object.freeze({ name: 'Charisma', bonus: 0 }),
    ]),
    class: Object.freeze({
        class_levels: Object.freeze([
            Object.freeze({ level: 1, martial_arts_die: 4 }),
            Object.freeze({ level: 2, martial_arts_die: 4 }),
            Object.freeze({ level: 3, martial_arts_die: 4 }),
            Object.freeze({ level: 4, martial_arts_die: 4 }),
            Object.freeze({ level: 5, martial_arts_die: 4 }),
        ]),
    }),
});

// Fresh vi.fn per render (house rule: no shared module-level onClose).
function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        ...overrides,
    };
}

// ── Helpers ──

function renderModal(props = {}) {
    const onClose = vi.fn();
    const utils = render(<ElementalBurstModal {...makeProps({ onClose, ...props })} />);
    return {
        onClose,
        ...utils,
        rerenderWith: (nextProps = {}) => utils.rerender(<ElementalBurstModal {...makeProps({ onClose, ...nextProps })} />),
    };
}

function chooseType(name) {
    fireEvent.click(screen.getByRole('button', { name }));
}

function statsWith(overrides = {}) {
    return Object.freeze({ ...basePlayerStats, ...overrides });
}

const LEVEL_17_CLASS = Object.freeze({ class_levels: Object.freeze([Object.freeze({ level: 17, martial_arts_die: 8 })]) });
const dexOnly = bonus => Object.freeze([Object.freeze({ name: 'Dexterity', bonus })]);

// Element-phase copy lives in exact textContent — no regex soup.
function descriptionLine(container) {
    return container.querySelector('.sp-body p').textContent;
}
function noteLine(container) {
    return container.querySelector('.sp-note').textContent;
}
const dcSentence = dc => `Choose a damage type for the elemental burst. Each creature in a 20-foot-radius sphere within 120 feet must make a Dexterity saving throw (DC ${dc}).`;
const noteSentence = die => `On a failed save, a creature takes 3d${die} damage of the chosen type. On a successful save, a creature takes half as much damage.`;

// Payload call-args of the Nth AOE render.
function aoeProps(call = 0) {
    return SaveAttackAoeModalMock.default.mock.calls[call][0];
}

const DAMAGE_TYPES = [
    { name: 'Acid', icon: 'fa-leaf' },
    { name: 'Cold', icon: 'fa-snowflake' },
    { name: 'Fire', icon: 'fa-fire' },
    { name: 'Lightning', icon: 'fa-bolt' },
    { name: 'Thunder', icon: 'fa-volume-high' },
];

// ── Setup / teardown ──

beforeEach(() => {
    // Date.now is a VERIFIED stamping outlet (jsx:47 timestamp field), so freezing is warranted.
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_TS);
});

// House rule: mockReset + re-arm (never clearAllMocks); AOE stub re-armed; spies restored.
// Every per-test addEntry override is re-baselined here (#1965).
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    SaveAttackAoeModalMock.default.mockReset().mockImplementation(AOE_STUB);
});

// ── Tests ──

describe('ElementalBurstModal', () => {
    describe('element phase — mount purity and exact copy', () => {
        it('renders the exact element-phase copy: DEX-save DC 15 sentence + 3d4 damage note (row token ability/DEX → 8 + DEX 4 + PROF 3)', () => {
            const { container } = renderModal();
            expect(descriptionLine(container)).toBe(dcSentence(15));
            expect(noteLine(container)).toBe(noteSentence(4));
        });

        it('renders all five damage buttons in authored order, each with its exact icon', () => {
            renderModal();
            const buttons = screen.getAllByRole('button');
            // 5 type buttons + Cancel — nothing else mounts in the chooser.
            expect(buttons.map(b => b.textContent.trim())).toEqual(['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder', 'Cancel']);
            for (const { name, icon } of DAMAGE_TYPES) {
                const btn = screen.getByRole('button', { name });
                expect(btn.querySelector('i').className).toBe(`fa-solid ${icon} elemental-burst-element-icon`);
            }
        });

        it('FLAG pinned: header hardcodes Elemental Burst even when the action has a custom name', () => {
            const { container } = renderModal({ action: Object.freeze({ name: 'Storm Palm' }) });
            expect(container.querySelector('.sp-header').textContent.trim()).toBe('Elemental Burst');
        });

        it('mounts inertly: zero addEntry calls, zero AOE renders, zero onClose calls', () => {
            const { onClose } = renderModal();
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(SaveAttackAoeModalMock.default).not.toHaveBeenCalled();
            expect(onClose).not.toHaveBeenCalled();
            expect(screen.queryByTestId('save-attack-aoe-modal')).toBeNull();
        });
    });

    describe("DC resolution — the row's saveDc token via buildSaveDc (B2-6)", () => {
        it('a NEGATIVE DEX bonus survives the REAL lookup chain — DEX -3 yields DC 8, not 11 (?? defaults only nullish)', () => {
            const { container } = renderModal({ playerStats: statsWith({ abilities: dexOnly(-3) }) });
            expect(descriptionLine(container)).toBe(dcSentence(8));
        });

        it('B2-6 FLIPPED (#2 book-true + A3 honest null): undefined proficiency is REFUSED by buildSaveDc — copy and payload are the honest null abstain ("(DC )" copy, saveDc null) with a loud console.error, never a fabricated DC', () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const { container } = renderModal({ playerStats: statsWith({ proficiency: undefined }) });
                // A3 (owner ruling 2026-12-29, landed): the retired DC-10 sentinel is
                // STRUCK — React renders the null DC as honest absence: "(DC )." copy.
                expect(descriptionLine(container)).toBe('Choose a damage type for the elemental burst. Each creature in a 20-foot-radius sphere within 120 feet must make a Dexterity saving throw (DC ).');
                chooseType('Fire');
                expect(aoeProps().saveDc).toBeNull();
                // The loud refusal (Class A, gated item 2 — #2 formula family): the
                // retired `|| 0` tail that fabricated DC 12 is STRUCK, and A3 struck
                // the DC-10 sentinel too — validatedProficiency (savePrompt.js:45-50)
                // names the corrupt face and returns the #481 honest NULL.
                expect(errSpy).toHaveBeenCalledWith(
                    '[buildSaveDc] automation "elemental_burst" has a missing or corrupt proficiency — refusing to fabricate a proficiency bonus (derived from level, +2..+6):',
                    PLAYER,
                    undefined
                );
            } finally {
                errSpy.mockRestore();
            }
        });

        it("B2-6 token-read: the DC follows the row's saveAbility — swapping the row's ability to WIS moves the DC off DEX (16, not 15; the modal never re-derives inline)", () => {
            const wisRow = Object.freeze({
                name: 'Elemental Burst',
                automation: Object.freeze({ type: 'elemental_burst', saveType: 'DEX', saveDc: 'ability', saveAbility: 'WIS' }),
            });
            const wisStats = statsWith({
                abilities: Object.freeze([
                    Object.freeze({ name: 'Dexterity', bonus: 4 }),
                    Object.freeze({ name: 'Wisdom', bonus: 5 }),
                ]),
            });
            const { container } = renderModal({ action: wisRow, playerStats: wisStats });
            expect(descriptionLine(container)).toBe(dcSentence(16));
        });
    });

    describe('martial arts die resolution (jsx:20-23)', () => {
        it('level-17 entry resolves d8 — the note follows the level-matched die', () => {
            const { container } = renderModal({ playerStats: statsWith({ level: 17, class: LEVEL_17_CLASS }) });
            expect(noteLine(container)).toBe(noteSentence(8));
        });

        // fixpass#935 (owner ruling 2026-12-21 THEME 1.1 — #929): the deleted
        // `|| 4` fabrication no longer launders an absent/0 die into d4 — the
        // junk rides through ABSENT to the shared SaveAttackAoeModal corrupt-
        // damage gate, which refuses it loudly with zero writes (that lane's
        // refusal pins own the gate face). Both no-fab edges are pinned on BOTH
        // surfaces in one render each: the chooser's `3d{die}` JSX interpolation
        // and the payload's `3d${die}` template literal share resolveMartial-
        // ArtsDie, so one fixture pins both faces.
        it('a 0-byte die rides BOTH surfaces as 3d0 — note copy and payload — no d4 fabrication', () => {
            const zeroDieClass = Object.freeze({ class_levels: Object.freeze([Object.freeze({ level: 5, martial_arts_die: 0 })]) });
            const { container } = renderModal({ playerStats: statsWith({ level: 5, class: zeroDieClass }) });
            expect(noteLine(container)).toBe(noteSentence(0));
            chooseType('Fire');
            expect(aoeProps().damage).toBe('3d0');
        });

        it('an absent die (class undefined) rides BOTH surfaces ABSENT — broken "3d" note, "3dundefined" payload — no d4 fabrication', () => {
            // The class-undefined fixture exercises the whole guard chain: `class?.`
            // short-circuit → `|| []` fallback → find-miss. Removing ANY guard
            // throws here; the outputs stay honestly absent on both surfaces.
            const { container } = renderModal({ playerStats: statsWith({ level: 5, class: undefined }) });
            expect(noteLine(container)).toBe('On a failed save, a creature takes 3d damage of the chosen type. On a successful save, a creature takes half as much damage.');
            chooseType('Fire');
            expect(aoeProps().damage).toBe('3dundefined');
        });
    });

    describe('log commit — exact full-line ability_use entries, dispatched synchronously', () => {
        it('clicking Cold calls addEntry ONCE, synchronously, with the byte-exact full entry (description interpolates the chosen type)', () => {
            renderModal();
            chooseType('Cold');
            // NO waitFor: the log call is synchronous inside handleTypeChoice (jsx:42).
            // Cold (not Fire) falsifies a hardcoded 'Chose Fire damage type.' description.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry.mock.calls[0]).toEqual([CAMPAIGN, {
                type: 'ability_use',
                characterName: PLAYER,
                abilityName: 'Elemental Burst',
                description: 'Elemental Burst: Chose Cold damage type.',
                timestamp: FROZEN_TS,
            }]);
        });

        it('a custom campaign name and custom action name route verbatim to the log entry and the payload campaignName', () => {
            const custom = Object.freeze({ name: 'Storm Palm Burst' });
            renderModal({ campaignName: 'Frostfall-clone-test', action: custom });
            chooseType('Cold');
            expect(logService.addEntry.mock.calls[0]).toEqual(['Frostfall-clone-test', {
                type: 'ability_use',
                characterName: PLAYER,
                abilityName: 'Storm Palm Burst',
                description: 'Storm Palm Burst: Chose Cold damage type.',
                timestamp: FROZEN_TS,
            }]);
            expect(aoeProps().campaignName).toBe('Frostfall-clone-test');
        });

        it('addEntry rejection logs the EXACT prefixed error once and never blocks the AOE commit', async () => {
            const err = new Error('network down');
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            logService.addEntry.mockRejectedValueOnce(err);
            renderModal();
            chooseType('Fire');
            // Commit is synchronous and independent of the log lane (jsx:42 never awaited).
            expect(screen.getByTestId('save-attack-aoe-modal')).toBeInTheDocument();
            expect(aoeProps().damageType).toBe('fire');
            // Genuine async seam: the .catch at jsx:48 lands on a microtask.
            await vi.waitFor(() => {
                expect(consoleSpy).toHaveBeenCalledWith('[ElementalBurstModal] Error logging type choice:', err);
            });
            expect(consoleSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('AOE payload contract (captured boundary — internals owned by SaveAttackAoeModal lanes)', () => {
        it('first AOE render receives the FULL exact payload: every key/value + identity forwards', () => {
            renderModal();
            chooseType('Fire');
            const props = aoeProps();
            // Full-shape toEqual (#1890): an identical key SET and values — renaming, dropping or
            // changing any key (shape/range/damage/saveType/dcSuccess/characters default) fails.
            expect(props).toEqual({
                action: baseAction,
                playerStats: basePlayerStats,
                campaignName: CAMPAIGN,
                shape: 'sphere',
                range: 20,
                damage: '3d4',
                damageType: 'fire',
                saveType: 'DEX',
                saveDc: 15,
                dcSuccess: 'half',
                characters: null,
                onClose: expect.any(Function),
            });
            // toEqual is recursive-equality; identity of the two pass-through objects is its own pin.
            expect(props.action).toBe(baseAction);
            expect(props.playerStats).toBe(basePlayerStats);
            // typeof-only onClose pin: behavior-owned below — the AOE-close test clicks the
            // mock's onClick={onClose} wire and proves the parent's fresh onClose fires.
        });

        it('SNAPSHOT vs LIVE: after selection, payload stays frozen but the characters prop stays live through rerenders', () => {
            const goblins = Object.freeze(['Goblin1']);
            const { rerenderWith } = renderModal({ characters: goblins });
            chooseType('Fire');
            expect(aoeProps(0).characters).toBe(goblins);

            // Rerender with a level-17 playerStats and NEW characters: the payload was snapshotted
            // at selection (still 3d4/DC 15/basePlayerStats by identity) while characters flows live.
            const elves = Object.freeze(['Elf1']);
            rerenderWith({
                characters: elves,
                playerStats: statsWith({ level: 17, class: LEVEL_17_CLASS }),
            });
            const props = aoeProps(1);
            expect(props.characters).toBe(elves);
            expect(props.damage).toBe('3d4');
            expect(props.saveDc).toBe(15);
            expect(props.playerStats).toBe(basePlayerStats);
            // No re-commit: the frozen payload never re-fires the chooser.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
        });
    });

    describe('phase machine — one synchronous commit, chooser unmounted on transition', () => {
        it('element→aoe lands in ONE act flush: buttons gone, AOE present, processing never observable', () => {
            renderModal();
            chooseType('Fire');
            // fireEvent wraps act: NO waitFor needed — the transition IS synchronous.
            expect(screen.getByTestId('save-attack-aoe-modal')).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull();
            expect(screen.queryByText(/Choose a damage type/)).toBeNull();
            expect(document.querySelector('.sp-overlay')).toBeNull();
            expect(SaveAttackAoeModalMock.default).toHaveBeenCalledTimes(1);
        });

        it('clicking the overlay backdrop and the modal content are both inert — no onClose, chooser intact', () => {
            const { container, onClose } = renderModal();
            fireEvent.click(document.querySelector('.sp-overlay'));
            fireEvent.click(document.querySelector('.sp-modal'));
            expect(onClose).not.toHaveBeenCalled();
            expect(container.querySelector('.sp-modal')).toBeInTheDocument();
            expect(screen.getAllByRole('button')).toHaveLength(6);
        });

        it('Cancel calls onClose ONCE and forwards the raw click event (jsx:108 asymmetry vs handleAoeClose)', () => {
            const { onClose } = renderModal();
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(onClose).toHaveBeenCalledTimes(1);
            expect(onClose.mock.calls[0][0].type).toBe('click');
        });

        it('AOE close forwards onClose EXACTLY ONCE with ZERO args (handleAoeClose strips the event, jsx:67-69)', () => {
            const { onClose } = renderModal();
            chooseType('Fire');
            fireEvent.click(screen.getByRole('button', { name: 'Close AOE Modal' }));
            expect(onClose).toHaveBeenCalledTimes(1);
            expect(onClose.mock.calls[0]).toEqual([]);
        });
    });

    describe('edge cases', () => {
        it('undefined action renders the full chooser safely with honest "(DC )" abstain copy — Cancel still wired', () => {
            // FLAG (probe-verified): CLICKING here strands the modal silently (jsx:45-46 throws
            // after setPhase('processing') at :40; unhandled rejection would fail the run — cannot
            // pin the click). Safe surface only: render + Cancel. The B2-6 guard at :37
            // (action?.automation ? buildSaveDc(...) : null) keeps the RENDER safe — and the DC
            // copy shows React's honest null-absence: "(DC )." (the #629 abstain idiom).
            const { container, onClose } = renderModal({ action: undefined });
            expect(document.querySelector('.sp-overlay')).toBeInTheDocument();
            expect(descriptionLine(container)).toContain('saving throw (DC ).');
            expect(screen.getAllByRole('button')).toHaveLength(6);
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(onClose).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).not.toHaveBeenCalled();
        });

        it('an action WITHOUT a name still commits: abilityName undefined, description "undefined:"', () => {
            const nameless = Object.freeze({});
            renderModal({ action: nameless });
            chooseType('Thunder');
            expect(logService.addEntry.mock.calls[0]).toEqual([CAMPAIGN, {
                type: 'ability_use',
                characterName: PLAYER,
                abilityName: undefined,
                description: 'undefined: Chose Thunder damage type.',
                timestamp: FROZEN_TS,
            }]);
        });
    });
});