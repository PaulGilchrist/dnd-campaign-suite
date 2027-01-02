// @maintained-by-ai
// ─── Lane: whole-doc PUT weather row-shape guard (improvement backlog 2027-01-01, cycle 21) ─
// The hex doc's `weather` field is a ROW — {condition, label, icon,
// moveCostMod, budgetMod, encounterMod, description}, the exact shape the GM
// picker (weatherRowFor) and the travel roll (generateWeather) write from the
// authoritative WEATHER_EFFECTS table. Every read face keys off
// `weather.condition` (the picker select, the 2D overlay, the 3D scene), so a
// non-row value — a bare string like 'fog' (the QA-rig witness), an object
// with an unknown or missing condition, a half-row — stored 200 and then read
// as "unset" on EVERY face: silent doc poison the whole-doc PUT used to
// tolerate. The PUT now 400s and NAMES the field with the canonical shape,
// zero bytes written, one write_rejected audit row, on BOTH origins (the
// visitor party-travel lane may change weather — it is not editor scope) and
// EVERY kind (the top-level allowlist accepts the key on any doc). Absent/null
// passes untouched, and EXTRA fields ride a valid row (legacy stored rows
// carry the retired `visibility` field — a GET→PUT round-trip must never 400).
// Harness mirrors maps.put-unknown-field-guard.test.js + the audit file's
// './log.js' mock (the audit appender is asserted directly).
import express from 'express';
import fs from 'fs';
import { request } from '../test-utils/localhostSupertest.js';
import maps, { weatherRowShapeError } from './maps.js';
import { addEntry } from './log.js';
import { WEATHER_EFFECTS } from '../../src/services/campaign/weatherService.js';

const mockFsState = { exists: new Set(), files: new Map() };
let publishedEvents = [];

vi.mock('fs', () => {
    const impl = {
        existsSync: vi.fn((p) => mockFsState.exists.has(p) || mockFsState.files.has(p)),
        mkdirSync: vi.fn((p) => { mockFsState.exists.add(p); }),
        writeFileSync: vi.fn((p, data) => { mockFsState.files.set(p, data); }),
        readFileSync: vi.fn((p) => {
            if (mockFsState.files.has(p)) return mockFsState.files.get(p);
            throw new Error('ENOENT');
        }),
        unlinkSync: vi.fn((p) => { mockFsState.files.delete(p); }),
    };
    return { default: impl, ...impl };
});

vi.mock('../utils/campaignPaths.js', () => ({
    campaignMapsDir: (name) => `/mock/campaigns/${name}/maps`,
    normalizeMapFile: (name) => (name.endsWith('.json') ? name : `${name}.json`),
}));

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn((key, data, campaign) => { publishedEvents.push({ key, data, campaign }); }),
    activeMaps: new Map(),
    characterChangeData: new Map(),
    markDirty: vi.fn(),
}));

vi.mock('./log.js', () => ({
    addEntry: vi.fn(() => ({})),
}));

const FOREIGN_HOST = '192.168.0.224';
const MAPS_DIR = '/mock/campaigns/test-campaign/maps';
const HEX_FILE = `${MAPS_DIR}/north-reach.json`;
const INDOOR_FILE = `${MAPS_DIR}/test-map.json`;
const SETTLEMENT_FILE = `${MAPS_DIR}/qa-town.json`;

// The authoritative fog row, verbatim from WEATHER_EFFECTS — the picker's
// roll-parity law (HexMap.weather-picker.test.jsx pins the same contract):
// a stored row must equal `{condition, ...WEATHER_EFFECTS[condition]}`.
const FOG_ROW = {
    condition: 'fog',
    label: 'Fog',
    icon: 'smog',
    moveCostMod: 1,
    budgetMod: 1,
    encounterMod: -10,
    description: 'Thick fog — encounter chance -10%',
};

// The extreme row is the ONE nullable-moveCostMod legal shape (travel
// blocked — weatherService.js ground truth).
const EXTREME_ROW = {
    condition: 'extreme',
    label: 'Extreme',
    icon: 'triangle-exclamation',
    moveCostMod: null,
    budgetMod: 0,
    encounterMod: 30,
    description: 'Blizzard or sandstorm — travel impossible, forced camp',
};

