'use strict';

const loginView = document.querySelector('#login-view');
const adminView = document.querySelector('#admin-view');
const loginForm = document.querySelector('#login-form');
const loginButton = document.querySelector('#login-button');
const loginMessage = document.querySelector('#login-message');
const adminIdentity = document.querySelector('#admin-identity');
const catalogList = document.querySelector('#catalog-list');
const catalogMessage = document.querySelector('#catalog-message');
const productCreateSection = document.querySelector('#product-create-section');
const productForm = document.querySelector('#product-form');
const productMessage = document.querySelector('#product-message');
const ordersList = document.querySelector('#orders-list');
const ordersMessage = document.querySelector('#orders-message');
const orderStatusFilter = document.querySelector('#order-status-filter');
const loadMoreOrders = document.querySelector('#load-more-orders');
const customersList = document.querySelector('#customers-list');
const customersMessage = document.querySelector('#customers-message');
const customerSearchForm = document.querySelector('#customer-search-form');
const customerSearchInput = document.querySelector('#customer-search');
const loadMoreCustomers = document.querySelector('#load-more-customers');
const metricsMessage = document.querySelector('#metrics-message');
const metricsPeriod = document.querySelector('#metrics-period');
const whatsappCard = document.querySelector('#whatsapp-card');
const whatsappMessage = document.querySelector('#whatsapp-message');
const whatsappQr = document.querySelector('#whatsapp-qr');
let currentAdmin = null;
let nextOrderCursor = null;
let nextCustomerCursor = null;
let ordersChart = null;
let statusChart = null;

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
  });
  let data = null;
  if (response.status !== 204) {
    try { data = await response.json(); } catch { data = null; }
  }
  if (!response.ok) {
    throw new ApiError(data?.error?.message || 'No se pudo completar la solicitud.', response.status);
  }
  return data;
}

function showLogin(message = '') {
  currentAdmin = null;
  nextOrderCursor = null;
  nextCustomerCursor = null;
  adminView.hidden = true;
  loginView.hidden = false;
  productCreateSection.hidden = true;
  catalogList.replaceChildren();
  ordersList.replaceChildren();
  customersList.replaceChildren();
  metricsMessage.textContent = '';
  whatsappCard.hidden = true;
  whatsappQr.hidden = true;
  whatsappQr.removeAttribute('src');
  whatsappMessage.textContent = '';
  for (const chart of [ordersChart, statusChart]) chart?.destroy();
  ordersChart = null;
  statusChart = null;
  for (const id of ['metric-orders', 'metric-open-orders', 'metric-active-customers', 'metric-new-customers']) {
    document.querySelector(`#${id}`).textContent = '—';
  }
  loadMoreOrders.hidden = true;
  loadMoreCustomers.hidden = true;
  loginMessage.textContent = message;
  loginMessage.className = message ? 'notice error' : 'notice';
  document.querySelector('#username').focus();
}

function showAdmin(session) {
  loginView.hidden = true;
  adminView.hidden = false;
  currentAdmin = session.user;
  adminIdentity.textContent = `${session.user.username} · ${session.user.role}`;
  whatsappCard.hidden = !canManageCatalog();
  productCreateSection.hidden = !canManageCatalog();
  catalogList.replaceChildren();
  catalogMessage.textContent = '';
  void loadCatalog();
  void loadMetrics();
  void loadOrders({ reset: true });
  void loadCustomers({ reset: true });
}

function canManageCatalog() {
  return Boolean(currentAdmin && ['OWNER', 'ADMIN'].includes(currentAdmin.role));
}

function canManageCustomers() {
  return Boolean(currentAdmin && ['OWNER', 'ADMIN'].includes(currentAdmin.role));
}

function canUpdateOrders() {
  return Boolean(currentAdmin && ['OWNER', 'ADMIN', 'OPERATOR'].includes(currentAdmin.role));
}

function canManagePayments() {
  return canUpdateOrders();
}

function canApprovePayments() {
  return Boolean(currentAdmin && ['OWNER', 'ADMIN'].includes(currentAdmin.role));
}

function setNotice(element, message, kind = '') {
  element.textContent = message;
  element.className = kind ? `notice ${kind}` : 'notice';
}

function formatMoney(amount, currency) {
  const raw = String(amount ?? '');
  const code = String(currency ?? '').toUpperCase();
  const numericAmount = Number(raw);
  if (!/^[A-Z]{3}$/.test(code) || !/^-?\d+(?:\.\d+)?$/.test(raw)
    || !Number.isFinite(numericAmount) || Math.abs(numericAmount) > Number.MAX_SAFE_INTEGER) {
    return `${code} ${raw}`.trim();
  }
  try {
    return new Intl.NumberFormat('es-AR', {
      style: 'currency', currency: code, currencyDisplay: 'code',
    }).format(numericAmount);
  } catch {
    return `${code} ${raw}`.trim();
  }
}

