'use strict';

const { normalizeQuantity } = require('./order-service.cjs');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_CATALOG_OPTIONS = 20;

function normalizeCommand(value) {
  return typeof value === 'string'
    ? value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    : '';
}

function messageTimestampMs(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  return timestamp >= 1_000_000_000_000 ? timestamp : timestamp * 1000;
}

function isStartIntent(value) {
  const text = normalizeCommand(value)
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return false;
  if (/^(?:HOLA|BUENAS?|BUEN DIA|BUENOS DIAS|BUENAS TARDES|BUENAS NOCHES)(?:\s|$)/.test(text)) return true;
  if (/^(?:MENU|CATALOGO|CARTA|LISTA DE PRECIOS|PRODUCTOS)$/.test(text)) return true;

  const catalogTopic = /\b(?:MENU|CATALOGO|CARTA|LISTA DE PRECIOS|PRODUCTOS)\b/;
  const catalogRequest = /\b(?:PASAR|PASES|PASAS|MOSTRAR|MUESTRA|VER|CONSULTAR|COMPARTIR|MANDAR|ENVIA|VENDEN|VENDES|OFRECEN|OFRECES|TIENEN|TENES)\b/;
  if (catalogTopic.test(text) && catalogRequest.test(text)) return true;
  if (/\bQUE (?:TIENEN|TENES|VENDEN|VENDES|OFRECEN|OFRECES)\b/.test(text)) return true;

  const purchaseRequest = /\b(?:QUIERO|QUISIERA|ME GUSTARIA|VOY A|PUEDO|PODRIA|ME INTERESA|NECESITO|PARA)\b.{0,70}\b(?:PEDIR|PEDIDO|COMPRAR|COMPRA|ENCARGAR|ENCARGO)\b/;
  return purchaseRequest.test(text);
}

function safeLabel(value, fallback = '') {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
    : fallback;
}

function normalizeAddress(value) {
  if (typeof value !== 'string') return null;
  const address = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return address.length >= 5 && address.length <= 500 ? address : null;
}

