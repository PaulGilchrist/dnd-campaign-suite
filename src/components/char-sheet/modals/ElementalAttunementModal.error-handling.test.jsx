// @maintained-by-ai 2026-12-22
/**
 * ElementalAttunementModal — REFUSAL FAMILY + rejection survival (fixpass#1058 flip).
 *
 * fixpass#1058 (ledger #26 — BOOK-TRUE completion, wave C): this lane used to pin the
 * fabricated manifestation's stranding faces — the map-load ERROR SCREEN (Retry/Cancel),
 * the resolve-FAILURE face (W10(a) family face 3), the #744-family external-clear
 * stranding (fixpass#816), the orphaned-prompt refusals, and the DC-contract refusal
 * face. None of those lanes exist in the book-true modal: a self-imbue loads no map,
 * resolves no saves, and prompts nobody — there is nothing to strand.
 *
 * The book-true refusal family, pinned here (EAQ-2 discipline — owner ruling
 * 2026-11-29: a refusal is console.error + a '<slug>_refused' campaign-log row + an
 * honest on-screen note, with ZERO state writes):
 *   1. duration refusal — an unparseable authored duration refuses BEFORE any write
 *      (no-clock law: never fabricate one);
 *   2. corrupt Focus Points — a non-finite stored bucket refuses loudly (the run2#360
 *      NaN gate: NaN <= 0 is false, so the gate must refuse on FINITENESS);
 *   3. empty Focus pool at commit — the TOCTOU backstop to the handler's open-gate;
 *   4. already-active at commit (S127 / #1139, charter Class A) — the CROSS-tab
 *      backstop: the modal opened while inactive, another activation landed before
 *      this commit ⇒ the stale commit refuses BEFORE the spend (no re-charge, no
 *      second clock);
 *   5. rejection survival — a rejecting addEntry (commit row OR refusal row) never
 *      crashes the lane: the commit still completes / the note still renders.
 *
 * Ownership map (siblings, do not duplicate):
 * - .test.jsx / .phase-flow.test.jsx — mount + commit writes.
 * - .duration-clock.test.jsx — the disk anchors + the DERIVATION proof (a re-authored
 *   duration re-shapes the clock) + the release-clock drain matrix.
 */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../services/ui/logService.js';
import * as expirations from '../../../services/rules/effects/expirations.js';

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';

const BOOK_DESCRIPTION = 'At the start of your turn, you can expend 1 Focus Point to imbue yourself with elemental energy. The energy lasts for 10 minutes or until you have the Incapacitated condition. You gain the following benefits while this feature is active. <ul><li><b>Reach.</b> When you make an Unarmed Strike, your reach is 10 feet greater than normal, as elemental energy extends from you.</li><li><b>Elemental Strikes.</b> Whenever you hit with your Unarmed Strike, you can cause it to deal your choice of Acid, Cold, Fire, Lightning, or Thunder damage rather than its normal damage type. When you deal one of these types with it, you can also force the target to make a Strength saving throw. On a failed save, you can move the target up to 10 feet toward or away from you, as elemental energy swirls around it.</li></ul>';

const baseAction = Object.freeze({
    name: 'Elemental Attunement',
    description: BOOK_DESCRIPTION,
    automation: Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', saveDc: 'ability', saveAbility: 'WIS' }),
});
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    class: Object.freeze({ class_levels: Object.freeze([{ level: 5, focus_points: 5 }]) }),
});

function seedFocusPoints(value) {
    runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? value : null));
}

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        ...overrides,
    };
}

function refusalRows() {
    return logService.addEntry.mock.calls
        .filter(([, e]) => e.automationType === 'elemental_attunement_refused');
}

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockReturnValue(null);
    runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    expirations.addExpiration.mockReset();
});

