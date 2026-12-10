// Shopify Inbox 聊天按钮：可拖动（松手吸最近的左/右边，垂直停在松手处）+ 可收起（× → 贴边半露标签，点标签恢复）。
// 位置和收起状态存 localStorage。
//
// Inbox 实测结构（2026-12-09，9292 有界面 Chrome，PC 1440 / 移动 390）：
// - 宿主 <shopify-chat>（body 直接子元素，open shadow）position:fixed; inset:0; pointer-events:none; z-index:2147483000
// - 按钮 button[part=activator] 外层 .activator-nudge 绝对定位（左/右 20px、贴底）
// - 首次点开后懒加载 <shopify-agent-runtime exportparts="activator, dialog"> 替换按钮 → 不缓存按钮元素，
//   每次从 composedPath / shadow 里现找；样式只走 shopify-chat::part(...)（见 chat-launcher-drag.css）
// - 聊天打开时按钮 display:none、runtime 带 [open]；PC 面板 section[part=dialog] 贴在按钮侧下角，移动端是底部抽屉
// - 入场动画：@starting-style（opacity/scale）+ launcher-arrival-*（translate/scale/width）
//
// 位置模型：按钮用 position:relative 的 left/top 相对 Inbox 原始位置（home）偏移（为什么不用 transform 见 CSS 注释）。
// - 水平：吸边后用 data-mt-chat-shift（none/left/right）交给 CSS 计算（100cqw - 按钮宽 - 两侧边距），不依赖按钮宽度
// - 垂直：--mt-chat-y（px，≤0 表示往上）
// 存储 { side, home, y, collapsed }；home 是 Inbox 后台配置的原始侧，用于判断是否需要横向位移。
//
// × 角标是 Shadow DOM 外的 fixed 元素，按按钮实际位置摆放：等按钮自身的动画/过渡结束后再量，
// 由 Inbox shadow 内的 DOM 变化（MutationObserver）、拖动/吸边结束、视口变化触发。全程事件驱动，没有轮询。
(() => {
  const KEY = 'mt_chat_launcher_pos';
  const EDGE = 20; // 与 Inbox 按钮默认边距一致（垂直方向的上边距也用它）
  const SIDE_EDGE = 12; // 拖动/吸边时左右的边距，与 CSS 的 --mt-chat-gap 一致
  const THRESHOLD = 5; // 移动超过此距离才算拖动，否则是点击
  const DEFAULT_H = 46; // 按钮还未渲染时用于垂直范围估算的高度
  // × 摆放与 Rewards（Smile）关闭按钮一致（smile-launcher-close.js）：可见圆在按钮外侧、间隔 GAP、顶部与按钮齐平。
  // 按钮吸右时外侧只剩 20px 放不下，镜像到按钮左侧
  const BADGE_INSET = 6; // 可见圆 20px 在 32px 点击区域内的内缩，与 CSS ::before inset 一致
  const BADGE_DOT = 20; // 可见圆直径
  const BADGE_GAP = 2; // 可见圆与按钮的水平间距
  const root = document.documentElement;
  const hideBtn = document.querySelector('[data-chat-hide]');
  const tab = document.querySelector('[data-chat-tab]');
  if (!hideBtn || !tab) return;

  const getHost = () => document.querySelector('shopify-chat');

  // 以 <shopify-chat>（fixed inset:0）的尺寸为准，与 CSS 的 100cqw 一致
  const hostRect = () => {
    const host = getHost();
    const r = host && host.getBoundingClientRect();
    return r && r.width ? r : { width: root.clientWidth, height: window.innerHeight };
  };
  const viewW = () => hostRect().width;
  const viewH = () => hostRect().height;

  const isActivator = (el) =>
    el && el.nodeType === 1 && (el.getAttribute('part') || '').split(/\s+/).includes('activator');

  const findButton = () => {
    const host = getHost();
    const walk = (shadow) => {
      if (!shadow) return null;
      const btn = shadow.querySelector('[part~="activator"]');
      if (btn) return btn;
      for (const el of shadow.querySelectorAll('*')) {
        if (el.shadowRoot) {
          const found = walk(el.shadowRoot);
          if (found) return found;
        }
      }
      return null;
    };
    return host ? walk(host.shadowRoot) : null;
  };

  const isChatOpen = () => {
    const host = getHost();
    if (!host) return false;
    return host.hasAttribute('open') || !!(host.shadowRoot && host.shadowRoot.querySelector('shopify-agent-runtime[open]'));
  };

  // 当前相对原始位置的偏移（CSS 里是 position:relative 的 left/top，computed 值已解析为 px）
  const readOffset = (el) => {
    const cs = getComputedStyle(el);
    return { x: parseFloat(cs.left) || 0, y: parseFloat(cs.top) || 0 };
  };

  const load = () => {
    try {
      const pos = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (pos && /^(left|right)$/.test(pos.side) && /^(left|right)$/.test(pos.home)) return pos;
    } catch (e) {}
    return null;
  };

  const save = (pos) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(pos));
    } catch (e) {}
  };

  // 垂直范围：不低于原始位置（y ≤ 0），顶部留 EDGE
  const clampY = (y, h = DEFAULT_H) => Math.max(Math.min(0, y), 2 * EDGE + h - viewH());

  const apply = (pos) => {
    root.setAttribute('data-mt-chat-side', pos.side);
    root.setAttribute('data-mt-chat-shift', pos.side === pos.home ? 'none' : pos.side);
    root.style.setProperty('--mt-chat-y', `${pos.y}px`);
    root.toggleAttribute('data-mt-chat-collapsed', pos.collapsed === true);
  };

  const reset = () => {
    try {
      localStorage.removeItem(KEY);
    } catch (e) {}
    ['data-mt-chat-side', 'data-mt-chat-shift', 'data-mt-chat-dragging', 'data-mt-chat-snapping', 'data-mt-chat-collapsed'].forEach(
      (a) => root.removeAttribute(a)
    );
    ['--mt-chat-x', '--mt-chat-y'].forEach((p) => root.style.removeProperty(p));
  };

  let saved = load();
  if (saved) {
    saved.y = clampY(Number(saved.y) || 0);
    apply(saved);
  }
  const isCollapsed = () => !!(saved && saved.collapsed);

  let drag = null; // 拖动中的状态（见下方「拖动」）
  let suppressClick = false;
  let snapTimer = 0;

  // ---- × 角标定位 / 状态同步 ----
  let placeToken = 0;
  let colorsCopied = false;

  const placeBadge = () => {
    const token = ++placeToken;
    const btn = findButton();
    if (
      !btn ||
      !root.hasAttribute('data-mt-chat-styled') ||
      drag ||
      isCollapsed() ||
      isChatOpen() ||
      root.hasAttribute('data-mt-chat-snapping') ||
      getComputedStyle(btn).display === 'none'
    ) {
      hideBtn.hidden = true;
      return;
    }
    // 等入场动画 / 恢复时的过渡结束再量位置（无限循环的动画不等）
    const pending = btn
      .getAnimations()
      .filter((a) => !a.effect || a.effect.getTiming().iterations !== Infinity)
      .map((a) => a.finished.catch(() => {}));
    Promise.all(pending).then(() => {
      if (token !== placeToken) return;
      const r = btn.getBoundingClientRect();
      if (!btn.isConnected || !r.width) {
        hideBtn.hidden = true;
        return;
      }
      // 越界校验：后台若改了按钮默认侧，旧的 home 会把按钮推出屏幕 → 清掉记录回到默认位置
      if (saved && (r.left < 0 || r.right > viewW())) {
        reset();
        saved = null;
        hideBtn.hidden = true;
        schedule();
        return;
      }
      if (!colorsCopied) {
        // 贴边标签沿用按钮的配色（Inbox 后台可改颜色）
        const cs = getComputedStyle(btn);
        root.style.setProperty('--mt-chat-tab-bg', cs.backgroundColor);
        root.style.setProperty('--mt-chat-tab-fg', cs.color);
        colorsCopied = true;
      }
      const onRight = r.left + r.width / 2 > viewW() / 2;
      const dotLeft = onRight ? r.left - BADGE_GAP - BADGE_DOT : r.right + BADGE_GAP;
      hideBtn.style.left = `${Math.round(dotLeft - BADGE_INSET)}px`;
      hideBtn.style.top = `${Math.round(r.top - BADGE_INSET)}px`;
      hideBtn.hidden = false;
    });
  };

  // ---- 按钮外观：只留图标（圆形）、图标放大 ----
  // .activator__label / .activator__icon 在 Inbox shadow 内且没有 part，外部 ::part 选不到 → 往 shadowRoot 注入样式。
  // 文字用视觉隐藏而非 display:none：布局效果相同（绝对定位不占网格位），但保留按钮的无障碍名称。
  // 圆形规则照搬 Inbox 自带的「label[hidden] 时变圆」规则（宽 = 高、去左右内边距、居中）。
  const SHADOW_CSS = `
    .activator__label {
      position: absolute !important;
      width: 1px; height: 1px; overflow: hidden;
      clip-path: inset(50%); white-space: nowrap;
    }
    .activator:not(.activator--search, .activator--working) {
      width: var(--private-activator-height);
      padding-inline: 0;
      justify-content: center;
    }
    .activator .activator__icon { width: 28px; height: 28px; color: rgba(0, 0, 0, 0.7); }
  `;
  let shadowSheet = null;
  const styled = new WeakSet();
  const injectStyle = (shadow) => {
    if (!shadow || styled.has(shadow)) return;
    styled.add(shadow);
    try {
      shadowSheet = shadowSheet || new CSSStyleSheet();
      if (!shadowSheet.cssRules.length) shadowSheet.replaceSync(SHADOW_CSS);
      shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, shadowSheet];
    } catch (e) {
      const style = document.createElement('style');
      style.textContent = SHADOW_CSS;
      shadow.appendChild(style);
    }
  };

  let syncFrame = 0;
  const observed = new WeakSet();
  const observer = new MutationObserver(() => schedule());
  const observe = (node, attributeFilter) => {
    if (!node || observed.has(node)) return;
    observed.add(node);
    observer.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter });
  };

  const sync = () => {
    const host = getHost();
    if (!host) return;
    root.setAttribute('data-mt-chat-ready', '');
    observe(host.shadowRoot, ['open', 'hidden']);
    injectStyle(host.shadowRoot);
    if (host.shadowRoot) {
      // 首次点开后出现的 runtime 有自己的 shadow（按钮在里面）
      host.shadowRoot.querySelectorAll('shopify-agent-runtime').forEach((el) => {
        observe(el.shadowRoot, ['open', 'hidden']);
        injectStyle(el.shadowRoot);
      });
    }
    // 按钮所在的 shadow 已注入样式 → 解除 CSS 里的防闪隐藏（打上后不再撤）
    // 按钮若在其他嵌套 shadow 里，也直接往它所在的 shadow 注入，避免永远停在隐藏状态
    const btn = findButton();
    if (btn) {
      const btnRoot = btn.getRootNode();
      if (btnRoot instanceof ShadowRoot) injectStyle(btnRoot);
      if (styled.has(btnRoot)) root.setAttribute('data-mt-chat-styled', '');
    }
    root.toggleAttribute('data-mt-chat-open', isChatOpen());
    placeBadge();
  };

  function schedule() {
    cancelAnimationFrame(syncFrame);
    syncFrame = requestAnimationFrame(sync);
  }

  // <shopify-chat> 由 Inbox 脚本异步插入 body；出现前只监听 body 直接子节点，出现后断开
  const watchHost = () => {
    const host = getHost();
    if (host) {
      new MutationObserver(schedule).observe(host, { attributes: true, attributeFilter: ['open'] });
      schedule();
      return;
    }
    const bodyObserver = new MutationObserver(() => {
      if (!getHost()) return;
      bodyObserver.disconnect();
      watchHost();
    });
    bodyObserver.observe(document.body, { childList: true });
  };
  watchHost();

  // ---- 收起 / 恢复 ----
  hideBtn.addEventListener('click', () => {
    const btn = findButton();
    if (!saved) {
      // 还没拖过：按当前（Inbox 默认）位置记一份，恢复时回到这里
      const r = btn && btn.getBoundingClientRect();
      if (!r || !r.width) return;
      const off = readOffset(btn);
      const vw = viewW();
      saved = {
        side: r.left + r.width / 2 < vw / 2 ? 'left' : 'right',
        home: r.left - off.x + r.width / 2 < vw / 2 ? 'left' : 'right',
        y: Math.round(off.y),
      };
    }
    saved.collapsed = true;
    apply(saved);
    save(saved);
    hideBtn.hidden = true;
    requestAnimationFrame(() => tab.focus({ preventScroll: true }));
  });

  tab.addEventListener('click', () => {
    if (!saved) return;
    saved.collapsed = false;
    apply(saved);
    save(saved);
    schedule();
    requestAnimationFrame(() => {
      const btn = findButton();
      if (btn) btn.focus({ preventScroll: true });
    });
  });

  // ---- 拖动 ----
  const onMove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < THRESHOLD) return;
      drag.moved = true;
      clearTimeout(snapTimer);
      hideBtn.hidden = true;
      root.removeAttribute('data-mt-chat-snapping');
      root.setAttribute('data-mt-chat-dragging', '');
      root.setAttribute('data-mt-chat-shift', 'none'); // 拖动中改用 --mt-chat-x 的像素位移
    }
    e.preventDefault();
    const x = Math.min(Math.max(drag.tx + dx, SIDE_EDGE - drag.homeLeft), viewW() - SIDE_EDGE - drag.w - drag.homeLeft);
    const y = Math.min(Math.max(drag.ty + dy, EDGE - drag.homeTop), viewH() - EDGE - drag.h - drag.homeTop);
    drag.x = x;
    drag.y = y;
    root.style.setProperty('--mt-chat-x', `${x}px`);
    root.style.setProperty('--mt-chat-y', `${y}px`);
  };

  const onEnd = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onEnd);
    window.removeEventListener('pointercancel', onEnd);
    const d = drag;
    drag = null;
    if (!d.moved) return;

    // 拖动结束后浏览器仍会派发一次 click，拦掉，避免顺带打开聊天
    suppressClick = true;
    setTimeout(() => {
      suppressClick = false;
    }, 50);

    const vw = viewW();
    const home = d.homeLeft + d.w / 2 < vw / 2 ? 'left' : 'right';
    const side = d.homeLeft + d.x + d.w / 2 < vw / 2 ? 'left' : 'right';
    saved = { side, home, y: Math.round(clampY(d.y, d.h)), collapsed: false };

    root.setAttribute('data-mt-chat-snapping', '');
    root.removeAttribute('data-mt-chat-dragging');
    root.style.removeProperty('--mt-chat-x');
    apply(saved);
    save(saved);
    snapTimer = setTimeout(() => {
      root.removeAttribute('data-mt-chat-snapping');
      schedule();
    }, 320);
  };

  document.addEventListener('pointerdown', (e) => {
    if (drag || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const btn = e.composedPath().find(isActivator);
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    if (!rect.width) return;
    const t = readOffset(btn);
    drag = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      w: rect.width,
      h: rect.height,
      homeLeft: rect.left - t.x,
      homeTop: rect.top - t.y,
      tx: t.x,
      ty: t.y,
      x: t.x,
      y: t.y,
      moved: false,
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  });

  // 拖动中浏览器可能启动原生拖放（实测 dragstart 后紧跟 pointercancel，拖动被中断），拖动期间一律拦掉
  window.addEventListener(
    'dragstart',
    (e) => {
      if (drag) e.preventDefault();
    },
    true
  );

  window.addEventListener(
    'click',
    (e) => {
      if (!suppressClick || !e.composedPath().some(isActivator)) return;
      suppressClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true
  );

  // ---- 视口变化：垂直位置重新限制在可视范围内，× 重新定位 ----
  let resizeFrame = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (drag) return;
      if (saved) {
        const btn = findButton();
        const h = btn && btn.getBoundingClientRect().height;
        saved.y = clampY(saved.y, h || DEFAULT_H);
        apply(saved);
      }
      placeBadge();
    });
  });
})();
