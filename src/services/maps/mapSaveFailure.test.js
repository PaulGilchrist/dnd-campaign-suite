// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:35:06
// Pins for the ONE shared fail-fast decision both map-doc loaders consult
// (components/map/hooks/useMapLoader.js + hex twin). A deterministic 4xx
// refusal (server-validator copy naming rejected fields) must fail fast and
// surface verbatim; everything transient keeps the ladder + generic copy
// (saveErrorCopy doctrine: raw transport strings never render).
import { describe, it, expect } from 'vitest';
import { isDeterministicSaveRejection, mapSaveFailureCopy } from './mapSaveFailure.js';
import { SAVE_FAILED_COPY } from '../ui/saveErrorCopy.js';

const refusal = (status) =>
    Object.assign(new Error('Map save rejected: unknown map field(s): bogusField'), { status });

describe('mapSaveFailure — shared 4xx fail-fast decision', () => {
    it('every 4xx status is a deterministic rejection; 3xx, 5xx and status-less transport rejects are not', () => {
        expect(isDeterministicSaveRejection(refusal(400))).toBe(true);
        expect(isDeterministicSaveRejection(refusal(403))).toBe(true);
        expect(isDeterministicSaveRejection(refusal(499))).toBe(true);
        // Boundary guards: one below the 4xx floor and one above its ceiling.
        expect(isDeterministicSaveRejection(refusal(399))).toBe(false);
        expect(isDeterministicSaveRejection(refusal(500))).toBe(false);
        expect(isDeterministicSaveRejection(new TypeError('Failed to fetch'))).toBe(false);
        expect(isDeterministicSaveRejection(undefined)).toBe(false);
    });

    it('a 4xx strip names the server refusal; transient legs keep the generic copy', () => {
        expect(mapSaveFailureCopy(refusal(400)))
            .toBe('Map save rejected: unknown map field(s): bogusField');
        expect(mapSaveFailureCopy(refusal(500))).toBe(SAVE_FAILED_COPY);
        expect(mapSaveFailureCopy(new TypeError('Failed to fetch'))).toBe(SAVE_FAILED_COPY);
        // A status-carrying error with no message still never renders blank.
        expect(mapSaveFailureCopy(Object.assign(new Error(''), { status: 403 })))
            .toBe(SAVE_FAILED_COPY);
    });
});
