if (!window.mtPlpInit) {
  window.mtPlpInit = true;

  const strings = window.mtStrings || {};

  const desktopMq = window.matchMedia('(min-width: 750px)');
  const pending = new WeakMap();
  const pageCount = new WeakMap();
  const renderedUrl = new WeakMap();
  const RETURN_STATE_KEY = 'mt_plp_return_state';
  const RESTORE_CONCURRENCY = 4;

  // Cards parsed by DOMParser come from an inert document. Re-setting srcset/src once
  // they are in the live grid makes iOS Safari pick up the lazy images; without it a
  // paginated image occasionally never loads.
  const appendCards = (grid, doc) => {
    const cards = [...doc.querySelectorAll('[data-plp-grid] > *')];
    grid.append(...cards);
    cards.forEach((card) =>
      card.querySelectorAll('img').forEach((img) => {
        const srcset = img.getAttribute('srcset');
        const src = img.getAttribute('src');
        if (srcset) img.setAttribute('srcset', srcset);
        if (src) img.setAttribute('src', src);
      })
    );
    return cards;
  };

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

  const flushImpressions = (grid) => {
    const plp = grid.closest('[data-plp]');
    if (!plp) return;
    const cards = pendingCards.get(grid) || [];
    pendingCards.set(grid, []);
    const tracked = trackedIds.get(grid);
    const fresh = cards.filter((card) => !tracked.has(card.dataset.itemId));
    if (!fresh.length) return;
    fresh.forEach((card) => tracked.add(card.dataset.itemId));
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event_parameters: null });
    window.dataLayer.push({
      event: 'ga4Event',
      event_name: 'view_item_list',
      event_parameters: {
        item_list_id: plp.dataset.itemListId,
        item_list_name: plp.dataset.itemListName,
        currency: plp.dataset.currency,
        items: fresh.map(buildItem),
      },
    });
  };

  // Only report a product once it has actually scrolled into view (>=50%
  // visible), batching cards that become visible together within a short
  // window instead of firing everything as soon as the grid renders.
  const impressionObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        impressionObserver.unobserve(entry.target);
        const grid = entry.target.closest('[data-plp-grid]');
        if (!grid) return;
        if (!trackedIds.has(grid)) trackedIds.set(grid, new Set());
        if (!pendingCards.has(grid)) pendingCards.set(grid, []);
        pendingCards.get(grid).push(entry.target);
        clearTimeout(batchTimers.get(grid));
        batchTimers.set(grid, setTimeout(() => flushImpressions(grid), BATCH_DELAY));
      });
    },
    { threshold: 0.5 }
  );

  // Renumber on every call (DOM order, 1-based) rather than trusting the
  // Liquid-rendered index: that index comes from a per-page `forloop` that
  // restarts at 1 on every paginated fetch, so without this, loading page 2
  // would report its cards as index 1-24 again instead of continuing 25-48.
  const observeGrid = (grid) => {
    if (!grid) return;
    grid.querySelectorAll('.mt-card[data-item-id]').forEach((card, i) => {
      card.dataset.itemIndex = i + 1;
      impressionObserver.observe(card);
    });
  };

  const sectionId = (plp) => plp.closest('[id^="shopify-section-"]')?.id.replace('shopify-section-', '') || '';

  const sectionUrl = (plp, url) => {
    const result = new URL(url, window.location.origin);
    const id = sectionId(plp);
    if (id) result.searchParams.set('section_id', id);
    return result;
  };

  const syncToggle = (plp) => {
    const toggle = plp.querySelector('[data-plp-toggle]');
    const aside = plp.querySelector('[data-plp-aside]');
    if (!toggle || !aside) return;
    const open = desktopMq.matches
      ? !aside.classList.contains('mt-plp__aside--hidden')
      : aside.classList.contains('mt-plp__aside--open');
    toggle.textContent = open ? strings.hideFilters : strings.showFilters;
    toggle.setAttribute('aria-expanded', String(open));
  };

  const syncAll = () => document.querySelectorAll('[data-plp]').forEach(syncToggle);

  const resetScroll = () => {
    window.scrollTo(0, 0);
  };

  // Back-to-top shows once the page is scrolled past one screen.
  let topFrame = 0;
  const syncTop = () => {
    const on = window.scrollY > window.innerHeight;
    document.querySelectorAll('[data-plp-top]').forEach((top) => top.classList.toggle('mt-plp__top--on', on));
  };

  const setOverlay = (plp, on) => {
    const aside = plp.querySelector('[data-plp-aside]');
    const wasOpen = aside.classList.contains('mt-plp__aside--open');
    aside.classList.toggle('mt-plp__aside--open', on);
    document.documentElement.classList.toggle('mt-plp-lock', on);
    if (on) {
      aside.setAttribute('role', 'dialog');
      aside.setAttribute('aria-modal', 'true');
      aside.querySelector('[data-plp-close]')?.focus({ preventScroll: true });
    } else {
      aside.removeAttribute('role');
      aside.removeAttribute('aria-modal');
      if (wasOpen) plp.querySelector('[data-plp-toggle]')?.focus({ preventScroll: true });
    }
    syncToggle(plp);
  };

  const queueAlign = () => window.mtAlignTitles();

  const observeMore = () => {
    document.querySelectorAll('[data-plp-more][data-next-url]:not([data-observed])').forEach((el) => {
      el.dataset.observed = '1';
      moreObserver.observe(el);
    });
  };

  // Next-page requests keyed by URL. The "View more" block coming within 600px of
  // the viewport starts the request early; the button click (or a return-state
  // restore) then reuses the same promise instead of fetching again.
  const prefetched = new Map();
  const inflight = new Set();

  const fetchPage = (plp, url) => {
    if (!prefetched.has(url)) {
      const controller = new AbortController();
      inflight.add(controller);
      const request = fetch(sectionUrl(plp, url), { signal: controller.signal })
        .then((res) => {
          if (!res.ok) throw new Error(res.status);
          return res.text();
        })
        .then((html) => new DOMParser().parseFromString(html, 'text/html'))
        .catch(() => {
          prefetched.delete(url);
          return null;
        })
        .finally(() => inflight.delete(controller));
      prefetched.set(url, request);
    }
    return prefetched.get(url);
  };

  // A request still running when the page is left keeps Chrome from putting the
  // PLP in the back/forward cache, which is what makes "back" from a PDP instant.
  const abortPrefetch = () => {
    inflight.forEach((controller) => controller.abort());
  };

  // Appends a fetched page and points the "View more" block at the page after it.
  const applyPage = (plp, more, doc) => {
    const grid = plp.querySelector('[data-plp-grid]');
    if (!grid) return;
    prefetched.delete(more.dataset.nextUrl);
    const cards = appendCards(grid, doc);
    pageCount.set(grid, (pageCount.get(grid) || 1) + 1);
    const nextUrl = doc.querySelector('[data-plp-more]')?.dataset.nextUrl;
    if (nextUrl) {
      more.dataset.nextUrl = nextUrl;
    } else {
      delete more.dataset.nextUrl;
      moreObserver.unobserve(more);
      const button = more.querySelector('[data-plp-more-btn]');
      // Last page: the button goes away, so hand keyboard focus to the first new product.
      if (button && button === document.activeElement) {
        cards[0]?.querySelector('a[href]')?.focus({ preventScroll: true });
      }
      button?.remove();
    }
    const viewing = more.querySelector('[data-plp-viewing]');
    if (viewing) viewing.textContent = viewing.dataset.template.replace('[shown]', grid.children.length);
  };

  const loadMore = async (button) => {
    const more = button.closest('[data-plp-more]');
    const plp = more?.closest('[data-plp]');
    const url = more?.dataset.nextUrl;
    if (!plp || !url || more.dataset.busy) return;
    more.dataset.busy = '1';
    button.setAttribute('aria-busy', 'true');
    const doc = await fetchPage(plp, url);
    delete more.dataset.busy;
    button.removeAttribute('aria-busy');
    if (!doc || !more.isConnected || more.dataset.nextUrl !== url) return;
    applyPage(plp, more, doc);
    queueAlign();
    document.dispatchEvent(new CustomEvent('mt:reveal-scan'));
    observeGrid(plp.querySelector('[data-plp-grid]'));
    // Re-observe so the following page prefetches right away if the block is
    // still within range (a short last batch doesn't push it out of view).
    if (more.dataset.nextUrl) {
      moreObserver.unobserve(more);
      moreObserver.observe(more);
    }
  };

  const refresh = async (plp, url, push) => {
    pending.get(plp)?.abort();
    const controller = new AbortController();
    pending.set(plp, controller);
    renderedUrl.set(plp, new URL(url, window.location.href).href);
    plp.classList.add('mt-plp--loading');
    resetScroll();
    let doc;
    try {
      const res = await fetch(sectionUrl(plp, url), { signal: controller.signal });
      if (!res.ok) throw new Error(res.status);
      doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    } catch {
      // Superseded by a newer refresh: that one owns the state now.
      if (controller.signal.aborted) return;
      plp.classList.remove('mt-plp--loading');
      return false;
    }
    if (pending.get(plp) !== controller) return;
    const next = doc.querySelector('[data-plp]');
    plp.classList.remove('mt-plp--loading');
    if (!next) return;
    const openGroups = new Set(
      [...plp.querySelectorAll('[data-plp-group][open]')].map((group) => group.dataset.plpGroup)
    );
    const active = document.activeElement;
    const focusKey = active?.name ? [active.name, active.value] : null;
    const focusTab = active?.matches?.('[data-plp-tab]') ? tabKey(active) : null;
    const hidden = plp.classList.contains('mt-plp--full');
    const tabStage = plp.querySelector('[data-plp-tabs-stage]');
    const tabScroll = tabStage?.querySelector('[data-plp-tabs]').scrollLeft || 0;
    plp.querySelectorAll('[data-plp-more]').forEach((more) => moreObserver.unobserve(more));
    prefetched.clear();
    plp.innerHTML = next.innerHTML;
    keepTabStage(plp, tabStage, tabScroll, focusTab);
    document.documentElement.classList.remove('mt-plp-lock');
    const freshGrid = plp.querySelector('[data-plp-grid]');
    if (freshGrid) pageCount.set(freshGrid, 1);
    plp.querySelector('[data-plp-aside]').classList.toggle('mt-plp__aside--hidden', hidden);
    syncToggle(plp);
    plp.querySelectorAll('[data-plp-group]').forEach((group) => {
      group.toggleAttribute('open', openGroups.has(group.dataset.plpGroup));
    });
    if (focusKey) {
      const [name, value] = focusKey;
      plp.querySelector(`input[name="${CSS.escape(name)}"][value="${CSS.escape(value)}"]`)?.focus({ preventScroll: true });
    }
    if (push) {
      try {
        history.pushState({ mtPlp: true }, '', url);
      } catch {}
    }
    observeMore();
    queueAlign();
    document.dispatchEvent(new CustomEvent('mt:reveal-scan'));
    observeGrid(plp.querySelector('[data-plp-grid]'));
    resetScroll();
    requestAnimationFrame(resetScroll);
  };

  const apply = (plp) => {
    const params = new URLSearchParams(new FormData(plp.querySelector('[data-plp-filters]')));
    const query = params.toString();
    refresh(plp, plp.dataset.url + (query ? `?${query}` : ''), true);
  };

  // Type tabs (main-collection.liquid): a tab swaps every product type in the applied filters for its own
  // types and keeps the other filters; pressing the active tab clears the product types. The tabs are
  // re-rendered with the grid, so pressed state always follows the URL; it is set here only as instant feedback.
  const TAB_LOCK = 1000;
  const lastTab = new WeakMap();
  // Buttons are replaced on every refresh, so a tab is identified by its label + types, not by the element.
  const tabKey = (tab) => `${tab.dataset.label}\n${tab.dataset.types}`;

  // ---- Tab row (PC: one row, arrows + row-progress): edge flags hide the arrow at either end ----
  const syncTabEdges = (row) => {
    const stage = row.closest('[data-plp-tabs-stage]');
    if (!stage) return;
    const max = row.scrollWidth - row.clientWidth;
    stage.toggleAttribute('data-at-start', row.scrollLeft <= 1);
    stage.toggleAttribute('data-at-end', row.scrollLeft >= max - 1);
  };

  const tabRowResize = new ResizeObserver((entries) => entries.forEach((entry) => syncTabEdges(entry.target)));

  // A pressed tab out of view (a filtered URL opened directly) is scrolled into the row, page untouched.
  const revealPressedTab = (row) => {
    const tab = row.querySelector('[data-plp-tab][aria-pressed="true"]');
    if (!tab) return;
    const rowBox = row.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    if (tabBox.left >= rowBox.left && tabBox.right <= rowBox.right) return;
    row.scrollLeft += tabBox.left - rowBox.left - (rowBox.width - tabBox.width) / 2;
  };

  // Mobile sticky offset for the tab stage (plp.css): the title's height, kept current as it wraps or resizes.
  const titleResize = new ResizeObserver((entries) =>
    entries.forEach((entry) => {
      if (!entry.target.isConnected) return titleResize.unobserve(entry.target);
      entry.target.closest('[data-plp]')?.style.setProperty('--mt-plp-title-h', `${entry.target.offsetHeight}px`);
    })
  );

  const bindTabRows = (root) => {
    root.querySelectorAll('[data-plp] > .mt-plp__title').forEach((title) => titleResize.observe(title));
    root.querySelectorAll('[data-plp-tabs]').forEach((row) => {
      if (row.dataset.plpTabsBound) return;
      row.dataset.plpTabsBound = 'true';
      let frame = 0;
      row.addEventListener(
        'scroll',
        () => {
          if (frame) return;
          frame = requestAnimationFrame(() => {
            frame = 0;
            syncTabEdges(row);
          });
        },
        { passive: true }
      );
      tabRowResize.observe(row);
      revealPressedTab(row);
      syncTabEdges(row);
    });
  };

  // refresh() replaces the whole PLP; the old tab stage is put back with the new buttons in it, so the row keeps
  // its scroll position (the pressed tab stays in view) and its row-progress / edge bindings.
  const keepTabStage = (plp, stage, scroll, focus) => {
    const fresh = plp.querySelector('[data-plp-tabs-stage]');
    if (stage && fresh) {
      const row = stage.querySelector('[data-plp-tabs]');
      row.replaceChildren(...fresh.querySelector('[data-plp-tabs]').children);
      fresh.replaceWith(stage);
      row.scrollLeft = scroll;
      row.dispatchEvent(new Event('scroll'));
    }
    bindTabRows(plp);
    if (focus) {
      [...plp.querySelectorAll('[data-plp-tab]')].find((tab) => tabKey(tab) === focus)?.focus({ preventScroll: true });
    }
  };

  const pressTab = (plp, tab) => {
    const group = tab.closest('[data-plp-tabs]');
    const tabs = [...group.querySelectorAll('[data-plp-tab]')];
    const was = tabs.find((t) => t.getAttribute('aria-pressed') === 'true');
    const on = was !== tab;
    const params = new URLSearchParams(new FormData(plp.querySelector('[data-plp-filters]')));
    params.delete(group.dataset.param);
    // data-types: one product type per line.
    if (on) (tab.dataset.types || '').split('\n').filter(Boolean).forEach((type) => params.append(group.dataset.param, type));
    tabs.forEach((t) => t.setAttribute('aria-pressed', String(on && t === tab)));

    if (on) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event_parameters: null });
      window.dataLayer.push({
        event: 'ga4Event',
        event_name: 'select_filter',
        event_parameters: { filter_type: group.dataset.filterType, filter_content: tab.dataset.label, filter_source: 'tab' },
      });
    }

    const query = params.toString();
    refresh(plp, plp.dataset.url + (query ? `?${query}` : ''), true).then((ok) => {
      if (ok === false) tabs.forEach((t) => t.setAttribute('aria-pressed', String(t === was)));
    });
  };

  const saveReturnState = (plp, card) => {
    const grid = plp.querySelector('[data-plp-grid]');
    const productHref = card.querySelector('.mt-card__link')?.getAttribute('href');
    if (!grid || !productHref) return;
    try {
      sessionStorage.setItem(
        RETURN_STATE_KEY,
        JSON.stringify({
          collectionHref: window.location.pathname + window.location.search,
          pages: pageCount.get(grid) || 1,
          productHref,
          scrollY: window.scrollY,
        })
      );
    } catch {}
    // motion.js sets scrollRestoration to 'manual' (so fresh loads start at the
    // top), and that is what makes iOS put a back-forward-restored PLP at y=0.
    // Hand this history entry back to the browser before leaving so Safari's
    // own restore keeps the position; a full-load return still starts at the
    // top via motion.js and is positioned by restoreReturnState() at boot.
    try {
      history.scrollRestoration = 'auto';
    } catch {}
    watchResume();
  };

  // Fallback for iOS returning to a frozen PLP with no pagehide / pageshow /
  // visibilitychange at all: timers stop while the page is frozen, so a long
  // gap between ticks means it was just resumed. Runs only between a
  // product-card click and the next restore.
  let resumeTimer = 0;
  const watchResume = () => {
    clearInterval(resumeTimer);
    let last = performance.now();
    resumeTimer = setInterval(() => {
      const now = performance.now();
      const gap = now - last;
      last = now;
      // Background tabs get throttled timers too; that isn't a resume.
      if (gap < 1500 || document.visibilityState === 'hidden') return;
      restoreReturnState();
    }, 500);
  };

  const restoreReturnState = async () => {
    // Not gated on performance.getEntriesByType('navigation')[0].type: iOS
    // Safari reports 'reload' instead of 'back_forward' for an actual back
    // navigation, so that check silently discarded a correctly-saved state on
    // every real-device test. The href match below, plus consuming the stored
    // state exactly once, are enough to avoid re-applying it on an unrelated
    // visit to the same filtered URL.
    clearInterval(resumeTimer);
    let raw = null;
    try {
      raw = sessionStorage.getItem(RETURN_STATE_KEY);
    } catch {}
    let state;
    try {
      if (!raw) return;
      state = JSON.parse(raw);
    } catch {
      return;
    }
    try {
      sessionStorage.removeItem(RETURN_STATE_KEY);
    } catch {}
    if (!state || state.collectionHref !== window.location.pathname + window.location.search) return;
    const plp = document.querySelector('[data-plp]');
    const grid = plp?.querySelector('[data-plp-grid]');
    if (!plp || !grid) return;

    // Start from however many pages are already in the grid, not always 1:
    // when this runs from the bfcache pageshow handler, the DOM (and
    // pageCount) already reflect everything loaded before the user left the
    // page, and re-fetching from page 1 would append duplicate cards.
    // Request the missing pages in parallel (each is just the next URL with a
    // different ?page=), at most RESTORE_CONCURRENCY at a time so a long list
    // doesn't fire a burst Shopify may rate-limit. Every page is still fetched;
    // they're appended in order once all are back, and only then is the scroll
    // placed. Goes through fetchPage() so a prefetched page isn't requested twice.
    const more = plp.querySelector('[data-plp-more]');
    const loaded = pageCount.get(grid) || 1;
    if (more?.dataset.nextUrl && state.pages > loaded) {
      const urls = [];
      for (let page = loaded + 1; page <= state.pages; page += 1) {
        const url = new URL(more.dataset.nextUrl, window.location.origin);
        url.searchParams.set('page', page);
        urls.push(page === loaded + 1 ? more.dataset.nextUrl : url.pathname + url.search);
      }
      const docs = new Array(urls.length);
      let cursor = 0;
      const worker = async () => {
        while (cursor < urls.length) {
          const i = cursor;
          cursor += 1;
          docs[i] = await fetchPage(plp, urls[i]);
        }
      };
      await Promise.all(Array.from({ length: Math.min(RESTORE_CONCURRENCY, urls.length) }, worker));
      for (const doc of docs) {
        if (!doc || !more.isConnected || !more.dataset.nextUrl) break;
        applyPage(plp, more, doc);
      }
      urls.forEach((url) => prefetched.delete(url));
    }
    queueAlign();
    document.dispatchEvent(new CustomEvent('mt:reveal-scan'));
    observeGrid(grid);

    const target = [...grid.querySelectorAll('.mt-card[data-item-id]')].find(
      (card) => card.querySelector('.mt-card__link')?.getAttribute('href') === state.productHref
    );
    const place = () => {
      if (target?.isConnected) {
        target.scrollIntoView({ block: 'center' });
      } else if (typeof state.scrollY === 'number') {
        window.scrollTo(0, state.scrollY);
      }
    };
    settleScroll(place);
  };

  // iOS Safari can apply its own scroll position after pageshow / after the
  // initial render (e.g. jumping to the top on a back-forward restore), which
  // silently undoes a single scrollIntoView. Re-apply for the first second,
  // and stop as soon as the user touches the page so we never fight them.
  const settleScroll = (place) => {
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
    };
    const events = ['touchstart', 'wheel', 'keydown'];
    events.forEach((type) => window.addEventListener(type, cancel, { once: true, passive: true }));
    const run = () => {
      if (!cancelled) place();
    };
    run();
    requestAnimationFrame(run);
    [100, 300, 600, 1000].forEach((ms) => setTimeout(run, ms));
    setTimeout(() => {
      events.forEach((type) => window.removeEventListener(type, cancel));
    }, 1100);
  };

  // Prefetch only: nothing is appended until "View more" is clicked.
  const moreObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const more = entry.target;
        if (!entry.isIntersecting || !more.dataset.nextUrl) return;
        fetchPage(more.closest('[data-plp]'), more.dataset.nextUrl);
      });
    },
    { rootMargin: '600px 0px' }
  );

  observeMore();
  syncAll();
  syncTop();
  window.addEventListener(
    'scroll',
    () => {
      cancelAnimationFrame(topFrame);
      topFrame = requestAnimationFrame(syncTop);
    },
    { passive: true }
  );
  document.querySelectorAll('[data-plp]').forEach((plp) => renderedUrl.set(plp, window.location.href));
  document.querySelectorAll('[data-plp-grid]').forEach((grid) => {
    pageCount.set(grid, 1);
    observeGrid(grid);
  });
  restoreReturnState();
  bindTabRows(document);
  document.addEventListener('transitionend', (event) => {
    if (event.propertyName === 'width' && event.target.matches('[data-plp-aside]')) queueAlign();
  });
  desktopMq.addEventListener('change', syncAll);
  document.addEventListener('shopify:section:load', () => {
    observeMore();
    syncAll();
    syncTop();
    bindTabRows(document);
    document.querySelectorAll('[data-plp-grid]').forEach((grid) => {
      pageCount.set(grid, 1);
      observeGrid(grid);
    });
  });

  document.addEventListener('click', (event) => {
    // A double click or quick second tap would press then release the tab: the same tab (by key, since a
    // refresh can swap the button in between) ignores clicks for TAB_LOCK ms after it acts. Other tabs stay live.
    const tab = event.target.closest?.('[data-plp-tab]');
    if (tab) {
      const plp = tab.closest('[data-plp]');
      const key = tabKey(tab);
      const last = lastTab.get(plp);
      if (event.detail > 1 || (last?.key === key && event.timeStamp - last.time < TAB_LOCK)) return;
      lastTab.set(plp, { key, time: event.timeStamp });
      pressTab(plp, tab);
      return;
    }
    const tabArrow = event.target.closest?.('[data-plp-tabs-arrow]');
    if (tabArrow) {
      const row = tabArrow.closest('[data-plp-tabs-stage]').querySelector('[data-plp-tabs]');
      const dir = tabArrow.dataset.plpTabsArrow === 'next' ? 1 : -1;
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: smooth ? 'smooth' : 'auto' });
      return;
    }
    const toggle = event.target.closest?.('[data-plp-toggle]');
    if (toggle) {
      const plp = toggle.closest('[data-plp]');
      if (desktopMq.matches) {
        const hidden = plp.classList.toggle('mt-plp--full');
        plp.querySelector('[data-plp-aside]').classList.toggle('mt-plp__aside--hidden', hidden);
        syncToggle(plp);
      } else {
        setOverlay(plp, true);
      }
      return;
    }
    const moreButton = event.target.closest?.('[data-plp-more-btn]');
    if (moreButton) {
      loadMore(moreButton);
      return;
    }
    const top = event.target.closest?.('[data-plp-top]');
    if (top) {
      window.mtScrollTo(0);
      top.closest('[data-plp]')?.querySelector('[data-plp-heading]')?.focus({ preventScroll: true });
      return;
    }
    const close = event.target.closest?.('[data-plp-close]');
    if (close) {
      setOverlay(close.closest('[data-plp]'), false);
      return;
    }
    const clear = event.target.closest?.('[data-plp-clear]');
    if (clear) {
      const plp = clear.closest('[data-plp]');
      plp.querySelectorAll('[data-plp-filters] input:checked').forEach((input) => {
        input.checked = false;
      });
      setOverlay(plp, false);
      apply(plp);
      return;
    }
    const tile = event.target.closest?.('[data-category-name]');
    if (tile) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event_parameters: null });
      window.dataLayer.push({
        event: 'ga4Event',
        event_name: 'select_category',
        event_parameters: { button_name: tile.dataset.categoryName },
      });
      return;
    }
    if (event.target.closest?.('[data-qs-open]')) return;
    const card = event.target.closest?.('[data-plp-grid] .mt-card[data-item-id]');
    if (card) {
      const plp = card.closest('[data-plp]');
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event_parameters: null });
      window.dataLayer.push({
        event: 'ga4Event',
        event_name: 'select_item',
        event_parameters: {
          item_list_id: card.dataset.itemListId,
          item_list_name: card.dataset.itemListName,
          currency: plp?.dataset.currency,
          button_name: 'Product Card',
          items: [buildItem(card)],
        },
      });
      if (plp) saveReturnState(plp, card);
    }
  });

  document.addEventListener('change', (event) => {
    const input = event.target.closest?.('[data-plp-filters] input');
    if (!input) return;
    if (input.checked) {
      const filterType = input.closest('[data-plp-group]')?.dataset.filterType;
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event_parameters: null });
      window.dataLayer.push({
        event: 'ga4Event',
        event_name: 'select_filter',
        event_parameters: { filter_type: filterType, filter_content: input.dataset.filterContent, filter_source: 'sidebar' },
      });
    }
    if (desktopMq.matches) apply(input.closest('[data-plp]'));
  });

  document.addEventListener('submit', (event) => {
    const form = event.target.closest?.('[data-plp-filters]');
    if (!form) return;
    event.preventDefault();
    const plp = form.closest('[data-plp]');
    setOverlay(plp, false);
    apply(plp);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' && event.key !== 'Tab') return;
    const aside = document.querySelector('.mt-plp__aside--open');
    if (!aside) return;
    if (event.key === 'Escape') {
      setOverlay(aside.closest('[data-plp]'), false);
      return;
    }
    window.mtFocusTrap(event, aside, 'button:not(:disabled), input:not(:disabled), a[href], summary');
  });

  // Covers leaving by any other link too (header, breadcrumbs, quick shop).
  window.addEventListener('pagehide', abortPrefetch);

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    document.querySelectorAll('[data-plp]').forEach((plp) => setOverlay(plp, false));
    // pagehide aborted any prefetch; re-observing re-arms it if "View more" is in range.
    document.querySelectorAll('[data-plp-more][data-next-url]').forEach((more) => {
      moreObserver.unobserve(more);
      moreObserver.observe(more);
    });
    // A bfcache restore (this is what `persisted` means here) resumes the
    // page without re-running any top-level script, so the normal
    // restoreReturnState() call at boot never happens for it — run it here
    // instead, now that the frozen DOM/pageCount are back and queryable.
    restoreReturnState();
  });

  // On iOS Safari, going PLP -> PDP -> back a second time from a page that was
  // itself restored from the bfcache can fire neither pagehide nor pageshow:
  // the page is just hidden, reset to the top, and shown again, so neither
  // the boot nor the pageshow restore runs. Becoming visible again is the only
  // signal left. Safe to call alongside pageshow: the saved state is consumed
  // by whichever runs first, and is only written on a product-card click.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') restoreReturnState();
  });

  // iOS Safari can fire popstate on a back-forward restore of this page even
  // though the URL hasn't changed; re-rendering then would drop the appended
  // pages and scroll to the top, undoing restoreReturnState(). Only refresh
  // when the URL differs from what the grid currently shows (filter back/forward).
  window.addEventListener('popstate', () => {
    const plp = document.querySelector('[data-plp]');
    if (!plp) return;
    if ((renderedUrl.get(plp) || '') === window.location.href) return;
    refresh(plp, window.location.href, false);
  });

  desktopMq.addEventListener('change', () => {
    document.querySelectorAll('[data-plp]').forEach((plp) => setOverlay(plp, false));
  });
}
