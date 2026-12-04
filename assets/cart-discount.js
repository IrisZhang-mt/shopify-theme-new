// Discount code field (snippets/cart-discount.liquid) in the cart drawer and on /cart.
// One code at a time: applying sets the cart's codes to just this one (a new code replaces
// the current one); a code that doesn't take effect is taken back off and the previous one
// restored, so a typo never costs the customer their code. The code stays on the cart, so
// checkout opens with it applied. Every code on the store is exclusive with the automatic
// offers (gift Buy X Get Y, tiered discounts) — cart.js drops the auto gift while a code is on
// (cart-lines.liquid `code` flag) and puts it back once the code is removed.
//
// Why a code didn't apply comes from the Storefront API (tokenless, same cart as /cart.js):
// cartDiscountCodesUpdate returns warnings per reason. If that call is refused, the Ajax
// cart API applies the code instead and the message falls back to "Enter a valid code".
if (!window.mtCartDiscountInit) {
  window.mtCartDiscountInit = true;

  const STOREFRONT_API = '/api/2025-10/graphql.json';
  const NOTE_KEY = 'mt-cart-discount-note';
  const root = () => window.Shopify?.routes?.root || '/';

  // Warning codes (Storefront CartWarningCode) → message key; anything else → error_other.
  const WARNING_MESSAGES = {
    DISCOUNT_NOT_FOUND: 'error_invalid',
    DISCOUNT_USAGE_LIMIT_REACHED: 'error_invalid',
    DISCOUNT_CUSTOMER_USAGE_LIMIT_REACHED: 'error_invalid',
    DISCOUNT_CURRENTLY_INACTIVE: 'error_invalid',
    DISCOUNT_PURCHASE_NOT_IN_RANGE: 'error_unavailable',
    DISCOUNT_QUANTITY_NOT_IN_RANGE: 'error_unavailable',
    DISCOUNT_CUSTOMER_NOT_ELIGIBLE: 'error_unavailable',
    DISCOUNT_ELIGIBLE_CUSTOMER_MISSING: 'error_unavailable',
    DISCOUNT_NO_ENTITLED_LINE_ITEMS: 'error_no_items',
  };
  // Shipping codes can't take effect before checkout has a shipping line — keep them on.
  const SHIPPING_WARNING = 'DISCOUNT_NO_ENTITLED_SHIPPING_LINES';

  const sameCode = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

  const strings = (module) => {
    try {
      return JSON.parse(module.querySelector('[data-discount-i18n]').textContent);
    } catch {
      return {};
    }
  };
  const fill = (text, code) => String(text || '').replace('__CODE__', code);

  // Conflict note: what the code replaced, worked out when it was applied (afterwards the cart
  // no longer shows the gift / automatic discounts it pushed out). Per tab, per code.
  const readNote = () => {
    try {
      return JSON.parse(sessionStorage.getItem(NOTE_KEY)) || null;
    } catch {
      return null;
    }
  };
  const writeNote = (note) => {
    try {
      if (note) sessionStorage.setItem(NOTE_KEY, JSON.stringify(note));
      else sessionStorage.removeItem(NOTE_KEY);
    } catch {}
  };

  const getCart = async () => (await fetch(`${root()}cart.js`)).json();

  const setCodesAjax = async (codes) => {
    const res = await fetch(`${root()}cart/update.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ discount: codes.join(',') }),
    });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  };

  // → { applicable, warning } for `code`; throws when the Storefront API refuses the call.
  const setCodesStorefront = async (token, codes, code) => {
    const res = await fetch(STOREFRONT_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query:
          'mutation($id:ID!,$codes:[String!]!){cartDiscountCodesUpdate(cartId:$id,discountCodes:$codes){cart{discountCodes{code applicable}} userErrors{message} warnings{code}}}',
        variables: { id: `gid://shopify/Cart/${token}`, codes },
      }),
    });
    const json = await res.json();
    const payload = json?.data?.cartDiscountCodesUpdate;
    if (!res.ok || json.errors || !payload?.cart || payload.userErrors?.length) throw new Error('storefront');
    const entry = payload.cart.discountCodes.find((c) => sameCode(c.code, code));
    const warning = (payload.warnings || []).map((w) => w.code).find((c) => /^DISCOUNT_/.test(c));
    return { applicable: !!entry?.applicable, warning };
  };

  // Automatic discounts (tiered etc.) on bought items — the gift's Buy X Get Y sits on the
  // auto gift line and tags qualifying lines with a 0 allocation, so neither counts here.
  // /cart.js leaves `type` empty for automatic discounts (only codes say "discount_code").
  const hasAutomatic = (cart) =>
    // (an offer not reached yet is still listed, at 0)
    cart.cart_level_discount_applications.some((a) => a.type !== 'discount_code' && a.total_allocated_amount > 0) ||
    cart.items.some(
      (item) =>
        !item.properties?._auto_gift &&
        item.line_level_discount_allocations.some((a) => a.amount > 0 && a.discount_application.type !== 'discount_code')
    );

  // The auto gift is in the cart for free (its Buy X Get Y is taking effect).
  const hasFreeGift = (cart) => cart.items.some((item) => item.properties?._auto_gift && item.final_line_price === 0);

  // A discount code takes money off the items (matches cart-lines.liquid `code`).
  const hasCodeOnItems = (cart) =>
    cart.cart_level_discount_applications.some((a) => a.type === 'discount_code') ||
    cart.items.some((item) => item.line_level_discount_allocations.some((a) => a.discount_application.type === 'discount_code'));

  // The gift offer would have given (or gave) a gift — read from the rendered gift state.
  const giftEligible = (module) => {
    const scope = module.closest('[data-cart-root]') || document;
    try {
      const state = JSON.parse(scope.querySelector('[data-cart-gift]').textContent);
      return (state.auto || []).length > 0 || (state.tiers || []).some((tier) => state.qty >= tier.qty);
    } catch {
      return false;
    }
  };

  const modules = () => [...document.querySelectorAll('[data-discount]')];

  const showLoading = (module, text) => {
    const loading = module.closest('[data-cart-root]')?.querySelector('[data-checkout-loading]');
    if (!loading) return () => {};
    const label = loading.querySelector('.mt-checkout-loading__text');
    const original = label?.textContent;
    if (label) label.textContent = text;
    loading.removeAttribute('hidden');
    return () => {
      loading.setAttribute('hidden', '');
      if (label) label.textContent = original;
    };
  };

  let lastCart = null;

  const buildTag = (t, entry) => {
    const li = document.createElement('li');
    li.className = 'mt-discount__code';
    li.dataset.discountCode = entry.code;
    li.dataset.applicable = String(!!entry.applicable);
    const icon = document.createElement('span');
    icon.className = 'mt-discount__tag';
    icon.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'mt-discount__code-text';
    text.textContent = entry.code;
    const button = document.createElement('button');
    button.className = 'mt-discount__remove';
    button.type = 'button';
    button.dataset.discountRemove = entry.code;
    button.setAttribute('aria-label', fill(t.remove, entry.code));
    li.append(icon, text, button);
    return li;
  };

  // Redraw the cart's code tags and the conflict note (the cart re-renders the field on every change).
  const render = (cart = lastCart) => {
    if (cart) lastCart = cart;
    const codes = lastCart?.discount_codes || [];
    const note = readNote();
    modules().forEach((module) => {
      const t = strings(module);
      const list = module.querySelector('[data-discount-codes]');
      if (list) {
        list.replaceChildren(...codes.map((entry) => buildTag(t, entry)));
        list.hidden = !codes.length;
      }
      const box = module.querySelector('[data-discount-note]');
      if (!box) return;
      const tag = note && codes.find((entry) => sameCode(entry.code, note.code));
      let key = null;
      if (tag && (tag.applicable || note.shipping)) {
        if (note.shipping) key = 'shipping';
        else if (note.gift && note.other) key = 'conflict_both';
        else if (note.gift) key = 'conflict_gift';
        else if (note.other) key = 'conflict_other';
      }
      box.hidden = !key;
      if (key) box.querySelector('[data-discount-note-text]').textContent = `${t.note_prefix} ${t[key]}`;
      // A code on the cart that doesn't take effect any more (cart changed, or it came in
      // through a /discount/ link) — say so, unless it's a shipping code waiting for checkout.
      const idle = codes.find((entry) => !entry.applicable && !(note?.shipping && sameCode(entry.code, note.code)));
      const error = module.querySelector('[data-discount-error]');
      if (error && !module.classList.contains('mt-discount--error')) {
        // Lost to the free gift / an automatic offer the cart now reaches (Shopify keeps
        // whichever saves more) — same wording as when the code is applied against it.
        let idleKey = 'error_unavailable';
        if (idle && lastCart && hasFreeGift(lastCart)) idleKey = 'beaten_gift';
        else if (idle && lastCart && hasAutomatic(lastCart)) idleKey = 'beaten_other';
        error.textContent = idle ? fill(t[idleKey], idle.code) : '';
        error.hidden = !idle;
      }
    });
  };

  const setError = (module, message, value) => {
    const error = module.querySelector('[data-discount-error]');
    const input = module.querySelector('[data-discount-input]');
    module.classList.toggle('mt-discount--error', !!message);
    if (error) {
      error.textContent = message || '';
      error.hidden = !message;
    }
    if (input && value !== undefined) {
      input.value = value;
      module.querySelector('[data-discount-apply]').disabled = !value.trim();
    }
    if (input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
  };

  // The module the customer used, found again after the cart re-rendered it.
  const sameModule = (module) => {
    const id = module.querySelector('[data-discount-error]')?.id;
    return (id && document.getElementById(id)?.closest('[data-discount]')) || null;
  };

  let pending = false;

  const apply = async (module, code) => {
    if (pending || !window.mtCartMutate) return;
    pending = true;
    const t = strings(module);
    const hideLoading = showLoading(module, fill(t.applying, code));
    const gift = giftEligible(module);
    let outcome = null;
    const status = await window.mtCartMutate(async () => {
      const before = await getCart();
      const previous = before.discount_codes.filter((c) => c.applicable && !sameCode(c.code, code)).map((c) => c.code);
      let result;
      try {
        result = await setCodesStorefront(before.token, [code], code);
      } catch {
        const cart = await setCodesAjax([code]);
        const entry = cart.discount_codes.find((c) => sameCode(c.code, code));
        result = { applicable: !!entry?.applicable, warning: null };
      }
      if (result.applicable) {
        const after = await getCart();
        // Nothing allocated to the items = a shipping code; it takes effect at checkout and
        // leaves the gift / automatic discounts alone.
        outcome = hasCodeOnItems(after)
          ? { ok: true, note: { code, gift, other: hasAutomatic(before) && !hasAutomatic(after) } }
          : { ok: true, note: { code, shipping: true } };
      } else if (result.warning === SHIPPING_WARNING) {
        outcome = { ok: true, note: { code, shipping: true } };
      } else {
        // Didn't take effect: take it off again, put back what was there.
        await setCodesAjax(previous);
        // Shopify keeps whichever saves more when a code and an automatic offer can't combine,
        // so a valid code loses to a bigger free gift / tiered discount — say that, not "invalid".
        // A specific warning (not found, below minimum…) still wins.
        let key = WARNING_MESSAGES[result.warning];
        if (!key && hasFreeGift(before)) key = 'beaten_gift';
        if (!key && hasAutomatic(before)) key = 'beaten_other';
        if (!key) key = result.warning ? 'error_other' : 'error_invalid';
        outcome = { ok: false, message: fill(t[key], code) };
      }
      return { status: 200 };
    });
    hideLoading();
    pending = false;
    if (status === null) return;
    const fresh = sameModule(module);
    if (!outcome) {
      if (fresh) setError(fresh, t.error_other, code);
      return;
    }
    if (outcome.ok) {
      writeNote(outcome.note);
      if (fresh) setError(fresh, '', '');
      render();
    } else if (fresh) {
      render();
      setError(fresh, outcome.message, code);
      fresh.querySelector('[data-discount-input]')?.focus({ preventScroll: true });
    }
  };

  const remove = async (module, code) => {
    if (pending || !window.mtCartMutate) return;
    pending = true;
    const t = strings(module);
    const hideLoading = showLoading(module, fill(t.removing, code));
    await window.mtCartMutate(async () => {
      const cart = await getCart();
      await setCodesAjax(cart.discount_codes.filter((c) => !sameCode(c.code, code)).map((c) => c.code));
      return { status: 200 };
    });
    const note = readNote();
    if (note && sameCode(note.code, code)) writeNote(null);
    hideLoading();
    pending = false;
    render();
  };

  document.addEventListener('input', (event) => {
    const input = event.target.closest?.('[data-discount-input]');
    if (!input) return;
    const module = input.closest('[data-discount]');
    module.querySelector('[data-discount-apply]').disabled = !input.value.trim();
    if (module.classList.contains('mt-discount--error')) setError(module, '');
  });

  document.addEventListener('submit', (event) => {
    const form = event.target.closest?.('[data-discount-form]');
    if (!form) return;
    event.preventDefault();
    const module = form.closest('[data-discount]');
    const code = form.querySelector('[data-discount-input]').value.trim();
    if (code) apply(module, code);
  });

  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('[data-discount-remove]');
    if (!button) return;
    remove(button.closest('[data-discount]'), button.dataset.discountRemove);
  });

  document.addEventListener('mt:cart-refreshed', (event) => render(event.detail?.cart || undefined));
  getCart().then(render, () => {});
}
