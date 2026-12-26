// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-07
// Character-authoring capability seam (owner ruling 2026-12-07). Pins the law
// every door reads: CREATE and EDIT belong to the player (the sidebar Add
// Character door, the sheet's Edit/Upload buttons, the zero-character card, the
// Initiative empty state and the level-up wizard handoff all ask here), while
// DELETE stays the GM machine's alone. The hostname is only consulted for the
// delete leg — a future per-character claim map replaces these bodies without
// any door changing.
import { describe, it, expect, afterEach } from 'vitest';
import {
    canCreateCharacter,
    canEditCharacter,
    canDeleteCharacter,
} from './characterPermissions.js';

const ORIGINAL_LOCATION = window.location;

function setHostname(hostname) {
    Object.defineProperty(window, 'location', {
        value: { ...ORIGINAL_LOCATION, hostname },
        writable: true,
        configurable: true,
    });
}

afterEach(() => {
    Object.defineProperty(window, 'location', {
        value: ORIGINAL_LOCATION,
        writable: true,
        configurable: true,
    });
});

describe('characterPermissions', () => {
    it.each(['localhost', '127.0.0.1', '192.168.0.44', '100.92.171.80', 'example.test'])(
        'every client at the table (%s) may create and edit a character',
        (hostname) => {
            setHostname(hostname);
            expect(canCreateCharacter()).toBe(true);
            expect(canEditCharacter()).toBe(true);
        },
    );

    it.each(['localhost', '127.0.0.1', '::1'])('the GM machine (%s) may delete', (hostname) => {
        setHostname(hostname);
        expect(canDeleteCharacter()).toBe(true);
    });

    it.each(['192.168.0.44', '100.92.171.80', 'example.test'])('a player tab (%s) may not delete', (hostname) => {
        setHostname(hostname);
        expect(canDeleteCharacter()).toBe(false);
    });

    it('honours a caller-supplied origin flag instead of re-reading the hostname', () => {
        // jsdom defaults to localhost, so the explicit flag is what a component
        // with a threaded `isLocalhost` prop (CharSummary) passes down.
        expect(canDeleteCharacter({ isLocalhost: true })).toBe(true);
        expect(canDeleteCharacter({ isLocalhost: false })).toBe(false);
    });
});
