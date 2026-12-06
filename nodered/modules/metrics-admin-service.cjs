'use strict';

const ALLOWED_DAYS = Object.freeze([7, 30, 90]);
const ORDER_STATUSES = Object.freeze(['DRAFT', 'PENDING_CONFIRMATION', 'CONFIRMED', 'CANCELLED', 'DELIVERED']);

class MetricsAdminServiceError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'MetricsAdminServiceError';
    this.code = code;
    this.status = status;
  }
}

function createMetricsAdminService(database) {
  if (!database || typeof database.query !== 'function') {
    throw new TypeError('Se requiere un cliente PostgreSQL con query()');
  }

  return Object.freeze({
    async getOverview({ days = 30 } = {}) {
      if (!ALLOWED_DAYS.includes(days)) {
        throw new MetricsAdminServiceError('INVALID_RANGE', 'El período debe ser de 7, 30 o 90 días.', 400);
      }

      const timezoneResult = await database.query(`
        SELECT COALESCE(
          (SELECT setting_value #>> '{}' FROM business_settings WHERE setting_key = 'business_timezone'),
          'UTC'
        ) AS timezone
      `);
      const timezone = timezoneResult.rows[0]?.timezone || 'UTC';
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: timezone });
      } catch {
        throw new MetricsAdminServiceError('INVALID_TIMEZONE', 'La zona horaria del negocio no es válida.', 503);
      }

      const [summaryResult, dailyResult] = await Promise.all([
        database.query(`
          SELECT
            to_char(timezone($1::text, now())::date - ($2::integer - 1), 'YYYY-MM-DD') AS start_day,
            to_char(timezone($1::text, now())::date, 'YYYY-MM-DD') AS end_day,
            (SELECT count(*)::integer FROM customers WHERE active = true AND deleted_at IS NULL) AS active_customers,
            (SELECT count(*)::integer FROM customers
             WHERE active = true AND deleted_at IS NULL
               AND timezone($1::text, created_at)::date >= timezone($1::text, now())::date - ($2::integer - 1)) AS new_customers,
            (SELECT count(*)::integer FROM orders
             WHERE timezone($1::text, created_at)::date >= timezone($1::text, now())::date - ($2::integer - 1)) AS orders_in_period,
            (SELECT count(*)::integer FROM orders
             WHERE status IN ('DRAFT', 'PENDING_CONFIRMATION', 'CONFIRMED')) AS open_orders
        `, [timezone, days]),
        database.query(`
          SELECT to_char(timezone($1::text, o.created_at)::date, 'YYYY-MM-DD') AS day,
                 o.status, count(*)::integer AS order_count
          FROM orders AS o
          WHERE timezone($1::text, o.created_at)::date
                BETWEEN timezone($1::text, now())::date - ($2::integer - 1)
                    AND timezone($1::text, now())::date
          GROUP BY 1, 2
          ORDER BY 1, 2
        `, [timezone, days]),
      ]);

      const summary = summaryResult.rows[0];
      if (!summary) throw new MetricsAdminServiceError('METRICS_UNAVAILABLE', 'No se pudieron calcular las métricas.', 503);
      const dailyByDate = new Map();
      const byStatus = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]));
      for (const row of dailyResult.rows) {
        const current = dailyByDate.get(row.day) || { day: row.day, total: 0, ...Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0])) };
        current[row.status] = row.order_count;
        current.total += row.order_count;
        byStatus[row.status] += row.order_count;
        dailyByDate.set(row.day, current);
      }

      const start = new Date(`${summary.start_day}T00:00:00.000Z`);
      const daily = Array.from({ length: days }, (_, index) => {
        const day = new Date(start.getTime() + index * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        return dailyByDate.get(day) || {
          day,
          total: 0,
          ...Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0])),
        };
      });

      return Object.freeze({
        range: Object.freeze({ days, timezone, from: summary.start_day, through: summary.end_day }),
        overview: Object.freeze({
          activeCustomers: summary.active_customers,
          newCustomers: summary.new_customers,
          ordersInPeriod: summary.orders_in_period,
          openOrders: summary.open_orders,
        }),
        byStatus: Object.freeze(byStatus),
        daily: Object.freeze(daily.map((entry) => Object.freeze(entry))),
      });
    },
  });
}

module.exports = { createMetricsAdminService, MetricsAdminServiceError, ALLOWED_DAYS, ORDER_STATUSES };
