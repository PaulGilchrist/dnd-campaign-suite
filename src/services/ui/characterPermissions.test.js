// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:20:30
// Character-authoring capability seam (owner ruling 2026-12-07). Pins the law
// every door reads: CREATE and EDIT belong to the player (the sidebar Add
// Character door, the sheet's Edit/Upload buttons, the zero-character card,
// the Initiative empty state and the level-up wizard handoff all ask here),
// while DELETE stays the GM machine's alone. The hostname is only consulted
// for the delete leg — a future per-character claim map replaces these bodies
// without any door changing.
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
    it('create and edit belong to every client at the table — a LAN visitor origin is not gated', () => {
        // The regression-sensitive origin class: any reintroduced hostname
        // gate fails here, while jsdom's own loopback default would hide it.
        setHostname('192.168.0.44');
        expect(canCreateCharacter()).toBe(true);
        expect(canEditCharacter()).toBe(true);
    });

    it.each([
        ['localhost', true],
        ['127.0.0.1', true],
        ['::1', true],
        ['127.0.1.5', true],
        ['192.168.0.44', false],
        ['example.test', false],
    ])('delete is the GM machine alone: %s → %s', (hostname, expected) => {
        // Default-argument path: the caller supplies no flag, so the seam
        // consults isLocalhostBrowser() — every loopback spelling counts as
        // the GM, every other origin is a player.
        setHostname(hostname);
        expect(canDeleteCharacter()).toBe(expected);
    });

    it('honours a caller-supplied origin flag instead of re-reading the hostname', () => {
        // jsdom defaults to localhost, so the explicit flag is what a component
        // with a threaded `isLocalhost` prop (CharSummary) passes down.
        // flag=false at a loopback origin proves the flag OVERRIDES the read.
        expect(canDeleteCharacter({ isLocalhost: true })).toBe(true);
        expect(canDeleteCharacter({ isLocalhost: false })).toBe(false);
    });
});