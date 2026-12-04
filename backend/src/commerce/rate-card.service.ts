import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from './config.service.js';
import { DatabaseService } from './database.service.js';
import { compile, FormulaError } from './formula.js';
import { BASES_FOR, materialsFor } from './materials.js';
import type { Material, MaterialRule } from './materials.js';
import { priceJob, units, withGst } from './pricing.js';
import type { Costing, PricingUnit, Rate } from './pricing.js';
import type {
  MaterialChange,
  NewMaterial,
  QuoteLine,
  ServiceItem,
  ServiceItemChange,
} from './schemas.js';

export interface Item extends Rate {
  id: string;
  category: string;
  name: string;
  nameTe: string;
  description: string;
  unit: PricingUnit;
  active: boolean;
  materials: MaterialRule[];
  descriptionTe: string;
  jobType: 'NEW' | 'REPAIR';
  priceMethod: Costing['method'];
  marginBps: number;
  transportPaise: number;
  images: string[];
  questions: { ask: 'CUSTOMER' | 'STAFF' }[];
}

export interface PricedLine {
  /** The design it was priced from, so it can be priced again. */
  serviceItemId?: string;
  customerMaterials?: string[];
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
  /** What the customer has to bring, without prices. */
  customerSupplies?: {
    name: string;
    nameTe?: string;
    unit: string;
    qty: number;
  }[];
}

const COLUMNS = `id, category, name, name_te AS "nameTe", description, unit,
  rate_paise AS "ratePaise", material_cost_paise AS "materialCostPaise",
  labour_cost_paise AS "labourCostPaise",
  wastage_pct::float AS "wastagePct", min_units::float AS "minUnits", active, materials,
  description_te AS "descriptionTe", job_type AS "jobType",
  price_method AS "priceMethod", margin_bps AS "marginBps",
  transport_paise AS "transportPaise", images, questions`;

const MATERIAL_COLUMNS = `id, name, name_te AS "nameTe", unit,
  cost_paise AS "costPaise", active`;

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
  for (const rule of rules) {
    if (rule.basis !== 'FORMULA') continue;
    try {
      compile(rule.formula!);
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error;
      throw new BadRequestException(`${rule.name}: ${error.message}`);
    }
  }
}

