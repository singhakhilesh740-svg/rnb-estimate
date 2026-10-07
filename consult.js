/* ============================================================================
   R&B Estimate Builder — CONSULTANCY section (ARC only)
   ----------------------------------------------------------------------------
   Original kaam ki T.S. copy attach karo → assistant usme se kaam ka naam aur
   estimated amount nikaalta hai → approved consultancy rate (% of est. value)
   se multiply karke estimate banata hai → General Description khud likhta hai.
   Depends on: app.js ($, $$, n, r2, fmt, fmt0, esc, toast, store, est, items,
               save, renderItemBlocks, renderPreview, refreshWorkName, blankRow,
               unitKind, unitDivisor)  ·  letter.js (rsWords)
   AI key wahi hai jo 🤖 AI Drawing Assistant use karta hai (localStorage).
   ========================================================================== */
(function(){
'use strict';

const API_URL  = 'https://api.anthropic.com/v1/messages';
const MODEL    = 'claude-sonnet-4-6';
const KEY_SLOT = 'rnb_ai_key';
const CAT      = 'Consultancy';

const getKey = () => localStorage.getItem(KEY_SLOT) || '';
const isPct  = it => String(it.unit || '').includes('%');
const consItems = () => items.filter(it => it.cat === CAT);
const pctItems  = () => consItems().filter(isPct);
const byNo = no => consItems().find(it => String(it.itemNo) === String(no));

/* state lives on the estimate so Save / Load / cloud sync carry it */
function S(){
  if(!est.consult || typeof est.consult !== 'object')
    est.consult = { origName:'', origAmt:'', tsRef:'', picks:[], touched:false };
  if(!Array.isArray(est.consult.picks)) est.consult.picks = [];
  return est.consult;
}

/* building-estimate slab (item 27) by original cost */
function slabItem(amt){
  amt = n(amt);
  if(!amt) return null;
  if(amt < 2500000)   return '27.1';
  if(amt <= 5000000)  return '27.2';
  if(amt <= 10000000) return '27.3';
  return '27.4';
}
function autoPick(){
  const s = S();
  if(s.touched) return;
  const slab = slabItem(s.origAmt);
  s.picks = (slab && byNo(slab)) ? [slab] : [];
}

/* ------------------------------- GD text ------------------------------- */
function words(v){ return (typeof rsWords === 'function') ? rsWords(v) : ''; }
function buildGD(){
  const s = S(), amt = n(s.origAmt);
  const arcRef = store.get('rnb_cons_arcref', '') || '';
  const picks = s.picks.map(byNo).filter(Boolean);
  const w = words(amt);
  let t = 'This estimate is prepared for providing consultancy services for the work of "' +
          (s.origName || '________') + '". ';
  t += 'The estimated cost of the original work is Rs. ' + fmt0(Math.round(amt)) + '/-' +
       (w ? ' (Rupees ' + w + ' Only)' : '') +
       (s.tsRef ? ' as per ' + s.tsRef.trim().replace(/\.$/, '') : ' as per the Technical Sanction of the original estimate') + '. ';
  t += 'The provision for consultancy charges is made as per the Approved Rates of the Executive Engineer, ' +
       'R & B Division, Dahod for "Empanelment of consultancy services for Preparation of detailed Estimate and ' +
       'drawings of Roads, building, cross drainage and bridge works under R & B Division, Dahod"' +
       (arcRef.trim() ? ' (' + arcRef.trim().replace(/\.$/, '') + ')' : '') + '. ';
  if(picks.length){
    t += 'The amount is worked out on the estimated cost of the original work — ' +
      picks.map(it => 'Item No. ' + it.itemNo + ' @ ' + n(it.rate) + ' % = Rs. ' +
                      fmt(r2(amt * n(it.rate) / 100))).join('; ') + '. ';
  }
  t += 'The approved rates are inclusive of all taxes.';
  return t;
}

/* ------------------------------- build estimate ------------------------------- */
function buildEstimate(extra){
  const s = S(), amt = n(s.origAmt);
  if(!amt){ toast('Pehle original estimated cost (T.S. amount) bharo.'); return false; }
  if(!s.picks.length && !(extra && extra.length)){ toast('Kam se kam ek consultancy item tick karo.'); return false; }

  /* purani auto-lines hatao, user ki khud ki jodi hui lines rehne do */
  est.lines = (est.lines || []).filter(l => !l.cnAuto);
  const fresh = [];
  s.picks.map(byNo).filter(Boolean).forEach(it => {
    const q = r2(amt / 100);
    fresh.push({ appRateNo: it.itemNo, desc: it.desc, rate: n(it.rate), unit: it.unit, cat: CAT,
      cnAuto: true, sayOverride: q,
      rows: [Object.assign(blankRow(), {
        ch: 'Estimated cost of original work Rs. ' + fmt0(Math.round(amt)) + '/-  ÷ 100', nos: q })] });
  });
  (extra || []).forEach(x => {
    const it = byNo(x.itemNo); const q = n(x.qty);
    if(!it || isPct(it) || !q) return;
    const kind = unitKind(it.unit), div = unitDivisor(it.unit);
    const row = Object.assign(blankRow(), { ch: x.note || '' });
    if(kind === 'SQM'){ row.len = q * div; row.wid = 1; }
    else if(kind === 'RMT'){ row.len = q * div; }
    else row.nos = q;
    fresh.push({ appRateNo: it.itemNo, desc: it.desc, rate: n(it.rate), unit: it.unit, cat: CAT,
      cnAuto: true, sayOverride: q, rows: [row] });
  });
  est.lines = fresh.concat(est.lines);

  /* name of work + GD */
  if(!est.road || est.cnAutoName === est.road){
    est.road = 'Consultancy services for preparation of detailed estimate and drawings for the work of ' +
               (s.origName || '________');
    est.cnAutoName = est.road;
    const ri = $('#roadInput'); if(ri) ri.value = est.road;
  }
  est.gd = buildGD();
  est.qc = 0;                      // consultancy par Q.C. % nahi lagta
  const qcEl = $('#qcPct'); if(qcEl) qcEl.value = 0;
  save();
  renderItemBlocks(); refreshWorkName(); if(typeof renderPreview === 'function') renderPreview();
  renderConsult();
  return true;
}

/* ------------------------------- UI ------------------------------- */
function calcLine(){
  const s = S(), amt = n(s.origAmt);
  const picks = s.picks.map(byNo).filter(Boolean);
  if(!amt || !picks.length) return '';
  const tot = picks.reduce((a, it) => a + r2(amt * n(it.rate) / 100), 0);
  return picks.map(it => fmt0(Math.round(amt)) + ' × ' + n(it.rate) + '%').join(' + ') + ' = ₹ ' + fmt(r2(tot));
}

function renderPicks(){
  const box = $('#cnPicks'); if(!box) return;
  const s = S(), amt = n(s.origAmt);
  const list = pctItems();
  if(!list.length){ box.innerHTML = '<div class="empty">Consultancy ke rate nahi mile — Data → Rate → ARC me "Consultancy" category check karo.</div>'; return; }
  box.innerHTML = '<div class="scroll"><table class="tbl" style="min-width:560px"><tr>' +
    '<th style="width:6%"></th><th style="width:10%">Item</th><th>Description</th>' +
    '<th style="width:12%">Rate %</th><th style="width:18%">Amount ₹</th></tr>' +
    list.map(it => `<tr>
      <td style="text-align:center"><input type="checkbox" data-cnpick="${esc(it.itemNo)}"${s.picks.includes(String(it.itemNo)) ? ' checked' : ''} style="width:18px;height:18px"></td>
      <td class="mono">${esc(it.itemNo)}</td>
      <td style="font-size:11px">${esc(it.desc)}</td>
      <td class="num mono">${n(it.rate)}</td>
      <td class="num mono">${amt ? fmt(r2(amt * n(it.rate) / 100)) : '—'}</td></tr>`).join('') +
    '</table></div>';
  box.querySelectorAll('[data-cnpick]').forEach(cb => cb.onchange = () => {
    const no = cb.dataset.cnpick;
    s.touched = true;
    s.picks = cb.checked ? [...new Set(s.picks.concat(no))] : s.picks.filter(x => x !== no);
    save(); const c = $('#cnCalc'); if(c) c.textContent = calcLine();
  });
  const c = $('#cnCalc'); if(c) c.textContent = calcLine();
}

function renderConsult(){
  if(!$('#consultCard') || est.mode !== 'consult') return;
  const s = S();
  const setv = (sel, v) => { const e = $(sel); if(e && document.activeElement !== e) e.value = v == null ? '' : v; };
  setv('#cnOrigName', s.origName); setv('#cnOrigAmt', s.origAmt); setv('#cnTsRef', s.tsRef);
  setv('#cnArcRef', store.get('rnb_cons_arcref', '') || '');
  setv('#cnGd', est.gd || '');
  renderPicks();
  if(!$('#cnChat').children.length) welcome();
}
window.renderConsult = renderConsult;

/* ------------------------------- chat ------------------------------- */
let history = [], pending = null, busy = false;

function say(role, html){
  const box = $('#cnChat'); if(!box) return;
  const d = document.createElement('div');
  d.style.cssText = 'margin:0 0 8px;padding:7px 10px;max-width:92%;line-height:1.45;' +
    (role === 'user' ? 'background:var(--blueprint);color:#fff;margin-left:auto;width:fit-content'
     : role === 'err' ? 'background:#fce4e4;color:#7a1f1f' : 'background:#eef3f8;color:var(--ink)');
  d.innerHTML = html; box.appendChild(d); box.scrollTop = box.scrollHeight;
  return d;
}
function welcome(){
  say('bot', '<b>Namaste!</b> Original kaam ki <b>T.S. copy</b> (PDF ya photo) attach karke <b>Send</b> dabao. ' +
    'Main usme se kaam ka naam aur estimated amount nikaal kar consultancy ka estimate aur GD bana dunga.' +
    (getKey() ? '' : '<br>⚠️ Pehli baar <b>🔑 Key</b> se Anthropic API key daalo. Bina key ke bhi neeche ke field khud bhar ke "Estimate banao" chal jayega.'));
}

function sysPrompt(){
  const list = consItems().map(it => `${it.itemNo} | ${it.unit} | ${it.rate} | ${it.desc}`).join('\n');
  return `You are an assistant inside an Indian government R&B (Roads & Buildings) Sub Division estimate-builder app, in its CONSULTANCY section.

The user attaches the Technical Sanction (T.S.) copy / sanctioned estimate face sheet of an ORIGINAL work (may be in Gujarati or English, may be a scan). Your job:
1. Read the exact Name of Work of the original work (translate Gujarati to clear English).
2. Read the main estimated / technically sanctioned AMOUNT of the original work in rupees (the grand total "Say" amount of the estimate, not a sub-total, not the A.A. amount unless no T.S. amount exists).
3. Read the T.S. reference (number, date, sanctioning authority) if visible.
4. Decide which approved consultancy items apply. The app itself multiplies amount x rate — you never compute money.

APPROVED CONSULTANCY RATES (itemNo | unit | rate | description):
${list}

Rules for choosing items:
- Units containing "%" are percentage-of-estimated-value items. For a building estimate (new / repairing building work) use exactly one of 27.1–27.4 by the original amount: below 25 lakh → 27.1; 25 to 50 lakh → 27.2; 50 lakh to 1 crore → 27.3; above 1 crore → 27.4.
- Minor bridge / box culvert / slab drain design → 21.1 and/or 21.2. Major bridge / ROB / RUB design → 22.1 and/or 22.2. Only when the user asks for them or the work clearly is such a design.
- Non-percentage items (survey per sqm, per km, per point, printing, tender papers…) go in "other" ONLY if the user gave a quantity in chat.
- If the user only asks a question, answer it in "reply" and leave other keys out.

ALWAYS answer with ONLY one JSON object, no markdown, no backticks:
{
  "reply": "<short Hinglish message to the user: what you read, and anything unclear>",
  "origWorkName": "<name of original work>",
  "origAmount": <number in rupees, e.g. 4567000>,
  "tsRef": "<e.g. T.S. No. 45 dt. 12/08/2026 accorded by Executive Engineer, R&B Division, Dahod>",
  "items": ["27.2"],
  "other": [{"itemNo":"18","qty":450,"note":"As built survey"}]
}
Convert "45.67 Lakh" → 4567000, "1.25 Crore" → 12500000. If the amount is not readable, omit origAmount and say so in reply. Never invent an amount.`;
}

function askKey(){
  const cur = getKey();
  const v = prompt('Anthropic API key (sk-ant-…). Sirf isi browser me save hogi.' +
                   (cur ? '\n\nAbhi key set hai (…' + cur.slice(-4) + '). Nayi daalo ya Cancel.' : ''), '');
  if(v === null) return;
  const k = v.trim();
  if(!k) return;
  if(!k.startsWith('sk-')){ toast('Key "sk-" se shuru honi chahiye.'); return; }
  localStorage.setItem(KEY_SLOT, k); toast('API key save ho gayi.');
}

function readFile(f){
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res({ name: f.name, mediaType: f.type || 'image/jpeg', base64: String(r.result).split(',')[1] });
    r.onerror = () => rej(new Error('File padh nahi paaya'));
    r.readAsDataURL(f);
  });
}

