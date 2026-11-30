/* Base partilhada: ligação em tempo real, sons de alarme, modelo do doente e curvas. */
(() => {
  'use strict';
  const cfg = window.SIM_CONFIG || {};
  // ?sala=nome abre uma sala separada (ensaios e testes sem mexer na sessão da formação).
  const ROOM = (new URLSearchParams(location.search).get('sala') || '').replace(/[^\w-]/g, '').slice(0, 30) || cfg.room || 'drager-sim';
  const BEDS = 12;

  /* ---------- Ligação ---------- */
  const handlers = [];
  let sendFn = () => {};
  let mode = 'local';
  const emit = m => { trackAc(m); handlers.forEach(h => { try { h(m); } catch (e) { console.error(e); } }); };
  function connect(onStatus) {
    onStatus = onStatus || (() => {});
    const wantsCloud = cfg.supabaseUrl && cfg.supabaseAnonKey;
    if (wantsCloud && window.supabase) {
      mode = 'supabase';
      try {
        const cl = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
        const ch = cl.channel(ROOM, { config: { broadcast: { self: false } } });
        ch.on('broadcast', { event: 'm' }, p => emit(p.payload));
        ch.subscribe(s => onStatus(s === 'SUBSCRIBED' ? 'ok' : (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') ? 'erro' : 'espera'));
        sendFn = m => { ch.send({ type: 'broadcast', event: 'm', payload: m }); };
      } catch (e) { console.error(e); onStatus('erro'); }
    } else if (wantsCloud) {
      onStatus('erro');
    } else {
      mode = 'local';
      if ('BroadcastChannel' in window) {
        const bc = new BroadcastChannel(ROOM);
        bc.onmessage = e => emit(e.data);
        sendFn = m => bc.postMessage(m);
      }
      onStatus('local');
    }
  }

  /* ---------- Som (padrões inspirados na IEC 60601-1-8) ---------- */
  let ac = null, cur = null, nextAt = 0, timer = null;
  const PAT = {
    high: { f: 698, d: 0.11, at: [0, .2, .4, .8, 1.0, 1.7, 1.9, 2.1, 2.5, 2.7], rep: 6.5 },
    med:  { f: 554, d: 0.17, at: [0, .3, .6], rep: 7 },
    low:  { f: 440, d: 0.2, at: [0, .35], rep: 16 }
  };
  function unlock() {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { console.error(e); }
  }
  function pulse(t, f, d) {
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.015);
    g.gain.setValueAtTime(0.22, t + d - 0.03);
    g.gain.linearRampToValueAtTime(0, t + d);
    g.connect(ac.destination);
    [[f, 1], [f * 2, .35], [f * 3, .18], [f * 4, .1]].forEach(([fr, a]) => {
      const o = ac.createOscillator(), og = ac.createGain();
      o.type = 'sine'; o.frequency.value = fr; og.gain.value = a;
      o.connect(og); og.connect(g); o.start(t); o.stop(t + d + .02);
    });
  }
  function tick() {
    if (!ac || !cur) return;
    const now = ac.currentTime;
    if (now >= nextAt) {
      const p = PAT[cur];
      p.at.forEach(o => pulse(now + 0.05 + o, p.f, p.d));
      nextAt = now + p.rep;
    }
  }
  /* Central de alarmes: enquanto estiver ligada (sinal a cada segundo), os outros aparelhos ficam só com sinais visuais. */
  let acSeen = 0, acOn = false, respectAc = true, badge = null;
  const acActive = () => acOn && Date.now() - acSeen < 4000;
  function trackAc(m) { if (m && m.k === 'ac') { acSeen = Date.now(); acOn = !!m.on; } }
  function updBadge() {
    if (!respectAc || !document.body) return;
    if (!badge) {
      badge = document.createElement('div'); badge.className = 'acbadge'; badge.hidden = true;
      badge.innerHTML = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2a4 4 0 0 0-4 4v3l-1.5 2h11L12 9V6a4 4 0 0 0-4-4zM6.5 13a1.5 1.5 0 0 0 3 0" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 2l12 12" stroke="currentColor" stroke-width="1.6"/></svg><span>Som na central de alarmes</span>';
      document.body.append(badge);
    }
    badge.hidden = !acActive();
  }
  setInterval(() => { updBadge(); const w = wanted; if (respectAc) { const p = acActive() ? null : w; if (p !== cur) { cur = null; setAlarm(w); } } }, 1000);
  let wanted = null;
  function setAlarm(prio) {
    wanted = prio || null;
    if (respectAc && acActive()) prio = null;
    if (prio === cur) return;
    const rank = { low: 1, med: 2, high: 3 };
    if (!cur || (prio && rank[prio] > rank[cur])) nextAt = 0;
    cur = prio || null;
    if (!cur) nextAt = 0;
    if (!timer) timer = setInterval(tick, 100);
  }

  /* ---------- Ecrã sempre ligado ---------- */
  let lock = null;
  async function wake() {
    try { if (navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); } catch (e) { /* sem suporte */ }
  }
  document.addEventListener('visibilitychange', () => { if (lock !== null && document.visibilityState === 'visible') wake(); });

  /* ---------- Modelo do doente ---------- */
  const SCEN = {
    normal: { label: 'Normal', sub: 'Sem alarmes', set: {}, alarm: null },
    taqui:  { label: 'Taquicardia', sub: 'HR 148, prioridade média', set: { hr: 148, rr: 22 }, alarm: { p: 'med', t: 'HR > 120' }, par: 'hr' },
    bradi:  { label: 'Bradicardia', sub: 'HR 38, prioridade média', set: { hr: 38 }, alarm: { p: 'med', t: 'HR < 45' }, par: 'hr' },
    dessat: { label: 'Dessaturação', sub: 'SpO₂ 82, prioridade alta', set: { spo2: 82, hr: 112, rr: 28 }, alarm: { p: 'high', t: 'SpO₂ < 85' }, par: 'spo2' },
    asys:   { label: 'Assistolia', sub: 'ECG plano, prioridade alta', set: { hr: 0, spo2: null, as: 18, ad: 12, co2: 8, rr: 0 }, alarm: { p: 'high', t: 'ASYSTOLE' }, par: 'hr', asys: true },
    sensor: { label: 'Sensor SpO₂ solto', sub: 'Alarme técnico, prioridade baixa', set: { spo2: null }, alarm: { p: 'low', t: 'SpO₂ sensor solto' }, par: 'spo2', off: 'spo2' }
  };
  const KEYS = ['hr', 'spo2', 'rr', 'as', 'ad', 'co2'];
  const JIT = { hr: 1.6, spo2: .5, rr: .6, as: 2, ad: 1.2, co2: .5 };
  function base(bed) {
    return {
      hr: 58 + (bed * 7) % 27, spo2: 95 + bed % 4, rr: 12 + (bed * 3) % 7,
      as: 108 + (bed * 9) % 30, ad: 62 + (bed * 5) % 16, co2: 34 + bed % 5,
      sys: 110 + (bed * 7) % 26, dia: 66 + (bed * 3) % 14
    };
  }
  class Patient {
    constructor(bed) { this.bed = bed; this.base = base(bed); this.v = { ...this.base }; this.scen = 'normal'; this.nibpAt = Date.now(); }
    setScen(s) { if (SCEN[s]) this.scen = s; }
    step() {
      const sc = SCEN[this.scen];
      const tgt = Object.assign({}, this.base, sc.set);
      KEYS.forEach(k => {
        if (tgt[k] === null) { this.v[k] = null; return; }
        let c = this.v[k]; if (c === null || c === undefined) c = tgt[k];
        let n = c + (tgt[k] - c) * 0.35;
        if (tgt[k] > 0 && Math.abs(tgt[k] - n) < 3) n += (Math.random() - .5) * JIT[k];
        if (tgt[k] === 0 && n < 1.5) n = 0;
        this.v[k] = n;
      });
      if (this.v.spo2 !== null) this.v.spo2 = Math.min(100, this.v.spo2);
    }
    snapshot(paused) {
      const v = this.v, sc = SCEN[this.scen], r = x => x === null ? null : Math.round(x);
      return {
        k: 'v', bed: this.bed, hr: r(v.hr), spo2: r(v.spo2), rr: r(v.rr), co2: r(v.co2),
        as: r(v.as), ad: r(v.ad), am: v.as === null ? null : Math.round((v.as + 2 * v.ad) / 3),
        sys: v.sys, dia: v.dia, map: Math.round((v.sys + 2 * v.dia) / 3), nibpAt: this.nibpAt,
        alarm: sc.alarm, par: sc.par || null, asys: !!sc.asys, off: sc.off || null, scen: this.scen,
        paused: paused || 0, t: Date.now()
      };
    }
  }

  /* ---------- Curvas ---------- */
  const g = (p, c, w, a) => a * Math.exp(-((p - c) ** 2) / (2 * w * w));
  const WAVE = {
    ecg: p => g(p, .16, .022, .1) + g(p, .33, .007, -.1) + g(p, .35, .009, 1) + g(p, .37, .008, -.22) + g(p, .6, .04, .25),
    pleth: p => { const q = (p + .82) % 1; return g(q, .22, .06, .95) + g(q, .45, .05, .28) + .05; },
    art: p => { const q = (p + .85) % 1; return Math.min(1, g(q, .17, .045, 1) + g(q, .38, .04, .3)); },
    co2: r => r < .06 ? r / .06 : r < .5 ? 1 + (r - .06) * .08 : r < .55 ? 1.035 * (1 - (r - .5) / .05) : 0
  };

  /* Desenho em varrimento, como no monitor: a curva avança e apaga à frente. */
  function sweep(cv, rows, src, secs, shared) {
    const c = cv.getContext('2d');
    let W = 0, H = 0, x = 0, last = [], acc = 0, prev = performance.now();
    // shared: { ph, owner } permite que várias curvas batam ao mesmo ritmo (só o dono avança a fase).
    const ph = shared ? shared.ph : { b: Math.random(), r: Math.random() };
    const leads = !shared || shared.owner;
    function size() {
      const dpr = window.devicePixelRatio || 1;
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.max(1, W * dpr); cv.height = Math.max(1, H * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H); x = 0; last = [];
    }
    const ro = new ResizeObserver(size); ro.observe(cv); size();
    const api = { reset: size };
    function frame(now) {
      const dt = Math.min(.1, (now - prev) / 1000); prev = now;
      const s = src();
      if (W > 0 && H > 0) {
        const speed = W / (secs || 5);
        acc += dt * speed;
        const rh = H / rows.length;
        c.lineWidth = 1.7; c.lineJoin = 'round'; c.lineCap = 'round';
        while (acc >= 1) {
          acc -= 1;
          if (s && leads) {
            ph.b = (ph.b + (s.hr || 0) / 60 / speed) % 1;
            ph.r = (ph.r + (s.rr || 0) / 60 / speed) % 1;
          }
          c.clearRect(x + 1, 0, 10, H);
          rows.forEach((r, i) => {
            const v = s ? r.fn(ph, s) : null;
            const top = i * rh + 6, h = rh - 12;
            const y = v === null ? null : top + h - (Math.max(r.min, Math.min(r.max, v)) - r.min) / (r.max - r.min) * h;
            if (y !== null && last[i] != null) {
              c.strokeStyle = r.color; c.beginPath(); c.moveTo(x, last[i]); c.lineTo(x + 1, y); c.stroke();
            }
            last[i] = y;
          });
          x += 1;
          if (x >= W) { x = 0; last = []; c.clearRect(0, 0, 11, H); }
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return api;
  }
  const n = () => (Math.random() - .5) * .03;
  const ROWS = {
    ecg: { label: 'ECG II', color: '#3fe36b', min: -.4, max: 1.15, fn: (p, s) => s.asys ? n() : WAVE.ecg(p.b) + n() },
    pleth: { label: 'SpO₂', color: '#f2f4f7', min: 0, max: 1.1, fn: (p, s) => s.off === 'spo2' || s.spo2 === null ? null : s.asys ? .05 : WAVE.pleth(p.b) },
    art: { label: 'ART', color: '#ff4a4a', min: 0, max: 160, fn: (p, s) => s.as === null ? null : s.ad + (s.as - s.ad) * (s.asys ? 0 : WAVE.art(p.b)) },
    co2: { label: 'CO₂', color: '#ffe14d', min: 0, max: 50, fn: (p, s) => (s.co2 || 0) * (s.rr ? WAVE.co2(p.r) : 0) }
  };

  const pad = x => String(x).padStart(2, '0');
  const clock = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
  const fmt = x => (x === null || x === undefined) ? '---' : String(x);
  // Nome do doente como aparece nos ecrãs (o M540 é que o define).
  const patName = d => !d ? '' : d.discharged ? '---' : (d.name || 'Doente ' + String(d.bed).padStart(2, '0'));

  /* ---------- Avarias da consola do formador ---------- */
  // A consola envia {k:'fault', rev, f:{1:{bed,cause},2:…,3:…}}; cada aparelho guarda o último estado.
  let faults = { rev: -1, f: {} };
  const faultCbs = [];
  handlers.push(m => {
    if (!m || m.k !== 'fault' || m.rev === faults.rev) return;
    const prev = faults.f;
    faults = { rev: m.rev, f: m.f || {} };
    faultCbs.forEach(cb => { try { cb(faults.f, prev); } catch (e) { console.error(e); } });
  });
  const fault = (n, bed) => { const x = faults.f[n]; return x && (bed === undefined || x.bed === bed) ? x.cause : null; };
  // A Central (e quem depende dela) só vê monitores da UCI 1 e da sub-rede certa.
  const NET = '10.20.1.';
  // A central (ICS) só vê monitores da UCI 1, na sub-rede certa e com Enable ICS ativo.
  const visible = m => !m.ip || (m.unit === 'UCI 1' && String(m.ip).startsWith(NET) && m.ics !== false);

  window.SIM = {
    BEDS, SCEN, Patient, ROWS, sweep, connect, wake, clock, fmt, patName,
    fault, faults: () => faults.f, onFault: cb => faultCbs.push(cb), visible, NET,
    on: h => handlers.push(h),
    acActive, ownsAlarmSound: () => { respectAc = false; },
    send: m => sendFn(m),
    mode: () => mode,
    audio: { unlock, setAlarm }
  };
})();

/* iPhone: sugere abrir como app de ecrã principal (sem barras do Safari). */
(() => {
  const ios = /iP(hone|od|ad)/.test(navigator.platform) || (navigator.userAgent.includes('Mac') && 'ontouchend' in document);
  const standalone = window.navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  if (standalone) document.documentElement.classList.add('standalone');
  if (ios && !standalone) document.querySelectorAll('.iostip').forEach(el => { el.hidden = false; });
  // O nome do ícone leva a cama, para cada telemóvel saber qual é o seu.
  const cama = new URLSearchParams(location.search).get('cama');
  const t = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (t && cama) t.content = t.content + ' Cama ' + cama;
})();
