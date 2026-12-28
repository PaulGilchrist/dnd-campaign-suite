// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:00:00
// useHeldKeys — the shared held-key camera pump (owner 2026-11-25, trackpad
// game-day lane). This file owns the hook's CONTRACT: press-and-hold pumps one
// onFrame per rAF tick with summed axes + dt (0 on the first frame, real dt
// after, capped at 0.05s), release stops the pump, the guard matrix (typing
// hosts, dialogs/menus, browser modifiers, disabled) never fires, R is a
// one-shot action ignoring auto-repeat, handled keys are preventDefault'd
// (unhandled keys are NOT), and keyup is never guarded so a key can never
// stick. Axis INTERPRETATION (pan speed, orbit math) belongs to each
// consumer's tests (useZoomPan.test.js ×2, cameraStep.test.js).
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useHeldKeys from './useHeldKeys.js';

// Deterministic rAF ledger: callbacks queue until flush() runs them with a
// monotonically advancing clock (16ms/tick by default).
let rafQueue;
let clock;
beforeEach(() => {
    rafQueue = [];
    clock = 0;
    vi.stubGlobal('requestAnimationFrame', (cb) => { rafQueue.push(cb); return rafQueue.length; });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
});
afterEach(() => {
    vi.unstubAllGlobals();
});

const flush = (ticks = 1, ms = 16) => {
    for (let i = 0; i < ticks; i++) {
        const cbs = rafQueue;
        rafQueue = [];
        act(() => { cbs.forEach((cb) => { clock += ms; cb(clock); }); });
    }
};

const press = (code, opts = {}) => act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, cancelable: true, ...opts }));
});
const release = (code) => act(() => {
    window.dispatchEvent(new KeyboardEvent('keyup', { code }));
});
const dispatchOn = (el, code) => {
    const ev = new KeyboardEvent('keydown', { code, cancelable: true, bubbles: true });
    act(() => { el.dispatchEvent(ev); });
    return ev;
};

const setup = (opts = {}) => {
    const onFrame = vi.fn();
    const onAction = vi.fn();
    const utils = renderHook(() => useHeldKeys({ onFrame, onAction, ...opts }));
    return { onFrame, onAction, ...utils };
};

