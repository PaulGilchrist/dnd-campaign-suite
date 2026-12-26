// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 — MA-0673 OWNER truth-table: Elemental Cataclysm
// "Cataclysmic Event" structured rays[] → eye-rays picker seam (no pooled
// 13d6 VAR shell). Locks ONLY this lane's MA-0673 branches: buildEyeRayAction's
// aoe route (buildCataclysmEventAction), eyeRaySaveSpellInfo's spellInfo gate
// (consumer: MonsterCardModal.jsx executeBlockSaveRoll lane), the popup events
// chooser (buildEyeRayPickerPopup) and the ability_use/advisory log legs.
// Shared-seam owners, cited not re-tested: parseEyeRays validation, the picker
// die=len / reroll-if-used / exhaust truth table, and the single-target
// synthesis + single-target ability_use damage leg —
// MonsterCardHelpers.eye-rays.test.js; single-target byte-inert synthesis —
// MonsterCardHelpers.gazer-eye-rays.test.js; secondary-dice transport reader —
// MonsterCardModal.ma0962-half-dragon-claw-secondary.test.js; burning te
// registry row — targetEffectDefinitions.test.js. Full-byte popup/log strings
// are intentional MA-0673 template pins (#498); disk fixtures cited by name
// (#387). No timers.
import { describe, it, expect } from 'vitest';
import { parseEyeRays, buildEyeRayAction, eyeRaySaveSpellInfo, buildEyeRayPickerPopup, buildEyeRayAbilityUseLog, buildEyeRayAdvisoryLog } from './MonsterCardHelpers.js';
import { breathAoeShape, buildSecondaryDamageTransport } from './MonsterCardModal.jsx';
import monsters from '../../../public/data/monsters.json';

const list = Array.isArray(monsters) ? monsters : monsters.monsters;
const row = list.find(m => m.name === 'Elemental Cataclysm').actions.find(a => a.name === 'Cataclysmic Event');
const beholderRow = list.find(m => m.name === 'Beholder').actions.find(a => a.name === 'Eye Rays');
const rays = parseEyeRays(row);
const byKey = Object.fromEntries(rays.map(r => [r.key, r]));
const fear = beholderRow.rays.find(r => r.key === 'fear');

describe('MA-0673 disk fixture — Cataclysmic Event rays[] (monsters.json)', () => {
  it('four AoE events, DC 23 row, one single save leg each — no pooled VAR shell', () => {
    expect(rays.map(r => r.key)).toEqual(['clinging_flames', 'freezing_waves', 'raging_storm', 'swallowing_earth']);
    expect(rays.every(r => r.aoe === true)).toBe(true);
    expect(row.save_dc).toBe(23);
    expect(row.save_type).toBeUndefined();
    expect(row.damage_dice_primary).toBeUndefined();
    // RAW per-event damage map, byte-on-disk (parser comma-rejection owned by eye-rays.test.js).
    expect(rays.map(r => [r.damage_dice, r.damage_type, r.damage_dice_secondary ?? null, r.damage_type_secondary ?? null, r.save_ability, r.dc_success])).toEqual([
      ['13d6', 'Fire', null, null, 'Dexterity', 'half'],
      ['5d8', 'Bludgeoning', '5d8', 'Cold', 'Strength', 'half'],
      ['4d8', 'Lightning', '4d8', 'Thunder', 'Dexterity', 'half'],
      ['4d8', 'Bludgeoning', '4d8', 'Acid', 'Strength', 'half'],
    ]);
    expect(rays.map(r => r.conditions)).toEqual([[], ['prone'], [], ['prone', 'restrained']]);
  });
});

