// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Unit-canonical home for src/services/ui/sseClient.js — REAL module, never mocked here.
// Scope: the lanes NO sibling test covers. The shared-pool lifecycle (one
// EventSource per campaign, fan-out to all handlers, URL shape, malformed-frame
// tolerance, throwing-handler isolation, close-on-last-unsubscribe) is
// behaviorally covered against the REAL module in
// src/components/common/subscriber.test.jsx — not duplicated here. What lives
// here: pool forget-on-final-unsubscribe, the GM client-id lane
// (getOwnSseClientId), and the console severity law.
// Severity law (2026-11-11 improve sse-console-cleanliness, sharpened
// 2026-11-22 improve sse-unload-race-console-hygiene): error events while
// readyState===CONNECTING are the BENIGN reconnect face — logged at console.debug
// until RECONNECT_ERROR_ESCALATION (3) consecutive failures prove the API is
// persistently unreachable under a live tab, then console.error. readyState===CLOSED
// (native retry definitively over) is always console.error. Teardown pins the face
// to debug two ways: (1) the latched `pageUnloading` flag, stamped by the EARLIEST
// unload signal — `beforeunload` fires before `pagehide`, so an EventSource error
// that beats pagehide on CDP-driven navigations still reads unloading; (2)
// `document.visibilityState` === 'hidden' READ AT ERROR TIME (never latched — a
// backgrounded tab returns and must keep its visible-tab escalation). Successful
// open/message resets the streak; hidden/unloading only change the LOG LEVEL,
// never the counting. Each test re-imports the module fresh (vi.resetModules) so
// the module-level `pageUnloading` flag and `sources` pool never leak between faces.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock EventSource face: records instances, exposes readyState, and lets tests
// fire on* slots synchronously. Mirrors src/test/setup.js InertEventSource
// constants (CONNECTING 0 / OPEN 1 / CLOSED 2).
class MockEventSource {
    static instances = [];

    constructor(url) {
        this.url = url;
        this.readyState = MockEventSource.CONNECTING;
        this.namedListeners = {};
        MockEventSource.instances.push(this);
    }

    close() {
        this.readyState = MockEventSource.CLOSED;
    }

    addEventListener(type, fn) {
        this.namedListeners[type] = (this.namedListeners[type] || []).concat(fn);
    }

    fireNamed(type, data) {
        (this.namedListeners[type] || []).forEach(fn => fn({ data }));
    }

    fireOpen() {
        if (this.onopen) this.onopen();
    }

    fireMessage(data) {
        if (this.onmessage) this.onmessage({ data });
    }

    fireError(error = new Error('mock connection error')) {
        if (this.onerror) this.onerror(error);
    }
}
MockEventSource.CONNECTING = 0;
MockEventSource.OPEN = 1;
MockEventSource.CLOSED = 2;

