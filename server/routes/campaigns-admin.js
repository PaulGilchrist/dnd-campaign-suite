import express from 'express';
import fs from 'fs';
import path from 'path';
import os from 'os';
import * as archiverLib from 'archiver';
import extractZip from 'extract-zip';
import multerLib from 'multer';
import yauzlLib from 'yauzl';
import asyncHandler from '../utils/asyncHandler.js';
import { campaignDir, campaignMapsDir, campaignImagesDir, campaignDataDir, campaignDataFile, campaignSnapshotDir, campaignSnapshotFile } from '../utils/campaignPaths.js';
import { createSnapshot, listSnapshotFiles } from '../utils/campaignSnapshots.js';
import { characterChangeData, spellOverlayData, activeMaps, saveFile, markDirty, publish, readFile } from '../utils/changeData.js';
import { bucketKeySlug, censusChangeDataKeys } from '../utils/changeDataKeys.js';
import { CAMPAIGN_TYPES, writeCampaignMeta } from './campaigns-meta.js';
// The published world-map path and its campaign file name live in the maps lane
// (which also serves the refresh route), so seed and refresh cannot drift.
// readWorldAtlasId feeds the same atlas-derivation stamp the refresh lane
// stamps (plan map-resize.md), so a seeded copy carries the resize lock from
// its first write.
import { WORLD_OVERVIEW_FILE, WORLD_OVERVIEW_MAP_FILE, readWorldAtlasId } from './maps.js';
import { logCache, flushLogs } from './log.js';

const router = express.Router();

// Faerûn world-map seed (plan .opencode/plans/faerun-world-map.md): every new
// campaign starts holding the shared world-overview map so the world map is
// the primary map everywhere without a per-campaign authoring step. A missing
// asset is a deployment problem, not a creation failure — log it and carry on.
// The published path + campaign file name are the maps lane's constants, so the
// creation seed and the refresh lane can never disagree about the same file.

function seedWorldOverviewMap(campaignName) {
    if (!fs.existsSync(WORLD_OVERVIEW_FILE)) {
        console.error(`[campaigns] world-map overview asset missing (${WORLD_OVERVIEW_FILE}) — new campaign "${campaignName}" starts without the Faerûn world map`);
        return;
    }
    // Atlas-derivation stamp (plan map-resize.md): the seed copy carries the
    // same resize lock as the refresh lane — the overview's grid edges already
    // sit on atlas sections this campaign does not hold, so it can never be
    // grown or shrunk. An unreadable atlas id proceeds WITHOUT the stamp
    // (readWorldAtlasId logs it loudly — best-effort, never silent).
    const overview = JSON.parse(fs.readFileSync(WORLD_OVERVIEW_FILE, 'utf-8'));
    const atlasId = readWorldAtlasId();
    if (atlasId) overview.worldAtlas = atlasId;
    fs.writeFileSync(path.join(campaignMapsDir(campaignName), WORLD_OVERVIEW_MAP_FILE), JSON.stringify(overview, null, 2));
    console.log(`[campaigns] seeded Faerûn world overview map into "${campaignName}"`);
}

const UPLOAD_SIZE_LIMIT = 100 * 1024 * 1024; // 100 MB — adjust as needed
const upload = multerLib({ storage: multerLib.memoryStorage(), limits: { fileSize: UPLOAD_SIZE_LIMIT } });

// Multer rejects oversized (and malformed) uploads BEFORE the route body
// runs, so its errors bypass the route's try/catch and would land on the
// default Express HTML error handler — leaking a full stack trace with
// absolute server paths. Convert them to the JSON error shape every other
// admin route uses. MulterError codes/messages are static library strings,
// safe to surface.
const uploadSingle = upload.single('file');
function uploadWithJsonErrors(req, res, next) {
    uploadSingle(req, res, (err) => {
        // Gate the Host before reading the error: a foreign client must get
        // the same 403 here that the route bodies enforce, never a
        // multer-detail leak.
        if (!isLocalhost(req)) {
            return res.status(403).json({ error: 'Only available on localhost' });
        }
        if (!err) return next();
        console.error(`Upload rejected for ${req.params.campaign}: ${err.message}`);
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ error: `File too large (limit ${UPLOAD_SIZE_LIMIT / (1024 * 1024)} MB)` });
        }
        if (err.name === 'MulterError') {
            return res.status(400).json({ error: err.message });
        }
        return res.status(400).json({ error: 'Upload failed: could not read the uploaded file' });
    });
}

