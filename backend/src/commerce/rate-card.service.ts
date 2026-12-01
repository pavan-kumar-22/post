import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from './config.service.js';
import { DatabaseService } from './database.service.js';
import { BASES_FOR, materialsFor } from './materials.js';
import type { Material, MaterialRule } from './materials.js';
import { price, units, withGst } from './pricing.js';
import type { PricingUnit, Rate } from './pricing.js';
import type { QuoteLine, ServiceItem, ServiceItemChange } from './schemas.js';

export interface Item extends Rate {
  id: string;
  category: string;
  name: string;
  nameTe: string;
  description: string;
  unit: PricingUnit;
  active: boolean;
  materials: MaterialRule[];
}

export interface PricedLine {
  description: string;
  unit: PricingUnit | 'CUSTOM';
  lengthFt?: number;
  widthFt?: number;
  qty: number;
  units: number;
  ratePaise: number;
  amountPaise: number;
  /** Never sent to customers or staff. */
  costPaise?: number;
  /** What to buy for this line. Not sent to customers. */
  materials?: Material[];
}

const COLUMNS = `id, category, name, name_te AS "nameTe", description, unit,
  rate_paise AS "ratePaise", material_cost_paise AS "materialCostPaise",
  labour_cost_paise AS "labourCostPaise",
  wastage_pct::float AS "wastagePct", min_units::float AS "minUnits", active, materials`;

const gstPercent = () => Number(process.env.SERVICE_GST_PERCENT || 0);

export const withoutCost = ({
  costPaise: _cost,
  materials: _materials,
  ...line
}: PricedLine) => line;

function checkRules(unit: PricingUnit, rules: MaterialRule[]) {
  const allowed: readonly string[] = BASES_FOR[unit];
  const wrong = rules.find((rule) => !allowed.includes(rule.basis));
  if (wrong) {
    throw new BadRequestException(
      `${wrong.name}: ${wrong.basis} cannot be used for work measured in ${unit}`,
    );
  }
}

/** Our price list for home services, and the calculator built on it. */
@Injectable()
export class RateCardService {
  constructor(
    private readonly db: DatabaseService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  /** What the website shows: selling prices only. */
  async publicItems() {
    const items = await this.items();
    return items
      .filter((item) => item.active)
      .map(
        ({
          materialCostPaise: _m,
          labourCostPaise: _l,
          wastagePct: _w,
          materials: _r,
          ...item
        }) => item,
      );
  }

  /** Everything, including our costs, for the office. */
  items() {
    return this.db.query<Item>(
      `SELECT ${COLUMNS} FROM ~.service_items ORDER BY category, name`,
    );
  }

  async add(item: ServiceItem) {
    checkRules(item.unit, item.materials);
    const [row] = await this.db.query(
      `INSERT INTO ~.service_items (category, name, name_te, description, unit,
         rate_paise, material_cost_paise, labour_cost_paise, wastage_pct,
         min_units, materials)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING ${COLUMNS}`,
      [
        item.category,
        item.name,
        item.nameTe,
        item.description,
        item.unit,
        item.ratePaise,
        item.materialCostPaise,
        item.labourCostPaise,
        item.wastagePct,
        item.minUnits,
        JSON.stringify(item.materials),
      ],
    );
    return row;
  }

  /** New prices apply to new quotes; saved quotes keep their own. */
  async change(id: string, change: ServiceItemChange) {
    if (change.materials) {
      const [item] = await this.db.query<{ unit: PricingUnit }>(
        'SELECT unit FROM ~.service_items WHERE id = $1',
        [id],
      );
      if (!item) throw new NotFoundException('Item not found');
      checkRules(item.unit, change.materials);
    }
    const [row] = await this.db.query(
      `UPDATE ~.service_items SET
         rate_paise = COALESCE($2, rate_paise),
         material_cost_paise = COALESCE($3, material_cost_paise),
         labour_cost_paise = COALESCE($4, labour_cost_paise),
         wastage_pct = COALESCE($5, wastage_pct),
         min_units = COALESCE($6, min_units),
         active = COALESCE($7, active),
         materials = COALESCE($8::jsonb, materials)
       WHERE id = $1 RETURNING ${COLUMNS}`,
      [
        id,
        change.ratePaise ?? null,
        change.materialCostPaise ?? null,
        change.labourCostPaise ?? null,
        change.wastagePct ?? null,
        change.minUnits ?? null,
        change.active ?? null,
        change.materials ? JSON.stringify(change.materials) : null,
      ],
    );
    if (!row) throw new NotFoundException('Item not found');
    return row;
  }

  /** Prices feet measurements from the rate card, plus any typed-in lines. */
  async price(lines: QuoteLine[]) {
    const ids = lines.flatMap((line) =>
      'serviceItemId' in line ? [line.serviceItemId] : [],
    );
    const found = ids.length
      ? await this.db.query<Item>(
          `SELECT ${COLUMNS} FROM ~.service_items
            WHERE active AND id = ANY($1::uuid[])`,
          [ids],
        )
      : [];
    const priced = lines.map((line): PricedLine => {
      if (!('serviceItemId' in line)) {
        const amountPaise = Math.round(line.qty * line.ratePaise);
        return {
          description: line.description,
          unit: 'CUSTOM',
          qty: line.qty,
          units: line.qty,
          ratePaise: line.ratePaise,
          amountPaise,
          costPaise: line.costPaise ?? amountPaise,
        };
      }
      const item = found.find((entry) => entry.id === line.serviceItemId);
      if (!item) throw new BadRequestException('An item is not available');
      const measured = units(item.unit, line);
      if (measured === undefined) {
        throw new BadRequestException(
          item.unit === 'SQFT'
            ? `${item.name}: enter length and width in feet`
            : `${item.name}: enter the length in feet`,
        );
      }
      const priced = price(item, measured);
      const materials = materialsFor(item.materials, {
        ...line,
        units: measured,
      });
      if (materials.length) {
        priced.costPaise =
          materials.reduce((sum, m) => sum + m.costPaise!, 0) +
          Math.round(measured * item.labourCostPaise);
      }
      return {
        description: item.name,
        unit: item.unit,
        lengthFt: line.lengthFt,
        widthFt: line.widthFt,
        qty: line.qty,
        ratePaise: item.ratePaise,
        ...priced,
        materials,
      };
    });
    const subtotal = priced.reduce((sum, line) => sum + line.amountPaise, 0);
    const cfg = await this.config?.get().catch(() => undefined);
    return {
      lines: priced,
      ...withGst(subtotal, cfg?.serviceGstPercent ?? gstPercent()),
    };
  }

  /** The public calculator: an estimate, before any site visit. */
  async estimate(lines: QuoteLine[]) {
    const result = await this.price(lines);
    return { ...result, lines: result.lines.map(withoutCost) };
  }
}
