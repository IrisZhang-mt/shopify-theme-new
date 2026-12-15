if (!window.mtCartInit) {
  window.mtCartInit = true;

  const reducedMq = window.mtReducedMq;
  const drawer = () => document.querySelector('[data-cart]');
  const quickShopOpen = () => !!document.querySelector('[data-qs]:not([hidden])');
  let busy = false;
  let trigger = null;
  let closeTimer = 0;

  const buildItem = (el, quantity = 1) => ({
    item_id: el.dataset.itemId,
    item_name: el.dataset.itemName,
    discount: +el.dataset.itemDiscount || 0,
    index: +el.dataset.itemIndex,
    item_list_id: el.dataset.itemListId,
    item_list_name: el.dataset.itemListName,
    ...(el.dataset.itemCategory ? { item_category: el.dataset.itemCategory } : {}),
    ...(el.dataset.itemVariant ? { item_variant: el.dataset.itemVariant } : {}),
    item_brand: el.dataset.itemBrand,
    price: +el.dataset.itemPrice,
    quantity,
  });

  const recsTrackedIds = new WeakMap();
  const recsPendingCards = new WeakMap();
  const recsBatchTimers = new WeakMap();
  const RECS_BATCH_DELAY = 300;

  const flushRecsImpressions = (wrap) => {
    const root = wrap.closest('[data-cart-root]');
    const cards = recsPendingCards.get(wrap) || [];
    recsPendingCards.set(wrap, []);
    const tracked = recsTrackedIds.get(wrap);
    const fresh = cards.filter((card) => !tracked.has(card.dataset.itemId));
    if (!fresh.length) return;
    fresh.forEach((card) => tracked.add(card.dataset.itemId));
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event_parameters: null });
    window.dataLayer.push({
      event: 'ga4Event',
      event_name: 'view_item_list',
      event_parameters: {
        module_name: 'Side Cart',
        item_list_id: fresh[0].dataset.itemListId,
        item_list_name: fresh[0].dataset.itemListName,
        currency: root?.dataset.currency,
        items: fresh.map(buildItem),
      },
    });
  };

  // Only report a recommended product once it has actually scrolled into
  // view inside the drawer (>=50% visible), batching cards that become
  // visible together within a short window instead of firing everything as
  // soon as the recs row finishes loading.
  const recsImpressionObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        recsImpressionObserver.unobserve(entry.target);
        const wrap = entry.target.closest('[data-cart-recs]');
        if (!wrap) return;
        if (!recsTrackedIds.has(wrap)) recsTrackedIds.set(wrap, new Set());
        if (!recsPendingCards.has(wrap)) recsPendingCards.set(wrap, []);
        recsPendingCards.get(wrap).push(entry.target);
        clearTimeout(recsBatchTimers.get(wrap));
        recsBatchTimers.set(wrap, setTimeout(() => flushRecsImpressions(wrap), RECS_BATCH_DELAY));
      });
    },
    { threshold: 0.5 }
  );

  const bindProgress = (wrap) => {
    const row = wrap.querySelector('[data-cart-tiles]');
    const fill = wrap.querySelector('[data-cart-progress]');
    if (!row || !fill) return;
    const update = () => {
      if (!row.isConnected) return;
      fill.style.width = `${Math.min(100, ((row.scrollLeft + row.clientWidth) / row.scrollWidth) * 100)}%`;
    };
    row.addEventListener('scroll', update, { passive: true });
    update();
  };

  const initRecs = async (root) => {
    const wrap = root.querySelector('[data-cart-recs]');
    if (!wrap || !wrap.dataset.url || wrap.dataset.loaded) return;
    wrap.dataset.loaded = 'true';
    const poolTiles = [...wrap.querySelectorAll('[data-fallback-tiles] .mt-cart__tile')];
    const poolCards = [...wrap.querySelectorAll('[data-fallback-cards] .mt-card')];
    let doc;
    try {
      const res = await fetch(wrap.dataset.url);
      if (!res.ok) throw new Error(res.status);
      doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    } catch {
      return;
    }
    const items = doc.querySelector('[data-cart-recs-items]');
    if (!items || !wrap.isConnected) return;
    const tilesRow = items.querySelector('[data-cart-tiles]');
    const cards = items.querySelector('.mt-cart__cards');
    const keyOf = (el) => el.querySelector('a')?.getAttribute('href')?.split('?')[0];
    if (tilesRow && cards) {
      const seen = new Set([...cards.querySelectorAll('.mt-card')].map(keyOf));
      for (const card of poolCards) {
        if (cards.querySelectorAll('.mt-card').length >= 8) break;
        const key = keyOf(card);
        if (!key || seen.has(key)) continue;
        const tile = poolTiles.find((t) => keyOf(t) === key);
        if (!tile) continue;
        seen.add(key);
        cards.appendChild(card);
        tilesRow.appendChild(tile);
      }
    }
    if (!items.querySelector('.mt-card')) return;
    wrap.replaceChildren(items);
    root.querySelector('[data-cart-recs-title]')?.removeAttribute('hidden');
    bindProgress(wrap);
    document.dispatchEvent(new CustomEvent('mt:reveal-scan'));
    // Both renderings exist in the DOM at once — cart.css shows .mt-cart__tiles
    // on desktop and .mt-cart__cards on mobile (hiding the other via
    // display:none), so observing both is safe: whichever one is actually
    // display:none for the current breakpoint never intersects, and only the
    // visible set ever reports a real impression.
    wrap
      .querySelectorAll('.mt-cart__cards .mt-card[data-item-id], .mt-cart__tiles .mt-cart__tile[data-item-id]')
      .forEach((card) => recsImpressionObserver.observe(card));
  };

  let refreshId = 0;

  const refresh = async () => {
    const id = ++refreshId;
    const roots = [...document.querySelectorAll('[data-cart-root]')];
    await Promise.all(
      roots.map(async (root) => {
        let doc;
        try {
          const res = await fetch(root.dataset.url);
          if (!res.ok) throw new Error(res.status);
          doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        } catch {
          return;
        }
        if (id !== refreshId) return;
        const fresh = doc.querySelector('[data-cart-content]');
        const target = root.querySelector('[data-cart-content]');
        if (!fresh || !target) return;
        target.replaceWith(fresh);
        if (root.hasAttribute('data-cart') && !root.hidden) initRecs(root);
        document.dispatchEvent(new CustomEvent('mt:reveal-scan'));
      })
    );
    hideDeclinedGiftModule();
    let cart = null;
    try {
      cart = await (await fetch('/cart.js')).json();
      window.mtCartCount(cart.item_count);
      // Latest cart for modules that mirror it (PDP Complete the Look ✓ state).
      document.dispatchEvent(new CustomEvent('mt:cart-updated', { detail: { cart } }));
    } catch {}
    // Fresh [data-cart-content] is in — modules drawing into it redraw (cart-discount.js;
    // cart is null if /cart.js failed).
    document.dispatchEvent(new CustomEvent('mt:cart-refreshed', { detail: { cart } }));
  };

  // Free gift offer: cart-lines.liquid renders [data-cart-gift] (eligible qty, gift tiers,
  // auto gift lines). Auto-added gifts carry the hidden `_auto_gift` property, which keeps
  // them on their own line apart from the same style the customer bought — that one counts
  // toward the threshold like any eligible item, so it never stops the gift being added.
  // The 0 price comes from the store's Buy X Get Y discount — this only keeps the right
  // gift in the cart.
  // A gift the customer removes stays out only while the drawer is open (or until the
  // /cart page reloads) — nothing is stored: closing the drawer forgets it, and the next
  // open puts the gift back if the cart still qualifies.
  const declinedGifts = new Set();
  let giftResync = false;
  let giftSyncing = false;

  const forgetDeclinedGifts = () => {
    if (!declinedGifts.size) return;
    declinedGifts.clear();
    giftResync = true;
  };

  // The gift progress module (cart-gift-bar.liquid) hides while a reached tier's gift is out
  // of the cart because the customer removed it — only this script knows that (declinedGifts).
  // The discount-code case is handled in Liquid.
  function hideDeclinedGiftModule() {
    if (!declinedGifts.size) return;
    const dataEl = document.querySelector('[data-cart-gift]');
    if (!dataEl) return;
    let state;
    try {
      state = JSON.parse(dataEl.textContent);
    } catch {
      return;
    }
    let target = null;
    (state.tiers || []).forEach((tier) => {
      if (state.qty >= tier.qty) target = tier;
    });
    if (!target || !declinedGifts.has(target.product_id)) return;
    if ((state.auto || []).some((line) => line.product_id === target.product_id)) return;
    document.querySelectorAll('[data-cart-gift-module]').forEach((el) => {
      el.hidden = true;
    });
  }

  const giftRoot = () => {
    const cartEl = drawer();
    if (cartEl && !cartEl.hidden) return cartEl;
    return document.querySelector('.mt-cart-page[data-cart-root]') || cartEl;
  };

  const pushGiftEvent = (eventName, lineEl, params) => {
    if (!lineEl) return;
    const item = { ...buildItem(lineEl, 1), discount: +lineEl.dataset.itemLineDiscount || 0 };
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event_parameters: null });
    window.dataLayer.push({
      event: 'ga4Event',
      event_name: eventName,
      event_parameters: {
        module_name: lineEl.dataset.moduleName,
        ...params,
        currency: lineEl.closest('[data-cart-root]')?.dataset.currency,
        value: item.price,
        item_list_id: lineEl.dataset.itemListId,
        item_list_name: lineEl.dataset.itemListName,
        items: [item],
      },
    });
  };

  // Brings the cart in line with the gift offer: highest tier reached wins (tiers don't
  // stack), auto gifts of any other tier / below threshold / a second auto line of the
  // target are removed, and the target gift is added unless the customer just removed it
  // (declinedGifts). Returns null when nothing changed, else { added } (tier or null).
  const syncGift = async () => {
    if (giftSyncing) return null;
    const dataEl = document.querySelector('[data-cart-gift]');
    if (!dataEl) return null;
    let state;
    try {
      state = JSON.parse(dataEl.textContent);
    } catch {
      return null;
    }
    const tiers = state.tiers || [];
    const giftTiers = state.gift_tiers || [];
    let target = null;
    // A discount code on the items replaces the gift's Buy X Get Y (codes never combine with
    // it), so no gift while one is on; removing the code brings the gift back (cart-discount.js).
    if (!state.code) {
      tiers.forEach((tier) => {
        if (state.qty >= tier.qty) target = tier;
      });
    }
    let kept = null;
    const removals = [];
    (state.auto || []).forEach((line) => {
      let reason = null;
      if (state.code) {
        reason = 'discount_code';
      } else if (!target || line.product_id !== target.product_id) {
        const lineTier = giftTiers.find((tier) => tier.product_id === line.product_id);
        reason = target && lineTier && lineTier.qty <= state.qty ? 'tier_swap' : 'below_threshold';
      } else if (kept) {
        reason = 'duplicate';
      } else {
        kept = line;
      }
      if (reason) removals.push({ ...line, reason });
    });
    const updates = {};
    removals.forEach((line) => {
      updates[line.key] = 0;
    });
    if (kept && kept.quantity > 1) updates[kept.key] = 1;
    const toAdd = target && !kept && !declinedGifts.has(target.product_id) ? target : null;
    if (!Object.keys(updates).length && !toAdd) return null;

    giftSyncing = true;
    let added = null;
    try {
      if (Object.keys(updates).length) {
        // Read the lines before they leave the DOM; report only once the removal landed.
        const root = giftRoot();
        const removed = removals.map((line) => {
          const tier = giftTiers.find((t) => t.product_id === line.product_id);
          return {
            el: root?.querySelector(`.mt-cart__line[data-gift-key="${CSS.escape(line.key)}"]`),
            params: { ...(tier ? { gift_tier: `buy_${tier.qty}` } : {}), reason: line.reason },
          };
        });
        const res = await fetch('/cart/update.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ updates }),
        });
        if (res.ok) removed.forEach(({ el, params }) => pushGiftEvent('auto_remove_gift', el, params));
      }
      if (toAdd) {
        const res = await fetch('/cart/add.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: [{ id: toAdd.variant_id, quantity: 1, properties: { _auto_gift: '1' } }] }),
        });
        if (res.ok) added = toAdd;
      }
    } catch {
    } finally {
      giftSyncing = false;
    }
    return { added };
  };

  const settleGift = async () => {
    const result = await syncGift();
    if (!result) return;
    await refresh();
    if (!result.added) return;
    // Price/discount from the refreshed line, i.e. after the Buy X Get Y discount applied.
    const lineEl = giftRoot()?.querySelector(
      `.mt-cart__line[data-auto-gift][data-product-id="${result.added.product_id}"]`
    );
    pushGiftEvent('auto_add_gift', lineEl, { gift_tier: `buy_${result.added.qty}` });
  };

  const refreshWithGift = async () => {
    await refresh();
    await settleGift();
  };

  const pushViewCart = (cartEl) => {
    const viewCartData = cartEl.querySelector('[data-cart-view-cart]');
    if (!viewCartData) return;
    try {
      const params = JSON.parse(viewCartData.textContent);
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event_parameters: null });
      window.dataLayer.push({ event: 'ga4Event', event_name: 'view_cart', event_parameters: params });
    } catch {}
  };

  // resyncGift: false when the caller refreshes + settles the gift itself (mt:cart-added).
  const open = (opener, { trackView = true, loadRecs = true, resyncGift = true } = {}) => {
    const cartEl = drawer();
    if (!cartEl) return;
    if (!cartEl.hidden && cartEl.classList.contains('mt-cart--open')) return;
    clearTimeout(closeTimer);
    trigger = window.mtKeyboardFocus(opener) ? opener : null;
    cartEl.hidden = false;
    bindSwipe(cartEl);
    document.documentElement.classList.add('mt-cart-lock');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => cartEl.classList.add('mt-cart--open'));
    });
    if (loadRecs) initRecs(cartEl);
    cartEl.querySelector('.mt-cart__panel')?.focus({ preventScroll: true });
    const resync = giftResync && resyncGift && !busy;
    giftResync = false;
    if (resync) {
      // A gift removed during the last open comes back now; view_cart waits for it.
      busy = true;
      const busyEls = [...document.querySelectorAll('[data-cart-content]')];
      busyEls.forEach((el) => el.classList.add('mt-cart--busy'));
      settleGift().finally(() => {
        busyEls.forEach((el) => el.isConnected && el.classList.remove('mt-cart--busy'));
        busy = false;
        if (trackView && !drawer()?.hidden) pushViewCart(drawer());
      });
      return;
    }
    if (trackView) pushViewCart(cartEl);
  };

  const close = () => {
    const cartEl = drawer();
    if (!cartEl || cartEl.hidden) return;
    forgetDeclinedGifts();
    cartEl.classList.remove('mt-cart--open');
    document.documentElement.classList.remove('mt-cart-lock');
    const finish = () => {
      cartEl.hidden = true;
    };
    if (reducedMq.matches) finish();
    else closeTimer = setTimeout(finish, 450);
    trigger?.focus({ preventScroll: true });
    trigger = null;
    document.dispatchEvent(new CustomEvent('mt:cart-closed'));
  };

  // Swipe the panel back toward the edge it slid in from (right in LTR,
  // left in RTL) to close. Gestures starting inside a horizontal scroller
  // (mobile recs carousel) stay with the scroller.
  const SWIPE_CLOSE_RATIO = 0.3;
  const SWIPE_CLOSE_VELOCITY = 0.5;
  const swipeBound = new WeakSet();
  const inHorizontalScroller = (el, stop) => {
    for (; el && el !== stop; el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
    }
    return false;
  };
  const bindSwipe = (cartEl) => {
    const panel = cartEl.querySelector('.mt-cart__panel');
    const backdrop = cartEl.querySelector('.mt-cart__backdrop');
    if (!panel || swipeBound.has(panel)) return;
    swipeBound.add(panel);
    let gesture = null;
    const reset = () => {
      panel.style.transition = '';
      panel.style.transform = '';
      if (backdrop) {
        backdrop.style.transition = '';
        backdrop.style.opacity = '';
      }
    };
    panel.addEventListener(
      'touchstart',
      (event) => {
        gesture = null;
        if (event.touches.length !== 1 || quickShopOpen() || !cartEl.classList.contains('mt-cart--open')) return;
        if (inHorizontalScroller(event.target, panel)) return;
        const touch = event.touches[0];
        gesture = {
          x: touch.clientX,
          y: touch.clientY,
          t: event.timeStamp,
          sign: document.documentElement.dir === 'rtl' ? -1 : 1,
          width: panel.offsetWidth,
          offset: 0,
          dragging: false,
        };
      },
      { passive: true }
    );
    panel.addEventListener(
      'touchmove',
      (event) => {
        if (!gesture) return;
        const touch = event.touches[0];
        const dx = (touch.clientX - gesture.x) * gesture.sign;
        const dy = touch.clientY - gesture.y;
        if (!gesture.dragging) {
          if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
          if (dx <= 0 || Math.abs(dx) <= Math.abs(dy)) {
            gesture = null;
            return;
          }
          gesture.dragging = true;
          panel.style.transition = 'none';
          if (backdrop) backdrop.style.transition = 'none';
        }
        event.preventDefault();
        gesture.offset = Math.max(0, dx);
        panel.style.transform = `translateX(${gesture.offset * gesture.sign}px)`;
        if (backdrop) backdrop.style.opacity = String(1 - gesture.offset / gesture.width);
      },
      { passive: false }
    );
    const end = (event) => {
      if (!gesture?.dragging) {
        gesture = null;
        return;
      }
      const { offset, width, t } = gesture;
      const velocity = offset / Math.max(1, event.timeStamp - t);
      gesture = null;
      reset();
      if (event.type === 'touchend' && (offset > width * SWIPE_CLOSE_RATIO || velocity > SWIPE_CLOSE_VELOCITY)) close();
    };
    panel.addEventListener('touchend', end);
    panel.addEventListener('touchcancel', end);
  };

  const mutate = async (request) => {
    if (busy) return null;
    busy = true;
    document.querySelectorAll('[data-cart-content]').forEach((el) => el.classList.add('mt-cart--busy'));
    // Resolves to the request's HTTP status (0 = network error, null = skipped while busy).
    let status = 0;
    try {
      status = (await request()).status;
    } catch {}
    await refreshWithGift();
    document.querySelectorAll('[data-cart-content]').forEach((el) => el.classList.remove('mt-cart--busy'));
    busy = false;
    const cartEl = drawer();
    if (cartEl && !cartEl.hidden && !cartEl.contains(document.activeElement)) {
      cartEl.querySelector('.mt-cart__panel')?.focus({ preventScroll: true });
    }
    return status;
  };

  // For other cart modules (cart-discount.js): run a request with the cart busy, then
  // refresh + settle the gift. Resolves to the request's status, null while busy.
  window.mtCartMutate = mutate;

  const isOk = (status) => status >= 200 && status < 300;

  // Failed adds/changes leave the cart as it was — tell the customer via the global toast
  // (toast.js). 422 = not enough stock, e.g. "Only 6 items were added ... due to availability"
  // (split discount lines share the variant's stock).
  const toastIfFailed = (status) => {
    if (status !== null && !isOk(status)) window.mtToastCartError?.(status);
    return status;
  };

  const change = async (line, quantity) =>
    toastIfFailed(
      await mutate(() =>
        fetch('/cart/change.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ line, quantity }),
        })
      )
    );

  const add = async (id) =>
    toastIfFailed(
      await mutate(() =>
        fetch('/cart/add.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, quantity: 1 }),
        })
      )
    );

  const pushCartLineEvent = (eventName, buttonName, lineEl, deltaQty) => {
    if (!lineEl || deltaQty <= 0) return;
    const price = +lineEl.dataset.itemPrice || 0;
    const lineDiscount = +lineEl.dataset.itemLineDiscount || 0;
    const lineQuantity = +lineEl.dataset.itemQuantity || 0;
    // Remove 按钮一次性清空整行，折扣口径跟 view_cart 一致，直接用整行折扣；
    // +/- 按钮每次只变动 1 件，按当前行折扣 / 行数量 折算出这次变动的份额，
    // 使 discount 和同一事件里的 price/value 保持同一粒度（按本次变动的件数计）。
    const discount =
      buttonName === 'remove'
        ? lineDiscount
        : lineQuantity > 0
          ? +((lineDiscount / lineQuantity) * deltaQty).toFixed(2)
          : 0;
    const item = { ...buildItem(lineEl, deltaQty), discount };
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event_parameters: null });
    window.dataLayer.push({
      event: 'ga4Event',
      event_name: eventName,
      event_parameters: {
        module_name: lineEl.dataset.moduleName,
        button_name: buttonName,
        currency: lineEl.closest('[data-cart-root]')?.dataset.currency,
        value: +(price * deltaQty).toFixed(2),
        item_list_id: lineEl.dataset.itemListId,
        item_list_name: lineEl.dataset.itemListName,
        items: [item],
      },
    });
  };

  document.addEventListener('click', (event) => {
    const checkout = event.target.closest?.('[data-checkout]');
    if (checkout) {
      checkout.setAttribute('aria-busy', 'true');
      document.documentElement.classList.add('mt-checkout-lock');
      (
        checkout.closest('[data-cart-root]')?.querySelector('[data-checkout-loading]') ||
        document.querySelector('[data-checkout-loading]')
      )?.removeAttribute('hidden');
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event_parameters: null });
      window.dataLayer.push({
        event: 'ga4Event',
        event_name: 'click_checkout',
        event_parameters: { module_name: checkout.dataset.moduleName },
      });
      return;
    }
    const opener = event.target.closest?.('[data-cart-open]');
    if (opener && drawer()) {
      event.preventDefault();
      open(opener);
      return;
    }
    if (event.target.closest?.('[data-cart-close]')) {
      close();
      return;
    }
    const minus = event.target.closest?.('[data-cart-minus]');
    if (minus) {
      const qty = Number(minus.parentElement.querySelector('[data-cart-qty]').textContent);
      // The unit being removed belongs to the pricing tier the line was in
      // right before this click (e.g. still "buy 2+ save 15%" at the moment
      // it's removed), so the pre-click DOM — not the post-removal state —
      // is the correct price/discount to report here.
      pushCartLineEvent('remove_from_cart', 'minus', minus.closest('.mt-cart__line'), 1);
      change(Number(minus.dataset.line), Math.max(0, qty - 1));
      return;
    }
    const plus = event.target.closest?.('[data-cart-plus]');
    if (plus) {
      const qty = Number(plus.parentElement.querySelector('[data-cart-qty]').textContent);
      const line = Number(plus.dataset.line);
      const root = plus.closest('[data-cart-root]');
      // Tiered/volume discounts mean the per-unit price can change the
      // moment this item crosses a quantity threshold (e.g. "buy 2+ save
      // 15%") — the pre-click DOM still shows the old price, so wait for
      // the server to recompute the line and re-read the refreshed element
      // before reporting add_to_cart, instead of pushing the stale
      // pre-click price/discount.
      change(line, qty + 1).then((status) => {
        if (!isOk(status)) return;
        const freshLine = root?.querySelector(`.mt-cart__line[data-item-index="${line}"]`);
        pushCartLineEvent('add_to_cart', 'plus', freshLine, 1);
      });
      return;
    }
    const remove = event.target.closest?.('[data-cart-remove]');
    if (remove) {
      const removeLine = remove.closest('.mt-cart__line');
      const qty = Number(removeLine?.querySelector('[data-cart-qty]')?.textContent) || 0;
      // Customer removed an auto-added gift: keep it out until the drawer closes (see declinedGifts).
      if (removeLine?.hasAttribute('data-auto-gift')) declinedGifts.add(Number(removeLine.dataset.productId));
      pushCartLineEvent('remove_from_cart', 'remove', removeLine, qty);
      change(Number(remove.dataset.line), 0);
      return;
    }
    const quickAdd = event.target.closest?.('[data-cart-add]');
    if (quickAdd) {
      const card = quickAdd.closest('.mt-card, .mt-cart__tile');
      if (card && card.dataset.itemId) {
        const quickAddRoot = card.closest('[data-cart-root]');
        const itemId = card.dataset.itemId;
        const itemListId = card.dataset.itemListId;
        const itemListName = card.dataset.itemListName;
        const currency = quickAddRoot?.dataset.currency;
        // Wait for the add + drawer refresh before reading price/discount —
        // tiered volume discounts mean the per-unit price can change once
        // this item is actually merged into the cart (e.g. the same SKU is
        // already in there), so the static recs card price isn't reliable.
        add(Number(quickAdd.dataset.cartAdd)).then((status) => {
          if (!isOk(status)) return;
          const freshLine = quickAddRoot?.querySelector(`.mt-cart__line[data-item-id="${itemId}"]`);
          if (!freshLine) return;
          const lineDiscount = +freshLine.dataset.itemLineDiscount || 0;
          const lineQuantity = +freshLine.dataset.itemQuantity || 0;
          const discount = lineQuantity > 0 ? +(lineDiscount / lineQuantity).toFixed(2) : 0;
          const item = { ...buildItem(freshLine, 1), discount };
          window.dataLayer = window.dataLayer || [];
          window.dataLayer.push({ event_parameters: null });
          window.dataLayer.push({
            event: 'ga4Event',
            event_name: 'add_to_cart',
            event_parameters: {
              module_name: 'Side Cart',
              button_name: 'plus',
              currency,
              value: item.price,
              item_list_id: itemListId,
              item_list_name: itemListName,
              items: [item],
            },
          });
        });
        return;
      }
      add(Number(quickAdd.dataset.cartAdd));
      return;
    }
    const recsCard = event.target.closest?.(
      '[data-cart-recs] .mt-card[data-item-id], [data-cart-recs] .mt-cart__tile[data-item-id]'
    );
    if (recsCard && !event.target.closest('[data-qs-open]')) {
      const recsRoot = recsCard.closest('[data-cart-root]');
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event_parameters: null });
      window.dataLayer.push({
        event: 'ga4Event',
        event_name: 'select_item',
        event_parameters: {
          module_name: 'Side Cart',
          item_list_id: recsCard.dataset.itemListId,
          item_list_name: recsCard.dataset.itemListName,
          currency: recsRoot?.dataset.currency,
          button_name: 'Product Card',
          items: [buildItem(recsCard)],
        },
      });
    }
  });

  document.addEventListener('keydown', (event) => {
    const cartEl = drawer();
    if (!cartEl || cartEl.hidden || quickShopOpen()) return;
    if (event.key === 'Escape') {
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    window.mtFocusTrap(event, cartEl);
  });

  document.addEventListener('mt:cart-added', () => {
    open(null, { trackView: false, loadRecs: false, resyncGift: false });
    const busyEls = [...document.querySelectorAll('[data-cart-content]')];
    busyEls.forEach((el) => el.classList.add('mt-cart--busy'));
    refreshWithGift().finally(() => {
      busyEls.forEach((el) => el.isConnected && el.classList.remove('mt-cart--busy'));
      const cartEl = drawer();
      if (cartEl && !cartEl.hidden) pushViewCart(cartEl);
    });
  });

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    document.querySelectorAll('[data-checkout][aria-busy="true"]').forEach((el) => el.removeAttribute('aria-busy'));
    document.documentElement.classList.remove('mt-checkout-lock');
    document.querySelectorAll('[data-checkout-loading]').forEach((el) => el.setAttribute('hidden', ''));
    clearTimeout(closeTimer);
    const cartEl = drawer();
    if (!cartEl) return;
    cartEl.classList.remove('mt-cart--open');
    cartEl.hidden = true;
    document.documentElement.classList.remove('mt-cart-lock');
    trigger = null;
    declinedGifts.clear();
    giftResync = false;
    refreshWithGift();
  });

  document.addEventListener('shopify:section:unload', () => {
    if (!document.querySelector('[data-cart]:not([hidden])')) {
      document.documentElement.classList.remove('mt-cart-lock');
    }
  });

  // The cart may already qualify (or no longer qualify) on page load, e.g. changed in another tab.
  settleGift();
}
