'use strict';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRICE = /^(?:0|[1-9][0-9]{0,13})(?:\.[0-9]{1,4})?$/;
const STOCK = /^(?:0|[1-9][0-9]{0,8})(?:\.[0-9]{1,3})?$/;

class CatalogAdminServiceError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'CatalogAdminServiceError';
    this.code = code;
    this.status = status;
  }
}

function assertText(value, field, maxLength, { optional = false } = {}) {
  if (optional && (value === null || value === undefined || value === '')) return null;
  if (typeof value !== 'string') {
    throw new CatalogAdminServiceError('INVALID_INPUT', `El campo ${field} no es válido.`, 400);
  }
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new CatalogAdminServiceError('INVALID_INPUT', `El campo ${field} debe tener entre 1 y ${maxLength} caracteres.`, 400);
  }
  return normalized;
}

function normalizeVariant(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new CatalogAdminServiceError('INVALID_INPUT', 'La variante no es válida.', 400);
  }
  const name = assertText(input.name, 'nombre de variante', 160);
  const unit = input.unit === undefined ? 'unidad' : assertText(input.unit, 'unidad', 40);
  const sku = assertText(input.sku, 'SKU', 80, { optional: true });
  const price = typeof input.price === 'string' ? input.price.trim() : '';
  if (!PRICE.test(price)) {
    throw new CatalogAdminServiceError('INVALID_PRICE', 'El precio debe ser un decimal no negativo con hasta 4 posiciones.', 400);
  }
  const [whole, fraction = ''] = price.split('.');
  const currency = typeof input.currency === 'string' ? input.currency.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new CatalogAdminServiceError('INVALID_CURRENCY', 'La moneda debe ser un código de 3 letras.', 400);
  }
  let stockQuantity = null;
  if (input.stockQuantity !== undefined && input.stockQuantity !== null && input.stockQuantity !== '') {
    const stockText = typeof input.stockQuantity === 'string' ? input.stockQuantity.trim() : String(input.stockQuantity);
    if (!STOCK.test(stockText)) {
      throw new CatalogAdminServiceError('INVALID_STOCK', 'El stock debe ser un número no negativo con hasta 3 decimales; déjalo vacío para no controlarlo.', 400);
    }
    const [stockWhole, stockFraction = ''] = stockText.split('.');
    stockQuantity = `${stockWhole}.${stockFraction.padEnd(3, '0')}`;
  }
  return { name, unit, sku, price: `${whole}.${fraction.padEnd(4, '0')}`, currency, stockQuantity };
}

function mapDatabaseError(error) {
  if (error instanceof CatalogAdminServiceError) return error;
  const mapped = {
    '23505': ['DUPLICATE_RESOURCE', 'Ya existe un producto o SKU con esos datos.', 409],
    '23503': ['RELATED_RESOURCE', 'No se pudo completar la operación por una referencia relacionada.', 409],
    '23514': ['INVALID_INPUT', 'Los datos no cumplen las reglas del catálogo.', 400],
    '22003': ['INVALID_PRICE', 'El precio supera el rango permitido.', 400],
  }[error?.code];
  return mapped ? new CatalogAdminServiceError(...mapped) : error;
}

