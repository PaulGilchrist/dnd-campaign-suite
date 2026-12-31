import express from 'express';
import fs from 'fs';
import path from 'path';
import asyncHandler from '../utils/asyncHandler.js';
import { campaignDir, campaignsRoot } from '../utils/campaignPaths.js';
import { resolveCampaignType } from './campaigns-meta.js';

const router = express.Router();

// P2-05: the per-campaign summary folded into the list envelope — the select
// screen's card meta. `lastPlayed` = the newest mtime across the campaign's
// root character JSONs (character saves ARE the play signal — no new write
// lane); `characterCount` + `averageLevel` = the party hook (owner ruling
// 2026-12-31: names are internal detail — the join signal is the party's
// LEVEL and SIZE; averageLevel is the rounded mean of finite levels, null when
// no character carries one). The roster's shape law applies read-only: a
// shapeless root JSON is skipped from the summary (never repaired); the roster
// endpoint keeps its own skip logging. Any fs failure for ONE campaign yields
// a null summary — a card then shows no meta row and one campaign's outage
// never blanks the list.
function campaignSummary(campaign) {
    const dir = campaignDir(campaign);
    try {
        const items = fs.readdirSync(dir, { withFileTypes: true });
        let lastPlayed = null;
        let characterCount = 0;
        let levelSum = 0;
        let levelCount = 0;
        for (const item of items) {
            if (!item.isFile() || !item.name.endsWith('.json')) continue;
            const filePath = path.join(dir, item.name);
            let parsed;
            try {
                parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            } catch {
                continue;
            }
            const shaped = !!parsed && typeof parsed === 'object'
                && typeof parsed.name === 'string' && parsed.name.trim() !== '';
            if (!shaped) continue;
            const st = fs.statSync(filePath);
            if (lastPlayed === null || st.mtimeMs > lastPlayed) lastPlayed = st.mtimeMs;
            characterCount += 1;
            if (Number.isFinite(parsed.level)) {
                levelSum += parsed.level;
                levelCount += 1;
            }
        }
        return {
            lastPlayed,
            characterCount,
            averageLevel: levelCount > 0 ? Math.round(levelSum / levelCount) : null,
        };
    } catch {
        return null;
    }
}

// API endpoint to list character folders. `types` maps each campaign name to
// its quick-create type ('standard' | 'arena' | 'starter') so the selection
// screen can badge rows BEFORE opening; resolveCampaignType never throws, so
// a campaign with no meta file just reads as standard. `summaries` (P2-05)
// carries the card meta (last-played hook + party summary) in the same pass.
router.get('/api/campaigns', asyncHandler((req, res) => {
    const items = fs.readdirSync(campaignsRoot(), { withFileTypes: true });
    const folders = items
        .filter(item => item.isDirectory() && !item.name.startsWith('.'))
        .map(item => item.name)
        .sort();

    const types = {};
    for (const name of folders) types[name] = resolveCampaignType(name);

    const summaries = {};
    for (const name of folders) summaries[name] = campaignSummary(name);

    res.json({ folders, types, summaries });
}));

// Character-shape guard for roster enumeration (bug-stray-root-json-ghost-
// character-poisons-initiative-board): this file list IS the roster — the
// campaign-select bake turns every parsed document into a persisted
// combatSummary player row. A stray non-character JSON dropped at campaign
// root (editor/Finder artifact — the app's own meta lives at
// data/campaign-meta.json) parses fine but carries no `name`, minting a
// `name: null` ghost that survives the file's deletion and hard-crashes every
// monster join (`getNextUniqueMonsterName` matches on row names). Enumerate
// only documents the character write lanes could have produced: both the
// create POST and the edit PUT normalize and hard-require a non-empty
// `name` (campaigns-character.js), so one carrying none is not a character.
// Skips are logged, never silently repaired.
function isCharacterDocument(filePath, campaign) {
    let parsed;
    try {
        parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } catch {
        console.log(`[campaigns-basic] Skipping unreadable/unparseable JSON at ${campaign} root: ${path.basename(filePath)}`);
        return false;
    }
    const shaped = !!parsed && typeof parsed === 'object'
        && typeof parsed.name === 'string' && parsed.name.trim() !== '';
    if (!shaped) {
        console.log(`[campaigns-basic] Skipping non-character JSON at ${campaign} root: ${path.basename(filePath)}`);
    }
    return shaped;
}

// API endpoint to list character files in a specific campaign
router.get('/api/campaigns/:campaign', asyncHandler((req, res) => {
    const { campaign } = req.params;
    const dir = campaignDir(campaign);
    const items = fs.readdirSync(dir, { withFileTypes: true });
    const files = items
        .filter(item => item.isFile() && item.name.endsWith('.json'))
        .filter(item => isCharacterDocument(path.join(dir, item.name), campaign))
        .map(item => item.name)
        .sort();

    res.json({ files });
}));

export default router;
