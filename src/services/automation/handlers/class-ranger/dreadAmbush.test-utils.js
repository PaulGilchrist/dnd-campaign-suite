export const campaignName = 'test-campaign';
export const playerName = 'RangerGirl';

export function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 5,
        ...overrides,
    };
}

export function makeAction(overrides = {}) {
    return {
        name: 'Dread Ambush',
        automation: {
            type: 'dread_ambush',
            damageExpression: '2d6',
            damageType: 'Psychic',
            uses_expression: '1',
            ...overrides.automation,
        },
        ...overrides,
    };
}

export function makeHitAttack(overrides = {}) {
    return {
        attackEvent: {
            // #803 rollType gate (ruling 2026-12-19 :1119): Dread Ambush is an
            // attack-only lane, so the canonical trigger fixture is an attack record.
            rollType: 'attack',
            attackerName: playerName,
            damageApplied: true,
            ...overrides.attackEvent,
        },
        targetName: 'Goblin',
        ...overrides,
    };
}

export function defaultCombatRound() {
    return 1;
}

export function defaultBeforeEach(imports) {
    const {
        getRuntimeValue,
        rollExpression,
        canRollExpression,
        getCurrentCombatRound,
        evaluateAutoExpression,
        findLastAttack,
        loadCombatSummary,
    } = imports;

    vi.clearAllMocks();
    rollExpression.mockReturnValue({ total: 7, rolls: [4, 3] });
    // The row-face resolver's canRoll gate (S47 face [a]) — the healthy face is
    // rollable; the unrollable-refusal test overrides this to false.
    canRollExpression.mockReturnValue(true);
    getCurrentCombatRound.mockReturnValue(defaultCombatRound());
    evaluateAutoExpression.mockReturnValue(2);
    findLastAttack.mockResolvedValue(makeHitAttack());
    loadCombatSummary.mockResolvedValue({});
    getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
        if (key === 'dreadAmbushUses') return 2;
        if (key === 'dreadAmbushUsedThisTurn') return undefined;
        if (key === 'characters') return [];
        return undefined;
    });
}
