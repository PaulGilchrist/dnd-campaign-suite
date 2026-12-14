// ── Shared fixtures for automationInfoBuilder tests ──────────────────

// ── Shared test data ─────────────────────────────────────────────────

export const BASE_STATS = {
    level: 5,
    proficiency: 3,
    abilities: [
        { name: 'Strength', bonus: 4 },
        { name: 'Dexterity', bonus: 2 },
        { name: 'Constitution', bonus: 3 },
        { name: 'Intelligence', bonus: 1 },
        { name: 'Wisdom', bonus: 5 },
        { name: 'Charisma', bonus: 2 },
    ],
}

export function makeFeature(automation, name = 'Test Feature') {
    return { name, automation }
}
