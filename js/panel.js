/* ==========================================================================
   SAFFRON — Clean Professional Waiter & Kitchen Panel Engine
   ========================================================================== */

(() => {
  'use strict';

  const POLL_MS = 2500;
  const SOUND_KEY = 'saffron_panel_sound';

  const state = {
    orders: [],
    calls: [],
    activeFilter: 'all',
    activeView: 'orders',
    tableFilter: null,
    menuOverrides: {},
    soundEnabled: localStorage.getItem(SOUND_KEY) !== 'off',
    isPolling: false,
    initialized: false,
    knownOrderIds: new Set(),
    knownCallIds: new Set(),
    pendingIds: new Set(),
    lastOrdersSig: '',
    lastCallsSig: '',
    audioCtx: null,
  };

  const $ = (id) => document.getElementById(id);

  const el = {
    conn: $('connectionStatus'),
    soundBtn: $('soundToggleBtn'),
    refreshBtn: $('refreshBtn'),
    navTabs: document.querySelectorAll('.nav-tab'),
    viewOrders: $('viewOrders'),
    viewTables: $('viewTables'),
    viewMenu: $('viewMenu'),
    kpiNew: $('kpiNew'),
    kpiPreparing: $('kpiPreparing'),
    kpiReady: $('kpiReady'),
    kpiTotal: $('kpiTotal'),
    kpiRevenue: $('kpiRevenue'),
    callsBanner: $('callsBanner'),
    callsCountBadge: $('callsCountBadge'),
    callsList: $('callsList'),
    filterTabs: document.querySelectorAll('.filter-tab'),
    countAll: $('countAll'),
    countNew: $('countNew'),
    countPreparing: $('countPreparing'),
    countReady: $('countReady'),
    countServed: $('countServed'),
    lastSyncText: $('lastSyncText'),
    clearServedBtn: $('clearServedBtn'),
    tableFilterBanner: $('tableFilterBanner'),
    tableFilterLabel: $('tableFilterLabel'),
    clearTableFilterBtn: $('clearTableFilterBtn'),
    ordersGrid: $('ordersGrid'),
    emptyState: $('emptyState'),
    emptyTitle: $('emptyTitle'),
    tablesGrid: $('tablesGrid'),
    menuAdminList: $('menuAdminList'),
    stopListCountPill: $('stopListCountPill'),
    receiptModal: $('receiptModal'),
    printableReceipt: $('printableReceipt'),
    closeReceiptBtn: $('closeReceiptBtn'),
    dismissReceiptBtn: $('dismissReceiptBtn'),
    printReceiptBtn: $('printReceiptBtn'),
    toastContainer: $('toastContainer'),
  };

  /* ---- Helpers ---- */
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatSum(val) {
    return Math.round(Number(val) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
  }

  function normTable(t) {
    const d = String(t ?? '01').replace(/[^\d]/g, '');
    return d ? d.padStart(2, '0') : '01';
  }

  function normStatus(s) {
    const v = String(s || 'new').toLowerCase().trim();
    if (['pending', 'submitted', 'created'].includes(v)) return 'new';
    if (['preparing', 'cooking', 'in_progress'].includes(v)) return 'preparing';
    if (v === 'ready') return 'ready';
    if (['served', 'delivered', 'done', 'completed'].includes(v)) return 'served';
    if (['cancelled', 'canceled'].includes(v)) return 'cancelled';
    return 'new';
  }

  function statusMeta(st) {
    const map = {
      new: { label: 'Yangi', cls: 'pill-new' },
      preparing: { label: 'Jarayonda', cls: 'pill-preparing' },
      ready: { label: 'Tayyor', cls: 'pill-ready' },
      served: { label: 'Yetkazildi', cls: 'pill-served' },
      cancelled: { label: 'Bekor qilingan', cls: 'pill-cancelled' },
    };
    return map[st] || map.new;
  }

  function elapsedText(iso) {
    const t = Date.parse(iso || '');
    if (isNaN(t)) return 'Hozir';
    const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
    if (sec < 60) return 'Hozirgina';
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min} daq oldin`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} soat oldin`;
    return `${Math.floor(hr / 24)} kun oldin`;
  }

  function toast(msg, type = 'info') {
    const d = document.createElement('div');
    d.className = `toast ${type === 'error' ? 'toast-error' : ''}`;
    d.textContent = msg;
    el.toastContainer.appendChild(d);
    setTimeout(() => d.remove(), 3000);
  }

  /* ---- Web Audio Chime ---- */
  function playChime(kind = 'order') {
    if (!state.soundEnabled) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!state.audioCtx) state.audioCtx = new AC();
      if (state.audioCtx.state === 'suspended') state.audioCtx.resume().catch(() => {});
      const now = state.audioCtx.currentTime;
      const notes = kind === 'call' ? [880, 1175] : [659, 880];
      notes.forEach((f, i) => {
        const osc = state.audioCtx.createOscillator();
        const g = state.audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.14);
        g.gain.setValueAtTime(0.0001, now + i * 0.14);
        g.gain.exponentialRampToValueAtTime(0.14, now + i * 0.14 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.28);
        osc.connect(g);
        g.connect(state.audioCtx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.3);
      });
    } catch (_) {}
  }

  function updateSoundUI() {
    el.soundBtn.classList.toggle('sound-off', !state.soundEnabled);
    el.soundBtn.setAttribute('aria-pressed', String(state.soundEnabled));
  }

  /* ---- KPIs ---- */
  function renderKPIs() {
    let n = 0, p = 0, r = 0, s = 0, sum = 0;
    state.orders.forEach((o) => {
      const st = normStatus(o.status);
      if (st === 'new') n++;
      else if (st === 'preparing') p++;
      else if (st === 'ready') r++;
      else if (st === 'served') s++;
      if (st !== 'cancelled') sum += Number(o.grandTotal) || 0;
    });

    const activeTotal = state.orders.filter((o) => normStatus(o.status) !== 'cancelled').length;
    el.kpiNew.textContent = n;
    el.kpiPreparing.textContent = p;
    el.kpiReady.textContent = r;
    el.kpiTotal.textContent = activeTotal;
    el.kpiRevenue.textContent = formatSum(sum);

    el.countAll.textContent = state.orders.length;
    el.countNew.textContent = n;
    el.countPreparing.textContent = p;
    el.countReady.textContent = r;
    el.countServed.textContent = s;
  }

  /* ---- Waiter Service Calls ---- */
  function renderCalls(force = false) {
    const active = state.calls.filter((c) => String(c.status || 'active').toLowerCase() === 'active');
    const sig = active.map((c) => `${c.id}:${c.status}`).join(',');
    if (!force && sig === state.lastCallsSig) return;
    state.lastCallsSig = sig;

    el.callsBanner.classList.toggle('hidden', active.length === 0);
    el.callsCountBadge.textContent = active.length;
    el.callsList.innerHTML = active
      .map(
        (c) => `
      <div class="call-card">
        <div>
          <div class="call-table">STOL #${esc(normTable(c.table))}</div>
          <div class="call-msg">${esc(c.message || 'Ofitsiant chaqirdi')}</div>
        </div>
        <button class="btn-accept-call" type="button" data-accept-call="${esc(c.id)}">Qabul qildim</button>
      </div>`
      )
      .join('');
  }

  /* ---- Orders Grid ---- */
  function renderActions(order, st) {
    const busy = state.pendingIds.has(`o:${order.id}`);
    const dis = busy ? 'disabled' : '';
    const id = esc(order.id);
    if (st === 'new') {
      return `
        <button class="btn-action btn-prepare" ${dis} data-set-status="preparing" data-id="${id}">Tayyorlash</button>
        <button class="btn-cancel" ${dis} data-set-status="cancelled" data-id="${id}" title="Bekor qilish">✕</button>`;
    }
    if (st === 'preparing') {
      return `
        <button class="btn-action btn-ready" ${dis} data-set-status="ready" data-id="${id}">Tayyor</button>
        <button class="btn-cancel" ${dis} data-set-status="cancelled" data-id="${id}" title="Bekor qilish">✕</button>`;
    }
    if (st === 'ready') {
      return `<button class="btn-action btn-served" ${dis} data-set-status="served" data-id="${id}">Olib borildi</button>`;
    }
    return '';
  }

  function renderOrders(force = false) {
    const orderPrio = { new: 0, preparing: 1, ready: 2, served: 3, cancelled: 4 };
    const filtered = state.orders
      .filter((o) => {
        if (state.tableFilter && normTable(o.table) !== state.tableFilter) return false;
        if (state.activeFilter === 'all') return true;
        return normStatus(o.status) === state.activeFilter;
      })
      .sort((a, b) => {
        const pa = orderPrio[normStatus(a.status)] ?? 5;
        const pb = orderPrio[normStatus(b.status)] ?? 5;
        if (pa !== pb) return pa - pb;
        return (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0);
      });

    el.tableFilterBanner.classList.toggle('hidden', !state.tableFilter);
    if (state.tableFilter) {
      el.tableFilterLabel.textContent = `STOL #${state.tableFilter} buyurtmalari`;
    }

    const sig =
      `${state.activeFilter}|${state.tableFilter || ''}|` +
      filtered.map((o) => `${o.id}:${o.status}:${state.pendingIds.has(`o:${o.id}`)}`).join(',');
    if (!force && sig === state.lastOrdersSig) return;
    state.lastOrdersSig = sig;

    if (filtered.length === 0) {
      el.ordersGrid.innerHTML = '';
      el.emptyState.classList.remove('hidden');
      return;
    }
    el.emptyState.classList.add('hidden');

    el.ordersGrid.innerHTML = filtered
      .map((o) => {
        const st = normStatus(o.status);
        const meta = statusMeta(st);
        const items = Array.isArray(o.items) ? o.items : [];
        const dislikes = Array.isArray(o.dislikes) ? o.dislikes.filter(Boolean) : [];
        const note = String(o.note || '').trim();

        const itemsHtml = items
          .map((it) => {
            const qty = Number(it.qty || 1);
            const name = esc(it.name || 'Taom');
            const addons = Array.isArray(it.addons) && it.addons.length ? it.addons.join(', ') : '';
            return `
              <li class="order-item">
                <div class="item-left">
                  <span class="item-qty">${qty}×</span>
                  <div class="item-details">
                    <span class="item-name">${name}</span>
                    ${addons ? `<span class="item-addons">+ ${esc(addons)}</span>` : ''}
                  </div>
                </div>
                <span class="item-price">${formatSum((Number(it.price) || 0) * qty)}</span>
              </li>`;
          })
          .join('');

        const noteHtml =
          dislikes.length || note
            ? `
            <div class="note-alert-box">
              <div class="note-alert-head">Mijoz izohi</div>
              ${dislikes.length ? `<div class="dislike-chips">${dislikes.map((d) => `<span class="dislike-chip">${esc(d)}</span>`).join('')}</div>` : ''}
              ${note ? `<div class="note-text">${esc(note)}</div>` : ''}
            </div>`
            : '';

        const actions = renderActions(o, st);
        return `
          <article class="order-card status-${st}">
            <div class="order-head">
              <div class="order-table-group">
                <span class="table-badge">STOL #${esc(normTable(o.table))}</span>
                <span class="order-id">#${esc(o.id)}</span>
              </div>
              <span class="status-pill ${meta.cls}">${meta.label}</span>
            </div>
            <div class="order-submeta">
              <span data-ts="${esc(o.createdAt || '')}">${esc(elapsedText(o.createdAt))}</span>
              <button class="btn-receipt-mini" type="button" data-open-receipt="${esc(o.id)}">Chek</button>
            </div>
            <ul class="order-items">${itemsHtml}</ul>
            ${noteHtml}
            <div class="order-footer">
              <div class="order-totals">
                <span class="total-breakdown">Xizmat (10%): ${formatSum(o.serviceFee || 0)}</span>
                <span class="grand-total">${formatSum(o.grandTotal || 0)}</span>
              </div>
              ${actions ? `<div class="order-actions">${actions}</div>` : ''}
            </div>
          </article>`;
      })
      .join('');
  }

  /* ---- Tables Map ---- */
  function renderTables() {
    const nums = new Set();
    for (let i = 1; i <= 12; i++) nums.add(String(i).padStart(2, '0'));
    state.orders.forEach((o) => nums.add(normTable(o.table)));
    state.calls.forEach((c) => nums.add(normTable(c.table)));

    el.tablesGrid.innerHTML = Array.from(nums)
      .sort()
      .map((num) => {
        const list = state.orders.filter((o) => normTable(o.table) === num && normStatus(o.status) !== 'cancelled');
        const active = list.filter((o) => normStatus(o.status) !== 'served');
        const hasReady = active.some((o) => normStatus(o.status) === 'ready');
        const hasCall = state.calls.some((c) => normTable(c.table) === num && String(c.status || 'active') === 'active');
        const sum = active.reduce((s, o) => s + (Number(o.grandTotal) || 0), 0);

        let cls = 'state-free', label = "Bo'sh";
        if (hasCall) { cls = 'state-call'; label = 'Chaqiruv'; }
        else if (hasReady) { cls = 'state-ready'; label = 'Tayyor'; }
        else if (active.length) { cls = 'state-busy'; label = `${active.length} faol`; }

        return `
          <button type="button" class="table-tile ${cls}" data-table-num="${num}">
            <div class="table-tile-top">
              <span class="table-tile-num">Stol #${num}</span>
              <span class="table-tile-state">${label}</span>
            </div>
            <div class="table-tile-meta">${list.length ? `${list.length} ta buyurtma` : "Buyurtma yo'q"}</div>
            <div class="table-tile-sum">${sum > 0 ? formatSum(sum) : '—'}</div>
          </button>`;
      })
      .join('');
  }

  /* ---- Stop-list & Price Editor ---- */
  function renderMenuAdmin() {
    if (typeof DISHES === 'undefined') return;
    let soldOut = 0;
    el.menuAdminList.innerHTML = DISHES.map((d) => {
      const ov = state.menuOverrides[d.id] || {};
      const avail = ov.available !== false;
      if (!avail) soldOut++;
      const price = typeof ov.price === 'number' ? ov.price : d.price;
      const name = (d.name && (d.name.uz || d.name.ru || d.name.en)) || d.id;
      return `
        <div class="admin-dish-card ${avail ? '' : 'sold-out'}">
          <img class="admin-dish-img" src="${esc(d.image)}" alt="${esc(name)}" />
          <div class="admin-dish-info">
            <div class="admin-dish-name">${esc(name)}</div>
            <div class="admin-price-row">
              <input type="number" min="0" step="1000" class="admin-price-input" data-price-input="${esc(d.id)}" value="${price}" />
              <button type="button" class="admin-save-price" data-save-price="${esc(d.id)}">Saqlash</button>
            </div>
          </div>
          <button type="button" class="toggle-avail-btn ${avail ? 'is-on' : 'is-off'}" data-toggle-avail="${esc(d.id)}">
            ${avail ? 'Mavjud' : 'Tugagan'}
          </button>
        </div>`;
    }).join('');
    el.stopListCountPill.textContent = `${soldOut} ta tugagan`;
  }

  /* ---- Receipt Modal ---- */
  function openReceipt(orderId) {
    const o = state.orders.find((x) => String(x.id) === String(orderId));
    if (!o) return;
    const items = (Array.isArray(o.items) ? o.items : [])
      .map((it) => `<div class="rcp-row"><span>${Number(it.qty || 1)}x ${esc(it.name || 'Taom')}</span><span>${formatSum((Number(it.price) || 0) * Number(it.qty || 1))}</span></div>`)
      .join('');
    const noteParts = [...(Array.isArray(o.dislikes) ? o.dislikes : []), o.note || ''].filter(Boolean);
    const dt = o.createdAt ? new Date(o.createdAt).toLocaleString('uz-UZ') : new Date().toLocaleString('uz-UZ');

    el.printableReceipt.innerHTML = `
      <div class="rcp-brand">SAFFRON</div>
      <div class="rcp-sub">MODERN UZBEK &amp; GRILL</div>
      <div class="rcp-hr"></div>
      <div class="rcp-row"><span>Buyurtma:</span><span>#${esc(o.id)}</span></div>
      <div class="rcp-row"><span>Stol:</span><span>#${esc(normTable(o.table))}</span></div>
      <div class="rcp-row"><span>Sana:</span><span>${esc(dt)}</span></div>
      <div class="rcp-hr"></div>
      ${items}
      ${noteParts.length ? `<div class="rcp-note"><strong>Izoh:</strong> ${esc(noteParts.join(', '))}</div>` : ''}
      <div class="rcp-hr"></div>
      <div class="rcp-row"><span>Taomlar:</span><span>${formatSum(o.subtotal || 0)}</span></div>
      <div class="rcp-row"><span>Xizmat (10%):</span><span>${formatSum(o.serviceFee || 0)}</span></div>
      <div class="rcp-row bold"><span>JAMI:</span><span>${formatSum(o.grandTotal || 0)}</span></div>
      <div class="rcp-foot">Yoqimli ishtaha!</div>`;
    el.receiptModal.classList.remove('hidden');
  }

  function closeReceipt() {
    el.receiptModal.classList.add('hidden');
  }

  /* ---- API ---- */
  async function fetchAll() {
    if (state.isPolling) return;
    state.isPolling = true;
    try {
      const [oRes, cRes] = await Promise.all([
        fetch('/api/orders', { cache: 'no-store' }),
        fetch('/api/calls', { cache: 'no-store' }),
      ]);
      if (!oRes.ok || !cRes.ok) throw new Error('HTTP');
      const [oData, cData] = await Promise.all([oRes.json(), cRes.json()]);
      const orders = Array.isArray(oData.orders) ? oData.orders : [];
      const calls = Array.isArray(cData.calls) ? cData.calls : [];

      if (state.initialized) {
        if (calls.some((c) => !state.knownCallIds.has(c.id))) {
          playChime('call');
          toast('Yangi ofitsiant chaqiruvi!');
        } else if (orders.some((o) => !state.knownOrderIds.has(o.id) && normStatus(o.status) === 'new')) {
          playChime('order');
          toast('Yangi buyurtma keldi!');
        }
      }

      state.orders = orders;
      state.calls = calls;
      orders.forEach((o) => state.knownOrderIds.add(o.id));
      calls.forEach((c) => state.knownCallIds.add(c.id));
      state.initialized = true;

      el.conn.classList.remove('offline');
      el.conn.querySelector('.conn-text').textContent = 'Jonli';
      el.lastSyncText.textContent = new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      renderKPIs();
      renderCalls();
      renderOrders();
      renderTables();
    } catch (_) {
      el.conn.classList.add('offline');
      el.conn.querySelector('.conn-text').textContent = 'Oflayn';
    } finally {
      state.isPolling = false;
    }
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

  async function setOrderStatus(id, status) {
    const key = `o:${id}`;
    if (state.pendingIds.has(key)) return;
    state.pendingIds.add(key);
    renderOrders(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error();
      const target = state.orders.find((o) => o.id === id);
      if (target) target.status = status;
      toast(`Holat: ${statusMeta(status).label}`);
    } catch (_) {
      toast('Xatolik: yangilab bo‘lmadi', 'error');
    } finally {
      state.pendingIds.delete(key);
      renderKPIs();
      renderOrders(true);
      renderTables();
    }
  }

  async function acceptCall(id) {
    try {
      await fetch(`/api/calls/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done' }),
      });
      state.calls = state.calls.filter((c) => c.id !== id);
      renderCalls(true);
      renderTables();
      toast('Chaqiruv qabul qilindi');
    } catch (_) {
      toast('Xatolik', 'error');
    }
  }

  async function updateMenuState(dishId, patch) {
    try {
      const res = await fetch(`/api/menu-state/${encodeURIComponent(dishId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (data && data.overrides) state.menuOverrides = data.overrides;
      renderMenuAdmin();
      toast('Saqlandi');
    } catch (_) {
      toast('Xatolik: saqlab bo‘lmadi', 'error');
    }
  }

  function switchView(view) {
    state.activeView = view;
    el.navTabs.forEach((t) => t.classList.toggle('active', t.dataset.view === view));
    el.viewOrders.classList.toggle('hidden', view !== 'orders');
    el.viewTables.classList.toggle('hidden', view !== 'tables');
    el.viewMenu.classList.toggle('hidden', view !== 'menu');
    if (view === 'tables') renderTables();
    if (view === 'menu') renderMenuAdmin();
  }

  /* ---- Events ---- */
  function bind() {
    el.navTabs.forEach((t) => t.addEventListener('click', () => switchView(t.dataset.view)));

    el.filterTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        state.activeFilter = tab.dataset.filter;
        el.filterTabs.forEach((t) => t.classList.toggle('active', t === tab));
        renderOrders(true);
      });
    });

    el.soundBtn.addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      localStorage.setItem(SOUND_KEY, state.soundEnabled ? 'on' : 'off');
      updateSoundUI();
      if (state.soundEnabled) playChime('order');
    });

    el.refreshBtn.addEventListener('click', () => {
      el.refreshBtn.classList.add('spinning');
      setTimeout(() => el.refreshBtn.classList.remove('spinning'), 600);
      fetchAll();
    });

    el.clearServedBtn.addEventListener('click', async () => {
      if (!confirm('Yetkazilgan va bekor qilingan buyurtmalarni tozalaysizmi?')) return;
      await fetch('/api/orders', { method: 'DELETE' });
      fetchAll();
    });

    el.clearTableFilterBtn.addEventListener('click', () => {
      state.tableFilter = null;
      renderOrders(true);
    });

    el.ordersGrid.addEventListener('click', (e) => {
      const rcp = e.target.closest('[data-open-receipt]');
      if (rcp) return openReceipt(rcp.dataset.openReceipt);
      const act = e.target.closest('[data-set-status]');
      if (act) setOrderStatus(act.dataset.id, act.dataset.setStatus);
    });

    el.callsList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-accept-call]');
      if (btn) acceptCall(btn.dataset.acceptCall);
    });

    el.tablesGrid.addEventListener('click', (e) => {
      const tile = e.target.closest('[data-table-num]');
      if (!tile) return;
      state.tableFilter = tile.dataset.tableNum;
      state.activeFilter = 'all';
      el.filterTabs.forEach((t) => t.classList.toggle('active', t.dataset.filter === 'all'));
      switchView('orders');
      renderOrders(true);
    });

    el.menuAdminList.addEventListener('click', (e) => {
      const tog = e.target.closest('[data-toggle-avail]');
      if (tog) {
        const id = tog.dataset.toggleAvail;
        const cur = state.menuOverrides[id]?.available !== false;
        return updateMenuState(id, { available: !cur });
      }
      const save = e.target.closest('[data-save-price]');
      if (save) {
        const id = save.dataset.savePrice;
        const inp = el.menuAdminList.querySelector(`[data-price-input="${id}"]`);
        const val = parseInt(inp?.value, 10);
        if (!isNaN(val) && val >= 0) updateMenuState(id, { price: val });
      }
    });

    el.closeReceiptBtn.addEventListener('click', closeReceipt);
    el.dismissReceiptBtn.addEventListener('click', closeReceipt);
    el.printReceiptBtn.addEventListener('click', () => window.print());
    el.receiptModal.addEventListener('click', (e) => { if (e.target === el.receiptModal) closeReceipt(); });
  }

  function init() {
    updateSoundUI();
    bind();
    fetchAll();
    fetchMenuState();
    setInterval(fetchAll, POLL_MS);
    setInterval(() => {
      document.querySelectorAll('[data-ts]').forEach((n) => {
        n.textContent = elapsedText(n.dataset.ts);
      });
    }, 15000);
  }

  init();
})();