// Stored outdoor document with the full legitimate key surface the hex lanes
// echo — a GET→PUT round-trip of these bytes must NEVER 400.
const STORED_HEX = {
    displayName: 'North Reach',
    name: 'north-reach',
    type: 'outdoor',
    gridSize: 8,
    miPerHex: 6,
    terrain: { '0,0': 'plains', '1,0': 'forest' },
    rivers: [],
    roads: [],
    pois: [],
    zoom: 1.4,
    panX: -120.5,
    panY: 30,
    marchingOrder: ['AasimarTest'],
    partyPosition: { col: 8, row: 4 },
    weather: FOG_ROW,
    travelState: null,
    fitVersion: 1,
    seed: 1234,
    generationOpts: { gridSize: 8 },
};

const STORED_INDOOR = {
    displayName: 'Test Map',
    name: 'test-map',
    type: 'indoor',
    gridSize: 20,
    walls: ['1,1', '2,2'],
    placedItems: [],
    paintCells: [],
    items: [],
    players: [{ id: 'herow', name: 'HeroW', gridX: 3, gridY: 4 }],
    fog: [],
    revealed: ['5,5'],
    bgFill: '#222',
    zoom: 1,
    panX: 0,
    panY: 0,
};

const STORED_SETTLEMENT = {
    displayName: 'QA Town',
    name: 'qa-town',
    type: 'settlement',
    gridSize: 20,
    feetPerCell: 5,
    roads: [],
    buildings: [],
    players: [],
    placedItems: [],
    zoom: 1,
    panX: 0,
    panY: 0,
};

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

const putHex = (body, host = 'localhost') =>
    request(createTestApp())
        .put('/api/campaigns/test-campaign/maps/north-reach')
        .set('Host', host)
        .send(body);

const putIndoor = (body, host = 'localhost') =>
    request(createTestApp())
        .put('/api/campaigns/test-campaign/maps/test-map')
        .set('Host', host)
        .send(body);

const putSettlement = (body, host = 'localhost') =>
    request(createTestApp())
        .put('/api/campaigns/test-campaign/maps/qa-town')
        .set('Host', host)
        .send(body);

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    publishedEvents = [];
    vi.clearAllMocks();
    mockFsState.exists.add(MAPS_DIR);
    mockFsState.files.set(HEX_FILE, JSON.stringify(STORED_HEX));
    mockFsState.files.set(INDOOR_FILE, JSON.stringify(STORED_INDOOR));
    mockFsState.files.set(SETTLEMENT_FILE, JSON.stringify(STORED_SETTLEMENT));
});

