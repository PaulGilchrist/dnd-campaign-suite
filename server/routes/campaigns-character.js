import express from 'express';
import fs from 'fs';
import path from 'path';
import { processImageUpload, deleteCharacterImage } from '../utils/imageUtils.js';
import { publish, removeChangeDataKey } from '../utils/changeData.js';
import asyncHandler from '../utils/asyncHandler.js';
import { campaignDir, campaignImagesDir } from '../utils/campaignPaths.js';
import { normalizeCharacterName, characterFileName, characterFileDeletePointer } from '../utils/characterName.js';
import { conflictErrorBody } from '../utils/jsonEntityCrud.js';

const router = express.Router();

// Authority (owner ruling 2026-12-07): destroying a character file is the
// GM's alone; CREATING and EDITING one belongs to the player too — those two
// doors are how a player builds their character, takes a level, changes
// prepared spells and buys or sells kit. So `refuseUnlessGm` guards DELETE
// only now. It came off POST create (bug-player-view-can-create-characters)
// and the wizard's full-file PUT save (bug-visitor-edit-wizard-unguarded-
// character-file-put); the delete gate (bug-character-delete-no-gm-gate) and
// the always-open partial-merge PATCH lane (player gameplay writes) stand.
//
// Recording why the two removed guards were never a security boundary: the
// shared runtime store has always been origin-neutral — any client at the
// table can write any character's HP, conditions and spell slots through
// POST /api/campaigns/:c/:key. A LAN client that wanted to alter someone
// else's sheet already could, so gating the wizard's save lane policed the UI
// rather than the wire. Real per-player enforcement needs issued credentials
// checked on EVERY write lane (change-data included), which the trusted-LAN
// model deliberately does not have.
const isLocalhost = (req) => req.hostname === 'localhost' || req.hostname === '127.0.0.1';

function refuseUnlessGm(req, res) {
    if (isLocalhost(req)) return true;
    console.log(`[campaigns-character] BLOCKED non-localhost ${req.method} ${req.originalUrl} — GM-only`);
    res.status(403).json({ error: 'Access denied: GM-only feature' });
    return false;
}

// Sheet-load shape guard (bug-charsheet-stale-body-minimal-payload): the rules
// engine THROWS when these sections are absent, and a character file missing
// them crash-silents CharSheet.fetchData (no .catch), leaving the PREVIOUS
// character's full live body (with its Edit/Delete affordances) on screen
// under the new header — a wrong-entity mutation hazard. Enumerated from the
// engine's unconditional throw sites, nothing more:
//   - class.name   → classRules.js:30 / classRules2024.js:91 (`playerSummary.class.name`)
//   - race.name    → race-rules/5e.js:30 / 2024.js:66 (`playerSummary.race.name`)
//   - inventory.magicItems array → rules.js assigns it and rules-magicItems.js:8-11
//     throws `Missing array: inventory.magicItems`
//   - class.major/class.subclass (named object) → rules-proficiencies.js:121-123
//     (2024 `Missing object: class.major`) / :165-167 (5e `Missing object:
//     class.subclass`); resolveMajor (classRules2024.js:24-29) yields undefined
//     without a name, and the wizard hard-gates subclass selection — every
//     loadable character carries one (run-Q live proof: subclass-less Fighter
//     throws class.major).
//   - abilities entry-shape → rules-initiative.js:17-18 dereferences the
//     Dexterity entry unconditionally (`dexAbility.bonus` crash for an empty
//     array OR one lacking the six standard entries — live-proven run R with
//     `[{name:'STR',score:10}]`; wizard characters always carry all six).
//     Stored entries carry no `bonus` (it is computed at load from
//     baseScore/featIncrease/backgroundIncrease/miscIncrease —
//     abilityCalc.js:11-18 / abilityCalc2024.js:10-23), so a numeric
//     `baseScore` (the persisted shape every wizard/campaign file uses,
//     verified against all 12 test-campaign JSONs) or a numeric `bonus`
//     (already-derived shape) each count as score data. Rejects the
//     `score`-only impostor the backlog named.
// Level extension (Class C write-boundary gap, adjudicated 2026-12-29): level
// is NOT an engine throw site — it is the input to every rules computation,
// and a missing or corrupt level computes NaN through the proficiency/HP math
// instead of throwing. The landed load-time guards refuse loudly on exactly
// those rows — abilityCalc.js:62 (getHitPoints), summonSpiritHandler.js:650,
// trackedResources.js:306 (addCoreResources) — all raw Number.isFinite, no
// coercion. The wizard lane already gates Save on a numeric level
// (src/config/utils.js validateLevel); the Upload lane (readAndParseUploads
// validates only valid-JSON + truthy name) and raw POST/PUT bypassed it. This
// guard is the write-side mirror of the wizard standard: a missing or
// non-finite level is refused here with the same strictness idiom — a
// numeric-string level is the corrupt face the load-time guards refuse, so no
// coercion at this boundary either.
// Reject such payloads at the write boundary instead of poisoning the sheet.
const STANDARD_ABILITIES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];

