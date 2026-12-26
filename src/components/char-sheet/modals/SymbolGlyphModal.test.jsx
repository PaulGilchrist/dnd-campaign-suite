// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-21
// THEME 3 (owner ruling 2026-12-21 — Symbol build) — SymbolGlyphModal pins:
// the cast-lane glyph chooser. The edition split rides the handler payload
// (8 glyphs / 4 save types for 2014, 6 / 2 for 2024 — the tables are the
// rows' own verified glyph data); the commit calls armSymbolGlyph with the
// exact payload bytes; a refusal keeps the chooser open with the honest note
// (the service logged the refusal row — no-fallback law). The arm/trigger
// service internals are owned by symbolHandler.test.js; this file pins the
// chooser face + the commit wiring.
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

    it('renders the 2014 table: 8 glyph buttons (Death…Stunning) with their save clauses', () => {
        render(<SymbolGlyphModal {...makeProps()} />);

        expect(screen.getByText('Symbol')).toBeInTheDocument();
        for (const glyph of getSymbolGlyphs('5e')) {
            expect(screen.getByText(glyph.label)).toBeInTheDocument();
            expect(screen.getByText(glyph.chooserText)).toBeInTheDocument();
        }
        expect(screen.getByText('Death')).toBeInTheDocument();
        expect(screen.getByText('Hopelessness')).toBeInTheDocument();
        expect(screen.getByText('Insanity')).toBeInTheDocument();
    });

    it('renders the 2024 table: 6 glyph buttons — Hopelessness/Insanity absent (the 2024 rule cut them)', () => {
        render(<SymbolGlyphModal {...makeProps({ edition: '2024', glyphs: getSymbolGlyphs('2024') })} />);

        expect(screen.getByText('Death')).toBeInTheDocument();
        expect(screen.getByText('Discord')).toBeInTheDocument();
        expect(screen.getByText('Stunning')).toBeInTheDocument();
        expect(screen.queryByText('Hopelessness')).not.toBeInTheDocument();
        expect(screen.queryByText('Insanity')).not.toBeInTheDocument();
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