function isLocalhost(req) {
    return req.hostname === 'localhost' || req.hostname === '127.0.0.1';
}

// POST /api/campaigns/migrate-image-paths (legacy bulk imagePath migration) was
// removed 2026-10-28: one-time migration already complete, zero callers, and it
// lacked the isLocalhost gate every sibling here carries (owner decision: delete;
// pin in campaigns-admin-migrate.test.js).

// API endpoint to create a new campaign folder. An optional `type`
// ('standard' | 'arena' | 'starter') from the quick-create presets is stamped
// into campaign-meta.json SYNCHRONOUSLY here (writeCampaignMeta — the same
// immediate-write idiom as the mkdirs above), so a GET /api/campaigns issued
// the instant this response returns already reports the preset type: folders
// and types can never disagree for a fresh campaign (backlog SS 2026-11-22 —
// the old follow-up PUT /meta write left a multi-call window where the
// selection list rendered the new row without its badge).
router.post('/api/campaigns', asyncHandler((req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaignName, type } = req.body;

    if (!campaignName || campaignName.trim() === '') {
        return res.status(400).json({ error: 'Campaign name is required' });
    }

    // Validate BEFORE any mkdir so a malformed type creates no half-baked folder.
    if (type !== undefined && !CAMPAIGN_TYPES.includes(type)) {
        return res.status(400).json({ error: `campaign type must be one of ${CAMPAIGN_TYPES.join(', ')}` });
    }

    const newCampaignDir = campaignDir(campaignName.trim());

    if (fs.existsSync(newCampaignDir)) {
        return res.status(400).json({ error: 'Campaign already exists' });
    }

    fs.mkdirSync(newCampaignDir);
    // Create maps subdirectory for campaign map files
    fs.mkdirSync(campaignMapsDir(campaignName.trim()), { recursive: true });
    // Create images subdirectory for character images
    fs.mkdirSync(campaignImagesDir(campaignName.trim()), { recursive: true });
    // Create data subdirectory for character change data
    fs.mkdirSync(campaignDataDir(campaignName.trim()), { recursive: true });
    // Share the Faerûn world overview map with the new campaign (not activated —
    // the GM picks it as primary when they want it).
    seedWorldOverviewMap(campaignName.trim());

    // Stamp the preset type before publishing and before responding (see
    // header comment) — the SSE-triggered refetch always reads the finished pair.
    if (type !== undefined) {
        writeCampaignMeta(campaignName.trim(), type);
    }

    // Live-sync (starter-seed doctrine, 71f617299): app-level `campaigns-list`
    // event so open campaign-selection tabs refresh their folder rows without
    // a reload. Routed with an explicit campaign target (the key carries no
    // parseable prefix): publish() always fans targeted events to the shared
    // SSE client's app-level subscribers (empty campaignName — the selection
    // screen) as well as same-campaign tabs.
    publish('campaigns-list', { action: 'created', campaign: campaignName.trim() }, campaignName.trim());

    res.status(201).json({ message: 'Campaign created successfully', campaignName: campaignName.trim() });
}));

// Move in-memory Maps keyed by campaign name from old to new
function migrateCampaignMemoryMaps(oldName, newName) {
    if (characterChangeData.has(oldName)) {
        characterChangeData.set(newName, characterChangeData.get(oldName));
        characterChangeData.delete(oldName);
    }
    if (spellOverlayData.has(oldName)) {
        spellOverlayData.set(newName, spellOverlayData.get(oldName));
        spellOverlayData.delete(oldName);
    }
    if (activeMaps.has(oldName)) {
        activeMaps.set(newName, activeMaps.get(oldName));
        activeMaps.delete(oldName);
    }
    if (logCache.has(oldName)) {
        logCache.set(newName, logCache.get(oldName));
        logCache.delete(oldName);
    }
}

function isCharacterJsonFile(file) {
    return file.endsWith('.json') && !file.startsWith('campaign-') && !file.startsWith('npcs') && !file.startsWith('quests') && !file.startsWith('factions') && !file.startsWith('settlements') && !file.startsWith('dungeons');
}

