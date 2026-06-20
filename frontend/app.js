const state = {
  requests: [],
  quotes: [],
  orders: [],
  operationRecords: [],
  currentRole: 'purchaser',
  operatorName: '张三',
  statusFilter: '',
  expandedRecords: {},
};

const orderStatusLabels = {
  created: '已创建',
  pending_receipt: '待收货',
  received: '已收货',
  pending_payment: '待付款',
  paid: '已付款',
};

const orderStatusBadgeClass = {
  created: 'badge',
  pending_receipt: 'badge receipt',
  received: 'badge done',
  pending_payment: 'badge payment',
  paid: 'badge paid',
};

const nextStatusMap = {
  created: { status: 'pending_receipt', label: '确认下单 → 待收货', btnClass: 'status-btn warn' },
  pending_receipt: { status: 'received', label: '确认收货', btnClass: 'status-btn' },
  received: { status: 'pending_payment', label: '发起付款申请', btnClass: 'status-btn secondary' },
  pending_payment: { status: 'paid', label: '确认付款', btnClass: 'status-btn secondary' },
  paid: null,
};

const roleAllowedTransitions = {
  purchaser: ['created→pending_receipt'],
  warehouse: ['pending_receipt→received'],
  finance: ['received→pending_payment', 'pending_payment→paid'],
};

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
});

const $ = (selector) => document.querySelector(selector);

document.addEventListener('DOMContentLoaded', () => {
  const requiredDate = new Date();
  requiredDate.setDate(requiredDate.getDate() + 21);
  $('#request-form').requiredDate.value = requiredDate.toISOString().slice(0, 10);

  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + 10);
  $('#quote-form').validUntil.value = validUntil.toISOString().slice(0, 10);

  document.querySelectorAll('.nav-item').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach((item) => item.classList.remove('active'));
      button.classList.add('active');
      document.getElementById(button.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  $('#refresh-btn').addEventListener('click', loadOverview);
  $('#request-form').addEventListener('submit', createRequest);
  $('#quote-form').addEventListener('submit', createQuote);

  $('#role-select').addEventListener('change', (e) => {
    state.currentRole = e.target.value;
    renderRequests();
  });

  $('#operator-name').addEventListener('input', (e) => {
    state.operatorName = e.target.value.trim();
  });

  $('#order-status-filter').addEventListener('change', (e) => {
    state.statusFilter = e.target.value;
    renderRequests();
  });

  loadOverview();
});

async function loadOverview() {
  const data = await api('/api/overview');
  applyState(data);
  toast('数据已刷新');
}

async function createRequest(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = {
    itemName: form.itemName.value.trim(),
    quantity: Number(form.quantity.value),
    unit: form.unit.value.trim(),
    budgetCents: toCents(form.budget.value),
    requiredDate: form.requiredDate.value,
    requester: form.requester.value.trim(),
    note: form.note.value.trim(),
  };
  const data = await api('/api/requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  applyState(data);
  form.reset();
  toast('询价单已创建');
}

async function createQuote(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const requestId = form.requestId.value;
  if (!requestId) {
    toast('请先选择询价单');
    return;
  }
  const payload = {
    supplierName: form.supplierName.value.trim(),
    unitPriceCents: toCents(form.unitPrice.value),
    freightCents: toCents(form.freight.value),
    leadDays: Number(form.leadDays.value),
    paymentTerms: form.paymentTerms.value.trim(),
    validUntil: form.validUntil.value,
    remark: form.remark.value.trim(),
  };
  const data = await api(`/api/requests/${requestId}/quotes`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  applyState(data);
  toast('报价已保存');
}

async function createOrder(requestId, quoteId) {
  const data = await api(`/api/requests/${requestId}/orders`, {
    method: 'POST',
    body: JSON.stringify({ quoteId }),
  });
  applyState(data);
  toast('采购订单已生成');
}

async function updateOrderStatus(orderId, newStatus) {
  if (!state.operatorName) {
    toast('请先填写操作人姓名');
    return;
  }
  const remark = prompt('备注（可选）：');
  if (remark === null) return;
  const data = await api(`/api/orders/${orderId}/status`, {
    method: 'POST',
    body: JSON.stringify({
      status: newStatus,
      role: state.currentRole,
      operator: state.operatorName,
      remark: remark || '',
    }),
  });
  applyState(data);
  toast('订单状态已更新');
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'request failed');
  }
  return data;
}