describe('useHeldKeys', () => {
    it('arms nothing while disabled — keys and R are totally inert', () => {
        const { onFrame, onAction } = setup({ enabled: false });
        press('KeyW');
        press('KeyR');
        flush(3);
        expect(onFrame).not.toHaveBeenCalled();
        expect(onAction).not.toHaveBeenCalled();
    });

    it('press-hold-release: dt is 0 on the first frame, real after, capped at 0.05s; pump stops on release', () => {
        const { onFrame } = setup();
        press('KeyW');
        expect(rafQueue.length).toBe(1); // one press arms exactly one pump, not a storm
        flush(1);
        expect(onFrame).toHaveBeenCalledTimes(1);
        expect(onFrame).toHaveBeenLastCalledWith({ forward: 1, strafe: 0, zoom: 0, shift: false, dt: 0 });
        flush(1);
        expect(onFrame).toHaveBeenLastCalledWith({ forward: 1, strafe: 0, zoom: 0, shift: false, dt: 0.016 });
        // A backgrounded tab can deliver a huge frame gap — dt must clamp so
        // the camera never teleports.
        flush(1, 500);
        expect(onFrame).toHaveBeenLastCalledWith({ forward: 1, strafe: 0, zoom: 0, shift: false, dt: 0.05 });
        release('KeyW');
        flush(3);
        expect(onFrame).toHaveBeenCalledTimes(3);
    });

    it('arrow keys share the WASD axes; A/D strafe, W/S forward', () => {
        const { onFrame } = setup();
        press('ArrowRight');
        flush(1);
        expect(onFrame).toHaveBeenLastCalledWith({ forward: 0, strafe: 1, zoom: 0, shift: false, dt: 0 });
        release('ArrowRight');
        press('ArrowDown');
        flush(1);
        // dt continues from the still-running pump (release → re-press inside
        // one hold window) — only the axes are under test here.
        expect(onFrame).toHaveBeenLastCalledWith(
            expect.objectContaining({ forward: -1, strafe: 0, zoom: 0, shift: false }),
        );
    });

    it('axes sum across held keys; opposing keys on one axis cancel; the pump keeps ticking until every key is up', () => {
        const { onFrame } = setup();
        press('KeyW');
        press('KeyD'); // joins mid-hold: no second pump — one summed frame per tick
        flush(1);
        expect(onFrame).toHaveBeenCalledTimes(1);
        expect(onFrame).toHaveBeenLastCalledWith({ forward: 1, strafe: 1, zoom: 0, shift: false, dt: 0 });
        release('KeyW');
        press('KeyA'); // A+D cancel on strafe — no frame, but the pump must stay alive
        flush(1);
        expect(onFrame).toHaveBeenCalledTimes(1);
        release('KeyA');
        release('KeyD');
        flush(1);
        expect(rafQueue.length).toBe(0); // pump drained, nothing rescheduled
    });

    it('zoom axis: + and - keys drive zoom, with their numpad twins', () => {
        const { onFrame } = setup();
        for (const [code, zoom] of [['Equal', 1], ['NumpadAdd', 1], ['Minus', -1], ['NumpadSubtract', -1]]) {
            press(code);
            flush(1);
            expect(onFrame).toHaveBeenLastCalledWith({ forward: 0, strafe: 0, zoom, shift: false, dt: 0 });
            release(code);
            flush(1); // drain so the next press starts a fresh dt-0 frame
        }
    });

    it('the shift flag is live: true while ShiftLeft/ShiftRight is held, false the moment it is released', () => {
        const { onFrame } = setup();
        press('ShiftLeft');
        press('KeyD');
        flush(1);
        expect(onFrame).toHaveBeenLastCalledWith(expect.objectContaining({ strafe: 1, shift: true }));
        release('ShiftLeft'); // KeyD still held — the flag must drop without stopping the pump
        flush(1);
        expect(onFrame).toHaveBeenLastCalledWith(expect.objectContaining({ strafe: 1, shift: false }));
        release('KeyD');
        flush(1);
        press('ShiftRight'); // the twin shift code drives the same flag
        press('KeyD');
        flush(1);
        expect(onFrame).toHaveBeenLastCalledWith(expect.objectContaining({ shift: true }));
    });

    it('R fires onAction("reset") once per press, ignoring auto-repeat', () => {
        const { onAction } = setup();
        press('KeyR');
        press('KeyR', { repeat: true });
        press('KeyR', { repeat: true });
        expect(onAction).toHaveBeenCalledTimes(1);
        expect(onAction).toHaveBeenCalledWith('reset');
    });

    it('preventDefaults every owned key and leaves unowned keys alone', () => {
        setup();
        for (const code of ['ArrowLeft', 'ShiftLeft', 'KeyR']) {
            const ev = new KeyboardEvent('keydown', { code, cancelable: true });
            act(() => { window.dispatchEvent(ev); });
            expect(ev.defaultPrevented, `${code} must never scroll/act on the page`).toBe(true);
        }
        const stray = new KeyboardEvent('keydown', { code: 'KeyZ', cancelable: true });
        act(() => { window.dispatchEvent(stray); });
        expect(stray.defaultPrevented, 'an unowned key must stay with the page').toBe(false);
    });

    describe('guard matrix', () => {
        it('ignores keystrokes with meta/ctrl/alt held', () => {
            const { onFrame, onAction } = setup();
            press('KeyW', { metaKey: true });
            press('KeyW', { ctrlKey: true });
            press('KeyR', { altKey: true });
            flush(2);
            expect(onFrame).not.toHaveBeenCalled();
            expect(onAction).not.toHaveBeenCalled();
        });

        it('ignores keys whose target sits in a text field or contenteditable', () => {
            const { onFrame } = setup();
            const input = document.createElement('input');
            const editable = document.createElement('div');
            editable.setAttribute('contenteditable', 'true');
            const renamer = document.createElement('div');
            renamer.appendChild(input);
            document.body.append(renamer, editable);
            expect(dispatchOn(input, 'KeyW').defaultPrevented).toBe(false);
            expect(dispatchOn(editable, 'ArrowUp').defaultPrevented).toBe(false);
            flush(2);
            expect(onFrame).not.toHaveBeenCalled();
            renamer.remove();
            editable.remove();
        });

        it('ignores keys focused inside an open dialog or role=menu', () => {
            const { onFrame, onAction } = setup();
            const dialog = document.createElement('div');
            dialog.setAttribute('role', 'dialog');
            const menu = document.createElement('div');
            menu.setAttribute('role', 'menu');
            const btn = document.createElement('button');
            const item = document.createElement('button');
            dialog.appendChild(btn);
            menu.appendChild(item);
            document.body.append(dialog, menu);
            dispatchOn(btn, 'KeyR');
            dispatchOn(item, 'ArrowDown');
            flush(2);
            expect(onFrame).not.toHaveBeenCalled();
            expect(onAction).not.toHaveBeenCalled();
            dialog.remove();
            menu.remove();
        });
    });

    it('keyup is never guarded: a key released from inside a text field still drains (no stuck-strafe)', () => {
        const { onFrame } = setup();
        press('KeyD'); // armed normally
        flush(1);
        expect(onFrame).toHaveBeenCalledTimes(1);
        const input = document.createElement('input');
        document.body.append(input);
        // The keyup lands on a guard host — the keyup listener never guards,
        // so the set must still drain.
        const up = new KeyboardEvent('keyup', { code: 'KeyD', bubbles: true });
        act(() => { input.dispatchEvent(up); });
        flush(2);
        expect(onFrame).toHaveBeenCalledTimes(1);
        expect(rafQueue.length).toBe(0);
        input.remove();
    });

    it('unmount tears down listeners and the pump', () => {
        const { onFrame, unmount } = setup();
        press('KeyW');
        flush(1);
        expect(onFrame).toHaveBeenCalledTimes(1);
        unmount();
        press('KeyA');
        flush(2);
        expect(onFrame).toHaveBeenCalledTimes(1);
    });
});