// Update imagePath fields in character JSON files after a campaign rename
function renameImagePathsInCharacterFiles(newCampaignDir, campaign) {
    try {
        const files = fs.readdirSync(newCampaignDir);
        for (const file of files) {
            if (!isCharacterJsonFile(file)) continue;
            const filePath = path.join(newCampaignDir, file);
            try {
                const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
                if (data.imagePath && typeof data.imagePath === 'string' && data.imagePath.includes('campaigns/')) {
                    data.imagePath = data.imagePath.replace(`campaigns/${campaign}`, 'images');
                    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
                }
            } catch (_err) {
                // Skip files that can't be parsed as JSON
            }
        }
    } catch (err) {
        console.error(`Failed to update imagePath in character files:`, err.message);
    }
}

// Update imagePath fields in NPC data after a campaign rename
function renameImagePathsInNpcData(npcsPath, campaign) {
    try {
        if (!fs.existsSync(npcsPath)) return;
        const npcs = JSON.parse(fs.readFileSync(npcsPath, 'utf-8'));
        if (!Array.isArray(npcs)) return;
        let changed = false;
        for (const npc of npcs) {
            if (npc.imagePath && typeof npc.imagePath === 'string' && npc.imagePath.includes('campaigns/')) {
                npc.imagePath = npc.imagePath.replace(`campaigns/${campaign}`, 'images');
                changed = true;
            }
        }
        if (changed) {
            fs.writeFileSync(npcsPath, JSON.stringify(npcs, null, 2));
        }
    } catch (err) {
        console.error(`Failed to update imagePath in NPC data:`, err.message);
    }
}

// API endpoint to rename a campaign directory
router.put('/api/campaigns/:campaign', asyncHandler((req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;
    const { newName } = req.body;

    if (!newName || newName.trim() === '') {
        return res.status(400).json({ error: 'New campaign name is required' });
    }

    const trimmedName = newName.trim();
    const oldCampaignDir = campaignDir(campaign);
    const newCampaignDir = campaignDir(trimmedName);

    if (!fs.existsSync(oldCampaignDir)) {
        return res.status(404).json({ error: 'Campaign not found' });
    }

    if (fs.existsSync(newCampaignDir)) {
        return res.status(400).json({ error: 'Campaign already exists' });
    }

    fs.renameSync(oldCampaignDir, newCampaignDir);

    migrateCampaignMemoryMaps(campaign, trimmedName);
    renameImagePathsInCharacterFiles(newCampaignDir, campaign);
    renameImagePathsInNpcData(campaignDataFile(trimmedName, 'npcs.json'), campaign);

    // Persist the migrated change data to the new campaign path
    saveFile();
    markDirty(trimmedName);

    // Live-sync the selection list (see campaigns-list note on POST above).
    publish('campaigns-list', { action: 'renamed', campaign: trimmedName, from: campaign }, trimmedName);

    res.json({ message: 'Campaign renamed successfully', campaignName: trimmedName });
}));

// API endpoint to delete a campaign and all its files/images
router.delete('/api/campaigns/:campaign', asyncHandler((req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;
    const dir = campaignDir(campaign);

    if (!fs.existsSync(dir)) {
        return res.status(404).json({ error: 'Campaign not found' });
    }

    // Remove the entire campaign directory
    fs.rmSync(dir, { recursive: true, force: true });

    // Adjudication-prompt retire echoes — the SAME convergence as the clear
    // lanes (publishPromptRetireEchoes above): a deleted campaign must not
    // leave mounted prompt overlays (SavePrompt/Concentration/DeathSave) or
    // their PRODUCERS (e.g. ElementalAttunementModal's pending prompts,
    // fixpass#816) dangling with answerable prompts whose honest answers
    // re-create store keys and log rows for a campaign that no longer
    // exists. Read the store map BEFORE the purge (the helper reads it live).
    publishPromptRetireEchoes(campaign);

    // Purge in-memory maps so saveFile() sweeps cannot resurrect the deleted campaign
    characterChangeData.delete(campaign);
    spellOverlayData.delete(campaign);
    activeMaps.delete(campaign);
    logCache.delete(campaign);
    // Mounted initiative boards must retire their combat state at the DELETE
    // seam too (owner ruling 2026-12-19 BATCH 1 — fixpass#816 follow-on):
    // the same combatSummary + lastAttack null-echo set as the clear lanes
    // above, so a board mounted on another tab unmounts instead of surviving
    // stale — and a later turn-walk cannot re-persist a cleared board
    // against a campaign that no longer exists.
    publish(`change-${campaign}-combatSummary`, null, campaign);
    publish(`change-${campaign}-lastAttack`, null, campaign);
    // Mounted map tabs must retire overlay geometry the server just wiped
    // (same live-retire the in-editor Clear All gets from spell-overlay.js).
    publish(`spell-overlay-${campaign}`, { action: 'clear' }, campaign);
    // Live-sync: open selection tabs drop the deleted row without a reload.
    publish('campaigns-list', { action: 'deleted', campaign }, campaign);

    res.json({ message: 'Campaign deleted successfully' });
}));

