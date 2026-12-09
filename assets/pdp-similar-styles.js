// PDP Similar Styles (snippets/pdp-similar-styles.liquid). Rendered server side; the scroll
// indicator is row-progress.js and every card click opens quick shop (quick-shop.js reports
// select_item / view_item / add_to_cart). Only GA4 view_item_list lives here: once per card,
// when >=50% visible, batching cards that show up within 300ms — same as the other lists.
if (!window.mtSimilarStylesInit) {
  window.mtSimilarStylesInit = true;

  const tracked = new Set();
  let pending = [];
  let batchTimer = 0;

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

  const flush = () => {
    const fresh = pending.filter((card) => !tracked.has(card.dataset.itemId));
    pending = [];
    if (!fresh.length) return;
    fresh.forEach((card) => tracked.add(card.dataset.itemId));
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event_parameters: null });
    window.dataLayer.push({
      event: 'ga4Event',
      event_name: 'view_item_list',
      event_parameters: {
        item_list_id: fresh[0].dataset.itemListId,
        item_list_name: fresh[0].dataset.itemListName,
        currency: fresh[0].closest('[data-currency]')?.dataset.currency,
        items: fresh.map(buildItem),
      },
    });
  };

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        pending.push(entry.target);
        clearTimeout(batchTimer);
        batchTimer = setTimeout(flush, 300);
      });
    },
    { threshold: 0.5 }
  );

  // PC arrows: shown only while the row overflows, one card per click, disabled at each end.
  const syncArrows = (module) => {
    const list = module.querySelector('[data-progress-row]');
    const arrows = module.querySelector('[data-sim-arrows]');
    if (!list || !arrows) return;
    const max = list.scrollWidth - list.clientWidth;
    arrows.hidden = max <= 1;
    module.querySelector('[data-sim-prev]').disabled = list.scrollLeft <= 1;
    module.querySelector('[data-sim-next]').disabled = list.scrollLeft >= max - 1;
  };

  const step = (module, dir) => {
    const list = module.querySelector('[data-progress-row]');
    const card = list?.querySelector('[data-sim-card]');
    if (!card) return;
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    list.scrollBy({ left: dir * (card.offsetWidth + gap), behavior: window.mtReducedMq?.matches ? 'auto' : 'smooth' });
  };

  const resize = new ResizeObserver((entries) => {
    entries.forEach((entry) => {
      const module = entry.target.closest('[data-sim]');
      if (module) syncArrows(module);
    });
  });

  const bind = (scope) => {
    scope.querySelectorAll('[data-sim]').forEach((module) => {
      if (module.dataset.simBound) return;
      module.dataset.simBound = 'true';
      module.querySelectorAll('[data-sim-card]').forEach((card) => observer.observe(card));
      const list = module.querySelector('[data-progress-row]');
      if (!list) return;
      list.addEventListener('scroll', () => syncArrows(module), { passive: true });
      resize.observe(list);
      syncArrows(module);
    });
  };

  document.addEventListener('click', (event) => {
    const module = event.target.closest?.('[data-sim]');
    if (!module) return;
    if (event.target.closest('[data-sim-prev]')) step(module, -1);
    else if (event.target.closest('[data-sim-next]')) step(module, 1);
  });

  bind(document);
  document.addEventListener('shopify:section:load', (event) => bind(event.target));
}
