// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:16:48
// THEME 3 (owner ruling 2026-12-21 — Symbol build) — SymbolGlyphModal pins:
// the cast-lane glyph chooser FACE. The glyph tables themselves (8 glyphs /
// 4 save types for 2014, 6 / 2 for 2024) and every arm/trigger service
// internal are owned by symbolHandler.test.js — this file pins only what the
// chooser does with them: it renders EXACTLY the table it was handed (the
// edition split rides the payload, never a modal-side lookup); a click arms
// with the exact payload bytes and closes; a refusal keeps the chooser open
// with the honest note (the service logged the refusal row — no-fallback
// law); the arming latch stands a same-tick double press down (family
// double-press idiom — jsdom dispatchEvent fires the handler even on the
// disabled button, so the JS guard is the real defense); Cancel closes
// without arming.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import SymbolGlyphModal from './SymbolGlyphModal.jsx';
import { armSymbolGlyph } from '../../../services/automation/handlers/spells/symbolHandler.js';
import { getSymbolGlyphs } from '../../../services/automation/handlers/spells/symbolHandler.js';

vi.mock('../../../services/automation/handlers/spells/symbolHandler.js', async (importActual) => {
    const actual = await importActual();
    return {
        ...actual,
        armSymbolGlyph: vi.fn(),
    };
});

const CAMPAIGN = 'test-campaign';

function makeProps(overrides = {}) {
    return {
        attackerName: 'Wizard1',
        saveDc: 17,
        campaignName: CAMPAIGN,
        slotLevel: 7,
        edition: '5e',
        glyphs: getSymbolGlyphs('5e'),
        deathDamageExpression: '10d10',
        onClose: vi.fn(),
        ...overrides,
    };
}

describe('SymbolGlyphModal — the cast-lane glyph chooser', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        ['5e', 8, []],
        ['2024', 6, ['Hopelessness', 'Insanity']],
    ])('renders exactly the passed %s glyph table (%i glyphs) — every label + chooser clause, nothing extra', (edition, glyphCount, absent) => {
        const glyphs = getSymbolGlyphs(edition);
        render(<SymbolGlyphModal {...makeProps({ edition, glyphs })} />);

        expect(screen.getByText('Symbol')).toBeInTheDocument();
        expect(screen.getByText(/DC 17/)).toBeInTheDocument();
        for (const glyph of glyphs) {
            expect(screen.getByText(glyph.label)).toBeInTheDocument();
            expect(screen.getByText(glyph.chooserText)).toBeInTheDocument();
        }
        // Exact row count — glyph buttons + the single Cancel: the modal
        // renders the table it was HANDDED, never a modal-side lookup or a
        // fabricated extra row (the 2024 cut glyphs can only be absent if
        // the count is exact).
        expect(screen.getAllByRole('button')).toHaveLength(glyphCount + 1);
        for (const name of absent) {
            expect(screen.queryByText(name)).not.toBeInTheDocument();
        }
    });

    it('clicking a glyph arms it with the exact payload bytes and closes', async () => {
        armSymbolGlyph.mockResolvedValue({ armed: true });
        const props = makeProps();
        render(<SymbolGlyphModal {...props} />);

        await act(async () => {
            fireEvent.click(screen.getByText('Death'));
        });

        expect(armSymbolGlyph).toHaveBeenCalledWith({
            casterName: 'Wizard1',
            glyphKey: 'death',
            saveDc: 17,
            slotLevel: 7,
            edition: '5e',
            deathDamageExpression: '10d10',
            campaignName: CAMPAIGN,
        });
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    it('the arming latch stands a same-tick double press down — one arm dispatch, one close', async () => {
        let resolveArm;
        armSymbolGlyph.mockReturnValue(new Promise(resolve => { resolveArm = resolve; }));
        const props = makeProps();
        render(<SymbolGlyphModal {...props} />);

        const deathButton = screen.getByText('Death').closest('button');
        await act(async () => {
            fireEvent.click(deathButton);
        });
        // The arm is still in flight — nothing has closed yet.
        expect(props.onClose).not.toHaveBeenCalled();

        // Raw-dispatchEvent shape: jsdom dispatchEvent fires the handler even
        // on the disabled button, so only the JS arming guard can stand this
        // second press down (family double-press discipline #511/#521).
        await act(async () => {
            fireEvent.click(deathButton);
        });
        expect(armSymbolGlyph).toHaveBeenCalledTimes(1);

        await act(async () => {
            resolveArm({ armed: true });
        });
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    it('a refusal keeps the chooser open and surfaces the honest note (zero close, zero re-arm spam)', async () => {
        armSymbolGlyph.mockResolvedValue({ armed: false, description: 'Symbol refused: the 2024 glyph table has no "hopelessness" glyph. Nothing was inscribed.' });
        const props = makeProps({ edition: '2024', glyphs: getSymbolGlyphs('2024') });
        render(<SymbolGlyphModal {...props} />);

        await act(async () => {
            fireEvent.click(screen.getByText('Pain'));
        });

        expect(props.onClose).not.toHaveBeenCalled();
        expect(screen.getByTestId('symbol-glyph-refusal')).toHaveTextContent(/Nothing was inscribed/);
    });

    it('Cancel closes without arming', () => {
        const props = makeProps();
        render(<SymbolGlyphModal {...props} />);

        fireEvent.click(screen.getByText('Cancel'));

        expect(armSymbolGlyph).not.toHaveBeenCalled();
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });
});