// Roster of character-bucket names a top-level change-data key may legally
// carry: every character JSON file in the campaign folder (same heuristic the
// rename lane uses) plus every creature name on the live combatSummary board
// (joined monsters write their own runtime buckets). Slugged bucket-key form
// (see changeDataKeys.js), so display-name/filename spelling variants agree.
function knownBucketSlugs(campaign, data) {
    const characterFileSlugs = new Set();
    try {
        for (const file of fs.readdirSync(campaignDir(campaign))) {
            if (!isCharacterJsonFile(file)) continue;
            characterFileSlugs.add(bucketKeySlug(file.slice(0, -'.json'.length)));
        }
    } catch (err) {
        console.error(`Failed to list character files for census (${campaign}):`, err.message);
    }
    const creatureSlugs = new Set();
    const creatures = data?.combatSummary?.creatures;
    if (Array.isArray(creatures)) {
        for (const creature of creatures) {
            if (creature && typeof creature.name === 'string') {
                creatureSlugs.add(bucketKeySlug(creature.name));
            }
        }
    }
    return { characterFileSlugs, creatureSlugs };
}

// GET /api/campaigns/:campaign/admin/change-data-census
// Read-only census (backlog 2026-11-17 CD): the wildcard change-data lane
// accepts ANY top-level key blindly (keyValidators.js pass-through), so
// retired-lane shadow writes can land as phantom buckets silently. This lane
// reports the top-level keys the app does NOT recognize (see
// utils/changeDataKeys.js for the canonical recognized set) so the Admin
// panel surfaces phantoms before the next clear. Writes nothing; the
// in-memory store is the same source the change-data GET serves.
router.get('/api/campaigns/:campaign/admin/change-data-census', asyncHandler((req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;
    if (!fs.existsSync(campaignDir(campaign))) {
        return res.status(404).json({ error: 'Campaign not found' });
    }

    const data = characterChangeData.get(campaign) || {};
    res.json(censusChangeDataKeys(data, knownBucketSlugs(campaign, data)));
}));

// Adjudication-prompt retire echoes (backlog 2026-12-01 run L): the Admin
// clears wipe every change key, but mounted ConcentrationPrompt/DeathSave/
// SavePrompt overlays retire ONLY on a null echo naming their exact key
// (same convergence the DELETE lane's cleared-key echo gets at
// campaigns-changedata.js:801). Without these the wiped table leaves
// dangling, still-answerable prompts whose honest answers re-create the
// store keys and log rows the GM just erased. Read the store map BEFORE the
// wipe and null-echo each live prompt-family key, mirroring the
// combatSummary null-echo pattern below.
const PROMPT_RETIRE_PREFIXES = ['concentrationPrompt-', 'deathSavePrompt-', 'savePrompt-'];
function publishPromptRetireEchoes(campaign) {
    const data = characterChangeData.get(campaign);
    if (!data) return;
    for (const key of Object.keys(data)) {
        if (PROMPT_RETIRE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
            publish(`change-${campaign}-${key}`, null, campaign);
        }
    }
}