function handleUnauthorized(error) {
  if (error instanceof ApiError && error.status === 401) {
    showLogin('La sesión expiró. Inicia sesión nuevamente.');
    return true;
  }
  return false;
}

function makeProductCard(product) {
  const card = document.createElement('article');
  card.className = 'product';
  const title = document.createElement('h3');
  title.textContent = product.name || 'Producto sin nombre';
  card.append(title);

  if (product.description) {
    const description = document.createElement('p');
    description.className = 'product-description';
    description.textContent = product.description;
    card.append(description);
  }

  const variants = document.createElement('ul');
  variants.className = 'variant-list';
  for (const item of Array.isArray(product.variants) ? product.variants : []) {
    const row = document.createElement('li');
    row.className = 'variant';
    const name = document.createElement('span');
    name.className = 'variant-name';
    name.textContent = `${item.name || 'Variante'} · ${item.unit || 'unidad'}`;
    const price = document.createElement('span');
    price.className = 'variant-price';
    price.textContent = formatMoney(item.price, item.currency);
    const stock = document.createElement('span');
    stock.className = 'variant-stock';
    stock.textContent = item.stockQuantity === null || item.stockQuantity === undefined
      ? 'Stock sin configurar'
      : `Stock: ${item.stockQuantity} ${item.unit || 'unidad'}`;
    row.append(name, price, stock);
    if (canManageCatalog()) {
      const editor = document.createElement('form');
      editor.className = 'price-editor';
      const input = document.createElement('input');
      input.type = 'text';
      input.inputMode = 'decimal';
      input.value = item.price ?? '';
      input.setAttribute('aria-label', `Nuevo precio para ${item.name || 'variante'}`);
      input.required = true;
      const save = document.createElement('button');
      save.className = 'button secondary';
      save.type = 'submit';
      save.textContent = 'Guardar';
      editor.append(input, save);
      editor.addEventListener('submit', async (event) => {
        event.preventDefault();
        save.disabled = true;
        try {
          await request(`/api/v1/admin/variants/${encodeURIComponent(item.id)}/price`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ price: input.value, expectedVersion: item.version }),
          });
          await loadCatalog();
        } catch (error) {
          if (!handleUnauthorized(error)) setNotice(catalogMessage, error.message || 'No se pudo actualizar el precio.', 'error');
        } finally {
          save.disabled = false;
        }
      });
      row.append(editor);
    }
    variants.append(row);
  }
  card.append(variants);
  if (canManageCatalog()) {
    const editToggle = document.createElement('button');
    editToggle.className = 'button secondary product-edit-toggle';
    editToggle.type = 'button';
    editToggle.textContent = 'Editar producto';
    const editForm = document.createElement('form');
    editForm.className = 'product-edit-form';
    editForm.hidden = true;

    const addEditField = (container, labelText, name, value, { multiline = false, inputMode = null } = {}) => {
      const label = document.createElement('label');
      label.textContent = labelText;
      const input = multiline ? document.createElement('textarea') : document.createElement('input');
      input.name = name;
      input.value = value ?? '';
      if (inputMode) input.inputMode = inputMode;
      label.append(input);
      container.append(label);
      return input;
    };

    addEditField(editForm, 'Nombre del producto', 'product-name', product.name, { });
    addEditField(editForm, 'Descripción', 'product-description', product.description, { multiline: true });
    const variantEditors = [];
    for (const item of Array.isArray(product.variants) ? product.variants : []) {
      const fieldset = document.createElement('fieldset');
      fieldset.className = 'product-edit-variant';
      fieldset.dataset.variantId = item.id;
      fieldset.dataset.version = String(item.version);
      const legend = document.createElement('legend');
      legend.textContent = `Variante: ${item.name || 'Sin nombre'}`;
      fieldset.append(legend);
      addEditField(fieldset, 'Nombre de variante', 'variant-name', item.name);
      addEditField(fieldset, 'Unidad', 'variant-unit', item.unit);
      addEditField(fieldset, 'SKU', 'variant-sku', item.sku);
      addEditField(fieldset, 'Precio', 'variant-price', item.price, { inputMode: 'decimal' });
      addEditField(fieldset, 'Moneda', 'variant-currency', item.currency);
      addEditField(fieldset, 'Stock disponible (vacío = sin control)', 'variant-stock', item.stockQuantity ?? '', { inputMode: 'decimal' });
      editForm.append(fieldset);
      variantEditors.push(fieldset);
    }
    const saveProduct = document.createElement('button');
    saveProduct.className = 'button primary';
    saveProduct.type = 'submit';
    saveProduct.textContent = 'Guardar cambios';
    editForm.append(saveProduct);
    editToggle.addEventListener('click', () => {
      editForm.hidden = !editForm.hidden;
      editToggle.textContent = editForm.hidden ? 'Editar producto' : 'Cancelar edición';
    });
    editForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      saveProduct.disabled = true;
      try {
        await request(`/api/v1/admin/products/${encodeURIComponent(product.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: editForm.elements.namedItem('product-name').value,
            description: editForm.elements.namedItem('product-description').value,
            variants: variantEditors.map((fieldset) => ({
              id: fieldset.dataset.variantId,
              expectedVersion: Number(fieldset.dataset.version),
              name: fieldset.elements.namedItem('variant-name').value,
              unit: fieldset.elements.namedItem('variant-unit').value,
              sku: fieldset.elements.namedItem('variant-sku').value,
              price: fieldset.elements.namedItem('variant-price').value,
              currency: fieldset.elements.namedItem('variant-currency').value,
              stockQuantity: fieldset.elements.namedItem('variant-stock').value.trim(),
            })),
          }),
        });
        setNotice(catalogMessage, 'Producto actualizado.', 'success');
        await loadCatalog();
      } catch (error) {
        if (!handleUnauthorized(error)) setNotice(catalogMessage, error.message || 'No se pudo editar el producto.', 'error');
      } finally {
        saveProduct.disabled = false;
      }
    });
    card.append(editToggle, editForm);

    const archive = document.createElement('button');
    archive.className = 'archive-button';
    archive.type = 'button';
    archive.textContent = 'Archivar producto';
    archive.addEventListener('click', async () => {
      if (!window.confirm(`¿Archivar “${product.name || 'este producto'}”? Dejará de aparecer en el catálogo.`)) return;
      archive.disabled = true;
      try {
        await request(`/api/v1/admin/products/${encodeURIComponent(product.id)}/archive`, { method: 'POST' });
        await loadCatalog();
      } catch (error) {
        if (!handleUnauthorized(error)) setNotice(catalogMessage, error.message || 'No se pudo archivar el producto.', 'error');
      } finally {
        archive.disabled = false;
      }
    });
    card.append(archive);
  }
  return card;
}

const orderLabels = Object.freeze({
  DRAFT: 'Borrador',
  PENDING_CONFIRMATION: 'Pendiente de confirmación',
  CONFIRMED: 'Confirmado',
  CANCELLED: 'Cancelado',
  DELIVERED: 'Entregado',
});
const paymentMethodLabels = Object.freeze({ CASH: 'Efectivo', BANK_TRANSFER: 'Transferencia' });
const orderTransitions = Object.freeze({
  DRAFT: ['CANCELLED'],
  PENDING_CONFIRMATION: ['CANCELLED'],
  CONFIRMED: ['CANCELLED', 'DELIVERED'],
  CANCELLED: [],
  DELIVERED: [],
});

function appendDetailLine(container, label, value) {
  const line = document.createElement('div');
  line.className = 'order-detail-line';
  const left = document.createElement('span');
  left.textContent = label;
  const right = document.createElement('span');
  right.textContent = value;
  line.append(left, right);
  container.append(line);
}

function orderDetailsView(order) {
  const details = document.createElement('div');
  details.className = 'order-details';
  const itemHeading = document.createElement('h4');
  itemHeading.textContent = 'Detalle del pedido';
  details.append(itemHeading);
  if (!order.items?.length) appendDetailLine(details, 'Partidas', 'Sin productos');
  for (const item of order.items || []) {
    appendDetailLine(details,
      `${item.quantity} ${item.unit_label_snapshot} · ${item.product_name_snapshot} · ${item.variant_name_snapshot}`,
      formatMoney(item.subtotal, item.currency));
  }
  if (order.notes) appendDetailLine(details, 'Notas', order.notes);
  const fulfillmentLabel = order.fulfillment_method === 'HOME_DELIVERY' ? 'Envío a domicilio'
    : order.fulfillment_method === 'STORE_PICKUP' ? 'Retiro por la tienda' : 'Sin indicar';
  appendDetailLine(details, 'Entrega', fulfillmentLabel);
  if (order.delivery_address) appendDetailLine(details, 'Dirección', order.delivery_address);
  if (order.payment_method) {
    appendDetailLine(details, 'Forma de pago', paymentMethodLabels[order.payment_method] || order.payment_method);
  }
  const paymentHeading = document.createElement('h4');
  paymentHeading.textContent = 'Pagos';
  details.append(paymentHeading);
  if (!order.payments?.length) appendDetailLine(details, 'Movimientos', 'Sin pagos registrados');
  for (const payment of order.payments || []) {
    const row = document.createElement('div');
    row.className = 'order-payment-line';
    const information = document.createElement('div');
    const kindLabel = payment.kind === 'REFUND' ? 'Reembolso' : 'Pago';
    const statusLabel = payment.status === 'PENDING' ? 'Pendiente'
      : payment.status === 'CONFIRMED' ? 'Confirmado' : 'Rechazado';
    appendDetailLine(information, `${kindLabel} · ${statusLabel}`, formatMoney(payment.amount, payment.currency));
    if (payment.reference) appendDetailLine(information, 'Referencia', payment.reference);
    if (payment.note) appendDetailLine(information, 'Nota', payment.note);
    row.append(information);
    if (payment.status === 'PENDING' && canApprovePayments()) {
      const actions = document.createElement('div');
      actions.className = 'payment-actions';
      for (const [status, label] of [['CONFIRMED', 'Confirmar'], ['REJECTED', 'Rechazar']]) {
        const button = document.createElement('button');
        button.className = 'button secondary';
        button.type = 'button';
        button.textContent = label;
        button.addEventListener('click', async () => {
          button.disabled = true;
          try {
            await request(`/api/v1/admin/payments/${encodeURIComponent(payment.id)}/status`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ status }),
            });
            const latest = await request(`/api/v1/admin/orders/${encodeURIComponent(order.id)}`);
            row.closest('.order-details').replaceWith(orderDetailsView(latest.item));
            setNotice(ordersMessage, `Movimiento de pago ${status === 'CONFIRMED' ? 'confirmado' : 'rechazado'}.`, 'success');
          } catch (error) {
            if (!handleUnauthorized(error)) setNotice(ordersMessage, error.message || 'No se pudo actualizar el pago.', 'error');
            button.disabled = false;
          }
        });
        actions.append(button);
      }
      row.append(actions);
    }
    details.append(row);
  }
  if (order.paymentSummary) {
    appendDetailLine(details, 'Pagado neto confirmado', formatMoney(order.paymentSummary.net_paid, order.currency));
    appendDetailLine(details, 'Saldo del pedido', formatMoney(order.paymentSummary.balance, order.currency));
    if (order.paymentSummary.pending !== '0.00') {
      appendDetailLine(details, 'Pagos pendientes de confirmar', formatMoney(order.paymentSummary.pending, order.currency));
    }
  }

  if (canManagePayments() && ['CONFIRMED', 'DELIVERED'].includes(order.status)) {
    const form = document.createElement('form');
    form.className = 'payment-form';
    const heading = document.createElement('h4');
    heading.textContent = 'Registrar movimiento';
    const kind = document.createElement('select');
    kind.setAttribute('aria-label', 'Tipo de movimiento');
    const paymentOption = document.createElement('option');
    paymentOption.value = 'PAYMENT';
    paymentOption.textContent = 'Pago';
    kind.append(paymentOption);
    if (canApprovePayments()) {
      const refundOption = document.createElement('option');
      refundOption.value = 'REFUND';
      refundOption.textContent = 'Reembolso';
      kind.append(refundOption);
    }
    const amount = document.createElement('input');
    amount.type = 'text';
    amount.inputMode = 'decimal';
    amount.placeholder = 'Importe';
    amount.setAttribute('aria-label', `Importe en ${order.currency}`);
    amount.required = true;
    const reference = document.createElement('input');
    reference.type = 'text';
    reference.maxLength = 160;
    reference.placeholder = 'Referencia opcional';
    reference.setAttribute('aria-label', 'Referencia del pago');
    const note = document.createElement('input');
    note.type = 'text';
    note.maxLength = 500;
    note.placeholder = 'Nota opcional';
    note.setAttribute('aria-label', 'Nota interna');
    const submit = document.createElement('button');
    submit.className = 'button secondary';
    submit.type = 'submit';
    submit.textContent = 'Guardar movimiento';
    form.append(heading, kind, amount, reference, note, submit);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        await request(`/api/v1/admin/orders/${encodeURIComponent(order.id)}/payments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: kind.value,
            amount: amount.value,
            currency: order.currency,
            reference: reference.value,
            note: note.value,
            idempotencyKey: window.crypto.randomUUID(),
          }),
        });
        const latest = await request(`/api/v1/admin/orders/${encodeURIComponent(order.id)}`);
        form.closest('.order-details').replaceWith(orderDetailsView(latest.item));
        setNotice(ordersMessage, 'Movimiento registrado como pendiente de confirmación.', 'success');
      } catch (error) {
        if (!handleUnauthorized(error)) setNotice(ordersMessage, error.message || 'No se pudo registrar el pago.', 'error');
        submit.disabled = false;
      }
    });
    details.append(form);
  }
  return details;
}

