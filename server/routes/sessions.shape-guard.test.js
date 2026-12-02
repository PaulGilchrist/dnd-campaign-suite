// Regression pins for bug-campaignbuilder-draft-links-chip-renders-object-
// object: the raw REST session lanes must REFUSE (plain-English 400, zero
// write) the shapes the AI authoring schema (sessionSchema — STRING_LIST link
// lists), the planner pickers (names/ids) and the approve belt (draftActions.
// js shapeLinks) all agree on — `links` is one object of plain-string lists.
// Malformed link items used to persist 200-verbatim. `contingencies` is
// deliberately NOT policed (the planner's own ContingencySection authors
// structured {id, ifText, thenText, branch} rows — that write must stay 200).
// Legitimate planner documents save unchanged on both the per-row PUT upsert
// and the whole-array POST.
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';

// Mock fs before importing sessions — stores parsed arrays keyed by mock path
// (same harness as sessions.test.js).
const mockFsData = new Map();

vi.mock('fs', () => ({
  default: {
    existsSync: vi.fn((path) => mockFsData.has(path)),
    readFileSync: vi.fn((path) => {
      if (!mockFsData.has(path)) {
        throw new Error(`ENOENT: no such file or directory, open '${path}'`);
      }
      return JSON.stringify(mockFsData.get(path));
    }),
    writeFileSync: vi.fn((path, data) => {
      mockFsData.set(path, JSON.parse(data));
    }),
  },
  existsSync: vi.fn((path) => mockFsData.has(path)),
  readFileSync: vi.fn((path) => {
    if (!mockFsData.has(path)) {
      throw new Error(`ENOENT: no such file or directory, open '${path}'`);
    }
    return JSON.stringify(mockFsData.get(path));
  }),
  writeFileSync: vi.fn((path, data) => {
    mockFsData.set(path, JSON.parse(data));
  }),
}));

vi.mock('../utils/campaignPaths.js', () => ({
  campaignDataFile: vi.fn((campaign, name) => `/mock/campaigns/${campaign}/data/${name}`),
  ensureDataDir: vi.fn((campaign) => `/mock/campaigns/${campaign}/data`),
}));

vi.mock('../utils/asyncHandler.js', () => ({
  default: (fn) => (req, res, next) => {
    try {
      const result = fn(req, res, next);
      if (result && typeof result.catch === 'function') result.catch(next);
    } catch (error) {
      res.status(500).json({ error: error.message || 'Internal server error' });
    }
  },
}));

import sessions from './sessions.js';

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use(sessions);
  return app;
}

const getFilePath = (campaign) => `/mock/campaigns/${campaign}/data/sessions.json`;

afterEach(() => {
  mockFsData.clear();
  vi.restoreAllMocks();
});

describe('sessions PUT upsert — write-seam shape guard', () => {
  it('refuses a non-string links item with plain-English copy and writes nothing', async () => {
    const res = await request(createTestApp())
      .put('/api/campaigns/c1/sessions/Amber Verdict III')
      .send({
        name: 'Amber Verdict III',
        summary: 'clean approve-leg rerun',
        draft: true,
        contingencies: ['clean'],
        links: { npcs: [{ deep: 'object' }] },
      });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: 'links.npcs entry 1 of session "Amber Verdict III" is not plain text — session link entries must be plain strings',
    });
    expect(mockFsData.has(getFilePath('c1'))).toBe(false);
  });

  it('names the offending entry (1-based) within an otherwise valid list', async () => {
    const res = await request(createTestApp())
      .put('/api/campaigns/c1/sessions/Session 7')
      .send({ name: 'Session 7', links: { npcs: ['Oldhem', 42, null] } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(
      'links.npcs entry 2 of session "Session 7" is not plain text — session link entries must be plain strings'
    );
  });

  it('accepts the planner-authored structured contingency rows (NOT policed)', async () => {
    // ContingencySection edits {id, ifText, thenText, branch} objects — the
    // planner's own save lane must stay 200 for them (only `links` holds the
    // plain-string contract).
    const res = await request(createTestApp())
      .put('/api/campaigns/c1/sessions/Session 7')
      .send({
        name: 'Session 7',
        contingencies: [{ id: 'c1', ifText: 'Players parley', thenText: 'Grixxa offers a deal', branch: 'negotiate' }],
      });
    expect(res.status).toBe(200);
  });

  it('refuses wrong links container shapes', async () => {
    const linksRes = await request(createTestApp())
      .put('/api/campaigns/c1/sessions/Session 7')
      .send({ name: 'Session 7', links: 'npc:Oldhem' });
    expect(linksRes.status).toBe(400);
    expect(linksRes.body.error).toBe(
      'links of session "Session 7" is not an object — the session planner binds one object of lists'
    );

    const listRes = await request(createTestApp())
      .put('/api/campaigns/c1/sessions/Session 8')
      .send({ name: 'Session 8', links: { npcs: 'Oldhem' } });
    expect(listRes.status).toBe(400);
    expect(listRes.body.error).toBe(
      'links.npcs of session "Session 8" is not a list — the session planner binds an array there'
    );
  });

  it('saves a legitimate planner document verbatim (string lists plus extra planner fields)', async () => {
    const data = {
      name: 'Session 7: Smugglers Cave',
      status: 'planned',
      contingencies: ['Ambush at the ford'],
      checklist: [{ item: 'Brief the party', done: false }],
      links: { npcs: ['Oldhem the Ferryman'], quests: ['q-1'] },
    };
    const res = await request(createTestApp())
      .put('/api/campaigns/c1/sessions/Session 7: Smugglers Cave')
      .send(data);
    expect(res.status).toBe(200);
    expect(res.body.session).toEqual({ ...data, updatedAt: expect.any(Number) });
  });

  it('lets absent and blank list fields pass through untouched', async () => {
    const res = await request(createTestApp())
      .put('/api/campaigns/c1/sessions/Session 9')
      .send({ name: 'Session 9', contingencies: '', links: { npcs: null } });
    expect(res.status).toBe(200);
  });
});

describe('sessions whole-array POST — write-seam shape guard', () => {
  it('refuses an array holding a malformed links row and writes nothing', async () => {
    mockFsData.set(getFilePath('c1'), [{ name: 'Session 1' }]);
    const res = await request(createTestApp())
      .post('/api/campaigns/c1/sessions')
      .send({
        sessions: [
          { name: 'Session 1' },
          { name: 'Session 2', links: { maps: [{ deep: 'object' }] } },
        ],
      });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: 'links.maps entry 1 of session "Session 2" is not plain text — session link entries must be plain strings',
    });
    expect(mockFsData.get(getFilePath('c1'))).toEqual([{ name: 'Session 1' }]);
  });

  it('accepts an all-valid array', async () => {
    const res = await request(createTestApp())
      .post('/api/campaigns/c1/sessions')
      .send({ sessions: [{ name: 'Session 1', links: { npcs: ['Oldhem'] } }] });
    expect(res.status).toBe(200);
    expect(mockFsData.get(getFilePath('c1'))).toEqual(
      [{ name: 'Session 1', links: { npcs: ['Oldhem'] }, updatedAt: expect.any(Number) }]
    );
  });
});
