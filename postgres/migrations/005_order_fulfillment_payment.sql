-- V005: require delivery/pickup and an accepted payment method before confirmation.
ALTER TABLE orders
    ADD COLUMN fulfillment_method TEXT
        CHECK (fulfillment_method IN ('HOME_DELIVERY','STORE_PICKUP')),
    ADD COLUMN delivery_address VARCHAR(500),
    ADD COLUMN payment_method VARCHAR(40)
        CHECK (payment_method ~ '^[A-Z][A-Z0-9_]{1,39}$'),
    ADD CONSTRAINT orders_fulfillment_address_check CHECK (
        fulfillment_method IS DISTINCT FROM 'HOME_DELIVERY'
        OR (delivery_address IS NOT NULL AND length(btrim(delivery_address)) >= 5)
    );

INSERT INTO business_settings(setting_key, setting_value) VALUES
    ('payment_methods', '[{"code":"CASH","label":"Efectivo"},{"code":"BANK_TRANSFER","label":"Transferencia"}]'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.set_customer_order_fulfillment(
    p_customer_id UUID,
    p_order_id UUID,
    p_fulfillment_method TEXT,
    p_delivery_address TEXT,
    p_payment_method TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_order orders%ROWTYPE;
    v_payment_methods JSONB;
BEGIN
    IF p_fulfillment_method NOT IN ('HOME_DELIVERY','STORE_PICKUP') THEN
        RAISE EXCEPTION 'invalid fulfillment method' USING ERRCODE = '22023';
    END IF;
    IF p_fulfillment_method = 'HOME_DELIVERY'
       AND (p_delivery_address IS NULL OR length(btrim(p_delivery_address)) < 5 OR length(p_delivery_address) > 500) THEN
        RAISE EXCEPTION 'invalid delivery address' USING ERRCODE = '22023';
    END IF;
    IF p_fulfillment_method = 'STORE_PICKUP' AND p_delivery_address IS NOT NULL THEN
        RAISE EXCEPTION 'pickup must not include a delivery address' USING ERRCODE = '22023';
    END IF;

    SELECT setting_value INTO v_payment_methods
    FROM business_settings WHERE setting_key = 'payment_methods';
    IF jsonb_typeof(v_payment_methods) <> 'array'
       OR NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(v_payment_methods) AS methods(value)
         WHERE value->>'code' = p_payment_method
       ) THEN
        RAISE EXCEPTION 'payment method is not accepted' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_order FROM orders
    WHERE id = p_order_id AND customer_id = p_customer_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'order not found' USING ERRCODE = 'P0002'; END IF;
    IF v_order.status <> 'DRAFT' THEN RAISE EXCEPTION 'order is not editable' USING ERRCODE = '55000'; END IF;

    UPDATE orders SET
        fulfillment_method = p_fulfillment_method,
        delivery_address = CASE WHEN p_fulfillment_method = 'HOME_DELIVERY' THEN btrim(p_delivery_address) ELSE NULL END,
        payment_method = p_payment_method,
        updated_at = now(),
        version = version + 1
    WHERE id = p_order_id;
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

REVOKE ALL ON FUNCTION public.set_customer_order_fulfillment(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_customer_order_fulfillment(UUID, UUID, TEXT, TEXT, TEXT) TO business_app;