// An ability entry is loadable when it carries score data the rules engine
// can turn into a modifier: a numeric baseScore (persisted form) or a numeric
// bonus (already-derived form). `score` alone is NOT engine-read data.
const hasNumericScore = (entry) => !!entry && typeof entry === 'object'
    && (Number.isFinite(entry.baseScore) || Number.isFinite(entry.bonus));

function missingCharacterSections(character) {
    const namedObject = (v) => v && typeof v === 'object' && !Array.isArray(v) && typeof v.name === 'string' && v.name.trim() !== '';
    const missing = [];
    // Raw Number.isFinite — the strictness idiom of the landed load-time level
    // guards (abilityCalc.js:62 / summonSpiritHandler.js:650 / trackedResources.js:306):
    // no coercion, so a numeric-string level ("5") is the same refused face as
    // a missing one.
    if (!Number.isFinite(character.level)) missing.push('level (a number)');
    if (!namedObject(character.race)) missing.push('race (an object with a name)');
    if (!namedObject(character.class)) missing.push('class (an object with a name)');
    else if (!namedObject(character.class.major) && !namedObject(character.class.subclass)) {
        missing.push('class.major or class.subclass (an object with a name)');
    }
    if (!Array.isArray(character.abilities)) {
        missing.push('abilities (an array of the six abilities, each with numeric score data)');
    } else {
        const byName = new Map(
            character.abilities.filter((a) => a && typeof a === 'object').map((a) => [a.name, a])
        );
        const bad = STANDARD_ABILITIES.filter((name) => !hasNumericScore(byName.get(name)));
        if (bad.length > 0) {
            missing.push(`abilities (missing or lacking numeric score data: ${bad.join(', ')})`);
        }
    }
    if (!character.inventory || typeof character.inventory !== 'object' || Array.isArray(character.inventory) || !Array.isArray(character.inventory.magicItems)) {
        missing.push('inventory.magicItems (an array)');
    }
    return missing;
}

function refuseIncompleteCharacter(res, character) {
    const missing = missingCharacterSections(character);
    if (missing.length === 0) return true;
    res.status(400).json({ error: `Character is missing required data: ${missing.join(', ')}` });
    return false;
}

// Char-mirror null hygiene at the ONE character-file merge-write seam (the
// player PATCH lane below). The sheet's runtime mirror legitimately carries
// null here: rules.js assigns `playerStats.inventory.magicItems =
// getMagicItems(...)`, whose 5e contract returns null for an empty list
// (rules-magicItems.js) — and consumeMaterial PATCHes its WHOLE
// `{ ...playerStats.inventory }` mirror into this route (material-component
// consumption), where deepMerge would stamp that null over the file's real
// array, poisoning every later 5e mount with
// `Missing array: inventory.magicItems`. The app must never persist a value
// its own rules reader refuses: coerce a null array-typed inventory field to
// [] after the merge, before the disk write and broadcast. Real arrays
// (including empty) pass through untouched; absent fields stay absent (the
// reader reads via `inventory?.magicItems` — absence is not mirror poisoning,
// and inventing fields would rewrite unrelated bytes). The full-file PUT/POST
// wizard lanes cannot leak this: refuseIncompleteCharacter 400s a non-array
// magicItems there (the sheet-load shape guard above), so this PATCH
// normalization is the single owner.
const ARRAY_INVENTORY_FIELDS = ['magicItems', 'backpack', 'equipped'];

function normalizeArrayInventoryFields(character) {
    const inventory = character.inventory;
    if (!inventory || typeof inventory !== 'object' || Array.isArray(inventory)) return;
    for (const field of ARRAY_INVENTORY_FIELDS) {
        if (field in inventory && inventory[field] == null) {
            inventory[field] = [];
        }
    }
}