function createConversationService(database) {
  if (!database || typeof database.connect !== 'function') throw new TypeError('Se requiere un pool PostgreSQL con connect()');

  async function setConversation(client, conversationId, state, context) {
    await client.query(`
      UPDATE conversations
      SET state = $1, context = $2::jsonb, updated_at = now()
      WHERE id = $3::uuid
    `, [state, JSON.stringify(context), conversationId]);
  }

  async function queueReply(client, event, customerId, phone, text) {
    if (typeof text !== 'string' || !text.trim()) return;
    await client.query(`
      INSERT INTO outbound_messages(
        idempotency_key, customer_id, destination_e164, message_type, message_text
      ) VALUES ($1, $2::uuid, $3, 'BOT_REPLY', $4)
      ON CONFLICT (idempotency_key) DO NOTHING
    `, [`inbound-reply:${event.id}`, customerId, phone, text.slice(0, 4000)]);
  }

  async function getOrCreateDraft(client, phone, displayName) {
    const setting = await client.query(`
      SELECT setting_value #>> '{}' AS currency
      FROM business_settings WHERE setting_key = 'currency'
    `);
    const currency = setting.rows[0]?.currency || 'ARS';
    const result = await client.query(
      'SELECT public.get_or_create_customer_draft($1::text, $2, $3) AS order_id',
      [phone, displayName, currency],
    );
    return result.rows[0].order_id;
  }

  async function getPaymentOptions(client) {
    const result = await client.query(`
      SELECT setting_value AS methods FROM business_settings WHERE setting_key = 'payment_methods'
    `);
    const methods = Array.isArray(result.rows[0]?.methods) ? result.rows[0].methods : [];
    return methods.filter((method) => method && typeof method.code === 'string'
      && /^[A-Z][A-Z0-9_]{1,39}$/.test(method.code) && typeof method.label === 'string'
      && method.label.trim()).slice(0, 9).map((method) => ({ code: method.code, label: safeLabel(method.label) }));
  }

  function paymentOptionsText(options) {
    return ['¿Cómo prefieres pagar?', ...options.map((option, index) => `${index + 1}. ${option.label}`), '', 'Responde con el número de la opción.'].join('\n');
  }

  async function showCatalog(client, event, customerId, phone, displayName, conversationId, { includeCart = false } = {}) {
    const orderId = await getOrCreateDraft(client, phone, displayName);
    const orderResult = await client.query(
      'SELECT id::text AS id, status FROM orders WHERE id = $1::uuid AND customer_id = $2::uuid',
      [orderId, customerId],
    );
    const order = orderResult.rows[0];
    if (!order || order.status !== 'DRAFT') {
      await setConversation(client, conversationId, 'START', {});
      await queueReply(client, event, customerId, phone,
        'Tu pedido actual no está abierto para cambios. Si necesitas ayuda, comunícate con el negocio.');
      return;
    }

    const result = await client.query(`
      SELECT pv.id::text AS variant_id, p.name AS product_name, pv.name AS variant_name,
             pv.unit_label, pv.current_price::text AS price, pv.currency,
             pv.stock_quantity::text AS stock_quantity
      FROM products AS p
      JOIN product_variants AS pv ON pv.product_id = p.id
      WHERE p.active = true AND p.deleted_at IS NULL
        AND pv.active = true AND pv.deleted_at IS NULL
        AND (pv.stock_quantity IS NULL OR pv.stock_quantity > 0)
      ORDER BY p.name, pv.name, pv.id
      LIMIT $1
    `, [MAX_CATALOG_OPTIONS]);
    if (!result.rows.length) {
      await setConversation(client, conversationId, 'START', { orderId });
      await queueReply(client, event, customerId, phone,
        'Todavía no hay productos disponibles. Vuelve a escribir MENU más tarde.');
      return;
    }

    const options = result.rows.map((row) => ({
      variantId: row.variant_id,
      label: `${safeLabel(row.product_name, 'Producto')} · ${safeLabel(row.variant_name, 'Variante')} (${safeLabel(row.unit_label, 'unidad')})`,
      price: row.price,
      currency: row.currency,
      stockQuantity: row.stock_quantity,
    }));
    const lines = options.map((option, index) =>
      `${index + 1}. ${option.label} — ${option.currency} ${option.price}${option.stockQuantity === null ? '' : ` · Disponible: ${option.stockQuantity}`}`);
    const catalogText = [
      'Catálogo disponible:',
      ...lines,
      '',
      'Responde con el número de la presentación que quieres agregar. Puedes elegir varios productos, uno después del otro.',
      'Cuando termines de agregar productos, escribe TERMINAR.',
      'Comandos: MENU, TERMINAR, CANCELAR, AYUDA.',
    ].join('\n');
    let response = catalogText;
    if (includeCart) {
      const summary = await cartSummary(client, orderId, customerId);
      if (summary?.items.length) response = `${summary.text}\n\n${catalogText}`;
    }
    await setConversation(client, conversationId, 'CHOOSING_VARIANT', { orderId, options });
    await queueReply(client, event, customerId, phone, response.slice(0, 4000));
  }

  async function cartSummary(client, orderId, customerId) {
    const orderResult = await client.query(`
      SELECT status, version, currency, total_amount::text AS total_amount
      FROM orders WHERE id = $1::uuid AND customer_id = $2::uuid
    `, [orderId, customerId]);
    const order = orderResult.rows[0];
    if (!order) return null;
    const itemsResult = await client.query(`
      SELECT product_name_snapshot, variant_name_snapshot, unit_label_snapshot,
             quantity::text AS quantity, subtotal::text AS subtotal, currency
      FROM order_items WHERE order_id = $1::uuid ORDER BY created_at, id
    `, [orderId]);
    const lines = itemsResult.rows.map((item) =>
      `• ${item.quantity} ${safeLabel(item.unit_label_snapshot)} ${safeLabel(item.product_name_snapshot)} — ${safeLabel(item.variant_name_snapshot)}: ${item.currency} ${item.subtotal}`);
    return { order, items: itemsResult.rows, text: [
      'Tu pedido hasta ahora:',
      ...lines,
      `Total: ${order.currency} ${order.total_amount}`,
      '',
      'Antes de confirmar, indica cómo recibirás y cómo pagarás.',
    ].join('\n') };
  }

  async function cancelDraft(client, orderId, customerId) {
    await client.query('SELECT public.cancel_customer_draft($1::uuid, $2::uuid)', [customerId, orderId]);
  }

  async function beginFulfillment(client, event, customerId, phone, conversationId, orderId) {
    if (typeof orderId !== 'string' || !UUID.test(orderId)) {
      await queueReply(client, event, customerId, phone, 'No encuentro el pedido abierto. Escribe MENU para empezar de nuevo.');
      await setConversation(client, conversationId, 'START', {});
      return;
    }
    const summary = await cartSummary(client, orderId, customerId);
    if (!summary?.items.length) {
      await queueReply(client, event, customerId, phone, 'Todavía no agregaste productos. Elige una presentación del catálogo o escribe CANCELAR.');
      return;
    }
    await setConversation(client, conversationId, 'CHOOSING_FULFILLMENT', { orderId });
    await queueReply(client, event, customerId, phone,
      `${summary.text}\n\n¿Cómo deseas recibirlo?\n1. Envío a domicilio\n2. Retiro por la tienda`);
  }

  async function processMessage(client, event) {
    const normalized = event.normalized_payload;
    const inboundAt = messageTimestampMs(normalized.messageTimestamp);
    if (inboundAt !== null) {
      const latestReply = await client.query(`
        SELECT created_at
        FROM outbound_messages
        WHERE destination_e164 = $1 AND message_type = 'BOT_REPLY'
        ORDER BY created_at DESC, id DESC
        LIMIT 1
      `, [normalized.phoneE164]);
      const replyAt = latestReply.rows[0]?.created_at instanceof Date
        ? latestReply.rows[0].created_at.getTime()
        : Date.parse(latestReply.rows[0]?.created_at);
      // WhatsApp can replay messages received before the latest bot prompt during sync.
      // Ignore those historical inputs, allowing a small clock/precision tolerance.
      if (Number.isFinite(replyAt) && inboundAt < replyAt - 5000) return null;
    }

    const displayName = safeLabel(normalized.senderName, '') || null;
    const customerResult = await client.query(`
      INSERT INTO customers(phone_e164, display_name)
      VALUES ($1, $2)
      ON CONFLICT (phone_e164) DO UPDATE
        SET display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), customers.display_name),
            updated_at = now()
        WHERE customers.active = true AND customers.deleted_at IS NULL
      RETURNING id::text AS id
    `, [normalized.phoneE164, displayName]);
    const customerId = customerResult.rows[0]?.id;
    if (!customerId) return null;

    await client.query('INSERT INTO conversations(customer_id) VALUES ($1::uuid) ON CONFLICT (customer_id) DO NOTHING', [customerId]);
    const conversationResult = await client.query(`
      SELECT id::text AS id, state, context
      FROM conversations WHERE customer_id = $1::uuid FOR UPDATE
    `, [customerId]);
    const conversation = conversationResult.rows[0];
    const context = conversation.context && typeof conversation.context === 'object' && !Array.isArray(conversation.context)
      ? conversation.context
      : {};
    const text = typeof normalized.messageText === 'string' ? normalized.messageText.trim() : '';
    const command = normalizeCommand(text);
    const phone = normalized.phoneE164;

    await client.query('UPDATE conversations SET last_inbound_at = now() WHERE id = $1::uuid', [conversation.id]);

    if (!text) return customerId;

    if (command === 'AYUDA') {
      await queueReply(client, event, customerId, phone,
        'Puedo mostrar el catálogo y registrar un pedido. Escribe MENU para empezar, CANCELAR para cancelar el borrador o AYUDA para ver estos comandos.');
      return customerId;
    }

    if (command === 'ASESOR') {
      await queueReply(client, event, customerId, phone,
        'La derivación automática a una persona todavía no está configurada. Puedes dejar tu consulta y escribir MENU para ver el catálogo.');
      return customerId;
    }

    if (command === 'CANCELAR') {
      let orderId = typeof context.orderId === 'string' && UUID.test(context.orderId) ? context.orderId : null;
      if (!orderId) {
        const open = await client.query(`
          SELECT id::text AS id FROM orders
          WHERE customer_id = $1::uuid AND status IN ('DRAFT','PENDING_CONFIRMATION')
          ORDER BY created_at DESC LIMIT 1 FOR UPDATE
        `, [customerId]);
        orderId = open.rows[0]?.id || null;
      } else {
        const contextualOpen = await client.query(`
          SELECT id::text AS id FROM orders
          WHERE id = $1::uuid AND customer_id = $2::uuid
            AND status IN ('DRAFT','PENDING_CONFIRMATION')
          FOR UPDATE
        `, [orderId, customerId]);
        orderId = contextualOpen.rows[0]?.id || null;
        if (!orderId) {
          const open = await client.query(`
            SELECT id::text AS id FROM orders
            WHERE customer_id = $1::uuid AND status IN ('DRAFT','PENDING_CONFIRMATION')
            ORDER BY created_at DESC LIMIT 1 FOR UPDATE
          `, [customerId]);
          orderId = open.rows[0]?.id || null;
        }
      }
      if (!orderId) {
        await setConversation(client, conversation.id, 'START', {});
        await queueReply(client, event, customerId, phone, 'No tienes un pedido abierto para cancelar. Escribe MENU para comenzar.');
      } else {
        await cancelDraft(client, orderId, customerId);
        await setConversation(client, conversation.id, 'START', {});
        await queueReply(client, event, customerId, phone, 'El borrador fue cancelado. Escribe MENU cuando quieras empezar otro pedido.');
      }
      return customerId;
    }

    if (command === 'MENU' || (conversation.state === 'START' && isStartIntent(text))) {
      await showCatalog(client, event, customerId, phone, displayName, conversation.id);
      return customerId;
    }

    if (conversation.state === 'START') return customerId;

    if (conversation.state === 'CHOOSING_VARIANT') {
      if (['TERMINAR', 'FINALIZAR', 'LISTO'].includes(command)) {
        await beginFulfillment(client, event, customerId, phone, conversation.id, context.orderId);
        return customerId;
      }
      const options = Array.isArray(context.options) ? context.options : [];
      const selected = /^[1-9][0-9]?$/.test(text) ? options[Number(text) - 1] : null;
      if (!selected || typeof selected.variantId !== 'string' || !UUID.test(selected.variantId)) {
        await queueReply(client, event, customerId, phone, 'No reconozco esa opción. Responde con uno de los números del catálogo o escribe MENU.');
        return customerId;
      }
      await setConversation(client, conversation.id, 'ENTER_QUANTITY', {
        orderId: context.orderId,
        variantId: selected.variantId,
        variantLabel: selected.label,
      });
      await queueReply(client, event, customerId, phone, `¿Qué cantidad de ${selected.label} quieres agregar? Usa punto para decimales, por ejemplo 1.5.`);
      return customerId;
    }

    if (conversation.state === 'ENTER_QUANTITY') {
      let quantity;
      try { quantity = normalizeQuantity(text); }
      catch {
        await queueReply(client, event, customerId, phone, 'La cantidad no es válida. Envía un número mayor que cero con hasta 3 decimales, por ejemplo 1.5.');
        return customerId;
      }
      if (typeof context.orderId !== 'string' || !UUID.test(context.orderId)
          || typeof context.variantId !== 'string' || !UUID.test(context.variantId)) {
        await setConversation(client, conversation.id, 'START', {});
        await queueReply(client, event, customerId, phone, 'Se perdió el detalle de la selección. Escribe MENU para empezar nuevamente.');
        return customerId;
      }
      await client.query('SAVEPOINT add_variant_item');
      try {
        await client.query(
          'SELECT public.add_variant_to_draft($1::uuid, $2::uuid, $3::uuid, $4::numeric)',
          [customerId, context.orderId, context.variantId, quantity],
        );
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT add_variant_item');
        await client.query('RELEASE SAVEPOINT add_variant_item');
        if (error?.code === 'P0001' && error?.message === 'INSUFFICIENT_STOCK') {
          await setConversation(client, conversation.id, 'START', {});
          await queueReply(client, event, customerId, phone,
            'La cantidad solicitada ya no está disponible. Escribe MENU para consultar el catálogo actualizado.');
          return customerId;
        }
        if (['P0002', '55000', '22023'].includes(error?.code)) {
          await setConversation(client, conversation.id, 'START', {});
          await queueReply(client, event, customerId, phone, 'No pude agregar esa presentación porque ya no está disponible. Escribe MENU para ver el catálogo actualizado.');
          return customerId;
        }
        throw error;
      }
      await client.query('RELEASE SAVEPOINT add_variant_item');
      const summary = await cartSummary(client, context.orderId, customerId);
      if (!summary) throw new Error('order disappeared while summarizing cart');
      await showCatalog(client, event, customerId, phone, displayName, conversation.id, { includeCart: true });
      return customerId;
    }

    if (conversation.state === 'CHOOSING_FULFILLMENT') {
      const fulfillmentMethod = ['1', 'ENVIO', 'DOMICILIO', 'A DOMICILIO'].includes(command) ? 'HOME_DELIVERY'
        : ['2', 'RETIRO', 'RETIRAR', 'TIENDA', 'RETIRAR EN TIENDA'].includes(command) ? 'STORE_PICKUP' : null;
      if (!fulfillmentMethod) {
        await queueReply(client, event, customerId, phone, 'Responde 1 para envío a domicilio o 2 para retirar por la tienda.');
        return customerId;
      }
      if (fulfillmentMethod === 'HOME_DELIVERY') {
        await setConversation(client, conversation.id, 'ENTER_DELIVERY_ADDRESS', { orderId: context.orderId, fulfillmentMethod });
        await queueReply(client, event, customerId, phone, 'Escribe la dirección completa para el envío a domicilio (calle, número, localidad y, si hace falta, piso/departamento).');
        return customerId;
      }
      const paymentOptions = await getPaymentOptions(client);
      if (!paymentOptions.length) {
        await queueReply(client, event, customerId, phone, 'El negocio todavía no configuró sus métodos de pago. Escribe ASESOR para recibir ayuda.');
        return customerId;
      }
      await setConversation(client, conversation.id, 'CHOOSING_PAYMENT', {
        orderId: context.orderId, fulfillmentMethod, deliveryAddress: null, paymentOptions,
      });
      await queueReply(client, event, customerId, phone, paymentOptionsText(paymentOptions));
      return customerId;
    }

    if (conversation.state === 'ENTER_DELIVERY_ADDRESS') {
      const address = normalizeAddress(text);
      if (!address) {
        await queueReply(client, event, customerId, phone, 'No pude interpretar la dirección. Envíala en un solo mensaje (calle, número y localidad; hasta 500 caracteres).');
        return customerId;
      }
      const paymentOptions = await getPaymentOptions(client);
      if (!paymentOptions.length) {
        await queueReply(client, event, customerId, phone, 'El negocio todavía no configuró sus métodos de pago. Escribe ASESOR para recibir ayuda.');
        return customerId;
      }
      await setConversation(client, conversation.id, 'CHOOSING_PAYMENT', {
        orderId: context.orderId, fulfillmentMethod: 'HOME_DELIVERY', deliveryAddress: address, paymentOptions,
      });
      await queueReply(client, event, customerId, phone, paymentOptionsText(paymentOptions));
      return customerId;
    }

    if (conversation.state === 'CHOOSING_PAYMENT') {
      const options = Array.isArray(context.paymentOptions) ? context.paymentOptions : [];
      const selected = /^[1-9]$/.test(text) ? options[Number(text) - 1] : null;
      if (!selected || typeof context.orderId !== 'string' || !UUID.test(context.orderId)) {
        await queueReply(client, event, customerId, phone, `${paymentOptionsText(options)}\n\nTambién puedes escribir CANCELAR.`.slice(0, 4000));
        return customerId;
      }
      try {
        await client.query(
          'SELECT public.set_customer_order_fulfillment($1::uuid, $2::uuid, $3::text, $4::text, $5::text)',
          [customerId, context.orderId, context.fulfillmentMethod, context.deliveryAddress, selected.code],
        );
      } catch (error) {
        if (['P0002', '55000', '22023'].includes(error?.code)) {
          await setConversation(client, conversation.id, 'START', {});
          await queueReply(client, event, customerId, phone, 'No pude guardar los datos de entrega y pago. Escribe MENU para volver a intentarlo.');
          return customerId;
        }
        throw error;
      }
      const summary = await cartSummary(client, context.orderId, customerId);
      if (!summary) throw new Error('order disappeared while summarizing cart');
      const fulfillmentText = context.fulfillmentMethod === 'HOME_DELIVERY'
        ? `Envío a domicilio · ${context.deliveryAddress}` : 'Retiro por la tienda';
      await setConversation(client, conversation.id, 'REVIEWING_CART', { orderId: context.orderId });
      await queueReply(client, event, customerId, phone, [
        summary.text,
        `Entrega: ${fulfillmentText}`,
        `Forma de pago: ${selected.label}`,
        '',
        'Escribe CONFIRMAR para confirmar, MENU para agregar otro producto o CANCELAR para cancelar.',
      ].join('\n'));
      return customerId;
    }

    if (conversation.state === 'REVIEWING_CART') {
      if (command === 'CONFIRMAR') {
        if (typeof context.orderId !== 'string' || !UUID.test(context.orderId)) {
          await setConversation(client, conversation.id, 'START', {});
          await queueReply(client, event, customerId, phone, 'No encuentro el borrador para confirmar. Escribe MENU para revisar el catálogo.');
          return customerId;
        }
        const orderResult = await client.query(`
          SELECT version, status FROM orders
          WHERE id = $1::uuid AND customer_id = $2::uuid FOR UPDATE
        `, [context.orderId, customerId]);
        const order = orderResult.rows[0];
        if (!order || order.status !== 'DRAFT') {
          await setConversation(client, conversation.id, 'START', {});
          await queueReply(client, event, customerId, phone, 'El borrador ya no está disponible. Escribe MENU para comenzar otro pedido.');
          return customerId;
        }
        await client.query('SAVEPOINT confirm_order_stock');
        try {
          await client.query(
            'SELECT public.confirm_draft_order($1::uuid, $2::uuid, $3::integer)',
            [customerId, context.orderId, order.version],
          );
        } catch (error) {
          await client.query('ROLLBACK TO SAVEPOINT confirm_order_stock');
          await client.query('RELEASE SAVEPOINT confirm_order_stock');
          if (error?.code === 'P0001' && error?.message === 'INSUFFICIENT_STOCK') {
            await queueReply(client, event, customerId, phone,
              'No hay stock suficiente para confirmar uno o más productos. El pedido sigue sin confirmarse y no se descontó ninguna unidad. Puedes intentar CONFIRMAR más tarde o CANCELAR el pedido.');
            return customerId;
          }
          throw error;
        }
        await client.query('RELEASE SAVEPOINT confirm_order_stock');
        await setConversation(client, conversation.id, 'START', {});
        return customerId;
      }
      if (command !== 'MENU') {
        await queueReply(client, event, customerId, phone, 'Escribe CONFIRMAR para cerrar el pedido, MENU para agregar otro producto o CANCELAR para descartarlo.');
        return customerId;
      }
    }

    await showCatalog(client, event, customerId, phone, displayName, conversation.id);
    return customerId;
  }

  return Object.freeze({
    async processNext() {
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query(`
          SELECT id::text AS id, instance, normalized_payload, attempt_count
          FROM inbound_events
          WHERE status IN ('RECEIVED','FAILED') AND next_attempt_at <= now()
          ORDER BY received_at, id
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        `);
        const event = result.rows[0];
        if (!event) {
          await client.query('COMMIT');
          return Object.freeze({ processed: false, idle: true });
        }

        await client.query(`
          UPDATE inbound_events
          SET status = 'PROCESSING', attempt_count = attempt_count + 1
          WHERE id = $1::uuid
        `, [event.id]);
        await client.query('SAVEPOINT conversation_work');

        try {
          const customerId = await processMessage(client, event);
          await client.query(`
            UPDATE inbound_events
            SET status = 'PROCESSED', customer_id = $1::uuid, processed_at = now(), last_error_code = NULL
            WHERE id = $2::uuid
          `, [customerId, event.id]);
          await client.query('RELEASE SAVEPOINT conversation_work');
          await client.query('COMMIT');
          return Object.freeze({ processed: true, eventId: event.id });
        } catch (error) {
          await client.query('ROLLBACK TO SAVEPOINT conversation_work');
          await client.query(`
            UPDATE inbound_events
            SET status = 'FAILED',
                next_attempt_at = now() + make_interval(secs => LEAST(3600, (5 * power(2, LEAST(attempt_count, 9)))::integer)),
                last_error_code = $1
            WHERE id = $2::uuid
          `, [typeof error?.code === 'string' ? error.code.slice(0, 80) : 'CONVERSATION_ERROR', event.id]);
          await client.query('RELEASE SAVEPOINT conversation_work');
          await client.query('COMMIT');
          return Object.freeze({ processed: false, retrying: true, eventId: event.id });
        }
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
  });
}

module.exports = { createConversationService, normalizeCommand, normalizeAddress };
