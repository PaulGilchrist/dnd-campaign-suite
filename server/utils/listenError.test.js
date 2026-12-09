// @maintained-by-ai
/**
 * Backlog 2026-12-09 run CG: locks the error-mapping seam server.js attaches
 * to `server.on('error', …)` — a busy port must produce ONE plain-English
 * line naming the port (the raw EADDRINUSE stack was previously the only
 * signal, buried in the concurrently log while Vite proxied into the stale
 * server). EADDRINUSE → busy hint with the port named; every other error →
 * an honest generic line naming the code. The collision case is also pinned
 * against a REAL EADDRINUSE produced by double-listening one port, so the
 * mapping can never drift from what Node actually emits.
 */
import http from 'http';
import { describeListenError } from './listenError.js';

function listenError(message, code) {
    return Object.assign(new Error(message), { code });
}

describe('describeListenError — EADDRINUSE busy hint', () => {
    it('maps EADDRINUSE to one plain-English line naming the port and the escape hatch', () => {
        const err = listenError(
            'listen EADDRINUSE: address already in use :::80',
            'EADDRINUSE'
        );
        expect(describeListenError(err, 80)).toBe(
            'Port 80 is already in use — stop the other server or set PORT=<free port>.'
        );
    });

    it('names a non-default port too (PORT env arrives as a string)', () => {
        const err = listenError('listen EADDRINUSE: address already in use :::8123', 'EADDRINUSE');
        expect(describeListenError(err, '8123')).toContain('Port 8123 is already in use');
    });

    it('produces a real EADDRINUSE from a true port collision and maps it to the busy hint', async () => {
        const first = http.createServer();
        await new Promise((resolve) => first.listen(0, '127.0.0.1', resolve));
        const port = first.address().port;

        const second = http.createServer();
        const err = await new Promise((resolve, reject) => {
            second.once('error', resolve);
            second.once('listening', () => reject(new Error('unexpectedly bound a busy port')));
            second.listen(port, '127.0.0.1');
        });
        expect(err.code).toBe('EADDRINUSE');
        expect(describeListenError(err, port)).toBe(
            `Port ${port} is already in use — stop the other server or set PORT=<free port>.`
        );
        first.close();
    });
});

describe('describeListenError — honest generic line for other errors', () => {
    it('names the error code and stays a single line for non-EADDRINUSE codes', () => {
        const err = listenError('listen EACCES: permission denied 0.0.0.0:80', 'EACCES');
        const line = describeListenError(err, 80);
        expect(line).toContain('EACCES');
        expect(line).toContain('80');
        expect(line).not.toContain('already in use');
        expect(line.split('\n')).toHaveLength(1);
    });

    it('falls back to the error name when no code is present', () => {
        const line = describeListenError(new Error('kaboom'), 80);
        expect(line).toContain('Error');
        expect(line).toContain('kaboom');
        expect(line.split('\n')).toHaveLength(1);
    });

    it('never swallows a missing error object — still answers with a named line', () => {
        const line = describeListenError(undefined, 80);
        expect(line).toContain('UnknownError');
        expect(line.split('\n')).toHaveLength(1);
    });
});
