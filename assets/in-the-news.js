if (!window.mtNewsInit) {
  window.mtNewsInit = true;

  const desktopMq = window.matchMedia('(min-width: 750px)');
  const reducedMq = window.mtReducedMq || window.matchMedia('(prefers-reduced-motion: reduce)');
  // Same signal motion.js uses to stop its autoplay rows: an open drawer/modal puts mt-*-lock on <html>.
  const LOCK_RE = /\bmt-[a-z]+-lock\b/;
  const PAGE_SIZE = 6;
  const isLocked = () => LOCK_RE.test(document.documentElement.className);

  const setup = (root) => {
    if (root.dataset.newsReady) return;
    const track = root.querySelector('[data-news-track]');
    const win = root.querySelector('[data-news-window]');
    if (!track || !win) return;
    root.dataset.newsReady = 'true';

    const quotes = [...root.querySelectorAll('[data-news-quote]')];
    const logos = [...track.querySelectorAll('[data-news-logo]')];
    const dots = [...root.querySelectorAll('[data-news-dot]')];
    const count = logos.length;
    const interval = (parseFloat(root.dataset.newsInterval) || 5) * 1000;

    let index = 0;
    let timer = 0;
    let onScreen = false;

    // ---- Mobile pager: programmatic scrolls are flagged so they don't count as a user swipe ----
    let autoScroll = false;
    let settleTimer = 0;

    const paintActive = () => {
      quotes.forEach((quote, i) => {
        const active = i === index;
        quote.classList.toggle('is-active', active);
        if (active) quote.removeAttribute('aria-hidden');
        else quote.setAttribute('aria-hidden', 'true');
      });
      logos.forEach((logo, i) => {
        const active = i === index;
        logo.classList.toggle('is-active', active);
        logo.setAttribute('aria-pressed', String(active));
      });
      dots.forEach((dot, i) => dot.classList.toggle('is-active', i === index));
    };

    // ---- Timer ----
    const canPlay = () => count > 1 && onScreen && !document.hidden && !isLocked() && !reducedMq.matches;
    const stop = () => {
      clearTimeout(timer);
      timer = 0;
    };
    // Every (re)start waits a full interval, so a resumed or clicked item always gets its full time.
    const schedule = () => {
      stop();
      if (!canPlay()) return;
      timer = setTimeout(() => {
        timer = 0;
        if (!root.isConnected) return;
        go((index + 1) % count);
      }, interval);
    };

    // ---- Mobile pager (desktop wraps every logo onto rows, so it never scrolls) ----
    const pageOf = (i) => Math.floor(i / PAGE_SIZE);
    const currentPage = () => Math.round(win.scrollLeft / (win.clientWidth || 1));
    const showPage = (page) => {
      if (page === currentPage()) return;
      autoScroll = true;
      win.scrollTo({ left: page * win.clientWidth, behavior: reducedMq.matches ? 'auto' : 'smooth' });
    };
    // A swipe that lands on another page selects that page's first item.
    const settle = () => {
      if (desktopMq.matches) return;
      if (autoScroll) {
        autoScroll = false;
        return;
      }
      const page = currentPage();
      if (page !== pageOf(index)) go(page * PAGE_SIZE, { fromSwipe: true });
      // A tap on a logo has already restarted the countdown; only a swipe that went nowhere needs it.
      else if (!timer) schedule();
    };
    win.addEventListener(
      'scroll',
      () => {
        if (desktopMq.matches) return;
        clearTimeout(settleTimer);
        settleTimer = setTimeout(settle, 120);
      },
      { passive: true }
    );
    win.addEventListener('touchstart', stop, { passive: true });
    win.addEventListener('touchend', () => {
      // A tap or a swipe that snaps back fires no further scroll; restart the countdown either way.
      clearTimeout(settleTimer);
      settleTimer = setTimeout(settle, 400);
    });

    // ---- Switching ----
    function go(next, { fromSwipe = false } = {}) {
      index = next;
      paintActive();
      if (!desktopMq.matches && !fromSwipe) showPage(pageOf(next));
      schedule();
    }

    track.addEventListener('click', (event) => {
      const logo = event.target.closest('[data-news-logo]');
      if (!logo || !track.contains(logo)) return;
      const next = Number(logo.dataset.newsLogo);
      if (next !== index) go(next);
    });

    // Keep the active item's page in view on mobile after a resize or breakpoint change.
    const layout = () => {
      win.scrollLeft = desktopMq.matches ? 0 : pageOf(index) * win.clientWidth;
    };
    let width = 0;
    new ResizeObserver(() => {
      if (Math.abs(root.clientWidth - width) < 1) return;
      width = root.clientWidth;
      layout();
    }).observe(root);
    desktopMq.addEventListener('change', layout);

    // ---- Pausing: off screen, background tab, open drawer/modal, reduced motion ----
    new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      schedule();
    }).observe(root);
    document.addEventListener('visibilitychange', schedule);
    document.addEventListener('mt:lock-change', schedule);
    reducedMq.addEventListener('change', schedule);

    // Theme editor: selecting a block shows its quote.
    document.addEventListener('shopify:block:select', (event) => {
      const i = quotes.indexOf(event.target);
      if (i !== -1 && i !== index) go(i);
    });
  };

  const scan = () => document.querySelectorAll('[data-news]').forEach(setup);
  scan();
  document.addEventListener('shopify:section:load', scan);
}
