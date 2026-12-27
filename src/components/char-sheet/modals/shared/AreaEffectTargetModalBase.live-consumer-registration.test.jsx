// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:41:00
// AreaEffectTargetModalBase — live-consumer registration (bug-replayed-save-
// prompt-resolves-with-zero-consequences). The base owns the queue's page-
// local `save-result`/`save-dismissed` listeners while processing, which makes
// it the live consumer of its pending promptIds. The SavePromptModal resolve
// seam's durable replayed-save apply side (savePromptConsequence.js) is gated
// by the same page-local live-listener registry the createSaveListener lanes
// use — without this base marking, a live same-page Done would double-apply
// beside the consumer's own override. Locks:
//  • arming the queue marks every pending promptId live;
//  • draining a prompt drops its id while survivors stay marked;
//  • unmount strips the registration (the reload face — a replayed prompt on
//    the fresh page finds an empty registry and the apply side fires).
// Uses the REAL useRuntimeState + savePrompt.js modules (sibling convention,
// AreaEffectSaveFlow.live-consumer-registration.test.jsx).
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import AreaEffectTargetModalBase from './AreaEffectTargetModalBase.jsx';
import { hasLiveSaveListener } from '../../../../services/automation/common/savePrompt.js';

const campaignName = 'test-campaign';

const baseProps = {
  combatSummary: { creatures: [{ name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30 }] },
  attackerName: 'Wizard1',
  attackerPos: null,
  saveDc: 14,
  campaignName,
  mapData: null,
  monsters: [],
  featureName: 'Test Effect',
  saveType: 'CON',
  rangeFeet: 30,
  onClose: () => {},
  characters: [],
  includeCaster: false,
};

// Drives the queue exactly like a consumer override would: the Start button
// arms two pending prompts; the Drain button settles the first one.
function renderBase() {
  const renderActions = (c) => (
    <div>
      <button onClick={() => {
        c.setProcessing(true);
        c.setPendingPrompts([{ promptId: 'base-live-1', targetName: 'PlayerAlly' }, { promptId: 'base-live-2', targetName: 'PlayerAlly' }]);
      }}
      >Start</button>
      <button onClick={() => c.setPendingPrompts(prev => prev.filter(p => p.promptId !== 'base-live-1'))}>Drain</button>
    </div>
  );
  return render(
    <AreaEffectTargetModalBase {...baseProps} renderActions={renderActions} renderBody={() => null} />
  );
}

describe('AreaEffectTargetModalBase — live-consumer registration', () => {
  it('marks pending prompts live while mounted, drops settled ids on drain, keeps survivors, and strips on unmount', () => {
    const view = renderBase();

    // Idle queue: nothing marked.
    expect(hasLiveSaveListener('base-live-1')).toBe(false);

    fireEvent.click(view.getByRole('button', { name: 'Start' }));
    expect(hasLiveSaveListener('base-live-1')).toBe(true);
    expect(hasLiveSaveListener('base-live-2')).toBe(true);

    // Settle the first prompt the way the resolve override drains it.
    fireEvent.click(view.getByRole('button', { name: 'Drain' }));
    expect(hasLiveSaveListener('base-live-1')).toBe(false);
    expect(hasLiveSaveListener('base-live-2')).toBe(true);

    // Unmount (the reload face): survivors are stripped — a replayed prompt
    // answering on the fresh page sees no live consumer and the durable apply
    // side lands the outcome.
    view.unmount();
    expect(hasLiveSaveListener('base-live-2')).toBe(false);
  });
});
