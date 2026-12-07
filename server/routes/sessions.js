import fs from 'fs';
import { Router } from 'express';
import { campaignDataFile, ensureDataDir } from '../utils/campaignPaths.js';
import asyncHandler from '../utils/asyncHandler.js';
import {
  createJsonEntityRouter,
  conflictErrorBody,
  hasUpdateConflict,
  isResurrectionAttempt,
  stampForSave,
  upsertFrameClass,
} from '../utils/jsonEntityCrud.js';
import { findDuplicateNameError } from '../utils/nameUniqueness.js';
import { publish } from '../utils/changeData.js';

// ---------------------------------------------------------------------------
// Write-seam shape guard (bug-campaignbuilder-draft-links-chip-renders-object-
// object): `links` is authored as ONE object of plain-string lists by every
// producer — the planner pickers (link entries are names/ids, see
// sessionPlannerUtils emptyLinks()), the AI authoring schema
// (server/services/ai/authoring/entitySchemas.js sessionSchema — all six link
// lists STRING_LIST) and the approve belt (src/services/campaign/
// draftActions.js shapeLinks). The raw REST lane used to persist any other
// item type 200-verbatim, so schema-violating rows could sit on disk (the
// pre-belt class the Drafts panel rendered as `[object Object]`). Refuse them
// here on BOTH write lanes with the belt's plain-English copy minus the
// approve wording. `contingencies` is deliberately NOT policed: the planner
// authors structured `{id, ifText, thenText, branch}` rows there — the one
// shape its ContingencySection edits — so unlike `links` it has no single
// item contract to hold on the REST lane.
// ---------------------------------------------------------------------------

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Belt parity: an absent field (undefined/null/'') passes through untouched.
const isPresent = (v) => v !== undefined && v !== null && v !== '';

/** One link list → plain-English error naming path, entry and row. */
function stringListError(list, path, root) {
  if (!isPresent(list)) return null;
  if (!Array.isArray(list)) {
    return `${path} of ${root} is not a list — the session planner binds an array there`;
  }
  const index = list.findIndex(item => typeof item !== 'string');
  if (index !== -1) {
    return `${path} entry ${index + 1} of ${root} is not plain text — session link entries must be plain strings`;
  }
  return null;
}

function sessionShapeError(row) {
  const root = `session "${row?.name || 'unnamed'}"`;
  const { links } = row || {};
  if (!isPresent(links)) return null;
  if (!isPlainObject(links)) {
    return `links of ${root} is not an object — the session planner binds one object of lists`;
  }
  for (const [key, list] of Object.entries(links)) {
    const error = stringListError(list, `links.${key}`, root);
    if (error) return error;
  }
  return null;
}

// Mirrors broadcastNPCsList (routes/npcs.js) / broadcastNotesList
// (routes/notes.js): every list mutation publishes a `sessions-list-<campaign>`
// SSE frame so other GM tabs merge the mutation live (improve settlements-sessions-no-list-sse; payload shape per the listFrameAdoption contract).
const broadcastSessionsList = (action, campaign, payload = {}) => {
  publish(`sessions-list-${campaign}`, { action, ...payload }, campaign);
};

const baseRouter = createJsonEntityRouter('sessions', {
  idField: 'name',
  pluralDisplayName: 'sessions',
  // Display noun for 404/409 copy (matches the NPC/Faction/Settlement lanes);
  // duplicate-name 400 copy stays lowercase 'A session with that name already exists'.
  singularDisplayName: 'Session',
  // Factory lanes: whole-array POST publishes 'replaced', DELETE publishes
  // 'deleted' — both AFTER the disk write lands (jsonEntityCrud sequencing).
  broadcast: broadcastSessionsList,
  // Duplicate-name guard plus the links shape guard above: a whole-array
  // write holding a malformed links item 400s BEFORE anything is saved.
  validateList: (sessions) => findDuplicateNameError(sessions, 'session')
    || sessions.map(sessionShapeError).find(Boolean),
});

