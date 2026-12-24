/* ==========================================================================
   SAFFRON — Ofitsiant va Oshxona Paneli (Live KDS & Waiter Dashboard)
   ========================================================================== */

(() => {
  'use strict';

  const POLL_INTERVAL_MS = 2500;
  const SOUND_PREF_KEY = 'saffron_panel_sound';

  const state = {
    orders: [],
    calls: [],
    activeFilter: 'all',
    activeView: 'orders',
    tableFilter: null,
    menuOverrides: {},
    soundEnabled: localStorage.getItem(SOUND_PREF_KEY) !== 'off',
    isPolling: false,
    initialized: false,
    knownOrderIds: new Set(),
    knownCallIds: new Set(),
    lastOrdersSignature: '',
    lastCallsSignature: '',
    pendingIds: new Set(),
    audioCtx: null,
  };

  // DOM References
  const el = {
    connectionStatus: document.getElementById('connectionStatus'),
    soundToggleBtn: document.getElementById('soundToggleBtn'),
    soundToggleLabel: document.getElementById('soundToggleLabel'),
    refreshBtn: document.getElementById('refreshBtn'),
    kpiCardNew: document.getElementById('kpiCardNew'),
    kpiNew: document.getElementById('kpiNew'),
    kpiPreparing: document.getElementById('kpiPreparing'),
    kpiReady: document.getElementById('kpiReady'),
    kpiTotal: document.getElementById('kpiTotal'),
    kpiRevenue: document.getElementById('kpiRevenue'),
    callsBanner: document.getElementById('callsBanner'),
    callsCountBadge: document.getElementById('callsCountBadge'),
    callsList: document.getElementById('callsList'),
    filterTabs: document.querySelectorAll('.filter-tab'),
    countAll: document.getElementById('countAll'),
    countNew: document.getElementById('countNew'),
    countPreparing: document.getElementById('countPreparing'),
    countReady: document.getElementById('countReady'),
    countServed: document.getElementById('countServed'),
    lastSyncText: document.getElementById('lastSyncText'),
    ordersGrid: document.getElementById('ordersGrid'),
    emptyState: document.getElementById('emptyState'),
    emptyTitle: document.getElementById('emptyTitle'),
    emptyDesc: document.getElementById('emptyDesc'),
    toastContainer: document.getElementById('toastContainer'),
    viewTabs: document.querySelectorAll('.view-tab'),
    viewOrders: document.getElementById('viewOrders'),
    viewTables: document.getElementById('viewTables'),
    viewMenu: document.getElementById('viewMenu'),
    tablesGrid: document.getElementById('tablesGrid'),
    menuAdminList: document.getElementById('menuAdminList'),
    stopListCountPill: document.getElementById('stopListCountPill'),
    clearServedBtn: document.getElementById('clearServedBtn'),
    tableFilterBanner: document.getElementById('tableFilterBanner'),
    tableFilterLabel: document.getElementById('tableFilterLabel'),
    clearTableFilterBtn: document.getElementById('clearTableFilterBtn'),
    receiptModal: document.getElementById('receiptModal'),
    printableReceipt: document.getElementById('printableReceipt'),
    closeReceiptBtn: document.getElementById('closeReceiptBtn'),
    dismissReceiptBtn: document.getElementById('dismissReceiptBtn'),
    printReceiptBtn: document.getElementById('printReceiptBtn'),
  };

  /* ------------------------------------------------------------------------
     Web Audio API Pleasant Chimes (Zero external audio dependencies)
     ------------------------------------------------------------------------ */
  function getAudioContext() {
    if (!state.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        state.audioCtx = new AudioCtx();
      }
    }
    if (state.audioCtx && state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
    return state.audioCtx;
  }

  function playChime(type = 'order') {
    if (!state.soundEnabled) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const notes =
        type === 'call'
          ? [
              { freq: 880, start: 0, dur: 0.16 },
              { freq: 1174.66, start: 0.14, dur: 0.18 },
              { freq: 1318.51, start: 0.28, dur: 0.34 },
            ]
          : [
              { freq: 587.33, start: 0, dur: 0.22 },
              { freq: 880, start: 0.16, dur: 0.38 },
            ];

      notes.forEach(({ freq, start, dur }) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + start);

        gain.gain.setValueAtTime(0.0001, now + start);
        gain.gain.exponentialRampToValueAtTime(0.18, now + start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur + 0.02);
      });
    } catch (_) {
      // Ignore autoplay restrictions before user gesture
    }
  }

  function updateSoundUI() {
    el.soundToggleBtn.classList.toggle('sound-on', state.soundEnabled);
    el.soundToggleBtn.classList.toggle('sound-off', !state.soundEnabled);
    el.soundToggleBtn.setAttribute('aria-pressed', String(state.soundEnabled));
    el.soundToggleLabel.textContent = state.soundEnabled ? 'Ovoz: Yoniq' : "Ovoz: O'chiq";
  }

  /* ------------------------------------------------------------------------
     Formatting & Normalization Helpers
     ------------------------------------------------------------------------ */
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatSum(amount) {
    const num = Math.round(Number(amount) || 0);
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
  }

  function formatTableBadge(table) {
    const raw = String(table ?? '01').trim();
    if (/^stol\s*#/i.test(raw)) return raw.toUpperCase();
    const digits = raw.replace(/[^\dA-Za-z-]/g, '');
    if (/^\d+$/.test(digits)) {
      return `STOL #${digits.padStart(2, '0')}`;
    }
    return `STOL #${digits || '01'}`;
  }

  function formatTableInline(table) {
    const raw = String(table ?? '01').trim();
    if (/^stol\s*#/i.test(raw)) return raw;
    const digits = raw.replace(/[^\dA-Za-z-]/g, '');
    if (/^\d+$/.test(digits)) {
      return `Stol #${digits.padStart(2, '0')}`;
    }
    return `Stol #${digits || '01'}`;
  }

  function normalizeStatus(status) {
    const s = String(status || 'new').toLowerCase().trim();
    if (s === 'pending' || s === 'submitted' || s === 'created') return 'new';
    if (s === 'preparing' || s === 'cooking' || s === 'in_progress') return 'preparing';
    if (s === 'ready') return 'ready';
    if (s === 'served' || s === 'delivered' || s === 'done' || s === 'completed') return 'served';
    if (s === 'cancelled' || s === 'canceled') return 'cancelled';
    return 'new';
  }

  function parseTimestamp(value) {
    if (!value) return Date.now();
    if (typeof value === 'number') {
      return value < 1e12 ? value * 1000 : value;
    }
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }

  function formatElapsed(createdAt) {
    const diffSec = Math.max(0, Math.floor((Date.now() - parseTimestamp(createdAt)) / 1000));
    if (diffSec < 45) return 'Hozirgina';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} daqiqa oldin`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr} soat oldin`;
    const diffDays = Math.floor(diffHr / 24);
    return `${diffDays} kun oldin`;
  }

  function isToday(createdAt) {
    const d = new Date(parseTimestamp(createdAt));
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  }

  function formatCallMessage(call) {
    if (call.message && String(call.message).trim()) {
      return String(call.message).trim();
    }
    const map = {
      waiter: 'Ofitsiant chaqirdi',
      bill: "Hisob so'radi",
      check: "Hisob so'radi",
      tea: "Choy / Suv so'radi",
      water: "Choy / Suv so'radi",
      drinks: "Choy / Suv so'radi",
      cutlery: "Anjomlar so'radi",
      napkins: "Anjomlar so'radi",
    };
    const key = String(call.type || '').toLowerCase();
    return map[key] || 'Ofitsiant chaqirdi';
  }

  function formatAddonList(addons) {
    if (!Array.isArray(addons) || addons.length === 0) return '';
    return addons
      .map((a) => {
        if (typeof a === 'string') return a;
        if (a && typeof a === 'object') return a.name || a.label || a.uz || '';
        return '';
      })
      .filter(Boolean)
      .join(', ');
  }

  function extractItemName(item) {
    if (!item) return 'Taom';
    if (typeof item.name === 'string') return item.name;
    if (item.name && typeof item.name === 'object') {
      return item.name.uz || item.name.ru || item.name.en || 'Taom';
    }
    return item.title || 'Taom';
  }

  function showToast(message, variant = 'default') {
    const toast = document.createElement('div');
    toast.className = `toast ${variant === 'alert' ? 'toast-alert' : variant === 'error' ? 'toast-error' : ''}`;
    toast.textContent = message;
    el.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'opacity 0.25s, transform 0.25s';
      setTimeout(() => toast.remove(), 260);
    }, 3400);
  }

  function setConnectionStatus(status) {
    el.connectionStatus.classList.remove('live-connecting', 'live-online', 'live-offline');
    const labelEl = el.connectionStatus.querySelector('.live-label');
    if (status === 'online') {
      el.connectionStatus.classList.add('live-online');
      labelEl.textContent = 'Jonli aloqa';
    } else if (status === 'offline') {
      el.connectionStatus.classList.add('live-offline');
      labelEl.textContent = 'Aloqa uzildi';
    } else {
      el.connectionStatus.classList.add('live-connecting');
      labelEl.textContent = 'Ulanmoqda...';
    }
  }

  /* ------------------------------------------------------------------------
     Rendering: KPIs, Calls Banner, Orders Grid
     ------------------------------------------------------------------------ */
  function renderKPIs() {
    let countNew = 0;
    let countPreparing = 0;
    let countReady = 0;
    let countServed = 0;
    let todayCount = 0;
    let todayRevenue = 0;

    for (const order of state.orders) {
      const st = normalizeStatus(order.status);
      if (st === 'new') countNew++;
      else if (st === 'preparing') countPreparing++;
      else if (st === 'ready') countReady++;
      else if (st === 'served') countServed++;

      if (isToday(order.createdAt) && st !== 'cancelled') {
        todayCount++;
        todayRevenue += Number(order.grandTotal ?? order.subtotal ?? 0) || 0;
      }
    }

    el.kpiNew.textContent = String(countNew);
    el.kpiPreparing.textContent = String(countPreparing);
    el.kpiReady.textContent = String(countReady);
    el.kpiTotal.textContent = String(todayCount);
    el.kpiRevenue.textContent = formatSum(todayRevenue);
    el.kpiCardNew.classList.toggle('has-attention', countNew > 0);

    el.countAll.textContent = String(state.orders.length);
    el.countNew.textContent = String(countNew);
    el.countPreparing.textContent = String(countPreparing);
    el.countReady.textContent = String(countReady);
    el.countServed.textContent = String(countServed);
  }

  function renderCalls(force = false) {
    const activeCalls = state.calls.filter((c) => {
      const st = String(c.status || 'active').toLowerCase();
      return st !== 'done' && st !== 'resolved' && st !== 'completed';
    });

    const sig = JSON.stringify(
      activeCalls.map((c) => [c.id, c.table, c.type, c.message, c.status, state.pendingIds.has(`call:${c.id}`)])
    );
    if (!force && sig === state.lastCallsSignature) return;
    state.lastCallsSignature = sig;

    if (activeCalls.length === 0) {
      el.callsBanner.classList.add('hidden');
      el.callsList.innerHTML = '';
      return;
    }

    el.callsBanner.classList.remove('hidden');
    el.callsCountBadge.textContent = `${activeCalls.length} faol`;

    el.callsList.innerHTML = activeCalls
      .map((call) => {
        const busy = state.pendingIds.has(`call:${call.id}`);
        const tableStr = escapeHtml(formatTableInline(call.table));
        const msgStr = escapeHtml(formatCallMessage(call));
        const elapsed = escapeHtml(formatElapsed(call.createdAt));
        return `
          <div class="call-item" data-call-id="${escapeHtml(call.id)}">
            <div class="call-info">
              <div class="call-main-text">
                <span class="call-table-highlight">${tableStr}</span> — ${msgStr}
              </div>
              <div class="call-time" data-created-at="${escapeHtml(call.createdAt || '')}">${elapsed}</div>
            </div>
            <button
              class="btn-call-accept"
              type="button"
              data-action="accept-call"
              data-id="${escapeHtml(call.id)}"
              ${busy ? 'disabled' : ''}
            >
              ${busy ? 'Saqlanmoqda...' : '✓ Qabul qildim'}
            </button>
          </div>
        `;
      })
      .join('');
  }

  function getStatusMeta(status) {
    switch (status) {
      case 'new':
        return { label: '🆕 Yangi', pillClass: 'pill-new' };
      case 'preparing':
        return { label: '🔥 Tayyorlanmoqda', pillClass: 'pill-preparing' };
      case 'ready':
        return { label: '✅ Tayyor', pillClass: 'pill-ready' };
      case 'served':
        return { label: '🏁 Yetkazildi', pillClass: 'pill-served' };
      case 'cancelled':
        return { label: '✕ Bekor qilindi', pillClass: 'pill-cancelled' };
      default:
        return { label: '🆕 Yangi', pillClass: 'pill-new' };
    }
  }

  function renderOrderActions(order, status) {
    const busy = state.pendingIds.has(`order:${order.id}`);
    const idAttr = escapeHtml(order.id);

    if (status === 'new') {
      return `
        <button class="btn-workflow btn-prepare" type="button" data-action="set-status" data-id="${idAttr}" data-status="preparing" ${busy ? 'disabled' : ''}>
          ${busy ? 'Yangilanmoqda...' : '🔥 Tayyorlash'}
        </button>
        <button class="btn-cancel" type="button" title="Bekor qilish" aria-label="Buyurtmani bekor qilish" data-action="set-status" data-id="${idAttr}" data-status="cancelled" ${busy ? 'disabled' : ''}>
          ✕
        </button>
      `;
    }
    if (status === 'preparing') {
      return `
        <button class="btn-workflow btn-ready" type="button" data-action="set-status" data-id="${idAttr}" data-status="ready" ${busy ? 'disabled' : ''}>
          ${busy ? 'Yangilanmoqda...' : '✅ Tayyor'}
        </button>
      `;
    }
    if (status === 'ready') {
      return `
        <button class="btn-workflow btn-served" type="button" data-action="set-status" data-id="${idAttr}" data-status="served" ${busy ? 'disabled' : ''}>
          ${busy ? 'Yangilanmoqda...' : '🏁 Olib borildi'}
        </button>
      `;
    }
    if (status === 'served') {
      return `<div class="workflow-done-label">✓ Mijozga muvaffaqiyatli yetkazildi</div>`;
    }
    return `<div class="workflow-done-label">✕ Buyurtma bekor qilingan</div>`;
  }

  function renderOrders(force = false) {
    const priority = { new: 0, preparing: 1, ready: 2, served: 3, cancelled: 4 };

    const filtered = state.orders
      .filter((order) => {
        if (state.tableFilter && normalizeTableNum(order.table) !== state.tableFilter) return false;
        if (state.activeFilter === 'all') return true;
        return normalizeStatus(order.status) === state.activeFilter;
      })
      .sort((a, b) => {
        const pa = priority[normalizeStatus(a.status)] ?? 5;
        const pb = priority[normalizeStatus(b.status)] ?? 5;
        if (pa !== pb) return pa - pb;
        return parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt);
      });

    if (el.tableFilterBanner) {
      el.tableFilterBanner.classList.toggle('hidden', !state.tableFilter);
      if (state.tableFilter) {
        el.tableFilterLabel.textContent = `🪑 STOL #${state.tableFilter} buyurtmalari`;
      }
    }

    const sig =
      state.activeFilter +
      '::' +
      (state.tableFilter || '') +
      '::' +
      JSON.stringify(
        filtered.map((o) => [
          o.id,
          o.status,
          o.table,
          o.grandTotal,
          o.note,
          o.dislikes,
          (o.items || []).length,
          state.pendingIds.has(`order:${o.id}`),
        ])
      );

    if (!force && sig === state.lastOrdersSignature) return;
    state.lastOrdersSignature = sig;

    if (filtered.length === 0) {
      el.ordersGrid.innerHTML = '';
      el.emptyState.classList.remove('hidden');
      const filterNames = {
        all: "Hozircha buyurtmalar yo'q",
        new: "Yangi buyurtmalar yo'q",
        preparing: "Tayyorlanayotgan buyurtmalar yo'q",
        ready: "Tayyor buyurtmalar yo'q",
        served: "Yetkazilgan buyurtmalar yo'q",
      };
      el.emptyTitle.textContent = filterNames[state.activeFilter] || "Buyurtmalar yo'q";
      return;
    }

    el.emptyState.classList.add('hidden');

    el.ordersGrid.innerHTML = filtered
      .map((order) => {
        const status = normalizeStatus(order.status);
        const meta = getStatusMeta(status);
        const items = Array.isArray(order.items) ? order.items : [];
        const dislikes = Array.isArray(order.dislikes)
          ? order.dislikes.map((d) => String(d).trim()).filter(Boolean)
          : [];
        const note = String(order.note || '').trim();
        const hasNoteOrDislikes = dislikes.length > 0 || note.length > 0;

        const itemsHtml = items
          .map((item) => {
            const qty = Number(item.qty ?? item.quantity ?? 1) || 1;
            const name = escapeHtml(extractItemName(item));
            const addonsStr = formatAddonList(item.addons);
            const linePrice = (Number(item.price) || 0) * qty;
            return `
              <li class="order-item">
                <div class="item-left">
                  <span class="item-qty">${qty}×</span>
                  <div class="item-details">
                    <span class="item-name">${name}</span>
                    ${addonsStr ? `<span class="item-addons">+ ${escapeHtml(addonsStr)}</span>` : ''}
                  </div>
                </div>
                <span class="item-price">${escapeHtml(formatSum(linePrice))}</span>
              </li>
            `;
          })
          .join('');

        const noteHtml = hasNoteOrDislikes
          ? `
            <div class="note-alert-box">
              <div class="note-alert-head">
                <span aria-hidden="true">⚠️</span>
                <span>DIQQAT: IZOH VA YOQTIRMAYDIGAN NARSALAR</span>
              </div>
              ${
                dislikes.length > 0
                  ? `<div class="dislike-chips">${dislikes
                      .map((chip) => `<span class="dislike-chip">✕ ${escapeHtml(chip)}</span>`)
                      .join('')}</div>`
                  : ''
              }
              ${note ? `<div class="note-text">“${escapeHtml(note)}”</div>` : ''}
            </div>
          `
          : '';

        const serviceFee = Number(order.serviceFee) || 0;
        const subtotal = Number(order.subtotal) || 0;
        const grandTotal = Number(order.grandTotal ?? subtotal + serviceFee) || 0;
        const breakdown =
          serviceFee > 0 ? `Taomlar: ${formatSum(subtotal)} • Xizmat: ${formatSum(serviceFee)}` : 'Jami to‘lov';

        return `
          <article class="order-card status-${status}" data-order-id="${escapeHtml(order.id)}">
            <div class="order-head">
              <div class="table-badge">${escapeHtml(formatTableBadge(order.table))}</div>
              <div class="order-meta-right">
                <button class="btn-receipt-mini" type="button" data-action="open-receipt" data-id="${escapeHtml(order.id)}">🖨️ Chek</button>
                <span class="status-pill ${meta.pillClass}">${meta.label}</span>
              </div>
            </div>

            <div class="order-submeta">
              <span class="order-id">#${escapeHtml(order.id)}</span>
              <span class="order-elapsed" data-created-at="${escapeHtml(order.createdAt || '')}">
                ⏱ ${escapeHtml(formatElapsed(order.createdAt))}
              </span>
            </div>

            <ul class="order-items">
              ${itemsHtml || '<li class="order-item"><span class="item-name">Taomlar ro‘yxati bo‘sh</span></li>'}
            </ul>

            ${noteHtml}

            <div class="order-footer">
              <div class="order-totals">
                <span class="total-breakdown">${escapeHtml(breakdown)}</span>
                <span class="grand-total">${escapeHtml(formatSum(grandTotal))}</span>
              </div>
              <div class="order-actions">
                ${renderOrderActions(order, status)}
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function refreshElapsedLabels() {
    document.querySelectorAll('[data-created-at]').forEach((node) => {
      const ts = node.getAttribute('data-created-at');
      if (!ts) return;
      const elapsed = formatElapsed(ts);
      if (node.classList.contains('order-elapsed')) {
        node.textContent = `⏱ ${elapsed}`;
      } else {
        node.textContent = elapsed;
      }
    });
  }

  /* ------------------------------------------------------------------------
     API Polling & Mutations
     ------------------------------------------------------------------------ */
  async function fetchDashboardData() {
    if (state.isPolling) return;
    state.isPolling = true;

    try {
      const [ordersRes, callsRes] = await Promise.all([
        fetch('/api/orders', { cache: 'no-store' }),
        fetch('/api/calls', { cache: 'no-store' }),
      ]);

      if (!ordersRes.ok || !callsRes.ok) {
        throw new Error(`HTTP ${ordersRes.status}/${callsRes.status}`);
      }

      const [ordersData, callsData] = await Promise.all([ordersRes.json(), callsRes.json()]);
      const orders = Array.isArray(ordersData.orders) ? ordersData.orders : [];
      const calls = Array.isArray(callsData.calls) ? callsData.calls : [];

      // Detect new incoming orders & calls after first load
      if (state.initialized) {
        let hasNewOrder = false;
        let latestOrderTable = '';
        for (const o of orders) {
          if (!state.knownOrderIds.has(o.id) && normalizeStatus(o.status) === 'new') {
            hasNewOrder = true;
            latestOrderTable = formatTableInline(o.table);
          }
        }

        let hasNewCall = false;
        let latestCallText = '';
        for (const c of calls) {
          const st = String(c.status || 'active').toLowerCase();
          if (!state.knownCallIds.has(c.id) && st !== 'done' && st !== 'resolved' && st !== 'completed') {
            hasNewCall = true;
            latestCallText = `${formatTableInline(c.table)} — ${formatCallMessage(c)}`;
          }
        }

        if (hasNewCall) {
          playChime('call');
          showToast(`🔔 ${latestCallText}`, 'alert');
        } else if (hasNewOrder) {
          playChime('order');
          showToast(`🆕 Yangi buyurtma: ${latestOrderTable}`, 'alert');
        }
      }

      state.orders = orders;
      state.calls = calls;
      orders.forEach((o) => state.knownOrderIds.add(o.id));
      calls.forEach((c) => state.knownCallIds.add(c.id));
      state.initialized = true;

      setConnectionStatus('online');
      const nowStr = new Date().toLocaleTimeString('uz-UZ', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      el.lastSyncText.textContent = `Oxirgi yangilanish: ${nowStr}`;

      renderKPIs();
      renderCalls();
      renderOrders();
      renderTables();
    } catch (err) {
      setConnectionStatus('offline');
      el.lastSyncText.textContent = 'Server bilan aloqa qayta tiklanmoqda...';
    } finally {
      state.isPolling = false;
    }
  }

  async function updateOrderStatus(orderId, newStatus) {
    const key = `order:${orderId}`;
    if (state.pendingIds.has(key)) return;
    state.pendingIds.add(key);
    renderOrders(true);

    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const target = state.orders.find((o) => String(o.id) === String(orderId));
      if (target) target.status = newStatus;

      const labels = {
        preparing: '🔥 Buyurtma tayyorlanmoqda',
        ready: '✅ Buyurtma tayyor!',
        served: '🏁 Buyurtma olib borildi',
        cancelled: '✕ Buyurtma bekor qilindi',
      };
      showToast(labels[newStatus] || 'Holat yangilandi');
    } catch (err) {
      showToast('Xatolik: buyurtma holatini yangilab bo‘lmadi', 'error');
    } finally {
      state.pendingIds.delete(key);
      renderKPIs();
      renderOrders(true);
      fetchDashboardData();
    }
  }

  async function acceptCall(callId) {
    const key = `call:${callId}`;
    if (state.pendingIds.has(key)) return;
    state.pendingIds.add(key);
    renderCalls(true);

    try {
      const res = await fetch(`/api/calls/${encodeURIComponent(callId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done' }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const target = state.calls.find((c) => String(c.id) === String(callId));
      if (target) target.status = 'done';
      showToast('✓ Chaqiruv qabul qilindi');
    } catch (err) {
      showToast('Xatolik: chaqiruvni yakunlab bo‘lmadi', 'error');
    } finally {
      state.pendingIds.delete(key);
      renderCalls(true);
      fetchDashboardData();
    }
  }

  /* ------------------------------------------------------------------------
     Event Listeners & Initialization
     ------------------------------------------------------------------------ */
  function bindEvents() {
    el.soundToggleBtn.addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      localStorage.setItem(SOUND_PREF_KEY, state.soundEnabled ? 'on' : 'off');
      updateSoundUI();
      if (state.soundEnabled) {
        playChime('order');
        showToast('🔊 Ovozli bildirishnoma yoqildi');
      } else {
        showToast("🔇 Ovozli bildirishnoma o'chirildi");
      }
    });

    el.refreshBtn.addEventListener('click', () => {
      el.refreshBtn.classList.add('spinning');
      setTimeout(() => el.refreshBtn.classList.remove('spinning'), 620);
      fetchDashboardData();
    });

    el.filterTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const filter = tab.getAttribute('data-filter') || 'all';
        if (filter === state.activeFilter) return;
        state.activeFilter = filter;
        el.filterTabs.forEach((t) => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        renderOrders(true);
      });
    });

    el.ordersGrid.addEventListener('click', (e) => {
      const receiptBtn = e.target.closest('[data-action="open-receipt"]');
      if (receiptBtn) {
        openReceipt(receiptBtn.getAttribute('data-id'));
        return;
      }
      const btn = e.target.closest('[data-action="set-status"]');
      if (!btn) return;
      const orderId = btn.getAttribute('data-id');
      const nextStatus = btn.getAttribute('data-status');
      if (orderId && nextStatus) {
        updateOrderStatus(orderId, nextStatus);
      }
    });

    el.viewTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const view = tab.getAttribute('data-view');
        if (!view) return;
        state.activeView = view;
        el.viewTabs.forEach((t) => t.classList.toggle('active', t === tab));
        el.viewOrders.classList.toggle('hidden', view !== 'orders');
        el.viewTables.classList.toggle('hidden', view !== 'tables');
        el.viewMenu.classList.toggle('hidden', view !== 'menu');
        if (view === 'tables') renderTables();
        if (view === 'menu') renderMenuAdmin();
      });
    });

    if (el.clearServedBtn) {
      el.clearServedBtn.addEventListener('click', clearServedOrders);
    }
    if (el.clearTableFilterBtn) {
      el.clearTableFilterBtn.addEventListener('click', () => {
        state.tableFilter = null;
        renderOrders(true);
      });
    }
    if (el.tablesGrid) {
      el.tablesGrid.addEventListener('click', (e) => {
        const tile = e.target.closest('[data-table-num]');
        if (!tile) return;
        const num = tile.getAttribute('data-table-num');
        state.tableFilter = num;
        state.activeFilter = 'all';
        el.filterTabs.forEach((t) => {
          const active = t.getAttribute('data-filter') === 'all';
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        state.activeView = 'orders';
        el.viewTabs.forEach((t) => t.classList.toggle('active', t.getAttribute('data-view') === 'orders'));
        el.viewOrders.classList.remove('hidden');
        el.viewTables.classList.add('hidden');
        el.viewMenu.classList.add('hidden');
        renderOrders(true);
      });
    }
    if (el.menuAdminList) {
      el.menuAdminList.addEventListener('click', (e) => {
        const toggleBtn = e.target.closest('[data-toggle-avail]');
        if (toggleBtn) {
          const dishId = toggleBtn.getAttribute('data-toggle-avail');
          const cur = state.menuOverrides[dishId]?.available !== false;
          updateMenuState(dishId, { available: !cur });
          return;
        }
        const saveBtn = e.target.closest('[data-save-price]');
        if (saveBtn) {
          const dishId = saveBtn.getAttribute('data-save-price');
          const input = el.menuAdminList.querySelector(`input[data-price-input="${dishId}"]`);
          if (input) {
            const val = parseInt(input.value, 10);
            if (!isNaN(val) && val >= 0) {
              updateMenuState(dishId, { price: val });
            }
          }
        }
      });
    }
    if (el.closeReceiptBtn) el.closeReceiptBtn.addEventListener('click', closeReceipt);
    if (el.dismissReceiptBtn) el.dismissReceiptBtn.addEventListener('click', closeReceipt);
    if (el.printReceiptBtn) el.printReceiptBtn.addEventListener('click', () => window.print());
    if (el.receiptModal) {
      el.receiptModal.addEventListener('click', (e) => {
        if (e.target === el.receiptModal) closeReceipt();
      });
    }

    el.callsList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="accept-call"]');
      if (!btn) return;
      const callId = btn.getAttribute('data-id');
      if (callId) {
        acceptCall(callId);
      }
    });

    // Unlock Web Audio on first user interaction anywhere
    document.addEventListener(
      'pointerdown',
      () => {
        if (state.soundEnabled) getAudioContext();
      },
      { once: true }
    );
  }

  /* ------------------------------------------------------------------------
     Tables Map, Stop-List / Price Editor & Printable Receipt
     ------------------------------------------------------------------------ */
  function normalizeTableNum(table) {
    const raw = String(table ?? '01').replace(/[^\d]/g, '');
    return raw ? raw.padStart(2, '0') : '01';
  }

  function renderTables() {
    if (!el.tablesGrid) return;
    const nums = new Set();
    for (let i = 1; i <= 12; i++) nums.add(String(i).padStart(2, '0'));
    state.orders.forEach((o) => nums.add(normalizeTableNum(o.table)));
    state.calls.forEach((c) => nums.add(normalizeTableNum(c.table)));

    const sorted = Array.from(nums).sort();
    el.tablesGrid.innerHTML = sorted
      .map((num) => {
        const tOrders = state.orders.filter(
          (o) => normalizeTableNum(o.table) === num && normalizeStatus(o.status) !== 'cancelled'
        );
        const activeOrders = tOrders.filter((o) => normalizeStatus(o.status) !== 'served');
        const hasReady = activeOrders.some((o) => normalizeStatus(o.status) === 'ready');
        const hasCall = state.calls.some(
          (c) => normalizeTableNum(c.table) === num && String(c.status || 'active').toLowerCase() === 'active'
        );
        const totalSum = activeOrders.reduce((s, o) => s + (Number(o.grandTotal) || 0), 0);

        let stateClass = 'state-free';
        let stateLabel = "Bo'sh";
        if (hasCall) {
          stateClass = 'state-call';
          stateLabel = '🔔 Chaqiruv';
        } else if (hasReady) {
          stateClass = 'state-ready';
          stateLabel = '✅ Tayyor';
        } else if (activeOrders.length > 0) {
          stateClass = 'state-busy';
          stateLabel = `${activeOrders.length} faol`;
        }

        return `
          <button type="button" class="table-tile ${stateClass}" data-table-num="${num}">
            <div class="table-tile-top">
              <span class="table-tile-num">STOL #${num}</span>
              <span class="table-tile-state">${stateLabel}</span>
            </div>
            <div class="table-tile-meta">${tOrders.length > 0 ? `Jami buyurtma: ${tOrders.length} ta` : 'Buyurtma yo‘q'}</div>
            <div class="table-tile-sum">${totalSum > 0 ? formatSum(totalSum) : '—'}</div>
          </button>
        `;
      })
      .join('');
  }

  async function fetchMenuState() {
    try {
      const res = await fetch('/api/menu-state', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      state.menuOverrides = data && typeof data.overrides === 'object' ? data.overrides : {};
      renderMenuAdmin();
    } catch (_) {}
  }

  function renderMenuAdmin() {
    if (!el.menuAdminList || typeof DISHES === 'undefined') return;
    let soldOutCount = 0;

    el.menuAdminList.innerHTML = DISHES.map((dish) => {
      const ov = state.menuOverrides[dish.id] || {};
      const isAvail = ov.available !== false;
      if (!isAvail) soldOutCount++;
      const curPrice = typeof ov.price === 'number' ? ov.price : dish.price;
      const name = (dish.name && (dish.name.uz || dish.name.ru || dish.name.en)) || dish.id;

      return `
        <div class="admin-dish-card ${isAvail ? '' : 'sold-out'}">
          <img class="admin-dish-img" src="${escapeHtml(dish.image)}" alt="${escapeHtml(name)}" />
          <div class="admin-dish-info">
            <div class="admin-dish-name">${escapeHtml(name)}</div>
            <div class="admin-price-row">
              <input type="number" min="0" step="1000" class="admin-price-input" data-price-input="${escapeHtml(dish.id)}" value="${curPrice}" />
              <button type="button" class="admin-save-price" data-save-price="${escapeHtml(dish.id)}">Saqlash</button>
            </div>
          </div>
          <button type="button" class="toggle-avail-btn ${isAvail ? 'is-on' : 'is-off'}" data-toggle-avail="${escapeHtml(dish.id)}">
            ${isAvail ? '✓ Mavjud' : '✕ Tugagan'}
          </button>
        </div>
      `;
    }).join('');

    if (el.stopListCountPill) {
      el.stopListCountPill.textContent = `${soldOutCount} ta tugagan`;
    }
  }

  async function updateMenuState(dishId, patch) {
    try {
      const res = await fetch(`/api/menu-state/${encodeURIComponent(dishId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data && data.overrides) state.menuOverrides = data.overrides;
      renderMenuAdmin();
      showToast(
        patch.available === false
          ? 'Taom stop-listga olindi (Tugagan)'
          : patch.available === true
          ? 'Taom yana menyuda mavjud!'
          : 'Narx muvaffaqiyatli yangilandi!'
      );
    } catch (_) {
      showToast('Xatolik: saqlab bo‘lmadi', 'error');
    }
  }

  async function clearServedOrders() {
    if (!confirm('Yetkazilgan va bekor qilingan buyurtmalarni ro‘yxatdan tozalaysizmi?')) return;
    try {
      const res = await fetch('/api/orders', { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      showToast(`🗑️ ${data.deletedCount || 0} ta buyurtma tozalandi`);
      fetchDashboardData();
    } catch (_) {
      showToast('Xatolik: tozalab bo‘lmadi', 'error');
    }
  }

  function openReceipt(orderId) {
    const order = state.orders.find((o) => String(o.id) === String(orderId));
    if (!order || !el.printableReceipt) return;
    const items = Array.isArray(order.items) ? order.items : [];
    const dislikes = Array.isArray(order.dislikes) ? order.dislikes : [];
    const note = String(order.note || '').trim();
    const dt = order.createdAt ? new Date(order.createdAt).toLocaleString('uz-UZ') : new Date().toLocaleString('uz-UZ');

    const rowsHtml = items
      .map((it) => {
        const qty = Number(it.qty || 1);
        const unit = Number(it.price || 0);
        const name = escapeHtml(it.name || 'Taom');
        return `<div class="rcp-row"><span>${qty}x ${name}</span><span>${formatSum(unit * qty)}</span></div>`;
      })
      .join('');

    const noteHtml =
      dislikes.length || note
        ? `<div class="rcp-note"><strong>IZOH:</strong> ${escapeHtml([dislikes.join(', '), note].filter(Boolean).join(' • '))}</div>`
        : '';

    el.printableReceipt.innerHTML = `
      <div class="rcp-brand">SAFFRON</div>
      <div class="rcp-sub">MODERN UZBEK &amp; GRILL</div>
      <div class="rcp-hr"></div>
      <div class="rcp-row"><span>Buyurtma:</span><span>#${escapeHtml(order.id)}</span></div>
      <div class="rcp-row"><span>Stol:</span><span>${escapeHtml(formatTableBadge(order.table))}</span></div>
      <div class="rcp-row"><span>Sana:</span><span>${escapeHtml(dt)}</span></div>
      <div class="rcp-hr"></div>
      ${rowsHtml}
      ${noteHtml}
      <div class="rcp-hr"></div>
      <div class="rcp-row"><span>Taomlar:</span><span>${formatSum(order.subtotal || 0)}</span></div>
      <div class="rcp-row"><span>Xizmat (10%):</span><span>${formatSum(order.serviceFee || 0)}</span></div>
      <div class="rcp-row bold"><span>JAMI:</span><span>${formatSum(order.grandTotal || 0)}</span></div>
      <div class="rcp-foot">Tashrifingiz uchun rahmat!<br/>Yoqimli ishtaha ✦</div>
    `;

    el.receiptModal.classList.remove('hidden');
    el.receiptModal.setAttribute('aria-hidden', 'false');
  }

  function closeReceipt() {
    if (!el.receiptModal) return;
    el.receiptModal.classList.add('hidden');
    el.receiptModal.setAttribute('aria-hidden', 'true');
  }

  function init() {
    updateSoundUI();
    bindEvents();
    fetchDashboardData();
    fetchMenuState();
    setInterval(fetchDashboardData, POLL_INTERVAL_MS);
    setInterval(refreshElapsedLabels, 15000);
  }

  init();
})();
