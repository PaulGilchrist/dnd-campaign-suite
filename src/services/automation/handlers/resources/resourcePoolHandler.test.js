// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// resourcePoolHandler — generic resource-pool modal-opener lane (router maps
// automation.type 'resource_pool' here; index.js owns that registration).
//
// This file OWNS the handler's two branches over literal inputs:
// - automation.conversion 'spell_slot_to_moonlight_step' → moonlightStepResource
//   modal; anything else (missing / empty conversion) → default resourcePool modal.
// - payload contract: { name, description (defaults to '' when missing),
//   automation passed through unchanged }.
//
// Deterministic: pure handler behaviour, no timers, no DOM, no network.
import { describe, it, expect } from 'vitest';

import { handle } from './resourcePoolHandler.js';

describe('resourcePoolHandler.handle', () => {
  it('returns the full-shape default resourcePool modal', async () => {
    const action = {
      name: 'Resource Pool',
      description: 'A pool of resources',
      automation: { type: 'resource_pool' },
    };
    const result = await handle(action, {}, 'campaign', 'map');

    expect(result).toEqual({
      type: 'modal',
      modalName: 'resourcePool',
      payload: {
        name: 'Resource Pool',
        description: 'A pool of resources',
        automation: { type: 'resource_pool' },
      },
    });
  });

  it('defaults a missing description to the empty string', async () => {
    const result = await handle({ name: 'Pool' }, {}, 'campaign', 'map');

    expect(result).toEqual({
      type: 'modal',
      modalName: 'resourcePool',
      payload: { name: 'Pool', description: '', automation: undefined },
    });
  });

  it('opens the moonlightStepResource modal for the spell_slot_to_moonlight_step conversion', async () => {
    const action = {
      name: 'Moonlight Conversion',
      description: 'Convert spell slots to moonlight steps',
      automation: {
        type: 'resource_pool',
        conversion: 'spell_slot_to_moonlight_step',
        max: 20,
      },
    };
    const result = await handle(action, {}, 'campaign', 'map');

    expect(result).toEqual({
      type: 'modal',
      modalName: 'moonlightStepResource',
      payload: {
        name: 'Moonlight Conversion',
        description: 'Convert spell slots to moonlight steps',
        automation: {
          type: 'resource_pool',
          conversion: 'spell_slot_to_moonlight_step',
          max: 20,
        },
      },
    });
  });

  it('falls through to the default resourcePool modal for an empty conversion', async () => {
    const result = await handle(
      { name: 'Pool', automation: { type: 'resource_pool', conversion: '' } },
      {},
      'campaign',
      'map',
    );

    expect(result.modalName).toBe('resourcePool');
  });
});
