/* ¿Pasó el camión? · Botón flotante y modal con el registro vecinal de recolección. */
(() => {
  'use strict';
  const REPOSITORY = 'Javierinc/uv-94a-piedra-azul-cantu';
  const START = '2026-12-01';   // Inicio del registro vecinal
  const WINDOW = 14;            // Días visibles hacia atrás y hacia adelante
  const NORMAL = 4;             // Espera normal: 3 días (lun→jue) o 4 (jue→lun)
  const assets = new URL('./', document.currentScript.src);
  const dataURL = location.protocol === 'file:'
    ? 'https://raw.githubusercontent.com/' + REPOSITORY + '/main/recoleccion.json'
    : new URL('recoleccion.json', document.baseURI).href;

  /* ---------- Íconos (Material Icons de Google, Apache 2.0) ---------- */
  const PATHS = {
    check: '<path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>',
    close: '<path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>',
    flag: '<path d="M14.4 6 14 4H5v17h2v-7h5.6l.4 2h7V6z"/>',
    priority: '<circle cx="12" cy="19" r="2"/><path d="M10 3h4v12h-4z"/>',
    schedule: '<path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/>',
    left: '<path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"/>',
    right: '<path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/>'
  };
  const ic = name => name ? `<svg class="rcm-i" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>` : '';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /* ---------- Fechas (siempre en hora de Chile) ---------- */
  const DAY = 864e5;
  const utc = s => new Date(s + 'T00:00:00Z');
  const iso = d => d.toISOString().slice(0, 10);
  const add = (s, n) => iso(new Date(utc(s).getTime() + n * DAY));
  const diff = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
  const isSched = s => [1, 4].includes(utc(s).getUTCDay());
  const F = o => new Intl.DateTimeFormat('es-CL', {timeZone: 'UTC', ...o});
  const fWd = F({weekday: 'long'}), fWs = F({weekday: 'short'}), fMs = F({month: 'short'}), fDM = F({day: 'numeric', month: 'long'});
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const wd = s => fWd.format(utc(s));
  const ws = s => fWs.format(utc(s)).replace('.', '');
  const ms = s => fMs.format(utc(s)).replace('.', '');
  const dn = s => utc(s).getUTCDate();
  const dm = s => fDM.format(utc(s));
  const short = s => cap(ws(s)) + ' ' + dn(s) + ' ' + ms(s);
  const days = n => n + ' ' + (n === 1 ? 'día' : 'días');
  const rel = (s, today) => {
    const d = diff(s, today);
    return d === 0 ? 'hoy' : d === 1 ? 'ayer' : d === -1 ? 'mañana' : d > 0 ? 'hace ' + d + ' días' : 'en ' + (-d) + ' días';
  };
  const gapLevel = n => n <= NORMAL ? '' : n <= 6 ? 'warn' : 'bad';
  function chileToday() {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit'})
      .formatToParts(new Date()).map(p => [p.type, p.value]));
    return parts.year + '-' + parts.month + '-' + parts.day;
  }
  // En desarrollo local se puede revisar otro día con ?hoy=AAAA-MM-DD
  function today() {
    const local = ['localhost', '127.0.0.1', ''].includes(location.hostname);
    const forced = new URLSearchParams(location.search).get('hoy');
    return local && /^\d{4}-\d\d-\d\d$/.test(forced || '') && forced >= START ? forced : chileToday();
  }

  /* ---------- Datos ---------- */
  let data = null, current = null;
  async function load() {
    const response = await fetch(dataURL, {cache: 'no-store'});
    if (!response.ok) throw Error('Sin acceso al registro');
    const json = await response.json();
    if (!json || json.version !== 1 || typeof json.jornadas !== 'object' || typeof json.feriados !== 'object') throw Error('Formato desconocido');
    return {holidays: json.feriados, records: json.jornadas};
  }

  /* ---------- Motor ---------- */
  // Cada lunes o jueves es un turno. El atraso se cuenta desde ese día, sea o no feriado.
  function buildTurns(now) {
    const turns = [];
    for (let s = START; s <= add(now, WINDOW + 7); s = add(s, 1)) {
      if (!isSched(s)) continue;
      const t = {sched: s, holiday: data.holidays[s] || null}, r = data.records[s];
      if (r?.fechaRetiro && r.fechaRetiro <= now) {
        Object.assign(t, {fecha: r.fechaRetiro, res: r.resultado, partial: r.estado === 'parcial', delay: diff(s, r.fechaRetiro)});
        t.state = t.delay > 0 ? 'late' : 'ontime';
      } else if (r?.estado === 'no_paso' && r.verificadoEl <= now) {
        t.state = 'missed';
      } else {
        const avisos = (r?.observaciones || []).filter(o => o.fecha <= now);
        const confirmado = avisos.some(o => o.hecho === 'sin-paso')
          || (r?.estado === 'sin_paso_en_turno' && r.verificadoEl <= now);
        const comprobaciones = avisos.filter(o => o.hecho === 'aun-sin-paso').map(o => o.fecha);
        if (r?.estado === 'pendiente' && r.verificadoEl <= now) comprobaciones.push(r.verificadoEl);
        t.verificado = comprobaciones.sort().at(-1);
        if (confirmado) {
          t.state = 'missed';
        } else if (t.verificado) {
          t.state = 'overdue';
          t.delay = diff(s, t.verificado);
        } else t.state = s > now ? 'future' : s === now ? 'today' : 'unknown';
      }
      turns.push(t);
    }
    return turns;
  }
  function status(now) {
    const turns = buildTurns(now);
    const picks = turns.filter(t => t.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const reciente = turns.filter(t => t.sched <= now).at(-1);
    const overdue = reciente?.state === 'overdue' ? reciente : null;
    const dueToday = turns.find(t => t.state === 'today');
    const upcoming = turns.find(t => t.state === 'future');
    const last = picks.at(-1), prev = picks.at(-2);
    let level = 'ok';
    if (overdue) level = overdue.delay >= 2 ? 'alert' : 'warn';
    else if (reciente?.state === 'missed') level = 'alert';
    else if (dueToday) level = dueToday.holiday ? 'holiday' : 'today';
    return {today: now, turns, picks, last, prev, reciente, overdue, dueToday, upcoming, level};
  }

  /* ---------- Botón flotante ---------- */
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'rcm-fab';
  fab.setAttribute('aria-haspopup', 'dialog');
  fab.setAttribute('aria-controls', 'rcm-dialog');
  fab.innerHTML = `
    <span class="rcm-fab-tip" aria-hidden="true">¿Pasó el camión?</span>
    <span class="rcm-fab-stage" aria-hidden="true">
      <svg class="rcm-scene rcm-back" viewBox="-16 -24 232 156" focusable="false"></svg>
      <picture class="rcm-truck"><source srcset="${assets}camion.webp" type="image/webp"><img src="${assets}camion.png" alt="" width="320" height="205" decoding="async"></picture>
      <svg class="rcm-scene rcm-front" viewBox="-16 -24 232 156" focusable="false"></svg>
    </span>
    <span class="rcm-sr" id="rcm-fab-label">¿Pasó el camión de la basura? Ver retiros</span>`;
  fab.setAttribute('aria-labelledby', 'rcm-fab-label');

  /* ---------- Calle del botón: basura según el registro ---------- */
  // Se cuenta desde el último retiro con fecha en recoleccion.json. Si se llevaron todo,
  // la calle queda limpia; si quedó basura o pasó solo por algunos tramos, queda un poco
  // y aparece el perro. Cada día sin un retiro nuevo suma basura; con 5 o 6 días llegan
  // las moscas y desde 7, el olor, los mismos cortes que usa el modal.
  const bag = (x, y, s, r) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M-7 0C-9-6-7-12-2-13h4c5 1 7 7 5 13z" fill="#3d4a3d" stroke="#1f2a1f" stroke-width=".8"/><path d="M-2-13 0-17 2-13" fill="#3d4a3d" stroke="#1f2a1f" stroke-width=".8"/><path d="M-4-8q4-2 8 0" stroke="#5b6a5b" stroke-width=".8" fill="none"/></g>`;
  const LITTER_SHAPES = {
    paper: '<path d="M-3-2 1-3 3 0 1 3-2 2z" fill="#f1efe8" stroke="#888780" stroke-width=".5"/>',
    can: '<rect x="-3" y="-1.5" width="6" height="3" rx=".6" fill="#e24b4a"/><rect x="2" y="-1.5" width="1" height="3" fill="#d3d1c7"/>',
    bottle: '<path d="M-4-1.2h6l1 .6h2v1.2H3l-1 .6h-6z" fill="#9fe1cb" stroke="#1d9e75" stroke-width=".5"/>',
    peel: '<path d="M-4 0q4 3 8 0-4 1.5-8 0z" fill="#fac775" stroke="#ba7517" stroke-width=".5"/>',
    box: '<rect x="-4" y="-2.5" width="8" height="5" fill="#d9b48a" stroke="#a0703c" stroke-width=".5"/><path d="M-4 0h8" stroke="#a0703c" stroke-width=".4"/>',
    scrap: '<ellipse rx="2.2" ry="1.4" fill="#f0997b" stroke="#d85a30" stroke-width=".4"/>',
    plastic: '<path d="M-3 1q-1-4 3-3 3-2 3 3z" fill="#fff" stroke="#888780" stroke-width=".5"/>'
  };
  const litter = (k, x, y, r, s = 1.5) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${LITTER_SHAPES[k]}</g>`;
  // Orden en que aparecen los restos y las bolsas a medida que pasan los días.
  const LITTER = [['paper',158,101,10],['can',178,112,80],['peel',138,110,0],['box',190,103,-12],['scrap',166,108,0],['bottle',116,114,-8],['paper',98,101,30],['plastic',50,110,0],['can',34,113,70],['paper',84,116,-20],['scrap',150,116,0],['box',62,101,15],['bottle',194,115,10],['paper',8,112,0],['peel',22,104,40],['plastic',128,101,0]];
  const PILE = [[166,112,1,-4],[182,112,1,6],[174,102,.95,2],[192,112,.9,-8],[158,112,.9,8],[184,102,.9,-6]];
  const FLIES = [[170,82],[186,78],[14,96],[160,90]];
  function calle(st) {
    const desde = st.last?.fecha || START;
    const dias = Math.max(0, diff(desde, st.today));
    const quedo = !!st.last && (st.last.res === 'quedo_basura' || st.last.partial);
    const nivel = gapLevel(dias);
    // El camión no ha pasado si el último lunes o jueves no tiene retiro y ya terminó,
    // o si un vecino avisó que no pasaba. El mismo día de retiro todavía puede pasar.
    const r = st.reciente;
    const ausente = !!r && !r.fecha && (r.sched < st.today || ['missed', 'overdue'].includes(r.state));
    return {
      dias, quedo, nivel, ausente,
      bolsas: Math.min(PILE.length, (quedo ? 1 : 0) + dias),
      restos: Math.min(LITTER.length, (quedo ? 3 : 0) + (dias >= 2 ? Math.round((dias - 1) * 1.7) : 0)),
      perro: quedo || dias >= 3,
      moscas: nivel === 'bad' ? 4 : nivel === 'warn' ? 2 : 0,
      olor: nivel === 'bad'
    };
  }
  // Dos capas: atrás la calzada por donde va el camión; adelante la vereda con la basura.
  function drawStreet(c) {
    let back = '<rect x="-16" y="60" width="232" height="36" fill="#f4f7fb"/><g class="rcm-dash">';
    for (let i = 0; i < 12; i++) back += `<rect x="${i * 24 - 16}" y="76" width="12" height="2.5" rx="1" fill="#a9bdd0"/>`;
    back += '</g><rect x="-16" y="96" width="232" height="36" fill="#eef2f7"/><path d="M-16 96h232" stroke="#c6d3e1" stroke-width="1.5"/>';
    if (c.ausente) back += '<g class="rcm-ghost" fill="none" stroke="#5f6f80" stroke-width="2.6" stroke-dasharray="6 4" stroke-linejoin="round"><path d="M54 84V42q0-4 4-4h58v46"/><path d="M116 50h18l13 16v18h-31"/><path d="M122 54h11l8 11h-19z"/><circle cx="72" cy="89" r="7.5"/><circle cx="133" cy="89" r="7.5"/><path d="M54 84h11m14 0h47"/></g>';
    else if (!c.perro) back += '<g class="rcm-sp" stroke="#a9bdd0" stroke-width="3" stroke-linecap="round"><path d="M22 50h18"/><path d="M14 62h26"/><path d="M26 74h16"/></g>';
    let front = LITTER.slice(0, c.restos).map(l => litter(...l)).join('');
    front += PILE.slice(0, c.bolsas).map(p => bag(...p)).join('');
    // El perro come en la bolsa rota, en los restos del centro y en el montón de bolsas.
    if (c.perro) front += `<g transform="translate(12 113) rotate(-70)"><path d="M-7 0C-9-6-7-12-2-13l6-1-3 4 5-2 1 12z" fill="#3d4a3d" stroke="#1f2a1f" stroke-width=".8"/></g>${litter('scrap', 6, 110, 0, 1.3)}${litter('paper', 4, 114, 20, 1.3)}${litter('peel', 10, 108, -30, 1.2)}
      ${litter('scrap', 92, 112, 10, 1.4)}${litter('paper', 100, 114, -25, 1.3)}${litter('peel', 86, 115, 15, 1.2)}
      <g transform="translate(0 20)"><g class="rcm-walk"><g class="rcm-face"><rect x="4" y="52" width="46" height="42" fill="none"/><g class="rcm-dog"><path class="rcm-tail" d="M40 72q6-4 7-11" stroke="#8a5a2b" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      <rect x="22" y="76" width="2.8" height="16" rx="1" fill="#8a5a2b"/><rect x="27" y="77" width="2.8" height="15" rx="1" fill="#6b4422"/><rect x="34" y="77" width="2.8" height="15" rx="1" fill="#6b4422"/><rect x="38" y="76" width="2.8" height="16" rx="1" fill="#8a5a2b"/>
      <ellipse cx="31" cy="74" rx="11" ry="6" fill="#b07a42"/><ellipse cx="34" cy="73" rx="4" ry="3" fill="#8a5a2b"/>
      <g class="rcm-head"><path d="M22 71q-4 5-4 11" stroke="#b07a42" stroke-width="6" fill="none" stroke-linecap="round"/><ellipse cx="16.5" cy="84" rx="5" ry="3.8" fill="#b07a42"/><ellipse cx="12" cy="86.5" rx="3" ry="2" fill="#c99a63"/><circle cx="10" cy="86.8" r=".9" fill="#2c2c2a"/><path d="M18.5 81q3.5 1 2.5 6-2-2-3-4z" fill="#6b4422"/><circle cx="15.5" cy="82.6" r=".8" fill="#2c2c2a"/></g></g></g></g></g>`;
    front += FLIES.slice(0, c.moscas).map(([x, y], i) => `<g class="rcm-fly" style="animation-delay:${-i * .37}s"><circle cx="${x}" cy="${y}" r="1.8" fill="#2c2c2a"/><ellipse cx="${x - 1.6}" cy="${y - 1.8}" rx="1.5" ry=".9" fill="#b4b2a9"/></g>`).join('');
    if (c.olor) front += [168, 180, 192].map((x, i) => `<path class="rcm-stink" style="animation-delay:${i * .5}s" d="M${x} 86q-3-4 0-8t0-8" stroke="#97c459" stroke-width="1.6" fill="none" stroke-linecap="round"/>`).join('');
    fab.classList.toggle('is-away', c.ausente);
    fab.querySelector('.rcm-back').innerHTML = back;
    fab.querySelector('.rcm-front').innerHTML = front;
  }

  /* ---------- Modal ---------- */
  const dialog = document.createElement('dialog');
  dialog.id = 'rcm-dialog';
  dialog.setAttribute('aria-labelledby', 'rcm-title');
  dialog.innerHTML = `
    <div class="rcm-top">
      <div><h2 id="rcm-title">Recolección de basura</h2><p>En Piedra Azul–Cantú, los días de retiro son <b>lunes y jueves</b>.</p></div>
      <button type="button" class="rcm-close" aria-label="Cerrar">${ic('close')}</button>
    </div>
    <div class="rcm-body" id="rcm-body"><p class="rcm-state" role="status">Cargando el registro…</p></div>`;

  const body = () => dialog.querySelector('#rcm-body');
  const $ = sel => dialog.querySelector(sel);

  function renderAll() {
    current = status(today());
    const st = current;
    body().innerHTML = `
      <div class="rcm-card rcm-lvl-${st.level}">
        <div class="rcm-now" id="rcm-now"></div>
        <div class="rcm-tl-head">
          <div><b>Últimos y próximos retiros</b><small id="rcm-range"></small></div>
          <div class="rcm-tl-btns">
            <button type="button" id="rcm-prev" aria-label="Ver días anteriores">${ic('left')}</button>
            <button type="button" class="rcm-txt" id="rcm-go-today">Hoy</button>
            <button type="button" id="rcm-next" aria-label="Ver días siguientes">${ic('right')}</button>
          </div>
        </div>
        <div class="rcm-scroll" id="rcm-scroll" tabindex="0" aria-label="Línea de retiros. Desliza para ver más días."><div class="rcm-tl" id="rcm-tl" role="list"></div></div>
        <div class="rcm-key">${[['ok','check','Pasó a tiempo'],['late','check','Pasó con atraso'],['bad','close','No pasó'],['hol','flag','No pasó en feriado'],['pending','priority','Sin paso al comprobar'],['plan','schedule','Por venir'],['plan','schedule','Sin reporte']]
          .map(([c, i, t]) => `<span><i class="rcm-dot ${c}">${ic(i)}</i>${t}</span>`).join('')}
          <span><i class="rcm-ln" style="background:var(--rcm-late)"></i>Más de 4 días entre reportes de paso</span>
          <span><i class="rcm-ln" style="background:var(--rcm-bad)"></i>7 días o más</span>
        </div>
        <div class="rcm-trio" id="rcm-trio"></div>
      </div>
      <b class="rcm-st-title">Cómo ha cumplido el camión</b>
      <p class="rcm-st-sub" id="rcm-st-range"></p>
      <div id="rcm-stats"></div>
      <p class="rcm-rule"><b>Cómo contamos.</b> Cada lunes y jueves corresponde un retiro. El atraso se cuenta desde el turno hasta el día en que se observó el paso del camión. Un turno sin información queda como «Sin reporte». Si se informa que el camión faltó, ese día queda como «No pasó». Si después llega, mostramos el retiro en su fecha real y el turno cuenta una sola vez como «Con atraso». Los feriados aparecen en el calendario.</p>`;
    renderNow(st); renderLine(st); renderTrio(st); renderStats(st);
    const scroller = $('#rcm-scroll');
    scroller.addEventListener('scroll', updateBtns, {passive: true});
    $('#rcm-prev').onclick = () => scroller.scrollBy({left: -colWidth() * 2});
    $('#rcm-next').onclick = () => scroller.scrollBy({left: colWidth() * 2});
    $('#rcm-go-today').onclick = () => goToday(true);
  }

  function renderNow(st) {
    const {today: now, last, overdue, dueToday, upcoming} = st;
    let title, text;
    if (overdue) {
      title = `Aún no había pasado el ${wd(overdue.verificado)} ${dm(overdue.verificado)}`;
      text = `Turno del ${wd(overdue.sched)} ${dm(overdue.sched)}. Última comprobación vecinal.`;
    } else if (st.reciente?.state === 'missed') {
      title = `No pasó el ${wd(st.reciente.sched)} ${dm(st.reciente.sched)}`;
      text = 'Sin retiro posterior registrado para ese turno.';
    } else if (dueToday && dueToday.holiday) {
      title = 'Hoy toca retiro y es feriado';
      text = `${esc(dueToday.holiday)}. Todavía no hay reporte de paso.`;
    } else if (dueToday) {
      title = 'Hoy toca retiro · sigue a tiempo';
      text = 'Todavía no hay reporte de que haya pasado.';
    } else {
      title = st.reciente?.state === 'unknown' ? 'Último turno sin reporte' : 'Último turno registrado';
      text = upcoming ? `Próximo retiro: ${wd(upcoming.sched)} ${dm(upcoming.sched)}${upcoming.holiday ? ', pero es feriado' : ''}.` : '';
    }
    $('#rcm-now').innerHTML = `
      <div class="rcm-last"><span class="rcm-k">Último retiro</span>${last
        ? `<b>${cap(wd(last.fecha))} ${dm(last.fecha)}</b><span class="rcm-ago">${cap(rel(last.fecha, now))}</span>`
        : '<b>Sin reportes aún</b>'}</div>
      <p class="rcm-msg" role="status"><strong>${title}</strong><span>${text}</span></p>`;
  }

  /* ---------- Línea ---------- */
  function buildNodes(st) {
    const {today: now, turns, picks} = st;
    const from = add(now, -WINDOW) < START ? START : add(now, -WINDOW), to = add(now, WINDOW);
    const map = new Map(), node = d => { if (!map.has(d)) map.set(d, {date: d, picks: []}); return map.get(d); };
    turns.forEach(t => { if (t.sched >= from && t.sched <= to) node(t.sched).turn = t; });
    picks.forEach(p => { if (p.fecha >= from && p.fecha <= to) node(p.fecha).picks.push(p); });
    node(now).isToday = true;
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  }
  function limpieza(resultado) {
    return resultado === 'retiro_total' ? 'se llevaron todo' : resultado === 'quedo_basura' ? 'quedó basura' : '';
  }
  function describe(n) {
    if (n.picks.length) {
      const p = n.picks[0];
      const sub = [p.partial ? 'solo algunos tramos' : '', limpieza(p.res)].filter(Boolean).join(' · ');
      if (p.delay > 0) return {dot: 'late', icon: 'check', cls: 'late', lbl: 'Pasó con atraso', sub: [days(p.delay) + ' de atraso', sub].filter(Boolean).join(' · '), aria: `tocaba el ${wd(p.sched)} ${dn(p.sched)}`};
      return {dot: 'ok', icon: 'check', cls: 'ok', lbl: 'Pasó', sub};
    }
    const t = n.turn;
    if (t) {
      if (t.state === 'late') return t.holiday ? {dot: 'hol', icon: 'flag', cls: 'hol', lbl: 'No pasó', sub: 'feriado'} : {dot: 'bad', icon: 'close', cls: 'bad', lbl: 'No pasó', sub: 'pasó el ' + ws(t.fecha)};
      if (t.state === 'missed') return t.holiday ? {dot: 'hol', icon: 'flag', cls: 'hol', lbl: 'No pasó', sub: 'feriado'} : {dot: 'bad', icon: 'close', cls: 'bad', lbl: 'No pasó', sub: ''};
      if (t.state === 'overdue') return {dot: 'pending', icon: 'priority', cls: 'bad', lbl: 'Aún no pasaba', sub: 'al ' + short(t.verificado)};
      if (t.state === 'unknown') return {dot: 'plan', icon: 'schedule', cls: 'plan', lbl: 'Sin reporte', sub: t.holiday ? 'feriado' : ''};
      if (t.state === 'today') return t.holiday ? {dot: 'hol', icon: 'flag', cls: 'hol', lbl: 'Toca hoy', sub: 'feriado'} : {dot: 'plan', icon: 'schedule', cls: 'plan', lbl: 'Toca hoy', sub: ''};
      if (t.state === 'future') return t.holiday ? {dot: 'hol-future', icon: 'flag', cls: 'hol', lbl: 'Por venir', sub: 'feriado'} : {dot: 'plan', icon: 'schedule', cls: 'plan', lbl: 'Por venir', sub: ''};
    }
    return {dot: 'today', icon: '', cls: '', lbl: '', sub: ''};
  }
  let nodes = [];
  function renderLine(st) {
    nodes = buildNodes(st);
    let lastMonth = '';
    $('#rcm-tl').innerHTML = nodes.map(n => {
      const d = describe(n), mo = ms(n.date) !== lastMonth ? ms(n.date) : '';
      lastMonth = ms(n.date);
      const aria = [cap(wd(n.date)) + ' ' + dm(n.date), n.isToday ? 'hoy' : '', d.lbl, d.sub, d.aria].filter(Boolean).join(', ');
      return `<div class="rcm-col${n.isToday ? ' is-today' : ''}" data-date="${n.date}" role="listitem" aria-label="${aria}">
        <span class="rcm-tag">${n.isToday ? 'HOY' : ''}</span>
        <span class="rcm-wd">${ws(n.date)}</span><span class="rcm-dn">${dn(n.date)}</span><span class="rcm-mo">${mo}</span>
        <div class="rcm-dot-row"><span class="rcm-dot ${d.dot}" aria-hidden="true">${ic(d.icon)}</span></div>
        <span class="rcm-lbl ${d.cls}">${d.lbl}${d.sub ? `<small>${d.sub}</small>` : ''}</span>
      </div>`;
    }).join('');
  }
  // Destaca los intervalos largos entre dos retiros registrados.
  // Necesita el modal abierto para medir las posiciones.
  function drawRail() {
    const tl = $('#rcm-tl');
    if (!tl || !dialog.open || !nodes.length) return;
    tl.querySelectorAll('.rcm-rail,.rcm-pill').forEach(e => e.remove());
    const box = tl.getBoundingClientRect();
    const at = date => {
      const r = tl.querySelector(`.rcm-col[data-date="${date}"] .rcm-dot`).getBoundingClientRect();
      return {x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top};
    };
    const st = current, first = at(nodes[0].date), last = at(nodes.at(-1).date), now = at(st.today), y = first.y;
    const seg = (cls, x1, x2) => {
      const e = document.createElement('span');
      e.className = 'rcm-rail ' + cls;
      e.style.cssText = `left:${x1}px;width:${Math.max(0, x2 - x1)}px;top:${y}px`;
      tl.append(e);
    };
    seg('', first.x, now.x);
    seg('future', now.x, last.x);
    const stops = st.picks.map(p => p.fecha).filter(f => f <= st.today);
    const inRange = d => d >= nodes[0].date && d <= nodes.at(-1).date;
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1], b = stops[i], n = diff(a, b), lvl = gapLevel(n);
      if (!lvl || !inRange(b)) continue;
      const x1 = inRange(a) ? at(a).x : first.x, x2 = at(b).x;
      seg(lvl, x1, x2);
      const pill = document.createElement('span');
      pill.className = 'rcm-pill ' + lvl;
      pill.textContent = `${days(n)} entre pasos registrados`;
      pill.style.cssText = `left:${(x1 + x2) / 2}px;top:${y - 26}px`;
      tl.append(pill);
    }
    const scroller = $('#rcm-scroll');
    $('#rcm-range').textContent = `${dn(nodes[0].date)} ${ms(nodes[0].date)} – ${dn(nodes.at(-1).date)} ${ms(nodes.at(-1).date)}`
      + (scroller.scrollWidth > scroller.clientWidth + 4 ? ' · desliza para ver más' : '');
  }
  const colWidth = () => $('.rcm-col')?.offsetWidth || 80;
  function goToday(smooth) {
    const scroller = $('#rcm-scroll'), col = $('.rcm-col.is-today');
    if (!scroller || !col) return;
    // Hoy queda a la derecha, con el próximo retiro todavía a la vista.
    const target = col.offsetLeft - scroller.clientWidth + colWidth() * 2.6;
    scroller.scrollTo({left: Math.max(0, target), behavior: smooth ? 'smooth' : 'instant'});
    updateBtns();
  }
  function updateBtns() {
    const scroller = $('#rcm-scroll');
    if (!scroller) return;
    const max = scroller.scrollWidth - scroller.clientWidth - 2;
    $('#rcm-prev').disabled = scroller.scrollLeft <= 2;
    $('#rcm-next').disabled = scroller.scrollLeft >= max;
  }

  /* ---------- Anterior · Último · Próximo ---------- */
  function chipFor(t) {
    if (t.state === 'ontime') return `<span class="rcm-chip ok">${ic('check')}A tiempo</span>`;
    if (t.state === 'late') return `<span class="rcm-chip late">${days(t.delay)} de atraso${t.holiday ? ' · feriado' : ''}</span>`;
    return '';
  }
  function renderTrio(st) {
    const {today: now, last, prev, overdue, dueToday, upcoming} = st;
    const box = (k, date, chip, cls = '') => `<div class="${cls}"><span class="rcm-k">${k}</span><b>${date ? short(date) : '—'}</b>${chip}</div>`;
    let next = '';
    if (overdue) next = box('Pendiente', overdue.sched, `<span class="rcm-chip bad">Al ${short(overdue.verificado)}</span>`, 'is-pending');
    else if (dueToday && dueToday.holiday) next = box('Próximo', now, '<span class="rcm-chip hol">Hoy · feriado</span>');
    else if (dueToday) next = box('Próximo', now, `<span class="rcm-chip plan">${ic('schedule')}Hoy</span>`);
    else if (upcoming) next = box('Próximo', upcoming.sched, upcoming.holiday ? `<span class="rcm-chip hol">${ic('flag')}Feriado</span>` : `<span class="rcm-chip plan">${cap(rel(upcoming.sched, now))}</span>`);
    $('#rcm-trio').innerHTML = box('Anterior', prev && prev.fecha, prev ? chipFor(prev) : '') + box('Último', last && last.fecha, last ? chipFor(last) : '') + next;
  }

  /* ---------- Estadísticas ---------- */
  function renderStats(st) {
    const {today: now, turns, picks} = st;
    const monday = add(now, -((utc(now).getUTCDay() + 6) % 7));
    const from = add(monday, -49) < START ? START : add(monday, -49);
    const ts = turns.filter(t => t.sched >= from && t.sched <= now && !(t.state === 'today' && !t.holiday));
    const count = k => ts.filter(t => t.state === k).length;
    const late = ts.filter(t => t.state === 'late');
    const holLate = late.filter(t => t.holiday);
    const notPassed = count('missed');
    const extra = late.reduce((suma, t) => suma + t.delay, 0);
    const total = count('ontime') + late.length + notPassed;
    $('#rcm-st-range').textContent = from === START ? `Desde que comenzó el registro, el ${dm(START)}` : `Últimas 8 semanas · desde el ${dm(from)}`;
    const kpi = (n, label, sub, color) => `<div class="rcm-kpi"><b style="color:${color}">${n}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
    const weeks = [];
    for (let w = 0; w < 8; w++) {
      const mon = add(monday, -7 * w);
      if (add(mon, 3) < START) break;
      weeks.push(`<div class="rcm-wk"><span class="rcm-w">Semana del ${dn(mon)} ${ms(mon)}</span>${dayCell(mon, st)}${dayCell(add(mon, 3), st)}</div>`);
    }
    $('#rcm-stats').innerHTML = `
      <div class="rcm-kpis">
        ${kpi(count('ontime') + ' de ' + total, 'a tiempo', 'pasó el día que tocaba', 'var(--rcm-ok)')}
        ${kpi(late.length, 'con atraso', holLate.length ? `pasó otro día · ${holLate.length} en turnos feriados` : 'pasó otro día', 'var(--rcm-late)')}
        ${kpi(notPassed, 'no pasó', 'turnos informados sin retiro posterior', 'var(--rcm-bad)')}
        ${kpi(longestGap(picks, from, now), 'días', 'máximo entre pasos registrados', 'var(--rcm-ink)')}
      </div>
      ${extra ? `<div class="rcm-callout"><b>${extra}</b><p><strong>${extra === 1 ? 'día de atraso' : 'días de atraso'}</strong> en retiros registrados.</p></div>` : ''}
      <div class="rcm-weeks"><div class="rcm-wk-head"><span>Semana</span><span>Lunes</span><span>Jueves</span></div>${weeks.join('')}</div>`;
  }
  function longestGap(picks, from, to) {
    const f = picks.map(p => p.fecha);
    let best = 0;
    for (let i = 1; i < f.length; i++) if (f[i] >= from && f[i] <= to) best = Math.max(best, diff(f[i - 1], f[i]));
    return best;
  }
  function dayCell(date, st) {
    const t = st.turns.find(u => u.sched === date);
    const label = `<span class="rcm-d">${dn(date)}<small> ${ws(date)}</small></span>`;
    if (date < START || !t) return `<div class="rcm-day">${label}<span class="rcm-chip mute">Sin registro</span></div>`;
    let chip, x = '';
    switch (t.state) {
      case 'ontime': chip = `<span class="rcm-chip ok">${ic('check')}A tiempo</span>`; break;
      case 'late': chip = t.holiday ? `<span class="rcm-chip hol">${ic('flag')}No pasó · feriado</span>` : `<span class="rcm-chip bad">${ic('close')}No pasó</span>`; x = `<span class="rcm-x late">pasó el ${wd(t.fecha)}, con ${days(t.delay)} de atraso</span>`; break;
      case 'missed': chip = t.holiday ? `<span class="rcm-chip hol">${ic('flag')}No pasó · feriado</span>` : `<span class="rcm-chip bad">${ic('close')}No pasó</span>`; break;
      case 'overdue': chip = `<span class="rcm-chip bad">${ic('priority')}Aún no pasaba</span>`; x = `<span class="rcm-x">al ${short(t.verificado)}</span>`; break;
      case 'unknown': chip = `<span class="rcm-chip mute">Sin reporte${t.holiday ? ' · feriado' : ''}</span>`; break;
      case 'today': chip = t.holiday ? `<span class="rcm-chip hol">${ic('flag')}Feriado · hoy</span>` : '<span class="rcm-chip plan">Toca hoy</span>'; break;
      default: chip = t.holiday ? `<span class="rcm-chip hol">${ic('flag')}Feriado</span>` : '<span class="rcm-chip mute">Por venir</span>';
    }
    const trash = limpieza(t.res) ? `<span class="rcm-x trash">· ${limpieza(t.res)}</span>` : '';
    return `<div class="rcm-day">${label}${chip}${x}${trash}</div>`;
  }

  /* ---------- Abrir, cerrar y estado del botón ---------- */
  // El estado se anuncia solo a lectores de pantalla; en pantalla lo cuenta la calle.
  function updateFab() {
    const st = status(today());
    const c = calle(st);
    drawStreet(c);
    const extra = st.reciente?.state === 'missed' ? ` No pasó el ${short(st.reciente.sched)}.` : st.overdue ? ` Al ${short(st.overdue.verificado)} aún no había pasado el camión.` : c.ausente ? ` No hay registro de que haya pasado el ${wd(st.reciente.sched)} ${dn(st.reciente.sched)}.` : st.level === 'holiday' ? ' Hoy es feriado.' : '';
    const sucia = !st.last ? '' : c.dias === 0
      ? (c.quedo ? ' Hoy pasó el camión y quedó basura en la calle.' : st.last.res === 'retiro_total' ? ' Hoy pasó el camión y se llevó todo.' : ' Hoy pasó el camión.')
      : ` Basura acumulada en la calle: ${days(c.dias)} desde el último retiro${c.quedo ? ', que ya dejó basura' : ''}.`;
    fab.querySelector('#rcm-fab-label').textContent = '¿Pasó el camión de la basura? Ver retiros.' + extra + sucia;
  }
  async function ensureData() {
    try { data = await load(); updateFab(); return true; }
    catch {
      body().innerHTML = '<p class="rcm-state" role="status">No se pudo cargar el registro de recolección.</p><button type="button" class="rcm-retry">Volver a intentar</button>';
      body().querySelector('.rcm-retry').onclick = () => { body().innerHTML = '<p class="rcm-state" role="status">Cargando el registro…</p>'; open(); };
      return false;
    }
  }
  async function open() {
    if (!dialog.open) {
      dialog.showModal();
      document.documentElement.classList.add('rcm-lock');
    }
    if (!(await ensureData())) return;
    renderAll();
    requestAnimationFrame(() => { drawRail(); goToday(false); });
  }
  dialog.addEventListener('close', () => document.documentElement.classList.remove('rcm-lock'));
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  dialog.querySelector('.rcm-close').addEventListener('click', () => dialog.close());
  fab.addEventListener('click', open);
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (dialog.open && data) { drawRail(); updateBtns(); } }, 120);
  });

  function mount() {
    document.body.append(fab, dialog);
    if (location.hash === '#pasa-el-camion') open();
    else ensureData();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
