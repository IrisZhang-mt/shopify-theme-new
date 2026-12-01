if (!window.mtNoticeInit) {
  window.mtNoticeInit = true;

  const reducedMq = window.mtReducedMq || window.matchMedia("(prefers-reduced-motion: reduce)");
  const PREVIEW_PARAM = "notice-preview";
  const LOCK = "mt-notice-lock"; // welcome-spin / motion.js scroll guard wait on any mt-*-lock
  // Other auto popups wait for the notice: <html>.mt-notice-hold is on from the moment it opens
  // until "Delay other popups" seconds after it closes (CSS can hide 3rd-party popups with it),
  // and mt:notice-open / mt:notice-close let our own popups (welcome-spin) restart their timers.
  const HOLD = "mt-notice-hold";
  let holdTimer = 0;
  const FOCUSABLE = "button:not(:disabled), a[href], [tabindex='0']";
  let closeTimer = 0;
  let cssReady = null;

  const root = () => document.querySelector("[data-notice]");
  const storageKey = (el) => `mt-notice-until:${el.dataset.noticeId}`;

  const track = (eventName, parameters) => {
    if (window.Shopify?.designMode) return;
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event_parameters: null });
    window.dataLayer.push({ event: "ga4Event", event_name: eventName, event_parameters: parameters });
  };

  const snoozed = (el) => {
    try {
      return Date.now() < Number(localStorage.getItem(storageKey(el)) || 0);
    } catch {
      return false;
    }
  };

  const snooze = (el) => {
    try {
      const days = Number(el.dataset.days) || 30;
      localStorage.setItem(storageKey(el), String(Date.now() + days * 864e5));
    } catch {
      // storage blocked: it can only re-show on the next arrival from the source
    }
  };

  // "from=hk" → ["from", "hk"]; a bare "from" matches any value.
  const sourceParam = (el) => {
    const [key = "", value = ""] = (el.dataset.param || "").split("=").map((part) => part.trim());
    return { key, value };
  };

  const fromSourceParam = (el, params) => {
    const { key, value } = sourceParam(el);
    if (!key || !params.has(key)) return false;
    return !value || params.get(key) === value;
  };

  const fromSourceHost = (el) => {
    let host = "";
    try {
      host = new URL(document.referrer).hostname.toLowerCase();
    } catch {
      return false;
    }
    return (el.dataset.hosts || "")
      .split(",")
      .map((item) => item.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:].*$/, ""))
      .filter(Boolean)
      .includes(host);
  };

  // Drop our own params from the address bar so shared links don't carry them (keeps #hash,
  // unlike mtStripParams).
  const stripParams = (keys) => {
    const url = new URL(window.location.href);
    if (!keys.some((key) => url.searchParams.has(key))) return;
    keys.forEach((key) => url.searchParams.delete(key));
    try {
      history.replaceState(history.state, "", url);
    } catch {
      // ignore (sandboxed preview frames)
    }
  };

  const loadCss = (el) => {
    if (!cssReady) {
      cssReady = new Promise((resolve) => {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = el.dataset.css;
        link.onload = link.onerror = resolve;
        document.head.appendChild(link);
      });
    }
    return cssReady;
  };

  const render = (el) => {
    if (el.querySelector(".mt-notice__panel")) return;
    const tpl = el.querySelector("[data-notice-tpl]");
    if (tpl) el.appendChild(tpl.content.cloneNode(true));
  };

  const startHold = () => {
    clearTimeout(holdTimer);
    document.documentElement.classList.add(HOLD);
    document.dispatchEvent(new CustomEvent("mt:notice-open"));
  };

  const endHold = (el) => {
    document.dispatchEvent(new CustomEvent("mt:notice-close"));
    clearTimeout(holdTimer);
    holdTimer = setTimeout(
      () => document.documentElement.classList.remove(HOLD),
      (Number(el.dataset.hold) || 0) * 1000,
    );
  };

  const open = async (el, { silent = false } = {}) => {
    if (!el) return;
    clearTimeout(closeTimer);
    // Synchronous (before the CSS await) so popups initialised later in the page still see it.
    if (el.hidden && !window.Shopify?.designMode) startHold();
    await loadCss(el);
    render(el);
    const wasHidden = el.hidden;
    el.hidden = false;
    document.documentElement.classList.add(LOCK);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => el.classList.add("mt-notice--open"));
    });
    if (!wasHidden) return;
    // Focus the panel itself (no outline), not ×: a scripted focus on page load counts as
    // keyboard focus in Chrome and would draw the :focus-visible ring around ×.
    el.querySelector(".mt-notice__panel")?.focus({ preventScroll: true });
    if (!silent) track("notice_popup_view", { notice_name: el.dataset.noticeId });
  };

  // remember = false: editor deselect / bfcache restore, which aren't the visitor's choice.
  const close = (el, { remember = true } = {}) => {
    if (!el || el.hidden) return;
    el.classList.remove("mt-notice--open");
    document.documentElement.classList.remove(LOCK);
    const finish = () => {
      el.hidden = true;
    };
    if (reducedMq.matches) finish();
    else closeTimer = setTimeout(finish, 400);
    if (remember && el.dataset.preview !== "true") snooze(el);
    if (!window.Shopify?.designMode) endHold(el);
  };

  const boot = () => {
    const el = root();
    if (!el || window.Shopify?.designMode) return;
    const params = new URLSearchParams(window.location.search);
    const preview = params.has(PREVIEW_PARAM);
    const viaParam = fromSourceParam(el, params);
    const viaHost = fromSourceHost(el);
    const { key } = sourceParam(el);
    stripParams([PREVIEW_PARAM, ...(viaParam ? [key] : [])]);
    if (preview) {
      el.dataset.preview = "true";
      open(el);
      return;
    }
    if (!(viaParam || viaHost) || snoozed(el)) return;
    open(el);
  };

  boot();

  document.addEventListener("click", (event) => {
    const el = root();
    if (!el || el.hidden) return;
    const closer = event.target.closest?.("[data-notice-close]");
    if (closer && el.contains(closer)) {
      track("notice_popup_close", {
        notice_name: el.dataset.noticeId,
        button_name: closer.classList.contains("mt-notice__close") ? "close" : closer.textContent.trim(),
      });
      close(el);
      return;
    }
    // mailto: (and any other link) — mailto doesn't unload the page, so no delayed navigation
    const link = event.target.closest?.(".mt-notice__body a[href]");
    if (link && el.contains(link)) {
      track("notice_popup_click", { notice_name: el.dataset.noticeId, link_url: link.getAttribute("href") });
    }
  });

  // Only the button and × close it (no Escape / backdrop) — Tab just stays inside.
  document.addEventListener("keydown", (event) => {
    const el = root();
    if (!el || el.hidden || event.key !== "Tab") return;
    // A click on the backdrop drops focus to <body>: pull it back in instead of tabbing out.
    // Focus on the panel itself (just opened) or dropped to <body> (backdrop click): Tab goes to
    // the first control, Shift+Tab to the last, instead of leaving the dialog.
    const panel = el.querySelector(".mt-notice__panel");
    if (!el.contains(document.activeElement) || document.activeElement === panel) {
      event.preventDefault();
      const focusables = [...el.querySelectorAll(FOCUSABLE)].filter((node) => node.offsetParent !== null);
      focusables[event.shiftKey ? focusables.length - 1 : 0]?.focus({ preventScroll: true });
      return;
    }
    window.mtFocusTrap?.(event, el, FOCUSABLE);
  });

  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    const el = root();
    if (!el || el.hidden) return;
    close(el, { remember: false });
  });

  document.addEventListener("shopify:section:select", (event) => {
    const el = event.target.querySelector?.("[data-notice]");
    if (el) open(el, { silent: true });
  });

  document.addEventListener("shopify:block:select", (event) => {
    const el = event.target.closest?.("[data-notice]") || root();
    if (el && el.contains(event.target)) open(el, { silent: true });
  });

  document.addEventListener("shopify:section:deselect", (event) => {
    const el = event.target.querySelector?.("[data-notice]");
    if (el) close(el, { remember: false });
  });

  // Editor re-renders the section on every setting change: reopen so the edit stays visible.
  document.addEventListener("shopify:section:load", (event) => {
    const el = event.target.querySelector?.("[data-notice]");
    if (el && window.Shopify?.designMode) open(el, { silent: true });
  });

  document.addEventListener("shopify:section:unload", (event) => {
    if (event.target.querySelector?.("[data-notice]")) {
      document.documentElement.classList.remove(LOCK);
    }
  });
}
