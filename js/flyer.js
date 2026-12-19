// ==================================================================
// Flyers tab — makes "Player of the Week" and "Top 3" pictures.
//  • Everything happens on this device: photos are never uploaded.
//  • The picture is drawn straight onto a canvas (no screenshot library),
//    so it works with the panel's strict Content-Security-Policy.
//  • Wrapped in a function so it can't clash with admin.js.
// Reads (never changes) these admin.js values when present:
//  adminTeams (club crests), settings (tournament name), PUBLIC_SITE_URL.
// ==================================================================
(function () {
  'use strict';
  const $ = (id) => document.getElementById('fl_' + id);
  const flyer = $('flyer');
  if (!flyer) return;
  const section = document.getElementById('adminFlyers');
  const controls = document.querySelector('.fl-controls');
  let fmt = 'post';
  let leagueTouched = false, qrTouched = false;

  // ---------------------------------------------------------------- small helpers
  function say(text, ok) {
    const m = $('msg');
    m.textContent = text;
    m.className = 'msg show ' + (ok ? 'msg-ok' : 'msg-err');
    clearTimeout(say.t);
    say.t = setTimeout(() => { m.className = 'msg'; }, 6000);
  }
  const up = (v) => String(v || '').toUpperCase();

  // shrink text until it fits its box (on-screen preview)
  function fit(el, max, min) {
    if (!el.clientWidth) return;
    let s = max; el.style.fontSize = s + 'px';
    while (el.scrollWidth > el.clientWidth && s > min) { s -= 2; el.style.fontSize = s + 'px'; }
  }
  function fitAll() {
    fit($('nameOut'), 58, 26); fit($('o1'), 36, 16); fit($('o2'), 32, 16); fit($('o3'), 32, 16);
    const bar = $('leagueOut'), logoW = $('logoOut').classList.contains('fl-on') ? 150 : 0;
    let s = 36; bar.style.fontSize = s + 'px';
    while (bar.scrollWidth > 680 - logoW && s > 18) { s -= 2; bar.style.fontSize = s + 'px'; }
  }

  // ---------------------------------------------------------------- text fields
  function bind(inp, out, fn) { $(inp).addEventListener('input', (e) => { $(out).textContent = fn(e.target.value); fitAll(); }); }
  bind('leagueIn', 'leagueOut', (v) => v);
  bind('weekIn', 'weekOut', (v) => 'WEEK ' + (v || '-'));
  bind('labelIn', 'labelOut', up);
  bind('goalsIn', 'gOut', (v) => v || '0');
  bind('ratingIn', 'rOut', (v) => v || '-');
  bind('footIn', 'footOut', (v) => v);
  bind('nameIn', 'nameOut', (v) => v || 'Player Name');
  ['1', '2', '3'].forEach((n) => bind('n' + n, 'o' + n, (v) => v || 'Player'));
  $('leagueIn').addEventListener('input', () => { leagueTouched = true; });

  // ---------------------------------------------------------------- images
  // Big phone photos are shrunk first so the page stays fast and never runs out of memory.
  function fileToData(f, max) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onerror = () => rej(new Error('read'));
      r.onload = () => {
        const im = new Image();
        im.onerror = () => rej(new Error('decode'));
        im.onload = () => {
          const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          res(c.toDataURL(/png|webp|gif|svg/.test(f.type) ? 'image/png' : 'image/jpeg', 0.92));
        };
        im.src = r.result;
      };
      r.readAsDataURL(f);
    });
  }
  function readImg(input, cb, max) {
    const f = input.files[0]; if (!f) return;
    fileToData(f, max || 1600).then(cb).catch(() => say('That image could not be opened. Try a JPG or PNG.', false));
    input.value = '';
  }

  // ---- photo position and zoom
  const photoState = {}, origs = {}, cut = {};
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  function renderPhoto(id) {
    const st = photoState[id], img = $(id); if (!st) return;
    const ph = img.parentElement, w = ph.clientWidth, h = ph.clientHeight; if (!w) return;
    const c = Math.max(w / st.nw, h / st.nh), dw = st.nw * c, dh = st.nh * c;
    st.mx = Math.max(0, (dw * st.z - w) / 2); st.my = Math.max(0, (dh * st.z - h) / 2);
    img.style.width = dw + 'px'; img.style.height = dh + 'px';
    img.style.transform = 'translate(-50%,-50%) translate(' + (st.ux * st.mx) + 'px,' + (st.uy * st.my) + 'px) scale(' + st.z + ')';
  }
  function renderAll() { Object.keys(photoState).forEach(renderPhoto); }
  const adjBox = (id) => document.querySelector('.fl-adj[data-for="' + id + '"]');
  function syncAdj(id) {
    const box = adjBox(id), st = photoState[id]; if (!box || !st) return;
    box.querySelector('[data-k=z]').value = st.z * 100;
    box.querySelector('[data-k=ux]').value = st.ux * 100;
    box.querySelector('[data-k=uy]').value = st.uy * 100;
  }
  function loadInto(id, src, keep) {
    const i = $(id);
    i.onload = () => {
      if (keep && photoState[id]) { photoState[id].nw = i.naturalWidth; photoState[id].nh = i.naturalHeight; }
      else photoState[id] = { nw: i.naturalWidth, nh: i.naturalHeight, z: 1, ux: 0, uy: 1 };
      i.hidden = false; i.previousElementSibling.style.display = 'none';
      const ph = i.parentElement; ph.classList.add('fl-has'); ph.classList.toggle('fl-cut', !!cut[id]);
      const box = adjBox(id); box.hidden = false;
      box.querySelector('[data-act=bg]').textContent = cut[id] ? 'Restore original' : 'Remove background';
      syncAdj(id); renderPhoto(id);
    };
    i.src = src;
  }
  function showPhoto(id) {
    return (src) => { origs[id] = src; cut[id] = false; adjBox(id).querySelector('.fl-st').textContent = ''; loadInto(id, src, false); };
  }
  $('photoIn').onchange = (e) => readImg(e.target, showPhoto('photoOut'));
  ['1', '2', '3'].forEach((n) => { $('p' + n).onchange = (e) => readImg(e.target, showPhoto('i' + n)); });

  // photo adjuster panels (zoom, move, reset, remove background)
  document.querySelectorAll('.fl-adj').forEach((box) => {
    const id = box.dataset.for;
    box.innerHTML =
      '<p class="hint" style="margin:0;">Drag the photo in the preview with a mouse, or use the sliders.</p>' +
      '<label>Zoom<input type="range" min="100" max="300" value="100" data-k="z"></label>' +
      '<label>Move left or right<input type="range" min="-100" max="100" value="0" data-k="ux"></label>' +
      '<label>Move up or down<input type="range" min="-100" max="100" value="100" data-k="uy"></label>' +
      '<div class="pill-row"><button type="button" class="btn btn-sm" data-act="reset">Reset position</button>' +
      '<button type="button" class="btn btn-sm" data-act="bg">Remove background</button></div>' +
      '<div class="hint fl-st" aria-live="polite"></div>';
    box.addEventListener('input', (e) => {
      const k = e.target.dataset.k, st = photoState[id]; if (!k || !st) return;
      st[k] = e.target.value / 100; renderPhoto(id);
    });
    box.querySelector('[data-act=reset]').onclick = () => { const st = photoState[id]; if (!st) return; st.z = 1; st.ux = 0; st.uy = 1; syncAdj(id); renderPhoto(id); };

    const bgBtn = box.querySelector('[data-act=bg]'), stat = box.querySelector('.fl-st');
    bgBtn.onclick = async () => {
      if (!photoState[id]) return;
      if (cut[id]) { cut[id] = false; loadInto(id, origs[id], true); stat.textContent = ''; return; }
      bgBtn.disabled = true; stat.textContent = 'Loading the model. The first time it downloads about 40 MB.';
      try {
        const mod = await import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm');
        const blob = await mod.removeBackground(origs[id], {
          output: { format: 'image/png' },
          progress: (key, cur, tot) => { stat.textContent = key.indexOf('fetch') === 0 ? 'Downloading model ' + Math.round(cur / tot * 100) + '%' : 'Removing background...'; }
        });
        const url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
        cut[id] = true; loadInto(id, url, true); stat.textContent = 'Done. Adjust the position if needed.';
      } catch (err) {
        stat.textContent = 'Could not remove the background. Check your internet connection and try again.';
      }
      bgBtn.disabled = false;
    };

    // mouse and pen drag on the preview (touch keeps page scrolling; use the sliders)
    const ph = $(id).parentElement; let d = null;
    ph.addEventListener('pointerdown', (e) => {
      const st = photoState[id]; if (e.pointerType === 'touch' || !st) return;
      d = { x: e.clientX, y: e.clientY, ux: st.ux, uy: st.uy }; ph.setPointerCapture(e.pointerId); e.preventDefault();
    });
    ph.addEventListener('pointermove', (e) => {
      if (!d) return; const st = photoState[id], k = $('wrap').getBoundingClientRect().width / 1080;
      if (st.mx) st.ux = clamp(d.ux + (e.clientX - d.x) / k / st.mx);
      if (st.my) st.uy = clamp(d.uy + (e.clientY - d.y) / k / st.my);
      renderPhoto(id); syncAdj(id);
    });
    ['pointerup', 'pointercancel'].forEach((t) => ph.addEventListener(t, () => { d = null; }));
  });

  // face guide (preview only; never drawn into the picture)
  (function () {
    const shapes = (c, w, dash) => '<g fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round"' + (dash ? ' stroke-dasharray="3 2.5"' : '') + '><ellipse cx="50" cy="36" rx="15" ry="19"/><path d="M14 100C16 76 32 66 50 66C68 66 84 76 86 100"/></g>';
    const svg = '<svg class="fl-guide" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' + shapes('rgba(0,0,0,.45)', 2.4, false) + shapes('#fff', 1.1, true) + '</svg>';
    flyer.querySelectorAll('.fl-photo').forEach((ph) => ph.insertAdjacentHTML('beforeend', svg));
    const t = $('guideOn'); flyer.classList.toggle('fl-guides', t.checked);
    t.addEventListener('change', () => flyer.classList.toggle('fl-guides', t.checked));
  })();

  // ---------------------------------------------------------------- club badge, logo, sponsors, QR
  function rasterize(src, cb) {
    const im = new Image();
    im.onload = () => {
      try {
        const k = 300 / Math.max(im.naturalWidth, im.naturalHeight), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); cb(c.toDataURL('image/png'));
      } catch (e) { cb(src); }
    };
    im.onerror = () => cb(null);
    im.src = src;
  }
  function setClub(src) { const i = $('clubOut'); i.onload = () => $('clubB').classList.add('fl-on'); i.src = src; }
  function clearClub() { $('clubB').classList.remove('fl-on'); $('clubOut').removeAttribute('src'); }
  $('clubIn').onchange = (e) => readImg(e.target, (s) => { $('teamIn').value = ''; setClub(s); }, 600);
  $('logoIn').onchange = (e) => readImg(e.target, (s) => { const i = $('logoOut'); i.onload = () => { i.classList.add('fl-on'); fitAll(); }; i.src = s; }, 600);
  $('spIn').onchange = (e) => {
    const band = $('band'); band.innerHTML = ''; const files = [].slice.call(e.target.files, 0, 5);
    files.forEach((f) => fileToData(f, 600).then((d) => { const i = new Image(); i.src = d; i.alt = ''; band.appendChild(i); }).catch(() => {}));
    band.classList.toggle('fl-on', files.length > 0);
  };

  // pick a registered team to use its crest as the club badge
  const teamsList = () => { try { return (typeof adminTeams !== 'undefined' && Array.isArray(adminTeams)) ? adminTeams : []; } catch (e) { return []; } };
  let teamsSig = null;
  function fillTeams() {
    const sel = $('teamIn'), cur = sel.value, list = teamsList().slice().sort((a, b) => String(a.team_name).localeCompare(String(b.team_name)));
    const sig = list.map((t) => t.id + ':' + t.team_name).join('|');
    if (sig === teamsSig) return;
    teamsSig = sig;
    sel.innerHTML = '';
    const none = document.createElement('option'); none.value = ''; none.textContent = list.length ? 'No badge' : 'No badge (teams not loaded yet)'; sel.appendChild(none);
    list.forEach((t) => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.team_name || 'Team'; sel.appendChild(o); });
    sel.value = list.some((t) => t.id === cur) ? cur : '';
  }
  $('teamIn').addEventListener('change', () => {
    const t = teamsList().find((x) => x.id === $('teamIn').value);
    if (!t) { clearClub(); return; }
    const key = /^logo-\d{2}$/.test(t.logo || '') ? t.logo : 'logo-01';
    rasterize('logos/' + key + '.svg', (d) => { if (d) setClub(d); });
  });

  // QR code (made by js/qr.js)
  function setQR(text) {
    const box = $('qrBox'); box.innerHTML = ''; box.classList.remove('fl-on'); text = String(text || '').trim();
    const hint = $('qrHint'); hint.textContent = '';
    if (!text) return;
    const qr = window.EFQR && window.EFQR.make(text);
    if (!qr) { hint.textContent = 'That link is too long for a QR code. Use a shorter one.'; return; }
    const cell = Math.max(2, Math.floor(300 / qr.size)), size = qr.size * cell, c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = c.height = size; x.fillStyle = '#fff'; x.fillRect(0, 0, size, size); x.fillStyle = '#38003c';
    for (let r = 0; r < qr.size; r++) for (let k = 0; k < qr.size; k++) if (qr.dark(k, r)) x.fillRect(k * cell, r * cell, cell, cell);
    box.appendChild(c); box.classList.add('fl-on');
  }
  $('qrIn').addEventListener('input', (e) => { qrTouched = true; setQR(e.target.value); });

  // ---------------------------------------------------------------- segmented buttons
  function seg(id, cb) {
    const box = $(id);
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      box.querySelectorAll('button').forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      cb(b.dataset.v);
    });
    box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x.classList.contains('active') ? 'true' : 'false'));
  }
  seg('modeSeg', (v) => { flyer.dataset.mode = v; controls.dataset.mode = v; $('tL1').textContent = v === 't' ? 'TOP 3' : 'PLAYER'; fitAll(); renderAll(); });
  seg('bgSeg', (v) => { flyer.dataset.bg = v; });
  seg('fmtSeg', (v) => { fmt = v; });

  // ---------------------------------------------------------------- scale the preview to fit
  function scale() {
    const pv = $('pv'); let k = (pv.clientWidth - 24) / 1080;
    if (matchMedia('(min-width:780px)').matches) k = Math.min(k, (innerHeight - 240) / 1350);
    k = Math.max(0.12, Math.min(1, k));
    $('stage').style.transform = 'scale(' + k + ')';
    $('wrap').style.width = (1080 * k) + 'px'; $('wrap').style.height = (1350 * k) + 'px';
  }
  new ResizeObserver(scale).observe($('pv'));
  addEventListener('resize', scale);

  // ---------------------------------------------------------------- draw the picture
  const FF = "'Outfit', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  const THEMES = {
    '':     { ink: '#38003c', pill2: '#38003c', pill2t: '#fff',    mat: '#fff',                  chip: '#fff',                  chipt: '#38003c', shadow: 'rgba(56,0,60,.25)' },
    aurora: { ink: '#38003c', pill2: '#38003c', pill2t: '#fff',    mat: 'rgba(255,255,255,.42)', chip: 'rgba(255,255,255,.6)',  chipt: '#38003c', shadow: 'rgba(56,0,60,.25)' },
    night:  { ink: '#fff',    pill2: '#fff',    pill2t: '#38003c', mat: '#2a0030',               chip: 'rgba(255,255,255,.12)', chipt: '#fff',    shadow: 'rgba(0,0,0,.5)' }
  };
  function rrp(x, X, Y, W, H, r) {
    const a = Array.isArray(r) ? r : [r, r, r, r];
    x.moveTo(X + a[0], Y); x.lineTo(X + W - a[1], Y); x.arcTo(X + W, Y, X + W, Y + a[1], a[1]);
    x.lineTo(X + W, Y + H - a[2]); x.arcTo(X + W, Y + H, X + W - a[2], Y + H, a[2]);
    x.lineTo(X + a[3], Y + H); x.arcTo(X, Y + H, X, Y + H - a[3], a[3]);
    x.lineTo(X, Y + a[0]); x.arcTo(X, Y, X + a[0], Y, a[0]); x.closePath();
  }
  function rr(x, X, Y, W, H, r) { x.beginPath(); rrp(x, X, Y, W, H, r); }
  function lin(x, X, Y, W, H, deg, stops) {
    const a = deg * Math.PI / 180, s = Math.sin(a), c = -Math.cos(a), L = Math.abs(W * s) + Math.abs(H * c), cx = X + W / 2, cy = Y + H / 2;
    const g = x.createLinearGradient(cx - s * L / 2, cy - c * L / 2, cx + s * L / 2, cy + c * L / 2);
    stops.forEach((t) => g.addColorStop(t[0], t[1])); return g;
  }
  function glow(x, cx, cy, rx, ry, rgb, alpha, stop) {
    x.save(); x.translate(cx, cy); x.scale(1, ry / rx);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, 'rgba(' + rgb + ',' + alpha + ')'); g.addColorStop(stop, 'rgba(' + rgb + ',0)'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    x.fillStyle = g; x.fillRect(-4000, -4000, 8000, 8000); x.restore();
  }
  // a CSS-style box shadow: drawn only outside the box, so see-through boxes stay clean
  function shadowBox(x, X, Y, W, H, r, color, blur, oy) {
    x.save(); x.beginPath(); x.rect(-300, -300, 1680, 2000); rrp(x, X, Y, W, H, r); x.clip('evenodd');
    x.shadowColor = color; x.shadowBlur = blur; x.shadowOffsetY = oy;
    x.beginPath(); rrp(x, X, Y, W, H, r); x.fillStyle = '#000'; x.fill(); x.restore();
  }
  const tw = (x, s, font, sp) => { x.font = font; return sp ? [...s].reduce((a, ch) => a + x.measureText(ch).width + sp, 0) : x.measureText(s).width; };
  function txt(x, s, X, Y, font, color, align, sp) {
    x.font = font; x.fillStyle = color; x.textBaseline = 'alphabetic';
    if (!sp) { x.textAlign = align || 'left'; x.fillText(s, X, Y); return; }
    x.textAlign = 'left';
    let cx = align === 'center' ? X - tw(x, s, font, sp) / 2 : X;
    for (const ch of s) { x.fillText(ch, cx, Y); cx += x.measureText(ch).width + sp; }
  }
  const mid = (cy, fs) => cy + 0.37 * fs;                   // baseline for text centred on cy
  function fitSize(x, s, weight, max, min, limit) {
    let z = max; x.font = weight + ' ' + z + 'px ' + FF;
    while (x.measureText(s).width > limit && z > min) { z -= 2; x.font = weight + ' ' + z + 'px ' + FF; }
    return z;
  }
  const okImg = (im) => im && im.complete && im.naturalWidth > 0;

  function drawBg(x, bg) {
    const W = 1080, H = 1350;
    if (bg === 'aurora') {
      x.fillStyle = lin(x, 0, 0, W, H, 135, [[0, '#7ab8ff'], [1, '#9a8cff']]); x.fillRect(0, 0, W, H);
      glow(x, 1026, 1107, 760, 650, '79,125,255', 1, 0.65); glow(x, 162, 1188, 760, 650, '176,123,255', 1, 0.65);
      glow(x, 1080, 243, 650, 560, '82,209,255', 1, 0.65); glow(x, 0, 162, 650, 650, '20,240,160', 1, 0.65);
    } else if (bg === 'night') {
      x.fillStyle = lin(x, 0, 0, W, H, 180, [[0, '#38003c'], [1, '#1a001d']]); x.fillRect(0, 0, W, H);
      glow(x, 540, 432, 800, 620, '106,15,120', 1, 0.7);
    } else {
      x.fillStyle = lin(x, 0, 0, W, H, 160, [[0, '#fff'], [0.6, '#eef0f8'], [1, '#e2e6f3']]); x.fillRect(0, 0, W, H);
      glow(x, 0, 1350, 700, 520, '4,245,255', 0.14, 0.7); glow(x, 1080, 0, 700, 520, '0,255,133', 0.14, 0.7);
    }
  }

  function drawCard(x, T, bg, X, Y, W, H, id, name, nMax, nMin, barH, rank) {
    shadowBox(x, X, Y, W, H, 34, T.shadow, 56, 30);
    rr(x, X, Y, W, H, 34); x.fillStyle = lin(x, X, Y, W, H, 135, [[0, '#00ff85'], [1, '#04f5ff']]); x.fill();
    rr(x, X + 5, Y + 5, W - 10, H - 10, 30); x.fillStyle = T.mat; x.fill();
    const px = X + 15, py = Y + 15, pw = W - 30, ph = H - 30, st = photoState[id], im = $(id);
    const hasImg = st && okImg(im) && !im.hidden;
    x.save(); rr(x, px, py, pw, ph, 22); x.clip();
    if (hasImg && cut[id]) {
      const cx = px + pw / 2, cy = py + ph * 0.35;
      const r = Math.max(Math.hypot(cx - px, cy - py), Math.hypot(px + pw - cx, cy - py), Math.hypot(cx - px, py + ph - cy), Math.hypot(px + pw - cx, py + ph - cy));
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      if (bg === 'night') { g.addColorStop(0, '#a24ab5'); g.addColorStop(0.78, '#38003c'); g.addColorStop(1, '#38003c'); }
      else { g.addColorStop(0, '#fff'); g.addColorStop(0.72, '#b9c4ff'); g.addColorStop(1, '#b9c4ff'); }
      x.fillStyle = g;
    } else x.fillStyle = lin(x, px, py, pw, ph, 160, [[0, '#cfd6ff'], [1, '#8e9bff']]);
    x.fillRect(px, py, pw, ph);
    if (hasImg) {
      const c = Math.max(pw / st.nw, ph / st.nh), dw = st.nw * c, dh = st.nh * c;
      const mx = Math.max(0, (dw * st.z - pw) / 2), my = Math.max(0, (dh * st.z - ph) / 2);
      const w = dw * st.z, h = dh * st.z, cx = px + pw / 2 + st.ux * mx, cy = py + ph / 2 + st.uy * my;
      x.imageSmoothingQuality = 'high'; x.drawImage(im, cx - w / 2, cy - h / 2, w, h);
    } else {
      const s = pw * 0.55; x.save(); x.translate(px + (pw - s) / 2, py + (ph - s) / 2); x.scale(s / 100, s / 100);
      x.globalAlpha = 0.55; x.fillStyle = '#fff'; x.beginPath(); x.arc(50, 34, 18, 0, Math.PI * 2); x.fill();
      x.fill(new Path2D('M12 100c2-30 20-42 38-42s36 12 38 42z')); x.restore();
    }
    x.restore();
    const by = py + ph - barH;
    rr(x, px, by, pw, barH, [0, 0, 22, 22]); x.fillStyle = lin(x, px, by, pw, barH, 90, [[0, '#00ff85'], [1, '#e4ff3b']]); x.fill();
    const z = fitSize(x, name, 800, nMax, nMin, pw - 56);
    txt(x, name, px + pw / 2, mid(by + barH / 2, z), '800 ' + z + 'px ' + FF, '#38003c', 'center');
    if (rank) {
      const cx = X + W / 2, cy = Y - 40 + 38;
      x.beginPath(); x.arc(cx, cy, 38, 0, Math.PI * 2); x.fillStyle = '#00ff85'; x.fill();
      x.beginPath(); x.arc(cx, cy, 34, 0, Math.PI * 2); x.fillStyle = '#38003c'; x.fill();
      txt(x, String(rank), cx, mid(cy, 42), '900 42px ' + FF, '#00ff85', 'center');
    }
  }

  function drawFlyer() {
    const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
    const x = cv.getContext('2d'), bg = flyer.dataset.bg || '', T = THEMES[bg] || THEMES[''], t3 = flyer.dataset.mode === 't';
    drawBg(x, bg);

    // top bar
    rr(x, 160, 0, 760, 84, [0, 0, 40, 40]); x.fillStyle = '#00ff85'; x.fill();
    const lg = $('logoOut'), hasLogo = lg.classList.contains('fl-on') && okImg(lg);
    const league = $('leagueOut').textContent, ls = fitSize(x, league, 800, 36, 18, 680 - (hasLogo ? 150 : 0));
    const lw = hasLogo ? Math.min(62 * lg.naturalWidth / lg.naturalHeight, 130) : 0, lt = tw(x, league, '800 ' + ls + 'px ' + FF, 0);
    let sx = 540 - (lw + (lw ? 18 : 0) + lt) / 2;
    if (hasLogo) { const k = Math.min(lw / lg.naturalWidth, 62 / lg.naturalHeight), w = lg.naturalWidth * k, h = lg.naturalHeight * k; x.drawImage(lg, sx + (lw - w) / 2, (84 - h) / 2, w, h); sx += lw + 18; }
    txt(x, league, sx, mid(42, ls), '800 ' + ls + 'px ' + FF, '#38003c', 'left');

    // pills
    const wk = $('weekOut').textContent, lab = $('labelOut').textContent, pf = '800 34px ' + FF, ph = 34 * 1.2 + 18;
    const w1 = tw(x, wk, pf, 0) + 60, w2 = tw(x, lab, pf, 6) + 36 + 30, p0 = 540 - (w1 + 14 + w2) / 2, py = 106;
    rr(x, p0, py, w1, ph, 12); x.fillStyle = lin(x, p0, py, w1, ph, 90, [[0, '#04f5ff'], [0.5, '#00ff85'], [1, '#e4ff3b']]); x.fill();
    txt(x, wk, p0 + 30, mid(py + 8 + 20.4, 34), pf, '#38003c', 'left');
    rr(x, p0 + w1 + 14, py, w2, ph, 12); x.fillStyle = T.pill2; x.fill();
    txt(x, lab, p0 + w1 + 14 + 36, mid(py + 8 + 20.4, 34), pf, T.pill2t, 'left', 6);

    // headline
    const f1 = '900 120px ' + FF, f2 = '500 66px ' + FF, t1 = $('tL1').textContent;
    const a1 = tw(x, t1, f1, -2), a2 = tw(x, 'of the', f2, 0), l0 = 540 - (a1 + 10 + a2) / 2;
    txt(x, t1, l0, 277.4, f1, T.ink, 'left', -2); txt(x, 'of the', l0 + a1 + 10, 277.4, f2, T.ink, 'left');
    txt(x, 'WEEK', 540, 441.05, '900 190px ' + FF, T.ink, 'center', -4);

    if (!t3) {
      drawCard(x, T, bg, 250, 472, 580, 676, 'photoOut', $('nameOut').textContent, 58, 26, 96, 0);
      const chips = [[$('gOut').textContent, 'GOALS'], [$('rOut').textContent, 'RATING']], cw = (940 - 18) / 2;
      chips.forEach((c, i) => {
        const cx0 = 70 + i * (cw + 18);
        shadowBox(x, cx0, 1164, cw, 60, 16, T.shadow, 18, 8); rr(x, cx0, 1164, cw, 60, 16); x.fillStyle = T.chip; x.fill();
        const nf = '800 40px ' + FF, lf = '700 22px ' + FF, nw = tw(x, c[0], nf, 0), lw2 = tw(x, c[1], lf, 0), s0 = cx0 + cw / 2 - (nw + 12 + lw2) / 2;
        txt(x, c[0], s0, mid(1194, 40), nf, T.chipt, 'left');
        x.save(); x.globalAlpha = 0.7; txt(x, c[1], s0 + nw + 12, mid(1194, 22), lf, T.chipt, 'left'); x.restore();
      });
    } else {
      drawCard(x, T, bg, 40, 580, 310, 540, 'i2', $('o2').textContent, 32, 16, 70, 2);
      drawCard(x, T, bg, 730, 580, 310, 540, 'i3', $('o3').textContent, 32, 16, 70, 3);
      drawCard(x, T, bg, 360, 520, 360, 600, 'i1', $('o1').textContent, 36, 16, 70, 1);
    }

    // bottom row: QR, sponsors, club badge
    let bx = 60, right = 1020;
    const qc = $('qrBox').querySelector('canvas'), qrOn = $('qrBox').classList.contains('fl-on') && qc;
    if (qrOn) {
      shadowBox(x, bx, 1238, 72, 72, 18, T.shadow, 18, 8); rr(x, bx, 1238, 72, 72, 18); x.fillStyle = '#fff'; x.fill();
      x.imageSmoothingEnabled = false; x.drawImage(qc, bx + 7, 1245, 58, 58); x.imageSmoothingEnabled = true; bx += 92;
    }
    const cb = $('clubOut'), clubOn = !t3 && $('clubB').classList.contains('fl-on') && okImg(cb);
    if (clubOn) {
      shadowBox(x, right - 72, 1238, 72, 72, 36, T.shadow, 18, 8); rr(x, right - 72, 1238, 72, 72, 36); x.fillStyle = '#fff'; x.fill();
      const k = Math.min(54 / cb.naturalWidth, 54 / cb.naturalHeight), w = cb.naturalWidth * k, h = cb.naturalHeight * k;
      x.drawImage(cb, right - 72 + (72 - w) / 2, 1238 + (72 - h) / 2, w, h); right -= 92;
    }
    const logos = [].slice.call($('band').querySelectorAll('img')).filter(okImg);
    if ($('band').classList.contains('fl-on') && logos.length && right - bx > 60) {
      const bw = right - bx;
      shadowBox(x, bx, 1238, bw, 72, 20, T.shadow, 18, 8); rr(x, bx, 1238, bw, 72, 20); x.fillStyle = T.chip; x.fill();
      const sz = logos.map((im) => { const k = Math.min(1, 48 / im.naturalHeight, 180 / im.naturalWidth); return [im.naturalWidth * k, im.naturalHeight * k]; });
      const total = sz.reduce((a, s) => a + s[0], 0) + 34 * (sz.length - 1), f = Math.min(1, (bw - 48) / total);
      let lx = bx + (bw - total * f) / 2;
      logos.forEach((im, i) => { const w = sz[i][0] * f, h = sz[i][1] * f; x.drawImage(im, lx, 1238 + 36 - h / 2, w, h); lx += w + 34 * f; });
    }

    // footer
    let ft = $('footOut').textContent; const fnt = '700 22px ' + FF; x.font = fnt;
    if (x.measureText(ft).width > 960) { while (ft.length > 1 && x.measureText(ft + '…').width > 960) ft = ft.slice(0, -1); ft += '…'; }
    x.save(); x.globalAlpha = 0.75; txt(x, ft, 540, 1337.14, fnt, T.ink, 'center'); x.restore();
    return cv;
  }

  // Post 1080x1350, Story 1080x1920, Square 1080x1080
  function frame(src, W, H) {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const k = Math.max(W / src.width, H / src.height);
    try { x.filter = 'blur(36px)'; } catch (e) { /* older Safari: no blur, still fine */ }
    x.drawImage(src, (W - src.width * k) / 2, (H - src.height * k) / 2, src.width * k, src.height * k); x.filter = 'none';
    x.fillStyle = flyer.dataset.bg === 'night' ? 'rgba(20,0,25,.4)' : 'rgba(255,255,255,.25)'; x.fillRect(0, 0, W, H);
    const m = Math.min(W / src.width, H / src.height);
    x.drawImage(src, (W - src.width * m) / 2, (H - src.height * m) / 2, src.width * m, src.height * m);
    return c;
  }
  async function makeCanvas() {
    try { await Promise.all(['500', '700', '800', '900'].map((w) => document.fonts.load(w + ' 40px Outfit', 'PLAYER of the WEEK 0123'))); } catch (e) { /* use fallback font */ }
    let out = drawFlyer();
    if (fmt === 'story') out = frame(out, 1080, 1920);
    if (fmt === 'square') out = frame(out, 1080, 1080);
    return out;
  }
  const toBlob = (c) => new Promise((res) => c.toBlob(res, 'image/png'));
  function fileName() {
    const name = flyer.dataset.mode === 't' ? 'top-3' : ($('nameIn').value || 'player').trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
    return 'player-of-the-week-' + (name || 'flyer') + '-' + fmt + '.png';
  }

  // ---------------------------------------------------------------- download / share / copy
  const canShare = !!(navigator.canShare && (() => { try { return navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] }); } catch (e) { return false; } })());
  const canCopy = !!(navigator.clipboard && window.ClipboardItem);
  document.querySelectorAll('[data-fl-act="share"]').forEach((b) => { b.hidden = !canShare; });
  document.querySelectorAll('[data-fl-act="copy"]').forEach((b) => { b.hidden = !canCopy; });

  let busy = false, pendingBlob = null;
  async function run(act) {
    if (busy) return; busy = true;
    const btns = [].slice.call(document.querySelectorAll('[data-fl-act="' + act + '"]')), old = btns.map((b) => b.textContent);
    btns.forEach((b) => { b.disabled = true; b.textContent = 'Creating...'; });
    let blob = null;
    try {
      if (act === 'download') {
        blob = await toBlob(await makeCanvas()); if (!blob) throw new Error('empty image');
        const url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = fileName(); document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        say('Saved. Check your downloads.', true);
      } else if (act === 'share') {
        blob = pendingBlob; pendingBlob = null;
        if (!blob) blob = await toBlob(await makeCanvas());
        await navigator.share({ files: [new File([blob], fileName(), { type: 'image/png' })], title: 'Player of the Week' });
      } else if (act === 'copy') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': makeCanvas().then(toBlob) })]);
        say('Copied. Paste it into WhatsApp, Facebook or Discord.', true);
      }
    } catch (err) {
      if (act === 'share' && err && err.name === 'NotAllowedError' && blob) { pendingBlob = blob; say('Ready. Tap Share once more to send it.', true); }
      else if (!(err && err.name === 'AbortError')) { console.error(err); say('Could not make the picture: ' + ((err && err.message) || err), false); }
    }
    btns.forEach((b, i) => { b.disabled = false; b.textContent = old[i]; });
    busy = false;
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-fl-act]'); if (b && section.contains(b)) run(b.dataset.flAct); });

  // ---------------------------------------------------------------- when the tab opens
  function refreshData() {
    fillTeams();
    try {
      if (!leagueTouched && typeof settings !== 'undefined' && settings && settings.tournament_name && $('leagueIn').value !== settings.tournament_name) {
        $('leagueIn').value = settings.tournament_name; $('leagueOut').textContent = settings.tournament_name; fitAll();
      }
      if (!qrTouched && !$('qrIn').value && typeof PUBLIC_SITE_URL !== 'undefined' && PUBLIC_SITE_URL) { $('qrIn').value = PUBLIC_SITE_URL; setQR(PUBLIC_SITE_URL); }
    } catch (e) { /* optional extras only */ }
  }
  function onShow() { scale(); fitAll(); renderAll(); refreshData(); }
  new MutationObserver(() => { if (section.classList.contains('active')) onShow(); }).observe(section, { attributes: true, attributeFilter: ['class'] });
  // teams and the tournament name finish loading just after the panel opens, so look again while this tab is open
  setInterval(() => { if (section.classList.contains('active')) refreshData(); }, 1500);
  document.fonts.ready.then(() => { fitAll(); });
  scale();
})();
