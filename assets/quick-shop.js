if (!window.mtQuickShopInit) {
  window.mtQuickShopInit = true;

  const strings = window.mtStrings || {};

  const reducedMq = window.mtReducedMq;
  const state = { variants: [], selected: [], colorOpt: -1, sizeOpt: -1, slide: 0, trigger: null };
  const addTimers = new WeakMap();

  const modal = () => document.querySelector('[data-qs]');
  const panel = () => modal()?.querySelector('[data-qs-panel]');

  const slides = () => [...(panel()?.querySelectorAll('.mt-qs__slide') || [])];
  const visibleSlides = () => slides().filter((slide) => !slide.hidden);

  const gallery = () => panel()?.querySelector('[data-qs-track]');

  const syncArrows = () => {
    const view = gallery();
    const root = panel();
    if (!view || !root) return;
    const max = view.scrollWidth - view.clientWidth;
    const items = visibleSlides();
    const nearest = items.findIndex((item) => item.offsetLeft >= view.scrollLeft - 4);
    state.slide = nearest === -1 ? Math.max(items.length - 1, 0) : nearest;
    const prev = root.querySelector('[data-qs-prev]');
    const next = root.querySelector('[data-qs-next]');
    if (!prev || !next) return;
    prev.disabled = view.scrollLeft <= 1;
    next.disabled = max <= 0 || view.scrollLeft >= max - 1;
  };

  document.addEventListener(
    'scroll',
    (event) => {
      if (event.target instanceof Element && event.target.matches('[data-qs-track]')) syncArrows();
    },
    { capture: true, passive: true }
  );

  const moveGallery = (index) => {
    const items = visibleSlides();
    const view = gallery();
    if (!items.length || !view) return;
    state.slide = Math.max(0, Math.min(index, items.length - 1));
    view.scrollTo({
      left: items[state.slide].offsetLeft,
      behavior: window.mtReducedMq.matches ? 'auto' : 'smooth',
    });
  };

  // Only a full pick resolves to a variant; with Size still empty there is
  // nothing to add (the button shows "Select a Size").
  const currentVariant = () =>
    state.selected.some((value) => value == null)
      ? undefined
      : state.variants.find((variant) => state.selected.every((value, i) => variant.options[i] === value));

  // What price/GA4 should describe before the pick is complete: the first
  // available variant matching what is chosen so far (i.e. the current color).
  const displayVariant = () => {
    const picked = currentVariant();
    if (picked) return picked;
    const matches = state.variants.filter((variant) =>
      state.selected.every((value, i) => value == null || variant.options[i] === value)
    );
    return matches.find((variant) => variant.available) || matches[0];
  };

  const valueAvailable = (optIndex, value) =>
    state.variants.some(
      (variant) =>
        variant.available &&
        variant.options[optIndex] === value &&
        state.selected.every((sel, i) => i === optIndex || sel == null || variant.options[i] === sel)
    );

  // Legacy fallback, now only for products without a Size option: if the
  // current pick has no available variant for the newly picked color, jump to
  // the first available one for that color. With a Size option the pick is
  // kept as-is (same as the PDP): sold out → "Sold Out", missing → "Unavailable".
  const resolveColorFallback = () => {
    const colorOpt = state.colorOpt;
    if (state.sizeOpt >= 0) return;
    if (colorOpt < 0 || state.selected[colorOpt] == null) return;
    const current = currentVariant();
    if (current && current.available) return;
    const colorValue = state.selected[colorOpt];
    const candidates = state.variants.filter((variant) => variant.options[colorOpt] === colorValue);
    const availableVariant = candidates.find((variant) => variant.available);
    if (!availableVariant) return;
    availableVariant.options.forEach((value, index) => {
      if (index !== colorOpt) state.selected[index] = value;
    });
  };

  // Mirrors the PDP gallery sync: hide slides tagged for a different color,
  // but if none of the slides are tagged for the selected color at all
  // (e.g. alt-text color marker doesn't match the option value), show every
  // slide instead of leaving the gallery empty.
  const syncGallery = () => {
    const colorOpt = state.colorOpt;
    if (colorOpt < 0 || state.selected[colorOpt] == null) return false;
    const color = state.selected[colorOpt].toLowerCase();
    const items = slides();
    const matched = items.some((slide) => slide.dataset.color && slide.dataset.color.toLowerCase() === color);
    items.forEach((slide) => {
      slide.hidden = matched && slide.dataset.color !== '' && slide.dataset.color.toLowerCase() !== color;
    });
    return matched;
  };

  const syncSelection = () => {
    const root = panel();
    root.querySelectorAll('[data-qs-value]').forEach((button) => {
      const optIndex = Number(button.dataset.qsOpt);
      button.setAttribute('aria-pressed', String(state.selected[optIndex] === button.dataset.qsValue));
      if (button.classList.contains('mt-qs__pill')) {
        button.classList.toggle('mt-qs__pill--off', !valueAvailable(optIndex, button.dataset.qsValue));
      }
    });
    const add = root.querySelector('[data-qs-add]');
    const shown = displayVariant();
    // "See details" opens the PDP on the colour shown here (size is never carried over).
    const details = root.querySelector('[data-qs-details-variant]');
    if (details && shown) {
      const href = new URL(details.getAttribute('href'), window.location.origin);
      href.searchParams.set('variant', shown.id);
      details.setAttribute('href', href.pathname + href.search);
    }
    if (shown) {
      const price = root.querySelector('[data-qs-price]');
      if (price && shown.price) price.innerHTML = shown.price;
      const compare = root.querySelector('[data-qs-compare]');
      if (compare) {
        compare.innerHTML = shown.compare || '';
        compare.hidden = !shown.compare;
      }
    }
    if (state.sizeOpt >= 0 && state.selected[state.sizeOpt] == null) {
      add.dataset.qsVariant = '';
      add.disabled = true;
      add.textContent = add.dataset.qsSelectLabel;
      return;
    }
    const variant = currentVariant();
    if (variant) {
      add.dataset.qsVariant = variant.id;
      add.disabled = !variant.available;
      add.textContent = variant.available ? strings.addToCart : strings.soldOut;
    } else {
      add.dataset.qsVariant = '';
      add.disabled = true;
      add.textContent = strings.unavailable;
    }
  };

  const initPanel = (root) => {
    let variants = [];
    try {
      variants = JSON.parse(root.querySelector('[data-qs-variants]').textContent);
    } catch {
      variants = [];
    }
    state.variants = variants;
    const optionCount = variants[0]?.options.length || 0;
    state.selected = Array.from({ length: optionCount }, () => null);
    root.querySelectorAll('[data-qs-value][aria-pressed="true"]').forEach((button) => {
      state.selected[Number(button.dataset.qsOpt)] = button.dataset.qsValue;
    });
    const colorSwatch = root.querySelector('[data-qs-value].mt-qs__swatch');
    state.colorOpt = colorSwatch ? Number(colorSwatch.dataset.qsOpt) : -1;
    const sizeOpt = Number(root.dataset.qsSizeOpt);
    state.sizeOpt = Number.isInteger(sizeOpt) && sizeOpt < optionCount ? sizeOpt : -1;
    resolveColorFallback();
    syncGallery();
    state.slide = 0;
    const view = gallery();
    if (view) view.scrollLeft = 0;
    syncArrows();
    if (variants.length) syncSelection();
  };

  const qsItem = (card) => ({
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

  const qsCurrentItem = () => {
    const card = state.card;
    const variant = displayVariant();
    if (!card || !variant || !card.dataset.itemListId) return null;
    return {
      item_id: variant.sku,
      item_name: card.dataset.itemName,
      discount: variant.discountValue || 0,
      index: +card.dataset.itemIndex,
      item_list_id: card.dataset.itemListId,
      item_list_name: card.dataset.itemListName,
      ...(card.dataset.itemCategory ? { item_category: card.dataset.itemCategory } : {}),
      ...(variant.itemVariant ? { item_variant: variant.itemVariant } : {}),
      item_brand: card.dataset.itemBrand,
      price: variant.priceValue,
      quantity: 1,
      ...(card.dataset.itemSource ? { source: card.dataset.itemSource } : {}),
    };
  };

  let opening = false;
  let openSeq = 0;
  let closeTimer = 0;

  const open = async (trigger) => {
    const card = trigger.closest('[data-quick-url]');
    const qs = modal();
    if (!card || !qs || opening) return;
    state.card = card;
    // Open on the colour the card shows now: a hovered swatch (product-card) replaces the
    // default colour's variant in data-quick-url. The card's data-item-* describe the
    // default colour, so after a colour change GA4 reports what the panel shows instead.
    const swatch = card.querySelector('.mt-card__swatch.is-active[data-swatch-href]');
    const target = swatch?.dataset.swatchHref || card.dataset.quickUrl;
    const recolored = target !== card.dataset.quickUrl;
    if (card.dataset.itemListId && !recolored) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event_parameters: null });
      window.dataLayer.push({
        event: 'ga4Event',
        event_name: 'select_item',
        event_parameters: {
          item_list_id: card.dataset.itemListId,
          item_list_name: card.dataset.itemListName,
          currency: card.closest('[data-currency]')?.dataset.currency,
          button_name: 'QUICK SHOP',
          items: [qsItem(card)],
        },
      });
    }
    opening = true;
    const seq = ++openSeq;
    clearTimeout(closeTimer);
    state.trigger = window.mtKeyboardFocus(trigger) ? trigger : null;
    const url = new URL(target, window.location.origin);
    url.searchParams.set('section_id', 'quick-shop');
    let doc;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(res.status);
      doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    } catch {
      if (seq !== openSeq) return;
      opening = false;
      window.location.href = target;
      return;
    }
    if (seq !== openSeq) return;
    opening = false;
    const content = doc.querySelector('[data-qs-panel]');
    if (!content) {
      window.location.href = target;
      return;
    }
    qs.querySelector('[data-qs-box]').replaceChildren(content);
    initPanel(content);
    qs.hidden = false;
    if (card.dataset.itemListId) {
      const item = (recolored && qsCurrentItem()) || qsItem(card);
      if (recolored) {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({ event_parameters: null });
        window.dataLayer.push({
          event: 'ga4Event',
          event_name: 'select_item',
          event_parameters: {
            item_list_id: card.dataset.itemListId,
            item_list_name: card.dataset.itemListName,
            currency: card.closest('[data-currency]')?.dataset.currency,
            button_name: 'QUICK SHOP',
            items: [item],
          },
        });
      }
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event_parameters: null });
      window.dataLayer.push({
        event: 'ga4Event',
        event_name: 'view_item',
        event_parameters: {
          currency: card.closest('[data-currency]')?.dataset.currency,
          value: item.price,
          item_list_id: card.dataset.itemListId,
          item_list_name: card.dataset.itemListName,
          items: [item],
        },
      });
    }
    document.documentElement.classList.add('mt-qs-lock');
    requestAnimationFrame(() => {
      syncArrows();
      requestAnimationFrame(() => qs.classList.add('mt-qs--open'));
    });
    qs.querySelector('[data-qs-box]').focus({ preventScroll: true });
  };

  const close = () => {
    const qs = modal();
    if (!qs || qs.hidden) return;
    qs.classList.remove('mt-qs--open');
    document.documentElement.classList.remove('mt-qs-lock');
    const finish = () => {
      qs.hidden = true;
      qs.querySelector('[data-qs-box]').replaceChildren();
    };
    if (reducedMq.matches) finish();
    else closeTimer = setTimeout(finish, 450);
    state.trigger?.focus({ preventScroll: true });
    state.trigger = null;
  };

  // Returns the /cart/add.js response (the added line, post-merge) so
  // callers can report GA4 add_to_cart with the actual resulting price/
  // discount instead of the pre-add page price — tiered volume discounts
  // mean the per-unit price can change once the item is really in the cart
  // (e.g. merging into an existing line crosses a "buy 2+" threshold).
  // Returns null on failure or if the add never happened.
  window.mtAddToCart = async (button, quantity, beforeNotify) => {
    const id = Number(button.dataset.qsVariant || button.dataset.pdpVariant);
    if (!id || button.disabled) return null;
    const label = button.innerHTML;
    clearTimeout(addTimers.get(button));
    button.disabled = true;
    button.textContent = strings.adding;
    let added = null;
    let status = 0;
    try {
      const res = await fetch('/cart/add.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, quantity }),
      });
      status = res.status;
      if (!res.ok) throw new Error(res.status);
      added = await res.json();
    } catch {}
    if (!added) {
      // Failed (422 = stock limit reached, or network): put the button straight back and
      // explain in the global toast — the drawer stays closed so it doesn't read as added.
      button.innerHTML = label;
      button.disabled = false;
      window.mtToastCartError?.(status);
      return null;
    }
    button.textContent = strings.added;
    if (beforeNotify) beforeNotify();
    document.dispatchEvent(new CustomEvent('mt:cart-added'));
    const settled = button.textContent;
    addTimers.set(
      button,
      setTimeout(() => {
        if (!button.isConnected || button.textContent !== settled) return;
        button.innerHTML = label;
        button.disabled = false;
      }, 1500)
    );
    return added;
  };

  // Shared by quick-shop/PDP add-to-cart: turns the static pre-add
  // item (price/discount read from the page) into the real post-add values
  // using the /cart/add.js response for this line, prorated by how many
  // units this specific click added (the response's quantity/discount are
  // for the whole line, which may already have had units in it).
  window.mtPricedAddItem = (item, added, qty) => {
    const lineQuantity = added.quantity || qty;
    const price = +(added.final_price / 100).toFixed(2);
    const discount = +(((added.total_discount || 0) / 100 / lineQuantity) * qty).toFixed(2);
    return { ...item, price, discount, quantity: qty };
  };

  document.addEventListener('click', (event) => {
    const opener = event.target.closest?.('[data-qs-open]');
    if (opener) {
      event.preventDefault();
      open(opener);
      return;
    }
    const qs = modal();
    if (!qs || qs.hidden) return;
    if (event.target.closest('[data-qs-close]')) {
      close();
      return;
    }
    const prev = event.target.closest('[data-qs-prev]');
    if (prev) {
      moveGallery(state.slide - 1);
      return;
    }
    const next = event.target.closest('[data-qs-next]');
    if (next) {
      moveGallery(state.slide + 1);
      return;
    }
    const value = event.target.closest('[data-qs-value]');
    if (value) {
      const optIndex = Number(value.dataset.qsOpt);
      state.selected[optIndex] = value.dataset.qsValue;
      if (value.classList.contains('mt-qs__swatch')) {
        resolveColorFallback();
        const name = panel().querySelector('[data-qs-color-name]');
        if (name) name.textContent = value.dataset.qsValue;
        const matched = syncGallery();
        const view = gallery();
        if (matched && view) {
          view.scrollTo({ left: 0, behavior: reducedMq.matches ? 'auto' : 'smooth' });
        } else if (!matched) {
          const variantMatch = state.variants.find(
            (variant) => variant.options[optIndex] === value.dataset.qsValue && variant.media
          );
          if (variantMatch) {
            const items = slides();
            const index = items.findIndex((slide) => slide.dataset.media === String(variantMatch.media));
            if (index !== -1) moveGallery(index);
          }
        }
        syncArrows();
      }
      syncSelection();
      return;
    }
    const add = event.target.closest('[data-qs-add]');
    if (add) {
      const item = qsCurrentItem();
      const card = state.card;
      const currency = card?.closest('[data-currency]')?.dataset.currency;
      window.mtAddToCart(add, 1, close).then((added) => {
        // Lets the opening card react to its own add (PDP Complete the Look ✓).
        if (added && card?.isConnected) {
          card.dispatchEvent(new CustomEvent('mt:qs-added', { bubbles: true, detail: { added } }));
        }
        if (!item || !added) return;
        const finalItem = window.mtPricedAddItem(item, added, 1);
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({ event_parameters: null });
        window.dataLayer.push({
          event: 'ga4Event',
          event_name: 'add_to_cart',
          event_parameters: {
            button_name: 'Add to Cart',
            currency,
            value: finalItem.price,
            item_list_id: finalItem.item_list_id,
            item_list_name: finalItem.item_list_name,
            items: [finalItem],
          },
        });
      });
      return;
    }
    const details = event.target.closest('.mt-qs__details');
    if (details) {
      const item = qsCurrentItem();
      if (item) {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({ event_parameters: null });
        window.dataLayer.push({
          event: 'ga4Event',
          event_name: 'select_item',
          event_parameters: {
            item_list_id: item.item_list_id,
            item_list_name: item.item_list_name,
            currency: state.card?.closest('[data-currency]')?.dataset.currency,
            button_name: 'See Details',
            items: [item],
          },
        });
      }
    }
  });

  document.addEventListener('keydown', (event) => {
    const qs = modal();
    if (event.key === 'Escape' && opening) {
      openSeq += 1;
      opening = false;
      return;
    }
    if (!qs || qs.hidden) return;
    if (event.key === 'Escape') {
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    window.mtFocusTrap(event, qs);
  });

  window.addEventListener('resize', () => {
    const qs = modal();
    if (qs && !qs.hidden) moveGallery(state.slide);
  });

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    clearTimeout(closeTimer);
    openSeq += 1;
    opening = false;
    const qs = modal();
    if (!qs) return;
    qs.classList.remove('mt-qs--open');
    qs.hidden = true;
    qs.querySelector('[data-qs-box]').replaceChildren();
    document.documentElement.classList.remove('mt-qs-lock');
    state.trigger = null;
  });
}