// POST /api/campaigns/:campaign/admin/clear-change-data
router.post('/api/campaigns/:campaign/admin/clear-change-data', asyncHandler((req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;
    const filePath = path.join(process.cwd(), 'public', 'campaigns', campaign, 'data', 'character-change-data.json');
    const overlayPath = path.join(process.cwd(), 'public', 'campaigns', campaign, 'data', 'spell-overlays.json');

    try {
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
        // Wipe the persisted overlay copy too — otherwise a restart after a
        // clear would resurrect the geometry the Map delete below retires.
        if (fs.existsSync(overlayPath)) {
            fs.unlinkSync(overlayPath);
        }
    } catch (err) {
        console.error(`Failed to delete change data file for ${campaign}:`, err.message);
        return res.status(500).json({ error: 'Failed to delete change data file' });
    }

    // Retire mounted prompt overlays BEFORE the store map goes away (the
    // helper reads it live) — see publishPromptRetireEchoes above.
    publishPromptRetireEchoes(campaign);
    characterChangeData.delete(campaign);
    activeMaps.delete(campaign);
    spellOverlayData.delete(campaign);
    publish(`change-${campaign}-combatSummary`, null, campaign);
    // Mirror retire for lastAttack (owner ruling 2026-12-15, PP36 follow-on —
    // admin-clear mirror asymmetry): the client's synchronous in-memory mirror
    // (findLastAttack reads campaign lastAttack via getRuntimeValue) would
    // otherwise keep a STALE attack record after this wipe, so every
    // mirror-reading refusal gate (no_recent_attack / no_recent_roll family —
    // reactionDamage/interception/reactionDebuff/reactionBonus, riposte/parry,
    // portent, Tactical Mind, …) would pass over evidence the server no longer
    // holds. The null echo REMOVEs the key from the campaign store on every
    // mounted tab (App.jsx applyStoreUpdate) — same retire set and publish
    // idiom as combatSummary above: one more key, no new machinery.
    publish(`change-${campaign}-lastAttack`, null, campaign);
    // Mounted map tabs must retire overlay geometry the server just wiped
    publish(`spell-overlay-${campaign}`, { action: 'clear' }, campaign);

    res.json({ message: 'Change data cleared' });
}));

// POST /api/campaigns/:campaign/admin/clear-log
router.post('/api/campaigns/:campaign/admin/clear-log', asyncHandler((req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;
    const filePath = campaignDataFile(campaign, 'campaign-log.json');

    try {
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
    } catch (err) {
        console.error(`Failed to delete log file for ${campaign}:`, err.message);
        return res.status(500).json({ error: 'Failed to delete log file' });
    }

    logCache.delete(campaign);
    publish(`log-${campaign}`, null, campaign);

    res.json({ message: 'Campaign log cleared' });
}));

// POST /api/campaigns/:campaign/admin/full-reset
async function fullResetClearFiles(campaign, dir, safetyPath) {
    const changeDataPath = path.join(process.cwd(), 'public', 'campaigns', campaign, 'data', 'character-change-data.json');
    const overlayPath = path.join(process.cwd(), 'public', 'campaigns', campaign, 'data', 'spell-overlays.json');
    try {
        if (fs.existsSync(changeDataPath)) {
            fs.unlinkSync(changeDataPath);
        }
        // Wipe the persisted overlay copy too — otherwise a restart after a
        // reset would resurrect the geometry the Map delete below retires.
        if (fs.existsSync(overlayPath)) {
            fs.unlinkSync(overlayPath);
        }
    } catch (err) {
        console.error(`Failed to delete change data file for ${campaign}:`, err.message);
        await extractZipToDir(safetyPath, dir);
        return 'Failed to clear change data';
    }
    // Same retire-echo seam as clear-change-data (see helper above).
    publishPromptRetireEchoes(campaign);
    characterChangeData.delete(campaign);
    activeMaps.delete(campaign);
    spellOverlayData.delete(campaign);
    publish(`change-${campaign}-combatSummary`, null, campaign);
    // Same lastAttack mirror retire as the clear lane (owner ruling 2026-12-15
    // — see the clear lane's comment): the wipe leaves the client mirror's
    // stale attack record unless the key is retired with it.
    publish(`change-${campaign}-lastAttack`, null, campaign);
    // Mounted map tabs must retire overlay geometry the server just wiped
    publish(`spell-overlay-${campaign}`, { action: 'clear' }, campaign);

    try {
        if (fs.existsSync(campaignDataFile(campaign, 'campaign-log.json'))) {
            fs.unlinkSync(campaignDataFile(campaign, 'campaign-log.json'));
        }
    } catch (err) {
        console.error(`Failed to delete log file for ${campaign}:`, err.message);
        await extractZipToDir(safetyPath, dir);
        return 'Failed to clear log';
    }
    logCache.delete(campaign);
    publish(`log-${campaign}`, null, campaign);
    return null;
}

