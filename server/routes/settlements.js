import fs from 'fs';
import { Router } from 'express';
import { campaignDataFile, ensureDataDir } from '../utils/campaignPaths.js';
import asyncHandler from '../utils/asyncHandler.js';
import {
  createJsonEntityRouter,
  loadEntityList,
  conflictErrorBody,
  hasUpdateConflict,
  isResurrectionAttempt,
  stampForSave,
  upsertFrameClass,
} from '../utils/jsonEntityCrud.js';
import { findDuplicateNameError } from '../utils/nameUniqueness.js';
import { publish } from '../utils/changeData.js';

// Display noun for conflict/404 copy (matches the NPC lane's 'NPC'; duplicate-
// name 400 copy stays lowercase 'A settlement with that name already exists').
const SINGULAR_DISPLAY_NAME = 'Settlement';

const isLocalhost = (req) => req.hostname === 'localhost' || req.hostname === '127.0.0.1';

// Mirrors broadcastNPCsList (routes/npcs.js) / broadcastNotesList
// (routes/notes.js): every list mutation publishes a `settlements-list-<campaign>`
// SSE frame so other GM tabs merge the mutation live (improve settlements-sessions-no-list-sse; payload shape per the listFrameAdoption contract).
const broadcastSettlementsList = (action, campaign, payload = {}) => {
  publish(`settlements-list-${campaign}`, { action, ...payload }, campaign);
};

// ---------------------------------------------------------------------------
// Size enum guard (run Q backlog 2026-12-02): the authored editor offers
// exactly the four SIZE_* select values below (Settlements.jsx), and the row
// badge icon/colors are looked up by these keys — an API-only value like
// "citadel" renders the raw word with fallback styling (split face). There is
// no sensible clamp for an enum, so the lane refuses with a plain-English 400
// naming the allowed values (duplicate-name 400 copy style). ONE discriminator
// serves BOTH write lanes — the whole-array POST via validateList and the
// PUT-upsert guard below — so they can never drift apart. A row WITHOUT the
// size key stays valid — never-invent (the list falls back to the village
// styling for absent sizes).
// ---------------------------------------------------------------------------
export const SETTLEMENT_SIZES = ['village', 'town', 'city', 'metropolis'];

export function findInvalidSizeError(settlements) {
  for (const settlement of settlements || []) {
    const size = settlement?.size;
    if (size === undefined) continue;
    if (!SETTLEMENT_SIZES.includes(size)) {
      const label = typeof settlement?.name === 'string' && settlement.name.trim()
        ? ` "${settlement.name.trim()}"`
        : '';
      return `Settlement${label} size must be one of: ${SETTLEMENT_SIZES.join(', ')}`;
    }
  }
  return null;
}

const baseRouter = createJsonEntityRouter('settlements', {
  idField: 'name',
  pluralDisplayName: 'settlements',
  singularDisplayName: SINGULAR_DISPLAY_NAME,
  // Factory lanes: whole-array POST publishes 'replaced', DELETE publishes
  // 'deleted' — both AFTER the disk write lands (jsonEntityCrud sequencing).
  broadcast: broadcastSettlementsList,
  validateList: (settlements) => findDuplicateNameError(settlements, 'settlement')
    || findInvalidSizeError(settlements),
});

// Resolve the row a PUT/URL parameter targets (run-G backlog: PUT-by-id used
// to match nothing, so the dup-name guard self-collided the 400 before the
// conflict guard could fire). Rows are keyed by name — the client contract in
// src/services/campaign/settlementsService.js — but may also carry a generator
// `id`; match name first (backward compatible), then id.
export function resolveSettlementIndex(rows, param) {
  const byName = rows.findIndex(s => s.name === param);
  if (byName !== -1) return byName;
  return rows.findIndex(s => s.id != null && s.id === param);
}

