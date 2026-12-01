import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthService } from './auth.js';
import { DatabaseService } from './database.service.js';
import type {
  NewCategory,
  NewProduct,
  NewShop,
  ProductChange,
  ProductSearch,
  StaffMember,
  StockChange,
} from './schemas.js';

/** True for PostgreSQL's "already exists" and "no such reference" errors. */
const hasCode = (error: unknown, code: string) =>
  (error as { code?: string }).code === code;

const PRODUCT_COLUMNS = `p.id, p.shop_id AS "shopId", s.name AS "shopName",
  p.category_id AS "categoryId", p.name, p.description,
  p.price_paise AS "pricePaise", p.weight_grams AS "weightGrams",
  p.hsn_code AS "hsnCode", p.gst_bps AS "gstBps", p.barcode,
  p.image_url AS "imageUrl", p.active,
  st.on_hand - st.reserved AS available`;

const PRODUCT_TABLES = `~.products p
  JOIN ~.shops s ON s.id = p.shop_id
  JOIN ~.stock st ON st.product_id = p.id`;

@Injectable()
export class CatalogueService {
  constructor(
    private readonly db: DatabaseService,
    private readonly auth: AuthService,
  ) {}

  categories() {
    return this.db.query(
      `SELECT id, name, commission_bps AS "commissionBps"
         FROM ~.categories ORDER BY name`,
    );
  }

  async addCategory({ name, commissionBps }: NewCategory) {
    try {
      const [row] = await this.db.query(
        `INSERT INTO ~.categories (name, commission_bps) VALUES ($1, $2)
         RETURNING id, name, commission_bps AS "commissionBps"`,
        [name, commissionBps],
      );
      return row;
    } catch (error) {
      if (hasCode(error, '23505')) {
        throw new ConflictException('This category already exists');
      }
      throw error;
    }
  }

  /** Active shops, as customers see them. */
  shops() {
    return this.db.query(
      `SELECT id, name, city, pincode, lat, lng, own_delivery AS "ownDelivery"
         FROM ~.shops
        WHERE active ORDER BY name`,
    );
  }

  /** Full shop list for Admin Monitor. */
  allShops() {
    return this.db.query(
      `SELECT id, name, phone, street, city, state, pincode, lat, lng,
              commission_bps AS "commissionBps",
              own_delivery AS "ownDelivery", active
         FROM ~.shops ORDER BY name`,
    );
  }