describe('ElementalAttunementModal — refusal family (EAQ-2)', () => {

    it('an unparseable authored duration refuses BEFORE any write — console.error + refusal row + honest note, zero spend/stamp/clock/close', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        seedFocusPoints(5);
        const subMinuteAction = Object.freeze({
            ...baseAction,
            automation: Object.freeze({ ...baseAction.automation, duration: '3_rounds' }),
        });
        const props = makeProps({ action: subMinuteAction });
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        // Loud: console.error names the feature + the authored duration byte.
        expect(errSpy).toHaveBeenCalledWith(
            '[ElementalAttunementModal] Elemental Attunement refused — the automation row carries no parseable ≥1-minute duration (authored duration byte: "3_rounds"). No effect applied — no Focus Point spent, no state stamped, no clock armed.',
        );
        // Table-visible refusal row (the ONLY write on the path).
        const rows = refusalRows();
        expect(rows).toHaveLength(1);
        expect(rows[0][0]).toBe(CAMPAIGN);
        expect(rows[0][1]).toMatchObject({
            type: 'automation',
            automationType: 'elemental_attunement_refused',
            characterName: PLAYER,
            abilityName: 'Elemental Attunement',
        });
        expect(rows[0][1].description).toContain('no parseable ≥1-minute duration');
        expect(rows[0][1].description).toContain('authored duration byte: "3_rounds"');
        expect(rows[0][1].description).toContain('No effect applied');
        // Honest on-screen note; the modal stays open (Cancel is the exit).
        expect(screen.getByText('The automation row carries no parseable ≥1-minute duration. Nothing was spent or stamped — cancel to close.')).toBeInTheDocument();
        // Zero state writes: no spend, no flag, no clock, no close.
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    it('a corrupt (non-finite) Focus Points bucket refuses loudly — the run2#360 NaN gate, zero writes', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        seedFocusPoints('abc'); // Number('abc') → NaN; NaN <= 0 is FALSE — finiteness must gate
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        expect(errSpy).toHaveBeenCalledWith(
            '[ElementalAttunementModal] Refusing Focus Point spend — stored focusPoints is not a finite number:',
            PLAYER,
        );
        const rows = refusalRows();
        expect(rows).toHaveLength(1);
        expect(rows[0][1].description).toContain('not a finite number');
        expect(rows[0][1].description).toContain('No effect applied');
        expect(screen.getByText('The stored Focus Points counter is not a finite number. Nothing was spent or stamped — cancel to close.')).toBeInTheDocument();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    it('an empty Focus pool at commit refuses — the TOCTOU backstop to the handler open-gate, zero writes', () => {
        seedFocusPoints(0);
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        const rows = refusalRows();
        expect(rows).toHaveLength(1);
        expect(rows[0][1].description).toContain('No Focus Points remaining');
        expect(rows[0][1].description).toContain('No effect applied');
        expect(screen.getByText('No Focus Points remaining. Nothing was spent or stamped — cancel to close.')).toBeInTheDocument();
        // The spend must never write a negative pool.
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    // S127 / #1139 (charter Class A — the commit-time validate-first re-check):
    // the handler gates elementalAttunementActive at OPEN time, but the modal can
    // be opened while INACTIVE and another activation lands from a different
    // tab/device before this commit (the player lane is every-origin writable —
    // owner ruling 2026-12-07; "not an editor-lane race"). The commit-time
    // re-read refuses the stale modal BEFORE the spend — addExpiration APPENDS,
    // so an unguarded stale commit would re-charge 1 FP AND queue a SECOND clock.
    it('an attunement already active at commit refuses BEFORE the spend — the cross-tab re-charge backstop: zero spend/stamp/clock/close even with a valid pool', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 5 : key === 'elementalAttunementActive' ? true : null));
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        // The commit-time re-read happened — the flag was consulted at commit.
        expect(runtime.getRuntimeValue).toHaveBeenCalledWith(PLAYER, 'elementalAttunementActive', CAMPAIGN);
        // Loud refusal (the raiseRefusal idiom — console + table-visible row + note).
        expect(errSpy).toHaveBeenCalledWith(
            '[ElementalAttunementModal] Elemental Attunement refused — Elemental Attunement is already active — this modal opened while the attunement was inactive and another activation landed before this commit. No effect applied — no Focus Point spent, no state stamped, no clock armed.',
        );
        // Table-visible refusal row (the ONLY write on the path).
        const rows = refusalRows();
        expect(rows).toHaveLength(1);
        expect(rows[0][0]).toBe(CAMPAIGN);
        expect(rows[0][1]).toMatchObject({
            type: 'automation',
            automationType: 'elemental_attunement_refused',
            characterName: PLAYER,
            abilityName: 'Elemental Attunement',
        });
        expect(rows[0][1].description).toContain('already active');
        expect(rows[0][1].description).toContain('No effect applied');
        // Honest on-screen note; the modal stays open (Cancel is the exit).
        expect(screen.getByText('Elemental Attunement is already active. Nothing was spent or stamped — cancel to close.')).toBeInTheDocument();
        // ZERO state writes: no spend, no flag re-stamp, no second clock, no close.
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    it('the re-check precedes the pool face — an already-active attunement with an EMPTY pool still refuses on the stale-modal face, never the Focus-Points face', () => {
        runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 0 : key === 'elementalAttunementActive' ? true : null));
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        // The flag re-check runs BEFORE the FP spend gates (the #1139 fix shape:
        // "re-read elementalAttunementActive before the FP spend") — the stale-
        // modal face is the most specific defect, so it names the refusal.
        const rows = refusalRows();
        expect(rows).toHaveLength(1);
        expect(rows[0][1].description).toContain('already active');
        expect(rows[0][1].description).not.toContain('No Focus Points remaining');
        expect(screen.getByText('Elemental Attunement is already active. Nothing was spent or stamped — cancel to close.')).toBeInTheDocument();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    it('a rejecting addEntry never breaks the commit — the spend/flag/clock/close all stand', async () => {
        seedFocusPoints(5);
        logService.addEntry.mockRejectedValue(new Error('log down'));
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
        // Let the rejected addEntry promise settle (the modal's .catch swallows it).
        await Promise.resolve();

        expect(runtime.setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'focusPoints', 4, CAMPAIGN);
        expect(runtime.setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'elementalAttunementActive', true, CAMPAIGN);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    it('a rejecting refusal row never breaks the refusal — the note still renders', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        seedFocusPoints(5);
        logService.addEntry.mockRejectedValue(new Error('log down'));
        const subMinuteAction = Object.freeze({
            ...baseAction,
            automation: Object.freeze({ ...baseAction.automation, duration: '3_rounds' }),
        });
        render(<ElementalAttunementModal {...makeProps({ action: subMinuteAction })} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
        await Promise.resolve();

        // The refusal row's rejection is caught + disclosed; the honest note stands.
        expect(errSpy).toHaveBeenCalledWith(
            '[ElementalAttunementModal] Error logging attunement refusal:',
            expect.any(Error),
        );
        expect(screen.getByText('The automation row carries no parseable ≥1-minute duration. Nothing was spent or stamped — cancel to close.')).toBeInTheDocument();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
    });
});
