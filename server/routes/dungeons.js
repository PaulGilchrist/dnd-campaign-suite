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

// Display noun for conflict/404 copy (matches the Settlements lane's 'Settlement';
// duplicate-name 400 copy stays lowercase 'A dungeon with that name already exists').
const SINGULAR_DISPLAY_NAME = 'Dungeon';

const isLocalhost = (req) => req.hostname === 'localhost' || req.hostname === '127.0.0.1';

// Mirrors broadcastSettlementsList (routes/settlements.js): every list mutation
// publishes a `dungeons-list-<campaign>` SSE frame so other GM tabs merge the
// mutation live (payload shape per the listFrameAdoption contract).
const broadcastDungeonsList = (action, campaign, payload = {}) => {
  publish(`dungeons-list-${campaign}`, { action, ...payload }, campaign);
};

// Rooms shape guard (dungeons-lane plan Phase 3): rooms are an OPTIONAL
// adventure-module-style area list on a dungeon row. When present it must be an
// array of { name (non-empty), description?, mapName?, poiId? } — a room's map
// anchor is ALL-OR-NOTHING (both mapName and poiId non-empty strings, or
// neither), so the indoor popover resolves an anchor honestly (a dangling one
// simply resolves to nothing). ONE discriminator serves BOTH write lanes — the
// whole-array POST via validateList and the PUT-upsert guard below — so they
// can never drift apart (the settlements size-enum precedent). A row WITHOUT
// the rooms key stays valid (never-invent).
// Per-room anchor verdict (dungeons-lane plan Phase 3): the map anchor is
// ALL-OR-NOTHING (both mapName and poiId non-empty strings, or both absent —
// the canonical unanchored shape). Hoisted out of findInvalidRoomsError so it
// stays under its complexity ceiling. Returns the room-portion of the 400 copy,
// or null when the anchor is valid.
function roomAnchorError(room, roomName) {
  const hasMap = room.mapName !== undefined;
  const hasPoi = room.poiId !== undefined;
  if (hasMap !== hasPoi) {
    return `room "${roomName}" anchor needs both a map and a marker (or neither)`;
  }
  if (!hasMap) return null;
  const mapOk = typeof room.mapName === 'string' && room.mapName.trim() !== '';
  const poiOk = typeof room.poiId === 'string' && room.poiId.trim() !== '';
  if (!mapOk || !poiOk) {
    return `room "${roomName}" anchor map/marker must be non-empty strings`;
  }
  return null;
}

export function findInvalidRoomsError(dungeons) {
  for (const dungeon of dungeons || []) {
    const rooms = dungeon?.rooms;
    if (rooms === undefined) continue;
    const label = typeof dungeon?.name === 'string' && dungeon.name.trim()
      ? ` "${dungeon.name.trim()}"` : '';
    if (!Array.isArray(rooms)) {
      return `Dungeon${label} rooms must be a list`;
    }
    for (const room of rooms) {
      const roomName = room && typeof room.name === 'string' ? room.name.trim() : '';
      if (!roomName) {
        return `Dungeon${label} has a room without a name`;
      }
      const anchorError = roomAnchorError(room, roomName);
      if (anchorError) {
        return `Dungeon${label} ${anchorError}`;
      }
    }
  }
  return null;
}

const baseRouter = createJsonEntityRouter('dungeons', {
  idField: 'name',
  pluralDisplayName: 'dungeons',
  singularDisplayName: SINGULAR_DISPLAY_NAME,
  // Factory lanes: whole-array POST publishes 'replaced', DELETE publishes
  // 'deleted' — both AFTER the disk write lands (jsonEntityCrud sequencing).
  broadcast: broadcastDungeonsList,
  validateList: (dungeons) => findDuplicateNameError(dungeons, 'dungeon')
    || findInvalidRoomsError(dungeons),
});