  async addShop(shop: NewShop) {
    try {
      return await this.db.transaction(async (query) => {
        const ownerId = await this.auth.findOrCreate(query, shop.ownerPhone);
        const [row] = await query<{ id: string }>(
          `INSERT INTO ~.shops (owner_id, name, phone, street, city, state,
             pincode, lat, lng, commission_bps, own_delivery)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
          [
            ownerId,
            shop.name,
            shop.phone,
            shop.street,
            shop.city,
            shop.state,
            shop.pincode,
            shop.lat,
            shop.lng,
            shop.commissionBps ?? null,
            shop.ownDelivery,
          ],
        );
        await query(
          `INSERT INTO ~.user_roles (user_id, role) VALUES ($1, 'SHOP_OWNER')
           ON CONFLICT DO NOTHING`,
          [ownerId],
        );
        return row;
      });
    } catch (error) {
      if (hasCode(error, '23505')) {
        throw new ConflictException('This owner already has a shop');
      }
      throw error;
    }
  }

  addStaff({ phone, name }: StaffMember) {
    return this.db.transaction(async (query) => {
      const userId = await this.auth.findOrCreate(query, phone, name);
      await query(
        `INSERT INTO ~.user_roles (user_id, role) VALUES ($1, 'FIELD_STAFF')
         ON CONFLICT DO NOTHING`,
        [userId],
      );
      return { id: userId };
    });
  }

  staff() {
    return this.db.query(
      `SELECT u.id, u.name, u.phone FROM ~.users u
         JOIN ~.user_roles r ON r.user_id = u.id AND r.role = 'FIELD_STAFF'
        ORDER BY u.name`,
    );
  }

  products({ shopId, q }: ProductSearch) {
    return this.db.query(
      `SELECT ${PRODUCT_COLUMNS} FROM ${PRODUCT_TABLES}
        WHERE p.active AND s.active
          AND ($1::uuid IS NULL OR p.shop_id = $1)
          AND ($2::text IS NULL OR strpos(lower(p.name), lower($2)) > 0 OR p.barcode = $2)
        ORDER BY p.name LIMIT 100`,
      [shopId ?? null, q || null],
    );
  }

  ownProducts(ownerId: string) {
    return this.db.query(
      `SELECT ${PRODUCT_COLUMNS}, st.on_hand AS "onHand", st.reserved,
              st.on_hand - st.reserved <= p.low_stock_at AS "lowStock"
         FROM ${PRODUCT_TABLES} WHERE s.owner_id = $1 ORDER BY p.name`,
      [ownerId],
    );
  }

  async addProduct(ownerId: string, product: NewProduct) {
    const shopId = await this.shopOf(ownerId);
    try {
      return await this.db.transaction(async (query) => {
        const [row] = await query<{ id: string }>(
          `INSERT INTO ~.products (shop_id, category_id, name, description,
             price_paise, weight_grams, image_url, hsn_code, gst_bps, barcode)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
          [
            shopId,
            product.categoryId,
            product.name,
            product.description,
            product.pricePaise,
            product.weightGrams,
            product.imageUrl ?? null,
            product.hsnCode,
            product.gstBps,
            product.barcode,
          ],
        );
        await query(
          'INSERT INTO ~.stock (product_id, on_hand) VALUES ($1, $2)',
          [row.id, product.openingStock],
        );
        await query(
          `INSERT INTO ~.stock_movements (product_id, type, qty, actor_id)
           VALUES ($1, 'OPENING', $2, $3)`,
          [row.id, product.openingStock, ownerId],
        );
        return row;
      });
    } catch (error) {
      if (hasCode(error, '23503')) {
        throw new BadRequestException('Unknown category');
      }
      throw error;
    }
  }

  async changeProduct(ownerId: string, id: string, change: ProductChange) {
    const [row] = await this.db.query(
      `UPDATE ~.products SET price_paise = COALESCE($3, price_paise),
              active = COALESCE($4, active),
              hsn_code = COALESCE($5, hsn_code),
              gst_bps = COALESCE($6, gst_bps),
              barcode = COALESCE($7, barcode)
        WHERE id = $1 AND shop_id = $2 RETURNING id`,
      [
        id,
        await this.shopOf(ownerId),
        change.pricePaise ?? null,
        change.active ?? null,
        change.hsnCode ?? null,
        change.gstBps ?? null,
        change.barcode ?? null,
      ],
    );
    if (!row) throw new NotFoundException('Product not found');
    return row;
  }

  async adjustStock(ownerId: string, id: string, { qty, reason }: StockChange) {
    const shopId = await this.shopOf(ownerId);
    return this.db.transaction(async (query) => {
      const [row] = await query(
        `UPDATE ~.stock st SET on_hand = st.on_hand + $3
           FROM ~.products p
          WHERE st.product_id = $1 AND p.id = st.product_id AND p.shop_id = $2
            AND st.on_hand + $3 >= st.reserved
        RETURNING st.on_hand AS "onHand", st.reserved`,
        [id, shopId, qty],
      );
      if (!row) {
        throw new BadRequestException(
          'Product not found, or stock would fall below what is reserved',
        );
      }
      await query(
        `INSERT INTO ~.stock_movements (product_id, type, qty, ref, actor_id)
         VALUES ($1, 'ADJUSTMENT', $2, $3, $4)`,
        [id, qty, reason, ownerId],
      );
      return row;
    });
  }

  async shopOf(ownerId: string) {
    const [shop] = await this.db.query<{ id: string }>(
      'SELECT id FROM ~.shops WHERE owner_id = $1',
      [ownerId],
    );
    if (!shop) throw new NotFoundException('You do not have a shop');
    return shop.id;
  }
}
