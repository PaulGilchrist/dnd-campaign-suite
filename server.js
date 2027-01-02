// API for saving character changes like Gold, Hit Points, Initiative Order, Inspiration, Classes, Barbarian Rage Points, Bard Inpiration Uses, Cleric Channel Divinity Charges, Fighter Action Surges, Fighter Indomitable Uses, Monk Ki Points, Sorcerer Sorcery Points, Wizard Arcane Recovery Levels, Spell Slots, Spells Prepared
// Changes are cached in memory, and batch persisted to disk (backed up) at a configurable interval
import express from 'express';
import compression from 'compression';
import os from 'os';
import path from 'path';
import { readFile, keepAlive, saveFile } from './server/utils/changeData.js';
import sseRoutes from './server/routes/sse.js';
import mapsRoutes from './server/routes/maps.js';
// Story Atlas map-bind fold (visual-enhancement plan P3-01) — mounted right
// after mapsRoutes in the app.use block below.
import campaignsAtlas from './server/routes/campaigns-atlas.js';
import encountersRoutes from './server/routes/encounters.js';
import notesRoutes from './server/routes/notes.js';
import npcsRoutes from './server/routes/npcs.js';
import questsRoutes from './server/routes/quests.js';
import factionsRoutes from './server/routes/factions.js';
import settlementsRoutes from './server/routes/settlements.js';
import dungeonsRoutes from './server/routes/dungeons.js';
import sessionsRoutes from './server/routes/sessions.js';
import inventoryRoutes from './server/routes/inventory.js';
import campaignsBasic from './server/routes/campaigns-basic.js';
import campaignsCharacter from './server/routes/campaigns-character.js';
import campaignsRoll from './server/routes/campaigns-roll.js';
import campaignsAi from './server/routes/campaigns-ai.js';
import campaignsAiNarrate from './server/routes/campaigns-ai-narrate.js';
import aiDesignerRoutes from './server/routes/ai-designer.js';
import aiKeyRoutes from './server/routes/ai-key.js';
import aiModelRoutes from './server/routes/ai-models.js';
import ttsRoutes from './server/routes/tts.js';
import campaignsChangedata from './server/routes/campaigns-changedata.js';
import campaignsStarterSeed from './server/routes/campaigns-starter-seed.js';
import campaignsMeta from './server/routes/campaigns-meta.js';
import tokenImageRoutes from './server/routes/token-image.js';
import campaignAudioRoutes from './server/routes/campaign-audio.js';
import campaignsAdmin from './server/routes/campaigns-admin.js';
import logRoutes from './server/routes/log.js';
import spellOverlayRoutes from './server/routes/spell-overlay.js';
import createServerConfigRouter from './server/routes/server-config.js';
import { createCampaignLockMiddleware, createCampaignCreateGuard, createCampaignRenameGuard, setCampaignLock } from './server/utils/campaignLock.js';
import { noStoreCampaignGets } from './server/utils/noStoreApi.js';
import { createMissingCampaignFolderGuard } from './server/utils/campaignReadGuard.js';
import { createJsonParseErrorHandler } from './server/utils/jsonParseErrorHandler.js';
import { describeListenError } from './server/utils/listenError.js';
import { startKokoroEngine } from './server/utils/kokoroEngine.js';

const PORT = process.env.PORT || 80;

// Dev mode marker: set only by the npm `dev`/`dev:locked` scripts (which pair
// this process with Vite on :5173). Plain `npm run api`/`prod`/`start` leave
// it unset and keep serving the built dist/ bundle at /.
const DEV_MODE = process.env.DEV_MODE === '1';
const VITE_PORT = 5173;
const DEV_UI_URL = `http://localhost:${VITE_PORT}`;

// Campaign lockdown: when CAMPAIGN_LOCK is set, all mutating requests to
// /api/campaigns/* are rejected unless they target the locked campaign, AND
// a rename of the locked campaign to any other name is rejected too (the
// two phases around express.json() — see server/utils/campaignLock.js).
// Used during automated verification so subagents can never touch production
// campaigns. Unset (normal use) = no behavior change.
const CAMPAIGN_LOCK = process.env.CAMPAIGN_LOCK ? decodeURIComponent(process.env.CAMPAIGN_LOCK.trim()) : null;
// Publish the decoded lock for out-of-namespace lanes (e.g. /spell-overlay)
// that enforce it in-route — see server/utils/campaignLock.js.
setCampaignLock(CAMPAIGN_LOCK);

