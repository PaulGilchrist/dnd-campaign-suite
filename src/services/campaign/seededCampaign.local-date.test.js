// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:26:40
// localDateStamp — the quick-create YYYYMMDD default must be sourced from the
// LOCAL date, not the UTC ISO slice (2026-11-04 backlog: `Arena-20261105`
// offered at 19:01 EST on 2026-11-04).
import { describe, it, expect } from 'vitest';
import { localDateStamp } from './seededCampaign.js';

function withTz(tz, fn) {
  const realTz = process.env.TZ;
  process.env.TZ = tz;
  try {
    return fn();
  } finally {
    process.env.TZ = realTz;
  }
}

// One execution path, four directional cases: the old UTC-slice bug flips the
// date whichever way the offset leans, the agreeing-calendars case guards
// against a constant off-by-one-day, and single-digit month/day parts must
// zero-pad for the 8-digit stamp.
describe('localDateStamp', () => {
  it.each([
    [
      'UTC ahead — 19:30 EST Nov 4 is already 00:30Z Nov 5',
      'America/New_York', '2026-11-05T00:30:00Z', '20261104',
    ],
    [
      'UTC behind — 20:00Z Nov 4 is 05:00 JST Nov 5',
      'Asia/Tokyo', '2026-11-04T20:00:00Z', '20261105',
    ],
    [
      'calendars agree — noon UTC stays the same local day',
      'America/New_York', '2026-11-04T12:00:00Z', '20261104',
    ],
    [
      'zero-pads single-digit month and day parts',
      'UTC', '2027-01-05T12:00:00Z', '20270105',
    ],
  ])('%s', (_label, tz, iso, expected) => {
    withTz(tz, () => {
      expect(localDateStamp(new Date(iso))).toBe(expected);
    });
  });
});