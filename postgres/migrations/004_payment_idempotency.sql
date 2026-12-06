-- V004: make payment creation safe to retry from the administration panel.
ALTER TABLE payments ADD COLUMN idempotency_key UUID;
CREATE UNIQUE INDEX payments_idempotency_key_idx
    ON payments(idempotency_key)
    WHERE idempotency_key IS NOT NULL;
