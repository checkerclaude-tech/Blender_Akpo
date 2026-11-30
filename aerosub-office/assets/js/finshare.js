/* Aerosub Office: share a finance document (quotation, invoice, commercial, ...).
 * The person chooses how: an app notification, an email from their own mailbox (so a copy stays in their Sent folder), or both. No inline handlers (CSP). */
(() => {
  'use strict';
  const X = window.OfficeExt; if (!X || X._fsLoaded) return; X._fsLoaded = 1;
  const { api, modal, toast, esc } = X; const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const NAME = { proforma: 'Quotation', invoice: 'Invoice', commercial: 'Commercial', receipt: 'Receipt', requisition: 'Requisition' };

  async function shareDoc(d) {
    let r; try { r = await api('finance/doc/' + d.id + '/share'); } catch (e) { toast(e.message); return; }
    const mine = r.mail && r.mail.mine, picked = new Set(), label = (NAME[d.doc_type] || 'Document') + ' ' + d.number;
    const m = modal('<div class="row"><h2 class="grow">Share ' + esc(label) + '</h2><button class="btn ghost sm" id="cx">✕</button></div>' +
      '<div class="field" style="margin-top:8px"><label>How should it be shared?</label>' +
      '<label class="sh-radio"><input type="radio" name="fs-how" value="app" checked> 🔔 App notification <span class="muted small">(colleagues get a notification and can open it)</span></label>' +
      '<label class="sh-radio"><input type="radio" name="fs-how" value="mail"> ✉ Email <span class="muted small">(the Excel copy is attached)</span></label>' +
      '<label class="sh-radio"><input type="radio" name="fs-how" value="both"> 🔔✉ Both</label></div>' +
      '<div class="field"><label>Colleagues</label><input id="fs-q" placeholder="Search by name or department"></div><div class="sh-list" id="fs-list"></div>' +
      '<div id="fs-mailbox" hidden><div class="field" style="margin-top:8px"><label>Other email addresses (optional, separated by commas)</label><input id="fs-to" placeholder="name@company.com" autocomplete="off"></div>' +
      '<div class="field"><label>Subject</label><input id="fs-sub" maxlength="300" value="' + esc(label + (d.client_name ? ' · ' + d.client_name : '')) + '"></div>' +
      '<div class="field"><label>Send the email from</label><label class="sh-radio"><input type="radio" name="fs-via" value="mine"' + (mine ? ' checked' : ' disabled') + '> My email account' + (mine ? ' (' + esc(mine) + ') — a copy stays in my Sent folder' : ' <span class="muted small">(not connected yet in the Mail tab)</span>') + '</label>' +
      '<label class="sh-radio"><input type="radio" name="fs-via" value="system"' + (mine ? '' : ' checked') + '> Aerosub office sender <span class="muted small">(my name, replies come to me)</span></label></div></div>' +
      '<div class="field"><label>Message (optional)</label><textarea id="fs-msg" rows="3" maxlength="2000" placeholder="Say a few words about it"></textarea></div>' +
      '<div class="err" id="er" role="alert"></div><div class="row" style="margin-top:12px"><button class="btn" id="go">Share</button><span class="muted small" id="shn"></span></div>');
    $('#cx', m).onclick = () => m.close();
    const how = () => ($('input[name=fs-how]:checked', m) || {}).value || 'app';
    const paint = () => { const q = $('#fs-q', m).value.trim().toLowerCase(); $('#fs-list', m).innerHTML = r.people.filter(p => !q || (p.name + ' ' + (p.department || '')).toLowerCase().includes(q)).map(p => '<label class="sh-row"><input type="checkbox" data-u="' + p.id + '"' + (picked.has(p.id) ? ' checked' : '') + '> <span>' + esc(p.name) + '</span> <span class="muted small">' + esc(p.department || '') + '</span></label>').join('') || '<div class="muted small" style="padding:8px">Nobody found.</div>';
      $$('[data-u]', m).forEach(c => c.onchange = () => { c.checked ? picked.add(+c.dataset.u) : picked.delete(+c.dataset.u); }); };
    paint(); $('#fs-q', m).oninput = paint;
    $$('input[name=fs-how]', m).forEach(x => x.onchange = () => { $('#fs-mailbox', m).hidden = how() === 'app'; });
    $('#go', m).onclick = async () => {
      $('#er', m).textContent = ''; const h = how(), to = $('#fs-to', m).value.trim();
      if (h === 'app' && !picked.size) { $('#er', m).textContent = 'Tick at least one colleague'; return; }
      if (h !== 'app' && !picked.size && !to) { $('#er', m).textContent = 'Tick a colleague or type an email address'; return; }
      $('#go', m).disabled = true; $('#shn', m).textContent = 'Sending…';
      try { const x = await api('finance/doc/' + d.id + '/share', { method: 'POST', data: { how: h, user_ids: [...picked], to, subject: $('#fs-sub', m).value.trim(), message: $('#fs-msg', m).value.trim(), via: ($('input[name=fs-via]:checked', m) || {}).value || 'mine' } }); m.close(); toast((x.done || ['Shared']).join(' · ')); }
      catch (er) { $('#er', m).textContent = er.message; $('#go', m).disabled = false; $('#shn', m).textContent = ''; }
    };
  }
  X.shareFinDoc = shareDoc;

  const prev = X.finDocHook;
  X.finDocHook = (d, v, id) => {
    if (prev) prev(d, v, id);
    const bar = $$('.row.noprint', v)[1] || $$('.row.noprint', v)[0]; if (!bar || $('#fshare', v) || d.status === 'void') return;
    const b = document.createElement('button'); b.className = 'btn ghost sm'; b.id = 'fshare'; b.textContent = 'Share'; b.onclick = () => shareDoc(d); bar.appendChild(b);
  };
})();