function makeOrderCard(order) {
  const card = document.createElement('article');
  card.className = 'order-card';
  const summary = document.createElement('div');
  summary.className = 'order-summary';
  const main = document.createElement('div');
  const customer = document.createElement('p');
  customer.className = 'order-customer';
  customer.textContent = order.display_name || order.phone_e164 || 'Cliente';
  const metadata = document.createElement('p');
  metadata.className = 'order-meta';
  const created = new Date(order.created_at).toLocaleString('es-AR');
  metadata.textContent = `${order.phone_e164 || ''} · ${created} · ${order.item_count} partida(s)`;
  const status = document.createElement('span');
  status.className = 'order-status';
  status.textContent = orderLabels[order.status] || order.status;
  main.append(customer, metadata, status);
  const total = document.createElement('div');
  total.className = 'order-total';
  total.textContent = formatMoney(order.total_amount, order.currency);
  summary.append(main, total);
  card.append(summary);

  const toolbar = document.createElement('div');
  toolbar.className = 'order-toolbar';
  const detailButton = document.createElement('button');
  detailButton.className = 'button secondary';
  detailButton.type = 'button';
  detailButton.textContent = 'Ver detalle';
  detailButton.addEventListener('click', async () => {
    const existing = card.querySelector('.order-details');
    if (existing) { existing.remove(); detailButton.textContent = 'Ver detalle'; return; }
    detailButton.disabled = true;
    try {
      const data = await request(`/api/v1/admin/orders/${encodeURIComponent(order.id)}`);
      card.append(orderDetailsView(data.item));
      detailButton.textContent = 'Ocultar detalle';
    } catch (error) {
      if (!handleUnauthorized(error)) setNotice(ordersMessage, 'No se pudo cargar el detalle del pedido.', 'error');
    } finally {
      detailButton.disabled = false;
    }
  });
  toolbar.append(detailButton);

  const transitions = orderTransitions[order.status] || [];
  if (canUpdateOrders() && transitions.length) {
    const form = document.createElement('form');
    form.className = 'status-editor';
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Nuevo estado del pedido');
    for (const transition of transitions) {
      const option = document.createElement('option');
      option.value = transition;
      option.textContent = orderLabels[transition];
      select.append(option);
    }
    const submit = document.createElement('button');
    submit.className = 'button secondary';
    submit.type = 'submit';
    submit.textContent = 'Actualizar estado';
    form.append(select, submit);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        await request(`/api/v1/admin/orders/${encodeURIComponent(order.id)}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: select.value, expectedVersion: order.version }),
        });
        setNotice(ordersMessage, 'Estado del pedido actualizado.', 'success');
        await loadOrders({ reset: true });
      } catch (error) {
        if (!handleUnauthorized(error)) setNotice(ordersMessage, error.message || 'No se pudo actualizar el estado.', 'error');
      } finally {
        submit.disabled = false;
      }
    });
    toolbar.append(form);
  }
  card.append(toolbar);
  return card;
}

async function loadOrders({ reset = false } = {}) {
  if (reset) {
    nextOrderCursor = null;
    ordersList.replaceChildren();
  }
  const query = new URLSearchParams({ limit: '25' });
  if (orderStatusFilter.value) query.set('status', orderStatusFilter.value);
  if (!reset && nextOrderCursor) query.set('cursor', nextOrderCursor);
  setNotice(ordersMessage, reset ? 'Cargando pedidos…' : 'Cargando más pedidos…');
  try {
    const page = await request(`/api/v1/admin/orders?${query.toString()}`);
    const items = Array.isArray(page?.items) ? page.items : [];
    for (const order of items) ordersList.append(makeOrderCard(order));
    nextOrderCursor = page?.nextCursor || null;
    loadMoreOrders.hidden = !nextOrderCursor;
    if (reset && !items.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'Todavía no hay pedidos registrados.';
      ordersList.append(empty);
    }
    setNotice(ordersMessage, `${ordersList.querySelectorAll('.order-card').length} pedido(s) cargado(s).`, 'success');
  } catch (error) {
    setNotice(ordersMessage, error instanceof ApiError && error.status === 401
      ? 'Inicia sesión para consultar pedidos.'
      : 'No se pudieron cargar los pedidos.', 'error');
    handleUnauthorized(error);
  }
}

function makeCustomerCard(customer) {
  const card = document.createElement('article');
  card.className = 'customer-card';
  const summary = document.createElement('div');
  summary.className = 'customer-summary';
  const identity = document.createElement('div');
  const name = document.createElement('h3');
  name.textContent = customer.display_name || 'Cliente sin nombre';
  const metadata = document.createElement('p');
  metadata.className = 'customer-meta';
  const registered = new Date(customer.created_at).toLocaleDateString('es-AR');
  metadata.textContent = `${customer.phone_e164} · ${customer.order_count} pedido(s) · Cliente desde ${registered}`;
  identity.append(name, metadata);
  const activity = document.createElement('span');
  activity.className = `customer-state${customer.active ? '' : ' inactive'}`;
  activity.textContent = customer.active ? 'Activo' : 'Inactivo';
  summary.append(identity, activity);
  card.append(summary);

  if (canManageCustomers()) {
    const editor = document.createElement('details');
    editor.className = 'customer-editor';
    const editorSummary = document.createElement('summary');
    editorSummary.textContent = 'Editar nombre visible';
    const form = document.createElement('form');
    form.className = 'customer-name-form';
    const label = document.createElement('label');
    const input = document.createElement('input');
    const inputId = `customer-name-${customer.id}`;
    label.htmlFor = inputId;
    label.textContent = 'Nombre (opcional)';
    input.id = inputId;
    input.name = 'displayName';
    input.maxLength = 150;
    input.value = customer.display_name || '';
    input.placeholder = 'Nombre para mostrar';
    const save = document.createElement('button');
    save.className = 'button secondary';
    save.type = 'submit';
    save.textContent = 'Guardar nombre';
    form.append(label, input, save);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      save.disabled = true;
      try {
        const result = await request(`/api/v1/admin/customers/${encodeURIComponent(customer.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ displayName: input.value, expectedDisplayName: customer.display_name }),
        });
        customer.display_name = result?.item?.display_name ?? null;
        name.textContent = customer.display_name || 'Cliente sin nombre';
        input.value = customer.display_name || '';
        editor.open = false;
        setNotice(customersMessage, 'Nombre del cliente actualizado.', 'success');
      } catch (error) {
        if (!handleUnauthorized(error)) setNotice(customersMessage, error.message || 'No se pudo actualizar el nombre.', 'error');
      } finally {
        save.disabled = false;
      }
    });
    editor.append(editorSummary, form);
    card.append(editor);
  }

  const historyButton = document.createElement('button');
  historyButton.className = 'button secondary customer-history-toggle';
  historyButton.type = 'button';
  historyButton.textContent = 'Ver historial';
  historyButton.addEventListener('click', async () => {
    const existing = card.querySelector('.customer-history');
    if (existing) {
      existing.remove();
      historyButton.textContent = 'Ver historial';
      return;
    }
    const history = document.createElement('div');
    history.className = 'customer-history';
    card.append(history);
    historyButton.disabled = true;
    historyButton.textContent = 'Cargando…';
    try {
      await loadCustomerHistory(customer, history, { reset: true });
      historyButton.textContent = 'Ocultar historial';
    } catch (error) {
      history.remove();
      if (!handleUnauthorized(error)) setNotice(customersMessage, error.message || 'No se pudo cargar el historial.', 'error');
      historyButton.textContent = 'Ver historial';
    } finally {
      historyButton.disabled = false;
    }
  });
  card.append(historyButton);
  return card;
}

