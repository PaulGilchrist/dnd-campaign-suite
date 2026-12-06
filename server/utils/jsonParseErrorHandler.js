// @maintained-by-ai
/**
 * App-level errorHandler for express.json() body-parse failures.
 *
 * Express 5's strict JSON parser rejects malformed bodies (and strict-mode
 * non-object primitives) with an `entity.parse.failed` 400 BEFORE any route
 * runs (playbook §14). With no handler installed, that answer was Express's
 * default HTML SyntaxError page — clients parsing JSON on error saw
 * "Unexpected token <", and the page leaked stack frames and absolute
 * server paths. Entity lanes (settlements/npcs/factions/…), the log lane,
 * and the wildcard change-data write lane all shared the same HTML face.
 *
 * This one handler converts every parse failure into the plain-English JSON
 * 400 shape `{ error }` the routes themselves use. It is the single answerer
 * for all lanes — no per-route branches. Non-parse errors (entity.too.large,
 * MulterError, route errors) pass through to next(err) untouched, keeping
 * their existing handling. Parse refusals land NO change-data or campaign
 * log rows: the parser rejects before any route body runs.
 */
export function createJsonParseErrorHandler() {
    return function jsonParseErrorHandler(err, req, res, next) {
        if (err && err.type === 'entity.parse.failed') {
            // body-parser marks parse messages expose:true — they describe
            // the client's own body ("Expected property name or '}' in JSON
            // at position 1…"), never server internals. Anything else gets a
            // generic sentence so no internals can leak.
            const detail = err.expose === true && typeof err.message === 'string' && err.message.trim()
                ? err.message
                : 'the request body could not be read as JSON';
            return res.status(400).json({ error: `Request body is not valid JSON — ${detail}` });
        }
        next(err);
    };
}
