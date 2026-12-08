import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readParty, partyLevelRange } from './party.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const TEST_CAMPAIGN_ROOT = path.resolve(here, '..', '..', '..', '..', 'public', 'campaigns', 'test-campaign');

describe('readParty / partyLevelRange (test-campaign fixtures)', () => {
    const party = readParty('test-campaign', { root: TEST_CAMPAIGN_ROOT });

    it('reads every character file with class identity', () => {
        // Campaign baseline: every root *.json is a character file (readParty
        // skips none). The roster SIZE is volatile local sandbox state —
        // public/campaigns/test-campaign is GITIGNORED and rollbacks/play
        // sessions move it (the 15↔12 pin history broke this lane twice,
        // 2026-12-07/08) — so the durable invariants are: party === every
        // file on disk, a non-empty roster, and STRUCTURAL class identity
        // (no per-character pins — levels/subclasses change under play:
        // FeyRanger was re-specced L17 Gloom Stalker → L14 Fey Wanderer on
        // 2026-12-07). Never re-pin a roster count or a character here.
        const charFiles = fs.readdirSync(TEST_CAMPAIGN_ROOT).filter(f => f.endsWith('.json'));
        expect(party.length).toBe(charFiles.length);
        expect(charFiles.length).toBeGreaterThan(0);
        expect(party.every(p => typeof p.class === 'string' && p.class.length > 0)).toBe(true);
        expect(party.every(p => typeof p.level === 'number' && p.level >= 1)).toBe(true);
    });

    it('names and orders the roster deterministically', () => {
        const names = party.map(p => p.name);
        expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    });

    it('summarizes levels for arc CR budgeting', () => {
        const range = partyLevelRange(party);
        expect(range.size).toBe(party.length);
        expect(range.min).toBeLessThanOrEqual(range.max);
        expect(range.max).toBe(20);
    });

    it('an empty/absent campaign yields an empty party', () => {
        expect(readParty('nope', { root: path.join(here, 'no-such-dir') })).toEqual([]);
        expect(partyLevelRange([])).toEqual({ min: 1, max: 1, size: 0 });
    });
});
