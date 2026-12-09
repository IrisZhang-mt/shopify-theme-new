// Christmas spin popup ("shake the tree") — markup in sections/christmas-spin.liquid,
// spec: https://moodytiger.feishu.cn/wiki/UQClwB0qkinLNTkBYwWcpwptnM7 . The API, frequency cap, errors and add-to-cart
// are welcome-spin's (assets/welcome-spin.js); the tree / envelope animation is a port of the
// designer's demo (Miaoda app_17kaatuqj38) with its timings and constants kept as-is.
(() => {
  if (window.mtChristmasSpinInit) return;
  window.mtChristmasSpinInit = true;

  // Test switch: true = open on every page load (no 8s delay, no 3-day check, mt-welcome-spin-shown
  // NOT written). Must stay false in production (turned off for launch 2026-12-09).
  const TEST_ALWAYS_OPEN = false;
  // Shared with welcome-spin on purpose: one 3-day cap across both popups (2026-12-07).
  const STORAGE_KEY = 'mt-welcome-spin-shown';
  const DELAY_MS = 8000;
  const INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;
  const TIMEOUT_MS = 10000;
  const BUSY_RETRIES = 3;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const DESKTOP_MQ = window.matchMedia('(min-width: 1024px)');

  // ======================================================================================
  // Scene: WebGL tree (shader over photo + mask) and a 2D layer for the envelope. Coordinates are
  // the demo's 500×640 left-panel units, drawn at 2× (canvas 1000×1280).
  // ======================================================================================

  const STARS = [
    { id: 'top', C: [249.06, 99.32], Rr: 44.03, P: [249.06, 127.63], hang: 0 },
    { id: 's1', C: [180.93, 246.08], Rr: 29.35, P: [181.97, 268.09], hang: 0 },
    { id: 's2', C: [319.3, 245.03], Rr: 23.06, P: [320.34, 260.75], hang: 0 },
    { id: 's3', C: [70.86, 438.96], Rr: 37.74, P: [70.86, 466.21], hang: 0 },
    { id: 's4', C: [319.82, 431.62], Rr: 29.35, P: [319.82, 412.75], hang: 2 },
    { id: 's5', C: [188.79, 525.96], Rr: 31.45, P: [188.79, 525.96], hang: 0 },
    { id: 's6', C: [447.18, 531.2], Rr: 25.16, P: [447.18, 531.2], hang: 0 },
  ];
  const FALL = 0; // "不挂" scheme: the top star drops into the envelope
  const SEAL = [248.95, 399.8];
  const HINGE = 279.05;
  const ENV_B = 525.8;
  const CARD_OFF = 266.7;
  const EC = 399.1;
  // Sequence timeline (s, from the moment the shake "commits"): envelope in, star drop + fall,
  // flap open, card out, result shown.
  const M = { envIn: 0.95, envDur: 0.6, drop: 1.55, fall: 0.45, flap: 2.3, flapDur: 0.5, card: 2.62, cardDur: 0.7, won: 3.45 };
  // Waiting for the draw API: re-shake every KICK_EVERY s; once the result is in, the sequence
  // starts so the envelope appears LEAD_IN s later (never earlier than the demo's 0.95 s).
  const KICK_EVERY = 0.8;
  const LEAD_IN = 0.2;

  const VS = 'attribute vec2 aPos; varying vec2 vP;\nvoid main(){ vP = vec2((aPos.x*0.5+0.5)*500.0, (0.5-aPos.y*0.5)*640.0); gl_Position = vec4(aPos,0.0,1.0); }';
  const FS = `precision highp float;
varying vec2 vP;
uniform sampler2D uOrig, uBase, uMask;
uniform float uTime, uSpark, uIdle, uDim;
uniform vec2 uC1, uC2, uC3, uC4;
const int N = 7;
uniform vec2 uSC[N]; uniform vec2 uSP[N]; uniform vec2 uSH[N]; uniform vec2 uSO[N];
uniform float uSR[N]; uniform float uSA[N]; uniform float uSG[N]; uniform float uSV[N]; uniform float uSS[N]; uniform float uSB[N];
const vec2 R = vec2(500.0, 640.0);
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  vec2 p = vP; vec2 q = p;
  vec4 m = texture2D(uMask, q / R);
  float w = m.r, tg = m.g;
  float ph = (q.x - 250.0) * 0.016;
  if (tg > 0.82) {
    float amp = uC4.x * cos(ph * 0.7) + uC4.y * sin(ph * 0.7) + uIdle * 0.9 * sin(uTime * 1.1 + q.x * 0.02);
    q.y -= amp * w;
  } else if (tg > 0.1) {
    vec2 c = tg > 0.59 ? uC3 : (tg > 0.35 ? uC2 : uC1);
    float amp = c.x * cos(ph) + c.y * sin(ph) + uIdle * sin(uTime * 1.6 + q.x * 0.045 + tg * 9.0);
    q.x -= amp * pow(w, 1.25);
  }
  vec3 col = texture2D(uBase, q / R).rgb;
  float l = max(col.r, max(col.g, col.b));
  float n = vnoise(q * 0.4);
  col *= 1.0 + uSpark * sin(uTime * 5.5 + n * 22.0) * smoothstep(0.5, 0.72, l) * (1.0 - smoothstep(0.86, 0.98, l));
  col *= uDim;
  vec3 halo = vec3(0.0);
  for (int i = 0; i < N; i++) {
    float s = uSS[i], rr = uSR[i];
    vec2 pp = uSH[i] + (p - uSH[i]) / s;
    vec2 h0 = pp - uSH[i];
    if (uSV[i] > 0.001 && dot(h0, h0) < rr * rr * 2.2) {
      vec2 qs = pp - uSO[i];
      float a = uSA[i]; float ca = cos(a), sa = sin(a);
      vec2 e = qs - uSP[i];
      vec2 q2 = uSP[i] + vec2(ca * e.x + sa * e.y, -sa * e.x + ca * e.y);
      vec2 d2 = q2 - uSC[i];
      float al = texture2D(uMask, q2 / R).b * step(dot(d2, d2), rr * rr) * uSV[i];
      vec3 sc = texture2D(uOrig, q2 / R).rgb * uSB[i];
      col = mix(col, sc, al);
    }
    vec2 hd = p - uSH[i];
    halo += vec3(1.0, 0.88, 0.62) * (0.5 * uSG[i] * exp(-dot(hd, hd) / (1.3 * rr * rr * s * s)));
  }
  gl_FragColor = vec4(clamp(col + halo, 0.0, 1.0), 1.0);
}`;

  const TAU = Math.PI * 2;
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const smooth = (x) => {
    x = clamp01(x);
    return x * x * (3 - 2 * x);
  };
  const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
  const easeIO = (x) => {
    x = clamp01(x);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const easeBackS = (x) => {
    x = clamp01(x);
    const c = 0.9;
    return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
  };
  const env = (t, tau, ramp) => (t <= 0 ? 0 : Math.min(1, t / ramp) * Math.exp(-t / tau));
  // Bead curtain tiers + the light strings: Hz, amplitude px, lag s.
  const TIERS = [
    [2.3, 6.5, 0.04],
    [1.9, 9.8, 0.09],
    [1.5, 13.5, 0.14],
    [1.25, 5.5, 0.08],
  ];
  const SWING = { top: 0.26, s1: 0.26, s2: 0.26, s3: 0.22, s4: 0.39, s5: 0.34, s6: 0.34 };
  const GOLD = '214,170,88';
  const rnd = (i) => {
    const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const MOTE = Array.from({ length: 22 }, (_, i) => ({ x: 8 + rnd(i + 300) * 484, ph: rnd(i + 340), r: 0.6 + rnd(i + 420) * 1.0, sw: rnd(i + 460) * TAU }));
  const EA = [250, 143.3]; // mobile: the envelope shrinks around the card's top-centre

  const loadImage = (src) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => resolve(img));
      img.onerror = reject;
      img.src = src;
    });

  const createScene = ({ treeCanvas, fxCanvas, images, onPhase }) => {
    const fx = fxCanvas.getContext('2d');
    const EI = images; // back, flapOpen, flapClosed, pocket, seal, card, cardText (set per prize)
    let mobile = false;
    let ES = 1;
    let STAR = null;
    let STARG = null;
    let SZ = 0;
    let LS = null;
    let ENVY = null;
    let OFFX = null;
    let draw = null;
    let raf = 0;
    let kicks = []; // shake start times (s)
    let waiting = false;
    let seqStart = -1; // sequence start (s), -1 = not started
    let phase = '';

    const now = () => performance.now() / 1000;
    const seqTime = (t) => (seqStart < 0 ? -1 : t - seqStart);
    const lastKick = () => (kicks.length ? kicks[kicks.length - 1] : -1e9);
    const ex = (x) => EA[0] + (x - EA[0]) * ES;
    const ey = (y) => EA[1] + (y - EA[1]) * ES;

    const dimAt = (ts) => (ts < 0 ? 1 : 1 - 0.22 * smooth((ts - M.envIn) / 0.6));

    // Star swing at absolute time t: every kick adds a decaying swing; the falling star loosens
    // before it drops.
    const starTh = (i, t) => {
      const s = STARS[i];
      let th = 0.022 * Math.sin(t * 0.9 + i * 1.3);
      for (const k of kicks) {
        const tt = t - k - (0.03 + 0.035 * i);
        th += SWING[s.id] * env(tt, 0.8, 0.07) * Math.sin(TAU * (2.6 + 0.13 * i) * tt + 0.6 * i);
      }
      const ts = seqTime(t);
      if (i === FALL && ts > M.drop - 0.45) th += 0.11 * Math.sin(TAU * 6.0 * ts) * smooth((ts - (M.drop - 0.45)) / 0.35);
      return th;
    };

    const state = (t) => {
      const ts = seqTime(t);
      const C = TIERS.map(([f, A, lag]) => {
        let x = 0;
        let y = 0;
        for (const k of kicks) {
          const tt = t - k - lag;
          const E0 = A * env(tt, 1.0, 0.16);
          const a = TAU * f * tt;
          x += E0 * Math.cos(a);
          y += E0 * Math.sin(a);
        }
        return [x, y];
      });
      const idle = 1.1;
      const dim = dimAt(ts);
      const sinceKick = t - lastKick();
      const SA = [];
      const SO = [];
      const SG = [];
      const SH = [];
      const SV = [];
      const SS = [];
      const SB = [];
      STARS.forEach((s, i) => {
        const th = starTh(i, t);
        let ox = 0;
        let vis = 1;
        let g = env(sinceKick, 0.75, 0.05) + 0.1 * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 1.7));
        let br = 1 + 0.3 * g;
        if (s.hang === 2) {
          const ph = (s.C[0] - 250) * 0.016;
          ox += (C[1][0] * Math.cos(ph) + C[1][1] * Math.sin(ph) + idle * Math.sin(t * 1.6 + s.C[0] * 0.045 + 0.47 * 9)) * 0.675;
        }
        if (i === FALL) {
          // From the envelope's entrance the falling star is drawn by the 2D layer (in front of it).
          if (ts >= M.envIn) {
            vis = 0;
            g = 0;
          }
        } else {
          br *= dim;
          g *= dim;
        }
        const dx = s.C[0] - s.P[0];
        const dy = s.C[1] - s.P[1];
        const ca = Math.cos(th);
        const sa = Math.sin(th);
        SA.push(th);
        SO.push(ox, 0);
        SG.push(g);
        SV.push(vis);
        SS.push(1);
        SB.push(br);
        SH.push(s.P[0] + ca * dx - sa * dy + ox, s.P[1] + sa * dx + ca * dy);
      });
      return { C, idle, dim, SA, SO, SG, SH, SV, SS, SB, spark: 0.07 + 0.2 * env(sinceKick, 0.9, 0.05) };
    };

    // ---------- 2D layer ----------

    const glow = (c, x, y, r, a, rgb) => {
      if (a <= 0.002 || r <= 0) return;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rgb},${a})`);
      g.addColorStop(0.35, `rgba(${rgb},${a * 0.45})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g;
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    const spark = (c, x, y, r, a) => {
      glow(c, x, y, r * 4.5, a * 0.35, '255,206,128');
      glow(c, x, y, r * 1.4, a, '255,244,214');
    };
    const ring = (c, x, y, R, a, w) => {
      if (a <= 0.003) return;
      c.strokeStyle = `rgba(${GOLD},${a})`;
      c.lineWidth = w;
      c.beginPath();
      c.arc(x, y, R, 0, TAU);
      c.stroke();
    };
    const img = (c, im, a) => {
      if (!im || a <= 0.003) return;
      c.globalAlpha = a;
      c.drawImage(im, 0, 0, 500, 640);
      c.globalAlpha = 1;
    };
    const offscreen = () => {
      if (!OFFX) {
        const k = document.createElement('canvas');
        k.width = 1000;
        k.height = 1280;
        OFFX = k.getContext('2d');
      }
      OFFX.setTransform(1, 0, 0, 1, 0, 0);
      OFFX.clearRect(0, 0, 1000, 1280);
      OFFX.setTransform(2, 0, 0, 2, 0, 0);
      return OFFX;
    };

    // Cut the top star out of the photo (mask B = star alpha, dark edge suppressed) plus a gold
    // tinted copy it turns into on the way to the seal.
    const makeStar = (orig, mask) => {
      const s = STARS[FALL];
      const cx = s.C[0] * 2;
      const cy = s.C[1] * 2;
      const h = Math.ceil(s.Rr * 2 * 1.2);
      const d = 2 * h;
      const a = document.createElement('canvas');
      a.width = a.height = d;
      const ax = a.getContext('2d', { willReadFrequently: true });
      ax.drawImage(orig, cx - h, cy - h, d, d, 0, 0, d, d);
      const b = document.createElement('canvas');
      b.width = b.height = d;
      const bx = b.getContext('2d', { willReadFrequently: true });
      bx.drawImage(mask, cx - h, cy - h, d, d, 0, 0, d, d);
      const A = ax.getImageData(0, 0, d, d);
      const B = bx.getImageData(0, 0, d, d);
      const rr = s.Rr * 2;
      for (let y = 0; y < d; y++) {
        for (let x = 0; x < d; x++) {
          const k = (y * d + x) * 4;
          const inR = (x - h) ** 2 + (y - h) ** 2 <= rr * rr;
          const lum = Math.max(A.data[k], A.data[k + 1], A.data[k + 2]) / 255;
          A.data[k + 3] = inR ? B.data[k + 2] * smooth((lum - 0.3) / 0.28) : 0;
        }
      }
      ax.putImageData(A, 0, 0);
      STAR = a;
      SZ = d / 2;
      const gc = document.createElement('canvas');
      gc.width = gc.height = d;
      const gx = gc.getContext('2d');
      const G = gx.createImageData(d, d);
      for (let k = 0; k < A.data.length; k += 4) {
        const l = Math.max(A.data[k], A.data[k + 1], A.data[k + 2]) / 255;
        const f = 0.3 + 0.9 * l;
        G.data[k] = Math.min(255, 214 * f);
        G.data[k + 1] = Math.min(255, 170 * f);
        G.data[k + 2] = Math.min(255, 88 * f);
        G.data[k + 3] = A.data[k + 3];
      }
      gx.putImageData(G, 0, 0);
      STARG = gc;
    };

    const drawStar = (c, x, y, th, sc, al, gl, onCard, gk) => {
      if (al <= 0.003 || sc <= 0.003) return;
      if (onCard) glow(c, x, y, 40 * sc + 18 * gl, 0.22 * gl * al, GOLD);
      else {
        c.save();
        if (ENVY != null) {
          // Keep the additive glow off the beige envelope.
          c.beginPath();
          c.rect(0, 0, 500, 640);
          c.rect(ex(48.4), ey(278.2 + ENVY), 422.1 * ES, 323.4 * ES);
          c.clip('evenodd');
        }
        c.globalCompositeOperation = 'lighter';
        glow(c, x, y, 46 * sc + 30 * gl, 0.45 * gl * al, '255,226,160');
        c.restore();
      }
      c.globalCompositeOperation = 'source-over';
      c.save();
      c.translate(x, y);
      c.rotate(th);
      c.scale(sc, sc);
      c.globalAlpha = al;
      c.drawImage(STAR, -SZ / 2, -SZ / 2, SZ, SZ);
      if (gk > 0.003) {
        c.globalAlpha = al * Math.min(1, gk) * 0.85;
        c.drawImage(STARG, -SZ / 2, -SZ / 2, SZ, SZ);
      }
      c.restore();
      c.globalAlpha = 1;
    };

    // Envelope as a whole: rises (PC) or fades in place (mobile), small jolt when the seal lands.
    const envelopeAt = (ts) => {
      const k = (ts - M.envIn) / M.envDur;
      const ui = ts - (M.drop + M.fall);
      const bump = ui > 0 ? 5 * Math.exp(-ui / 0.08) * Math.cos(TAU * 6 * ui) : 0;
      if (mobile) return { on: k > 0, oy: bump, rot: 0, sc: 0.93 + 0.07 * easeOut(clamp01(k)), ap: smooth(clamp01(k)), k };
      return { on: k > 0, oy: 452 * (1 - easeOut(k)) + bump, rot: -0.045 * (1 - easeOut(k)), sc: 1, ap: 1, k };
    };

    const ambient = (c, ts, t, t0) => {
      const k = clamp01((ts - t0) / 0.8);
      if (k <= 0) return;
      c.save();
      c.beginPath();
      c.rect(0, 0, 500, mobile ? 440 : 640);
      c.rect(ex(48.4), ey(278.2), 422.1 * ES, 323.4 * ES);
      c.rect(ex(63.1), ey(120.5), 371.7 * ES, 158.6 * ES);
      c.clip('evenodd'); // motes only outside the envelope and the card
      c.globalCompositeOperation = 'lighter';
      for (const p of MOTE) {
        const P = 6;
        const u = ((t * 0.6 + p.ph * P) % P) / P;
        spark(c, p.x + 8 * Math.sin(t * 0.7 + p.sw), 600 - u * 520, p.r, k * 0.45 * Math.sin(Math.PI * u));
      }
      c.restore();
      c.globalCompositeOperation = 'source-over';
    };

    const drawFx = (t) => {
      let c = fx;
      c.setTransform(2, 0, 0, 2, 0, 0);
      c.clearRect(0, 0, 500, 640);
      const ts = seqTime(t);
      if (!STAR || !LS || ts < 0) return;
      const s0 = STARS[FALL];
      const E = envelopeAt(ts);
      ENVY = E.on ? E.oy : null;
      const imp = M.drop + M.fall;
      const ui = ts - imp;
      if (E.on) {
        const fk = (ts - M.flap) / M.flapDur;
        const sF = Math.cos(Math.PI * easeIO(fk)); // flap: 1 = closed → -1 = fully open
        const ck = (ts - M.card) / M.cardDur;
        const coff = CARD_OFF * (1 - easeBackS(ck));
        if (mobile && E.k < 1.8) glow(c, ex(250), ey(EC - 30), 250 * ES, 0.3 * Math.sin(Math.PI * clamp01(E.k / 1.8)), GOLD);
        const c0 = c;
        const off = E.ap < 0.999; // fading in: draw offscreen first so the card can't show through the pocket
        if (off) c = offscreen();
        c.save();
        c.translate(EA[0], EA[1]);
        c.scale(ES, ES);
        c.translate(-EA[0], -EA[1]);
        c.save();
        c.translate(250, EC + E.oy);
        c.rotate(E.rot);
        c.scale(E.sc, E.sc);
        c.translate(-250, -EC);
        img(c, EI.back, 1);
        if (sF < 0) {
          c.save();
          c.translate(0, HINGE);
          c.scale(1, -sF);
          c.translate(0, -HINGE);
          img(c, EI.flapOpen, 1);
          c.restore();
        }
        const lk = (ts - M.flap - 0.15) / 1.1; // warm light behind the card as the flap opens
        if (lk > 0) glow(c, 250, HINGE - 20 - 60 * easeOut(lk), 170, 0.22 * Math.sin(Math.PI * Math.min(1, lk) * 0.5) * (lk < 1 ? 1 : Math.exp(-(lk - 1) * 5)), '255,238,205');
        c.save();
        c.beginPath();
        c.rect(0, -400, 500, ENV_B + 400);
        c.clip();
        c.translate(0, coff);
        img(c, EI.card, 1);
        img(c, EI.cardText, 1);
        c.restore();
        img(c, EI.pocket, 1);
        if (sF > 0) {
          c.save();
          c.translate(0, HINGE);
          c.scale(1, sF);
          c.translate(0, -HINGE);
          img(c, EI.flapClosed, 1);
          c.restore();
        }
        if (ui > 0) {
          const es = 1 + 0.45 * (1 - easeOut(ui / 0.2));
          c.save();
          c.translate(SEAL[0], SEAL[1]);
          c.scale(es, es);
          c.translate(-SEAL[0], -SEAL[1]);
          img(c, EI.seal, smooth(ui / 0.06));
          c.restore();
        }
        if (ui > 0 && ui < 0.5) {
          const kr = ui / 0.5;
          glow(c, SEAL[0], SEAL[1], 40 + 70 * kr, 0.4 * Math.exp(-ui / 0.1), GOLD);
          ring(c, SEAL[0], SEAL[1], 16 + 90 * easeOut(kr), 0.7 * (1 - smooth(kr)), 0.8 + 2 * (1 - kr));
        }
        c.restore();
        c.restore();
        if (off) {
          c = c0;
          c.save();
          c.setTransform(1, 0, 0, 1, 0, 0);
          c.globalAlpha = E.ap;
          c.drawImage(OFFX.canvas, 0, 0);
          c.restore();
        }
      }
      // The top star: still on the tree (loosening, brighter) → small hop and fall → becomes the seal.
      const u = ts - M.drop;
      const sealY = ey(SEAL[1] + E.oy);
      const HG = ey(HINGE);
      if (ts >= M.envIn && u < 0) {
        const lo = smooth((ts - (M.drop - 0.45)) / 0.35);
        drawStar(c, LS.SH[2 * FALL], LS.SH[2 * FALL + 1], LS.SA[FALL], 1, 1, 0.9 + 0.3 * lo, false, 0);
      }
      if (u >= 0 && ui < 0.14) {
        const th0 = starTh(FALL, seqStart + M.drop);
        const ca = Math.cos(th0);
        const sa = Math.sin(th0);
        const ddx = s0.C[0] - s0.P[0];
        const ddy = s0.C[1] - s0.P[1];
        const x0 = s0.P[0] + ca * ddx - sa * ddy;
        const y0 = s0.P[1] + sa * ddx + ca * ddy;
        const pos = (kk) => [x0 + (ex(SEAL[0]) - x0) * kk, y0 + (sealY - y0) * kk * kk - 26 * kk * (1 - kk)];
        const k = clamp01(u / M.fall);
        const [x, y] = pos(k);
        const th = th0 + 7 * u;
        const sc = ui > 0 ? 1.2 * (1 - easeOut(ui / 0.12)) : 1 + 0.2 * k * k;
        const al = ui > 0 ? 1 - ui / 0.12 : 1;
        if (ui <= 0) {
          c.globalCompositeOperation = 'lighter';
          for (let j = 1; j <= 8; j++) {
            const uu = u - j * 0.018;
            if (uu < 0) break;
            const [xx, yy] = pos(clamp01(uu / M.fall));
            if (yy > HG) break;
            spark(c, xx, yy, 4.5 * (1 - j / 10), 0.3 * (1 - j / 9));
          }
          c.globalCompositeOperation = 'source-over';
        }
        drawStar(c, x, y, th, sc * (1 - (1 - ES) * k), al, 1, y > HG, smooth((y - HG + 12) / (sealY - HG + 12)));
      }
      ambient(c, ts, t, M.card + 0.3);
    };

    // ---------- WebGL tree ----------

    const setupGL = () => {
      const gl =
        treeCanvas.getContext('webgl', { preserveDrawingBuffer: false, antialias: false }) ||
        treeCanvas.getContext('experimental-webgl', { preserveDrawingBuffer: false });
      if (!gl) return null;
      const sh = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      gl.useProgram(pr);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const tex = (im, unit, name) => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.uniform1i(gl.getUniformLocation(pr, name), unit);
      };
      tex(EI.tree, 0, 'uOrig');
      tex(EI.treeBase, 1, 'uBase');
      tex(EI.treeMask, 2, 'uMask');
      const U = {};
      const u = (n) => U[n] || (U[n] = gl.getUniformLocation(pr, n));
      gl.uniform2fv(u('uSC[0]'), STARS.flatMap((s) => s.C));
      gl.uniform2fv(u('uSP[0]'), STARS.flatMap((s) => s.P));
      gl.uniform1fv(u('uSR[0]'), STARS.map((s) => s.Rr));
      gl.viewport(0, 0, 1000, 1280);
      return (s, t) => {
        gl.uniform1f(u('uTime'), t);
        gl.uniform1f(u('uSpark'), s.spark);
        gl.uniform1f(u('uIdle'), s.idle);
        gl.uniform1f(u('uDim'), s.dim);
        gl.uniform2fv(u('uC1'), s.C[0]);
        gl.uniform2fv(u('uC2'), s.C[1]);
        gl.uniform2fv(u('uC3'), s.C[2]);
        gl.uniform2fv(u('uC4'), s.C[3]);
        gl.uniform1fv(u('uSA[0]'), s.SA);
        gl.uniform2fv(u('uSO[0]'), s.SO);
        gl.uniform1fv(u('uSG[0]'), s.SG);
        gl.uniform2fv(u('uSH[0]'), s.SH);
        gl.uniform1fv(u('uSV[0]'), s.SV);
        gl.uniform1fv(u('uSS[0]'), s.SS);
        gl.uniform1fv(u('uSB[0]'), s.SB);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
    };

    makeStar(EI.tree, EI.treeMask);
    let drawTree = null;
    try {
      drawTree = setupGL();
    } catch {
      drawTree = null;
    }
    if (!drawTree) {
      // No WebGL: a still tree; the envelope sequence still plays on the 2D layer.
      const c2 = treeCanvas.getContext('2d');
      if (c2) c2.drawImage(EI.tree, 0, 0, 1000, 1280);
    }

    const setPhase = (next) => {
      if (next === phase) return;
      phase = next;
      onPhase(next);
    };

    const frame = (ms) => {
      raf = requestAnimationFrame(frame);
      const t = ms / 1000;
      if (waiting && t - lastKick() >= KICK_EVERY) kicks.push(t);
      kicks = kicks.filter((k) => t - k < 6);
      LS = state(t);
      if (drawTree) drawTree(LS, t);
      drawFx(t);
      const ts = seqTime(t);
      if (ts >= M.won) setPhase('won');
      else if (ts >= M.envIn - 0.1) setPhase('lift');
    };

    draw = {
      start() {
        if (!raf) raf = requestAnimationFrame(frame);
      },
      stop() {
        cancelAnimationFrame(raf);
        raf = 0;
      },
      setMobile(on) {
        mobile = on;
        ES = on ? 0.86 : 1;
      },
      // Click: start shaking and keep re-shaking until reveal() or settle().
      shake() {
        kicks = [now()];
        waiting = true;
        seqStart = -1;
        phase = '';
      },
      // Draw result is in (and its card text image is loaded): run the envelope sequence.
      reveal(cardText) {
        EI.cardText = cardText;
        const t = now();
        const first = kicks[0] ?? t;
        waiting = false;
        seqStart = Math.max(first, t + LEAD_IN - M.envIn);
      },
      // Error / A7: stop re-shaking; the tree settles by itself.
      settle() {
        waiting = false;
      },
      reset() {
        kicks = [];
        waiting = false;
        seqStart = -1;
        phase = '';
        EI.cardText = null;
      },
      // Theme editor / reopen: jump straight to the opened envelope.
      showWon(cardText) {
        EI.cardText = cardText;
        kicks = [];
        waiting = false;
        seqStart = now() - M.won - 1;
        phase = '';
      },
    };
    return draw;
  };

  // ======================================================================================
  // Popup (same flow as welcome-spin)
  // ======================================================================================

  let root = null;
  let config = {};
  let str = {};
  let scene = null;
  let scenePromise = null;
  const state = {
    slots: [],
    busy: false, // a draw is in flight or the envelope is still opening
    token: 0, // bumped on close so a late draw result doesn't show anything
    requestId: null, // kept across retries of the same draw (the backend dedupes by it)
    prize: null,
    kind: '', // coupon | gift | grand (the result shown)
    trigger: null,
  };

  const $ = (selector) => root.querySelector(selector);
  const $$ = (selector) => [...root.querySelectorAll(selector)];
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const fill = (template, values) =>
    Object.entries(values).reduce((out, [key, value]) => out.split(`[${key}]`).join(value), template || '');

  const uuid = () =>
    window.crypto?.randomUUID?.() ||
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });

  // GA4 house shape: reset push, then the event. Never send emails or prize codes.
  const track = (eventName, parameters = {}) => {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event_parameters: null });
    window.dataLayer.push({ event: 'ga4Event', event_name: eventName, event_parameters: parameters });
  };

  // ---------- data ----------

  // GET by default; pass a body to POST it as JSON. Rejects with err.code = the API's business
  // code (undefined for network errors / timeouts).
  const api = async (path, body) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(root.dataset.prefix + path, {
        method: body ? 'POST' : 'GET',
        headers: body ? { Accept: 'application/json', 'Content-Type': 'application/json' } : { Accept: 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      let json = null;
      try {
        json = await res.json();
      } catch {}
      if (!json || json.code !== 0) throw Object.assign(new Error('christmas spin api'), { code: json?.code });
      return json.data;
    } finally {
      clearTimeout(timer);
    }
  };

  const activityPath = () => `/activities/${encodeURIComponent(root.dataset.activity)}`;

  // ---------- scene ----------

  const SCENE_IMAGES = ['tree', 'treeBase', 'treeMask', 'back', 'flapOpen', 'flapClosed', 'pocket', 'seal', 'card'];

  // Everything the popup shows before the result, decoded up front so the first frames don't
  // stall on image decoding (the demo's 300–500 ms hitch on slow phones).
  const prepareScene = () => {
    if (scenePromise) return scenePromise;
    const assets = config.assets || {};
    const lazy = $$('img[loading="lazy"]').filter((el) => !el.closest('[data-cs-gift]'));
    lazy.forEach((el) => {
      el.loading = 'eager';
    });
    scenePromise = Promise.all([
      Promise.all(SCENE_IMAGES.map((key) => loadImage(assets[key]))),
      Promise.all(lazy.map((el) => (el.decode ? el.decode().catch(() => {}) : null))),
    ]).then(([loaded]) => {
      const images = {};
      SCENE_IMAGES.forEach((key, i) => {
        images[key] = loaded[i];
      });
      scene = createScene({
        treeCanvas: $('[data-cs-tree]'),
        fxCanvas: $('[data-cs-fx]'),
        images,
        onPhase: (phase) => {
          root.classList.toggle('is-lift', phase === 'lift' || phase === 'won');
          if (phase === 'won') onWon();
        },
      });
      scene.setMobile(!DESKTOP_MQ.matches);
      return scene;
    });
    scenePromise.catch(() => {
      scenePromise = null;
    });
    return scenePromise;
  };

  // Card text for a slot (0 gift / 1 8% / 2 10% / 3 $5 / 4 grand / 5 ship, agreed with the
  // backend); anything else gets the plain "You won · Merry Christmas" card.
  const loadCardText = (slot) => {
    const list = config.assets?.cardText || [];
    const src = Number.isInteger(slot) && list[slot] ? list[slot] : config.assets?.cardTextGeneric;
    return loadImage(src).catch(() => null);
  };

  // ---------- views ----------

  const showOnly = (name) => {
    root.dataset.csState = name;
    const content = $('[data-cs-scroll]');
    if (content) content.scrollTop = 0;
  };

  // Mobile: the sheet's height follows its content (609 entry / 531 coupon / 599 gift);
  // animate between them like the demo (0.7s).
  const withHeightTransition = (change) => {
    const panel = $('[data-cs-panel]');
    if (DESKTOP_MQ.matches) {
      change();
      return;
    }
    const from = panel.offsetHeight;
    change();
    const to = panel.offsetHeight;
    if (Math.abs(to - from) < 1) return;
    panel.style.height = `${from}px`;
    panel.offsetHeight; // eslint-disable-line no-unused-expressions
    panel.classList.add('is-resizing');
    panel.style.height = `${to}px`;
    const done = () => {
      panel.classList.remove('is-resizing');
      panel.style.height = '';
      panel.removeEventListener('transitionend', done);
    };
    panel.addEventListener('transitionend', done);
    setTimeout(done, 900);
  };

  const setEmailError = (message, markField = true) => {
    const error = $('[data-cs-email-error]');
    error.textContent = message || '';
    error.hidden = !message;
    $('[data-cs-email]').classList.toggle('is-invalid', Boolean(message && markField));
  };
  const setConsentError = (on) => {
    $('[data-cs-consent-error]').hidden = !on;
    $('[data-cs-consent]').closest('.mt-cs__consent').classList.toggle('is-invalid', on);
  };

  const setBusy = (on) => {
    state.busy = on;
    root.toggleAttribute('data-cs-busy', on);
    $('[data-cs-submit]').disabled = on;
    $('[data-cs-email]').readOnly = on;
    $('[data-cs-consent]').disabled = on;
  };

  const showForm = (clearEmail) => {
    state.prize = null;
    state.kind = '';
    scene?.reset();
    root.classList.remove('is-lift', 'is-won');
    $('[data-cs-card-text]').textContent = '';
    setEmailError('');
    setConsentError(false);
    if (clearEmail) $('[data-cs-email]').value = '';
    showOnly('form');
  };

  const showMember = () => {
    withHeightTransition(() => showOnly('member'));
  };

  const sizedImage = (src, width) => {
    try {
      const url = new URL(src.startsWith('//') ? `https:${src}` : src, window.location.origin);
      url.searchParams.set('width', width);
      return url.toString();
    } catch {
      return src;
    }
  };

  // Gift / grand row: product photo + title from productHandle when it loads; the tiger mark
  // and the fixed copy stay otherwise.
  const loadGiftProduct = async (handle, token) => {
    const img = $('[data-cs-gift-img]');
    img.hidden = true;
    img.removeAttribute('src');
    $('[data-cs-gift-mark]').hidden = false;
    if (!handle) return;
    try {
      const res = await fetch(`/products/${encodeURIComponent(handle)}.js`, { headers: { Accept: 'application/json' } });
      if (!res.ok || token !== state.token || !state.prize) return;
      const product = await res.json();
      if (product.title) $('[data-cs-gift-name]').textContent = product.title;
      if (product.featured_image) {
        img.onload = () => {
          img.hidden = false;
          $('[data-cs-gift-mark]').hidden = true;
        };
        img.src = sizedImage(product.featured_image, 108);
      }
    } catch {}
  };

  // The short prize name for a slot ("8% off"), from the activity API — read out for screen
  // readers, since the card itself is drawn on the canvas.
  const slotTitle = (slotId) => state.slots.find((s) => s.slot === slotId)?.title || '';

  // Fill the result view (shown when the envelope has opened, see onWon).
  const fillResult = (prize) => {
    const type = String(prize.prizeType || '').toUpperCase();
    const kind = type === 'GIFT' ? 'gift' : type === 'GRAND' ? 'grand' : 'coupon';
    const code = String(prize.contentValue || '');
    state.prize = prize;
    state.kind = kind;
    root.dataset.csPrize = kind;

    $('[data-cs-text]').textContent = prize.description || { coupon: str.couponText, gift: str.giftText, grand: str.grandText }[kind];
    $('[data-cs-code]').textContent = code;
    const copy = $('[data-cs-copy]');
    copy.hidden = !code;
    copy.textContent = copy.dataset.label || (copy.dataset.label = copy.textContent);

    const shop = $('[data-cs-shop]');
    shop.hidden = kind !== 'coupon';
    shop.href = code ? `/discount/${encodeURIComponent(code)}?redirect=${encodeURIComponent(config.shopPath)}` : config.shopPath;

    const add = $('[data-cs-add]');
    add.hidden = kind === 'coupon';
    add.disabled = false;
    add.textContent = str.addGift;

    const giftRow = $('[data-cs-gift]');
    giftRow.hidden = kind === 'coupon';
    if (kind !== 'coupon') {
      $('[data-cs-gift-name]').textContent = kind === 'gift' ? str.giftName : str.grandName;
      $('[data-cs-gift-note]').textContent = kind === 'gift' ? str.giftNote : str.grandNote;
      const handle = String(prize.extra?.productHandle || '').trim();
      if (handle) giftRow.href = `/products/${encodeURIComponent(handle)}`;
      else giftRow.removeAttribute('href');
      loadGiftProduct(handle, state.token);
    }
    $('[data-cs-card-text]').textContent = fill(str.cardText, { prize: slotTitle(prize.slot) || prize.title || '' });
  };

  const onWon = () => {
    if (!state.prize) return;
    setBusy(false);
    withHeightTransition(() => {
      root.classList.add('is-won');
      showOnly('result');
    });
  };

  // ---------- draw ----------

  const drawPrize = async (email) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await api(`${activityPath()}/draws`, {
          email,
          consent: true,
          requestId: state.requestId,
        });
      } catch (err) {
        // 40900 = the same request is still being processed: wait, retry with the same requestId.
        if (err.code === 40900 && attempt < BUSY_RETRIES) {
          await wait(1500);
          continue;
        }
        throw err;
      }
    }
  };

  const ERRORS = {
    40001: ['errorEmail', 'invalid_request', true],
    40002: ['errorEnded', 'ended', false],
    40004: ['errorUsed', 'already_spun', true],
    40005: ['errorRate', 'rate_limited', false],
  };

  const handleDrawError = (err) => {
    const code = err?.code;
    // A business answer means the next submit is a new draw; network errors / timeouts keep the
    // requestId so a retry can't draw twice if the first request did land.
    if (code && code !== 40900) state.requestId = null;
    if (code === 40003) {
      track('christmas_spin_error', { error_type: 'already_member' });
      showMember();
      return;
    }
    const [key, type, markField] = ERRORS[code] || ['errorGeneric', code ? `failed_${code}` : 'network', false];
    setEmailError(str[key], markField);
    track('christmas_spin_error', { error_type: type });
  };

  const submit = async () => {
    if (state.busy) return;
    const emailField = $('[data-cs-email]');
    const email = emailField.value.trim();
    const emailOk = EMAIL_RE.test(email);
    const consentOk = $('[data-cs-consent]').checked;
    setEmailError(emailOk ? '' : str.errorEmail);
    setConsentError(!consentOk);
    if (!emailOk || !consentOk) {
      track('christmas_spin_error', { error_type: emailOk ? 'no_consent' : 'invalid_email' });
      (emailOk ? $('[data-cs-consent]') : emailField).focus();
      return;
    }

    track('christmas_spin_submit');
    setBusy(true);
    scene?.shake();
    const token = state.token;
    state.requestId = state.requestId || uuid().replace(/[{}]/g, '');
    let data;
    try {
      data = await drawPrize(email);
    } catch (err) {
      if (token !== state.token) return;
      scene?.settle();
      setBusy(false);
      handleDrawError(err);
      return;
    }
    if (token !== state.token) return;
    state.requestId = null;
    const prize = data?.prizes?.[0];
    if (!prize) {
      scene?.settle();
      setBusy(false);
      setEmailError(str.errorGeneric, false);
      return;
    }
    track('christmas_spin_win', {
      prize_type: String(prize.prizeType || '').toLowerCase(),
      prize_name: prize.title || '',
    });
    const cardText = await loadCardText(prize.slot);
    if (token !== state.token) return;
    fillResult(prize);
    if (scene) scene.reveal(cardText);
    else onWon();
  };

  // ---------- result actions ----------

  const copyCode = async (button) => {
    const code = $('[data-cs-code]').textContent;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const field = document.createElement('textarea');
      field.value = code;
      field.setAttribute('readonly', '');
      field.style.cssText = 'position:fixed;opacity:0';
      document.body.append(field);
      field.select();
      try {
        document.execCommand('copy');
      } catch {}
      field.remove();
    }
    const label = button.dataset.label || (button.dataset.label = button.textContent);
    button.textContent = str.copied;
    clearTimeout(button._copiedTimer);
    button._copiedTimer = setTimeout(() => {
      button.textContent = label;
    }, 1500);
  };

  // Gift / grand: add the product (once), put the prize code on the cart, open the cart drawer.
  const addGift = async (button) => {
    const variantId = Number(state.prize?.extra?.variantId);
    const code = String(state.prize?.contentValue || '');
    const fail = () => {
      button.disabled = false;
      button.textContent = str.addFailed;
      setTimeout(() => {
        if (button.isConnected && button.textContent === str.addFailed) button.textContent = str.addGift;
      }, 2500);
    };
    if (!variantId) {
      fail();
      return;
    }
    button.disabled = true;
    button.textContent = str.adding;
    try {
      const json = { Accept: 'application/json', 'Content-Type': 'application/json' };
      const cart = await fetch('/cart.js', { headers: { Accept: 'application/json' } }).then((res) => res.json());
      if (!cart.items?.some((item) => item.variant_id === variantId)) {
        const res = await fetch('/cart/add.js', {
          method: 'POST',
          headers: json,
          body: JSON.stringify({ items: [{ id: variantId, quantity: 1 }] }),
        });
        if (!res.ok) throw new Error(res.status);
      }
      if (code) {
        await fetch('/cart/update.js', { method: 'POST', headers: json, body: JSON.stringify({ discount: code }) }).catch(() => {});
      }
    } catch {
      fail();
      return;
    }
    close();
    if (window.mtCartInit) document.dispatchEvent(new CustomEvent('mt:cart-added'));
    else window.location.href = '/cart';
  };

  // Same-tab links: push first, navigate 250ms later so GTM can send the hit.
  const followLink = (event, link) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setTimeout(() => {
      window.location.href = link.href;
    }, 250);
  };

  const clickParams = (el) => ({
    button_name: el.textContent.trim(),
    module_name: root.dataset.csState,
    ...(state.kind ? { prize_type: state.kind } : {}),
  });

  // ---------- open / close ----------

  const open = () => {
    if (!root.hidden) return;
    root.hidden = false;
    scene?.setMobile(!DESKTOP_MQ.matches);
    scene?.start();
    document.documentElement.classList.add('mt-cs-lock');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => root.classList.add('mt-cs--open'));
    });
    $('[data-cs-panel]').focus({ preventScroll: true });
  };

  const close = () => {
    if (!root || root.hidden) return;
    root.classList.remove('mt-cs--open');
    document.documentElement.classList.remove('mt-cs-lock');
    if (state.busy) {
      // Closed mid-draw: the prize is saved server-side and the email still goes out.
      state.token += 1;
      setBusy(false);
    }
    setTimeout(() => {
      root.hidden = true;
      scene?.stop();
    }, 350);
    state.trigger?.focus({ preventScroll: true });
    state.trigger = null;
  };

  // ---------- when to show ----------

  // Signed-in customers never get here (the section renders nothing for them).
  // Rule: no timestamp, or the last one is over 3 days old → show and store now; otherwise don't.
  // Storage blocked (private mode etc.) → don't show, so it can't pop on every page.
  const dueToShow = () => {
    try {
      const last = Number(window.localStorage.getItem(STORAGE_KEY));
      return !last || Date.now() - last > INTERVAL_MS;
    } catch {
      return false;
    }
  };
  const markShown = () => {
    if (TEST_ALWAYS_OPEN) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, String(Date.now()));
    } catch {}
  };

  // Another dialog / drawer is open (they all put mt-*-lock on <html>): wait for it to close.
  const otherDialogOpen = () =>
    [...document.documentElement.classList].some((name) => /^mt-[a-z-]+-lock$/.test(name) && name !== 'mt-cs-lock');

  const autoOpen = async () => {
    while (otherDialogOpen()) await wait(1000);
    let data;
    try {
      data = await api(activityPath());
    } catch {
      return; // activity unavailable / 40002 / network: don't show
    }
    if (!data?.prizes?.length || !root.hidden) return;
    state.slots = data.prizes;
    try {
      await prepareScene();
    } catch {
      return; // the artwork didn't load: don't show a broken popup
    }
    while (otherDialogOpen()) await wait(1000);
    if (!root.hidden) return;
    showForm(true);
    open();
    markShown();
    track('christmas_spin_view');
  };

  // ---------- events ----------

  const onClick = (event) => {
    const target = event.target;
    if (target.closest('[data-cs-keep]')) {
      track('christmas_spin_click', clickParams(target.closest('[data-cs-keep]')));
      close();
      return;
    }
    if (target.closest('[data-cs-close]')) {
      track('christmas_spin_close', { module_name: root.dataset.csState });
      close();
      return;
    }
    const copy = target.closest('[data-cs-copy]');
    if (copy) {
      track('christmas_spin_click', clickParams(copy));
      copyCode(copy);
      return;
    }
    const add = target.closest('[data-cs-add]');
    if (add) {
      track('christmas_spin_click', clickParams(add));
      addGift(add);
      return;
    }
    const back = target.closest('[data-cs-back]');
    if (back) {
      track('christmas_spin_click', clickParams(back));
      withHeightTransition(() => showForm(true));
      $('[data-cs-email]').focus();
      return;
    }
    const gift = target.closest('[data-cs-gift][href]');
    if (gift) {
      // button_name = the product name shown, not the whole row's text.
      track('christmas_spin_click', { ...clickParams(gift), button_name: $('[data-cs-gift-name]').textContent.trim() });
      followLink(event, gift);
      return;
    }
    const link = target.closest('[data-cs-shop], [data-cs-sign-in]');
    if (link) {
      track('christmas_spin_click', clickParams(link));
      followLink(event, link);
    }
  };

  const bind = (el) => {
    root = el;
    scene?.stop();
    scene = null;
    scenePromise = null;
    state.token += 1;
    state.busy = false;
    try {
      config = JSON.parse(root.querySelector('[data-cs-config]')?.textContent || '{}');
    } catch {
      config = {};
    }
    str = config.strings || {};

    root.addEventListener('click', onClick);
    $('[data-cs-form]').addEventListener('submit', (event) => {
      event.preventDefault();
      submit();
    });
    $('[data-cs-email]').addEventListener('input', () => setEmailError(''));
    $('[data-cs-consent]').addEventListener('change', (event) => {
      if (event.target.checked) setConsentError(false);
    });

    if (root.hasAttribute('data-design-mode')) return;
    if (!TEST_ALWAYS_OPEN && !dueToShow()) return;
    autoArmed = true;
    // The notice popup is already up: wait for mt:notice-close to start the countdown.
    if (document.documentElement.classList.contains('mt-notice-hold')) return;
    scheduleAuto(TEST_ALWAYS_OPEN ? 0 : DELAY_MS);
  };

  // Notice popup (notice-popup.js) goes first: while it is open the 8s countdown is paused, and it
  // restarts from 0 when the notice closes.
  let autoTimer = 0;
  let autoArmed = false;
  const scheduleAuto = (ms) => {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(autoOpen, ms);
  };
  document.addEventListener('mt:notice-open', () => clearTimeout(autoTimer));
  document.addEventListener('mt:notice-close', () => {
    if (autoArmed) scheduleAuto(DELAY_MS);
  });

  document.addEventListener('keydown', (event) => {
    if (!root || root.hidden) return;
    if (event.key === 'Escape') {
      track('christmas_spin_close', { module_name: root.dataset.csState });
      close();
      return;
    }
    if (event.key === 'Tab') {
      window.mtFocusTrap?.(event, $('[data-cs-panel]'), 'button:not(:disabled), a[href], input:not([tabindex="-1"]):not(:disabled)');
    }
  });

  DESKTOP_MQ.addEventListener?.('change', () => scene?.setMobile(!DESKTOP_MQ.matches));
  // Background tab: rAF already pauses; nothing else runs while the popup is closed.

  // Theme editor: preview the entry state while the section is selected.
  document.addEventListener('shopify:section:load', (event) => {
    const el = event.target.querySelector?.('[data-cs]');
    if (el) bind(el);
  });
  document.addEventListener('shopify:section:select', async (event) => {
    if (!root || !event.target.contains(root)) return;
    try {
      await prepareScene();
    } catch {}
    showForm(true);
    open();
  });
  document.addEventListener('shopify:section:deselect', (event) => {
    if (root && event.target.contains(root)) close();
  });

  const first = document.querySelector('[data-cs]');
  if (first) bind(first);
})();