function checkPrice(method: Costing['method'], ratePaise: number) {
  if (method === 'RATE' && ratePaise < 1) {
    throw new BadRequestException('Enter the selling price per unit');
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
          marginBps: _b,
          transportPaise: _t,
          materials,
          questions,
          ...item
        }) => ({
          ...item,
          questions: questions.filter((q) => q.ask === 'CUSTOMER'),
          customerOptions: materials
            .filter((rule) => rule.customerCanSupply)
            .map(({ name, nameTe, unit }) => ({ name, nameTe, unit })),
        }),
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
    checkPrice(item.priceMethod, item.ratePaise);
    const [row] = await this.db.query(
      `INSERT INTO ~.service_items (category, name, name_te, description, unit,
         rate_paise, material_cost_paise, labour_cost_paise, wastage_pct,
         min_units, materials, description_te, job_type, price_method,
         margin_bps, transport_paise, images, questions)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
       RETURNING ${COLUMNS}`,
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
        item.descriptionTe,
        item.jobType,
        item.priceMethod,
        item.marginBps,
        item.transportPaise,
        JSON.stringify(item.images),
        JSON.stringify(item.questions),
      ],
    );
    return row;
  }

  /** New prices apply to new quotes; saved quotes keep their own. */
  async change(id: string, change: ServiceItemChange) {
    const [current] = await this.db.query<Item>(
      `SELECT ${COLUMNS} FROM ~.service_items WHERE id = $1`,
      [id],
    );
    if (!current) throw new NotFoundException('Item not found');
    if (change.materials) checkRules(current.unit, change.materials);
    checkPrice(
      change.priceMethod ?? current.priceMethod,
      change.ratePaise ?? current.ratePaise,
    );
    const [row] = await this.db.query(
      `UPDATE ~.service_items SET
         rate_paise = COALESCE($2, rate_paise),
         material_cost_paise = COALESCE($3, material_cost_paise),
         labour_cost_paise = COALESCE($4, labour_cost_paise),
         wastage_pct = COALESCE($5, wastage_pct),
         min_units = COALESCE($6, min_units),
         active = COALESCE($7, active),
         materials = COALESCE($8::jsonb, materials),
         name = COALESCE($9, name),
         name_te = COALESCE($10, name_te),
         description = COALESCE($11, description),
         description_te = COALESCE($12, description_te),
         job_type = COALESCE($13, job_type),
         price_method = COALESCE($14, price_method),
         margin_bps = COALESCE($15, margin_bps),
         transport_paise = COALESCE($16, transport_paise),
         images = COALESCE($17::jsonb, images),
         questions = COALESCE($18::jsonb, questions)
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
        change.name ?? null,
        change.nameTe ?? null,
        change.description ?? null,
        change.descriptionTe ?? null,
        change.jobType ?? null,
        change.priceMethod ?? null,
        change.marginBps ?? null,
        change.transportPaise ?? null,
        change.images ? JSON.stringify(change.images) : null,
        change.questions ? JSON.stringify(change.questions) : null,
      ],
    );
    return row;
  }

  materials() {
    return this.db.query(
      `SELECT ${MATERIAL_COLUMNS},
              (SELECT json_agg(json_build_object('costPaise', p.cost_paise, 'at', p.at)
                        ORDER BY p.id DESC)
                 FROM ~.material_prices p WHERE p.material_id = m.id) AS history
         FROM ~.materials m ORDER BY name`,
    );
  }

  async addMaterial(userId: string, material: NewMaterial) {
    return this.db.transaction(async (query) => {
      const [row] = await query<{ id: string }>(
        `INSERT INTO ~.materials (name, name_te, unit, cost_paise)
         VALUES ($1, $2, $3, $4) ON CONFLICT (name) DO NOTHING
         RETURNING ${MATERIAL_COLUMNS}`,
        [material.name, material.nameTe, material.unit, material.costPaise],
      );
      if (!row) {
        throw new BadRequestException('That material is already in the list');
      }
      await query(
        `INSERT INTO ~.material_prices (material_id, cost_paise, by_user)
         VALUES ($1, $2, $3)`,
        [row.id, material.costPaise, userId],
      );
      return row;
    });
  }

  /** A new price applies to new estimates; saved quotes keep their own. */
  async changeMaterial(userId: string, id: string, change: MaterialChange) {
    return this.db.transaction(async (query) => {
      if (change.costPaise !== undefined) {
        await query(
          `INSERT INTO ~.material_prices (material_id, cost_paise, by_user)
           SELECT id, $2, $3 FROM ~.materials
            WHERE id = $1 AND cost_paise <> $2`,
          [id, change.costPaise, userId],
        );
      }
      const [row] = await query(
        `UPDATE ~.materials SET
           name_te = COALESCE($2, name_te),
           cost_paise = COALESCE($3, cost_paise),
           active = COALESCE($4, active)
         WHERE id = $1 RETURNING ${MATERIAL_COLUMNS}`,
        [
          id,
          change.nameTe ?? null,
          change.costPaise ?? null,
          change.active ?? null,
        ],
      );
      if (!row) throw new NotFoundException('Material not found');
      return row;
    });
  }

  /** Rules chosen from the material list take its price of today. */
  private async currentPrices(items: Item[]) {
    const ids = items.flatMap((item) =>
      item.materials.flatMap((rule) => rule.materialId ?? []),
    );
    if (!ids.length) return new Map<string, number>();
    const rows = await this.db.query<{ id: string; costPaise: number }>(
      `SELECT id, cost_paise AS "costPaise" FROM ~.materials
        WHERE id = ANY($1::uuid[])`,
      [ids],
    );
    return new Map(rows.map((row) => [row.id, row.costPaise]));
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
    const costs = await this.currentPrices(found);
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
      const brought = new Set(line.customerMaterials);
      for (const name of brought) {
        const rule = item.materials.find((entry) => entry.name === name);
        if (!rule?.customerCanSupply) {
          throw new BadRequestException(
            `${item.name}: ${name} cannot be supplied by the customer`,
          );
        }
      }
      const rules = item.materials.map((rule) => ({
        ...rule,
        unitCostPaise: rule.materialId
          ? (costs.get(rule.materialId) ?? rule.unitCostPaise)
          : rule.unitCostPaise,
      }));
      let customerPaise = 0;
      let materials: Material[];
      try {
        materials = materialsFor(rules, { ...line, units: measured });
      } catch (error) {
        if (!(error instanceof FormulaError)) throw error;
        throw new BadRequestException(`${item.name}: ${error.message}`);
      }
      materials = materials.map((material) => {
        if (!brought.has(material.name)) return material;
        customerPaise += material.costPaise!;
        return { ...material, costPaise: 0, customerSupplied: true };
      });
      const result = priceJob(
        item,
        {
          method: item.priceMethod,
          marginBps: item.marginBps,
          transportPaise: item.transportPaise,
        },
        measured,
        materials.length
          ? {
              oursPaise: materials.reduce((sum, m) => sum + m.costPaise!, 0),
              customerPaise,
            }
          : undefined,
      );
      return {
        serviceItemId: item.id,
        ...(brought.size && { customerMaterials: [...brought] }),
        description: item.name,
        unit: item.unit,
        lengthFt: line.lengthFt,
        widthFt: line.widthFt,
        qty: line.qty,
        // COST_PLUS has no list rate: show what one unit came to.
        ratePaise:
          item.priceMethod === 'RATE'
            ? item.ratePaise
            : Math.round(result.amountPaise / result.units),
        ...result,
        materials,
        ...(brought.size && {
          customerSupplies: materials
            .filter((m) => m.customerSupplied)
            .map(({ name, nameTe, unit, qty }) => ({
              name,
              nameTe,
              unit,
              qty,
            })),
        }),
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