const app = express();

// Lock phase 1 (path check) runs BEFORE body parsing so off-target
// mutations are refused without ever buffering/parsing their body.
app.use(createCampaignLockMiddleware(CAMPAIGN_LOCK));

// Increase JSON body limit to accommodate base64 image uploads
app.use(express.json({ limit: '5mb' }));

// Lock phase 2: PUT /api/campaigns/:campaign renames the campaign folder to
// req.body.newName — an identity the phase-1 path check cannot see. Mounted
// right after the JSON parser so it can read req.body; only exact-shape
// rename PUTs into the locked campaign pay the check.
// Lock phase 2 (body-aware gates, mounted AFTER the JSON parser):
//   • createCampaignCreateGuard — POST /api/campaigns reads the new campaign
//     name from req.body.campaignName (invisible to phase 1's path check) and
//     permits it only when it is an explicit member of the lock set, so the
//     throwaway campaigns (qa-arena/qa-starter) can be created while
//     production names and arbitrary names stay refused;
//   • createCampaignRenameGuard — PUT /api/campaigns/:campaign renames the
//     folder to req.body.newName (also a body-only identity). A real rename is
//     allowed only between two throwaway members, so the harness's own
//     campaign is never renamed out from under it (live incident 2026-10-28:
//     test-campaign to zz slipped past phase 1, which saw only the source).
app.use(createCampaignCreateGuard(CAMPAIGN_LOCK));
app.use(createCampaignRenameGuard(CAMPAIGN_LOCK));
app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS, POST, PUT, PATCH');
    res.setHeader('Access-Control-Allow-Headers', 'Cache-Control, Connection, Content-Type, Authorization');
    next();
});

// Wire compression (2026-12-30): the built bundle is ~6MB of JS plus
// multi-MB rule-data JSON (/data/monsters.json alone is 3MB) — all served raw
// until now. compression() gzip-streams every compressible response over the
// 1KB threshold (~75% off the wire; dist assets are immutable-cached, so each
// file is compressed once per client, and images/woff2/glb are skipped by the
// middleware's compressible-type filter). SSE is exempted by the route's own
// `Cache-Control: no-transform` (server/routes/sse.js) — the middleware honors
// that directive and passes the stream through untouched, so live events are
// never held in a zlib buffer.
app.use(compression());

// Route-served campaign JSON must never be heuristically cached — mirrors
// the static lane's no-store below (see server/utils/noStoreApi.js). Mounted
// before every /api/campaigns router so the whole family (character .json
// GETs, campaign/file lists, change-data, log, etc.) inherits it. GET-only;
// SSE (/subscribe) is outside this prefix and keeps its own no-cache.
app.use('/api/campaigns', noStoreCampaignGets);

// Deleted-campaign ghost reads (backlog 2026-11-03 CL): campaign-scoped
// GET/HEAD for a folder that no longer exists 404 { error: 'Campaign not
// found' } instead of synthesizing defaults — and never re-materialize the
// folder through an entity-lane read. GET/HEAD only; writes and SSE are
// untouched. Mounted before every campaign router (see
// server/utils/campaignReadGuard.js).
app.use(createMissingCampaignFolderGuard());