// PUT /api/campaigns/:campaign/dungeons/:dungeonName — upsert by name.
// req.params is already percent-decoded exactly once by Express (envelope-truth
// convention, see jsonEntityCrud GET/DELETE); no second decodeURIComponent.
// Mirrors the settlements PUT lane verbatim (minus the size enum — dungeons
// carry no enum field).
baseRouter.put('/api/campaigns/:campaign/dungeons/:dungeonName', asyncHandler((req, res) => {
  try {
    const { campaign, dungeonName } = req.params;
    const updatedDungeon = req.body;
    const filePath = campaignDataFile(campaign, 'dungeons.json');

    ensureDataDir(campaign);

    let dungeons = [];
    if (fs.existsSync(filePath)) {
      dungeons = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
    if (!Array.isArray(dungeons)) dungeons = [];

    const existingIndex = dungeons.findIndex(d => d.name === dungeonName);

    // Duplicate-name guard (mirrors settlements.js PUT guard): a rename must
    // not collide case-insensitively with ANOTHER dungeon's name.
    const newName = (updatedDungeon.name || '').trim();
    if (!newName) {
      return res.status(400).json({ error: 'Dungeon name is required' });
    }
    const nameCollision = dungeons.find((d, i) =>
      i !== existingIndex && (d.name || '').toLowerCase() === newName.toLowerCase()
    );
    if (nameCollision) {
      return res.status(400).json({ error: 'A dungeon with that name already exists' });
    }

    // Rooms shape guard (shared discriminator with the POST validateList — see
    // findInvalidRoomsError above): the PUT-upsert lane must refuse malformed
    // rooms the same way the array lane does.
    const roomsError = findInvalidRoomsError([updatedDungeon]);
    if (roomsError) {
      return res.status(400).json({ error: roomsError });
    }

    // Concurrent-save guard (mirrors jsonEntityCrud POST): stale echoed stamp
    // = this tab never read the current row — refuse instead of clobbering.
    const existingDungeon = existingIndex !== -1 ? dungeons[existingIndex] : null;
    if (hasUpdateConflict(existingDungeon, updatedDungeon)) {
      const displayName = existingDungeon.name || dungeonName;
      return res.status(409).json(conflictErrorBody(SINGULAR_DISPLAY_NAME, displayName));
    }

    // Resurrection leg (shared discriminator isResurrectionAttempt): a PUT
    // whose name is absent from disk but echoes an updatedAt stamp is a stale
    // editor reviving a dungeon deleted elsewhere — refuse instead of undoing
    // the delete. A genuine upsert-create carries no updatedAt.
    if (isResurrectionAttempt(existingDungeon, updatedDungeon, dungeonName)) {
      return res.status(409).json(
        conflictErrorBody(SINGULAR_DISPLAY_NAME, updatedDungeon.name || dungeonName, 'created or deleted')
      );
    }

    const stampedDungeon = stampForSave(updatedDungeon, existingDungeon);
    // Frame action class via the shared PUT-lane discriminator (see upsertFrameClass).
    const { action, id } = upsertFrameClass(existingDungeon, stampedDungeon);
    if (existingIndex !== -1) {
      dungeons[existingIndex] = stampedDungeon;
    } else {
      dungeons.push(stampedDungeon);
    }

    fs.writeFileSync(filePath, JSON.stringify(dungeons, null, 2));
    // Publish AFTER the write lands (no echo-before-persist race): the frame
    // carries the written row so mounted list views merge it instead of re-fetching.
    broadcastDungeonsList(action, campaign, { id, row: stampedDungeon });
    res.json({ success: true, dungeon: stampedDungeon });
  } catch (error) {
    console.error('Error updating dungeon:', error);
    throw new Error('Failed to update dungeon');
  }
}));

// ---------------------------------------------------------------------------
// GM-only lane — the Dungeons planner is a GM-authoring surface (sidebar marks
// it localhostOnly; the owner ruling 2026-12-26 keeps dungeons GM-only with NO
// player board lane, so unlike settlements/quests there is no narrow visitor
// GET registered here). The whole lane (reads AND writes, including the
// PUT-upsert above) refuses non-localhost origins, mirroring the sessions.js /
// quests.js refuseUnlessGm wrapper shape (same 403 copy + dev-log). The gate
// wraps the mounted router with a path-scoped use() BEFORE baseRouter so the
// custom PUT lane is covered too.
// ---------------------------------------------------------------------------
function refuseUnlessGm(req, res) {
  if (isLocalhost(req)) return true;
  console.log(`[dungeons] BLOCKED non-localhost ${req.method} ${req.originalUrl} — GM-only`);
  res.status(403).json({ error: 'Access denied: GM-only feature' });
  return false;
}

const router = Router();
router.use('/api/campaigns/:campaign/dungeons', (req, res, next) => {
  if (!refuseUnlessGm(req, res)) return;
  next();
});
router.use(baseRouter);

export default router;