// Concurrent-save guard (improve 2026-12-07 player-authoring lane): the
// wizard echoes the updatedAt stamp it loaded with the file (the same
// per-row contract as the npcs/settlements/factions PUT family — copy is
// built by the shared conflictErrorBody). A stored stamp the echo does
// not match — INCLUDING a missing echo against a stamped file — proves
// this save never read the current file, so refuse 409 instead of
// silently clobbering a player↔GM (or two-players-on-one-laptop) wizard
// overlap. Fail-CLOSED and fully disk-inert: the caller runs this BEFORE
// the rename unlink, image sync, file write and broadcast. A not-yet-
// stamped file bootstraps (no stamp to conflict with; accepted and
// stamped on its first guarded write). Returns the 409 body, or null
// when the save may proceed.
function staleSaveConflict(originalCharacter, incoming, displayName) {
    if (typeof originalCharacter.updatedAt !== 'number') return null;
    if (originalCharacter.updatedAt === incoming.updatedAt) return null;
    return conflictErrorBody('Character', displayName);
}

// Stamp for an accepted PUT: every accepted write re-stamps with a value
// forced strictly greater than the previous one (the jsonEntityCrud law:
// same-millisecond saves never tie), so a later echo of the OLD stamp
// provably conflicts. Unsigned files bootstrap from Date.now().
function nextStamp(previousUpdatedAt) {
    const previous = typeof previousUpdatedAt === 'number' ? previousUpdatedAt : 0;
    return Math.max(Date.now(), previous + 1);
}

// API endpoint to get a specific character file in a campaign
// NOTE: This wildcard route must be mounted AFTER all specific resource routes
// (maps, encounters, notes, npcs, quests, factions) to avoid intercepting them
router.get('/api/campaigns/:campaign/:file', asyncHandler((req, res, next) => {
    const { campaign, file } = req.params;
    if (file === 'log' || !file.endsWith('.json')) return next();
    const dir = campaignDir(campaign);
    const filePath = path.join(dir, file);

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Character file not found' });
    }

    const characterData = fs.readFileSync(filePath, 'utf-8');
    res.json(JSON.parse(characterData));
}));

// Renames a character's image file to the target filename, returning the new
// imagePath when a rename actually happened, or null when nothing changed
function renameImageFile(campaign, originalImagePath, newImageFileName) {
    const oldImageFullPath = path.join(process.cwd(), 'public', originalImagePath);
    if (!fs.existsSync(oldImageFullPath)) return null;

    const newImageFullPath = path.join(campaignImagesDir(campaign), newImageFileName);
    if (oldImageFullPath === newImageFullPath) return null;

    fs.renameSync(oldImageFullPath, newImageFullPath);
    return path.join('images', newImageFileName);
}

// Syncs the character image with the submitted character: clears a removed
// image, processes a new upload, or renames the existing image to match the
// character name. requireNameMatch only renames when the current image
// filename doesn't already match the character name.
function syncCharacterImage(campaign, character, originalImagePath, requireNameMatch) {
    if (!character.imagePath && originalImagePath) {
        // Image was cleared
        deleteCharacterImage(originalImagePath);
        character.imagePath = '';
        return;
    }

    if (character.image && character.imageName) {
        // New image uploaded
        processImageUpload(campaign, character.name, character, originalImagePath);
        return;
    }

    if (!originalImagePath || (requireNameMatch && !character.name)) return;

    const expectedImageFileName = `${character.name}${path.extname(originalImagePath)}`;
    if (requireNameMatch && path.basename(originalImagePath) === expectedImageFileName) return;

    const renamedImagePath = renameImageFile(campaign, originalImagePath, expectedImageFileName);
    if (renamedImagePath) character.imagePath = renamedImagePath;
}

