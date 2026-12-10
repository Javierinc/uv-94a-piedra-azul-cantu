(() => {
  'use strict';
  const ui = id => document.getElementById('rc-' + id);
  const zone = 'America/Santiago';
  const trackingStart = '2026-12-01';
  const firstMonth = trackingStart.slice(0,7);
  const dayMs = 86400000;
  const repository = 'Javierinc/uv-94a-piedra-azul-cantu';
  const draftBranch = 'codex/calendario-recoleccion';
  const isPages = location.hostname === 'javierinc.github.io';
  const branch = isPages ? 'main' : draftBranch;
  const localFile = location.protocol === 'file:';
  const repositoryDataURL = 'https://raw.githubusercontent.com/' + repository + '/' + branch + '/recoleccion.json';
  const dataURL = localFile ? repositoryDataURL : new URL('recoleccion.json', document.baseURI).href;
  ui('edit').href = 'https://github.com/' + repository + '/edit/' + branch + '/recoleccion.json';
  const calendar = new Intl.DateTimeFormat('es-CL', {month:'long',year:'numeric',timeZone:'UTC'});
  const fullDay = new Intl.DateTimeFormat('es-CL', {day:'numeric',month:'long',weekday:'long',timeZone:'UTC'});
  const monthDay = new Intl.DateTimeFormat('es-CL', {day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const chile = new Intl.DateTimeFormat('en-CA', {year:'numeric',month:'2-digit',day:'2-digit',timeZone:zone});
  const today = () => {
    const parts = Object.fromEntries(chile.formatToParts(new Date()).map(part=>[part.type,part.value]));
    return [parts.year,parts.month,parts.day].join('-');
  };
  const utc = iso => new Date(iso + 'T00:00:00Z');
  const isoDay = d => d.toISOString().slice(0,10);
  const formatDay = iso => monthDay.format(utc(iso));
  const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
  const isScheduled = iso => [1,4].includes(utc(iso).getUTCDay());
  const offset = (from,to) => Math.round((utc(to)-utc(from))/dayMs);
  const delayText = n => n === 0 ? 'En fecha' : n === 1 ? '1 día después' : n+' días después';
  const statuses = {realizado:'Retiro confirmado',pendiente:'Aún no pasa',parcial:'Retiro parcial'};
  const outcomes = {retiro_total:'Se llevaron toda la basura', quedo_basura:'Quedó basura en la calle'};
  const outcomeText = record => outcomes[record.resultado] || 'Resultado sin confirmar';
  const dateOK = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(utc(s)) && isoDay(utc(s))===s;
  const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const elem = (tag,text,cls) => {
    const el=document.createElement(tag);
    if (text !== undefined) el.textContent=text;
    if (cls) el.className=cls;
    return el;
  };
  let data, draft=null, selected=today(), month=selected.slice(0,7);
  function validate(input) {
    if (!obj(input) || input.version!==1 || !obj(input.jornadas) || !obj(input.feriados) || !obj(input.fuentesFeriados)) throw Error('Formato de calendario desconocido');
    for (const [day,r] of Object.entries(input.jornadas)) {
      if (!dateOK(day) || day<trackingStart || !isScheduled(day) || !obj(r) || !Object.hasOwn(statuses,r.estado)) throw Error('Jornada inválida');
      if (r.estado==='pendiente' ? r.fechaRetiro!=null : !dateOK(r.fechaRetiro) || r.fechaRetiro<day) throw Error('Fecha de retiro inválida');
      if (r.resultado!=null && (!Object.hasOwn(outcomes,r.resultado) || r.estado==='pendiente')) throw Error('Resultado del retiro inválido');
      if ((r.tramo!=null && typeof r.tramo!=='string') || (r.nota!=null && typeof r.nota!=='string') || (r.estado==='parcial' && !r.tramo?.trim())) throw Error('Observación inválida');
    }
    for (const [d,label] of Object.entries(input.feriados)) if (!dateOK(d) || typeof label!=='string') throw Error('Feriado inválido');
    for (const f of Object.values(input.fuentesFeriados)) if (!obj(f) || typeof f.nombre!=='string' || !/^https:\/\//.test(f.url)) throw Error('Fuente inválida');
    return input;
  }
  async function read(url=dataURL) {
    const response=await fetch(url,{cache:'no-store'});
    if (!response.ok) throw Error('Sin acceso al archivo');
    return validate(await response.json());
  }
  function viewRecords(){return draft ? {...data.jornadas,[draft.day]:draft.record} : data.jornadas;}
  const symbols = {
    clean:     { icon:'✓', label:'Retiraron todo' },
    leftover:  { icon:'!', label:'Quedó basura' },
    visited:   { icon:'✓', label:'Pasó el camión' },
    partial:   { icon:'½', label:'Solo algunos tramos' },
    pending:   { icon:'…', label:'Aún no pasa' },
    unreported:{ icon:'?', label:'Sin reporte' },
    scheduled: { icon:'•', label:'Retiro previsto' },
    late:      { icon:'↪', label:'Pasó otro día' },
    holiday:   { icon:'⚑', label:'Feriado' },
    multiple:  { icon:'≡', label:'Varios reportes' }
  };
  function symbol(kind) {
    const icon = elem('span', symbols[kind].icon, 'rc-symbol ' + kind);
    icon.setAttribute('aria-hidden','true');
    return icon;
  }
  function pickupKind(record) {
    if (record.resultado === 'quedo_basura') return 'leftover';
    if (record.estado === 'parcial') return 'partial';
    return record.resultado === 'retiro_total' ? 'clean' : 'visited';
  }
  function reading(record) {
    if (record.estado === 'pendiente') return 'El camión aún no pasa';
    return record.estado === 'parcial' ? 'Pasó por algunos tramos' : 'Pasó el camión';
  }
  function outcomeLine(record) {
    return record.resultado ? outcomeText(record) : 'Falta confirmar si se llevaron toda la basura';
  }
  // Sort by the observed pickup, or by the scheduled day for a pending report.
  function renderBulletin(records) {
    const entries = Object.entries(records).sort(([dayA,a],[dayB,b]) =>
      (b.fechaRetiro || dayB).localeCompare(a.fechaRetiro || dayA) || dayB.localeCompare(dayA)
    );
    const latest = entries[0];
    const earlier = entries[1];
    const previous = ui('previous-report');
    const result = ui('latest-result');
    const timing = ui('latest-timing');
    previous.hidden = !earlier;
    result.hidden = true;
    timing.hidden = true;
    if (!latest) {
      ui('latest-date').textContent = 'Registro vecinal';
      ui('latest-title').textContent = 'Todavía no hay reportes';
      return;
    }
    const [day, record] = latest;
    const date = utc(record.fechaRetiro || day);
    const prefix = draft && draft.day === day ? 'Vista previa del reporte' : 'Último reporte';
    ui('latest-date').textContent = prefix + ' · ' + capital(fullDay.format(date)) + ' de ' + date.getUTCFullYear();
    ui('latest-title').textContent = reading(record);
    if (record.fechaRetiro) {
      const kind = record.resultado === 'quedo_basura' ? 'leftover' : record.resultado === 'retiro_total' ? 'clean' : 'unreported';
      result.className = 'rc-report-result ' + kind;
      result.replaceChildren(symbol(kind), elem('span',outcomeLine(record)));
      result.hidden = false;
    }
    const details = [];
    if (record.fechaRetiro && record.fechaRetiro !== day) {
      details.push('Pasó ' + delayText(offset(day,record.fechaRetiro)) + ' de lo previsto para el ' + formatDay(day) + '.');
    }
    if (record.tramo) details.push('Tramo · ' + record.tramo);
    if (record.nota) details.push(record.nota);
    timing.textContent = details.join(' ');
    timing.hidden = !details.length;
    if (earlier) {
      const [priorDay, prior] = earlier;
      const stamp = utc(prior.fechaRetiro || priorDay);
      let shortOutcome = reading(prior);
      if (prior.estado === 'realizado') {
        if (prior.resultado === 'quedo_basura') shortOutcome = 'Pasó y quedó basura';
        if (prior.resultado === 'retiro_total') shortOutcome = 'Pasó y retiró todo';
      }
      previous.replaceChildren(elem('span','Reporte anterior','rc-prev-label'),elem('span',capital(monthDay.format(stamp))+' · '+shortOutcome),elem('span','›','rc-go'));
      previous.dataset.day = priorDay;
    }
  }
  function cellMarks(id, records, actuals, now) {
    const marks = [];
    const r = records[id], arrivals = actuals[id] || [];
    if (arrivals.length > 1 || (arrivals.length && r && r.fechaRetiro !== id)) marks.push('multiple');
    else if (arrivals.length) marks.push(pickupKind(records[arrivals[0]]));
    else if (r) marks.push(r.estado === 'pendiente' ? 'pending' : 'late');
    else if (isScheduled(id)) marks.push(id > now ? 'scheduled' : 'unreported');
    if (data.feriados[id]) marks.push('holiday');
    return marks;
  }
  function selectDay(iso) {
    selected = iso < trackingStart ? trackingStart : iso;
    month=selected.slice(0,7);
    render();
  }
  function displayCounts(element,counts) {
    element.replaceChildren(...counts.map(([label,count])=>{
      const row=elem('div');
      row.append(elem('dt',label),elem('dd',count));
      return row;
    }));
  }
  function render() {
    const records=viewRecords(), first=utc(month+'-01'), now=today();
    const actuals={};
    for(const [scheduled,record] of Object.entries(records)) {
      if(record.fechaRetiro) (actuals[record.fechaRetiro]??=[]).push(scheduled);
    }
    ui('prev').disabled=month<=firstMonth;
    ui('month').textContent=capital(calendar.format(first));
    renderBulletin(records);
    const legendKinds=new Set();
    const grid=ui('grid');grid.replaceChildren();
    const gap=(first.getUTCDay()+6)%7;
    for(let n=0;n<gap;n++) grid.append(elem('span'));
    const scheduledDays=[];
    for(let d=new Date(first);isoDay(d).startsWith(month);d.setUTCDate(d.getUTCDate()+1)){
      const id=isoDay(d), scheduled=isScheduled(id);
      if(scheduled)scheduledDays.push(id);
      const b=elem('button',undefined,'rc-cell'+(scheduled?' scheduled':''));
      b.type='button';b.dataset.date=id;b.setAttribute('aria-pressed',String(id===selected));
      if(id===now)b.setAttribute('aria-current','date');
      const marks = cellMarks(id,records,actuals,now);
      const line = elem('span',undefined,'rc-cell-marks');
      const names = [capital(fullDay.format(d))];
      for (const kind of marks) {
        legendKinds.add(kind);
        const label = kind === 'holiday' ? data.feriados[id] : symbols[kind].label;
        names.push(label);
        line.append(symbol(kind));
      }
      if (marks.length) {
        b.classList.add('rc-type-' + marks[0]);
        if (marks.length === 1) line.append(elem('span',symbols[marks[0]].label,'rc-cell-caption'));
      }
      b.setAttribute('aria-label',names.join(', '));
      b.append(elem('span',String(d.getUTCDate()),'rc-number'),line);
      grid.append(b);
    }
    ui('legend').replaceChildren(...Object.keys(symbols).filter(kind=>legendKinds.has(kind)).map(kind=>{
      const item=elem('span',undefined,'rc-legend-item');
      item.append(symbol(kind),elem('span',symbols[kind].label));
      return item;
    }));
    const states=scheduledDays.map(d=>records[d]).filter(Boolean);
    const counters=[
      ['Jornadas programadas',scheduledDays.length],
      ['Retiros en fecha',scheduledDays.filter(d=>records[d]?.estado==='realizado'&&records[d].fechaRetiro===d).length],
      ['Con 1 día de atraso',scheduledDays.filter(d=>records[d]?.estado==='realizado'&&offset(d,records[d].fechaRetiro)===1).length],
      ['Con 2 días o más',scheduledDays.filter(d=>records[d]?.estado==='realizado'&&offset(d,records[d].fechaRetiro)>=2).length],
      ['Retiros parciales',states.filter(r=>r.estado==='parcial').length],
      ['Aún no pasa',states.filter(r=>r.estado==='pendiente').length],
      ['Sin reporte hasta hoy',scheduledDays.filter(d=>d<=now&&!records[d]).length]
    ];
    displayCounts(ui('counts'),counters);
    const observed=states.filter(record=>record.fechaRetiro);
    displayCounts(ui('results'),[
      [outcomes.retiro_total,observed.filter(record=>record.resultado==='retiro_total').length],
      [outcomes.quedo_basura,observed.filter(record=>record.resultado==='quedo_basura').length],
      ['Sin confirmar',observed.filter(record=>record.resultado==null).length]
    ]);
    const day=ui('day'),r=records[selected];
    day.replaceChildren(elem('h4',capital(fullDay.format(utc(selected)))));
    const arrivals=(actuals[selected]||[]).filter(other=>other!==selected);
    const description=r?reading(r):arrivals.length?'Pasó el camión':isScheduled(selected)?(selected>now?'Retiro previsto':'Sin reporte'):'Día sin retiro programado';
    day.append(elem('span',description,'rc-status'+(r?(r.estado==='pendiente'?' wait':' observed'):'')));
    if(data.feriados[selected])day.append(elem('p','Feriado · '+data.feriados[selected],'rc-holiday'));
    if(r?.fechaRetiro)day.append(elem('p',formatDay(r.fechaRetiro)+' · '+delayText(offset(selected,r.fechaRetiro))));
    if(r?.fechaRetiro)day.append(elem('p',outcomeLine(r),'rc-outcome '+(r.resultado||'desconocido')));
    if(r?.tramo)day.append(elem('p','Tramo · '+r.tramo));
    if(r?.nota)day.append(elem('p',r.nota));
    if(!r&&isScheduled(selected))day.append(elem('p',selected>now?'El camión tiene un retiro programado para este día.':'Todavía no se ha informado si el camión pasó para este turno.'));
    for(const other of arrivals){
      const link=elem('button','Ver jornada del '+formatDay(other));link.type='button';
      link.addEventListener('click',()=>selectDay(other));
      const note=elem('p',(records[other].estado==='parcial'?'Pasó por algunos tramos para el retiro del ':'Retiro previsto para el ')+formatDay(other)+' · '+delayText(offset(other,selected))+'.');
      day.append(note,elem('p',outcomeLine(records[other]),'rc-outcome '+(records[other].resultado||'desconocido')),link);
    }
    const source=data.fuentesFeriados[month.slice(0,4)];
    ui('sources').replaceChildren();
    if(source){
      const a=elem('a',source.nombre);a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';
      ui('sources').append('Feriados '+month.slice(0,4)+' · ',a,'. Horario habitual informado por la comunidad.');
    }else ui('sources').textContent='Feriados de este año pendientes de verificación. Horario habitual informado por la comunidad.';
    ui('draft').hidden=!draft;
    if(draft){
      const parts=[formatDay(draft.day),statuses[draft.record.estado]];
      if(draft.record.fechaRetiro)parts.push(delayText(offset(draft.day,draft.record.fechaRetiro)),outcomeText(draft.record));
      ui('draft-summary').textContent=parts.join(' · ');
    }
  }
  ui('previous-report').addEventListener('click',()=>{
    ui('history').open=true;
    selectDay(ui('previous-report').dataset.day);
    ui('grid').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    ui('day').scrollIntoView({block:'nearest'});
  });
  ui('grid').addEventListener('click',e=>{
    const b=e.target.closest('button[data-date]');
    if(b){
      selectDay(b.dataset.date);
      ui('grid').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
      if(e.detail && window.matchMedia('(max-width:730px)').matches) ui('day').scrollIntoView({block:'nearest'});
    }
  });
  function move(n){const d=utc(month+'-01');d.setUTCMonth(d.getUTCMonth()+n);selectDay(isoDay(d));}
  ui('next').addEventListener('click',()=>move(1));ui('prev').addEventListener('click',()=>move(-1));
  ui('today').addEventListener('click',()=>selectDay(today()));
  function actualField() {
    const seen=ui('state').value!=='pendiente';
    ui('actual-label').hidden=!seen;ui('actual').disabled=!seen;ui('actual').required=seen;
    ui('result-label').hidden=!seen;ui('result').disabled=!seen;
    ui('actual').min=ui('scheduled').value;ui('actual').max=today();
    ui('street').required=ui('state').value==='parcial';
  }
  function fillForm() {
    const id=ui('scheduled').value,r=viewRecords()[id];
    ui('state').value=r?.estado||'realizado';ui('street').value=r?.tramo||'';ui('note').value=r?.nota||'';
    ui('result').value=r?.resultado||'';ui('actual').value=r?.fechaRetiro||id;actualField();
  }
  ui('register').addEventListener('click',()=>{
    let d=utc(selected>today()?today():selected);
    while(isoDay(d)>trackingStart && !isScheduled(isoDay(d)))d.setUTCDate(d.getUTCDate()-1);
    while(!isScheduled(isoDay(d)))d.setUTCDate(d.getUTCDate()+1);
    ui('scheduled').min=trackingStart;
    ui('scheduled').max=today();ui('scheduled').value=isoDay(d);ui('scheduled').setCustomValidity('');ui('street').setCustomValidity('');
    fillForm();ui('dialog').showModal();
  });
  for(const id of ['close','cancel'])ui(id).addEventListener('click',()=>ui('dialog').close());
  ui('scheduled').addEventListener('input',()=>ui('scheduled').setCustomValidity(''));
  ui('scheduled').addEventListener('change',fillForm);
  ui('state').addEventListener('change',()=>{ui('street').setCustomValidity('');actualField();});
  ui('street').addEventListener('input',()=>ui('street').setCustomValidity(''));
  ui('form').addEventListener('submit',event=>{
    event.preventDefault();
    const id=ui('scheduled').value,state=ui('state').value,street=ui('street').value.trim();
    if(id<trackingStart || !isScheduled(id)){ui('scheduled').setCustomValidity('Elige un lunes o jueves desde diciembre de 2026.');ui('scheduled').reportValidity();return;}
    if(state==='parcial'&&!street){ui('street').setCustomValidity('Indica dónde pasó el camión.');ui('street').reportValidity();return;}
    const record={estado:state,fechaRetiro:state==='pendiente'?null:ui('actual').value,resultado:state==='pendiente'?null:ui('result').value||null,tramo:street,nota:ui('note').value.trim()};
    draft={day:id,record};ui('manual').hidden=true;ui('copy-status').textContent='';
    ui('dialog').close();ui('history').open=true;selectDay(id);ui('draft').scrollIntoView({block:'nearest'});
  });
  ui('discard').addEventListener('click',()=>{draft=null;ui('manual').value='';ui('manual').hidden=true;ui('copy-status').textContent='';render();});
  ui('copy').addEventListener('click',async()=>{
    if(!draft)return;
    ui('copy').disabled=true;
    const pending=draft;
    try{
      const latest=await read(repositoryDataURL+'?v='+Date.now());
      if(draft!==pending)return;
      const prior=data.jornadas[draft.day]??null, current=latest.jornadas[draft.day]??null;
      if(JSON.stringify(prior)!==JSON.stringify(current)){
        data=latest;draft=null;render();ui('notice').hidden=false;ui('notice').textContent='La jornada cambió en el archivo. Revisa la versión más reciente antes de editarla.';return;
      }
      const text=JSON.stringify({...latest,jornadas:{...latest.jornadas,[draft.day]:draft.record}},null,2)+'\n';
      try {
        await navigator.clipboard.writeText(text);
        ui('copy-status').textContent='JSON copiado. Abre el editor de GitHub para confirmar el cambio.';
      }catch{
        ui('manual').hidden=false;ui('manual').value=text;ui('manual').focus();ui('manual').select();
        ui('copy-status').textContent='Copia el texto seleccionado y pégalo en el editor de GitHub.';
      }
    }catch{ui('copy-status').textContent='No fue posible comprobar la última versión. Vuelve a intentarlo con conexión.';}
    finally{ui('copy').disabled=false;}
  });
  async function load() {
    ui('retry').hidden=true;
    try{data=await read();ui('notice').hidden=true;ui('content').hidden=false;ui('register').disabled=false;selectDay(selected);}
    catch{ui('notice').hidden=false;ui('notice').textContent='No se pudo cargar el registro de recolección.';ui('retry').hidden=false;}
  }
  ui('retry').addEventListener('click',load);
  load();
})();
