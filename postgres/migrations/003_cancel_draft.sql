-- V003: allow the WhatsApp customer to cancel only their own open draft.
-- Run through scripts/migrate.cjs; applied migrations must remain immutable.

CREATE OR REPLACE FUNCTION public.cancel_customer_draft(
    p_customer_id UUID,
    p_order_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_order orders%ROWTYPE;
BEGIN
    SELECT * INTO v_order
    FROM orders
    WHERE id = p_order_id AND customer_id = p_customer_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'order not found' USING ERRCODE = 'P0002';
    END IF;

    -- A repeated cancellation is safe and does not increment the version again.
    IF v_order.status = 'CANCELLED' THEN
        RETURN v_order.id;
    END IF;

    IF v_order.status NOT IN ('DRAFT', 'PENDING_CONFIRMATION') THEN
        RAISE EXCEPTION 'order is not cancellable' USING ERRCODE = '55000';
    END IF;

    UPDATE orders
    SET status = 'CANCELLED',
        cancelled_at = now(),
        updated_at = now(),
        version = version + 1
    WHERE id = p_order_id;

    RETURN v_order.id;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_customer_draft(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_customer_draft(UUID, UUID) TO business_app;
