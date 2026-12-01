// Canonical-home contract tests for writeTargetEffectsBucket — the ONE shared
// writer for the campaign `targetEffects` bucket (backlog 2026-12-01 run H,
// owner ruling 2026-12-01). Pins the drain-to-evict law: non-empty rows →
// whole-bucket POST via setRuntimeValue (skipSync forwarded); empty/absent
// rows → deleteRuntimeKey eviction, NEVER an `[]` POST. Mirrors the
// setSavePromptBucket pinning convention in savePrompt.drop-pending.test.js.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

import { setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { writeTargetEffectsBucket } from './targetEffectsBucket.js';

const CAMPAIGN = 'test-campaign';

describe('writeTargetEffectsBucket — campaign targetEffects bucket writer', () => {
    beforeEach(() => vi.clearAllMocks());

    it('POSTs the whole bucket via setRuntimeValue when rows survive', () => {
        const rows = [{ target: 'Orc', effect: 'prone', source: 'Hero' }];
        writeTargetEffectsBucket(rows, CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        // Plain synced lane: byte-identical 4-arg POST (no skipSync dust).
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', rows, CAMPAIGN);
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
    });

    it('forwards the skipSync flag verbatim on the POST lane', () => {
        const rows = [{ target: 'Orc', effect: 'prone', source: 'Hero' }];
        writeTargetEffectsBucket(rows, CAMPAIGN, true);
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', rows, CAMPAIGN, true);
    });

    it('evicts the key via deleteRuntimeKey when the last row drains', () => {
        writeTargetEffectsBucket([], CAMPAIGN);
        expect(deleteRuntimeKey).toHaveBeenCalledTimes(1);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('evicts (never POSTs) when rows are absent', () => {
        writeTargetEffectsBucket(null, CAMPAIGN);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});
