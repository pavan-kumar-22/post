import { combine, materialsFor } from './materials.js';
import type { MaterialBasis, MaterialRule } from './materials.js';

const rule = (
  basis: MaterialBasis,
  value: number,
  extra: Partial<MaterialRule> = {},
): MaterialRule => ({
  name: basis,
  unit: 'nos',
  basis,
  value,
  wastagePct: 0,
  unitCostPaise: 100,
  ...extra,
});

const quantities = (rules: MaterialRule[], job: object) =>
  materialsFor(rules, { qty: 1, units: 0, ...job }).map((item) => item.qty);

describe('material list from feet', () => {
  it('counts sheets, purlin feet and screws for a 20 x 12 ft roof', () => {
    const roof = [
      rule('SHEETS', 3.5, { value2: 12 }),
      rule('ROWS', 4),
      rule('PER_UNIT', 0.5),
    ];
    // 6 sheets across, 1 deep; 4 rows of 20 ft; half a screw per sq ft.
    expect(quantities(roof, { lengthFt: 20, widthFt: 12, units: 240 })).toEqual(
      [6, 80, 120],
    );
  });

  it('counts posts, cement and wire for 100 ft of fencing', () => {
    const fence = [
      rule('POSTS', 8),
      rule('POSTS', 8, { value2: 0.5 }),
      rule('PER_UNIT', 3),
    ];
    expect(quantities(fence, { lengthFt: 100, units: 100 })).toEqual([
      14, 7, 300,
    ]);
  });

  it('does not add a sheet or post for an exact fit', () => {
    expect(
      quantities([rule('SHEETS', 3.5, { value2: 12 })], {
        lengthFt: 10.5,
        widthFt: 24,
      }),
    ).toEqual([6]);
    expect(quantities([rule('POSTS', 0.1)], { lengthFt: 0.3 })).toEqual([4]);
  });

  it('adds wastage, rounds up and combines the same material', () => {
    const [item] = materialsFor([rule('PER_UNIT', 1, { wastagePct: 10 })], {
      qty: 1,
      units: 25,
    });
    expect(item.qty).toBe(28);
    expect(combine([item, item])).toEqual([
      { ...item, qty: 56, costPaise: 5600 },
    ]);
  });
});
