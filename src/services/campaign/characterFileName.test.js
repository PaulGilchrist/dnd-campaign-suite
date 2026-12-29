// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:23:15
// Delete-lane ground truth for bug-character-delete-sanitizer-mismatch: every
// client lane that targets a character FILE (delete, edit PUT, the SSE
// delete-mirror in App.jsx, the healing target fetch) derives the path through
// characterFileName, so the recipe must reproduce the exact filenames the
// server create lane wrote — otherwise deletes 404 on a nonexistent path (the
// original bug: a lowercase-dash recipe vs the underscore recipe made every
// multi-word name permanently undeletable). This is the only test tying the
// recipe to real committed data.
// Recipe literals + client≡server equivalence (both functions, 18 nasty names):
// server/utils/characterName.test.js. Route lanes' behavioral consumption of
// the recipe: server/routes/campaigns-character-name-normalization.test.js.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { characterFileName } from './characterFileName.js';

describe('characterFileName (on-disk delete-lane contract)', () => {
    it('reproduces every committed test-campaign character filename from its stored name', () => {
        const dir = 'public/campaigns/test-campaign';
        const files = readdirSync(dir).filter(f => f.endsWith('.json'));
        expect(files.length).toBeGreaterThan(0);
        for (const file of files) {
            const { name } = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8'));
            // No skip branch: every top-level test-campaign JSON is a character
            // sheet (runtime data lives in the data/, maps/, images/ subfolders),
            // so a name that fails to round-trip must fail loudly, not be
            // silently tolerated.
            expect(characterFileName(name), file).toBe(file);
        }
    });
});