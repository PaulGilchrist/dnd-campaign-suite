import path from 'path';
import fs from 'fs';
import { Router } from 'express';
import { processImageUpload, deleteCharacterImage } from '../utils/imageUtils.js';
import asyncHandler from '../utils/asyncHandler.js';
import { campaignDataFile, campaignImagesDir, ensureDataDir } from '../utils/campaignPaths.js';
import {
  createJsonEntityRouter,
  loadEntityList,
  conflictErrorBody,
  hasUpdateConflict,
  isResurrectionAttempt,
  stampForSave,
  upsertFrameClass,
} from '../utils/jsonEntityCrud.js';
import { publish } from '../utils/changeData.js';

const isLocalhost = (req) => req.hostname === 'localhost' || req.hostname === '127.0.0.1';

const broadcastNPCsList = (action, campaign, payload = {}) => {
  publish(`npcs-list-${campaign}`, { action, ...payload }, campaign);
};

// Owner invariant: npcs.json is reserved for CUSTOM NPCs — pre-made monsters
// come from the Encounter Builder and pull real stats from monsters.json.
// Saving a bestiary name here creates shadow entries whose placeholder stats
// override the real stat block when the GM clicks the tracker avatar.
let bestiaryNames = null;
function isBestiaryMonsterName(name) {
  if (!bestiaryNames) {
    const monstersPath = path.join(process.cwd(), 'public', 'data', 'monsters.json');
    try {
      const raw = JSON.parse(fs.readFileSync(monstersPath, 'utf-8'));
      const list = Array.isArray(raw) ? raw : (raw.monsters || []);
      bestiaryNames = new Set(list.map(m => String(m?.name || '').toLowerCase()).filter(Boolean));
    } catch (error) {
      console.error('Error loading monsters.json for NPC name guard:', error);
      return false; // monsters.json unreadable — never block legitimate NPC saves
    }
  }
  return bestiaryNames.has(String(name || '').trim().toLowerCase());
}

function bestiaryNameError(name) {
  return `"${name}" is a published monster — monsters join through the Encounter Builder with their real stat block. NPCs are for custom characters with their own name.`;
}

const baseRouter = createJsonEntityRouter('npcs', {
  idField: 'name',
  pluralDisplayName: 'NPCs',
  singularDisplayName: 'NPC',
  broadcast: broadcastNPCsList,
  validateList: (entities) => {
    for (const npc of entities || []) {
      // Trim before the guard + error, mirroring the PUT lane's newName
      // pattern — a bulk-save refusal quotes the same trimmed name the
      // client hint shows (no whitespace-padded echo).
      const name = (npc?.name || '').trim();
      if (isBestiaryMonsterName(name)) return bestiaryNameError(name);
    }
    return null;
  },
  onDelete: (npc) => {
    if (npc.imagePath) {
      deleteCharacterImage(npc.imagePath);
    }
  },
});

function renameImageForNewName(campaign, updatedNpc, originalImagePath) {
  const oldImageFullPath = path.join(process.cwd(), 'public', originalImagePath);
  if (!fs.existsSync(oldImageFullPath)) return;
  const ext = path.extname(oldImageFullPath);
  const newImageFileName = `${updatedNpc.name}${ext}`;
  const newImageFullPath = path.join(campaignImagesDir(campaign), newImageFileName);
  if (oldImageFullPath !== newImageFullPath) {
    fs.renameSync(oldImageFullPath, newImageFullPath);
    updatedNpc.imagePath = path.join('images', newImageFileName);
  }
}

function handleImageChange(campaign, updatedNpc, existingNpc, originalImagePath) {
  if ((!updatedNpc.imagePath || updatedNpc.imagePath === '') && originalImagePath) {
    deleteCharacterImage(originalImagePath);
    updatedNpc.imagePath = '';
  } else if (updatedNpc.image && updatedNpc.imageName) {
    processImageUpload(campaign, updatedNpc.name, updatedNpc, originalImagePath);
  } else if (existingNpc && updatedNpc.name !== existingNpc.name && originalImagePath) {
    renameImageForNewName(campaign, updatedNpc, originalImagePath);
  }
}