// Serve static files from the public directory FIRST so live rule data
// (/data/*) and campaign files (/campaigns/*) are never shadowed by the
// stale copies Vite copies into dist/. /data/* never changes at runtime.
app.use(express.static(path.join(process.cwd(), 'public'), {
    setHeaders: (res, filePath) => {
        if (filePath.includes('/data/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
            res.setHeader('Cache-Control', 'no-store');
        }
    }
}));

// Serve your React build (dist folder) - content-hashed assets cache forever.
// In dev mode (DEV_MODE=1) dist/ is NOT served at all: it is whatever the
// last `npm run build` left behind, and a stale bundle silently re-materializes
// fixed bugs (run K 2026-12-01 rode a 2026-11-25 bundle on :80 whose pre-fix
// race face looked like a regressed fix). The live-source app is Vite on
// :5173; :80 is API-only in dev and every non-API GET/HEAD that isn't served
// by public/ above gets a pointer page instead. The /api, /subscribe,
// /spell-overlay and /health lanes pass through to the routers below.
if (DEV_MODE) {
    app.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            return next();
        }
        if (/^\/(api|subscribe|spell-overlay|health)(\/|$)/.test(req.path)) {
            return next();
        }
        // Minimal self-contained page (server-side, not a React component).
        res.status(200)
            .type('html')
            .send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>D&D Campaign Suite — dev mode</title>
</head>
<body style="font-family: system-ui, sans-serif; margin: 3rem;">
<h1>D&D Campaign Suite — dev mode</h1>
<p>This Express process (port ${PORT}) serves the <strong>API only</strong> during
<code>npm run dev</code>. The React app runs on Vite, with live source and hot reload:</p>
<p><a href="${DEV_UI_URL}">${DEV_UI_URL}</a></p>
<p>The static <code>dist/</code> build is deliberately not served here — it may be a
stale bundle from an older <code>npm run build</code>.</p>
</body>
</html>`);
    });
} else {
    app.use(express.static(path.join(process.cwd(), 'dist'), {
        setHeaders: (res, filePath) => {
            if (filePath.endsWith('.css') || filePath.endsWith('.js') || filePath.match(/\.(woff2|woff|ttf|eot|otf|jpg|jpeg|png|gif|webp|svg|ico)$/i)) {
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else {
                res.setHeader('Cache-Control', 'no-store');
            }
        }
    }));
}

// SSE endpoint, health check, and React Router fallback
app.use(sseRoutes);

// Optional Kokoro TTS engine (docs/ai-tts-setup.md, owner 2026-12-28):
// start it BEFORE the server listens AND wait for its boot logging to settle
// (engine serving, spawn failed, engine exited, or a bounded 180s give-up) —
// the cold-start warm-up log flood (~30s) used to scroll the GM/player URLs
// off screen, so the banner must only print once the engine is done talking.
// The URLs are then the LAST thing the app logs at boot. The engine is
// optional: when not installed or stuck, one honest line is logged and the
// server continues — narration falls back to the OS voice either way. Never
// fails the app over it.
await startKokoroEngine();

// Start server. The banner is bound to 'listening' directly, NOT passed to
// app.listen as its callback: Express 5 registers a listen callback on the
// 'error' event too (application.js once(error, done)), so a busy port would
// print the full startup banner before the error line — a confusing lie.
const server = app.listen(PORT);
server.once('listening', () => {
      // Get local network IP (e.g., 192.168.x.x)
    const interfaces = os.networkInterfaces();
    let lanIP = 'unknown';

    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                lanIP = iface.address;
     }
            }
      }

    // Only show port and trailing slash if it's not the default (80)
    const portStr = PORT === 80 ? '' : `:${PORT}`;
    const trailingSlash = PORT === 80 ? '' : '/';

    if (DEV_MODE) {
        // The UI lives on Vite in dev — never point operators at this
        // API-only process for the app (see the dev-mode dist gate above).
        console.error(`Dev mode — the React app (live source) is served by Vite:`);
        console.error(`  Dungeon Master (UI): ${DEV_UI_URL}`);
        console.error(`  Player's (UI):       http://${lanIP}:${VITE_PORT}`);
        console.error(`  http://localhost${portStr} serves the API only (dist/ is not served in dev).`);
    } else {
        console.error(`Open browser and connect to one of the following:`);
        console.error(`  Dungeon Master:   http://localhost${portStr}${trailingSlash}`);
        console.error(`  Player's:         http://${lanIP}${portStr}${trailingSlash}`);
    }

    // Load character change data from disk at startup
    readFile();

    // Save change data on process exit to prevent loss from the 2s debounce window
    process.on('exit', () => { saveFile(); });

    // Start keep-alive health check
    keepAlive();

    // Short keep-alive timeout so browsers (Safari in particular) don't hold
    // stale idle connections and silently fail POST/DELETE fetches on them
    // ("Load failed"). Long-lived SSE connections are unaffected — they never
    // finish their response, so keepAliveTimeout doesn't apply, and the SSE
    // route sends its own 15s pings.
    server.keepAliveTimeout = 15000;
    server.headersTimeout = 120000;
});

// Fail LOUDLY when the port cannot be bound (backlog 2026-12-09 run CG): a
// busy :80 used to dump a raw EADDRINUSE stack that was buried in the
// concurrently log while Vite silently proxied into the stale server — the
// pair looked healthy and tests rode bytes nobody shipped. One plain-English
// line instead (EADDRINUSE names the port), then a non-zero exit so the
// collision is unmistakable at a glance. Other listen errors are named
// honestly the same way — never a silent swallow.
server.on('error', (err) => {
    console.error(describeListenError(err, PORT));
    process.exit(1);
});
// ====== API ROUTES (mounted in original order) ======

