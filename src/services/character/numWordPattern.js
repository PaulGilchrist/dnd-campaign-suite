/**
 * Shared count-word regex pattern for 2024 feat/benefit prose parsing —
 * the "three different Artisan's Tools of your choice" count-token family.
 *
 * SINGLE SOURCE (W16(a) ruling, 2026-12-18 — test-maintain-gated.md SESSION
 * 25): featBuffService.js and toolValidation.js parse the same count-word
 * vocabulary, so the pattern lives here ONCE and each consumer builds its
 * own RegExp from it. No per-file copies, no variants — one canonical shape.
 *
 * The leading lookbehind keeps the count token at a word start — embedded
 * matches are rejected ('twenty-one different …' must not match the 'one'
 * inside the compound; fleet boundary idiom per dressCapabilities.js:31,
 * extended with '-' because hyphens join count words into compounds). The
 * digit alternatives (1-10) are part of the vocabulary; each consumer
 * resolves them through its own digit keys/coercion.
 */
export const NUM_WORD_PATTERN = '(?<![A-Za-z0-9-])(?:one|two|three|four|five|six|seven|eight|nine|ten|1|2|3|4|5|6|7|8|9|10)';