router.post('/api/campaigns/:campaign/admin/full-reset', asyncHandler(async (req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;
    const dir = campaignDir(campaign);

    // Safety snapshot before destructive reset, recovered from if any step fails
    const safety = await createSnapshot(campaign);
    const safetyPath = path.join(campaignSnapshotDir(), safety.filename);

    const failure = await fullResetClearFiles(campaign, dir, safetyPath);
    reloadCampaign(campaign);

    if (failure) {
        return res.status(500).json({ error: failure });
    }
    res.json({ message: 'Full reset complete', snapshot: safety.filename });
}));

// --- Snapshot helpers ---
// listSnapshotFiles/pruneSnapshots/createSnapshot now live in
// utils/campaignSnapshots.js (shared with the AI authoring service —
// Phase 2 of the campaign-authoring plan); imported at the top of this file.

function extractZipToDir(source, targetDir) {
    return new Promise((resolve, reject) => {
        extractZip(source, { dir: targetDir })
            .then(resolve)
            .catch(reject);
    });
}

// Which snapshot a rollback restores. No `filename` in the body → the newest
// entry (legacy lane, exact prior behavior). A requested name must be a plain
// safe .zip name owned by THIS campaign (rejects path separators, '..', and
// foreign-campaign prefixes → 400) AND appear verbatim in the campaign's own
// freshly listed snapshots (rejects missing/pruned files → 404). Membership
// in that list is the authority; the safety pattern only sharpens the error.
function isSafeSnapshotName(campaign, filename) {
    if (typeof filename !== 'string') return false;
    if (filename.includes('/') || filename.includes('\\') || filename.includes('..')) return false;
    if (!filename.endsWith('.zip')) return false;
    return filename === `${campaign}.zip` || filename.startsWith(`${campaign}-`);
}

// Returns `{ filename }` to restore, or `{ error }` (disk-inert — callers
// respond before touching anything). 404 for 'Snapshot not found'.
function selectRollbackSnapshot(campaign, snapshots, requested) {
    if (requested === undefined || requested === null) {
        return { filename: snapshots[0].filename };
    }
    if (!isSafeSnapshotName(campaign, requested)) {
        return { error: 'Invalid snapshot filename' };
    }
    if (!snapshots.some((s) => s.filename === requested)) {
        return { error: 'Snapshot not found', missing: true };
    }
    return { filename: requested };
}

// A persisted '__map__' slug is only promotable back into activeMaps when it
// names a plain map file (no path segments — mirrors isSafeSnapshotName's
// separator discipline). Uploads and hand-edited snapshots can carry anything.
function isPlausibleMapSlug(slug) {
    return typeof slug === 'string' && slug !== ''
        && !slug.includes('/') && !slug.includes('\\') && !slug.includes('..');
}

function reloadCampaign(campaign) {
    readFile();
    logCache.delete(campaign);
    // The in-memory active-map pointer must roll back with the disk too
    // (playtest-snapshot gap, 2026-11-25): rollback/upload replace the maps
    // folder — the staged `travel-encounter-stage` doc is deleted with it —
    // but activeMaps survived, so GET /active-map kept naming a ghost file
    // and the GM's honest Deactivate of the restored active map 409'd.
    // Reconcile from the freshly reloaded '__map__' change-data value (the
    // same dual-source truth the maps delete/rename lanes reconcile) and keep
    // that slug ONLY if the restored folder actually holds the file;
    // otherwise null the pointer, like the admin clear lanes.
    const restored = characterChangeData.get(campaign)?.__map__?.activeMapName;
    if (isPlausibleMapSlug(restored)
        && fs.existsSync(path.join(campaignMapsDir(campaign), `${restored}.json`))) {
        activeMaps.set(campaign, restored);
    } else {
        activeMaps.delete(campaign);
    }
    publish(`reload-${campaign}`, null, campaign);
}