// API endpoint to update an existing character in a campaign — the character
// wizard's full-file save/rename lane, open to every client at the table
// (owner ruling 2026-12-07: players level up, re-prepare spells and trade
// gear through this exact save). Its sole client caller is
// campaignService.updateCharacter, reached from the edit wizard
// (useCharacterWizard.handleEditWizardComplete) on a GM or a player tab.
// The non-`.json` fall-through still runs FIRST: change-data keys must reach
// that router on every origin.
router.put('/api/campaigns/:campaign/:file', asyncHandler((req, res, next) => {
    const { campaign, file } = req.params;
    if (file === 'log' || !file.endsWith('.json')) return next();
    const character = req.body;

    if (!campaign || !file || !character) {
        return res.status(400).json({ error: 'Campaign, file, and character data are required' });
    }

    const dir = campaignDir(campaign);

    // Same server-boundary normalization as the create route: the stored
    // display name is normalized and the TARGET filename derives from it, so
    // a rename to " X " lands on X.json exactly like create would (and clean
    // names keep writing to the exact URL-supplied path — byte-identical).
    const name = normalizeCharacterName(character.name);
    if (!name) {
        return res.status(400).json({ error: 'Character name is required' });
    }
    character.name = name;
    const targetFile = characterFileName(name);

    const sourceFile = character.originalFileName || file;
    const isRename = sourceFile !== targetFile;
    const sourcePath = path.join(dir, sourceFile);

    if (!fs.existsSync(sourcePath)) {
        return res.status(404).json({ error: 'Character file not found' });
    }

    // Same section-shape guard as create (the PUT body is the bare FULL
    // character object — wizard save/rename/level all send it): a partial or
    // sections-less body would replace a loadable file with one that breaks
    // the sheet. Validate BEFORE the rename unlink so a rejected PUT is
    // fully disk-inert.
    if (!refuseIncompleteCharacter(res, character)) return;

    // Read the original character to get the imagePath for image cleanup
    const originalCharacter = JSON.parse(fs.readFileSync(sourcePath, 'utf-8'));

    // Concurrent-save guard: refuse a blind overwrite BEFORE any disk or
    // image effect (see staleSaveConflict). A fresh-name PUT still 404s
    // above (UPDATE-only semantics unchanged).
    const conflict = staleSaveConflict(originalCharacter, character, name);
    if (conflict) {
        return res.status(409).json(conflict);
    }

    if (isRename) {
        // Delete the original character file
        fs.unlinkSync(sourcePath);

        // Image unchanged but character renamed — rename the image file
        syncCharacterImage(campaign, character, originalCharacter.imagePath, false);
    } else {
        syncCharacterImage(campaign, character, originalCharacter.imagePath, true);
    }

    // Write the updated character data, re-stamped on every accepted PUT (see
    // nextStamp). The response and the broadcast both carry the new stamp so
    // saving tabs adopt it immediately (never a self-inflicted false conflict
    // on the next save from the same tab).
    const filePath = path.join(dir, targetFile);
    delete character.originalFileName;
    delete character._fileName;
    character.updatedAt = nextStamp(originalCharacter.updatedAt);
    fs.writeFileSync(filePath, JSON.stringify(character, null, 2));

    // Clean up stale change-data for renamed character (uses old name from file)
    if (isRename && originalCharacter?.name) {
        removeChangeDataKey(campaign, originalCharacter.name);
    }

    // Broadcast character update
    publish(`character-${campaign}-${targetFile}`, character, campaign);

    res.json({ message: 'Character updated successfully', updatedAt: character.updatedAt });
}));

// API endpoint to merge partial data into an existing character file.
// INTENTIONAL non-GM write (LAN trust model, mirrors the origin-neutral
// change-data store): a player's own client merges gameplay updates into its
// OWN character file through this lane — materialComponents.js consumes spell
// material components here (partial inventory merge). Do NOT add
// refuseUnlessGm without first giving LAN players another material-
// consumption lane; the full-file PUT wizard lane above is origin-open too
// now (players author their own sheets), leaving DELETE as this file's only
// GM-only write.
router.patch('/api/campaigns/:campaign/:file', asyncHandler((req, res, next) => {
    const { campaign, file } = req.params;
    if (file === 'log' || !file.endsWith('.json')) return next();
    const patch = req.body;

    if (!campaign || !file || !patch || typeof patch !== 'object') {
        return res.status(400).json({ error: 'Campaign, file, and patch data are required' });
    }

    const dir = campaignDir(campaign);
    const filePath = path.join(dir, file);

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Character file not found' });
    }

    const character = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

    // Deep merge: merge patch into character recursively for nested objects
    function deepMerge(target, source) {
        for (const key of Object.keys(source)) {
            if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key]) && target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])) {
                deepMerge(target[key], source[key]);
            } else {
                target[key] = source[key];
            }
        }
    }

    deepMerge(character, patch);

    // Mirror-null coercion before the write (see normalizeArrayInventoryFields).
    normalizeArrayInventoryFields(character);

    // Write the updated character data
    fs.writeFileSync(filePath, JSON.stringify(character, null, 2));

    // Broadcast character update
    publish(`character-${campaign}-${file}`, character, campaign);

    res.json({ message: 'Character updated successfully', character });
}));