describe('maps whole-doc PUT — weather row-shape guard', () => {
    // The fixture rides the authoritative table (the picker's roll-parity law).
    it('the canonical fog fixture IS {condition, ...WEATHER_EFFECTS.fog}', () => {
        expect(FOG_ROW).toEqual({ condition: 'fog', ...WEATHER_EFFECTS.fog });
        expect(EXTREME_ROW).toEqual({ condition: 'extreme', ...WEATHER_EFFECTS.extreme });
    });

    describe('non-row refusals (400, zero writes, one audit row)', () => {
        it('400s the bare-string witness (\'fog\'), naming "weather" + the row shape, byte-identical doc, no publish, one audit row', async () => {
            const storedBefore = mockFsState.files.get(HEX_FILE);
            const res = await putHex({ ...STORED_HEX, weather: 'fog' });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"weather"');
            expect(res.body.error).toContain('weather row object');
            expect(res.body.error).toContain('got string');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
            expect(publishedEvents).toHaveLength(0);
            expect(mockFsState.files.get(HEX_FILE)).toBe(storedBefore);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry.mock.calls[0][1]).toMatchObject({
                type: 'write_rejected',
                origin: 'server-validator',
                key: 'maps/north-reach',
                reason: res.body.error,
            });
        });

        it('400s an unknown condition, naming the authoritative set', async () => {
            const res = await putHex({ ...STORED_HEX, weather: { ...FOG_ROW, condition: 'foggy' } });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"weather"');
            expect(res.body.error).toContain('"condition"');
            expect(res.body.error).toContain('one of: clear, cloudy, rain, storm, fog, wind, snow, mist, extreme');
            expect(res.body.error).toContain('got "foggy"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
            expect(mockFsState.files.get(HEX_FILE)).toBe(JSON.stringify(STORED_HEX));
        });

        it('400s a MISSING condition (the half-row that reads as unset), naming "condition"', async () => {
            const withoutCondition = {
                label: FOG_ROW.label,
                icon: FOG_ROW.icon,
                moveCostMod: FOG_ROW.moveCostMod,
                budgetMod: FOG_ROW.budgetMod,
                encounterMod: FOG_ROW.encounterMod,
                description: FOG_ROW.description,
            };
            const res = await putHex({ ...STORED_HEX, weather: withoutCondition });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"condition"');
            expect(res.body.error).toContain('got undefined');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('Object.hasOwn-gates inherited keys — condition "toString" refuses as unknown', async () => {
            const res = await putHex({ ...STORED_HEX, weather: { condition: 'toString' } });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"condition"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('400s array and number shapes with the rowKind tail', async () => {
            const asArray = await putHex({ ...STORED_HEX, weather: ['fog'] });
            expect(asArray.status).toBe(400);
            expect(asArray.body.error).toContain('got an array');

            const asNumber = await putHex({ ...STORED_HEX, weather: 5 });
            expect(asNumber.status).toBe(400);
            expect(asNumber.body.error).toContain('got number');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('400s a half-row {condition} only — the first missing field is named', async () => {
            const res = await putHex({ ...STORED_HEX, weather: { condition: 'fog' } });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"weather"');
            expect(res.body.error).toContain('"label"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('400s a wrong-typed mod (moveCostMod "heavy"), naming the field', async () => {
            const res = await putHex({ ...STORED_HEX, weather: { ...FOG_ROW, moveCostMod: 'heavy' } });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"moveCostMod"');
            expect(res.body.error).toContain('got "heavy"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('runs on the visitor narrow lane too (weather is party-travel scope — shape, not authority)', async () => {
            const res = await putHex({ ...STORED_HEX, panX: -40, weather: 'fog' }, FOREIGN_HOST);

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"weather"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('runs on the indoor lane too (the allowlist accepts the key on any doc)', async () => {
            const res = await putIndoor({ ...STORED_INDOOR, weather: 'fog' });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"weather"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('runs on the settlement lane too, ahead of the settlement register', async () => {
            const res = await putSettlement({ ...STORED_SETTLEMENT, weather: 'fog' });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"weather"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });
    });

    describe('valid rows (200, round-trips, no audit row)', () => {
        it('a canonical weather row 200s and round-trips byte-for-byte on the map-data frame', async () => {
            const res = await putHex({ ...STORED_HEX, panX: -200 });

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(HEX_FILE));
            expect(saved.weather).toEqual(FOG_ROW);
            expect(saved.panX).toBe(-200);
            expect(addEntry).not.toHaveBeenCalled();
            const frame = publishedEvents.find((e) => e.key === 'map-data-test-campaign-north-reach');
            expect(frame).toBeDefined();
            expect(frame.data.weather).toEqual(FOG_ROW);
        });

        it('a legacy row carrying the retired "visibility" field round-trips (extra fields ride)', async () => {
            const legacy = { ...FOG_ROW, visibility: 1 };
            const res = await putHex({ ...STORED_HEX, weather: legacy });

            expect(res.status).toBe(200);
            expect(JSON.parse(mockFsState.files.get(HEX_FILE)).weather).toEqual(legacy);
        });

        it('the extreme row (moveCostMod null) 200s — the nullable law', async () => {
            const res = await putHex({ ...STORED_HEX, weather: EXTREME_ROW });

            expect(res.status).toBe(200);
            expect(JSON.parse(mockFsState.files.get(HEX_FILE)).weather).toEqual(EXTREME_ROW);
        });

        it('weather: null 200s (the sanctioned clear)', async () => {
            const res = await putHex({ ...STORED_HEX, weather: null });

            expect(res.status).toBe(200);
            expect(JSON.parse(mockFsState.files.get(HEX_FILE)).weather).toBeNull();
        });

        it('a doc that never set weather is untouched by a plain save (key absence stays legal)', async () => {
            const keyless = { ...STORED_HEX };
            delete keyless.weather;
            mockFsState.files.set(HEX_FILE, JSON.stringify(keyless));
            const res = await putHex({ ...keyless });

            expect(res.status).toBe(200);
            expect(JSON.parse(mockFsState.files.get(HEX_FILE))).not.toHaveProperty('weather');
        });
    });

    describe('refusal-copy grammar — article-aware join (improvement backlog 2027-01-01, cycle 22)', () => {
        it('reads "an" before the vowel-initial icon field — exact verbatim copy', async () => {
            const res = await putHex({ ...STORED_HEX, weather: { ...FOG_ROW, icon: 42 } });

            expect(res.status).toBe(400);
            expect(res.body.error).toBe('Map save rejected: "weather" must carry an "icon" of a string — got number.');
            expect(res.body.error).toContain('must carry an "icon"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
            expect(mockFsState.files.get(HEX_FILE)).toBe(JSON.stringify(STORED_HEX));
        });

        // The table covers the FIVE remaining fields verbatim (icon is the
        // dedicated pin above). NOTE: encounterMod is ALSO vowel-initial — the
        // article-aware join fixes it alongside icon (the backlog bullet only
        // flagged icon); route-level values stay JSON-safe (NaN serializes to
        // null — the pure probe below pins the NaN leg).
        it('exact verbatim copy for every remaining field — "a" before consonants, "an" before encounterMod', async () => {
            const cases = [
                [{ ...FOG_ROW, label: 7 }, 'Map save rejected: "weather" must carry a "label" of a string — got number.'],
                [{ ...FOG_ROW, moveCostMod: 'heavy' }, 'Map save rejected: "weather" must carry a "moveCostMod" of a number — or null when the condition blocks travel — got "heavy".'],
                [{ ...FOG_ROW, budgetMod: '1' }, 'Map save rejected: "weather" must carry a "budgetMod" of a number — got "1".'],
                [{ ...FOG_ROW, encounterMod: 'x' }, 'Map save rejected: "weather" must carry an "encounterMod" of a number — got "x".'],
                [{ ...FOG_ROW, description: 9 }, 'Map save rejected: "weather" must carry a "description" of a string — got number.'],
            ];
            for (const [weather, expected] of cases) {
                const res = await putHex({ ...STORED_HEX, weather });
                expect(res.status).toBe(400);
                expect(res.body.error).toBe(expected);
            }
            expect(fs.writeFileSync).not.toHaveBeenCalled();
            expect(mockFsState.files.get(HEX_FILE)).toBe(JSON.stringify(STORED_HEX));
        });
    });
});

describe('weatherRowShapeError — pure row-shape probe', () => {
    it('null/absent/valid rows pass', () => {
        expect(weatherRowShapeError(undefined)).toBeNull();
        expect(weatherRowShapeError({})).toBeNull();
        expect(weatherRowShapeError({ weather: null })).toBeNull();
        expect(weatherRowShapeError({ weather: FOG_ROW })).toBeNull();
        expect(weatherRowShapeError({ weather: EXTREME_ROW })).toBeNull();
        expect(weatherRowShapeError({ weather: { ...FOG_ROW, visibility: 1 } })).toBeNull();
    });

    it('non-row shapes refuse with the plain-English register', () => {
        expect(weatherRowShapeError({ weather: 'fog' })).toMatch(/"weather" must be a weather row object/);
        expect(weatherRowShapeError({ weather: ['fog'] })).toMatch(/got an array/);
        expect(weatherRowShapeError({ weather: 5 })).toMatch(/got number/);
        expect(weatherRowShapeError({ weather: true })).toMatch(/got boolean/);
        expect(weatherRowShapeError({ weather: { condition: 'foggy' } })).toMatch(/"condition"/);
        expect(weatherRowShapeError({ weather: { condition: 'toString' } })).toMatch(/"condition"/);
        expect(weatherRowShapeError({ weather: { label: 'Fog' } })).toMatch(/got undefined/);
        expect(weatherRowShapeError({ weather: { condition: 'fog' } })).toMatch(/"label"/);
        expect(weatherRowShapeError({ weather: { ...FOG_ROW, budgetMod: '1' } })).toMatch(/"budgetMod"/);
        expect(weatherRowShapeError({ weather: { ...FOG_ROW, encounterMod: NaN } })).toMatch(/"encounterMod"/);
    });

    it('article-aware copy: "an" before icon, "a" elsewhere (pure probe)', () => {
        expect(weatherRowShapeError({ weather: { ...FOG_ROW, icon: 42 } }))
            .toBe('Map save rejected: "weather" must carry an "icon" of a string — got number.');
        expect(weatherRowShapeError({ weather: { condition: 'fog' } }))
            .toBe('Map save rejected: "weather" must carry a "label" of a string — got undefined.');
    });
});