async function send(){
  if(busy) return;
  const key = getKey();
  const msgEl = $('#cnMsg'), text = (msgEl.value || '').trim();
  if(!pending && !text){ toast('T.S. copy attach karo ya message likho.'); return; }
  if(!key){ say('err', 'Pehle 🔑 Key se Anthropic API key daalo. (Ya neeche ke field khud bhar ke "Estimate banao" dabao.)'); return; }

  const content = [];
  if(pending){
    content.push(pending.mediaType === 'application/pdf'
      ? { type:'document', source:{ type:'base64', media_type:'application/pdf', data: pending.base64 } }
      : { type:'image', source:{ type:'base64', media_type: pending.mediaType.startsWith('image/') ? pending.mediaType : 'image/jpeg', data: pending.base64 } });
    say('user', '📎 ' + esc(pending.name));
  }
  const userText = text || 'Ye original kaam ki T.S. copy hai. Isme se kaam ka naam aur estimated amount nikaalo aur consultancy ka estimate banao.';
  content.push({ type:'text', text: userText });
  if(text) say('user', esc(text));
  msgEl.value = ''; pending = null; const fe = $('#cnFile'); if(fe) fe.value = '';
  history.push({ role:'user', content });

  busy = true; $('#cnSend').disabled = true;
  const wait = say('bot', 'Padh raha hoon…');
  try{
    const resp = await fetch(API_URL, { method:'POST',
      headers:{ 'Content-Type':'application/json', 'x-api-key': key, 'anthropic-version':'2023-06-01',
                'anthropic-dangerous-direct-browser-access':'true' },
      body: JSON.stringify({ model: MODEL, max_tokens: 2000, system: sysPrompt(), messages: history }) });
    wait.remove();
    if(!resp.ok){
      history.pop();
      const t = await resp.text();
      say('err', resp.status === 401 ? 'API key galat ya expired hai — 🔑 Key se nayi daalo.'
        : resp.status === 429 ? 'Rate limit — thodi der baad try karo.'
        : resp.status === 413 ? 'File bahut badi hai — chhoti / crop karke bhejo.'
        : 'API error ' + resp.status + ': ' + esc(t.slice(0, 200)));
      return;
    }
    const data = await resp.json();
    const reply = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
    if(!reply){ history.pop(); say('err', 'Koi jawab nahi aaya.'); return; }
    history.push({ role:'assistant', content: reply });
    handleReply(reply);
  }catch(e){
    wait.remove(); history.pop();
    say('err', 'Network error — internet check karo. (' + esc(e.message) + ')');
  }finally{
    busy = false; $('#cnSend').disabled = false;
  }
}