// POST /api/campaigns/:campaign/admin/snapshot
router.post('/api/campaigns/:campaign/admin/snapshot', asyncHandler(async (req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;
    const dir = campaignDir(campaign);

    if (!fs.existsSync(dir)) {
        return res.status(404).json({ error: 'Campaign not found' });
    }

    const { filename, size } = await createSnapshot(campaign);
    res.json({ message: 'Snapshot created', filename, size });
}));

// GET /api/campaigns/:campaign/admin/snapshots
router.get('/api/campaigns/:campaign/admin/snapshots', asyncHandler((req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;

    if (!fs.existsSync(campaignDir(campaign))) {
        return res.status(404).json({ error: 'Campaign not found' });
    }

    res.json({ snapshots: listSnapshotFiles(campaign) });
}));

// POST /api/campaigns/:campaign/admin/rollback
// Body (optional): { filename } — restore exactly that snapshot. Omitting it
// keeps the legacy newest-first behavior.
router.post('/api/campaigns/:campaign/admin/rollback', asyncHandler(async (req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;
    const dir = campaignDir(campaign);

    if (!fs.existsSync(dir)) {
        return res.status(404).json({ error: 'Campaign not found' });
    }

    // Newest timestamped snapshot first; legacy <campaign>.zip included in the list
    const snapshots = listSnapshotFiles(campaign);

    if (snapshots.length === 0) {
        return res.status(404).json({ error: 'No snapshot found' });
    }

    const requested = req.body?.filename;
    const target = selectRollbackSnapshot(campaign, snapshots, requested);
    if (target.error) {
        return res.status(target.missing ? 404 : 400).json({ error: target.error });
    }

    const snapshotPath = path.join(campaignSnapshotDir(), target.filename);

    // Flush in-memory data to disk before extracting snapshot
    saveFile();
    // Cancel + drain the log's own 1s debounce too: a pending timer firing
    // between the async extract and reloadCampaign would re-write the
    // pre-rollback log over the restored file (playtest-snapshot race,
    // 2026-11-25). reloadCampaign drops the cache anyway — flushing here
    // makes the cancel effective and the race impossible.
    flushLogs();

    // Clear campaign folder and extract snapshot
    fs.rmSync(dir, { recursive: true, force: true });
    await extractZipToDir(snapshotPath, dir);
    reloadCampaign(campaign);

    res.json({ message: 'Rollback complete', restored: target.filename });
}));

// GET /api/campaigns/:campaign/admin/download
router.get('/api/campaigns/:campaign/admin/download', asyncHandler(async (req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;
    const dir = campaignDir(campaign);

    if (!fs.existsSync(dir)) {
        return res.status(404).json({ error: 'Campaign not found' });
    }

    // Flush in-memory data before creating zip
    saveFile();

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${campaign}.zip"`);

    const archive = new archiverLib.ZipArchive({ zlib: { level: 9 } });
    archive.on('error', (err) => {
        console.error('Archive error:', err.message);
        res.status(500).json({ error: 'Failed to create archive' });
    });

    archive.pipe(res);
    archive.directory(dir, false, (entry) => {
        if (entry.name.includes('.snapshots')) {
            return false;
        }
        return entry;
    });
    archive.finalize();
}));

// --- Upload pre-flight inspection ---

// Top-level entries that are campaign data but never characters (the same
// exclusion set isCharacterJsonFile uses, plus the known entity data files
// that live at the archive root or under data/).
const KNOWN_CAMPAIGN_FILES = new Set(['npcs.json', 'quests.json', 'factions.json', 'settlements.json', 'dungeons.json', 'sessions.json', 'notes.json', 'maps.json']);

// Judge a decoded zip entry path (slash-separated) as a recognizable piece of
// a campaign backup: the data/ folder, one of the known campaign data files,
// or a top-level character JSON (shared heuristic with isCharacterJsonFile).
function isRecognizableCampaignEntry(entryPath) {
    const segments = entryPath.split('/');
    if (segments[0] === 'data') return true;
    if (segments.length > 1) return false;
    const name = segments[0];
    if (KNOWN_CAMPAIGN_FILES.has(name)) return true;
    return isCharacterJsonFile(name);
}