function applyState(data) {
  state.requests = data.requests || [];
  state.quotes = data.quotes || [];
  state.orders = data.orders || [];
  state.operationRecords = data.operationRecords || [];
  renderMetrics();
  renderSelects();
  renderRequests();
}

function renderMetrics() {
  const openRequests = state.requests.filter((item) => item.status === 'quoting').length;
  const quoteCount = state.quotes.length;
  const orderCount = state.orders.length;
  const totalSpend = state.orders.reduce((sum, order) => sum + order.totalCents, 0);
  const pendingReceipt = state.orders.filter((o) => o.status === 'pending_receipt').length;
  const pendingPayment = state.orders.filter((o) => o.status === 'pending_payment').length;
  $('#metrics').innerHTML = [
    metric('待比价询价单', openRequests),
    metric('已收报价', quoteCount),
    metric('采购订单总数', orderCount),
    metric('待收货订单', pendingReceipt),
    metric('待付款订单', pendingPayment),
    metric('订单总金额', formatCents(totalSpend)),
  ].join('');
}

function metric(label, value) {
  return `<div class="metric"><span>${escapeHTML(label)}</span><strong>${escapeHTML(String(value))}</strong></div>`;
}

function renderSelects() {
  const quoting = state.requests.filter((item) => item.status === 'quoting');
  $('#quote-request-select').innerHTML = quoting.length
    ? quoting.map((request) => `<option value="${request.id}">${escapeHTML(request.itemName)} · ${request.quantity}${escapeHTML(request.unit)}</option>`).join('')
    : '<option value="">暂无可报价询价单</option>';
}

function renderRequests() {
  let requests = state.requests;
  if (state.statusFilter) {
    requests = requests.filter((r) => {
      const order = state.orders.find((o) => o.requestId === r.id);
      return order && order.status === state.statusFilter;
    });
  }
  if (!requests.length) {
    $('#request-list').innerHTML = '<div class="empty">暂无符合条件的询价单。</div>';
    return;
  }
  $('#request-list').innerHTML = requests.map(renderRequestCard).join('');
  document.querySelectorAll('[data-order]').forEach((button) => {
    button.addEventListener('click', () => {
      createOrder(button.dataset.requestId, button.dataset.quoteId).catch((error) => toast(error.message));
    });
  });
  document.querySelectorAll('[data-status-action]').forEach((button) => {
    button.addEventListener('click', () => {
      updateOrderStatus(button.dataset.orderId, button.dataset.statusAction).catch((error) => toast(error.message));
    });
  });
  document.querySelectorAll('[data-toggle-records]').forEach((button) => {
    button.addEventListener('click', () => {
      const orderId = button.dataset.toggleRecords;
      state.expandedRecords[orderId] = !state.expandedRecords[orderId];
      renderRequests();
    });
  });
}

function renderRequestCard(request) {
  const quotes = state.quotes.filter((quote) => quote.requestId === request.id);
  const order = state.orders.find((item) => item.requestId === request.id);
  const statusBadge = order
    ? `<span class="${orderStatusBadgeClass[order.status] || 'badge'}">${orderStatusLabels[order.status] || order.status}</span>`
    : '<span class="badge warn">报价中</span>';
  const orderSection = order ? renderOrderSection(order) : '';
  return `
    <article class="request-card">
      <div class="request-head">
        <div>
          <h3>${escapeHTML(request.itemName)}</h3>
          <div class="request-meta">
            <span class="badge">${request.quantity}${escapeHTML(request.unit)}</span>
            <span class="badge">预算 ${formatCents(request.budgetCents)}</span>
            <span class="badge">需求 ${escapeHTML(request.requiredDate)}</span>
            <span class="badge">申请 ${escapeHTML(request.requester)}</span>
            ${statusBadge}
          </div>
        </div>
        <div>${quotes.length} 家报价</div>
      </div>
      ${quotes.length ? renderQuoteTable(request, quotes, order) : '<div class="empty">尚未录入供应商报价。</div>'}
      ${orderSection}
    </article>
  `;
}