async function loadCustomerHistory(customer, container, { reset = false } = {}) {
  if (reset) {
    container.replaceChildren();
    delete container.dataset.nextCursor;
  }
  const query = new URLSearchParams({ limit: '25' });
  if (!reset && container.dataset.nextCursor) query.set('cursor', container.dataset.nextCursor);
  const data = await request(`/api/v1/admin/customers/${encodeURIComponent(customer.id)}/orders?${query.toString()}`);
  const item = data?.item || {};
  if (reset) {
    const heading = document.createElement('h4');
    heading.textContent = `Historial de ${item.customer?.display_name || item.customer?.phone_e164 || 'cliente'}`;
    container.append(heading);
  }
  const orders = Array.isArray(item.orders) ? item.orders : [];
  if (!orders.length && reset) {
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = 'Este cliente todavía no tiene pedidos.';
    container.append(empty);
  }
  for (const order of orders) {
    const row = document.createElement('article');
    row.className = 'customer-order';
    const information = document.createElement('div');
    const date = new Date(order.created_at).toLocaleString('es-AR');
    const title = document.createElement('strong');
    title.textContent = `${orderLabels[order.status] || order.status} · ${formatMoney(order.total_amount, order.currency)}`;
    const detail = document.createElement('p');
    detail.textContent = `${date} · ${order.item_count} partida(s) · Pagado neto: ${formatMoney(order.net_paid || '0.00', order.currency)}`;
    information.append(title, detail);
    row.append(information);
    container.append(row);
  }
  container.dataset.nextCursor = item.nextCursor || '';
  const oldMore = container.querySelector('.customer-history-more');
  if (oldMore) oldMore.remove();
  if (item.nextCursor) {
    const more = document.createElement('button');
    more.className = 'button secondary customer-history-more';
    more.type = 'button';
    more.textContent = 'Ver pedidos anteriores';
    more.addEventListener('click', async () => {
      more.disabled = true;
      try {
        await loadCustomerHistory(customer, container);
      } catch (error) {
        if (!handleUnauthorized(error)) setNotice(customersMessage, error.message || 'No se pudo cargar más historial.', 'error');
        more.disabled = false;
      }
    });
    container.append(more);
  }
}