// Read-only listing of a zip buffer's entry paths via yauzl (extract-zip's
// own dependency — no new npm dependency). Rejects when the buffer cannot be
// parsed as a zip archive.
function readZipEntryPaths(buffer) {
    return new Promise((resolve, reject) => {
        yauzlLib.fromBuffer(buffer, { lazyEntries: true }, (err, zipFile) => {
            if (err || !zipFile) return reject(err || new Error('Could not open the archive'));
            const names = [];
            zipFile.on('entry', (entry) => {
                names.push(entry.fileName);
                zipFile.readEntry();
            });
            zipFile.on('end', () => resolve(names));
            zipFile.on('error', reject);
            zipFile.readEntry();
        });
    });
}

// POST /api/campaigns/:campaign/admin/upload-inspect
// Dry-run companion of /admin/upload: reads the archive's entry names only,
// never touches campaign data, so the client can reject empty/foreign zips
// BEFORE the destructive confirm-and-replace flow.
router.post('/api/campaigns/:campaign/admin/upload-inspect', uploadWithJsonErrors, asyncHandler(async (req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;

    if (!fs.existsSync(campaignDir(campaign))) {
        return res.status(404).json({ error: 'Campaign not found' });
    }

    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    let entryPaths;
    try {
        entryPaths = await readZipEntryPaths(req.file.buffer);
    } catch (err) {
        console.error(`Upload inspect could not read archive for ${campaign}: ${err.message}`);
        return res.status(400).json({ error: 'Could not read the archive — it is not a valid zip file' });
    }

    const recognizable = entryPaths.filter(isRecognizableCampaignEntry);
    res.json({
        entryCount: entryPaths.length,
        recognizableCount: recognizable.length,
        recognizable: recognizable.slice(0, 10),
    });
}));

// POST /api/campaigns/:campaign/admin/upload
router.post('/api/campaigns/:campaign/admin/upload', uploadWithJsonErrors, asyncHandler(async (req, res) => {
    if (!isLocalhost(req)) {
        return res.status(403).json({ error: 'Only available on localhost' });
    }

    const { campaign } = req.params;
    const dir = campaignDir(campaign);

    if (!fs.existsSync(dir)) {
        return res.status(404).json({ error: 'Campaign not found' });
    }

    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    const tempZipPath = path.join(os.tmpdir(), `campaign-upload-${Date.now()}.zip`);
    let safetySnapshotPath = null;

    try {
        // Flush in-memory data and create timestamped safety snapshot
        const safety = await createSnapshot(campaign);
        safetySnapshotPath = path.join(campaignSnapshotDir(), safety.filename);

        // Write uploaded buffer to temp file for extraction
        fs.writeFileSync(tempZipPath, req.file.buffer);

        // Clear campaign folder and extract uploaded zip
        fs.rmSync(dir, { recursive: true, force: true });
        await extractZipToDir(tempZipPath, dir);

        // Clean up temp file
        fs.unlinkSync(tempZipPath);

        // Reload campaign state
        reloadCampaign(campaign);

        res.json({ message: 'Upload complete', snapshot: safetySnapshotPath ? path.basename(safetySnapshotPath) : null });
    } catch (err) {
        console.error(`Upload failed for ${campaign}:`, err.message);

        // Attempt recovery: restore from the safety snapshot just created
        try {
            const recoveryPath = safetySnapshotPath || campaignSnapshotFile(campaign);
            fs.rmSync(dir, { recursive: true, force: true });
            if (fs.existsSync(recoveryPath)) {
                await extractZipToDir(recoveryPath, dir);
            }
        } catch (recoveryErr) {
            console.error(`Recovery also failed for ${campaign}:`, recoveryErr.message);
        }

        // Clean up temp file if it still exists
        try {
            if (fs.existsSync(tempZipPath)) {
                fs.unlinkSync(tempZipPath);
            }
        } catch (_cleanupErr) {
            // Ignore cleanup errors
        }

        // Reload campaign state from recovered files
        reloadCampaign(campaign);

        res.status(500).json({
            error: 'Upload failed, rolled back to previous state',
            details: err.message
        });
    }
}));

export default router;
