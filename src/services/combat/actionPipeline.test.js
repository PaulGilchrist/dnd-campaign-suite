// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPipeline } from './actionPipeline.js';

/**
 * Pipeline mechanics only (createPipeline contract): event-chain ordering,
 * condition skips, abort-on-null, ctx merge, observer contract, popup side
 * effects, and the modal pause/resume seam. Gate enforcement lives in
 * assertCanAct / gate-sites tests; consumer resume flows live in the
 * useAttackDamageResolution.*Resume tests — not re-pinned here.
 */

describe('createPipeline', () => {
  let pipeline;

  beforeEach(() => {
    pipeline = createPipeline();
  });

  describe('run()', () => {
    it.each([
      { shouldRun: false, expected: ['a', 'c'], bObserverCalls: 0 },
      { shouldRun: true, expected: ['a', 'b', 'c'], bObserverCalls: 1 },
    ])('chains steps in emit order; runs the handler and notifies its observers only when condition(ctx) passes ($shouldRun)', async ({ shouldRun, expected, bObserverCalls }) => {
      const calls = [];
      const bObserver = vi.fn();
      pipeline
        .step({ name: 'a', subscribe: 'start', emit: 'b', handler: () => { calls.push('a'); return { data: {} }; } })
        .step({ name: 'conditional', subscribe: 'b', emit: 'c', condition: (ctx) => ctx.shouldRun, handler: () => { calls.push('b'); return { data: {} }; } })
        .step({ name: 'c', subscribe: 'c', emit: null, handler: () => { calls.push('c'); return { data: {} }; } })
        .observe('b', bObserver);

      await pipeline.run('start', { shouldRun }, { current: null });
      expect(calls).toEqual(expected);
      expect(bObserver).toHaveBeenCalledTimes(bObserverCalls);
    });

    it('aborts the chain when a handler returns null and clears resume state', async () => {
      const calls = [];
      const resumeRef = { current: { stale: true } };
      pipeline
        .step({ name: 'a', subscribe: 'start', emit: 'b', handler: () => { calls.push('a'); return null; } })
        .step({ name: 'b', subscribe: 'b', emit: null, handler: () => { calls.push('b'); return { data: {} }; } });

      await pipeline.run('start', {}, resumeRef);
      expect(calls).toEqual(['a']);
      expect(resumeRef.current).toBeNull();
    });

    it.each([
      { result: { data: { added: 2 } }, finalCtx: { existing: 1, added: 2 }, seenByNextStep: { existing: 1, added: 2 } },
      { result: {}, finalCtx: { existing: 1 }, seenByNextStep: { existing: 1 } },
    ])('merges result.data into ctx for subsequent steps (leaves ctx untouched without data): handler returns $result', async ({ result, finalCtx, seenByNextStep }) => {
      const ctx = { existing: 1 };
      let seenByStep;
      pipeline
        .step({ name: 'a', subscribe: 'start', emit: 'b', handler: () => result })
        .step({ name: 'b', subscribe: 'b', emit: null, handler: () => { seenByStep = { ...ctx }; return { data: {} }; } });

      await pipeline.run('start', ctx, { current: null });
      expect(ctx).toEqual(finalCtx);
      expect(seenByStep).toEqual(seenByNextStep);
    });

    it('pauses at a modal step: writes the full resume envelope over existing resume state and stops before the next step', async () => {
      const resumeRef = { current: { existingProp: 'keep' } };
      // Owner ruling 2026-12-19 [10]: the crit flag rides the pause envelope as
      // damage state (the modal-resolved rider lane crit-doubles its die from
      // it) — pinned here with the rest of the envelope.
      const ctx = { attack: { name: 'Test' }, formula: '1d20', total: 10, rolls: [5], modifier: 3, popupHtml: '<p>test</p>', isCrit: true };
      const nextCalls = [];
      pipeline
        .step({
          name: 'modalStep',
          subscribe: 'start',
          emit: 'next',
          handler: () => ({ modal: { type: 'choice', props: { label: 'pick' } }, data: { chosen: 'yes' } }),
        })
        .step({ name: 'afterModal', subscribe: 'next', emit: null, handler: () => { nextCalls.push('afterModal'); return { data: {} }; } });

      await pipeline.run('start', ctx, resumeRef);

      expect(nextCalls).toEqual([]);
      expect(resumeRef.current).toEqual({
        existingProp: 'keep',
        attack: { name: 'Test' },
        formula: '1d20',
        total: 10,
        rolls: [5],
        modifier: 3,
        popupHtml: '<p>test</p>',
        isCrit: true,
        chosen: 'yes',
        _pausedStep: 'modalStep',
        _modalType: 'choice',
        _modalProps: { label: 'pick' },
      });
    });

    it.each([
      { label: 'popup present', result: { popup: '<p>hello</p>', data: {} }, called: true },
      { label: 'popup absent', result: { data: {} }, called: false },
    ])('popup side effect — $label', async ({ result, called }) => {
      const setPopupHtml = vi.fn();
      pipeline.step({ name: 'a', subscribe: 'start', emit: null, handler: () => result });

      await pipeline.run('start', { setPopupHtml }, { current: null });
      if (called) {
        expect(setPopupHtml).toHaveBeenCalledWith('<p>hello</p>');
      } else {
        expect(setPopupHtml).not.toHaveBeenCalled();
      }
    });

    it('notifies every observer matching the event with (ctx, result, eventType) in registration order; other events stay silent', async () => {
      const observer1 = vi.fn();
      const observer2 = vi.fn();
      const otherObserver = vi.fn();
      pipeline
        .step({ name: 'a', subscribe: 'start', emit: 'done', handler: () => ({ data: { value: 1 } }) })
        .observe('start', observer1)
        .observe('start', observer2)
        .observe('done', otherObserver);

      await pipeline.run('start', { key: 'val' }, { current: null });

      const fullSignature = [expect.objectContaining({ key: 'val', value: 1 }), expect.objectContaining({ data: { value: 1 } }), 'start'];
      expect(observer1).toHaveBeenCalledWith(...fullSignature);
      expect(observer2).toHaveBeenCalledWith(...fullSignature);
      expect(observer1.mock.invocationCallOrder[0]).toBeLessThan(observer2.mock.invocationCallOrder[0]);
      expect(otherObserver).not.toHaveBeenCalled();
    });

    it('notifies wildcard observer (*) once per event, in chain order', async () => {
      const wildcard = vi.fn();
      pipeline
        .step({ name: 'a', subscribe: 'start', emit: 'b', handler: () => ({ data: { x: 1 } }) })
        .step({ name: 'b', subscribe: 'b', emit: null, handler: () => ({ data: { y: 2 } }) })
        .observe('*', wildcard);

      await pipeline.run('start', {}, { current: null });
      expect(wildcard).toHaveBeenCalledTimes(2);
      expect(wildcard).toHaveBeenNthCalledWith(1, expect.any(Object), expect.objectContaining({ data: { x: 1 } }), 'start');
      expect(wildcard).toHaveBeenNthCalledWith(2, expect.any(Object), expect.objectContaining({ data: { y: 2 } }), 'b');
    });

    it('uses result.nextEvent to reroute the chain, bypassing the step default emit', async () => {
      const calls = [];
      pipeline
        .step({ name: 'a', subscribe: 'start', emit: 'b', handler: () => ({ data: {}, nextEvent: 'c' }) })
        .step({ name: 'b', subscribe: 'b', emit: null, handler: () => { calls.push('b'); return { data: {} }; } })
        .step({ name: 'c', subscribe: 'c', emit: null, handler: () => { calls.push('c'); return { data: {} }; } });

      await pipeline.run('start', {}, { current: null });
      expect(calls).toEqual(['c']);
    });

    it.each([
      { terminal: null, decoySubscribe: 'null' },
      { terminal: 'unsubscribedEvent', decoySubscribe: null },
    ])('ends the chain when the emitted event is $terminal: no further step runs and resumeRef is cleared', async ({ terminal, decoySubscribe }) => {
      const resumeRef = { current: { _stale: true } };
      const decoyHandler = vi.fn(() => ({ data: {} }));
      pipeline
        .step({ name: 'a', subscribe: 'start', emit: terminal, handler: () => ({ data: {} }) })
        .step({ name: 'decoy', subscribe: decoySubscribe, emit: null, handler: decoyHandler });

      await pipeline.run('start', {}, resumeRef);
      expect(decoyHandler).not.toHaveBeenCalled();
      expect(resumeRef.current).toBeNull();
    });
  });

  describe('resume()', () => {
    it('resumes from the paused step, continues the remaining chain, and a stray second resume does not re-run it', async () => {
      const calls = [];
      const ctx = { attack: { name: 'Test' } };
      const resumeRef = { current: null };

      pipeline
        .step({ name: 'pauser', subscribe: 'start', emit: 'next', handler: () => ({ modal: { type: 'choice' }, data: {} }) })
        .step({ name: 'resumer', subscribe: 'next', emit: 'tail', handler: () => { calls.push('resumed'); return { data: {} }; } })
        .step({ name: 'tail', subscribe: 'tail', emit: null, handler: () => { calls.push('tail'); return { data: {} }; } });

      await pipeline.run('start', ctx, resumeRef);
      expect(calls).toEqual([]);
      expect(resumeRef.current._pausedStep).toBe('pauser');

      await pipeline.resume(ctx, resumeRef);
      expect(calls).toEqual(['resumed', 'tail']);

      await pipeline.resume(ctx, resumeRef);
      expect(calls).toEqual(['resumed', 'tail']);
      expect(resumeRef.current).toBeNull();
    });

    it('is a no-op when _pausedStep names an unknown step: no step runs and resumeRef is untouched', async () => {
      const resumeRef = { current: { _pausedStep: 'nonexistent' } };
      const stepHandler = vi.fn(() => ({ data: {} }));
      pipeline.step({ name: 'first', subscribe: 'start', emit: null, handler: stepHandler });

      await pipeline.resume({}, resumeRef);
      expect(stepHandler).not.toHaveBeenCalled();
      expect(resumeRef.current).toEqual({ _pausedStep: 'nonexistent' });
    });
  });
});