// Server meta: GET /api/server-config exposes the campaign-lock state.
// Mounted first so it answers before any campaign-scoped route.
app.use(createServerConfigRouter(CAMPAIGN_LOCK));

// Map routes (must be before wildcard :campaign route)
app.use(mapsRoutes);

// Story Atlas map-bind fold (visual-enhancement plan P3-01) — a GM-only read
// over the map documents mapsRoutes just served. Mounted here, before every
// wildcard :campaign route, per the route-order law.
app.use(campaignsAtlas);

// Encounter routes
app.use(encountersRoutes);

// Notes routes
app.use(notesRoutes);

// NPC routes
app.use(npcsRoutes);

// Quest routes
app.use(questsRoutes);

// Faction routes
app.use(factionsRoutes);

// Settlement routes
app.use(settlementsRoutes);

// Dungeon routes (GM-only lane — no player board; mounted before the wildcard
// :campaign routes like every entity lane)
app.use(dungeonsRoutes);

// Session planner routes (must be before wildcard :campaign routes)
app.use(sessionsRoutes);

// Party inventory routes (must be before wildcard :campaign routes)
app.use(inventoryRoutes);

// Campaign basic routes (list campaigns, list character files)
app.use(campaignsBasic);

// Character routes (GET/PUT/DELETE /:file, POST /character)
app.use(campaignsCharacter);

// L5 server-dice oracle — BEFORE campaignsChangedata so POST :campaign/roll
// is not swallowed by the generic :campaign/:key change-data route.
app.use(campaignsRoll);

// L5 Phase 3 AI referee endpoints (§9.2) — /:campaign/ai/* has more path
// segments than the generic :campaign/:key route, but mount beside the roll
// oracle anyway: L5 server surfaces live together.
app.use(campaignsAi);
// Combat narration (owner decision 2026-12-07) — any-origin AI lane (the
// §12 localhost authority exception is documented in the route file).
app.use(campaignsAiNarrate);
// AI designer — campaign authoring chat/plan/generate (draft-write lane)
app.use(aiDesignerRoutes);
// AI bearer-key management (localhost-only; never enters change-data/SSE)
app.use(aiKeyRoutes);
// AI model discovery for the admin config dropdown (localhost-only)
app.use(aiModelRoutes);
// TTS speech proxy (combat-narration Phase 2) — any-origin per-client
// listening utility; localhost/RFC1918 endpoint validation is the safety
// rail (documented in the route file). BEFORE campaignsChangedata per the
// route-order law.
app.use(ttsRoutes);

// Starter-campaign seed document (data/starter-seed.json) — BEFORE
// campaignsChangedata so the generic :campaign/:key wildcard can never
// capture /starter-seed.
app.use(campaignsStarterSeed);

// Campaign-type metadata (data/campaign-meta.json) — BEFORE
// campaignsChangedata so the generic :campaign/:key wildcard can never
// capture /meta (same trap as starter-seed).
app.use(campaignsMeta);

// Per-token custom art upload (deferred plan D) — BEFORE campaignsChangedata
// for the same wildcard-capture reason.
app.use(tokenImageRoutes);

// Campaign audio uploads (offline ambience, Item 3) — BEFORE
// campaignsChangedata so POST/DELETE /:campaign/audio never falls into the
// generic :campaign/:key change-data wildcard.
app.use(campaignAudioRoutes);

// Change data routes (after character file route so .json files aren't captured by :key)
app.use(campaignsChangedata);

// Campaign admin routes (create, rename, delete campaign)
app.use(campaignsAdmin);

// Campaign log routes — mounted AFTER campaignsChangedata; this works because
// the change-data routes explicitly defer key==='log' with next(), so
// /api/campaigns/:campaign/log falls through to here.
app.use(logRoutes);

// Spell overlay routes (transient, broadcast only)
app.use(spellOverlayRoutes);

// ====== APP-LEVEL ERROR HANDLING (mounted LAST — an error middleware never
// reorders the routes above: normal requests skip it, only next(err) visits) ==
// express.json() rejects malformed bodies with an entity.parse.failed 400
// BEFORE any route runs (playbook §14). Without this handler every lane —
// entity PUTs (settlements/npcs/factions/…), the log POST, and the wildcard
// change-data write lane — answered Express's default HTML SyntaxError page
// (stack frames + absolute paths included). This one handler converts parse
// failures to the plain-English JSON { error } shape every route already
// uses; all other errors pass through to Express's existing handling.
app.use(createJsonParseErrorHandler());
