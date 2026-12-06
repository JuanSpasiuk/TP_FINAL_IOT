-- Datos ficticios, aislados por nombre/nota y teléfono no asignable (NANP 999).
-- No crea conversaciones ni mensajes de salida. Puede ejecutarse varias veces.
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.customers
    WHERE phone_e164 IN ('+19990000001', '+19990000002', '+19990000003', '+19990000004', '+19990000005')
      AND (display_name IS NULL OR display_name NOT LIKE 'DEMO · Métricas%')
  ) THEN
    RAISE EXCEPTION 'Un teléfono reservado para demo ya pertenece a un registro no demo';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.customers
    WHERE id IN (
      '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004',
      '10000000-0000-4000-8000-000000000005'
    ) AND (display_name IS NULL OR display_name NOT LIKE 'DEMO · Métricas%')
  ) THEN
    RAISE EXCEPTION 'Un identificador reservado para demo ya pertenece a un registro no demo';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders
    WHERE id IN (
      '20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002',
      '20000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000004',
      '20000000-0000-4000-8000-000000000005'
    ) AND (notes IS NULL OR notes NOT LIKE 'DEMO: Métricas%')
  ) THEN
    RAISE EXCEPTION 'Un identificador reservado para demo ya pertenece a un pedido no demo';
  END IF;
END;
$$;

INSERT INTO public.customers (id, phone_e164, display_name, active, created_at, updated_at) VALUES
  ('10000000-0000-4000-8000-000000000001', '+19990000001', 'DEMO · Métricas 01', true, now() - interval '20 days', now()),
  ('10000000-0000-4000-8000-000000000002', '+19990000002', 'DEMO · Métricas 02', true, now() - interval '15 days', now()),
  ('10000000-0000-4000-8000-000000000003', '+19990000003', 'DEMO · Métricas 03', true, now() - interval '10 days', now()),
  ('10000000-0000-4000-8000-000000000004', '+19990000004', 'DEMO · Métricas 04', true, now() - interval '5 days', now()),
  ('10000000-0000-4000-8000-000000000005', '+19990000005', 'DEMO · Métricas 05', true, now() - interval '2 days', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.orders (
  id, customer_id, status, notes, currency, total_amount, version,
  created_at, updated_at, confirmed_at, cancelled_at, delivered_at
) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'CONFIRMED', 'DEMO: Métricas · pedido ficticio 01', 'ARS', 0, 2, now() - interval '1 day', now(), now() - interval '1 day' + interval '1 minute', null, null),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'DELIVERED', 'DEMO: Métricas · pedido ficticio 02', 'ARS', 0, 3, now() - interval '4 days', now(), now() - interval '4 days' + interval '1 minute', null, now() - interval '3 days'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', 'PENDING_CONFIRMATION', 'DEMO: Métricas · pedido ficticio 03', 'ARS', 0, 2, now() - interval '8 days', now(), null, null, null),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004', 'CANCELLED', 'DEMO: Métricas · pedido ficticio 04', 'ARS', 0, 2, now() - interval '15 days', now(), null, now() - interval '14 days', null),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000005', 'DRAFT', 'DEMO: Métricas · pedido ficticio 05', 'ARS', 0, 1, now() - interval '21 days', now(), null, null, null)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.order_items (
  id, order_id, variant_id, product_name_snapshot, variant_name_snapshot,
  unit_label_snapshot, quantity, unit_price, currency, subtotal
) VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', null, 'Artículo DEMO', 'Muestra para métricas 01', 'unidad', 2, 1550.00, 'ARS', 3100.00),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', null, 'Artículo DEMO', 'Muestra para métricas 02', 'unidad', 1, 2800.00, 'ARS', 2800.00),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003', null, 'Artículo DEMO', 'Muestra para métricas 03', 'unidad', 3, 1300.00, 'ARS', 3900.00),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004', null, 'Artículo DEMO', 'Muestra para métricas 04', 'unidad', 1, 2150.00, 'ARS', 2150.00),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000005', null, 'Artículo DEMO', 'Muestra para métricas 05', 'unidad', 2, 3400.00, 'ARS', 6800.00)
ON CONFLICT (id) DO NOTHING;

UPDATE public.orders o
SET total_amount = totals.amount,
    updated_at = now()
FROM (
  SELECT order_id, sum(subtotal)::numeric(18,2) AS amount
  FROM public.order_items
  WHERE order_id IN (
    '20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000004',
    '20000000-0000-4000-8000-000000000005'
  )
  GROUP BY order_id
) totals
WHERE o.id = totals.order_id
  AND o.notes LIKE 'DEMO: Métricas%';

INSERT INTO public.audit_log (id, admin_user_id, action, resource_type, outcome, details)
VALUES (
  '40000000-0000-4000-8000-000000000001',
  (SELECT id FROM public.admin_users WHERE username = 'admin' LIMIT 1),
  'DEMO_METRICS_SEEDED', 'DEMO_DATASET', 'SUCCESS',
  '{"customers":5,"orders":5,"outbound_messages":0}'::jsonb
)
ON CONFLICT (id) DO NOTHING;

COMMIT;

SELECT status, count(*) AS demo_orders
FROM public.orders
WHERE notes LIKE 'DEMO: Métricas%'
GROUP BY status
ORDER BY status;
