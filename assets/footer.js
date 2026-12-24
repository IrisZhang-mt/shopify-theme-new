if (!window.mtFooterInit) {
  window.mtFooterInit = true;

  // Menu links, mobile group toggles, social icons and legal links all carry data-fnav1
  // (+ data-fnav2 for second-level items) → bottom_navigation.
  document.addEventListener('click', (event) => {
    const nav = event.target.closest('[data-fnav1]');
    if (!nav) return;
    const params = { first_navigation: nav.dataset.fnav1 };
    if (nav.dataset.fnav2) params.second_navigation = nav.dataset.fnav2;
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event_parameters: null });
    window.dataLayer.push({ event: 'ga4Event', event_name: 'bottom_navigation', event_parameters: params });
  });

  // The signup form posts and reloads the page; bring the success / error message into view.
  const msg = document.querySelector('[data-footer-msg]');
  msg?.closest('.mt-footer__signup')?.scrollIntoView({ block: 'center', behavior: 'instant' });
}