async function loadCustomers({ reset = false } = {}) {
  if (reset) {
    nextCustomerCursor = null;
    customersList.replaceChildren();
  }
  const query = new URLSearchParams({ limit: '25' });
  if (customerSearchInput.value.trim()) query.set('q', customerSearchInput.value.trim());
  if (!reset && nextCustomerCursor) query.set('cursor', nextCustomerCursor);
  setNotice(customersMessage, reset ? 'Cargando clientes…' : 'Cargando más clientes…');
  try {
    const page = await request(`/api/v1/admin/customers?${query.toString()}`);
    const items = Array.isArray(page?.items) ? page.items : [];
    for (const customer of items) customersList.append(makeCustomerCard(customer));
    nextCustomerCursor = page?.nextCursor || null;
    loadMoreCustomers.hidden = !nextCustomerCursor;
    if (reset && !items.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = customerSearchInput.value.trim()
        ? 'No se encontraron clientes con esa búsqueda.'
        : 'Todavía no hay clientes registrados.';
      customersList.append(empty);
    }
    setNotice(customersMessage, `${customersList.querySelectorAll('.customer-card').length} cliente(s) cargado(s).`, 'success');
  } catch (error) {
    setNotice(customersMessage, error instanceof ApiError && error.status === 401
      ? 'Inicia sesión para consultar clientes.'
      : 'No se pudieron cargar los clientes.', 'error');
    handleUnauthorized(error);
  }
}

