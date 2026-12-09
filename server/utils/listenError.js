// @maintained-by-ai
/**
 * Backlog 2026-12-09 run CG: when the target port was already owned, the raw
 * EADDRINUSE stack was buried one line deep in the concurrently log while the
 * dev pair LOOKED healthy (Vite proxies into whatever answers :80 — testing
 * bytes nobody shipped). This seam maps a listen error to ONE plain-English
 * line: EADDRINUSE names the port and the escape hatch; every other error is
 * named honestly (code + message) — never a silent swallow. server.js prints
 * this line and exits non-zero.
 */
export function describeListenError(err, port) {
    if (err && err.code === 'EADDRINUSE') {
        return `Port ${port} is already in use — stop the other server or set PORT=<free port>.`;
    }
    const code = (err && (err.code || err.name)) || 'UnknownError';
    const message = err && err.message ? ` (${err.message})` : '';
    return `Server failed to listen on port ${port} — ${code}${message}`;
}
