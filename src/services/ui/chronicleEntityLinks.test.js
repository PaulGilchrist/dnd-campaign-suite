// P3-03 prose name cross-links — the honest-match contract, pinned:
// exact case-sensitive word-boundary mentions of EXACTLY-one-lane names;
// code spans and existing markdown links are protected bytes; a failed lane
// leg contributes no names; the export never sees this transform (it is a
// view-side markdown rewrite only). Owner enumeration 2027-01-01: quests,
// NPCs, settlements, dungeons, factions, etc. — every named story lane with
// a destination view rides the map.
import { describe, it, expect } from 'vitest';
import {
    buildEntityLinkMap,
    linkEntityNames,
    parseEntityLinkHref,
    ENTITY_LINK_PREFIX,
    ENTITY_LINK_VIEWS,
} from './chronicleEntityLinks.js';

const rows = (overrides = {}) => ({
    quests: [{ name: 'The Lost Artifact' }],
    npcs: [{ name: 'Marta Copperkettle' }],
    factions: [{ name: 'The Iron Consortium' }],
    settlements: [{ name: 'Ironhaven' }],
    dungeons: [{ name: 'Undermountain' }],
    encounters: [{ name: 'Goblin Ambush' }],
    maps: [{ name: 'POI Showcase' }],
    sessions: [{ name: 'Session 7' }],
    ...overrides,
});

describe('buildEntityLinkMap', () => {
    it('maps every owner-enumerated lane name to its destination view', () => {
        const map = buildEntityLinkMap(rows());
        expect(map.get('The Lost Artifact')).toBe('quests');
        expect(map.get('Marta Copperkettle')).toBe('npcs');
        expect(map.get('The Iron Consortium')).toBe('factions');
        expect(map.get('Ironhaven')).toBe('settlements');
        expect(map.get('Undermountain')).toBe('dungeons');
        expect(map.get('Goblin Ambush')).toBe('encounter');
        expect(map.get('POI Showcase')).toBe('mapsManager');
        expect(map.get('Session 7')).toBe('sessions');
    });

    it('drops a name owned by TWO lanes — plain ink beats a coin-flip door', () => {
        const map = buildEntityLinkMap(rows({
            factions: [{ name: 'The Lost Artifact' }], // quest name now also a faction
        }));
        expect(map.has('The Lost Artifact')).toBe(false);
        // Unambiguous names still ride.
        expect(map.get('Ironhaven')).toBe('settlements');
    });

    it('a failed leg (null) contributes no names; nameless rows are skipped', () => {
        const map = buildEntityLinkMap(rows({
            quests: null,
            npcs: [{ name: '' }, { /* no name */ }, { name: 'Grixxa' }],
        }));
        expect(map.has('The Lost Artifact')).toBe(false);
        expect(map.get('Grixxa')).toBe('npcs');
    });
});

describe('linkEntityNames', () => {
    const map = buildEntityLinkMap(rows());

    it('wraps an exact mention in a fragment link the view intercepts', () => {
        const out = linkEntityNames('The party recovered The Lost Artifact at dawn.', map);
        expect(out).toContain(`[The Lost Artifact](${ENTITY_LINK_PREFIX}quests)`);
    });

    it('links EVERY occurrence, not just the first', () => {
        const out = linkEntityNames('Ironhaven again — Ironhaven awaits.', map);
        expect(out.split(ENTITY_LINK_PREFIX + 'settlements').length - 1).toBe(2);
    });

    it('word boundaries and case are part of the law', () => {
        expect(linkEntityNames('Grixxanth was here.', buildEntityLinkMap(rows({ npcs: [{ name: 'Grixxa' }] })))).not.toContain(ENTITY_LINK_PREFIX);
        expect(linkEntityNames('marta copperkettle waved.', map)).not.toContain(ENTITY_LINK_PREFIX);
    });

    it('protects code spans and existing links/images', () => {
        expect(linkEntityNames('See `The Lost Artifact` in the log.', map)).not.toContain(ENTITY_LINK_PREFIX);
        expect(linkEntityNames('[The Lost Artifact](http://example.com) was found.', map)).not.toContain(ENTITY_LINK_PREFIX);
    });

    it('the LONGEST name wins at a position (single pass, no nested rewrites)', () => {
        const longMap = buildEntityLinkMap(rows({
            quests: [{ name: 'The Lost Artifact' }, { name: 'The Lost' }],
        }));
        const out = linkEntityNames('They sought The Lost Artifact.', longMap);
        expect(out).toContain(`[The Lost Artifact](${ENTITY_LINK_PREFIX}quests)`);
        expect(out).not.toContain('[The Lost](');
    });

    it('names with regex-special characters are escaped, not interpreted', () => {
        const parenMap = buildEntityLinkMap(rows({ settlements: [{ name: 'Ironhaven (keep)' }] }));
        const out = linkEntityNames('Welcome to Ironhaven (keep) at last.', parenMap);
        // The regex metacharacters are escaped for MATCHING; the link TEXT
        // keeps the name verbatim (parens are legal inside markdown text).
        expect(out).toContain(`[Ironhaven (keep)](${ENTITY_LINK_PREFIX}settlements)`);
    });

    it('an empty map or non-string input is verbatim', () => {
        expect(linkEntityNames('The Lost Artifact.', new Map())).toBe('The Lost Artifact.');
        expect(linkEntityNames(null, map)).toBe(null);
    });
});

describe('parseEntityLinkHref', () => {
    it('parses its own fragment links and refuses everything else', () => {
        expect(parseEntityLinkHref(`${ENTITY_LINK_PREFIX}dungeons`)).toEqual({ view: 'dungeons' });
        expect(parseEntityLinkHref(`${ENTITY_LINK_PREFIX}not-a-view`)).toBeNull();
        expect(parseEntityLinkHref('#plain-anchor')).toBeNull();
        expect(parseEntityLinkHref(null)).toBeNull();
    });

    it('every emitted prefix targets a known view', () => {
        for (const view of Object.values(ENTITY_LINK_VIEWS)) {
            expect(parseEntityLinkHref(`${ENTITY_LINK_PREFIX}${view}`)).toEqual({ view });
        }
    });
});