async function loadCatalog() {
  setNotice(catalogMessage, 'Cargando catálogo…');
  try {
    const data = await request('/api/v1/catalog');
    const products = Array.isArray(data?.items) ? data.items : [];
    catalogList.replaceChildren();
    if (!products.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'Todavía no hay productos activos en el catálogo.';
      catalogList.append(empty);
    } else {
      for (const product of products) catalogList.append(makeProductCard(product));
    }
    setNotice(catalogMessage, `${products.length} producto(s) disponible(s).`, 'success');
  } catch (error) {
    const message = error instanceof ApiError && error.status === 401
      ? 'La sesión expiró. Inicia sesión nuevamente.'
      : 'No se pudo cargar el catálogo. Comprueba que el servicio esté disponible.';
    setNotice(catalogMessage, message, 'error');
    handleUnauthorized(error);
  }
}

const metricStatusLabels = Object.freeze({
  DRAFT: 'Borrador',
  PENDING_CONFIRMATION: 'Pendiente',
  CONFIRMED: 'Confirmado',
  CANCELLED: 'Cancelado',
  DELIVERED: 'Entregado',
});
const metricColors = Object.freeze(['#7184ab', '#e2a84a', '#3258bd', '#c45b63', '#3c9470']);

function renderMetrics(data) {
  const overview = data?.overview || {};
  document.querySelector('#metric-orders').textContent = String(overview.ordersInPeriod ?? 0);
  document.querySelector('#metric-open-orders').textContent = String(overview.openOrders ?? 0);
  document.querySelector('#metric-active-customers').textContent = String(overview.activeCustomers ?? 0);
  document.querySelector('#metric-new-customers').textContent = String(overview.newCustomers ?? 0);
  document.querySelector('#metrics-empty-state').hidden = Number(overview.ordersInPeriod ?? 0) > 0;
  if (typeof Chart !== 'function') throw new Error('No se pudo cargar el componente de gráficos.');

  ordersChart?.destroy();
  statusChart?.destroy();
  const daily = Array.isArray(data?.daily) ? data.daily : [];
  ordersChart = new Chart(document.querySelector('#orders-chart'), {
    type: 'line',
    data: {
      labels: daily.map((entry) => new Date(`${entry.day}T12:00:00`).toLocaleDateString('es-AR', { day: '2-digit', month: 'short' })),
      datasets: [{ label: 'Pedidos', data: daily.map((entry) => entry.total), borderColor: '#3258bd', backgroundColor: '#3258bd22', fill: true, tension: .25, pointRadius: daily.length > 45 ? 0 : 2 }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
  });
  const byStatus = data?.byStatus || {};
  const statusKeys = Object.keys(metricStatusLabels);
  statusChart = new Chart(document.querySelector('#status-chart'), {
    type: 'doughnut',
    data: {
      labels: statusKeys.map((key) => metricStatusLabels[key]),
      datasets: [{ data: statusKeys.map((key) => byStatus[key] || 0), backgroundColor: metricColors, borderWidth: 0 }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, padding: 14 } } } },
  });
}

