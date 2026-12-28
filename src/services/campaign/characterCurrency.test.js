// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:05:27
// Shared purse rule (improve sheet-purse-read-face): ONE client-side mirror of the
// server's characterCurrency() (server/routes/inventory.js — canonical for writes),
// imported by the From Players pane and the sheet's read-only Purse row so a display
// never shows coin a transfer lane could not move. The component-level read faces are
// pinned by PartyInventory.player-currency.test.jsx and CharInventory.purse.test.jsx;
// this file pins ONLY the resolution rule itself.
import { describe, it, expect } from 'vitest';
import { characterCurrency } from './characterCurrency.js';

const EMPTY = { pp: 0, gp: 0, sp: 0, cp: 0 };

describe('characterCurrency (shared purse rule)', () => {
  it('resolves the { pp, gp, sp, cp } block when present, winning over gold', () => {
    expect(characterCurrency({
      inventory: { gold: 10, currency: { pp: 1, gp: 2, sp: 3, cp: 4 } },
    })).toEqual({ pp: 1, gp: 2, sp: 3, cp: 4 });
  });

  it('sanitizes each block coin: missing, negative and non-numeric read 0; fractional floors', () => {
    expect(characterCurrency({ inventory: { gold: 99, currency: { gp: -5, sp: 'x', cp: 2.9 } } }))
      .toEqual({ pp: 0, gp: 0, sp: 0, cp: 2 });
  });

  it('counts positive inventory.gold as gp (floored) when no usable currency block exists', () => {
    expect(characterCurrency({ inventory: { gold: 10 } })).toEqual({ pp: 0, gp: 10, sp: 0, cp: 0 });
    expect(characterCurrency({ inventory: { gold: 10.7 } })).toEqual({ pp: 0, gp: 10, sp: 0, cp: 0 });
    // A null block is NOT "present" (truthiness check, mirroring the server) — gold still counts.
    expect(characterCurrency({ inventory: { gold: 10, currency: null } })).toEqual({ pp: 0, gp: 10, sp: 0, cp: 0 });
    expect(characterCurrency({ inventory: { gold: 0 } })).toEqual(EMPTY);
    expect(characterCurrency({ inventory: { gold: -3 } })).toEqual(EMPTY);
  });

  it('tolerates characters with no inventory at all', () => {
    expect(characterCurrency({})).toEqual(EMPTY);
  });
});