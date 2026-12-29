// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:23:35
// Regression pin for bug-character-delete-sanitizer-mismatch (live-reproved
// 2026-10-28): UI Delete of "QA RunV Wizard" fired
// DELETE /api/campaigns/test-campaign/qa-runv-wizard.json → 404 because the
// delete lane guessed `toLowerCase().replace(/\s+/g,'-')` while create wrote
// `QA_RunV_Wizard.json` ('_'-sanitized, case-preserved). This file pins ONLY
// the hook wiring: handleDeleteCharacter must send the file name the shared
// characterFileName recipe produces. The recipe's per-shape outputs and the
// server-mirror equivalence live in services/campaign/characterFileName.test.js;
// the roster/active-selection delete behavior lives in useCharacterManagement.test.js.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteCharacter } from '../../services/campaign/campaignService.js';
import useCharacterManagement from './useCharacterManagement.js';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

vi.mock('../../services/campaign/campaignService.js', () => ({
  deleteCharacter: vi.fn().mockResolvedValue(undefined),
}));

describe('useCharacterManagement delete filename (create === delete recipe)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('deletes the bug-fixture name at the create-lane path, exactly once', async () => {
    const { result } = renderHook(() => useCharacterManagement('test-campaign'));

    await act(async () => {
      await result.current.handleDeleteCharacter('QA RunV Wizard');
    });

    // Exactly ONE DELETE at the true server-written path — times(1) also
    // proves the old guess (lower-cased + dashed 'qa-runv-wizard.json')
    // was never sent alongside or instead of it.
    expect(deleteCharacter).toHaveBeenCalledTimes(1);
    expect(deleteCharacter).toHaveBeenCalledWith('test-campaign', 'QA_RunV_Wizard.json');
  });

  it('throws without a campaign and never calls the API', async () => {
    const { result } = renderHook(() => useCharacterManagement(undefined));

    // Rejection captured INSIDE act (the delete-error sibling's pattern:
    // expect().rejects wrapped around act swallows the flush).
    let thrown;
    await act(async () => {
      try {
        await result.current.handleDeleteCharacter('QA RunV Wizard');
      } catch (err) {
        thrown = err;
      }
    });
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown.message).toBe('No campaign selected');
    expect(deleteCharacter).not.toHaveBeenCalled();
  });
});
