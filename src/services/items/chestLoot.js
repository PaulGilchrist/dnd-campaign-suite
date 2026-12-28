/**
 * Chest loot — the canonical shape of a chest-type placedItem's structured
 * contents, and the award plan the ChestLootControls dock lane consumes
 * (story-campaign-commands Workstream 3).
 *
 * CANONICAL SHAPE (the `loot` key's ABSENCE is the empty chest — there is no
 * second "empty" shape, the poiStory absence-is-unbound law):
 *
 *   loot: {
 *     items:    [ { name: <non-empty string>,
 *                   quantity: <positive whole number>,
 *                   description: <string> } ],
 *     currency: { pp, gp, sp, cp }        // non-negative whole numbers
 *   }
 *
 * Why no server schema: placedItems ride the map save/PUT lanes VERBATIM
 * (useMapLoader's jsonSafeEntry strips only undefined-valued keys; the server
 * stores `doc.placedItems` as-is and the map edit lane is already GM-gated —
 * the notes/imagePath/emoji precedent). Validation therefore lives at the two
 * seams that actually produce or spend the field: the authoring editor commits
 * only normalized loot, and the award lane refuses malformed loot LOUDLY with
 * zero writes (no-fallback law — a bad row is a named error, never a silent
 * drop or a fabricated default).
 *
 * The award itself reuses the party-inventory lanes verbatim
 * (inventoryService.applyItemIntent per item row — the server generates row
 * ids — and adjustCurrency for the coin delta), mirroring the Initiative loot
 * panel's ownership split: the `loot` log row owns the item lines, the
 * `inventory_transfer` row owns the currency deposit.
 */

export const CHEST_LOOT_CURRENCY_KEYS = ['pp', 'gp', 'sp', 'cp'];

// The canonical empty contents — one known value, used as the editor's initial
// draft and the post-award reset (never as a repair for a malformed row).
export function emptyChestLoot() {
    return { items: [], currency: { pp: 0, gp: 0, sp: 0, cp: 0 } };
}

const isWholeNumber = (v) => Number.isInteger(v);

// One currency block: absent key = 0 coins (the canonical zero, a known value
// — not a fallback); present keys must be non-negative whole numbers.
function normalizeCurrency(raw) {
    const currency = { pp: 0, gp: 0, sp: 0, cp: 0 };
    if (raw === undefined || raw === null) return currency;
    if (typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('chest loot "currency" must be an object with pp/gp/sp/cp counts');
    }
    for (const key of CHEST_LOOT_CURRENCY_KEYS) {
        const value = raw[key];
        if (value === undefined || value === null) continue;
        const amount = typeof value === 'string' ? Number(value) : value;
        if (!isWholeNumber(amount) || amount < 0) {
            throw new Error(`chest loot currency "${key}" must be a non-negative whole number (got ${JSON.stringify(value)})`);
        }
        currency[key] = amount;
    }
    return currency;
}

// One item row: name is required and non-empty; quantity defaults to 1 (a row
// IS one item unless it says otherwise — the known rules value, not a repair);
// description defaults to ''. Unknown keys are ignored (the row is an open
// record); malformed KNOWN fields throw with the row number named.
function normalizeItemRow(raw, index) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        throw new Error(`chest loot item ${index + 1} must be an object {name, quantity, description}`);
    }
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (name === '') {
        throw new Error(`chest loot item ${index + 1} needs a non-empty name`);
    }
    let quantity = 1;
    if (raw.quantity !== undefined && raw.quantity !== null) {
        const parsed = typeof raw.quantity === 'string' ? Number(raw.quantity) : raw.quantity;
        if (!isWholeNumber(parsed) || parsed < 1) {
            throw new Error(`chest loot item ${index + 1} ("${name}") quantity must be a whole number >= 1 (got ${JSON.stringify(raw.quantity)})`);
        }
        quantity = parsed;
    }
    const description = typeof raw.description === 'string' ? raw.description : '';
    return { name, quantity, description };
}

/**
 * Strict normalizer. Returns the canonical `{items, currency}` object, or
 * null when `raw` is absent/undefined/null (absence IS the empty chest —
 * not an error). Throws a named Error on any malformed known field.
 */
export function normalizeChestLoot(raw) {
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error(`chest loot must be an object {items, currency} (got ${typeof raw === 'string' ? JSON.stringify(raw) : typeof raw})`);
    }
    let items = [];
    if (raw.items !== undefined && raw.items !== null) {
        if (!Array.isArray(raw.items)) {
            throw new Error('chest loot "items" must be a list');
        }
        items = raw.items.map((row, i) => normalizeItemRow(row, i));
    }
    return { items, currency: normalizeCurrency(raw.currency) };
}

// True when the (normalized) contents hold nothing awardable. Null loot is
// empty by definition; a malformed row is NOT this function's call — callers
// normalize first and let the throw speak.
export function isChestLootEmpty(loot) {
    if (!loot) return true;
    if (loot.items.length > 0) return false;
    return CHEST_LOOT_CURRENCY_KEYS.every((key) => (loot.currency?.[key] ?? 0) === 0);
}

// The log-line copy for one item row (the loot row's lootItems entries):
// "Longsword +1", "2× Potion of Healing — restores 2d4+2 hp".
function itemLogLine({ name, quantity, description }) {
    const qty = quantity > 1 ? `${quantity}× ` : '';
    const desc = description ? ` — ${description}` : '';
    return `${qty}${name}${desc}`;
}

// The currency deposit copy for the inventory_transfer audit row (mirrors the
// Initiative lane's "Loot currency deposited…" message, chest-labelled).
function currencyLogLine(currency) {
    const parts = CHEST_LOOT_CURRENCY_KEYS
        .filter((key) => currency[key] > 0)
        .map((key) => `${currency[key]} ${key}`);
    return `Chest loot deposited to party inventory: ${parts.join(', ')}`;
}

/**
 * The award plan for a normalized (or normalizable) loot object.
 * Returns `{ itemIntents, currency, itemLogLines, currencyLogLine }`:
 *   - itemIntents: one `{action:'add', item:{name, quantity, description}}`
 *     per row, in order — the applyItemIntent contract (the server mints row
 *     ids; the client never fabricates one).
 *   - currency: the adjustCurrency delta, or null when nothing to deposit.
 *   - itemLogLines / currencyLogLine: the audit-row copy (currencyLogLine is
 *     null when there is no coin).
 * Throws (loudly, zero writes) on malformed loot or an empty chest — the
 * caller's disabled-button guard is UX; this is the law.
 */
export function buildChestAwardPlan(rawLoot) {
    const loot = normalizeChestLoot(rawLoot);
    if (isChestLootEmpty(loot)) {
        throw new Error('this chest is empty — author its contents before awarding');
    }
    const hasCoin = CHEST_LOOT_CURRENCY_KEYS.some((key) => loot.currency[key] > 0);
    return {
        itemIntents: loot.items.map((row) => ({
            action: 'add',
            item: { name: row.name, quantity: row.quantity, description: row.description },
        })),
        currency: hasCoin ? { ...loot.currency } : null,
        itemLogLines: loot.items.map(itemLogLine),
        currencyLogLine: hasCoin ? currencyLogLine(loot.currency) : null,
    };
}