function handleReply(reply){
  let j = null;
  try{
    const clean = reply.replace(/```json|```/g, '').trim();
    const a = clean.indexOf('{'), b = clean.lastIndexOf('}');
    if(a >= 0 && b > a) j = JSON.parse(clean.slice(a, b + 1));
  }catch(e){}
  if(!j){ say('bot', esc(reply).replace(/\n/g, '<br>')); return; }

  const s = S();
  let got = false;
  if(j.origWorkName){ s.origName = String(j.origWorkName).trim(); got = true; }
  if(n(j.origAmount) > 0){ s.origAmt = Math.round(n(j.origAmount)); got = true; }
  if(j.tsRef) s.tsRef = String(j.tsRef).trim();
  if(Array.isArray(j.items) && j.items.length){
    const ok = j.items.map(String).filter(no => { const it = byNo(no); return it && isPct(it); });
    if(ok.length){ s.picks = [...new Set(ok)]; s.touched = true; }
  }
  if(!s.picks.length){ s.touched = false; autoPick(); }
  save();

  let html = j.reply ? esc(j.reply).replace(/\n/g, '<br>') : '';
  if(got && n(s.origAmt) > 0){
    const built = buildEstimate(Array.isArray(j.other) ? j.other : []);
    if(built){
      html += (html ? '<br><br>' : '') + '✅ <b>Estimate ban gaya.</b><br>' +
        'Original cost: <b>₹ ' + fmt0(n(s.origAmt)) + '</b><br>' +
        s.picks.map(byNo).filter(Boolean).map(it =>
          'Item ' + esc(it.itemNo) + ' @ ' + n(it.rate) + '% = <b>₹ ' + fmt(r2(n(s.origAmt) * n(it.rate) / 100)) + '</b>').join('<br>') +
        '<br><small>Amount aur naam neeche ek baar T.S. copy se mila lo — galat ho to sudhaar kar "Estimate banao" dabao.</small>';
    }
  } else {
    renderConsult();
  }
  say('bot', html || 'Theek hai.');
}

