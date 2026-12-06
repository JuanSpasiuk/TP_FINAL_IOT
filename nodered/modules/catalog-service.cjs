'use strict';

class CatalogServiceError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'CatalogServiceError';
    this.code = code;
    this.status = status;
  }
}

function createCatalogService(database) {
  if (!database || typeof database.query !== 'function') throw new TypeError('Se requiere un cliente con query()');

  return Object.freeze({
    async listCatalog({ limit = 25 } = {}) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        throw new CatalogServiceError('INVALID_LIMIT', 'El límite debe estar entre 1 y 100.');
      }
      const result = await database.query(`
        SELECT
          p.id::text AS id,
          p.name,
          p.description,
          jsonb_agg(jsonb_build_object(
            'id', pv.id::text,
            'name', pv.name,
            'unit', pv.unit_label,
            'price', pv.current_price::text,
            'currency', pv.currency,
            'stockQuantity', pv.stock_quantity::text,
            'version', pv.version
          ) ORDER BY pv.name, pv.id) AS variants
        FROM products AS p
        JOIN product_variants AS pv
          ON pv.product_id = p.id
         AND pv.active = true
         AND pv.deleted_at IS NULL
        WHERE p.active = true
          AND p.deleted_at IS NULL
        GROUP BY p.id, p.name, p.description
        ORDER BY p.name, p.id
        LIMIT $1
      `, [limit]);
      return result.rows;
    },
  });
}

module.exports = { createCatalogService, CatalogServiceError };
