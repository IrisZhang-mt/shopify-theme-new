if (!window.mtSceneTabsInit) {
  window.mtSceneTabsInit = true;

  const mobileMq = window.matchMedia('(max-width: 749px)');
  const reducedMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Matches .mt-scene__row's opacity transition in scene-tabs.css.
  const FADE = 200;

  const tabsOf = (section) => [...section.querySelectorAll('[data-scene-tab]')];
  const rowOf = (section) => section.querySelector('[data-scene-row]');

  const push = (eventName, params) => {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event_parameters: null });
    window.dataLayer.push({ event: 'ga4Event', event_name: eventName, event_parameters: params });
  };

  // ---- Per-section state: the selected scene and each scene's cards once they have been in the row ----
  const states = new WeakMap();
  const stateOf = (section) => {
    if (!states.has(section)) {
      const selected = section.querySelector('[data-scene-tab][data-selected]');
      const index = selected ? +selected.dataset.sceneTab : 0;
      states.set(section, { index, cards: new Map([[index, [...rowOf(section).children]]]), token: 0 });
    }
    return states.get(section);
  };

  // A scene's cards come out of its <template> the first time it is shown, so their images load only then.
  const cardsFor = (section, index) => {
    const state = stateOf(section);
    if (!state.cards.has(index)) {
      const template = section.querySelector(`template[data-scene-cards="${index}"]`);
      const cards = template ? [...document.importNode(template.content, true).children] : [];
      template?.remove();
      state.cards.set(index, cards);
    }
    return state.cards.get(index);
  };

  const swap = (section, index) => {
    const row = rowOf(section);
    const state = stateOf(section);
    const token = ++state.token;
    const put = () => {
      if (state.token !== token) return;
      row.replaceChildren(...cardsFor(section, index));
      // A new list starts from the left. The scroll event refreshes the edge flags, the progress bar and
      // motion.js's row state, which a content swap alone does not (the row's own size is unchanged).
      row.scrollLeft = 0;
      row.dispatchEvent(new Event('scroll'));
      document.dispatchEvent(new CustomEvent('mt:reveal-scan'));
      observe(section);
      row.removeAttribute('data-swapping');
    };
    if (reducedMq.matches) {
      put();
      return;
    }
    row.setAttribute('data-swapping', '');
    setTimeout(put, FADE);
  };

  // report: true for a shopper's choice (GA4), false for the theme editor.
  const select = (section, index, report) => {
    const state = stateOf(section);
    if (index === state.index) return;
    const tabs = tabsOf(section);
    const tab = tabs[index];
    if (!tab) return;
    state.index = index;
    tabs.forEach((t, i) => {
      t.toggleAttribute('data-selected', i === index);
      t.querySelector('[data-scene-select]')?.setAttribute('aria-pressed', String(i === index));
    });

    // SHOP ALL follows the scene's collection; a scene without one has no button.
    const more = section.querySelector('[data-scene-more]');
    if (more) {
      more.hidden = !tab.dataset.moreUrl;
      if (tab.dataset.moreUrl) more.href = tab.dataset.moreUrl;
    }

    if (report) push('select_filter', { filter_type: 'Scene', filter_content: tab.dataset.label });
    swap(section, index);
  };

  // ---- Mobile: the scene that comes to rest in the middle of the row is selected ----
  const strip = (section) => section.querySelector('[data-scene-tabs]');

  const centredIndex = (section) => {
    const row = strip(section);
    const mid = row.scrollLeft + row.clientWidth / 2;
    let best = 0;
    let bestGap = Infinity;
    tabsOf(section).forEach((tab, i) => {
      const gap = Math.abs(tab.offsetLeft + tab.offsetWidth / 2 - mid);
      if (gap < bestGap) {
        best = i;
        bestGap = gap;
      }
    });
    return best;
  };

  const centre = (section, index, behavior) => {
    const row = strip(section);
    const tab = tabsOf(section)[index];
    if (!row || !tab) return;
    row.scrollTo({ left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2, behavior });
  };

  const bindStrip = (section) => {
    const row = strip(section);
    if (!row || row.dataset.sceneBound) return;
    row.dataset.sceneBound = 'true';
    const settle = () => {
      if (mobileMq.matches) select(section, centredIndex(section), true);
    };
    if ('onscrollend' in window) {
      row.addEventListener('scrollend', settle);
    } else {
      let timer = 0;
      row.addEventListener(
        'scroll',
        () => {
          clearTimeout(timer);
          timer = setTimeout(settle, 150);
        },
        { passive: true }
      );
    }
  };

  // ---- Product row edge flags: no prev arrow at the start, no next arrow at the end (as in product-carousel) ----
  const syncEdges = (row) => {
    const stage = row.closest('[data-row-stage]');
    if (!stage) return;
    const max = row.scrollWidth - row.clientWidth;
    stage.toggleAttribute('data-at-start', row.scrollLeft <= 1);
    stage.toggleAttribute('data-at-end', row.scrollLeft >= max - 1);
  };
  const edgeResize = new ResizeObserver((entries) => entries.forEach((entry) => syncEdges(entry.target)));

  const bindRow = (section) => {
    const row = rowOf(section);
    if (!row || row.dataset.sceneBound) return;
    row.dataset.sceneBound = 'true';
    let frame = 0;
    row.addEventListener(
      'scroll',
      () => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          syncEdges(row);
        });
      },
      { passive: true }
    );
    edgeResize.observe(row);
    syncEdges(row);
  };

  const bind = (root) =>
    root.querySelectorAll('[data-scene]').forEach((section) => {
      bindStrip(section);
      bindRow(section);
    });

  // Mobile: after a tap the page scrolls down so the products start just under the header.
  const scrollToCards = (section) => {
    const stage = section.querySelector('.mt-scene__stage');
    if (!stage) return;
    const header = document.querySelector('.section-header')?.offsetHeight || 0;
    const top = Math.max(0, stage.getBoundingClientRect().top + window.scrollY - header - 16);
    if (window.mtScrollTo) window.mtScrollTo(top);
    else window.scrollTo({ top, behavior: reducedMq.matches ? 'auto' : 'smooth' });
  };

  // Click on a scene: PC selects it; mobile brings it to the middle (selected once the row settles) and
  // scrolls the page to its products. A swipe selects without moving the page.
  document.addEventListener('click', (event) => {
    const hit = event.target.closest?.('[data-scene-select]');
    if (!hit) return;
    const section = hit.closest('[data-scene]');
    const index = +hit.closest('[data-scene-tab]').dataset.sceneTab;
    if (mobileMq.matches) {
      centre(section, index, reducedMq.matches ? 'auto' : 'smooth');
      scrollToCards(section);
    } else {
      select(section, index, true);
    }
  });

  // Back on mobile after a resize: put the selected scene in the middle without re-selecting.
  mobileMq.addEventListener('change', () => {
    if (!mobileMq.matches) return;
    document.querySelectorAll('[data-scene]').forEach((section) => centre(section, stateOf(section).index, 'auto'));
  });

  // ---- GA4: view_item_list / select_item per scene list (same pattern as product-carousel) ----

  const trackedIds = new WeakMap();
  const pendingCards = new WeakMap();
  const batchTimers = new WeakMap();
  const BATCH_DELAY = 300;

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
  });

  // Each scene is its own list, so a product shown under two scenes counts once per scene.
  const keyOf = (card) => `${card.dataset.itemListName}|${card.dataset.itemId}`;

  const flushImpressions = (section) => {
    const cards = pendingCards.get(section) || [];
    pendingCards.set(section, []);
    const tracked = trackedIds.get(section);
    const fresh = cards.filter((card) => card.isConnected && !tracked.has(keyOf(card)));
    if (!fresh.length) return;
    // A fast switch can queue cards of two scenes; one push per list.
    const lists = new Map();
    fresh.forEach((card) => {
      tracked.add(keyOf(card));
      const name = card.dataset.itemListName;
      if (!lists.has(name)) lists.set(name, []);
      lists.get(name).push(card);
    });
    lists.forEach((listCards) =>
      push('view_item_list', {
        item_list_id: listCards[0].dataset.itemListId,
        item_list_name: listCards[0].dataset.itemListName,
        currency: section.dataset.currency,
        items: listCards.map(buildItem),
      })
    );
  };

  // Cards scrolled out of the row's visible part don't intersect, so only cards actually shown count.
  const impressionObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        impressionObserver.unobserve(entry.target);
        const section = entry.target.closest('[data-scene]');
        if (!section) return;
        if (!trackedIds.has(section)) trackedIds.set(section, new Set());
        if (!pendingCards.has(section)) pendingCards.set(section, []);
        pendingCards.get(section).push(entry.target);
        clearTimeout(batchTimers.get(section));
        batchTimers.set(section, setTimeout(() => flushImpressions(section), BATCH_DELAY));
      });
    },
    { threshold: 0.5 }
  );

  const observe = (root) =>
    root.querySelectorAll('[data-scene-row] > .mt-card[data-item-id]').forEach((card) => {
      const section = card.closest('[data-scene]');
      if (trackedIds.get(section)?.has(keyOf(card))) return;
      impressionObserver.observe(card);
    });

  document.addEventListener('click', (event) => {
    if (event.target.closest?.('[data-qs-open]')) return;
    const card = event.target.closest?.('[data-scene-row] > .mt-card[data-item-id]');
    if (!card) return;
    push('select_item', {
      item_list_id: card.dataset.itemListId,
      item_list_name: card.dataset.itemListName,
      currency: card.closest('[data-scene]')?.dataset.currency,
      button_name: 'Product Card',
      items: [buildItem(card)],
    });
  });

  // ---- Theme editor: selecting a scene block shows its products ----
  document.addEventListener('shopify:block:select', (event) => {
    const tab = event.target.closest?.('[data-scene-tab]');
    if (!tab) return;
    const section = tab.closest('[data-scene]');
    const index = +tab.dataset.sceneTab;
    select(section, index, false);
    if (mobileMq.matches) centre(section, index, 'auto');
  });

  bind(document);
  observe(document);
  document.addEventListener('shopify:section:load', (event) => {
    bind(event.target);
    observe(event.target);
  });
}