/* ------------------------------- wiring ------------------------------- */
function bind(){
  if(!$('#consultCard')) return;
  const on = (sel, ev, fn) => { const e = $(sel); if(e) e[ev] = fn; };
  on('#cnOrigName', 'oninput', e => { S().origName = e.target.value; save(); });
  on('#cnOrigAmt', 'oninput', e => { const s = S(); s.origAmt = e.target.value; autoPick(); save(); renderPicks(); });
  on('#cnTsRef', 'oninput', e => { S().tsRef = e.target.value; save(); });
  on('#cnArcRef', 'oninput', e => { store.set('rnb_cons_arcref', e.target.value); });
  on('#cnGd', 'oninput', e => { est.gd = e.target.value; save(); if(typeof renderPreview === 'function') renderPreview(); });
  on('#cnBuild', 'onclick', () => { if(buildEstimate()) toast('Consultancy estimate ban gaya — Preview & Export dekho.'); });
  on('#cnSend', 'onclick', send);
  on('#cnKey', 'onclick', askKey);
  on('#cnMsg', 'onkeydown', e => { if(e.key === 'Enter'){ e.preventDefault(); send(); } });
  on('#cnFile', 'onchange', async e => {
    const f = e.target.files && e.target.files[0];
    if(!f) return;
    if(f.size > 10 * 1024 * 1024){ toast('File 10 MB se badi hai.'); e.target.value = ''; return; }
    try{ pending = await readFile(f); toast('Attach ho gayi: ' + f.name + ' — ab Send dabao.'); }
    catch(err){ toast('File padh nahi paaya.'); }
  });
  renderConsult();
}
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();

})();