// PUT /api/campaigns/:campaign/npcs/:npcName — upsert by name with image
// handling. req.params is already percent-decoded exactly once by Express
// (envelope-truth convention, see jsonEntityCrud GET/DELETE); no second
// decodeURIComponent — that was the %252F double-encode class server half.
baseRouter.put('/api/campaigns/:campaign/npcs/:npcName', asyncHandler((req, res) => {
  try {
    const { campaign, npcName } = req.params;
    const updatedNpc = req.body;
    const npcPath = campaignDataFile(campaign, 'npcs.json');

    ensureDataDir(campaign);

    let npcs = [];
    if (fs.existsSync(npcPath)) {
      npcs = JSON.parse(fs.readFileSync(npcPath, 'utf-8'));
    }
    if (!Array.isArray(npcs)) npcs = [];

    const existingIndex = npcs.findIndex(n => n.name === npcName);
    const existingNpc = existingIndex !== -1 ? npcs[existingIndex] : null;

    // Duplicate-name guard (mirrors maps.js rename guard): a rename must not
    // collide case-insensitively with another NPC's name.
    const newName = (updatedNpc.name || '').trim();
    if (!newName) {
      return res.status(400).json({ error: 'NPC name is required' });
    }
    const nameCollision = npcs.find(n =>
      n.name !== npcName && (n.name || '').toLowerCase() === newName.toLowerCase()
    );
    if (nameCollision) {
      return res.status(400).json({ error: 'An NPC with that name already exists' });
    }

    // Owner invariant (see isBestiaryMonsterName above): no bestiary monsters in npcs.json.
    if (isBestiaryMonsterName(newName)) {
      return res.status(400).json({ error: bestiaryNameError(newName) });
    }

    // Concurrent-save guard (mirrors jsonEntityCrud POST): an echoed stale
    // updatedAt proves this tab never read the current row — refuse BEFORE
    // touching image files so a rejected save is fully inert.
    if (hasUpdateConflict(existingNpc, updatedNpc)) {
      return res.status(409).json(conflictErrorBody('NPC', npcName));
    }

    // Resurrection leg (mirrors the array lane's guard): the row is gone from
    // disk (deleted in another tab/session) yet the sender echoes the stamp it
    // read while the row still existed — refuse instead of silently reviving
    // the deleted NPC. A genuine create carries no updatedAt (see
    // isResurrectionAttempt).
    if (isResurrectionAttempt(existingNpc, updatedNpc, npcName)) {
      return res.status(409).json(conflictErrorBody('NPC', npcName, 'created or deleted'));
    }

    handleImageChange(campaign, updatedNpc, existingNpc, existingNpc?.imagePath);

    const stampedNpc = stampForSave(updatedNpc, existingNpc);
    // Frame action class via the shared PUT-lane discriminator (see
    // upsertFrameClass).
    const { action, id } = upsertFrameClass(existingNpc, stampedNpc);
    if (existingIndex !== -1) {
      npcs[existingIndex] = stampedNpc;
    } else {
      npcs.push(stampedNpc);
    }

    fs.writeFileSync(npcPath, JSON.stringify(npcs, null, 2));
    // The frame carries the written row so mounted list views merge it
    // instead of re-fetching the lane.
    broadcastNPCsList(action, campaign, { id, row: stampedNpc });
    res.json({ success: true, npc: stampedNpc });
  } catch (error) {
    console.error('Error updating NPC:', error);
    throw new Error('Failed to update NPC');
  }
}));

// ---------------------------------------------------------------------------
// Write authority — the NPC manager is a GM-authoring lane (sidebar marks it
// localhostOnly), mirroring the notes.js refuseUnlessGm wrapper shape (same
// 403 copy + dev-log): every WRITE (whole-array POST, per-row DELETE, and
// the PUT-upsert above) refuses non-localhost origins. READS stay open to
// visitors because player-side runtime features legitimately consume GET
// /npcs from non-localhost tabs: the visitor-visible Initiative view fetches
// the list at mount (Initiative.jsx loadNPCs effect, ungated by isLocalhost),
// and the player attack pipeline reads NPC rows for map-aware modifiers
// (contextBuilder-map.js / automation/common/damageRoll.js loadNPCs calls —
// both degrade to the sync context when the fetch 403s, silently losing
// cover/range/melee-proximity math on player rolls). The factory offers no
// per-lane write hook, so the gate wraps the mounted router with a path-
// scoped use() BEFORE baseRouter. bug-npcs-factions-settlements-lanes-no-
// origin-guard.
// ---------------------------------------------------------------------------
function refuseUnlessGm(req, res) {
  if (isLocalhost(req)) return true;
  console.log(`[npcs] BLOCKED non-localhost ${req.method} ${req.originalUrl} — GM-only`);
  res.status(403).json({ error: 'Access denied: GM-only feature' });
  return false;
}

// ---------------------------------------------------------------------------
// Player-facing board read lane (map-campaign-weave plan): the narrow chip
// lane for the map's POI popover "present here" NPC chips. GET /npcs above is
// already origin-open (the initiative/attack lanes consume full rows), but a
// map board must not pull full stat blocks for name+attitude chips — this
// whitelist (owner ruling 2026-12-10, mirroring /quests/board and
// /factions/standings) carries ONLY { name, attitude, race, classRole };
// secrets/goals/notes never cross THIS lane, and unapproved AI draft rows are
// dropped for every origin. Updates reach players via the existing
// `npcs-list-<campaign>` SSE broadcast. Registered BEFORE the gate use() —
// the quests.js ordering law (explicit read wins over the factory's /:id).
// ---------------------------------------------------------------------------
const BOARD_FIELDS = ['name', 'attitude', 'race', 'classRole'];

function toBoardRow(npc) {
  return BOARD_FIELDS.reduce((picked, field) => {
    if (npc[field] !== undefined) picked[field] = npc[field];
    return picked;
  }, {});
}

const router = Router();
router.get('/api/campaigns/:campaign/npcs/board', asyncHandler((req, res) => {
  const npcs = loadEntityList(req.params.campaign, 'npcs')
    .filter(row => row && row.draft !== true)
    .map(toBoardRow);
  res.json({ npcs });
}));
router.use('/api/campaigns/:campaign/npcs', (req, res, next) => {
  if (req.method !== 'GET' && !refuseUnlessGm(req, res)) return;
  next();
});
router.use(baseRouter);

export default router;