async function loadMetrics() {
  setNotice(metricsMessage, 'Cargando métricas…');
  const refresh = document.querySelector('#refresh-metrics');
  refresh.disabled = true;
  try {
    const data = await request(`/api/v1/admin/metrics?days=${encodeURIComponent(metricsPeriod.value)}`);
    renderMetrics(data?.item || {});
    const range = data?.item?.range;
    setNotice(metricsMessage, range ? `Período: ${range.from} a ${range.through} · zona horaria ${range.timezone}.` : 'Métricas actualizadas.', 'success');
  } catch (error) {
    if (!handleUnauthorized(error)) setNotice(metricsMessage, error.message || 'No se pudieron cargar las métricas.', 'error');
  } finally {
    refresh.disabled = false;
  }
}

productForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = productForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  setNotice(productMessage, 'Guardando producto…');
  const values = new FormData(productForm);
  const payload = {
    name: String(values.get('name') || ''),
    description: String(values.get('description') || ''),
    variants: [{
      name: String(values.get('variantName') || ''),
      unit: String(values.get('unit') || ''),
      price: String(values.get('price') || ''),
      currency: String(values.get('currency') || '').toUpperCase(),
      sku: String(values.get('sku') || ''),
      stockQuantity: String(values.get('stockQuantity') || '').trim(),
    }],
  };
  try {
    await request('/api/v1/admin/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    productForm.reset();
    productForm.elements.unit.value = 'unidad';
    setNotice(productMessage, 'Producto guardado.', 'success');
    await loadCatalog();
  } catch (error) {
    if (!handleUnauthorized(error)) setNotice(productMessage, error.message || 'No se pudo guardar el producto.', 'error');
  } finally {
    submit.disabled = false;
  }
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginButton.disabled = true;
  loginMessage.textContent = 'Validando acceso…';
  loginMessage.className = 'notice';
  const form = new FormData(loginForm);
  const username = String(form.get('username') || '');
  const password = String(form.get('password') || '');
  try {
    const session = await request('/api/v1/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    loginForm.elements.password.value = '';
    showAdmin(session);
  } catch (error) {
    setNotice(loginMessage, error instanceof ApiError
      ? error.message
      : 'No se pudo conectar con el servidor. Intenta nuevamente.', 'error');
  } finally {
    loginForm.elements.password.value = '';
    loginButton.disabled = false;
  }
});

