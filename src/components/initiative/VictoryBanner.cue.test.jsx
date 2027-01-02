// @maintained-by-ai
// G5 (owner pick 2027-01-02 — the SOUND-VIEW cue build): the victory fanfare
// rides the banner's own mount seam — the combat-clear moment every client
// already renders. The DEFEAT (wipe) face stays SILENT here: the log seam's
// player-death knell owns that moment, and a fanfare over a TPK is wrong.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import VictoryBanner from './VictoryBanner.jsx';
import { playCue } from '../../services/ui/audioCues.js';

vi.mock('../../services/ui/audioCues.js', () => ({
    playCue: vi.fn(),
}));

const cues = () => playCue.mock.calls.map(([cue]) => cue);

const WIN = { wipe: false, kills: 3, rounds: 4, creatureNames: ['Goblin', 'Kobold'] };
const WIPE = { wipe: true, kills: 0, rounds: 2, creatureNames: [] };

describe('VictoryBanner — victory cue seam (G5)', () => {
    beforeEach(() => {
        playCue.mockClear();
    });

    it('a WIN banner voices the fanfare once on mount', () => {
        render(<VictoryBanner visible result={WIN} onDismiss={vi.fn()} />);
        expect(cues()).toEqual(['victory']);
    });

    it('the DEFEAT (wipe) face stays silent — the knell owns that moment', () => {
        render(<VictoryBanner visible result={WIPE} onDismiss={vi.fn()} />);
        expect(cues()).toEqual([]);
    });

    it('a hidden banner voices nothing', () => {
        render(<VictoryBanner visible={false} result={WIN} onDismiss={vi.fn()} />);
        expect(cues()).toEqual([]);
    });

    it('a re-render with the SAME result does not re-voice (effect deps are the seam)', () => {
        const { rerender } = render(<VictoryBanner visible result={WIN} onDismiss={vi.fn()} />);
        rerender(<VictoryBanner visible result={WIN} onDismiss={vi.fn()} />);
        expect(cues()).toEqual(['victory']);
    });
});
