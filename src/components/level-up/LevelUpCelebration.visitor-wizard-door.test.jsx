// @maintained-by-ai 2026-11-26
// Origin faces of the LEVEL UP celebration's wizard handoff. The door used to
// be localhost-only because the edit-wizard save lane (PUT /<Name>.json) was
// refuseUnlessGm — a player tab got celebration copy saying "The GM will open
// the wizard" (bug-visitor-edit-wizard-unguarded-character-file-put). Owner
// ruling 2026-12-07 withdrew that gate: a player levels THEIR OWN character up,
// so the PUT lane answers every origin and the banner shows the SAME door and
// copy everywhere. This file now pins that ORIGIN NEUTRALITY — reintroducing a
// hostname read here is the regression it catches.
//
// Owns ONLY the origin seam. The click-to-open handoff mechanics and the audio
// edge live in LevelUpCelebration.test.jsx — do not re-pin them here.
import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom';
import LevelUpCelebration from './LevelUpCelebration.jsx';
import { clearRuntimeState, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

// Silence the cue lane: the appearance-edge census is owned by the sibling
// suite; here the banner is only a vehicle for the origin-facing copy.
vi.mock('../../services/ui/audioCues.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, playCue: vi.fn() };
});

const CAMPAIGN = 'test-campaign';
const ORIGINAL_LOCATION = window.location;

const alice = () => ({ name: 'Alice', level: 1, xp: 250, xpMode: 'experience', rules: '5e' });

function setHostname(hostname) {
    Object.defineProperty(window, 'location', {
        value: { ...ORIGINAL_LOCATION, hostname },
        writable: true,
        configurable: true,
    });
}

// Render under the given origin and drive the exact XP-crossing call every
// award performs, so the banner is up before assertions run.
function celebrate(hostname) {
    setHostname(hostname);
    render(
        <LevelUpCelebration
            campaignName={CAMPAIGN}
            characters={[alice()]}
            armed
            onOpenWizard={vi.fn()}
        />,
    );
    act(() => { setRuntimeValue('Alice', 'xp', 350, CAMPAIGN); });
}

beforeEach(() => {
    clearRuntimeState('Alice');
});

afterEach(() => {
    Object.defineProperty(window, 'location', {
        value: ORIGINAL_LOCATION,
        writable: true,
        configurable: true,
    });
});

describe('LevelUpCelebration wizard door — origin faces (origin-neutral)', () => {
    it.each(['localhost', '127.0.0.1', '192.168.0.44', '100.92.171.80'])(
        'origin %s: wizard door present with the player-addressed prompt copy',
        (hostname) => {
            celebrate(hostname);

            const banner = screen.getByRole('status');
            expect(banner).toHaveTextContent('LEVEL UP!');
            expect(banner).toHaveTextContent('Alice');
            expect(banner).toHaveTextContent('Level 1 → 2');
            expect(banner).toHaveTextContent('Open the wizard to choose your new features.');
            expect(screen.getByRole('button', { name: 'Open wizard' })).toBeInTheDocument();
            // The retired visitor copy named the GM as the only one who could
            // advance the sheet; nobody is told to wait for the GM any more.
            expect(banner).not.toHaveTextContent('The GM will open the wizard');
        },
    );
});
