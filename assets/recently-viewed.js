// Recently viewed (loaded by sections/main-product.liquid): records the product being viewed and
// reports it to the backend once the shopper is logged in. The list itself is shown on the
// customer account Orders page (separate repo: moodytiger-account-pos).
// - Nothing is stored or sent unless the shopper allows preferences processing.
// - Records viewed while logged out (owner: null) go to whoever logs in next; records that belong
//   to another customer are never sent.
// - Reported records are removed from this browser, so history cleared in the account page
//   doesn't come back. Failed ones stay and are retried on the next product page.
if (!window.mtRecentlyViewedInit) {
  window.mtRecentlyViewedInit = true;

  const KEY = 'mt:recently-viewed';
  const MAX_RECORDS = 20;
  const MAX_BATCH = 12; // the backend keeps at most 12 per request
  const CODE_OK = 0;
  const CODE_INVALID = 40001; // retrying can't help, drop the batch

  const { productId, customerId, reportUrl } = document.querySelector('[data-recently-viewed]').dataset;
  const owner = customerId || null;
  let done = false;

  const loadRecords = () => {
    try {
      const records = JSON.parse(localStorage.getItem(KEY));
      return Array.isArray(records) ? records : [];
    } catch {
      return [];
    }
  };

  const saveRecords = (records) => {
    try {
      if (records.length) localStorage.setItem(KEY, JSON.stringify(records));
      else localStorage.removeItem(KEY);
    } catch {
      // localStorage unavailable (private mode / quota) — skip, browsing must not be affected
    }
  };

  const isMine = (record) => record.owner === null || record.owner === owner;

  const recordView = () => {
    const others = loadRecords().filter((record) => !(record.productId === productId && isMine(record)));
    // newest first
    saveRecords([{ productId, viewedAt: new Date().toISOString(), owner }, ...others].slice(0, MAX_RECORDS));
  };

  const report = async () => {
    const batch = loadRecords().filter(isMine).slice(0, MAX_BATCH);
    if (!batch.length) return;
    let code;
    try {
      const response = await fetch(reportUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: batch.map(({ productId, viewedAt }) => ({ productId, viewedAt })) }),
        keepalive: true,
      });
      ({ code } = await response.json());
    } catch {
      return;
    }
    if (code !== CODE_OK && code !== CODE_INVALID) return;
    // viewedAt is part of the key: a product viewed again meanwhile (another tab) is kept
    const keyOf = (record) => `${record.owner}|${record.productId}|${record.viewedAt}`;
    const sent = new Set(batch.map(keyOf));
    saveRecords(loadRecords().filter((record) => !sent.has(keyOf(record))));
  };

  const run = () => {
    if (!window.Shopify.customerPrivacy.preferencesProcessingAllowed()) {
      saveRecords([]);
      return;
    }
    if (done) return;
    done = true;
    recordView();
    if (owner) report();
  };

  if (!window.Shopify?.designMode) {
    window.Shopify?.loadFeatures?.([{ name: 'consent-tracking-api', version: '0.1' }], (error) => {
      if (error || !window.Shopify.customerPrivacy) return;
      run();
      // the shopper may answer or change the cookie banner while on this page
      document.addEventListener('visitorConsentCollected', run);
    });
  }
}
