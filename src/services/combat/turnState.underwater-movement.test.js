// Lane: underwater-encounters rule A (owner 2026-12-31) — the movement-budget
// ceiling's UNDERWATER mode. resolveSwimSpeedFeet reads a mover's swim speed
// (explicit row → character sheet → bestiary by name/index); resolveMoveCeilingFeet
// bills a swimmer its swim speed and a NON-swimmer HALF walk while in water,
// with the boat exception restoring the normal read. Book-consistent: a creature
// without a swim speed still moves underwater, at half its walking speed.
// Zero mocks; pure functions.
import { describe, it, expect } from 'vitest';
import { resolveSwimSpeedFeet, resolveMoveCeilingFeet } from './turnState.js';

const MONSTERS = [
    { name: 'Giant Squid', index: 'giant-squid', speed: { walk: '10 ft.', swim: '40 ft.' } },
    { name: 'Cyclops', index: 'cyclops', speed: { walk: '30 ft.' } },
];

describe('resolveSwimSpeedFeet', () => {
    it('reads a bestiary swim mode ("40 ft.") by name', () => {
        expect(resolveSwimSpeedFeet({ name: 'Giant Squid' }, [], MONSTERS)).toBe(40);
    });

    it('returns null for a creature that authors no swim mode', () => {
        expect(resolveSwimSpeedFeet({ name: 'Cyclops' }, [], MONSTERS)).toBeNull();
    });

    it('prefers an explicit feet field on the mover row', () => {
        expect(resolveSwimSpeedFeet({ name: 'Cyclops', swimSpeedFeet: 20 }, [], MONSTERS)).toBe(20);
    });

    it('reads a character swim speed by name (sheet precedes bestiary)', () => {
        const chars = [{ name: 'Hero', speed: { swim: '30 ft.' } }];
        expect(resolveSwimSpeedFeet({ name: 'Hero' }, chars, [])).toBe(30);
    });

    it('returns null when nothing authors a swim speed', () => {
        expect(resolveSwimSpeedFeet({ name: 'Nobody' }, [], [])).toBeNull();
    });
});

describe('resolveMoveCeilingFeet — underwater mode (rule A)', () => {
    it('in water WITH a swim speed bills the swim speed', () => {
        expect(resolveMoveCeilingFeet({ name: 'Giant Squid' }, [], { inWater: true }, MONSTERS)).toBe(40);
    });

    it('in water WITHOUT a swim speed bills HALF walk (book-consistent)', () => {
        expect(resolveMoveCeilingFeet({ name: 'Cyclops', speedFeet: 30 }, [], { inWater: true }, MONSTERS)).toBe(15);
    });

    it('on a boat restores the normal walk read (boat exception)', () => {
        expect(resolveMoveCeilingFeet({ name: 'Cyclops', speedFeet: 30 }, [], { inWater: true, onBoat: true }, MONSTERS)).toBe(30);
    });

    it('not in water bills walk unchanged (grounded regression)', () => {
        expect(resolveMoveCeilingFeet({ name: 'Cyclops', speedFeet: 30 }, [], {}, MONSTERS)).toBe(30);
    });

    it('airborne still bills fly speed (Phase 6 regression)', () => {
        expect(resolveMoveCeilingFeet({ name: 'Hero', altitudeFt: 10, flySpeed: 50, speedFeet: 30 }, [], {})).toBe(50);
    });
});