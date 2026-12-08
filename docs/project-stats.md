# Project Statistics

> Auto-generated on Tue, Dec 08, 2026 (UTC) — deterministic project-stats scan.

## Summary

| Metric | Production | Test | Total |
|---|---|---|---|
| Source files | 1,565 | 3,842 | 5,407 |
| Source lines | 294,990 | 893,872 | 1,188,862 |

| Test-to-code ratio | Value |
|---|---|
| Test files / production files | 245.5% |
| Test lines / production lines | 303.0% |

## Language Breakdown

Code files only (JSON excluded). `.jsx`/`.tsx` grouped into their parent language.

| Language | Files | Lines |
|---|---|---|
| JavaScript | 5,407 | 1,188,862 |
| **Total** | **5,407** | **1,188,862** |

## JSON

| Category | Files | Lines |
|---|---|---|
| Config JSON (all .json except public/data) | 10 | 62,371 |
| Data JSON (public/data/**) | 36 | 177,887 |

Data JSON: **36** files, avg **4,941** lines/file, median **400** lines/file.

### Data JSON size distribution

| Bucket (lines/file) | Files |
|---|---|
| <20 | 6 |
| 20-100 | 7 |
| 100-500 | 6 |
| 500+ | 17 |

### Data JSON by subfolder under `public/data`

| Subfolder | Files | Lines |
|---|---|---|
| public/data/ | 24 | 126,961 |
| public/data/2024 | 8 | 33,523 |
| public/data/world-maps | 3 | 16,909 |
| public/data/homebrew | 1 | 494 |

## File Size Distribution (src/ production code)

Non-test source files under `src/`: **1,488** files, avg **188** lines/file, median **108** lines/file.

| Bucket (lines/file) | Files |
|---|---|
| <50 | 343 |
| 50-200 | 727 |
| 200-500 | 303 |
| 500+ | 115 |

## Largest Production Files (Top 10)

From `src/` and subfolders, excluding JSON and test files.

| # | File | Lines |
|---|---|---|
| 1 | `src/components/encounter/MonsterCardHelpers.js` | 3,532 |
| 2 | `src/components/encounter/MonsterCardModal.jsx` | 3,419 |
| 3 | `src/components/char-sheet/modals/shared/SaveAttackAoeModal.jsx` | 2,315 |
| 4 | `src/hooks/combat/saveProcessing.js` | 1,936 |
| 5 | `src/services/combat/conditions/targetEffectDefinitions.js` | 1,667 |
| 6 | `src/components/party-inventory/PartyInventory.jsx` | 1,565 |
| 7 | `src/App.jsx` | 1,556 |
| 8 | `src/services/rules/combat/applyDamage.js` | 1,418 |
| 9 | `src/services/rules/spells/spellPreparationService.js` | 1,368 |
| 10 | `src/components/initiative/Initiative.jsx` | 1,364 |

## Largest Test Files (Top 10)

All test source files (repo-wide), excluding JSON.

| # | File | Lines |
|---|---|---|
| 1 | `server/routes/log.test.js` | 1,382 |
| 2 | `server/routes/maps.test.js` | 1,377 |
| 3 | `server/utils/changeData.test.js` | 1,349 |
| 4 | `server/routes/notes.test.js` | 1,278 |
| 5 | `server/routes/spell-overlay.test.js` | 1,257 |
| 6 | `src/services/combat/automation/automationInfoBuilder/core-handlers.test.js` | 1,157 |
| 7 | `src/services/automation/handlers/spells/summonSpiritHandler.test.js` | 1,087 |
| 8 | `src/components/char-sheet/CharSheet.handlers4.test.jsx` | 1,038 |
| 9 | `src/services/automation/handlers/class-ranger/primalCompanionHandler.test.js` | 1,015 |
| 10 | `src/services/automation/handlers/reactions/reactionDamageHandler.test.js` | 1,012 |

## Largest Data JSON Files (Top 10)

| # | File | Lines |
|---|---|---|
| 1 | `public/data/monsters.json` | 75,533 |
| 2 | `public/data/world-maps/faerun-overview.json` | 16,761 |
| 3 | `public/data/2024/spells.json` | 14,960 |
| 4 | `public/data/classes.json` | 13,946 |
| 5 | `public/data/2024/classes.json` | 13,603 |
| 6 | `public/data/spells.json` | 11,167 |
| 7 | `public/data/magic-items.json` | 8,799 |
| 8 | `public/data/equipment.json` | 5,101 |
| 9 | `public/data/2024/feats.json` | 3,554 |
| 10 | `public/data/settlement-names.json` | 3,382 |

## Code Health

| Signal | Count |
|---|---|
| TODO | 0 |
| FIXME | 3 |
| HACK | 3 |

Comment density: **146,405** comment lines / **1,042,457** code lines = **0.140** (comment:code, using // and # line markers).

Total dependencies (package.json): **32** (13 runtime + 19 dev).

## Git Churn (last 90 days)

Most-frequently-modified files, excluding generated/binary/runtime dirs (includes `public/data`).

| # | File | Commits |
|---|---|---|
| 1 | `docs/test-setup-playbook.md` | 1,922 |
| 2 | `docs/app-exploration.md` | 1,245 |
| 3 | `docs/monster-actions-manifest.json` | 779 |
| 4 | `public/data/monsters.json` | 661 |
| 5 | `docs/test-monster-registry.json` | 348 |
| 6 | `docs/test-character-registry.json` | 321 |
| 7 | `docs/automations-manifest.json` | 198 |
| 8 | `src/components/encounter/MonsterCardModal.jsx` | 137 |
| 9 | `src/App.jsx` | 97 |
| 10 | `src/components/encounter/MonsterCardHelpers.js` | 95 |

## Methodology & Notes

- Source file types counted: `.js .jsx .ts .tsx .py .go .rs .java .c .h .cpp .hpp .swift .rb .php .sh .yaml .yml`. JSON is tracked separately.
- Test file = path under `/test/ /tests/ /__tests__/ /spec/` or filename matching `*.test.* *.spec.* *_test.* test_*.*`.
- `Data JSON` = `public/data/**`; `Config JSON` = every other `.json`.
- Excluded dirs: built-in generated/vendored/binary dirs plus `public/campaigns, .playwright-mcp, playwright-report` from `--exclude`.
- File size distribution & largest production files are scoped to `src/`.
