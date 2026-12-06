'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMetricsAdminService, MetricsAdminServiceError } = require('../nodered/modules/metrics-admin-service.cjs');

test('resume pedidos por estado y completa días vacíos dentro del período', async () => {
  const calls = [];
  const service = createMetricsAdminService({
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (calls.length === 1) return { rows: [{ timezone: 'UTC' }] };
      if (/start_day/.test(sql)) return { rows: [{ start_day: '2026-12-01', end_day: '2026-12-07', active_customers: 4, new_customers: 2, orders_in_period: 3, open_orders: 1 }] };
      return { rows: [
        { day: '2026-12-01', status: 'DRAFT', order_count: 2 },
        { day: '2026-12-07', status: 'CONFIRMED', order_count: 1 },
      ] };
    },
  });

  const result = await service.getOverview({ days: 7 });

  assert.deepEqual(result.range, { days: 7, timezone: 'UTC', from: '2026-12-01', through: '2026-12-07' });
  assert.deepEqual(result.overview, { activeCustomers: 4, newCustomers: 2, ordersInPeriod: 3, openOrders: 1 });
  assert.equal(result.daily.length, 7);
  assert.deepEqual(result.daily.map((day) => day.total), [2, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(result.byStatus, { DRAFT: 2, PENDING_CONFIRMATION: 0, CONFIRMED: 1, CANCELLED: 0, DELIVERED: 0 });
  assert.deepEqual(calls[1].params, ['UTC', 7]);
  assert.deepEqual(calls[2].params, ['UTC', 7]);
  assert.match(calls[2].sql, /GROUP BY 1, 2/);
});

test('solo admite períodos declarados y rechaza zonas horarias inválidas', async () => {
  let calls = 0;
  const service = createMetricsAdminService({ query: async () => { calls++; return { rows: [{ timezone: 'UTC' }] }; } });
  await assert.rejects(service.getOverview({ days: 14 }), { code: 'INVALID_RANGE', status: 400 });
  assert.equal(calls, 0);

  const invalidTimezone = createMetricsAdminService({ query: async () => ({ rows: [{ timezone: 'Zona/Inventada' }] }) });
  await assert.rejects(invalidTimezone.getOverview(), { code: 'INVALID_TIMEZONE', status: 503 });
});