describe('MA-0673 buildEyeRayAction aoe branch (buildCataclysmEventAction)', () => {
  it('freezing_waves: event-named row, shape note, both pools, speed_zero rider, row DC stamped onto both legs', () => {
    const act = buildEyeRayAction(row, byKey.freezing_waves);
    expect(act.name).toBe('Freezing Waves (Cataclysmic Event)');
    expect(act.save_type).toBe('Strength');
    expect(act.dc_success).toBe('half');
    expect(act.save_dc).toBe(23);
    expect(act.description).toBe('90-foot Cone');
    expect(act.save_effect).toMatch(/Speed is 0/);
    expect(act.damage_dice_primary).toBe('5d8');
    expect(act.damage_type_primary).toBe('Bludgeoning');
    expect(act.damage_dice_secondary).toBe('5d8');
    expect(act.damage_type_secondary).toBe('Cold');
    expect(act.eyeRay.save_dc).toBe(23);
    // Both pools reach the save leg (transport reader owner: ma0962 test).
    expect(buildSecondaryDamageTransport(act)).toMatchObject({ autoDamageSecondaryFormula: '5d8', autoDamageSecondaryDamageType: 'Cold' });
  });

  // F25 census 2026-12-21 (no-fallbacks law): the retired `?? 16` backstops on
  // buildCataclysmEventAction were FABRICATIONS — this row authors DC 23, and
  // every other eye-ray monster authors its own statblock DC (12-22). A row
  // missing save_dc passes through UNDEFINED; the downstream grant lane
  // (beholderEyeRayService) refuses it LOUDLY — never a guessed save difficulty.
  // (Single-target branch twin: eye-rays.test.js F25 flip.)
  it('F25 flip: a row without save_dc passes through UNDEFINED — no fabricated DC 16 (AoE leg)', () => {
    const noDcRow = { ...row };
    delete noDcRow.save_dc;
    const act = buildEyeRayAction(noDcRow, byKey.freezing_waves);
    expect(act.save_dc).toBeUndefined();
    expect(act.eyeRay.save_dc).toBeUndefined();
  });

  it('clinging_flames null side: shape note carried, no save_effect, no secondary keys, transport inert', () => {
    const act = buildEyeRayAction(row, byKey.clinging_flames);
    expect(act.name).toBe('Clinging Flames (Cataclysmic Event)');
    expect(act.description).toBe('60-foot-radius Sphere centered on a point the cataclysm can see within 150 feet');
    expect(act.save_effect).toBeNull();
    expect(act.damage_dice_secondary).toBeUndefined();
    expect(act.damage_type_secondary).toBeUndefined();
    expect(buildSecondaryDamageTransport(act).autoDamageSecondaryFormula).toBeNull();
  });
});

describe('MA-0673 spellInfo gate + per-event coverage shapes (MonsterCardModal executeBlockSaveRoll lane)', () => {
  it('AoE rays carry spellInfo null so breathAoeShape parses each event shape; single-target keeps its spellInfo leg', () => {
    // Swallowing Earth RAW Cube renders as the largest supported Radius (90 ft)
    // — the MA-0673 accepted cube→radius residual (breathAoeShape in MonsterCardModal.jsx).
    const shapes = {
      clinging_flames: { shape: 'Radius', feet: 60, rangeGateFt: null },
      freezing_waves: { shape: 'Cone', feet: 90, rangeGateFt: 90 },
      raging_storm: { shape: 'Radius', feet: 60, rangeGateFt: null },
      swallowing_earth: { shape: 'Radius', feet: 90, rangeGateFt: null },
    };
    for (const ev of rays) {
      const spellInfo = eyeRaySaveSpellInfo(ev);
      expect(spellInfo).toBeNull();
      expect(breathAoeShape(buildEyeRayAction(row, ev), spellInfo)).toEqual(shapes[ev.key]);
    }
    expect(byKey.swallowing_earth.shape_note).toMatch(/Cube/);
    // Ternary's false side: single-target rays keep damage-type spellInfo → picker stays closed.
    expect(eyeRaySaveSpellInfo(fear)).toMatchObject({ damageType: fear.damage_type, dcSuccess: fear.dc_success });
    expect(breathAoeShape(buildEyeRayAction(beholderRow, fear), eyeRaySaveSpellInfo(fear))).toBeNull();
  });
});

describe('MA-0673 presentation templates', () => {
  it('popup lists the four-event chooser with picked marker (beholder popup byte-identical without events)', () => {
    const html = buildEyeRayPickerPopup({ monsterName: 'Elemental Cataclysm', ray: byKey.freezing_waves, roll: 2, targetName: 'each creature in the area', die: 4, dc: 23, events: rays });
    expect(html).toContain('at each creature in the area');
    expect(html).toContain('Eye Rays d4');
    for (const ev of rays) expect(html).toContain(ev.name);
    expect(html).toContain('mc-eye-ray-picked-event">Freezing Waves');
    expect(html).toContain('5d8 Bludgeoning + 5d8 Cold');
    expect(html).toContain('90-foot Cone');
    expect(buildEyeRayPickerPopup({ monsterName: 'Beholder', ray: fear, roll: 3, targetName: 'Grommak', die: 10, dc: 16 })).not.toContain('mc-eye-ray-chooser');
  });

  it('ability_use logs both pools + coverage (AoE); advisory records the RAW rider', () => {
    expect(buildEyeRayAbilityUseLog({ monsterName: 'Elemental Cataclysm', ray: byKey.freezing_waves, targetName: 'each creature in the area', dc: 23 }).description).toBe(
      'Elemental Cataclysm fires Freezing Waves from Eye Rays at each creature in the area in 90-foot Cone — DC 23 Strength save, 5d8 Bludgeoning + 5d8 Cold damage (half on a successful save).');
    const advisory = buildEyeRayAdvisoryLog({ monsterName: 'Elemental Cataclysm', ray: byKey.clinging_flames, actionName: 'Cataclysmic Event' });
    expect(advisory.automationType).toBe('eye_ray_advisory');
    expect(advisory.description).toContain('starts burning on Failure OR Success');
  });
});