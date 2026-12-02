// PDP Complete the Look (.mt-ctl in sections/main-product.liquid). See pdp-redesign-开发说明.md §3.
// 1. Once per page: backend recs (App Proxy, 1.5s budget) + /cart.js in parallel.
// 2. Backend OK → drop the main product and products already in the cart, render cards via
//    /products/{handle}?variant=…&section_id=pdp-complete-look (Shopify prices for the current
//    market; sold-out / unpublished / failed products render nothing and are skipped), keep
//    the backend order, take 3.
// 3. Backend failed / empty / nothing left → Shopify complementary recommendations, same filter.
// 4. Nothing left → module stays hidden.
// "+" opens quick shop; quick-shop.js fires mt:qs-added on the card after a successful add. The
// card turns ✓ once the cart drawer opened by that add is closed (mt:cart-closed), and goes back
// to "+" when its product leaves the cart (mt:cart-updated from cart.js).
if (!window.mtCompleteLookInit) {
  window.mtCompleteLookInit = true;

  const MAX_CARDS = 3;
  const BACKEND_TIMEOUT = 1500;
  const SECTION_ID = 'pdp-complete-look';
  const parser = new DOMParser();

  const cartProductIds = async () => {
    try {
      const cart = await (await fetch('/cart.js', { headers: { Accept: 'application/json' } })).json();
      return new Set(cart.items.map((item) => String(item.product_id)));
    } catch {
      return new Set();
    }
  };

  // Only code === 0 with a non-empty styled_with counts; anything else (timeout, non-200,
  // other codes, bad JSON) returns [] so the caller falls back to Shopify.
  const fetchBackend = async (url) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), BACKEND_TIMEOUT);
    try {
      const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!res.ok) return [];
      const body = await res.json();
      const list = body && body.code === 0 && body.data && Array.isArray(body.data.styled_with) ? body.data.styled_with : [];
      return list
        .filter((rec) => rec && rec.handle && rec.product_id)
        .map((rec) => ({
          id: String(rec.product_id),
          handle: String(rec.handle),
          variant: rec.default_variant && rec.default_variant.id ? String(rec.default_variant.id) : '',
          source: rec.source ? String(rec.source) : '',
        }));
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  const fetchCards = async (url) => {
    try {
      const res = await fetch(url);
      if (!res.ok) return [];
      return [...parser.parseFromString(await res.text(), 'text/html').querySelectorAll('[data-ctl-card]')];
    } catch {
      return [];
    }
  };

  const productUrl = (root, rec) => {
    const url = new URL(`${root.replace(/\/$/, '')}/products/${encodeURIComponent(rec.handle)}`, window.location.origin);
    if (rec.variant) url.searchParams.set('variant', rec.variant);
    url.searchParams.set('section_id', SECTION_ID);
    return url;
  };

  // Renders in API order, MAX_CARDS at a time, topping up from the rest of the list only when
  // some of a batch were skipped.
  const renderBackendCards = async (module, recs) => {
    const picked = [];
    let next = 0;
    while (picked.length < MAX_CARDS && next < recs.length) {
      const batch = recs.slice(next, next + MAX_CARDS - picked.length);
      next += batch.length;
      const cards = await Promise.all(
        batch.map(async (rec) => {
          const card = (await fetchCards(productUrl(module.dataset.root, rec)))[0];
          if (card) card.dataset.itemSource = rec.source;
          return card;
        })
      );
      picked.push(...cards.filter(Boolean));
    }
    return picked;
  };

  // ---- GA4 ----
  const buildItem = (card) => ({
    item_id: card.dataset.itemId,
    item_name: card.dataset.itemName,
    discount: +card.dataset.itemDiscount || 0,
    index: +card.dataset.itemIndex,
    item_list_id: card.dataset.itemListId,
    item_list_name: card.dataset.itemListName,
    ...(card.dataset.itemCategory ? { item_category: card.dataset.itemCategory } : {}),
    ...(card.dataset.itemVariant ? { item_variant: card.dataset.itemVariant } : {}),
    item_brand: card.dataset.itemBrand,
    price: +card.dataset.itemPrice,
    quantity: 1,
    ...(card.dataset.itemSource ? { source: card.dataset.itemSource } : {}),
  });

  const currencyOf = (el) => el.closest('[data-currency]')?.dataset.currency;

  const push = (eventName, params) => {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event_parameters: null });
    window.dataLayer.push({ event: 'ga4Event', event_name: eventName, event_parameters: params });
  };

  // view_item_list once per card, batching cards that reach 50% visibility within 300ms.
  const tracked = new Set();
  let pending = [];
  let batchTimer = 0;
  const flushImpressions = () => {
    const fresh = pending.filter((card) => !tracked.has(card.dataset.itemId));
    pending = [];
    if (!fresh.length) return;
    fresh.forEach((card) => tracked.add(card.dataset.itemId));
    push('view_item_list', {
      item_list_id: fresh[0].dataset.itemListId,
      item_list_name: fresh[0].dataset.itemListName,
      currency: currencyOf(fresh[0]),
      items: fresh.map(buildItem),
    });
  };
  const impressionObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        impressionObserver.unobserve(entry.target);
        pending.push(entry.target);
        clearTimeout(batchTimer);
        batchTimer = setTimeout(flushImpressions, 300);
      });
    },
    { threshold: 0.5 }
  );

  // ---- mobile arrows ----
  const syncArrows = (module) => {
    const list = module.querySelector('[data-ctl-list]');
    const rail = module.querySelector('.mt-ctl__rail');
    if (!list || !rail) return;
    const max = list.scrollWidth - list.clientWidth;
    rail.classList.toggle('mt-ctl__rail--static', max <= 1);
    module.querySelector('[data-ctl-prev]').disabled = list.scrollLeft <= 1;
    module.querySelector('[data-ctl-next]').disabled = list.scrollLeft >= max - 1;
  };

  const step = (module, dir) => {
    const list = module.querySelector('[data-ctl-list]');
    const card = list?.querySelector('[data-ctl-card]');
    if (!card) return;
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    list.scrollBy({ left: dir * (card.offsetWidth + gap), behavior: window.mtReducedMq?.matches ? 'auto' : 'smooth' });
  };

  // ---- ✓ state + confirmation bar ----
  // card → { label, order }; a card is ✓ while it's in `added` (product still in the cart).
  const added = new Map();
  const waiting = new Map();
  let addSeq = 0;
  let cartIds = null;

  const variantLabel = (line) => {
    const opts = Array.isArray(line?.options_with_values) ? line.options_with_values : [];
    const color = opts.find((opt) => opt.name === 'Color' || opt.name === 'Colour')?.value;
    const size = opts.find((opt) => opt.name === 'Size')?.value;
    return [color, size].filter(Boolean).join(' / ');
  };

  const fill = (template, values) =>
    Object.entries(values).reduce((text, [key, value]) => {
      if (value) return text.replace(`[${key}]`, value);
      return text.replace(` · [${key}]`, '').replace(`[${key}]`, '');
    }, template);

  const render = (module) => {
    module.querySelectorAll('[data-ctl-card]').forEach((card) => {
      const isAdded = added.has(card);
      card.classList.toggle('mt-ctl__card--added', isAdded);
      const button = card.querySelector('[data-qs-open]');
      const template = isAdded ? module.dataset.labelAdded : module.dataset.labelAdd;
      if (button && template) button.setAttribute('aria-label', fill(template, { title: card.dataset.itemName }));
    });
    const toast = module.querySelector('[data-ctl-toast]');
    if (!toast) return;
    const cards = [...added.keys()].filter((card) => module.contains(card));
    if (!cards.length) {
      toast.hidden = true;
      return;
    }
    const long = toast.querySelector('[data-ctl-toast-long]');
    const short = toast.querySelector('[data-ctl-toast-short]');
    if (cards.length > 1) {
      long.textContent = module.dataset.textMany;
      short.textContent = module.dataset.textMany;
    } else {
      const { label } = added.get(cards[0]);
      long.textContent = fill(module.dataset.textOne, { title: cards[0].dataset.itemName, variant: label });
      short.textContent = fill(module.dataset.textOneShort, { variant: label });
    }
    toast.hidden = false;
  };

  const renderAll = () => document.querySelectorAll('[data-ctl]').forEach(render);

  const drawerOpen = () => {
    const drawer = document.querySelector('[data-cart]');
    return !!drawer && !drawer.hidden;
  };

  const settleWaiting = () => {
    waiting.forEach((entry, card) => {
      if (!card.isConnected) return;
      if (cartIds && !cartIds.has(card.dataset.productId)) return;
      added.set(card, entry);
    });
    waiting.clear();
    renderAll();
  };

  document.addEventListener('mt:qs-added', (event) => {
    const card = event.target.closest?.('[data-ctl-card]');
    if (!card) return;
    waiting.set(card, { label: variantLabel(event.detail?.added), order: ++addSeq });
    // The add just succeeded, so it's in the cart even if the drawer closes before its refresh lands.
    cartIds?.add(card.dataset.productId);
    // Normally the add opens the cart drawer and the ✓ waits for it to close; without a
    // drawer (or if it didn't open) show it right away.
    if (!drawerOpen()) settleWaiting();
  });

  document.addEventListener('mt:cart-closed', settleWaiting);

  document.addEventListener('mt:cart-updated', (event) => {
    const items = event.detail?.cart?.items;
    if (!Array.isArray(items)) return;
    cartIds = new Set(items.map((item) => String(item.product_id)));
    added.forEach((entry, card) => {
      if (!card.isConnected || !cartIds.has(card.dataset.productId)) added.delete(card);
    });
    renderAll();
  });

  // ---- load ----
  const load = async (module) => {
    const list = module.querySelector('[data-ctl-list]');
    if (!list) return;
    const mainId = module.dataset.productId;
    const inCartPromise = cartProductIds();
    const keep = (inCart) => (id) => id && id !== mainId && !inCart.has(id);

    let cards = [];
    if (module.dataset.recsUrl) {
      const [recs, inCart] = await Promise.all([fetchBackend(module.dataset.recsUrl), inCartPromise]);
      cards = await renderBackendCards(module, recs.filter((rec) => keep(inCart)(rec.id)));
    }
    if (!cards.length) {
      const [fetched, inCart] = await Promise.all([fetchCards(module.dataset.fallbackUrl), inCartPromise]);
      cards = fetched.filter((card) => keep(inCart)(card.dataset.productId));
      cards.forEach((card) => {
        card.dataset.itemSource = 'shopify_complementary';
      });
    }
    cards = cards.slice(0, MAX_CARDS);
    if (!cards.length || !module.isConnected) return;
    cards.forEach((card, index) => {
      card.dataset.itemIndex = String(index + 1);
    });
    list.replaceChildren(...cards);
    module.hidden = false;
    render(module);
    syncArrows(module);
    cards.forEach((card) => impressionObserver.observe(card));
    list.addEventListener('scroll', () => syncArrows(module), { passive: true });
  };

  const init = (scope) => {
    scope.querySelectorAll('[data-ctl]').forEach((module) => {
      if (module.dataset.ctlReady) return;
      module.dataset.ctlReady = 'true';
      load(module);
    });
  };

  document.addEventListener('click', (event) => {
    const module = event.target.closest?.('[data-ctl]');
    if (!module) return;
    if (event.target.closest('[data-ctl-prev]')) {
      step(module, -1);
      return;
    }
    if (event.target.closest('[data-ctl-next]')) {
      step(module, 1);
      return;
    }
    const link = event.target.closest('[data-ctl-link]');
    const card = link?.closest('[data-ctl-card]');
    if (!card) return;
    push('select_item', {
      item_list_id: card.dataset.itemListId,
      item_list_name: card.dataset.itemListName,
      currency: currencyOf(card),
      button_name: 'Product Card',
      items: [buildItem(card)],
    });
  });

  window.addEventListener('resize', () => document.querySelectorAll('[data-ctl]:not([hidden])').forEach(syncArrows));

  // Below the fold and not needed for first paint: start once the browser is idle.
  const start = () => init(document);
  if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 2000 });
  else setTimeout(start, 200);
  document.addEventListener('shopify:section:load', (event) => init(event.target));
}