describe('sseClient', () => {
    let debugSpy;
    let errorSpy;

    // Override document.visibilityState (a prototype accessor in jsdom) with an
    // own property on the instance; afterEach deletes it and the prototype's
    // default 'visible' shows through again.
    function setVisibility(state) {
        Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            get: () => state,
        });
    }

    // Fresh module instance per test: pageUnloading/sources are module state.
    async function freshImport() {
        vi.resetModules();
        return await import('./sseClient.js');
    }

    beforeEach(() => {
        MockEventSource.instances = [];
        vi.stubGlobal('EventSource', MockEventSource);
        debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        Reflect.deleteProperty(document, 'visibilityState');
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    describe('shared pool', () => {
        it('forgets the campaign on last unsubscribe, so a re-subscribe opens a fresh connection', async () => {
            const { subscribeToSSE } = await freshImport();
            const un1 = subscribeToSSE('test-campaign', vi.fn());
            const un2 = subscribeToSSE('test-campaign', vi.fn());
            const source = MockEventSource.instances[0];

            un1();
            expect(source.readyState).toBe(MockEventSource.CONNECTING); // still open for un2
            un2();
            expect(source.readyState).toBe(MockEventSource.CLOSED);

            // The pool entry is gone, not just empty: subscribing again creates
            // a brand-new connection instead of reviving a closed one.
            subscribeToSSE('test-campaign', vi.fn());
            expect(MockEventSource.instances).toHaveLength(2);
        });
    });

    describe('client-id capture (GM heads-up lane)', () => {
        it('null until the stamp arrives, replaced by each reconnect stamp, forgotten on unsubscribe', async () => {
            const { subscribeToSSE, getOwnSseClientId } = await freshImport();
            const unsub = subscribeToSSE('test-campaign', vi.fn());
            expect(getOwnSseClientId('test-campaign')).toBeNull();
            expect(getOwnSseClientId('other-campaign')).toBeNull();

            MockEventSource.instances[0].fireNamed('client-id', JSON.stringify({ clientId: 'first' }));
            expect(getOwnSseClientId('test-campaign')).toBe('first');

            // Each hub registration (a native reconnect re-registers under a
            // fresh id) REPLACES the id — this tab's identity is the latest one.
            MockEventSource.instances[0].fireNamed('client-id', JSON.stringify({ clientId: 'second' }));
            expect(getOwnSseClientId('test-campaign')).toBe('second');

            unsub();
            expect(getOwnSseClientId('test-campaign')).toBeNull();
        });

        it('a malformed payload keeps the null face (lane degrades to the raw total, never throws)', async () => {
            const { subscribeToSSE, getOwnSseClientId } = await freshImport();
            subscribeToSSE('test-campaign', vi.fn());
            MockEventSource.instances[0].fireNamed('client-id', 'not-json');
            expect(getOwnSseClientId('test-campaign')).toBeNull();
            expect(debugSpy).toHaveBeenCalled();
            expect(errorSpy).not.toHaveBeenCalled();
        });
    });

    describe('error severity branch', () => {
        it('transient CONNECTING errors stay debug; the 3rd consecutive one escalates to console.error', async () => {
            const { subscribeToSSE } = await freshImport();
            subscribeToSSE('test-campaign', vi.fn());
            const source = MockEventSource.instances[0];
            source.readyState = MockEventSource.CONNECTING;

            source.fireError();
            source.fireError();
            expect(errorSpy).not.toHaveBeenCalled();
            expect(debugSpy).toHaveBeenCalledTimes(2);

            // 3rd consecutive reconnecting failure = persistently unreachable API.
            source.fireError();
            expect(errorSpy).toHaveBeenCalledWith('[SSE] connection error', expect.any(Error));
        });

        it('a successful open or received message resets the streak so flapping never escalates', async () => {
            const { subscribeToSSE } = await freshImport();
            subscribeToSSE('test-campaign', vi.fn());
            const source = MockEventSource.instances[0];
            source.readyState = MockEventSource.CONNECTING;

            source.fireError();
            source.fireError();
            source.fireOpen();        // recovered
            source.fireError();
            source.fireError();
            expect(errorSpy).not.toHaveBeenCalled();

            // Received messages reset too (server replay flowing = healthy).
            source.fireOpen();
            source.fireError();
            source.fireError();
            source.fireMessage(JSON.stringify({ key: 'k' }));
            source.fireError();
            source.fireError();
            expect(errorSpy).not.toHaveBeenCalled();
        });

        it('CLOSED error (native retry definitively over) is always console.error immediately', async () => {
            const { subscribeToSSE } = await freshImport();
            subscribeToSSE('test-campaign', vi.fn());
            const source = MockEventSource.instances[0];

            source.readyState = MockEventSource.CLOSED;
            source.fireError();

            expect(errorSpy).toHaveBeenCalledWith('[SSE] connection error', expect.any(Error));
            expect(debugSpy).not.toHaveBeenCalled();
        });

        // Rig for the CDP-navigation race: on programmatic reloads the final
        // EventSource error can land AFTER pagehide but always after
        // beforeunload, so the code stamps the unload latch on BOTH signals —
        // each is dispatched alone here to prove either one pins a mature streak.
        it.each(['pagehide', 'beforeunload'])('a %s (teardown) pins even a mature error streak to debug', async (signal) => {
            const { subscribeToSSE } = await freshImport();
            subscribeToSSE('test-campaign', vi.fn());
            const source = MockEventSource.instances[0];
            source.readyState = MockEventSource.CONNECTING;

            window.dispatchEvent(new Event(signal));

            source.fireError();
            source.fireError();
            source.fireError();
            source.fireError();
            expect(errorSpy).not.toHaveBeenCalled();
            expect(debugSpy).toHaveBeenCalledTimes(4);
        });

        it('CONNECTING error while document.visibilityState is hidden logs debug, never console.error', async () => {
            const { subscribeToSSE } = await freshImport();
            subscribeToSSE('test-campaign', vi.fn());
            const source = MockEventSource.instances[0];
            source.readyState = MockEventSource.CONNECTING;

            setVisibility('hidden');

            // A backgrounded tab reconnecting is not an outage the user can see —
            // even a mature streak stays debug while hidden.
            source.fireError();
            source.fireError();
            source.fireError();
            source.fireError();
            expect(errorSpy).not.toHaveBeenCalled();
            expect(debugSpy).toHaveBeenCalledTimes(4);
        });

        it('hidden-ness is read at error time — a tab returning to visible keeps future escalation live', async () => {
            const { subscribeToSSE } = await freshImport();
            subscribeToSSE('test-campaign', vi.fn());
            const source = MockEventSource.instances[0];
            source.readyState = MockEventSource.CONNECTING;

            // Streak starts while backgrounded (still counted — hidden only
            // changes the log LEVEL, never the counter semantics).
            setVisibility('hidden');
            source.fireError();

            // Tab returns to the foreground: delete the own-property override so
            // the jsdom prototype's 'visible' shows through (nothing is latched).
            Reflect.deleteProperty(document, 'visibilityState');

            source.fireError();
            source.fireError();
            expect(errorSpy).toHaveBeenCalledWith('[SSE] connection error', expect.any(Error));
        });
    });
});