// PUT /api/campaigns/:campaign/sessions/:sessionName — upsert by name.
// req.params is already percent-decoded exactly once by Express (envelope-truth
// convention, see jsonEntityCrud GET/DELETE); no second decodeURIComponent —
// that was the %252F double-encode class server half.
baseRouter.put('/api/campaigns/:campaign/sessions/:sessionName', asyncHandler((req, res) => {
  try {
    const { campaign, sessionName } = req.params;
    const updatedSession = req.body;
    const filePath = campaignDataFile(campaign, 'sessions.json');

    ensureDataDir(campaign);

    let sessions = [];
    if (fs.existsSync(filePath)) {
      sessions = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
    if (!Array.isArray(sessions)) sessions = [];

    const newName = (updatedSession.name || '').trim();
    if (!newName) {
      return res.status(400).json({ error: 'Session name is required' });
    }
    // Links shape guard (see above): refuse malformed link items instead of
    // persisting them verbatim — one canonical shape per field.
    const shapeError = sessionShapeError(updatedSession);
    if (shapeError) {
      return res.status(400).json({ error: shapeError });
    }
    const nameCollision = sessions.find(s =>
      s.name !== sessionName && (s.name || '').toLowerCase() === newName.toLowerCase()
    );
    if (nameCollision) {
      return res.status(400).json({ error: 'A session with that name already exists' });
    }

    const existingIndex = sessions.findIndex(s => s.name === sessionName);

    // Concurrent-save guard (mirrors jsonEntityCrud POST): stale echoed stamp
    // = this tab never read the current row — refuse instead of clobbering.
    const existingSession = existingIndex !== -1 ? sessions[existingIndex] : null;
    if (hasUpdateConflict(existingSession, updatedSession)) {
      return res.status(409).json(conflictErrorBody('Session', sessionName));
    }

    // Resurrection leg (mirrors the array lane's guard): row deleted elsewhere
    // but the sender echoes the stamp it read before the delete — refuse
    // instead of silently reviving it. Genuine creates carry no updatedAt.
    if (isResurrectionAttempt(existingSession, updatedSession, sessionName)) {
      return res.status(409).json(conflictErrorBody('Session', sessionName, 'created or deleted'));
    }

    const stampedSession = stampForSave(updatedSession, existingSession);
    // Frame action class via the shared PUT-lane discriminator (see
    // upsertFrameClass).
    const { action, id } = upsertFrameClass(existingSession, stampedSession);
    if (existingIndex !== -1) {
      sessions[existingIndex] = stampedSession;
    } else {
      sessions.push(stampedSession);
    }

    fs.writeFileSync(filePath, JSON.stringify(sessions, null, 2));
    // Publish AFTER the write lands (no echo-before-persist race — mirrors
    // npcs.js PUT: writeFileSync → broadcast → res.json). The frame carries
    // the written row so mounted list views merge it instead of re-fetching.
    broadcastSessionsList(action, campaign, { id, row: stampedSession });
    res.json({ success: true, session: stampedSession });
  } catch (error) {
    console.error('Error updating session:', error);
    throw new Error('Failed to update session');
  }
}));

// ---------------------------------------------------------------------------
// GM-only lane — the Sessions planner is a GM-authoring surface (sidebar
// marks it localhostOnly; there is no visitor read/write consumer). The whole
// lane (reads AND writes) refuses non-localhost origins, mirroring the
// notes.js refuseUnlessGm wrapper shape (same 403 copy + dev-log). The
// factory offers no per-lane write hook, so the gate wraps the mounted router
// with a path-scoped use() BEFORE baseRouter (per-route use() after creation
// lands too late). bug-sessions-lane-no-gm-write-guard.
// ---------------------------------------------------------------------------
const isLocalhost = (req) => req.hostname === 'localhost' || req.hostname === '127.0.0.1';

function refuseUnlessGm(req, res) {
  if (isLocalhost(req)) return true;
  console.log(`[sessions] BLOCKED non-localhost ${req.method} ${req.originalUrl} — GM-only`);
  res.status(403).json({ error: 'Access denied: GM-only feature' });
  return false;
}

const router = Router();
router.use('/api/campaigns/:campaign/sessions', (req, res, next) => {
  if (!refuseUnlessGm(req, res)) return;
  next();
});
router.use(baseRouter);

export default router;