// PUT /api/campaigns/:campaign/settlements/:settlementName — upsert by id-or-name.
// req.params is already percent-decoded exactly once by Express (envelope-truth
// convention, see jsonEntityCrud GET/DELETE); no second decodeURIComponent —
// that was the %252F double-encode class server half.
baseRouter.put('/api/campaigns/:campaign/settlements/:settlementName', asyncHandler((req, res) => {
  try {
    const { campaign, settlementName } = req.params;
    const updatedSettlement = req.body;
    const filePath = campaignDataFile(campaign, 'settlements.json');

    ensureDataDir(campaign);

    let settlements = [];
    if (fs.existsSync(filePath)) {
      settlements = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
    if (!Array.isArray(settlements)) settlements = [];

    const existingIndex = resolveSettlementIndex(settlements, settlementName);

    // Duplicate-name guard (mirrors npcs.js PUT guard): a rename must not
    // collide case-insensitively with ANOTHER settlement's name — the
    // resolved row itself is excluded (not just URL-name-equal rows) so the
    // id leg, whose URL never equals the row's name, never self-collides.
    const newName = (updatedSettlement.name || '').trim();
    if (!newName) {
      return res.status(400).json({ error: 'Settlement name is required' });
    }
    // Size enum guard (shared discriminator with the POST validateList — see
    // findInvalidSizeError above): the PUT-upsert lane must refuse impossible
    // sizes the same way the array lane does.
    const sizeError = findInvalidSizeError([updatedSettlement]);
    if (sizeError) {
      return res.status(400).json({ error: sizeError });
    }
    const nameCollision = settlements.find((s, i) =>
      i !== existingIndex && (s.name || '').toLowerCase() === newName.toLowerCase()
    );
    if (nameCollision) {
      return res.status(400).json({ error: 'A settlement with that name already exists' });
    }

    // Concurrent-save guard (mirrors jsonEntityCrud POST): stale echoed stamp
    // = this tab never read the current row — refuse instead of clobbering.
    const existingSettlement = existingIndex !== -1 ? settlements[existingIndex] : null;
    if (hasUpdateConflict(existingSettlement, updatedSettlement)) {
      const displayName = existingSettlement.name || settlementName;
      return res.status(409).json(conflictErrorBody(SINGULAR_DISPLAY_NAME, displayName));
    }

    // Resurrection leg (mirrors the array lane's guard, shared discriminator
    // isResurrectionAttempt): a PUT whose id-or-name is absent from disk but
    // echoes an updatedAt stamp is a stale editor reviving a settlement
    // deleted elsewhere — refuse instead of undoing the delete. A genuine
    // upsert-create carries no updatedAt, so creation stays unaffected.
    if (isResurrectionAttempt(existingSettlement, updatedSettlement, settlementName)) {
      return res.status(409).json(
        conflictErrorBody(SINGULAR_DISPLAY_NAME, updatedSettlement.name || settlementName, 'created or deleted')
      );
    }

    const stampedSettlement = stampForSave(updatedSettlement, existingSettlement);
    // Frame action class via the shared PUT-lane discriminator (see
    // upsertFrameClass).
    const { action, id } = upsertFrameClass(existingSettlement, stampedSettlement);
    if (existingIndex !== -1) {
      settlements[existingIndex] = stampedSettlement;
    } else {
      settlements.push(stampedSettlement);
    }

    fs.writeFileSync(filePath, JSON.stringify(settlements, null, 2));
    // Publish AFTER the write lands (no echo-before-persist race — mirrors
    // npcs.js PUT: writeFileSync → broadcast → res.json). The frame carries
    // the written row so mounted list views merge it instead of re-fetching.
    broadcastSettlementsList(action, campaign, { id, row: stampedSettlement });
    res.json({ success: true, settlement: stampedSettlement });
  } catch (error) {
    console.error('Error updating settlement:', error);
    throw new Error('Failed to update settlement');
  }
}));

// ---------------------------------------------------------------------------
// Player-facing board read lane (map-campaign-weave plan): the narrow
// visitor-open door on this path, mirroring quests.js /quests/board and
// factions.js /factions/standings. The response is a field WHITELIST —
// owner ruling 2026-12-10: `description`, `notes` and `threat` are GM planning
// text and never leave the server; `playerDescription` is the authored
// player-facing line (Settlements editor), and the whitelisted public fields
// (name/size/government/atmosphere/population/tags/services/rumors) are what
// the map's POI popover renders for a bound settlement. Unapproved AI draft
// rows are dropped for every origin (the board-lane doctrine). Updates reach
// players via the existing `settlements-list-<campaign>` SSE broadcast.
// ---------------------------------------------------------------------------
const BOARD_FIELDS = ['name', 'size', 'government', 'atmosphere', 'population', 'tags', 'services', 'rumors', 'playerDescription'];

function toBoardRow(row) {
  return BOARD_FIELDS.reduce((picked, field) => {
    if (row[field] !== undefined) picked[field] = row[field];
    return picked;
  }, {});
}

// ---------------------------------------------------------------------------
// GM-only lane — the Settlements planner is a GM-authoring surface (sidebar
// marks it localhostOnly; every client consumer of /settlements is a GM-only
// view — Settlements.jsx, the Sessions planner's picker, Campaign Admin's
// AiWorldConsole, and the CampaignBuilder draft lane — no visitor reads it).
// The whole lane (reads AND writes, including the PUT-upsert above) refuses
// non-localhost origins, mirroring the sessions.js / quests.js refuseUnlessGm
// wrapper shape (same 403 copy + dev-log). The gate wraps the mounted router
// with a path-scoped use() BEFORE baseRouter so the custom PUT lane is
// covered too. bug-npcs-factions-settlements-lanes-no-origin-guard. The board
// GET above is registered BEFORE this gate — the quests.js ordering law: the
// narrow open read must win over both the gate and the factory's /:id route.
// ---------------------------------------------------------------------------
function refuseUnlessGm(req, res) {
  if (isLocalhost(req)) return true;
  console.log(`[settlements] BLOCKED non-localhost ${req.method} ${req.originalUrl} — GM-only`);
  res.status(403).json({ error: 'Access denied: GM-only feature' });
  return false;
}

const router = Router();
router.get('/api/campaigns/:campaign/settlements/board', asyncHandler((req, res) => {
  const settlements = loadEntityList(req.params.campaign, 'settlements')
    .filter(row => row && row.draft !== true)
    .map(toBoardRow);
  res.json({ settlements });
}));
router.use('/api/campaigns/:campaign/settlements', (req, res, next) => {
  if (!refuseUnlessGm(req, res)) return;
  next();
});
router.use(baseRouter);

export default router;