// API endpoint to delete a character file and its associated image
// Authority split (bug-visitor-oa-resolution-strands-marker-double-resolve):
// the non-`.json` fall-through to the change-data router MUST run BEFORE the
// GM gate — a single-segment DELETE here was capturing EVERY visitor-origin
// change-data eviction (pendingOAs marker clears, savePrompt drain-to-evict)
// with a 403 while the same press's POST writes landed, stranding shared
// markers for a second (GM) resolution. Change-data key deletes are shared
// runtime-store writes (CAMPAIGN_LOCK-gated, POST parity); only real `.json`
// character-file deletes are GM-only. Same fall-through-first shape as the
// GET/PUT/PATCH siblings above.
router.delete('/api/campaigns/:campaign/:file', asyncHandler((req, res, next) => {
    const { campaign, file } = req.params;
    if (file === 'log' || !file.endsWith('.json')) return next();
    if (!refuseUnlessGm(req, res)) return;

    const dir = campaignDir(campaign);
    const filePath = path.join(dir, file);

    if (!fs.existsSync(filePath)) {
        // Display-name form ("BS Upload Newbie.json") can never match the
        // underscored on-disk file — the 404 copy names the real filename
        // (run BS backlog 2026-12-07). Bare copy kept for unlike names.
        return res.status(404).json({
            error: 'Character file not found' + characterFileDeletePointer(campaign, file),
        });
    }

    // Read the character to get the imagePath for image cleanup
    const character = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    const imagePath = character.imagePath;

    // Delete the character file
    fs.unlinkSync(filePath);

    // Delete associated image if it exists
    if (imagePath) {
        deleteCharacterImage(imagePath);
    }

    // Remove stale change-data for deleted character
    removeChangeDataKey(campaign, character.name);

    // Broadcast character deletion
    publish(`character-delete-${campaign}-${file}`, { file }, campaign);

    res.json({ message: 'Character deleted successfully' });
}));

// API endpoint to create a new character (generates filename from name).
// Open to every client at the table (owner ruling 2026-12-07): "+ Add
// Character" is the player's own creation door, not a GM authoring privilege.
// The name-normalization, duplicate-name and section-shape guards below are
// origin-neutral — a player create answers exactly the same plain-English 400s
// the GM used to be the only caller of.
router.post('/api/campaigns/:campaign', asyncHandler((req, res) => {
    const { campaign } = req.params;
    const { character } = req.body;

    if (!campaign || !character) {
        return res.status(400).json({ error: 'Campaign and character data are required' });
    }

    const dir = campaignDir(campaign);

    if (!fs.existsSync(dir)) {
        return res.status(404).json({ error: 'Campaign not found' });
    }

    // Server-boundary name normalization (server/utils/characterName.js):
    // trim + collapse whitespace so stray spaces never leak into the stored
    // display name or filename ("X " → "X.json", never "X_.json"), and the
    // duplicate guard below compares normalized spellings ("X " vs "X" → 400).
    const name = normalizeCharacterName(character.name);
    if (!name) {
        return res.status(400).json({ error: 'Character name is required' });
    }
    character.name = name;

    // Generate filename from character name
    const fileName = characterFileName(name);
    const filePath = path.join(dir, fileName);

    // Duplicate-name guard (mirrors the NPCs/Quests/Settlements 400 guards):
    // creation must never silently overwrite an existing character file.
    if (fs.existsSync(filePath)) {
        return res.status(400).json({ error: 'A character with that name already exists' });
    }

    // Section-shape guard (see missingCharacterSections): a stored file the
    // rules engine cannot load crash-silents the sheet into a stale-body
    // impostor — never write one.
    if (!refuseIncompleteCharacter(res, character)) return;

    // Handle image upload
    if (character.image && character.imageName) {
        processImageUpload(campaign, character.name, character, null);
    }

    // Write the character file
    fs.writeFileSync(filePath, JSON.stringify(character, null, 2));

    // Broadcast character creation
    publish(`character-create-${campaign}-${fileName}`, character, campaign);

    res.status(201).json({ message: 'Character created successfully', character, fileName });
}));

export default router;
