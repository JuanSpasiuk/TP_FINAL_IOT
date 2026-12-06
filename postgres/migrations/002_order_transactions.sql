-- V002: transaction-safe primitives for the first order workflow.
-- Run through scripts/migrate.cjs; do not edit a migration after it is applied.

-- The migrator executes DDL as business_owner, so its login role needs no
-- persistent CREATE privilege on the public schema.
REVOKE CREATE ON SCHEMA public FROM business_migrator;

CREATE OR REPLACE FUNCTION public.get_or_create_customer_draft(
    p_phone_e164 TEXT,
    p_display_name TEXT DEFAULT NULL,
    p_currency TEXT DEFAULT 'ARS'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_customer_id UUID;
    v_order_id UUID;
BEGIN
    IF p_phone_e164 IS NULL OR p_phone_e164 !~ '^\+[1-9][0-9]{1,14}$' THEN
        RAISE EXCEPTION 'invalid phone' USING ERRCODE = '22023';
    END IF;
    IF p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$' THEN
        RAISE EXCEPTION 'invalid currency' USING ERRCODE = '22023';
    END IF;

    INSERT INTO customers(phone_e164, display_name)
    VALUES (p_phone_e164, NULLIF(left(trim(coalesce(p_display_name, '')), 150), ''))
    ON CONFLICT (phone_e164) DO UPDATE
        SET display_name = COALESCE(NULLIF(left(trim(coalesce(EXCLUDED.display_name, '')), 150), ''), customers.display_name),
            updated_at = now()
    RETURNING id INTO v_customer_id;

    INSERT INTO conversations(customer_id)
    VALUES (v_customer_id)
    ON CONFLICT (customer_id) DO NOTHING;

    SELECT id INTO v_order_id
    FROM orders
    WHERE customer_id = v_customer_id
      AND status IN ('DRAFT', 'PENDING_CONFIRMATION')
    FOR UPDATE;

    IF v_order_id IS NULL THEN
        INSERT INTO orders(customer_id, status, currency)
        VALUES (v_customer_id, 'DRAFT', p_currency)
        ON CONFLICT (customer_id) WHERE status IN ('DRAFT', 'PENDING_CONFIRMATION')
        DO NOTHING
        RETURNING id INTO v_order_id;

        IF v_order_id IS NULL THEN
            SELECT id INTO v_order_id
            FROM orders
            WHERE customer_id = v_customer_id
              AND status IN ('DRAFT', 'PENDING_CONFIRMATION')
            FOR UPDATE;
        END IF;
    END IF;

    RETURN v_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.add_variant_to_draft(
    p_customer_id UUID,
    p_order_id UUID,
    p_variant_id UUID,
    p_quantity NUMERIC
)
RETURNS NUMERIC(18,2)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_order orders%ROWTYPE;
    v_product_name TEXT;
    v_variant_name TEXT;
    v_unit_label TEXT;
    v_price NUMERIC(18,4);
    v_currency CHAR(3);
    v_subtotal NUMERIC(18,2);
BEGIN
    IF p_quantity IS NULL OR p_quantity <= 0 OR p_quantity > 999999999 THEN
        RAISE EXCEPTION 'invalid quantity' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_order FROM orders WHERE id = p_order_id AND customer_id = p_customer_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'order not found' USING ERRCODE = 'P0002'; END IF;
    IF v_order.status <> 'DRAFT' THEN RAISE EXCEPTION 'order is not editable' USING ERRCODE = '55000'; END IF;

    SELECT p.name, pv.name, pv.unit_label, pv.current_price, pv.currency
      INTO v_product_name, v_variant_name, v_unit_label, v_price, v_currency
    FROM product_variants pv
    JOIN products p ON p.id = pv.product_id
    WHERE pv.id = p_variant_id
      AND pv.active AND pv.deleted_at IS NULL
      AND p.active AND p.deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'variant unavailable' USING ERRCODE = 'P0002'; END IF;
    IF v_currency <> v_order.currency THEN RAISE EXCEPTION 'currency mismatch' USING ERRCODE = '22023'; END IF;

    INSERT INTO order_items(
        order_id, variant_id, product_name_snapshot, variant_name_snapshot,
        unit_label_snapshot, quantity, unit_price, currency, subtotal
    ) VALUES (
        p_order_id, p_variant_id, v_product_name, v_variant_name,
        v_unit_label, p_quantity, v_price, v_currency, round(p_quantity * v_price, 2)
    )
    ON CONFLICT (order_id, variant_id) DO UPDATE
      SET quantity = order_items.quantity + EXCLUDED.quantity,
          product_name_snapshot = EXCLUDED.product_name_snapshot,
          variant_name_snapshot = EXCLUDED.variant_name_snapshot,
          unit_label_snapshot = EXCLUDED.unit_label_snapshot,
          unit_price = EXCLUDED.unit_price,
          currency = EXCLUDED.currency,
          subtotal = round((order_items.quantity + EXCLUDED.quantity) * EXCLUDED.unit_price, 2);

    UPDATE orders
       SET total_amount = (SELECT COALESCE(sum(subtotal), 0) FROM order_items WHERE order_id = p_order_id),
           updated_at = now(),
           version = version + 1
     WHERE id = p_order_id
     RETURNING total_amount INTO v_subtotal;
    RETURN v_subtotal;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_draft_order(
    p_customer_id UUID,
    p_order_id UUID,
    p_expected_version INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_order orders%ROWTYPE;
    v_destination TEXT;
BEGIN
    SELECT * INTO v_order FROM orders WHERE id = p_order_id AND customer_id = p_customer_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'order not found' USING ERRCODE = 'P0002'; END IF;

    -- Repeated confirmation is safe and does not enqueue a second message.
    IF v_order.status = 'CONFIRMED' THEN RETURN v_order.id; END IF;
    IF v_order.status <> 'DRAFT' THEN RAISE EXCEPTION 'order is not confirmable' USING ERRCODE = '55000'; END IF;
    IF v_order.version <> p_expected_version THEN RAISE EXCEPTION 'order version conflict' USING ERRCODE = '40001'; END IF;
    IF NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = p_order_id) THEN
        RAISE EXCEPTION 'empty order' USING ERRCODE = '22023';
    END IF;

    SELECT phone_e164 INTO v_destination FROM customers WHERE id = v_order.customer_id;
    UPDATE orders
       SET status = 'CONFIRMED', confirmed_at = now(), updated_at = now(), version = version + 1
     WHERE id = p_order_id;

    INSERT INTO outbound_messages(
        idempotency_key, customer_id, destination_e164, message_type, message_text
    ) VALUES (
        'order-confirmed:' || v_order.id::text,
        v_order.customer_id,
        v_destination,
        'ORDER_CONFIRMED',
        'Tu pedido fue confirmado. Total: ' || v_order.currency || ' ' || v_order.total_amount::text
    ) ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN v_order.id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_customer_draft(TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.add_variant_to_draft(UUID, UUID, UUID, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.confirm_draft_order(UUID, UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_customer_draft(TEXT, TEXT, TEXT) TO business_app;
GRANT EXECUTE ON FUNCTION public.add_variant_to_draft(UUID, UUID, UUID, NUMERIC) TO business_app;
GRANT EXECUTE ON FUNCTION public.confirm_draft_order(UUID, UUID, INTEGER) TO business_app;
