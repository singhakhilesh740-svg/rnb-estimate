/* ============================================================================
   R&B Estimate Builder — GENERAL REPAIR (parent-level) module
   ----------------------------------------------------------------------------
   Project tab ka bilkul alag jodidaar. Repair ka apna workspace hai:
     • localStorage key  rnb_repair   (Project ka rnb_project chhua tak nahi jata)
     • apne sub-estimates, apna G.D., apna Recap
     • sheets: FACE + G.D. + Recap + har sub ka abst/MES/RA
       (koi Performa-C nahi, koi RCC Calculation nahi)
     • Recap me GST 18% default

   Kaam kaise karta hai:
     window.project hamesha "active workspace" hota hai aur usme kind field
     batata hai ki wo Project hai ya Repair. Tab badalte hi workspace swap
     hota hai — current wala apni key me save, dusra load. Isliye app.js ka
     Excel / PDF / Save ka poora machinery bina badle dono par chalta hai.
   Depends on: app.js ($, $$, n, fmt, esc, toast, store, est, save, …)
               project.js (projSubTotal, projBuildRecap, projSave, activateSub)
   Load order: project.js ke BAAD.
   ========================================================================== */

(function(){
'use strict';

const PKEY  = 'rnb_project';
const RKEY  = 'rnb_repair';
const WSKEY = 'rnb_ws';            /* 'project' | 'repair' — kaunsa workspace khula hai */

/* ------------------------------ defaults ------------------------------ */
function repair_defaults(){
  return {
    kind: 'repair',
    active: 0,
    subs: [],
    looseEst: null,                /* jab koi sub na ho to khula hua estimate */
    meta: {
      face: {
        circle: '', division: '', subDivision: '',
        fundHead: '', majorHead: '', minorHead: '',
        departmentHead: '',
        preparedBy: '', checkedBy: '',
        gdShort: 'As per Attached Separate Sheet.'
      },
      gd: {
        budgetDetails: '',
        budgetCostProv: '',
        admApproval: '',
        mapDetails: '',
        buildingDetails: '',
        workDetails: 'Repairing & renovation work of existing building as per site requirement.',
        sorYear: '2024-25',
        otherDetails: ''
      },
      /* Repair me Performa-C aur RCC sheet nahi chhapti — ye sirf dusre
         modules ko crash hone se bachane ke liye khaali dhaancha hai. */
      performa: {
        projectNameOverride: '',
        buildings: [], spec: {},
        landAvailability: {}, recoverable: {}
      },
      rcc: { concreteMix: [] },
      recap: {
        extras: [],
        qcPct: 1,
        wcPct: 1,
        gstPct: 18,
        lumpSum: [ { name: 'Electrification work', amount: 0 } ]
      }
    }
  };
}

/* shape ki guarantee — purani saved file me koi field miss ho to bhar do */
function normalise(ws, kind){
  const d = repair_defaults();
  if(!ws || typeof ws !== 'object') ws = d;
  ws.kind = kind;
  if(!Array.isArray(ws.subs)) ws.subs = [];
  if(typeof ws.active !== 'number') ws.active = 0;
  if(ws.active < 0 || ws.active >= ws.subs.length) ws.active = ws.subs.length ? 0 : 0;
  if(!ws.meta || typeof ws.meta !== 'object') ws.meta = d.meta;
  ['face','gd','performa','rcc','recap'].forEach(k => {
    if(!ws.meta[k] || typeof ws.meta[k] !== 'object') ws.meta[k] = d.meta[k];
  });
  const r = ws.meta.recap;
  if(!Array.isArray(r.extras))  r.extras  = [];
  if(!Array.isArray(r.lumpSum)) r.lumpSum = [];
  if(r.qcPct  == null) r.qcPct  = 1;
  if(r.wcPct  == null) r.wcPct  = 1;
  if(r.gstPct == null) r.gstPct = 18;
  return ws;
}

const wsKeyOf  = k => (k === 'repair' ? RKEY : PKEY);
const curKind  = () => (window.project && window.project.kind === 'repair') ? 'repair' : 'project';
const isRepair = () => curKind() === 'repair';
window.wsKind    = curKind;
window.wsIsRepair = isRepair;
window.wsStoreKey = () => wsKeyOf(curKind());

/* project.js ne jo workspace load kiya hai usme kind daal do */
if(window.project && !window.project.kind) window.project.kind = 'project';

function blankEst(){
  return { mode: 'building', rateSource: 'sor', road: '', roadList: [], workDescList: [],
           prepBy: (est && est.prepBy) || '', chkBy: (est && est.chkBy) || '',
           qc: 0, lc: (est && n(est.lc)) || 0, gst: 0, lines: [] };
}

/* ------------------------------ workspace swap ------------------------------ */
function stashCurrent(){
  const ws = window.project;
  if(!ws) return;
  if(ws.subs.length && ws.subs[ws.active]){
    ws.subs[ws.active].est = JSON.parse(JSON.stringify(est));
    ws.looseEst = null;
  } else {
    ws.looseEst = JSON.parse(JSON.stringify(est));
  }
  ws.kind = curKind();
  store.set(wsKeyOf(ws.kind), ws);
}

function loadEstFromWs(ws){
  if(ws.subs.length && ws.subs[ws.active] && ws.subs[ws.active].est){
    est = JSON.parse(JSON.stringify(ws.subs[ws.active].est));
    est.qc = 0; est.gst = 0; est.rateSource = 'sor';
  } else if(ws.looseEst){
    est = JSON.parse(JSON.stringify(ws.looseEst));
  } else {
    est = blankEst();
  }
}

function refreshEstUI(){
  save();
  if(typeof applyModeUI        === 'function') applyModeUI();
  if(typeof applyRateSourceUI  === 'function') applyRateSourceUI();
  if(typeof renderItemBlocks   === 'function') renderItemBlocks();
  if(typeof refreshWorkName    === 'function') refreshWorkName();
  if(typeof renderPreview      === 'function') renderPreview();
  if(typeof applySubModeUI     === 'function') applySubModeUI();
  if(typeof refreshTotals      === 'function') refreshTotals();
  const set = (id, v) => { const e = document.getElementById(id); if(e) e.value = v == null ? '' : v; };
  set('roadInput', est.road); set('prepBy', est.prepBy); set('chkBy', est.chkBy); set('lcRate', est.lc || 0);
  if(typeof window.syncEstBanner === 'function') window.syncEstBanner();
}

function swapTo(kind){
  if(curKind() === kind) return;
  stashCurrent();
  const loaded = normalise(store.get(wsKeyOf(kind), null), kind);
  if(kind === 'project'){
    /* project workspace ka apna shape project.js sambhalta hai — sirf kind set */
    loaded.kind = 'project';
  }
  window.project = loaded;
  store.set(WSKEY, kind);
  store.set(wsKeyOf(kind), loaded);
  loadEstFromWs(loaded);
  refreshEstUI();
}
window.wsSwapTo = swapTo;

function repSave(){
  const ws = window.project;
  if(!ws || ws.kind !== 'repair') return;
  if(ws.subs.length && ws.subs[ws.active]) ws.subs[ws.active].est = JSON.parse(JSON.stringify(est));
  store.set(RKEY, ws);
}
window.repSave = repSave;

/* ------------------------------ sub-estimates ------------------------------ */
function R(){ return window.project; }

function ensureFirstSub(){
  const ws = R();
  if(ws.subs.length) return;
  const seed = JSON.parse(JSON.stringify(est));
  seed.qc = 0; seed.gst = 0; seed.rateSource = 'sor';
  ws.subs.push({ name: 'Civil Repair', est: seed });
  ws.active = 0; ws.looseEst = null;
  repSave();
}

function addSub(name){
  const ws = R();
  if(!ws.subs.length){ ensureFirstSub(); }
  else if(ws.subs[ws.active]) ws.subs[ws.active].est = JSON.parse(JSON.stringify(est));
  const blank = blankEst();
  ws.subs.push({ name: (name || '').trim() || ('Sub ' + (ws.subs.length + 1)), est: blank });
  ws.active = ws.subs.length - 1;
  est = JSON.parse(JSON.stringify(blank));
  repSave();
  refreshEstUI();
  renderRepair();
}

function delSub(i){
  const ws = R();
  if(i < 0 || i >= ws.subs.length) return;
  if(ws.subs.length <= 1){ toast('Kam se kam ek sub-estimate rakhna zaroori hai.'); return; }
  if(!confirm('Delete sub-estimate "' + (ws.subs[i].name || ('Sub ' + (i+1))) + '" ? Uske items bhi chale jayenge.')) return;
  ws.subs.splice(i, 1);
  if(ws.active >= ws.subs.length) ws.active = ws.subs.length - 1;
  est = JSON.parse(JSON.stringify(ws.subs[ws.active].est));
  repSave();
  refreshEstUI();
  renderRepair();
}

function renSub(i){
  const ws = R();
  if(i < 0 || i >= ws.subs.length) return;
  const cur = ws.subs[i].name || '';
  const nm = prompt('Sub-estimate ka naam:', cur);
  if(nm === null) return;
  ws.subs[i].name = (nm || '').trim() || cur;
  repSave(); renderRepair();
}

function mvSub(i, dir){
  const ws = R(), t = i + dir;
  if(i < 0 || i >= ws.subs.length || t < 0 || t >= ws.subs.length) return;
  const tmp = ws.subs[i]; ws.subs[i] = ws.subs[t]; ws.subs[t] = tmp;
  if(ws.active === i) ws.active = t; else if(ws.active === t) ws.active = i;
  repSave(); renderRepair();
}

function swSub(i){
  const ws = R();
  if(i < 0 || i >= ws.subs.length) return;
  if(ws.subs[ws.active]) ws.subs[ws.active].est = JSON.parse(JSON.stringify(est));
  ws.active = i;
  est = JSON.parse(JSON.stringify(ws.subs[i].est));
  est.qc = 0; est.gst = 0; est.rateSource = 'sor';
  repSave();
  refreshEstUI();
  renderRepair();
  toast('Switched to sub-estimate: ' + (ws.subs[i].name || ('Sub ' + (i+1))));
}

const subTotal = s => (typeof window.projSubTotal === 'function') ? window.projSubTotal(s) : 0;
const recapRows = () => (typeof window.projBuildRecap === 'function') ? window.projBuildRecap() : null;

/* ------------------------------ tab markup ------------------------------ */
function tabHTML(){
  return `
  <section id="tab-repair" hidden>

    <div class="card" style="border-left:4px solid #2e7d5b">
      <h2>General Repair (parent)</h2>
      <p class="hint" style="margin:0 0 12px">Ye section Project tab se bilkul alag hai — iska data apni jagah
        save hota hai aur Project ka data waise ka waisa rehta hai. Sheets: <b>FACE</b>, <b>G.D.</b>, <b>Recap</b>
        aur har sub-estimate ka abstract + measurement. Performa-C / RCC Calculation yahan nahi aate.</p>
      <div class="grid g2">
        <div><label for="rpName">Name of Work (parent)</label>
          <input id="rpName" placeholder="Repairing &amp; Renovation of ____ at ____, Ta. &amp; Dist. Dahod"></div>
        <div><label for="rpDeptHead">Department Head</label><input id="rpDeptHead"></div>
        <div><label for="rpPreparedBy">Estimate Prepared By</label><input id="rpPreparedBy" placeholder="Name / designation"></div>
        <div><label for="rpCheckedBy">Estimate Checked By</label><input id="rpCheckedBy" placeholder="Name / designation"></div>
        <div><label for="rpCircle">Circle</label><input id="rpCircle"></div>
        <div><label for="rpFundHead">Fund Head</label><input id="rpFundHead"></div>
        <div><label for="rpMajorHead">Major Head</label><input id="rpMajorHead"></div>
        <div><label for="rpMinorHead">Minor Head</label><input id="rpMinorHead"></div>
      </div>
    </div>

    <div class="card">
      <h2>G. D. — General Description</h2>
      <div class="grid g2">
        <div><label for="rpGdBudgetDetails">Budget details</label><textarea id="rpGdBudgetDetails" rows="2"></textarea></div>
        <div><label for="rpGdBudgetCostProv">Budget cost &amp; provision</label><textarea id="rpGdBudgetCostProv" rows="2"></textarea></div>
        <div><label for="rpGdAdmApproval">Administrative Approval (ref + amount)</label><textarea id="rpGdAdmApproval" rows="2"></textarea></div>
        <div><label for="rpGdMapDetails">Map / drawing details</label><textarea id="rpGdMapDetails" rows="2"></textarea></div>
        <div><label for="rpGdBuildingDetails">Building details (existing condition)</label><textarea id="rpGdBuildingDetails" rows="3"></textarea></div>
        <div><label for="rpGdWorkDetails">Work details (scope of repair)</label><textarea id="rpGdWorkDetails" rows="3"></textarea></div>
        <div><label for="rpGdSorYear">S.O.R. year</label><input id="rpGdSorYear" placeholder="2024-25"></div>
        <div><label for="rpGdOtherDetails">Other details</label><textarea id="rpGdOtherDetails" rows="2"></textarea></div>
      </div>
    </div>

    <div class="card">
      <h2>Sub-estimates</h2>
      <div class="row-actions"><button class="btn accent" id="rpAddSub">+ Add sub-estimate</button></div>
      <div id="rpSubs" style="margin-top:12px"></div>
      <p class="hint">Har sub-estimate me sirf <b>L.C.</b> lagti hai. Q.C., contingency aur GST neeche Recap me ek hi baar lagte hain.</p>
    </div>

    <div class="card">
      <h2>Recap</h2>
      <div class="row-actions"><button class="btn accent" id="rpAddSub2">+ Add sub-estimate</button></div>
      <div id="rpRecapPreview" style="margin-top:12px"></div>

      <h3 style="margin-top:16px">Additional / deduction rows (A)</h3>
      <div id="rpExtras"></div>
      <button class="btn ghost" id="rpAddExtra" style="margin-top:6px">+ Add row</button>

      <div class="grid g3" style="margin-top:14px">
        <div><label for="rpQcPct">Quality Control %</label><input id="rpQcPct" class="mono" type="number" step="0.01"></div>
        <div><label for="rpWcPct">Contingency %</label><input id="rpWcPct" class="mono" type="number" step="0.01"></div>
        <div><label for="rpGstPct">GST %</label><input id="rpGstPct" class="mono" type="number" step="0.01"></div>
      </div>
      <p class="hint" style="margin:6px 0 0">Teeno percentage sirf <b>Total (A)</b> par lagte hain — ek dusre par compound nahi hote.</p>

      <h3 style="margin-top:14px">(B) Lump Sum Provision Including GST</h3>
      <div id="rpLump"></div>
      <button class="btn ghost" id="rpAddLump" style="margin-top:6px">+ Add lump sum row</button>
    </div>

  </section>`;
}

/* ------------------------------ tab plumbing ------------------------------ */
function ensureTab(){
  const nav = document.querySelector('nav.tabs');
  if(!nav) return;
  if(!document.getElementById('tab-repair')){
    const main = document.querySelector('main') || document.body;
    const wrap = document.createElement('div');
    wrap.innerHTML = tabHTML();
    const before = document.getElementById('tab-prev');
    if(before) main.insertBefore(wrap.firstElementChild, before);
    else main.appendChild(wrap.firstElementChild);
  }
  if(nav.querySelector('[data-tab="repair"]')) return;
  const btn = document.createElement('button');
  btn.setAttribute('role', 'tab');
  btn.dataset.tab = 'repair';
  btn.textContent = 'General Repair';
  /* Project tab ke theek baad; na mile to Estimate ke baad */
  const anchor = nav.querySelector('[data-tab="proj"]') || nav.querySelector('[data-tab="est"]');
  if(anchor && anchor.nextSibling) nav.insertBefore(btn, anchor.nextSibling);
  else nav.appendChild(btn);

  btn.addEventListener('click', () => {
    swapTo('repair');
    document.querySelectorAll('nav.tabs button').forEach(b => b.setAttribute('aria-selected', b === btn ? 'true' : 'false'));
    document.querySelectorAll('main > section').forEach(s => s.hidden = (s.id !== 'tab-repair'));
    renderRepair();
  });
}

/* ------------------------------ field binding ------------------------------ */
function setV(id, v){ const el = document.getElementById(id); if(el && document.activeElement !== el) el.value = (v == null ? '' : v); }
function onV(id, cb){
  const el = document.getElementById(id);
  if(!el || el.dataset.rpBound) return;
  el.dataset.rpBound = '1';
  const h = e => cb(e.target.value);
  el.addEventListener('input', h);
  el.addEventListener('change', h);
}

function bindMeta(){
  const m = R().meta, f = m.face, g = m.gd, p = m.performa, r = m.recap;

  setV('rpName', p.projectNameOverride || '');
  setV('rpCircle', f.circle);       setV('rpFundHead', f.fundHead);
  setV('rpMajorHead', f.majorHead); setV('rpMinorHead', f.minorHead);
  setV('rpDeptHead', f.departmentHead);
  setV('rpPreparedBy', f.preparedBy); setV('rpCheckedBy', f.checkedBy);

  onV('rpName',       v => { R().meta.performa.projectNameOverride = v; repSave(); if(typeof refreshWorkName === 'function') refreshWorkName(); });
  onV('rpCircle',     v => { R().meta.face.circle = v; repSave(); });
  onV('rpFundHead',   v => { R().meta.face.fundHead = v; repSave(); });
  onV('rpMajorHead',  v => { R().meta.face.majorHead = v; repSave(); });
  onV('rpMinorHead',  v => { R().meta.face.minorHead = v; repSave(); });
  onV('rpDeptHead',   v => { R().meta.face.departmentHead = v; repSave(); });
  onV('rpPreparedBy', v => { R().meta.face.preparedBy = v; repSave(); });
  onV('rpCheckedBy',  v => { R().meta.face.checkedBy = v; repSave(); });

  const GD = { rpGdBudgetDetails:'budgetDetails', rpGdBudgetCostProv:'budgetCostProv',
               rpGdAdmApproval:'admApproval', rpGdMapDetails:'mapDetails',
               rpGdBuildingDetails:'buildingDetails', rpGdWorkDetails:'workDetails',
               rpGdSorYear:'sorYear', rpGdOtherDetails:'otherDetails' };
  Object.keys(GD).forEach(id => {
    setV(id, g[GD[id]]);
    onV(id, v => { R().meta.gd[GD[id]] = v; repSave(); });
  });

  setV('rpQcPct', r.qcPct); setV('rpWcPct', r.wcPct); setV('rpGstPct', r.gstPct);
  onV('rpQcPct',  v => { R().meta.recap.qcPct  = n(v); repSave(); renderRecapPreview(); });
  onV('rpWcPct',  v => { R().meta.recap.wcPct  = n(v); repSave(); renderRecapPreview(); });
  onV('rpGstPct', v => { R().meta.recap.gstPct = n(v); repSave(); renderRecapPreview(); });
}

/* ------------------------------ renders ------------------------------ */
function renderSubs(){
  const box = document.getElementById('rpSubs');
  if(!box) return;
  const ws = R();
  if(!ws.subs.length){
    box.innerHTML = '<div class="empty">Abhi tak koi sub-estimate nahi. <b>+ Add sub-estimate</b> dabao — ' +
      'pehle sub me abhi jo estimate khula hai wahi copy hoke aayega.</div>';
  } else {
    box.innerHTML =
      '<div class="scroll"><table class="tbl" style="min-width:620px">' +
      '<tr><th style="width:6%">#</th><th style="width:44%">Name</th><th class="num" style="width:18%">Amount ₹</th><th style="width:8%">Items</th><th></th></tr>' +
      ws.subs.map((s, i) => {
        const t = subTotal(s), nL = (s.est && s.est.lines) ? s.est.lines.length : 0;
        const isA = ws.active === i;
        return `<tr${isA ? ' style="background:#e8f5ef"' : ''}>
          <td class="mono">${i+1}</td>
          <td><b>${esc(s.name || ('Sub ' + (i+1)))}</b>${isA ? ' <span class="pill" style="padding:1px 6px">active</span>' : ''}</td>
          <td class="num mono">${fmt(t)}</td>
          <td class="num mono">${nL}</td>
          <td>
            ${isA ? '' : `<button class="btn ghost" style="padding:3px 8px" data-rsw="${i}">Switch</button>`}
            <button class="btn ghost" style="padding:3px 8px" data-rrn="${i}">Rename</button>
            <button class="btn ghost" style="padding:3px 8px" data-rup="${i}">↑</button>
            <button class="btn ghost" style="padding:3px 8px" data-rdn="${i}">↓</button>
            <button class="btn danger" style="padding:3px 8px" data-rdl="${i}">×</button>
          </td></tr>`;
      }).join('') + '</table></div>';
    box.querySelectorAll('[data-rsw]').forEach(b => b.onclick = () => swSub(+b.dataset.rsw));
    box.querySelectorAll('[data-rrn]').forEach(b => b.onclick = () => renSub(+b.dataset.rrn));
    box.querySelectorAll('[data-rup]').forEach(b => b.onclick = () => mvSub(+b.dataset.rup, -1));
    box.querySelectorAll('[data-rdn]').forEach(b => b.onclick = () => mvSub(+b.dataset.rdn,  1));
    box.querySelectorAll('[data-rdl]').forEach(b => b.onclick = () => delSub(+b.dataset.rdl));
  }
  ['rpAddSub', 'rpAddSub2'].forEach(id => {
    const btn = document.getElementById(id);
    if(!btn) return;
    btn.onclick = () => {
      if(!R().subs.length){
        ensureFirstSub(); renderRepair();
        toast('Abhi khula estimate pehla sub-estimate ban gaya. Ab + Add se aur jodo.');
        return;
      }
      const nm = prompt('Naye sub-estimate ka naam (jaise "Flooring & Tiling", "Toilet Block", "Drainage Line"):', '');
      if(nm === null) return;
      addSub(nm);
      toast('Sub-estimate add ho gaya — Prepare ✎ se uska abstract + measurement kholo.');
    };
  });
}

function renderRecapPreview(){
  const box = document.getElementById('rpRecapPreview');
  if(!box) return;
  const r = recapRows();
  if(!r){ box.innerHTML = '<div class="empty">Recap engine load nahi hua.</div>'; return; }
  const ws = R(), m = ws.meta.recap;
  box.innerHTML =
    '<div class="scroll"><table class="tbl" style="min-width:720px">' +
    '<tr><th style="width:6%">S No.</th><th style="width:40%">Description</th><th class="num" style="width:18%">Amount in Rs.</th><th style="width:36%">Actions</th></tr>' +
    '<tr><td colspan="4" style="background:#eaf4ef"><b>(A) Repair Works;</b></td></tr>' +
    (ws.subs.length ? '' : '<tr><td></td><td colspan="3" class="empty" style="padding:8px">Abhi tak koi sub-estimate nahi — upar <b>+ Add sub-estimate</b> dabao.</td></tr>') +
    r.civil.map((c, i) => `<tr${(c.sub && ws.active === c.subIdx) ? ' style="background:#e8f5ef"' : ''}>
      <td class="mono">${i+1}</td>
      <td>${esc(c.name)}${c.sub ? ` <span class="pill" style="padding:1px 6px">sub</span>${ws.active === c.subIdx ? ' <span class="pill" style="padding:1px 6px">active</span>' : ''}` : ''}</td>
      <td class="num mono">${fmt(c.amount)}</td>
      <td>${c.sub ? `
        <button class="btn accent" style="padding:3px 8px" data-rprep="${c.subIdx}">Prepare ✎</button>
        <button class="btn ghost" style="padding:3px 8px" data-rrn2="${c.subIdx}">Rename</button>
        <button class="btn danger" style="padding:3px 8px" data-rdl2="${c.subIdx}">×</button>` : ''}</td>
    </tr>`).join('') +
    `<tr><td></td><td class="num"><b>Total A</b></td><td class="num mono"><b>${fmt(r.totalA)}</b></td><td></td></tr>` +
    `<tr><td></td><td class="num">Quality Control Charge ${fmt(m.qcPct)}%</td><td class="num mono">${fmt(r.qc)}</td><td></td></tr>` +
    `<tr><td></td><td class="num">Contingency Charge ${fmt(m.wcPct)}%</td><td class="num mono">${fmt(r.wc)}</td><td></td></tr>` +
    `<tr><td></td><td class="num">GST ${fmt(m.gstPct)}% on A</td><td class="num mono">${fmt(r.gst)}</td><td></td></tr>` +
    `<tr><td></td><td class="num"><b>Sub Total</b></td><td class="num mono"><b>${fmt(r.subTot)}</b></td><td></td></tr>` +
    '<tr><td colspan="4" style="background:#eaf4ef"><b>(B) Lump Sum Provision Including GST;</b></td></tr>' +
    r.lumpSum.map((l, i) => `<tr>
      <td class="mono">${r.civil.length + 1 + i}</td><td>${esc(l.name)}</td>
      <td class="num mono">${fmt(n(l.amount))}</td><td></td></tr>`).join('') +
    `<tr><td></td><td class="num"><b>Total</b></td><td class="num mono"><b>${fmt(r.total)}</b></td><td></td></tr>` +
    `<tr><td></td><td class="num"><b>Say</b></td><td class="num mono"><b>${fmt(r.say)}</b></td><td></td></tr>` +
    '</table></div>' +
    '<p class="hint"><b>Prepare ✎</b> = us sub ka Abstract + Measurement Estimate tab me khulta hai.</p>';

  box.querySelectorAll('[data-rprep]').forEach(b => b.onclick = () => {
    swSub(+b.dataset.rprep);
    const e = document.querySelector('nav.tabs button[data-tab="est"]');
    if(e) e.click();
    window.scrollTo(0, 0);
  });
  box.querySelectorAll('[data-rrn2]').forEach(b => b.onclick = () => renSub(+b.dataset.rrn2));
  box.querySelectorAll('[data-rdl2]').forEach(b => b.onclick = () => delSub(+b.dataset.rdl2));
}

function renderExtras(){
  const wrap = document.getElementById('rpExtras');
  if(!wrap) return;
  const r = R().meta.recap;
  wrap.innerHTML =
    '<div class="scroll"><table class="tbl" style="min-width:540px">' +
    '<tr><th style="width:60%">Description</th><th class="num" style="width:22%">Amount (Rs.)</th><th style="width:12%">Sign</th><th></th></tr>' +
    r.extras.map((x, i) => `<tr>
      <td><input data-rxk="name" data-i="${i}" value="${esc(x.name || '')}"></td>
      <td><input data-rxk="amount" data-i="${i}" class="mono" type="number" step="0.01" value="${(x.amount === 0 || x.amount == null) ? '' : x.amount}"></td>
      <td><select data-rxk="sign" data-i="${i}">
        <option value="1"${(x.sign || 1) === 1 ? ' selected' : ''}>+ Add</option>
        <option value="-1"${x.sign === -1 ? ' selected' : ''}>− Deduct</option></select></td>
      <td><button class="btn danger" style="padding:3px 9px" data-rxrem="${i}">×</button></td>
    </tr>`).join('') + '</table></div>';
  wrap.querySelectorAll('[data-rxk]').forEach(el => el.addEventListener('input', e => {
    const i = +e.target.dataset.i, k = e.target.dataset.rxk;
    if(!r.extras[i]) r.extras[i] = { name:'', amount:0, sign:1 };
    r.extras[i][k] = (k === 'amount' ? n(e.target.value) : (k === 'sign' ? +e.target.value : e.target.value));
    repSave(); renderRecapPreview();
  }));
  wrap.querySelectorAll('[data-rxrem]').forEach(b => b.onclick = () => {
    r.extras.splice(+b.dataset.rxrem, 1); repSave(); renderExtras(); renderRecapPreview();
  });
  const add = document.getElementById('rpAddExtra');
  if(add) add.onclick = () => { r.extras.push({ name:'', amount:0, sign:1 }); repSave(); renderExtras(); renderRecapPreview(); };
}

function renderLump(){
  const wrap = document.getElementById('rpLump');
  if(!wrap) return;
  const r = R().meta.recap;
  wrap.innerHTML =
    '<div class="scroll"><table class="tbl" style="min-width:540px">' +
    '<tr><th style="width:70%">Description</th><th class="num" style="width:22%">Amount (Rs.)</th><th></th></tr>' +
    r.lumpSum.map((l, i) => `<tr>
      <td><input data-rlk="name"   data-i="${i}" value="${esc(l.name || '')}"></td>
      <td><input data-rlk="amount" data-i="${i}" class="mono" type="number" step="0.01" value="${(l.amount === 0 || l.amount == null) ? '' : l.amount}"></td>
      <td><button class="btn danger" style="padding:3px 9px" data-rlrem="${i}">×</button></td>
    </tr>`).join('') + '</table></div>';
  wrap.querySelectorAll('[data-rlk]').forEach(el => el.addEventListener('input', e => {
    const i = +e.target.dataset.i, k = e.target.dataset.rlk;
    if(!r.lumpSum[i]) r.lumpSum[i] = { name:'', amount:0 };
    r.lumpSum[i][k] = (k === 'amount' ? n(e.target.value) : e.target.value);
    repSave(); renderRecapPreview();
  }));
  wrap.querySelectorAll('[data-rlrem]').forEach(b => b.onclick = () => {
    r.lumpSum.splice(+b.dataset.rlrem, 1); repSave(); renderLump(); renderRecapPreview();
  });
  const add = document.getElementById('rpAddLump');
  if(add) add.onclick = () => { r.lumpSum.push({ name:'', amount:0 }); repSave(); renderLump(); renderRecapPreview(); };
}

function renderRepair(){
  ensureTab();
  if(!isRepair()) return;
  normalise(R(), 'repair');
  bindMeta();
  renderSubs();
  renderExtras();
  renderLump();
  renderRecapPreview();
  if(typeof window.syncEstBanner === 'function') window.syncEstBanner();
}
window.renderRepair = renderRepair;

window.openRepair = () => {
  ensureTab();
  const b = document.querySelector('nav.tabs [data-tab="repair"]');
  if(b) b.click(); else { swapTo('repair'); renderRepair(); }
};

/* ------------------------------ boot ------------------------------ */
function boot(){
  ensureTab();

  /* koi bhi dusra tab daba to Repair section chhupa do; Project tab par
     workspace wapas project par swap ho jaye. */
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('nav.tabs button');
    if(!b) return;
    const sec = document.getElementById('tab-repair');
    if(sec) sec.hidden = (b.dataset.tab !== 'repair');
    if(b.dataset.tab === 'proj'){
      swapTo('project');
      if(typeof window.renderProject === 'function') setTimeout(window.renderProject, 0);
    }
    if(b.dataset.tab === 'est' && typeof window.syncEstBanner === 'function') setTimeout(window.syncEstBanner, 0);
  });

  /* pichhli baar jo workspace khula tha wahi wapas kholo */
  const want = store.get(WSKEY, 'project');
  if(want === 'repair' && !isRepair()){
    const loaded = normalise(store.get(RKEY, null), 'repair');
    if(window.project) { window.project.kind = 'project'; store.set(PKEY, window.project); }
    window.project = loaded;
    store.set(RKEY, loaded);
    loadEstFromWs(loaded);
    refreshEstUI();
    renderRepair();
  }
}

if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

})();