document.querySelector('#logout-button').addEventListener('click', async () => {
  const button = document.querySelector('#logout-button');
  button.disabled = true;
  try {
    await request('/api/v1/admin/logout', { method: 'POST' });
    showLogin('Sesión cerrada.');
  } catch {
    showLogin('La sesión local se cerró; vuelve a iniciar sesión si el servidor sigue activo.');
  } finally {
    button.disabled = false;
    currentAdmin = null;
  }
});

document.querySelector('#refresh-catalog').addEventListener('click', () => void loadCatalog());
document.querySelector('#refresh-orders').addEventListener('click', () => void loadOrders({ reset: true }));
orderStatusFilter.addEventListener('change', () => void loadOrders({ reset: true }));
loadMoreOrders.addEventListener('click', () => void loadOrders());
document.querySelector('#refresh-customers').addEventListener('click', () => void loadCustomers({ reset: true }));
document.querySelector('#refresh-metrics').addEventListener('click', () => void loadMetrics());
metricsPeriod.addEventListener('change', () => void loadMetrics());
document.querySelector('#start-whatsapp-pairing').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  whatsappQr.hidden = true;
  whatsappQr.removeAttribute('src');
  setNotice(whatsappMessage, 'Preparando instancia y código QR…');
  try {
    const data = await request('/api/v1/admin/evolution/pairing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (data.item.connected) {
      setNotice(whatsappMessage, 'La instancia ya figura conectada.');
    } else if (typeof data.item.qrDataUrl === 'string' && data.item.qrDataUrl.startsWith('data:image/')) {
      whatsappQr.src = data.item.qrDataUrl;
      whatsappQr.hidden = false;
      setNotice(whatsappMessage, 'Escanéalo ahora desde WhatsApp en tu teléfono de prueba. El QR es temporal y no lo compartas.');
    } else {
      setNotice(whatsappMessage, 'Evolution no devolvió un código QR.', 'error');
    }
  } catch (error) {
    if (!handleUnauthorized(error)) setNotice(whatsappMessage, error.message || 'No se pudo iniciar la vinculación.', 'error');
  } finally {
    button.disabled = false;
  }
});
customerSearchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void loadCustomers({ reset: true });
});
loadMoreCustomers.addEventListener('click', () => void loadCustomers());

request('/api/v1/admin/session')
  .then((session) => showAdmin(session))
  .catch((error) => {
    if (error instanceof ApiError && error.status !== 401) {
      showLogin('El servicio de autenticación no está disponible.');
    } else {
      showLogin();
    }
  });