function createCatalogAdminService(database) {
  if (!database || typeof database.connect !== 'function') throw new TypeError('Se requiere un pool PostgreSQL con connect()');

  async function transaction(work) {
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw mapDatabaseError(error);
    } finally {
      client.release();
    }
  }

  return Object.freeze({
    async createProduct({ adminId, name, description = null, variants }) {
      if (typeof adminId !== 'string' || !UUID.test(adminId)) {
        throw new CatalogAdminServiceError('INVALID_ACTOR', 'La sesión administrativa no es válida.', 401);
      }
      const productName = assertText(name, 'nombre del producto', 160);
      const productDescription = description === null || description === undefined || description === ''
        ? null
        : assertText(description, 'descripción', 10000);
      if (!Array.isArray(variants) || variants.length < 1 || variants.length > 30) {
        throw new CatalogAdminServiceError('INVALID_VARIANTS', 'Agrega entre 1 y 30 variantes.', 400);
      }
      const normalizedVariants = variants.map(normalizeVariant);

      return transaction(async (client) => {
        const productResult = await client.query(`
          INSERT INTO products(name, description)
          VALUES ($1, $2)
          RETURNING id::text AS id, name, description, active
        `, [productName, productDescription]);
        const product = productResult.rows[0];
        const savedVariants = [];

        for (const variant of normalizedVariants) {
          const variantResult = await client.query(`
            INSERT INTO product_variants(product_id, name, sku, unit_label, current_price, currency, stock_quantity)
            VALUES ($1::uuid, $2, $3, $4, $5::numeric, $6, $7::numeric)
            RETURNING id::text AS id, name, sku, unit_label AS unit, current_price::text AS price,
                      currency, stock_quantity::text AS "stockQuantity", version
          `, [product.id, variant.name, variant.sku, variant.unit, variant.price, variant.currency, variant.stockQuantity]);
          const saved = variantResult.rows[0];
          await client.query(`
            INSERT INTO price_history(variant_id, price, currency, changed_by, change_note)
            VALUES ($1::uuid, $2::numeric, $3, $4::uuid, 'Precio inicial')
          `, [saved.id, variant.price, variant.currency, adminId]);
          if (variant.stockQuantity !== null && variant.stockQuantity !== '0.000') {
            await client.query(`
              INSERT INTO inventory_movements(variant_id, movement_type, quantity_delta, changed_by)
              VALUES ($1::uuid, 'STOCK_ADJUSTMENT', $2::numeric, $3::uuid)
            `, [saved.id, variant.stockQuantity, adminId]);
          }
          savedVariants.push(saved);
        }

        await client.query(`
          INSERT INTO audit_log(admin_user_id, action, resource_type, resource_id, outcome, details)
          VALUES ($1::uuid, 'PRODUCT_CREATED', 'product', $2::uuid, 'SUCCESS', $3::jsonb)
        `, [adminId, product.id, JSON.stringify({ variantCount: savedVariants.length })]);
        return Object.freeze({ ...product, variants: savedVariants });
      });
    },

    async updateProduct({ adminId, productId, name, description = null, variants }) {
      if (typeof adminId !== 'string' || !UUID.test(adminId) || typeof productId !== 'string' || !UUID.test(productId)) {
        throw new CatalogAdminServiceError('INVALID_INPUT', 'El identificador no es válido.', 400);
      }
      const productName = assertText(name, 'nombre del producto', 160);
      const productDescription = description === null || description === undefined || description === ''
        ? null : assertText(description, 'descripción', 10000);
      if (!Array.isArray(variants) || variants.length < 1 || variants.length > 30) {
        throw new CatalogAdminServiceError('INVALID_VARIANTS', 'El producto debe tener entre 1 y 30 variantes.', 400);
      }
      const normalizedVariants = variants.map((variant) => {
        if (!variant || typeof variant !== 'object' || !UUID.test(variant.id || '')
            || !Number.isSafeInteger(variant.expectedVersion) || variant.expectedVersion < 1) {
          throw new CatalogAdminServiceError('INVALID_INPUT', 'Los datos de una variante no son válidos.', 400);
        }
        return { id: variant.id, expectedVersion: variant.expectedVersion, ...normalizeVariant(variant) };
      });
      if (new Set(normalizedVariants.map((variant) => variant.id)).size !== normalizedVariants.length) {
        throw new CatalogAdminServiceError('INVALID_VARIANTS', 'No repitas variantes en la edición.', 400);
      }

      return transaction(async (client) => {
        const productResult = await client.query(`
          SELECT id::text AS id, name, description FROM products
          WHERE id = $1::uuid AND active = true AND deleted_at IS NULL FOR UPDATE
        `, [productId]);
        const product = productResult.rows[0];
        if (!product) throw new CatalogAdminServiceError('NOT_FOUND', 'No se encontró el producto activo.', 404);

        const variantResult = await client.query(`
          SELECT id::text AS id, name, sku, unit_label AS unit, current_price::text AS price,
                 currency, stock_quantity::text AS "stockQuantity", version
          FROM product_variants
          WHERE product_id = $1::uuid AND active = true AND deleted_at IS NULL
          FOR UPDATE
        `, [productId]);
        const currentVariants = new Map(variantResult.rows.map((variant) => [variant.id, variant]));
        if (normalizedVariants.some((variant) => !currentVariants.has(variant.id))) {
          throw new CatalogAdminServiceError('RELATED_RESOURCE', 'Una variante ya no pertenece al producto activo.', 409);
        }
        for (const variant of normalizedVariants) {
          if (currentVariants.get(variant.id).version !== variant.expectedVersion) {
            throw new CatalogAdminServiceError('VERSION_CONFLICT', 'Una variante cambió; actualiza el catálogo antes de guardar.', 409);
          }
        }

        const updatedProductResult = await client.query(`
          UPDATE products SET name = $1, description = $2, updated_at = now()
          WHERE id = $3::uuid
          RETURNING id::text AS id, name, description, active
        `, [productName, productDescription, productId]);
        const changedFields = [];
        if (product.name !== productName) changedFields.push('name');
        if (product.description !== productDescription) changedFields.push('description');
        const changedVariants = [];
        const savedVariants = [];
        for (const variant of normalizedVariants) {
          const current = currentVariants.get(variant.id);
          const changed = current.name !== variant.name || current.sku !== variant.sku
            || current.unit !== variant.unit || current.price !== variant.price || current.currency !== variant.currency
            || current.stockQuantity !== variant.stockQuantity;
          if (!changed) { savedVariants.push(current); continue; }
          const updatedResult = await client.query(`
            UPDATE product_variants
            SET name = $1, sku = $2, unit_label = $3, current_price = $4::numeric,
                currency = $5, stock_quantity = $6::numeric, version = version + 1, updated_at = now()
            WHERE id = $7::uuid
            RETURNING id::text AS id, name, sku, unit_label AS unit,
                      current_price::text AS price, currency, stock_quantity::text AS "stockQuantity", version
          `, [variant.name, variant.sku, variant.unit, variant.price, variant.currency, variant.stockQuantity, variant.id]);
          const updated = updatedResult.rows[0];
          if (current.price !== updated.price || current.currency !== updated.currency) {
            await client.query(`
              INSERT INTO price_history(variant_id, price, currency, changed_by, change_note)
              VALUES ($1::uuid, $2::numeric, $3, $4::uuid, 'Edición del producto desde el panel')
            `, [variant.id, updated.price, updated.currency, adminId]);
          }
          if (current.stockQuantity !== variant.stockQuantity) {
            await client.query(`
              INSERT INTO inventory_movements(variant_id, movement_type, quantity_delta, changed_by)
              SELECT $1::uuid, 'STOCK_ADJUSTMENT',
                     COALESCE($2::numeric, 0) - COALESCE($3::numeric, 0), $4::uuid
              WHERE COALESCE($2::numeric, 0) <> COALESCE($3::numeric, 0)
            `, [variant.id, variant.stockQuantity, current.stockQuantity, adminId]);
          }
          changedVariants.push(variant.id);
          savedVariants.push(updated);
        }
        await client.query(`
          INSERT INTO audit_log(admin_user_id, action, resource_type, resource_id, outcome, details)
          VALUES ($1::uuid, 'PRODUCT_UPDATED', 'product', $2::uuid, 'SUCCESS', $3::jsonb)
        `, [adminId, productId, JSON.stringify({ changedFields, changedVariantCount: changedVariants.length })]);
        return Object.freeze({ ...updatedProductResult.rows[0], variants: savedVariants });
      });
    },

    async updateVariantPrice({ adminId, variantId, price, expectedVersion }) {
      if (typeof adminId !== 'string' || !UUID.test(adminId) || typeof variantId !== 'string' || !UUID.test(variantId)) {
        throw new CatalogAdminServiceError('INVALID_INPUT', 'El identificador no es válido.', 400);
      }
      const normalized = normalizeVariant({ name: 'validación', unit: 'unidad', price, currency: 'ARS' }).price;
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
        throw new CatalogAdminServiceError('INVALID_VERSION', 'La versión de la variante no es válida.', 400);
      }

      return transaction(async (client) => {
        const currentResult = await client.query(`
          SELECT pv.id::text AS id, pv.name, pv.current_price::text AS price, pv.currency,
                 pv.version, p.id::text AS product_id
          FROM product_variants AS pv
          JOIN products AS p ON p.id = pv.product_id
          WHERE pv.id = $1::uuid AND pv.active = true AND pv.deleted_at IS NULL
            AND p.active = true AND p.deleted_at IS NULL
          FOR UPDATE OF pv
        `, [variantId]);
        const current = currentResult.rows[0];
        if (!current) throw new CatalogAdminServiceError('NOT_FOUND', 'No se encontró la variante activa.', 404);
        if (current.version !== expectedVersion) {
          throw new CatalogAdminServiceError('VERSION_CONFLICT', 'La variante cambió; actualiza el catálogo antes de guardar.', 409);
        }
        if (current.price === normalized) return current;

        const updatedResult = await client.query(`
          UPDATE product_variants
          SET current_price = $1::numeric, version = version + 1, updated_at = now()
          WHERE id = $2::uuid
          RETURNING id::text AS id, name, current_price::text AS price, currency, version
        `, [normalized, variantId]);
        const updated = updatedResult.rows[0];
        await client.query(`
          INSERT INTO price_history(variant_id, price, currency, changed_by, change_note)
          VALUES ($1::uuid, $2::numeric, $3, $4::uuid, 'Actualización desde el panel')
        `, [variantId, normalized, current.currency, adminId]);
        await client.query(`
          INSERT INTO audit_log(admin_user_id, action, resource_type, resource_id, outcome, details)
          VALUES ($1::uuid, 'VARIANT_PRICE_UPDATED', 'product_variant', $2::uuid, 'SUCCESS', $3::jsonb)
        `, [adminId, variantId, JSON.stringify({ oldPrice: current.price, newPrice: updated.price, version: updated.version })]);
        return updated;
      });
    },

    async archiveProduct({ adminId, productId }) {
      if (typeof adminId !== 'string' || !UUID.test(adminId) || typeof productId !== 'string' || !UUID.test(productId)) {
        throw new CatalogAdminServiceError('INVALID_INPUT', 'El identificador no es válido.', 400);
      }
      return transaction(async (client) => {
        const result = await client.query(`
          UPDATE products SET active = false, deleted_at = now(), updated_at = now()
          WHERE id = $1::uuid AND active = true AND deleted_at IS NULL
          RETURNING id::text AS id, name
        `, [productId]);
        const product = result.rows[0];
        if (!product) throw new CatalogAdminServiceError('NOT_FOUND', 'No se encontró el producto activo.', 404);
        await client.query(`
          INSERT INTO audit_log(admin_user_id, action, resource_type, resource_id, outcome, details)
          VALUES ($1::uuid, 'PRODUCT_ARCHIVED', 'product', $2::uuid, 'SUCCESS', '{}'::jsonb)
        `, [adminId, productId]);
        return product;
      });
    },
  });
}

module.exports = { createCatalogAdminService, CatalogAdminServiceError };
