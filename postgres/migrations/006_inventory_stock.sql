-- V006: optional per-variant stock tracking, atomic deduction at confirmation,
-- and restoration of previously deducted units when an administrator cancels.
ALTER TABLE product_variants
    ADD COLUMN stock_quantity NUMERIC(12,3)
        CHECK (stock_quantity IS NULL OR stock_quantity >= 0);

CREATE TABLE inventory_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
    order_id UUID REFERENCES orders(id) ON DELETE RESTRICT,
    movement_type TEXT NOT NULL CHECK (movement_type IN ('ORDER_DEDUCTION','ORDER_RESTOCK','STOCK_ADJUSTMENT')),
    quantity_delta NUMERIC(12,3) NOT NULL CHECK (quantity_delta <> 0),
    changed_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (
        (movement_type = 'ORDER_DEDUCTION' AND order_id IS NOT NULL AND quantity_delta < 0)
        OR (movement_type = 'ORDER_RESTOCK' AND order_id IS NOT NULL AND quantity_delta > 0)
        OR (movement_type = 'STOCK_ADJUSTMENT' AND order_id IS NULL)
    )
);
CREATE INDEX inventory_movements_variant_created_idx
    ON inventory_movements(variant_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX inventory_movements_order_variant_type_idx
    ON inventory_movements(order_id, variant_id, movement_type)
    WHERE order_id IS NOT NULL;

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
    v_stock_quantity NUMERIC(12,3);
    v_existing_quantity NUMERIC(12,3);
    v_subtotal NUMERIC(18,2);
BEGIN
    IF p_quantity IS NULL OR p_quantity <= 0 OR p_quantity > 999999999 THEN
        RAISE EXCEPTION 'invalid quantity' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_order FROM orders WHERE id = p_order_id AND customer_id = p_customer_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'order not found' USING ERRCODE = 'P0002'; END IF;
    IF v_order.status <> 'DRAFT' THEN RAISE EXCEPTION 'order is not editable' USING ERRCODE = '55000'; END IF;

    SELECT p.name, pv.name, pv.unit_label, pv.current_price, pv.currency, pv.stock_quantity
      INTO v_product_name, v_variant_name, v_unit_label, v_price, v_currency, v_stock_quantity
    FROM product_variants pv
    JOIN products p ON p.id = pv.product_id
    WHERE pv.id = p_variant_id
      AND pv.active AND pv.deleted_at IS NULL
      AND p.active AND p.deleted_at IS NULL
    FOR UPDATE OF pv;
    IF NOT FOUND THEN RAISE EXCEPTION 'variant unavailable' USING ERRCODE = 'P0002'; END IF;
    IF v_currency <> v_order.currency THEN RAISE EXCEPTION 'currency mismatch' USING ERRCODE = '22023'; END IF;

    IF v_stock_quantity IS NOT NULL THEN
        SELECT COALESCE(quantity, 0) INTO v_existing_quantity
        FROM order_items WHERE order_id = p_order_id AND variant_id = p_variant_id;
        v_existing_quantity := COALESCE(v_existing_quantity, 0);
        IF v_existing_quantity + p_quantity > v_stock_quantity THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INSUFFICIENT_STOCK';
        END IF;
    END IF;

    INSERT INTO order_items(
        order_id, variant_id, product_name_snapshot, variant_name_snapshot,
        unit_label_snapshot, quantity, unit_price, currency, subtotal
    ) VALUES (
        p_order_id, p_variant_id, v_product_name, v_variant_name, v_unit_label,
        p_quantity, v_price, v_currency, round(p_quantity * v_price, 2)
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
    v_item RECORD;
BEGIN
    SELECT * INTO v_order FROM orders WHERE id = p_order_id AND customer_id = p_customer_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'order not found' USING ERRCODE = 'P0002'; END IF;
    IF v_order.status = 'CONFIRMED' THEN RETURN v_order.id; END IF;
    IF v_order.status <> 'DRAFT' THEN RAISE EXCEPTION 'order is not confirmable' USING ERRCODE = '55000'; END IF;
    IF v_order.version <> p_expected_version THEN RAISE EXCEPTION 'order version conflict' USING ERRCODE = '40001'; END IF;
    IF v_order.fulfillment_method IS NULL OR v_order.payment_method IS NULL
       OR (v_order.fulfillment_method = 'HOME_DELIVERY' AND v_order.delivery_address IS NULL) THEN
        RAISE EXCEPTION 'order fulfillment and payment details are required' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = p_order_id) THEN
        RAISE EXCEPTION 'empty order' USING ERRCODE = '22023';
    END IF;

    -- Lock variants in stable order and decrement only tracked inventory.
    -- Any failure rolls the entire confirmation back, including prior loop updates.
    FOR v_item IN
        SELECT pv.id AS variant_id, pv.stock_quantity, oi.quantity,
               p.name AS product_name, pv.name AS variant_name
        FROM order_items AS oi
        JOIN product_variants AS pv ON pv.id = oi.variant_id
        JOIN products AS p ON p.id = pv.product_id
        WHERE oi.order_id = p_order_id
        ORDER BY pv.id
        FOR UPDATE OF pv
    LOOP
        IF v_item.stock_quantity IS NOT NULL THEN
            IF v_item.stock_quantity < v_item.quantity THEN
                RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INSUFFICIENT_STOCK';
            END IF;
            UPDATE product_variants
               SET stock_quantity = stock_quantity - v_item.quantity,
                   version = version + 1,
                   updated_at = now()
             WHERE id = v_item.variant_id;
            INSERT INTO inventory_movements(variant_id, order_id, movement_type, quantity_delta)
            VALUES (v_item.variant_id, p_order_id, 'ORDER_DEDUCTION', -v_item.quantity);
        END IF;
    END LOOP;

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

CREATE OR REPLACE FUNCTION public.restore_order_stock_on_cancel(p_order_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_variant RECORD;
    v_quantity NUMERIC(12,3);
BEGIN
    -- Draft cancellations have no ORDER_DEDUCTION row and therefore do nothing.
    -- A confirmed order returns only its own prior deduction, at most once.
    FOR v_variant IN
        SELECT pv.id AS variant_id
        FROM product_variants AS pv
        WHERE EXISTS (
            SELECT 1 FROM inventory_movements AS deduction
            WHERE deduction.order_id = p_order_id
              AND deduction.variant_id = pv.id
              AND deduction.movement_type = 'ORDER_DEDUCTION'
        )
          AND NOT EXISTS (
            SELECT 1 FROM inventory_movements AS restock
            WHERE restock.order_id = p_order_id
              AND restock.variant_id = pv.id
              AND restock.movement_type = 'ORDER_RESTOCK'
        )
        ORDER BY pv.id
        FOR UPDATE OF pv
    LOOP
        SELECT -sum(quantity_delta) INTO v_quantity
        FROM inventory_movements
        WHERE order_id = p_order_id
          AND variant_id = v_variant.variant_id
          AND movement_type = 'ORDER_DEDUCTION';

        UPDATE product_variants
           SET stock_quantity = stock_quantity + v_quantity,
               version = version + 1,
               updated_at = now()
         WHERE id = v_variant.variant_id AND stock_quantity IS NOT NULL;

        INSERT INTO inventory_movements(variant_id, order_id, movement_type, quantity_delta)
        VALUES (v_variant.variant_id, p_order_id, 'ORDER_RESTOCK', v_quantity);
    END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.add_variant_to_draft(UUID, UUID, UUID, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.confirm_draft_order(UUID, UUID, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.restore_order_stock_on_cancel(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_variant_to_draft(UUID, UUID, UUID, NUMERIC) TO business_app;
GRANT EXECUTE ON FUNCTION public.confirm_draft_order(UUID, UUID, INTEGER) TO business_app;
GRANT EXECUTE ON FUNCTION public.restore_order_stock_on_cancel(UUID) TO business_app;
