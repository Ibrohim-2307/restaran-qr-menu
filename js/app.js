/* ==========================================================================
   SAFFRON — Ultra-Polished Interactive QR Menu Engine
   Features: Live Embers Canvas, Stories Viewer, 3D Spotlight Cards,
   Flying Dish-to-Cart Arc, Rolling Price Counter, Favorites, Split-Bill,
   Smart Waiter Service, QR Studio
   ========================================================================== */

(function () {
  "use strict";

  const state = {
    lang: localStorage.getItem("saffron_lang") || "uz",
    theme: localStorage.getItem("saffron_theme_v2") || "light",
    viewMode: localStorage.getItem("saffron_view") || "grid",
    activeCategory: "all",
    activeTag: "all",
    searchQuery: "",
    tableNumber: getTableFromUrl(),
    cart: JSON.parse(localStorage.getItem("saffron_cart") || "[]"),
    favorites: new Set(JSON.parse(localStorage.getItem("saffron_favs") || "[]")),
    seenStories: new Set(),
    splitCount: 1,
    selectedDish: null,
    modalQty: 1,
    modalAddons: new Set(),
    lastDisplayedTotal: 0,
    storyIndex: 0,
    storyTimer: null,
    dislikes: new Set(),
    publicUrl: "",
    menuOverrides: {},
    activeOrder: JSON.parse(localStorage.getItem("saffron_active_order") || "null"),
    orderPollTimer: null,
    isSubmittingOrder: false
  };

  const FALLBACK_IMG =
    "data:image/svg+xml;charset=UTF-8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="#16161c"/><text x="50%" y="48%" dominant-baseline="middle" text-anchor="middle" font-size="44">🍽️</text><text x="50%" y="66%" dominant-baseline="middle" text-anchor="middle" fill="#e0b15e" font-family="sans-serif" font-size="14" font-weight="700" letter-spacing="3">SAFFRON</text></svg>`
    );

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const els = {
    preloader: $("#preloader"),
    scrollProgressBar: $("#scrollProgressBar"),
    topNav: $("#topNav"),
    heroSection: $("#heroSection"),
    heroParallaxImg: $("#heroParallaxImg"),
    heroEmbers: $("#heroEmbers"),
    tableNumberText: $("#tableNumberText"),
    storiesTrack: $("#storiesTrack"),
    featuredTrack: $("#featuredTrack"),
    categoryBar: $("#categoryBar"),
    categoryGlider: $("#categoryGlider"),
    tagFilters: $("#tagFilters"),
    favCountBadge: $("#favCountBadge"),
    searchInput: $("#searchInput"),
    clearSearchBtn: $("#clearSearchBtn"),
    menuContainer: $("#menuContainer"),
    emptyState: $("#emptyState"),
    resetFiltersBtn: $("#resetFiltersBtn"),
    floatingCart: $("#floatingCart"),
    floatingCartCount: $("#floatingCartCount"),
    floatingCartTotal: $("#floatingCartTotal"),
    floatingCartSub: $("#floatingCartSub"),
    openCartBtn: $("#openCartBtn"),
    themeToggle: $("#themeToggle"),
    langCycleBtn: $("#langCycleBtn"),
    callWaiterBtn: $("#callWaiterBtn"),

    // Story Modal
    storyModal: $("#storyModal"),
    storyProgressBars: $("#storyProgressBars"),
    storyImage: $("#storyImage"),
    storySubtitle: $("#storySubtitle"),
    storyTag: $("#storyTag"),
    storyTitle: $("#storyTitle"),
    storyDesc: $("#storyDesc"),
    storyCtaBtn: $("#storyCtaBtn"),
    storyCtaText: $("#storyCtaText"),
    storyTapPrev: $("#storyTapPrev"),
    storyTapNext: $("#storyTapNext"),
    closeStoryModal: $("#closeStoryModal"),

    // Dish Modal
    dishModal: $("#dishModal"),
    dishModalBody: $("#dishModalBody"),
    closeDishModal: $("#closeDishModal"),
    modalQtyMinus: $("#modalQtyMinus"),
    modalQtyPlus: $("#modalQtyPlus"),
    modalQtyValue: $("#modalQtyValue"),
    modalTotalPrice: $("#modalTotalPrice"),
    modalAddToCart: $("#modalAddToCart"),

    // Cart Modal
    cartModal: $("#cartModal"),
    closeCartModal: $("#closeCartModal"),
    clearCartBtn: $("#clearCartBtn"),
    cartItemsContainer: $("#cartItemsContainer"),
    cartTableLabel: $("#cartTableLabel"),
    splitPills: $("#splitPills"),
    splitPerPerson: $("#splitPerPerson"),
    cartSubtotal: $("#cartSubtotal"),
    cartServiceFee: $("#cartServiceFee"),
    cartGrandTotal: $("#cartGrandTotal"),
    orderNoteInput: $("#orderNoteInput"),
    dislikeChipsGrid: $("#dislikeChipsGrid"),
    cartPrefsSection: $("#cartPrefsSection"),
    submitOrderBtn: $("#submitOrderBtn"),
    showWaiterBtn: $("#showWaiterBtn"),

    // Live Order Tracker Banner & Modal
    activeOrderBanner: $("#activeOrderBanner"),
    openOrderTrackerBtn: $("#openOrderTrackerBtn"),
    bannerOrderId: $("#bannerOrderId"),
    bannerOrderStatus: $("#bannerOrderStatus"),
    orderTrackerModal: $("#orderTrackerModal"),
    closeTrackerModal: $("#closeTrackerModal"),
    trackerBackBtn: $("#trackerBackBtn"),
    trackerLivePill: $("#trackerLivePill"),
    trackerLiveText: $("#trackerLiveText"),
    trackerOrderId: $("#trackerOrderId"),
    trackerTableBadge: $("#trackerTableBadge"),
    trackerSteps: $("#trackerSteps"),
    trackerSummaryBox: $("#trackerSummaryBox"),

    // Service Modal
    serviceModal: $("#serviceModal"),
    closeServiceModal: $("#closeServiceModal"),
    serviceTableEyebrow: $("#serviceTableEyebrow"),

    // Waiter Modal
    waiterModal: $("#waiterModal"),
    closeWaiterModal: $("#closeWaiterModal"),
    ticketTableBadge: $("#ticketTableBadge"),
    waiterTicketList: $("#waiterTicketList"),
    waiterTicketNote: $("#waiterTicketNote"),
    waiterTicketTotal: $("#waiterTicketTotal"),
    confirmWaiterCallBtn: $("#confirmWaiterCallBtn"),

    // QR Studio Modal
    openQrBtn: $("#openQrBtn"),
    qrModal: $("#qrModal"),
    closeQrModal: $("#closeQrModal"),
    qrTableInput: $("#qrTableInput"),
    updateQrBtn: $("#updateQrBtn"),
    qrCodeContainer: $("#qrCodeContainer"),
    qrCardTableBadge: $("#qrCardTableBadge"),
    qrUrlBadge: $("#qrUrlBadge"),
    qrUrlValue: $("#qrUrlValue"),
    downloadQrBtn: $("#downloadQrBtn"),
    printQrBtn: $("#printQrBtn"),

    toastContainer: $("#toastContainer")
  };

  // --- Helpers ---
  function getTableFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const stol = params.get("stol") || params.get("table") || "07";
    return String(stol).padStart(2, "0");
  }

  function t(key) {
    return I18N[state.lang]?.[key] || I18N.uz[key] || key;
  }

  function formatPriceNumber(num) {
    return Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }

  function formatPrice(num) {
    return formatPriceNumber(num) + " " + t("currency");
  }

  function saveCart() {
    localStorage.setItem("saffron_cart", JSON.stringify(state.cart));
  }

  function saveFavs() {
    localStorage.setItem("saffron_favs", JSON.stringify(Array.from(state.favorites)));
    updateFavBadge();
  }

  function updateFavBadge() {
    if (!els.favCountBadge) return;
    const count = state.favorites.size;
    els.favCountBadge.textContent = count;
    els.favCountBadge.classList.toggle("hidden", count === 0);
  }

  function showToast(message, icon = "✦") {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.innerHTML = `<span style="color:var(--gold);font-size:1rem;">${icon}</span><span>${message}</span>`;
    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.classList.add("out");
      setTimeout(() => toast.remove(), 320);
    }, 2800);
  }

  // Animated Rolling Number Counter
  function animatePriceElement(el, fromVal, toVal) {
    const start = performance.now();
    const duration = 340;
    function step(now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const current = fromVal + (toVal - fromVal) * eased;
      el.textContent = formatPrice(current);
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // Parabolic Flying Dish-to-Cart Animation
  function flyToCart(dishId, sourceEl) {
    const dish = DISHES.find((d) => d.id === dishId);
    if (!dish || !sourceEl) return;

    const srcRect = sourceEl.getBoundingClientRect();
    const cartRect = els.floatingCart.classList.contains("hidden")
      ? { left: window.innerWidth / 2 - 20, top: window.innerHeight - 54, width: 40, height: 40 }
      : els.floatingCart.getBoundingClientRect();

    const clone = document.createElement("img");
    clone.src = dish.image;
    clone.className = "fly-dish-clone";
    clone.style.left = `${srcRect.left + srcRect.width / 2 - 23}px`;
    clone.style.top = `${srcRect.top + srcRect.height / 2 - 23}px`;
    document.body.appendChild(clone);

    const startX = srcRect.left + srcRect.width / 2 - 23;
    const startY = srcRect.top + srcRect.height / 2 - 23;
    const endX = cartRect.left + 32;
    const endY = cartRect.top + cartRect.height / 2 - 23;
    const peakY = Math.min(startY, endY) - 90;

    const startTime = performance.now();
    const duration = 560;

    function animate(now) {
      const p = Math.min(1, (now - startTime) / duration);
      // Quadratic Bezier curve
      const inv = 1 - p;
      const midX = (startX + endX) / 2;
      const x = inv * inv * startX + 2 * inv * p * midX + p * p * endX;
      const y = inv * inv * startY + 2 * inv * p * peakY + p * p * endY;
      const scale = 1 - p * 0.65;

      clone.style.transform = `translate3d(${x - startX}px, ${y - startY}px, 0) scale(${scale}) rotate(${p * 360}deg)`;
      clone.style.opacity = p > 0.8 ? String(1 - (p - 0.8) * 5) : "1";

      if (p < 1) {
        requestAnimationFrame(animate);
      } else {
        clone.remove();
      }
    }
    requestAnimationFrame(animate);
  }

  // --- Live Golden Embers Canvas in Hero (Desktop only for calm mobile UX) ---
  function initHeroEmbers() {
    const canvas = els.heroEmbers;
    if (!canvas || window.innerWidth < 768) return;
    const ctx = canvas.getContext("2d");
    let width = 0;
    let height = 0;
    let particles = [];

    function resize() {
      const rect = els.heroSection.getBoundingClientRect();
      width = canvas.width = rect.width;
      height = canvas.height = rect.height;
    }

    function createParticle(randomY = false) {
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : height + 10,
        r: Math.random() * 2.1 + 0.7,
        vy: -(Math.random() * 0.45 + 0.2),
        vx: (Math.random() - 0.5) * 0.35,
        alpha: Math.random() * 0.65 + 0.2,
        phase: Math.random() * Math.PI * 2
      };
    }

    resize();
    for (let i = 0; i < 28; i++) particles.push(createParticle(true));
    window.addEventListener("resize", resize);

    function loop() {
      if (window.scrollY < height + 100) {
        ctx.clearRect(0, 0, width, height);
        for (const p of particles) {
          p.y += p.vy;
          p.x += p.vx + Math.sin(p.phase += 0.02) * 0.22;
          const fade = Math.min(1, p.y / (height * 0.45));
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(247, 214, 148, ${p.alpha * fade})`;
          ctx.shadowBlur = 10;
          ctx.shadowColor = "rgba(224, 177, 94, 0.8)";
          ctx.fill();
          if (p.y < -10) Object.assign(p, createParticle(false));
        }
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }

  // --- Theme, View Mode & Language ---
  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("saffron_theme_v2", theme);
  }

  function applyViewMode(mode) {
    state.viewMode = mode;
    localStorage.setItem("saffron_view", mode);
    els.menuContainer.classList.toggle("view-list", mode === "list");
    $$(".view-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === mode));
  }

  function applyLanguage(lang) {
    state.lang = lang;
    localStorage.setItem("saffron_lang", lang);
    document.documentElement.lang = lang;

    $$(".lang-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.lang === lang));
    if (els.langCycleBtn) els.langCycleBtn.textContent = lang.toUpperCase();
    $$("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
    $$("[data-i18n-placeholder]").forEach((el) => (el.placeholder = t(el.dataset.i18nPlaceholder)));

    updateTableBadges();
    renderStories();
    renderFeatured();
    renderCategories();
    renderMenu();
    renderDislikeChips();
    updateFloatingCart();
    updateActiveOrderBanner();
    if (els.orderTrackerModal.classList.contains("open")) renderOrderTracker();
  }

  function updateTableBadges() {
    const label = `${t("tableWord")} #${state.tableNumber}`;
    els.tableNumberText.textContent = label;
    els.floatingCartSub.textContent = label;
    els.cartTableLabel.textContent = `${label} • SAFFRON`;
    els.ticketTableBadge.textContent = label.toUpperCase();
    els.serviceTableEyebrow.textContent = label.toUpperCase();
    els.qrCardTableBadge.textContent = `STOL #${state.tableNumber}`;
    els.qrTableInput.value = parseInt(state.tableNumber, 10) || 7;
  }

  // --- Instagram-Style Stories ---
  function renderStories() {
    if (!els.storiesTrack) return;
    els.storiesTrack.innerHTML = STORIES.map(
      (st, idx) => `
      <div class="story-bubble ${state.seenStories.has(st.id) ? "seen" : ""}" data-story-idx="${idx}">
        <div class="story-ring">
          <div class="story-ring-inner">
            <img src="${st.image}" alt="${st.label[state.lang]}" loading="lazy" />
          </div>
          <span class="story-badge-emoji">${st.emoji}</span>
        </div>
        <span class="story-label">${st.label[state.lang]}</span>
      </div>
    `
    ).join("");
  }

  function openStory(idx) {
    state.storyIndex = idx;
    els.storyModal.classList.add("open");
    els.storyModal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    showCurrentStory();
  }

  function closeStory() {
    clearTimeout(state.storyTimer);
    els.storyModal.classList.remove("open");
    els.storyModal.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".modal-backdrop.open")) {
      document.body.classList.remove("modal-open");
    }
    renderStories();
  }

  function showCurrentStory() {
    clearTimeout(state.storyTimer);
    const st = STORIES[state.storyIndex];
    if (!st) return closeStory();

    state.seenStories.add(st.id);

    els.storyProgressBars.innerHTML = STORIES.map((_, i) => {
      const cls = i < state.storyIndex ? "done" : i === state.storyIndex ? "active" : "";
      return `<div class="story-bar-track ${cls}"><div class="story-bar-fill"></div></div>`;
    }).join("");

    // Restart image zoom animation cleanly
    els.storyImage.style.animation = "none";
    void els.storyImage.offsetWidth;
    els.storyImage.style.animation = "";
    els.storyImage.src = st.image;

    els.storySubtitle.textContent = st.label[state.lang];
    els.storyTag.textContent = st.tag[state.lang];
    els.storyTitle.textContent = st.title[state.lang];
    els.storyDesc.textContent = st.desc[state.lang];
    els.storyCtaText.textContent = t("storyViewDish");
    els.storyCtaBtn.dataset.dishId = st.dishId;

    state.storyTimer = setTimeout(() => {
      if (state.storyIndex < STORIES.length - 1) {
        state.storyIndex++;
        showCurrentStory();
      } else {
        closeStory();
      }
    }, 5000);
  }

  // --- Featured Carousel ---
  function renderFeatured() {
    if (!els.featuredTrack) return;
    const featuredDishes = DISHES.filter((d) => d.featured);
    els.featuredTrack.innerHTML = featuredDishes
      .map(
        (dish) => `
      <article class="featured-card" data-dish-id="${dish.id}">
        <img src="${dish.image}" alt="${dish.name[state.lang]}" loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />
        <div class="featured-card-overlay">
          <div class="featured-top-row">
            <span class="featured-tag">✦ ${t("badges").chef}</span>
          </div>
          <div class="featured-bottom">
            <h3 class="featured-name">${dish.name[state.lang]}</h3>
            <div class="featured-price-row">
              <span class="featured-price">${formatPrice(dish.price)}</span>
              <button class="featured-quick-add" data-quick-add="${dish.id}" aria-label="${t("addBtn")}">+</button>
            </div>
          </div>
        </div>
      </article>
    `
      )
      .join("");
  }

  // --- Categories + Gliding Indicator ---
  function renderCategories() {
    const glider = els.categoryGlider;
    els.categoryBar.innerHTML = "";
    els.categoryBar.appendChild(glider);

    CATEGORIES.forEach((cat) => {
      const btn = document.createElement("button");
      btn.className = `cat-tab ${state.activeCategory === cat.id ? "active" : ""}`;
      btn.dataset.cat = cat.id;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", state.activeCategory === cat.id);
      btn.innerHTML = `<span>${cat.icon}</span><span>${cat.name[state.lang]}</span>`;
      btn.addEventListener("click", () => {
        state.activeCategory = cat.id;
        updateCategoryTabs();
        renderMenu();
        const anchor = document.getElementById("menuAnchor");
        if (anchor && window.scrollY > anchor.offsetTop - 70) {
          window.scrollTo({ top: anchor.offsetTop - 62, behavior: "smooth" });
        }
      });
      els.categoryBar.appendChild(btn);
    });

    requestAnimationFrame(moveCategoryGlider);
  }

  function updateCategoryTabs() {
    $$(".cat-tab").forEach((tab) => {
      const isActive = tab.dataset.cat === state.activeCategory;
      tab.classList.toggle("active", isActive);
      tab.setAttribute("aria-selected", isActive);
      if (isActive) {
        tab.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }
    });
    moveCategoryGlider();
  }

  function moveCategoryGlider() {
    const activeTab = els.categoryBar.querySelector(".cat-tab.active");
    if (!activeTab) return;
    els.categoryGlider.style.width = `${activeTab.offsetWidth}px`;
    els.categoryGlider.style.transform = `translateX(${activeTab.offsetLeft - 4}px)`;
  }

  // --- Scroll Reveal Observer + 3D Spotlight Binding ---
  let cardObserver = null;

  function observeCards() {
    if (cardObserver) cardObserver.disconnect();
    const cards = $$(".dish-card");

    if (!("IntersectionObserver" in window)) {
      cards.forEach((c) => c.classList.add("in-view"));
      return;
    }

    cardObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("in-view");
            cardObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -20px 0px" }
    );

    cards.forEach((card, i) => {
      card.style.transitionDelay = `${Math.min((i % 3) * 0.04, 0.12)}s`;
      cardObserver.observe(card);
    });
  }

  // --- Render Menu Grid ---
  function getDishCartQty(dishId) {
    return state.cart.filter((item) => item.dishId === dishId).reduce((sum, item) => sum + item.qty, 0);
  }

  function renderMenu() {
    const q = state.searchQuery.trim().toLowerCase();

    const filtered = DISHES.filter((dish) => {
      const matchCat = state.activeCategory === "all" || dish.category === state.activeCategory;
      const matchTag =
        state.activeTag === "all" ||
        (state.activeTag === "fav" ? state.favorites.has(dish.id) : dish.badges.includes(state.activeTag));
      const matchQuery =
        !q ||
        dish.name[state.lang].toLowerCase().includes(q) ||
        dish.desc[state.lang].toLowerCase().includes(q) ||
        dish.ingredients[state.lang].toLowerCase().includes(q);
      return matchCat && matchTag && matchQuery;
    });

    if (filtered.length === 0) {
      els.menuContainer.innerHTML = "";
      els.emptyState.classList.remove("hidden");
      return;
    }

    els.emptyState.classList.add("hidden");

    const groups = CATEGORIES.filter((c) => c.id !== "all")
      .map((cat) => ({ cat, items: filtered.filter((d) => d.category === cat.id) }))
      .filter((g) => g.items.length > 0);

    els.menuContainer.innerHTML = groups
      .map(
        (group) => `
      <section class="menu-category-block">
        <div class="menu-category-heading">
          <h2><span>${group.cat.icon}</span> ${group.cat.name[state.lang]}</h2>
          <span class="cat-count">${group.items.length}</span>
        </div>
        <div class="dishes-grid">
          ${group.items
            .map((dish) => {
              const qty = getDishCartQty(dish.id);
              const isSoldOut = dish.available === false;
              const primaryBadge = isSoldOut ? [] : dish.badges.slice(0, 1);
              const badgesHtml = isSoldOut
                ? `<span class="badge badge-soldout">${state.lang === "ru" ? "Закончилось" : state.lang === "en" ? "Sold Out" : "Tugagan"}</span>`
                : primaryBadge
                    .map((b) => `<span class="badge badge-${b}">${t("badges")[b]}</span>`)
                    .join("");

              const actionHtml = isSoldOut
                ? `<button class="card-add-btn is-soldout" disabled>${state.lang === "ru" ? "Нет" : state.lang === "en" ? "Unavailable" : "Tugagan"}</button>`
                : qty > 0
                  ? `<div class="qty-stepper" data-stop-prop>
                       <button class="qty-btn" data-card-dec="${dish.id}" aria-label="-">−</button>
                       <span class="qty-val">${qty}</span>
                       <button class="qty-btn" data-card-inc="${dish.id}" aria-label="+">+</button>
                     </div>`
                  : `<button class="card-add-btn" data-quick-add="${dish.id}">
                       <span>+</span> ${t("addBtn")}
                     </button>`;

              return `
                <article class="dish-card ${isSoldOut ? "is-soldout" : ""}" data-dish-id="${dish.id}">
                  <div class="dish-img-wrap">
                    <img src="${dish.image}" alt="${dish.name[state.lang]}" loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />
                    <div class="dish-img-gradient"></div>
                    ${badgesHtml ? `<div class="dish-badges">${badgesHtml}</div>` : ""}
                  </div>
                  <div class="dish-body">
                    <div class="dish-title-row">
                      <h3 class="dish-name">${dish.name[state.lang]}</h3>
                      <span class="dish-weight">${dish.weight}</span>
                    </div>
                    <p class="dish-desc">${dish.desc[state.lang]}</p>
                    <div class="dish-footer">
                      <div class="dish-price">${formatPriceNumber(dish.price)}<small>${t("currency")}</small></div>
                      ${actionHtml}
                    </div>
                  </div>
                </article>
              `;
            })
            .join("")}
        </div>
      </section>
    `
      )
      .join("");

    observeCards();
  }

  // --- Cart Operations ---
  function addToCart(dishId, qty = 1, addonIds = [], sourceEl = null) {
    const dish = DISHES.find((d) => d.id === dishId);
    if (!dish) return;
    if (dish.available === false) {
      showToast(state.lang === "ru" ? "Блюдо закончилось" : state.lang === "en" ? "Dish is sold out" : "Bu taom tugagan", "⚠️");
      return;
    }

    if (sourceEl) flyToCart(dishId, sourceEl);

    const sortedAddons = [...addonIds].sort();
    const key = `${dishId}::${sortedAddons.join(",")}`;
    const existing = state.cart.find((item) => item.key === key);

    if (existing) {
      existing.qty += qty;
    } else {
      const addonsTotal = sortedAddons.reduce((sum, aid) => {
        const a = dish.addons.find((x) => x.id === aid);
        return sum + (a ? a.price : 0);
      }, 0);

      state.cart.push({
        key,
        dishId,
        qty,
        addonIds: sortedAddons,
        unitPrice: dish.price + addonsTotal
      });
    }

    saveCart();
    updateFloatingCart(true);
    renderMenu();
    showToast(`${dish.name[state.lang]} ${t("addedToast")}`, "✓");
  }

  function adjustDishSimple(dishId, delta, sourceEl = null) {
    const idx = [...state.cart].reverse().findIndex((i) => i.dishId === dishId);
    if (idx === -1) {
      if (delta > 0) addToCart(dishId, 1, [], sourceEl);
      return;
    }
    const realIdx = state.cart.length - 1 - idx;
    state.cart[realIdx].qty += delta;
    if (state.cart[realIdx].qty <= 0) state.cart.splice(realIdx, 1);
    saveCart();
    updateFloatingCart(delta > 0);
    renderMenu();
  }

  function adjustCartByKey(key, delta) {
    const idx = state.cart.findIndex((i) => i.key === key);
    if (idx === -1) return;
    state.cart[idx].qty += delta;
    if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
    saveCart();
    updateFloatingCart();
    renderCartDrawer();
    renderMenu();
  }

  function getCartTotals() {
    const count = state.cart.reduce((s, i) => s + i.qty, 0);
    const subtotal = state.cart.reduce((s, i) => s + i.unitPrice * i.qty, 0);
    const serviceFee = Math.round(subtotal * 0.1);
    const grandTotal = subtotal + serviceFee;
    return { count, subtotal, serviceFee, grandTotal };
  }

  function updateFloatingCart(bump = false) {
    const { count, subtotal } = getCartTotals();
    if (count === 0) {
      els.floatingCart.classList.add("hidden");
      els.activeOrderBanner.classList.remove("with-cart");
      state.lastDisplayedTotal = 0;
      return;
    }
    els.floatingCart.classList.remove("hidden");
    els.activeOrderBanner.classList.add("with-cart");
    els.floatingCartCount.textContent = count;
    animatePriceElement(els.floatingCartTotal, state.lastDisplayedTotal, subtotal);
    state.lastDisplayedTotal = subtotal;

    if (bump) {
      els.floatingCart.classList.remove("bump");
      void els.floatingCart.offsetWidth;
      els.floatingCart.classList.add("bump");
    }
  }

  // --- Dish Detail Bottom-Sheet Modal ---
  function openDishModal(dishId) {
    const dish = DISHES.find((d) => d.id === dishId);
    if (!dish) return;

    state.selectedDish = dish;
    state.modalQty = 1;
    state.modalAddons = new Set();

    const badgesHtml = dish.badges.map((b) => `<span class="badge badge-${b}">${t("badges")[b]}</span>`).join("");

    const addonsHtml =
      dish.addons.length > 0
        ? `
        <div class="addons-section">
          <div class="addons-title">${t("addonsLabel")}</div>
          ${dish.addons
            .map(
              (a) => `
            <div class="addon-option" data-addon-id="${a.id}">
              <div class="addon-left">
                <span class="addon-check"></span>
                <span>${a.name[state.lang]}</span>
              </div>
              <span class="addon-price">+${formatPrice(a.price)}</span>
            </div>
          `
            )
            .join("")}
        </div>
      `
        : "";

    const pairingDishes = (dish.pairings || []).map((pid) => DISHES.find((d) => d.id === pid)).filter(Boolean);
    const pairingsHtml =
      pairingDishes.length > 0
        ? `
        <div class="pairings-section">
          <div class="addons-title">${t("pairingsLabel")}</div>
          <div class="pairings-row">
            ${pairingDishes
              .map(
                (p) => `
              <div class="pairing-card">
                <img src="${p.image}" alt="${p.name[state.lang]}" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />
                <div class="pairing-info">
                  <div class="pairing-name">${p.name[state.lang]}</div>
                  <div class="pairing-price">${formatPrice(p.price)}</div>
                </div>
                <button class="pairing-add" data-pairing-add="${p.id}" aria-label="+">+</button>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `
        : "";

    els.dishModalBody.innerHTML = `
      <div class="dish-modal-hero">
        <img src="${dish.image}" alt="${dish.name[state.lang]}" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />
        <div class="dish-badges">${badgesHtml}</div>
      </div>
      <div class="dish-modal-content">
        <h2 class="dish-modal-title">${dish.name[state.lang]}</h2>
        <div class="dish-modal-specs">
          <span class="spec-pill">⚖️ ${dish.weight}</span>
          <span class="spec-pill">⏱ ${dish.prepTime} ${t("minutes")}</span>
          <span class="spec-pill">🔥 ${dish.calories} kkal</span>
        </div>
        <p class="dish-modal-desc">${dish.desc[state.lang]}</p>
        <div class="ingredients-box">
          <div class="ingredients-label">${t("ingredientsLabel")}</div>
          <div class="ingredients-text">${dish.ingredients[state.lang]}</div>
        </div>
        ${addonsHtml}
        ${pairingsHtml}
      </div>
    `;

    els.dishModalBody.querySelectorAll(".addon-option").forEach((opt) => {
      opt.addEventListener("click", () => {
        const aid = opt.dataset.addonId;
        if (state.modalAddons.has(aid)) {
          state.modalAddons.delete(aid);
          opt.classList.remove("checked");
          opt.querySelector(".addon-check").textContent = "";
        } else {
          state.modalAddons.add(aid);
          opt.classList.add("checked");
          opt.querySelector(".addon-check").textContent = "✓";
        }
        updateDishModalPrice();
      });
    });

    els.dishModalBody.querySelectorAll("[data-pairing-add]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        addToCart(btn.dataset.pairingAdd, 1, [], btn);
      });
    });

    els.modalQtyValue.textContent = "1";
    updateDishModalPrice();
    openModal(els.dishModal);
  }

  function updateDishModalPrice() {
    if (!state.selectedDish) return;
    let addonsSum = 0;
    state.modalAddons.forEach((aid) => {
      const found = state.selectedDish.addons.find((a) => a.id === aid);
      if (found) addonsSum += found.price;
    });
    const total = (state.selectedDish.price + addonsSum) * state.modalQty;
    els.modalTotalPrice.textContent = formatPrice(total);
  }

  // --- Dislike Chips & Customer Preferences ---
  function renderDislikeChips() {
    if (!els.dislikeChipsGrid || typeof DISLIKE_CHIPS === "undefined") return;
    els.dislikeChipsGrid.innerHTML = DISLIKE_CHIPS.map((chip) => {
      const active = state.dislikes.has(chip.id);
      return `<button type="button" class="dislike-chip ${active ? "active" : ""}" data-dislike-id="${chip.id}">
        <span>${chip.icon}</span>
        <span>${chip.label[state.lang] || chip.label.uz}</span>
      </button>`;
    }).join("");
  }

  function getSelectedDislikeLabels() {
    if (typeof DISLIKE_CHIPS === "undefined") return [];
    return DISLIKE_CHIPS.filter((c) => state.dislikes.has(c.id)).map(
      (c) => `${c.icon} ${c.label[state.lang] || c.label.uz}`
    );
  }

  // --- Cart Drawer + Split-Bill ---
  function renderCartDrawer() {
    renderDislikeChips();
    const isEmpty = state.cart.length === 0;
    if (els.cartPrefsSection) {
      els.cartPrefsSection.classList.toggle("hidden", isEmpty);
    }

    if (isEmpty) {
      els.cartItemsContainer.innerHTML = `<div style="text-align:center;padding:34px 0;color:var(--text-muted);">${t("cartEmpty")}</div>`;
      els.cartSubtotal.textContent = formatPrice(0);
      els.cartServiceFee.textContent = formatPrice(0);
      els.cartGrandTotal.textContent = formatPrice(0);
      els.splitPerPerson.classList.add("hidden");
      els.submitOrderBtn.disabled = true;
      els.submitOrderBtn.style.opacity = "0.5";
      els.showWaiterBtn.disabled = true;
      els.showWaiterBtn.style.opacity = "0.5";
      return;
    }

    els.submitOrderBtn.disabled = false;
    els.submitOrderBtn.style.opacity = "1";
    els.showWaiterBtn.disabled = false;
    els.showWaiterBtn.style.opacity = "1";

    els.cartItemsContainer.innerHTML = state.cart
      .map((item) => {
        const dish = DISHES.find((d) => d.id === item.dishId);
        if (!dish) return "";
        const addonNames = item.addonIds
          .map((aid) => dish.addons.find((a) => a.id === aid)?.name[state.lang])
          .filter(Boolean)
          .join(", ");

        return `
          <div class="cart-item">
            <img class="cart-item-img" src="${dish.image}" alt="${dish.name[state.lang]}" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'" />
            <div class="cart-item-info">
              <div class="cart-item-name">${dish.name[state.lang]}</div>
              ${addonNames ? `<div class="cart-item-addons">+ ${addonNames}</div>` : ""}
              <div class="cart-item-price">${formatPrice(item.unitPrice * item.qty)}</div>
            </div>
            <div class="qty-stepper">
              <button class="qty-btn" data-cart-dec="${item.key}">−</button>
              <span class="qty-val">${item.qty}</span>
              <button class="qty-btn" data-cart-inc="${item.key}">+</button>
            </div>
          </div>
        `;
      })
      .join("");

    const { subtotal, serviceFee, grandTotal } = getCartTotals();
    els.cartSubtotal.textContent = formatPrice(subtotal);
    els.cartServiceFee.textContent = formatPrice(serviceFee);
    els.cartGrandTotal.textContent = formatPrice(grandTotal);

    if (state.splitCount > 1) {
      const perPerson = Math.ceil(grandTotal / state.splitCount);
      els.splitPerPerson.textContent = `${t("perPerson")} ${formatPrice(perPerson)}`;
      els.splitPerPerson.classList.remove("hidden");
    } else {
      els.splitPerPerson.classList.add("hidden");
    }
  }

  // --- Waiter Ticket View ---
  function openWaiterTicket() {
    if (state.cart.length === 0) return;
    closeModal(els.cartModal);

    els.waiterTicketList.innerHTML = state.cart
      .map((item) => {
        const dish = DISHES.find((d) => d.id === item.dishId);
        if (!dish) return "";
        const addonNames = item.addonIds
          .map((aid) => dish.addons.find((a) => a.id === aid)?.name[state.lang])
          .filter(Boolean)
          .join(", ");

        return `
          <div class="ticket-item">
            <div>
              <span class="ticket-item-qty">${item.qty}×</span>
              <span>${dish.name[state.lang]}</span>
              ${addonNames ? `<div style="font-size:0.75rem;color:var(--text-muted);padding-left:24px;">+ ${addonNames}</div>` : ""}
            </div>
            <strong>${formatPriceNumber(item.unitPrice * item.qty)}</strong>
          </div>
        `;
      })
      .join("");

    const note = els.orderNoteInput.value.trim();
    const dislikes = getSelectedDislikeLabels();
    const noteParts = [];
    if (dislikes.length > 0) noteParts.push(`⚠️ ${dislikes.join(", ")}`);
    if (note) noteParts.push(`📝 ${note}`);

    if (noteParts.length > 0) {
      els.waiterTicketNote.textContent = noteParts.join(" • ");
      els.waiterTicketNote.classList.remove("hidden");
    } else {
      els.waiterTicketNote.classList.add("hidden");
    }

    const { grandTotal } = getCartTotals();
    els.waiterTicketTotal.textContent = formatPrice(grandTotal);
    openModal(els.waiterModal);
  }

  // --- Backend Order Submission & Live Order Tracker ---
  function getStatusLabel(status) {
    const map = {
      new: t("statusNew"),
      preparing: t("statusPreparing"),
      ready: t("statusReady"),
      served: t("statusServed"),
      cancelled: t("statusCancelled")
    };
    return map[status] || t("statusNew");
  }

  function saveActiveOrder(order) {
    state.activeOrder = order;
    if (order) {
      localStorage.setItem("saffron_active_order", JSON.stringify(order));
    } else {
      localStorage.removeItem("saffron_active_order");
    }
  }

  async function submitOrderToBackend() {
    if (state.cart.length === 0 || state.isSubmittingOrder) return;
    state.isSubmittingOrder = true;
    els.submitOrderBtn.disabled = true;

    const { subtotal, serviceFee, grandTotal } = getCartTotals();
    const items = state.cart.map((item) => {
      const dish = DISHES.find((d) => d.id === item.dishId);
      const addons = item.addonIds
        .map((aid) => dish?.addons.find((a) => a.id === aid)?.name[state.lang])
        .filter(Boolean);
      return {
        id: item.dishId,
        name: dish ? dish.name[state.lang] : item.dishId,
        qty: item.qty,
        price: item.unitPrice,
        addons
      };
    });

    const note = (els.orderNoteInput.value || "").trim();
    const dislikes = getSelectedDislikeLabels();

    const payload = {
      table: state.tableNumber,
      items,
      subtotal,
      serviceFee,
      grandTotal,
      note,
      dislikes
    };

    let createdOrder = null;
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      createdOrder = await res.json();
      createdOrder.offline = false;
    } catch (_err) {
      createdOrder = {
        ...payload,
        id: "ORD-L" + Date.now().toString().slice(-4),
        status: "new",
        createdAt: new Date().toISOString(),
        offline: true
      };
    }

    state.isSubmittingOrder = false;
    state.cart = [];
    state.dislikes.clear();
    els.orderNoteInput.value = "";
    saveCart();
    updateFloatingCart();
    renderMenu();
    renderDislikeChips();

    saveActiveOrder(createdOrder);
    closeModal(els.cartModal);
    closeModal(els.waiterModal);

    renderOrderTracker();
    updateActiveOrderBanner();
    openModal(els.orderTrackerModal);
    showToast(t("orderSentToast"), "🍽️");

    if (!createdOrder.offline) {
      startOrderPolling();
    }
  }

  function renderOrderTracker() {
    const order = state.activeOrder;
    if (!order) return;

    els.trackerOrderId.textContent = `#${order.id}`;
    els.trackerTableBadge.textContent = `${t("tableWord").toUpperCase()} #${order.table || state.tableNumber}`;

    if (order.offline) {
      els.trackerLivePill.classList.add("offline");
      els.trackerLiveText.textContent = t("trackerOffline");
    } else {
      els.trackerLivePill.classList.remove("offline");
      els.trackerLiveText.textContent = t("trackerLive");
    }

    const orderFlow = ["new", "preparing", "ready", "served"];
    const currentIdx = orderFlow.indexOf(order.status);

    els.trackerSteps.querySelectorAll(".tracker-step").forEach((stepEl) => {
      const stepName = stepEl.dataset.step;
      const idx = orderFlow.indexOf(stepName);
      stepEl.classList.remove("done", "active");
      if (order.status === "cancelled") return;
      if (idx < currentIdx) {
        stepEl.classList.add("done");
      } else if (idx === currentIdx) {
        stepEl.classList.add("active");
      }
    });

    const itemsHtml = (order.items || [])
      .map(
        (it) => `
      <div class="tracker-sum-row">
        <span>${it.qty}× ${it.name}${it.addons && it.addons.length ? ` (+${it.addons.join(", ")})` : ""}</span>
        <strong>${formatPriceNumber((it.price || 0) * (it.qty || 1))}</strong>
      </div>`
      )
      .join("");

    const noteParts = [];
    if (order.dislikes && order.dislikes.length > 0) noteParts.push(order.dislikes.join(", "));
    if (order.note) noteParts.push(order.note);
    const noteHtml = noteParts.length
      ? `<div class="tracker-sum-note">⚠️ ${noteParts.join(" • ")}</div>`
      : "";

    els.trackerSummaryBox.innerHTML = `
      ${itemsHtml}
      ${noteHtml}
      <div class="tracker-sum-total">
        <span>${t("grandTotal")}</span>
        <span>${formatPrice(order.grandTotal || 0)}</span>
      </div>
    `;
  }

  function updateActiveOrderBanner() {
    const order = state.activeOrder;
    if (!order) {
      els.activeOrderBanner.classList.add("hidden");
      return;
    }
    els.activeOrderBanner.classList.remove("hidden");
    els.activeOrderBanner.classList.toggle("with-cart", state.cart.length > 0);
    els.bannerOrderId.textContent = `${t("trackerBannerLabel")} • #${order.id}`;
    els.bannerOrderStatus.textContent = getStatusLabel(order.status);
  }

  function stopOrderPolling() {
    if (state.orderPollTimer) {
      clearInterval(state.orderPollTimer);
      state.orderPollTimer = null;
    }
  }

  function startOrderPolling() {
    stopOrderPolling();
    if (!state.activeOrder || state.activeOrder.offline) return;
    if (state.activeOrder.status === "served" || state.activeOrder.status === "cancelled") return;

    const pollOnce = async () => {
      if (!state.activeOrder) return stopOrderPolling();
      try {
        const res = await fetch("/api/orders", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const found = (data.orders || []).find((o) => o.id === state.activeOrder.id);
        if (!found) return;
        const prevStatus = state.activeOrder.status;
        if (found.status !== prevStatus) {
          state.activeOrder = { ...found, offline: false };
          saveActiveOrder(state.activeOrder);
          renderOrderTracker();
          updateActiveOrderBanner();
          showToast(`#${found.id}: ${getStatusLabel(found.status)}`, "✦");
          if (found.status === "ready" && navigator.vibrate) {
            try { navigator.vibrate([180, 90, 180]); } catch (_) {}
          }
          if (found.status === "served" || found.status === "cancelled") {
            stopOrderPolling();
          }
        }
      } catch (_err) {
        // Silent retry on next interval
      }
    };

    state.orderPollTimer = setInterval(pollOnce, 3000);
  }

  // --- Smart Waiter Service Call API ---
  async function sendWaiterServiceCall(srv) {
    const labels = {
      waiter: "Ofitsiant chaqirdi",
      bill: "Hisob (chek) so'radi",
      tea: "Choy / Suv so'radi",
      cutlery: "Qo'shimcha anjomlar so'radi"
    };
    const message = labels[srv] || labels.waiter;
    try {
      await fetch("/api/calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table: state.tableNumber,
          type: srv,
          message
        })
      });
    } catch (_err) {
      // Graceful offline fallback
    }
  }

  // --- Public URL & QR Code Studio ---
  async function fetchPublicUrl() {
    try {
      const res = await fetch("/api/public-url", { cache: "no-store" });
      if (!res.ok) return state.publicUrl;
      const data = await res.json();
      const raw = (data && typeof data.url === "string" ? data.url : "").trim().replace(/\/+$/, "");
      state.publicUrl = raw;
    } catch (_err) {
      // Keep existing or fallback to window.location
    }
    return state.publicUrl;
  }

  function renderQrCode(tableNum) {
    const padded = String(tableNum).padStart(2, "0");
    els.qrCardTableBadge.textContent = `STOL #${padded}`;
    els.qrCodeContainer.innerHTML = "";

    const hasPublic = Boolean(state.publicUrl);
    const qrUrl = hasPublic
      ? `${state.publicUrl}/?stol=${padded}`
      : `${window.location.origin}${window.location.pathname}?stol=${padded}`;

    if (els.qrUrlValue) els.qrUrlValue.textContent = qrUrl;
    if (els.qrUrlBadge) {
      els.qrUrlBadge.textContent = hasPublic ? t("qrGlobalBadge") : t("qrLocalBadge");
      els.qrUrlBadge.classList.toggle("global", hasPublic);
    }

    if (typeof window.QRCode !== "undefined") {
      new window.QRCode(els.qrCodeContainer, {
        text: qrUrl,
        width: 164,
        height: 164,
        colorDark: "#0b0b0d",
        colorLight: "#ffffff",
        correctLevel: window.QRCode.CorrectLevel.H
      });
    } else {
      const img = document.createElement("img");
      img.src = `https://api.qrserver.com/v1/create-qr-code/?size=164x164&data=${encodeURIComponent(qrUrl)}`;
      img.alt = "QR Code";
      els.qrCodeContainer.appendChild(img);
    }
  }

  function downloadQrPng() {
    const canvas = els.qrCodeContainer.querySelector("canvas");
    const img = els.qrCodeContainer.querySelector("img");
    const padded = String(els.qrTableInput.value || state.tableNumber).padStart(2, "0");

    if (canvas) {
      const link = document.createElement("a");
      link.download = `SAFFRON-QR-Stol-${padded}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
      showToast(`Stol #${padded} QR-kodi yuklab olindi`, "⬇");
    } else if (img && img.src) {
      const link = document.createElement("a");
      link.download = `SAFFRON-QR-Stol-${padded}.png`;
      link.href = img.src;
      link.click();
    }
  }

  // --- Modal Helpers ---
  function openModal(modalEl) {
    modalEl.classList.add("open");
    modalEl.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
  }

  function closeModal(modalEl) {
    modalEl.classList.remove("open");
    modalEl.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".modal-backdrop.open") && !els.storyModal.classList.contains("open")) {
      document.body.classList.remove("modal-open");
    }
  }

  // --- Event Listeners ---
  function bindEvents() {
    let ticking = false;
    window.addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          requestAnimationFrame(() => {
            const y = window.scrollY;
            els.topNav.classList.toggle("scrolled", y > 24);

            const docH = document.documentElement.scrollHeight - window.innerHeight;
            if (docH > 0) {
              els.scrollProgressBar.style.width = `${Math.min(100, (y / docH) * 100)}%`;
            }

            if (y < 600 && els.heroParallaxImg) {
              els.heroParallaxImg.style.transform = `translateY(${y * 0.28}px) scale(1.04)`;
            }
            ticking = false;
          });
          ticking = true;
        }
      },
      { passive: true }
    );

    window.addEventListener("resize", () => requestAnimationFrame(moveCategoryGlider));

    // Language & Theme & View Mode
    $$(".lang-btn").forEach((btn) => btn.addEventListener("click", () => applyLanguage(btn.dataset.lang)));
    if (els.langCycleBtn) {
      els.langCycleBtn.addEventListener("click", () => {
        const order = ["uz", "ru", "en"];
        const next = order[(order.indexOf(state.lang) + 1) % order.length];
        applyLanguage(next);
      });
    }
    els.themeToggle.addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));
    $$(".view-btn").forEach((btn) => btn.addEventListener("click", () => applyViewMode(btn.dataset.view)));

    // Stories (if present)
    if (els.storiesTrack) {
      els.storiesTrack.addEventListener("click", (e) => {
        const bubble = e.target.closest("[data-story-idx]");
        if (bubble) openStory(parseInt(bubble.dataset.storyIdx, 10));
      });
    }
    if (els.closeStoryModal) els.closeStoryModal.addEventListener("click", closeStory);
    if (els.storyTapPrev) {
      els.storyTapPrev.addEventListener("click", () => {
        if (state.storyIndex > 0) state.storyIndex--;
        showCurrentStory();
      });
    }
    if (els.storyTapNext) {
      els.storyTapNext.addEventListener("click", () => {
        if (state.storyIndex < STORIES.length - 1) {
          state.storyIndex++;
          showCurrentStory();
        } else {
          closeStory();
        }
      });
    }
    if (els.storyCtaBtn) {
      els.storyCtaBtn.addEventListener("click", () => {
        const dishId = els.storyCtaBtn.dataset.dishId;
        closeStory();
        if (dishId) openDishModal(dishId);
      });
    }

    // Smart Waiter Service Modal
    if (els.callWaiterBtn) {
      els.callWaiterBtn.addEventListener("click", () => {
        const bell = els.callWaiterBtn.querySelector(".bell-icon");
        if (bell) {
          bell.classList.remove("bell-ringing");
          void bell.offsetWidth;
          bell.classList.add("bell-ringing");
        }
        openModal(els.serviceModal);
      });
    }
    els.closeServiceModal.addEventListener("click", () => closeModal(els.serviceModal));
    els.serviceModal.addEventListener("click", (e) => {
      const tile = e.target.closest("[data-service]");
      if (!tile) return;
      const srv = tile.dataset.service;
      closeModal(els.serviceModal);
      sendWaiterServiceCall(srv);
      showToast(t("srvToasts")[srv] || t("srvToasts").waiter, "🔔");
    });

    // Search
    els.searchInput.addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      els.clearSearchBtn.classList.toggle("hidden", !state.searchQuery);
      renderMenu();
    });

    els.clearSearchBtn.addEventListener("click", () => {
      state.searchQuery = "";
      els.searchInput.value = "";
      els.clearSearchBtn.classList.add("hidden");
      renderMenu();
    });

    // Tag Filters (if present)
    if (els.tagFilters) {
      els.tagFilters.addEventListener("click", (e) => {
        const chip = e.target.closest(".tag-chip");
        if (!chip) return;
        state.activeTag = chip.dataset.tag;
        $$(".tag-chip").forEach((c) => c.classList.toggle("active", c === chip));
        renderMenu();
      });
    }

    els.resetFiltersBtn.addEventListener("click", () => {
      state.activeCategory = "all";
      state.activeTag = "all";
      state.searchQuery = "";
      els.searchInput.value = "";
      els.clearSearchBtn.classList.add("hidden");
      $$(".tag-chip").forEach((c) => c.classList.toggle("active", c.dataset.tag === "all"));
      updateCategoryTabs();
      renderMenu();
    });

    // Delegated clicks on Featured & Menu Grid
    [els.featuredTrack, els.menuContainer].filter(Boolean).forEach((container) => {
      container.addEventListener("click", (e) => {
        const favBtn = e.target.closest("[data-fav-toggle]");
        if (favBtn) {
          e.stopPropagation();
          const id = favBtn.dataset.favToggle;
          if (state.favorites.has(id)) {
            state.favorites.delete(id);
            favBtn.classList.remove("active");
          } else {
            state.favorites.add(id);
            favBtn.classList.add("active");
          }
          saveFavs();
          if (state.activeTag === "fav") renderMenu();
          return;
        }
        const quickAdd = e.target.closest("[data-quick-add]");
        if (quickAdd) {
          e.stopPropagation();
          addToCart(quickAdd.dataset.quickAdd, 1, [], quickAdd);
          return;
        }
        const inc = e.target.closest("[data-card-inc]");
        if (inc) {
          e.stopPropagation();
          adjustDishSimple(inc.dataset.cardInc, 1, inc);
          return;
        }
        const dec = e.target.closest("[data-card-dec]");
        if (dec) {
          e.stopPropagation();
          adjustDishSimple(dec.dataset.cardDec, -1);
          return;
        }
        const card = e.target.closest("[data-dish-id]");
        if (card) openDishModal(card.dataset.dishId);
      });
    });

    // Dish Modal controls
    els.closeDishModal.addEventListener("click", () => closeModal(els.dishModal));
    els.modalQtyMinus.addEventListener("click", () => {
      if (state.modalQty > 1) {
        state.modalQty--;
        els.modalQtyValue.textContent = state.modalQty;
        updateDishModalPrice();
      }
    });
    els.modalQtyPlus.addEventListener("click", () => {
      state.modalQty++;
      els.modalQtyValue.textContent = state.modalQty;
      updateDishModalPrice();
    });
    els.modalAddToCart.addEventListener("click", () => {
      if (!state.selectedDish) return;
      addToCart(state.selectedDish.id, state.modalQty, Array.from(state.modalAddons), els.modalAddToCart);
      closeModal(els.dishModal);
    });

    // Cart Modal & Split-Bill
    els.openCartBtn.addEventListener("click", () => {
      renderCartDrawer();
      openModal(els.cartModal);
    });
    els.closeCartModal.addEventListener("click", () => closeModal(els.cartModal));
    els.clearCartBtn.addEventListener("click", () => {
      state.cart = [];
      saveCart();
      renderCartDrawer();
      updateFloatingCart();
      renderMenu();
    });
    els.cartItemsContainer.addEventListener("click", (e) => {
      const inc = e.target.closest("[data-cart-inc]");
      if (inc) adjustCartByKey(inc.dataset.cartInc, 1);
      const dec = e.target.closest("[data-cart-dec]");
      if (dec) adjustCartByKey(dec.dataset.cartDec, -1);
    });
    els.splitPills.addEventListener("click", (e) => {
      const pill = e.target.closest("[data-split]");
      if (!pill) return;
      state.splitCount = parseInt(pill.dataset.split, 10);
      $$(".split-pill").forEach((p) => p.classList.toggle("active", p === pill));
      renderCartDrawer();
    });
    if (els.dislikeChipsGrid) {
      els.dislikeChipsGrid.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-dislike-id]");
        if (!chip) return;
        const id = chip.dataset.dislikeId;
        if (state.dislikes.has(id)) {
          state.dislikes.delete(id);
          chip.classList.remove("active");
        } else {
          state.dislikes.add(id);
          chip.classList.add("active");
        }
      });
    }
    els.submitOrderBtn.addEventListener("click", submitOrderToBackend);
    els.showWaiterBtn.addEventListener("click", openWaiterTicket);

    // Waiter Modal
    els.closeWaiterModal.addEventListener("click", () => closeModal(els.waiterModal));
    els.confirmWaiterCallBtn.addEventListener("click", submitOrderToBackend);

    // Live Order Tracker Banner & Modal
    els.openOrderTrackerBtn.addEventListener("click", () => {
      if (!state.activeOrder) return;
      renderOrderTracker();
      openModal(els.orderTrackerModal);
    });
    els.closeTrackerModal.addEventListener("click", () => closeModal(els.orderTrackerModal));
    els.trackerBackBtn.addEventListener("click", () => closeModal(els.orderTrackerModal));

    // QR Studio
    els.openQrBtn.addEventListener("click", async () => {
      renderQrCode(els.qrTableInput.value || state.tableNumber);
      openModal(els.qrModal);
      await fetchPublicUrl();
      renderQrCode(els.qrTableInput.value || state.tableNumber);
    });
    els.closeQrModal.addEventListener("click", () => closeModal(els.qrModal));
    els.updateQrBtn.addEventListener("click", () => {
      const val = Math.max(1, Math.min(99, parseInt(els.qrTableInput.value, 10) || 1));
      els.qrTableInput.value = val;
      renderQrCode(val);
    });
    els.downloadQrBtn.addEventListener("click", downloadQrPng);
    els.printQrBtn.addEventListener("click", () => window.print());

    // Backdrop & Escape
    $$(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal(backdrop);
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (els.storyModal.classList.contains("open")) closeStory();
        $$(".modal-backdrop.open").forEach(closeModal);
      }
    });
  }

  // --- Live Menu Stop-List & Price Sync ---
  const BASE_PRICES = Object.fromEntries(DISHES.map((d) => [d.id, d.price]));

  async function fetchMenuState() {
    try {
      const res = await fetch("/api/menu-state", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const ovs = data && typeof data.overrides === "object" ? data.overrides : {};
      const sig = JSON.stringify(ovs);
      if (sig === JSON.stringify(state.menuOverrides)) return;
      state.menuOverrides = ovs;
      DISHES.forEach((d) => {
        const ov = ovs[d.id];
        d.available = !(ov && ov.available === false);
        d.price = ov && typeof ov.price === "number" ? ov.price : BASE_PRICES[d.id];
      });
      renderMenu();
      updateFloatingCart();
    } catch (_) {}
  }

  // --- Init ---
  function init() {
    applyTheme(state.theme);
    applyViewMode(state.viewMode);
    updateFavBadge();
    applyLanguage(state.lang);
    bindEvents();
    initHeroEmbers();
    fetchPublicUrl();
    fetchMenuState();
    setInterval(fetchMenuState, 10000);

    if (state.activeOrder) {
      updateActiveOrderBanner();
      if (!state.activeOrder.offline && state.activeOrder.status !== "served" && state.activeOrder.status !== "cancelled") {
        startOrderPolling();
      }
    }

    window.addEventListener("load", () => {
      setTimeout(() => els.preloader.classList.add("done"), 220);
    });
    setTimeout(() => els.preloader.classList.add("done"), 650);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
