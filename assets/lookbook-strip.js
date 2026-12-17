if (!window.mtLookbookStripInit) {
  window.mtLookbookStripInit = true;

  // GA4 — view_item_list, same pattern as the other product-list modules. The labels open quick
  // shop (no product page link), so select_item / view_item / add_to_cart come from quick-shop.js.
  const trackedIds = new WeakMap();
  const pendingItems = new WeakMap();
  const batchTimers = new WeakMap();
  const BATCH_DELAY = 300;

  const buildItem = (item) => ({
    item_id: item.dataset.itemId,
    item_name: item.dataset.itemName,
    discount: +item.dataset.itemDiscount || 0,
    index: +item.dataset.itemIndex,
    item_list_id: item.dataset.itemListId,
    item_list_name: item.dataset.itemListName,
    ...(item.dataset.itemCategory ? { item_category: item.dataset.itemCategory } : {}),
    ...(item.dataset.itemVariant ? { item_variant: item.dataset.itemVariant } : {}),
    item_brand: item.dataset.itemBrand,
    price: +item.dataset.itemPrice,
    quantity: 1,
  });

  const flushImpressions = (section) => {
    const items = pendingItems.get(section) || [];
    pendingItems.set(section, []);
    const tracked = trackedIds.get(section);
    const fresh = items.filter((item) => !tracked.has(item.dataset.itemId));
    if (!fresh.length) return;
    fresh.forEach((item) => tracked.add(item.dataset.itemId));
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event_parameters: null });
    window.dataLayer.push({
      event: 'ga4Event',
      event_name: 'view_item_list',
      event_parameters: {
        item_list_id: fresh[0].dataset.itemListId,
        item_list_name: fresh[0].dataset.itemListName,
        currency: section.dataset.currency,
        items: fresh.map(buildItem),
      },
    });
  };

  const impressionObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        impressionObserver.unobserve(entry.target);
        const section = entry.target.closest('.mt-lbs');
        if (!section) return;
        if (!trackedIds.has(section)) trackedIds.set(section, new Set());
        if (!pendingItems.has(section)) pendingItems.set(section, []);
        pendingItems.get(section).push(entry.target);
        clearTimeout(batchTimers.get(section));
        batchTimers.set(section, setTimeout(() => flushImpressions(section), BATCH_DELAY));
      });
    },
    { threshold: 0.5 }
  );

  const observe = (root) =>
    root.querySelectorAll('.mt-lbs__item[data-item-id]').forEach((item) => impressionObserver.observe(item));

  observe(document);
  document.addEventListener('shopify:section:load', (event) => observe(event.target));
}