function renderOrderSection(order) {
  const nextStatus = nextStatusMap[order.status];
  const canTransition = nextStatus && roleAllowedTransitions[state.currentRole]?.includes(`${order.status}→${nextStatus.status}`);
  const records = state.operationRecords.filter((r) => r.orderId === order.id).sort((a, b) => a.createdAt < b.createdAt ? 1 : -1);
  const isExpanded = state.expandedRecords[order.id];

  let actionButtons = '';
  if (canTransition && nextStatus) {
    actionButtons = `<button class="${nextStatus.btnClass}" data-status-action="${nextStatus.status}" data-order-id="${order.id}">${nextStatus.label}</button>`;
  } else if (nextStatus) {
    actionButtons = `<span class="badge" style="opacity:0.6;">下一状态：${orderStatusLabels[nextStatus.status]}</span>`;
  }

  const recordsSection = isExpanded ? renderOperationRecords(records) : '';
  const toggleText = isExpanded ? '收起操作记录' : `查看操作记录 (${records.length})`;

  return `
    <div class="order-section">
      <div class="order-head">
        <strong>采购订单 ${escapeHTML(order.orderNo)}</strong>
        <span>${formatCents(order.totalCents)} · 预计 ${escapeHTML(order.expectedDeliveryDate)}</span>
      </div>
      <div class="order-actions">
        ${actionButtons}
        <span class="records-toggle" data-toggle-records="${order.id}">${toggleText}</span>
      </div>
      ${recordsSection}
    </div>
  `;
}

function renderOperationRecords(records) {
  if (!records.length) {
    return '<div class="operation-records"><h4>操作记录</h4><div class="empty">暂无操作记录</div></div>';
  }
  const roleLabels = {
    purchaser: '采购员',
    warehouse: '仓库管理员',
    finance: '财务',
  };
  const items = records.map((r) => `
    <div class="record-item">
      <div>
        <span class="record-status">${orderStatusLabels[r.fromStatus] || r.fromStatus}</span>
        →
        <span class="record-status">${orderStatusLabels[r.toStatus] || r.toStatus}</span>
      </div>
      <div>
        <span class="record-operator">${escapeHTML(r.operator)}</span>
        (${roleLabels[r.role] || r.role})
        ${r.remark ? `· ${escapeHTML(r.remark)}` : ''}
      </div>
      <div class="record-time">${formatDateTime(r.createdAt)}</div>
    </div>
  `).join('');
  return `<div class="operation-records"><h4>操作记录</h4>${items}</div>`;
}

function formatDateTime(isoString) {
  try {
    const d = new Date(isoString);
    return d.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

function renderQuoteTable(request, quotes, order) {
  return `
    <table class="quote-table">
      <thead>
        <tr>
          <th>供应商</th>
          <th>单价</th>
          <th>运费</th>
          <th>总价</th>
          <th>交期</th>
          <th>付款</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        ${quotes.map((quote) => `
          <tr>
            <td>${escapeHTML(quote.supplierName)} ${quote.isRecommended ? '<span class="badge done">推荐</span>' : ''}</td>
            <td>${formatCents(quote.unitPriceCents)}</td>
            <td>${formatCents(quote.freightCents)}</td>
            <td><strong>${formatCents(quote.totalCents)}</strong></td>
            <td>${quote.leadDays} 天</td>
            <td>${escapeHTML(quote.paymentTerms)}</td>
            <td>
              <button class="order-button" data-order data-request-id="${request.id}" data-quote-id="${quote.id}" ${order ? 'disabled' : ''}>
                ${order ? '已下单' : '生成订单'}
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function formatCents(cents) {
  return money.format((Number(cents) || 0) / 100);
}

function toCents(value) {
  return Math.round(Number(value || 0) * 100);
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 1800);
}

function escapeHTML(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
