import { DB, get, put, del, uid } from '../store.js';
import { $, ACT, ic, esc, brl, fmtDate, pad, meta, badge, F, readForm, modal, closeModal, toast, waLink, digits, parseCSV, app } from '../util.js';
import { osRow, quoteRow, warrantyState, total, sum, addrLine } from '../domain.js';

let q = '', fCity = '', fBairro = '', sort = 'az';
const match = c => !q || [c.name, c.phone, c.phone2, c.email, c.city, c.neighborhood, c.address, c.doc].join(' ').toLowerCase().includes(q.toLowerCase());
const COLORS = ['#0b5cad', '#0a8f5b', '#b45309', '#7c3aed', '#be185d', '#0e7490', '#4d7c0f', '#b91c1c'];
const colorOf = s => COLORS[[...(s || '?')].reduce((a, ch) => a + ch.charCodeAt(0), 0) % COLORS.length];
const initials = n => (n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
const distinct = k => [...new Set(DB.clients.map(c => (c[k] || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));

export function render(root) {
  const opt = (arr, cur, all) => `<option value="">${all}</option>` + arr.map(x => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('');
  root.innerHTML = `<div class="toolbar"><div class="search">${ic('search')}<input id="cq" placeholder="Buscar por nome, telefone, bairro ou cidade" value="${esc(q)}" data-input="clientSearch"></div>
    <label class="btn ghost sm file" style="padding:8px 12px">${ic('down')} Importar CSV<input type="file" accept=".csv,text/csv,text/plain" data-change="importCSV"></label>
    <button class="btn" data-act="newClient">${ic('plus')} Novo cliente</button></div>
    <div class="cfilters">
      <select data-change="cliFilter" data-k="bairro" aria-label="Bairro">${opt(distinct('neighborhood'), fBairro, 'Todos os bairros')}</select>
      <select data-change="cliFilter" data-k="city" aria-label="Cidade">${opt(distinct('city'), fCity, 'Todas as cidades')}</select>
      <select data-change="cliFilter" data-k="sort" aria-label="Ordem"><option value="az" ${sort === 'az' ? 'selected' : ''}>Ordem A–Z</option><option value="new" ${sort === 'new' ? 'selected' : ''}>Mais recentes</option><option value="os" ${sort === 'os' ? 'selected' : ''}>Mais atendimentos</option></select>
      <span class="hint" id="ccount"></span></div>
    <div id="clist"></div>`;
  list();
}
function list() {
  const osBy = {}, qBy = {}, pend = {};
  DB.os.forEach(o => { osBy[o.clientId] = (osBy[o.clientId] || 0) + 1; });
  DB.quotes.forEach(x => { qBy[x.clientId] = (qBy[x.clientId] || 0) + 1; });
  DB.finance.filter(f => f.type === 'receber' && !f.paid).forEach(f => { pend[f.clientId] = (pend[f.clientId] || 0) + (+f.value || 0); });
  let l = DB.clients.filter(c => match(c) && (!fCity || c.city === fCity) && (!fBairro || c.neighborhood === fBairro));
  l = l.sort(sort === 'new' ? (a, b) => String(b.id).localeCompare(String(a.id)) : sort === 'os' ? (a, b) => (osBy[b.id] || 0) - (osBy[a.id] || 0) || a.name.localeCompare(b.name) : (a, b) => a.name.localeCompare(b.name));
  $('#ccount').textContent = `${l.length} de ${DB.clients.length} cliente(s)`;
  let last = '';
  $('#clist').innerHTML = l.length ? `<div class="cgrid">${l.map(c => {
    const L = (c.name || '?').trim()[0].toUpperCase(), head = sort === 'az' && !q && l.length >= 20 && L !== last ? `<div class="cletter">${esc(L)}</div>` : ''; last = L;
    const where = [c.neighborhood, c.city].filter(Boolean).join(' · ');
    return `${head}<div class="ccard" data-act="openClient" data-id="${c.id}">
      <div class="cc-top"><div class="cc-av" style="background:${colorOf(c.name)}">${esc(initials(c.name))}</div><div class="cc-id"><b>${esc(c.name)}</b><small>${c.kind === 'PJ' ? 'Pessoa jurídica' : 'Pessoa física'}</small></div></div>
      <div class="cc-info"><span class="${c.phone ? '' : 'mut'}">${ic('phone')} ${esc(c.phone || 'sem telefone')}</span>${where ? `<span>${ic('pin')} ${esc(where)}</span>` : ''}</div>
      <div class="cc-foot"><span class="cc-chip">${osBy[c.id] || 0} OS</span>${qBy[c.id] ? `<span class="cc-chip">${qBy[c.id]} orçamento(s)</span>` : ''}${pend[c.id] ? `<span class="cc-chip warn">${brl(pend[c.id])} a receber</span>` : ''}
        ${c.phone ? `<span class="cc-act"><a href="${waLink(c.phone, '')}" target="_blank" rel="noopener" onclick="event.stopPropagation()" aria-label="WhatsApp">${ic('wa')}</a><a href="tel:${digits(c.phone)}" onclick="event.stopPropagation()" aria-label="Ligar">${ic('phone')}</a></span>` : ''}</div></div>`;
  }).join('')}</div>`
    : `<div class="card"><div class="empty"><b>${q || fCity || fBairro ? 'Nenhum cliente encontrado' : 'Nenhum cliente ainda'}</b>${q || fCity || fBairro ? 'Tente outro nome, telefone ou bairro.' : 'Cadastre o primeiro ou importe a lista do seu sistema atual (CSV).'}</div></div>`;
}
ACT.clientSearch = (d, el) => { q = el.value; list(); };
ACT.cliFilter = (d, el) => { if (d.k === 'bairro') fBairro = el.value; else if (d.k === 'city') fCity = el.value; else sort = el.value; list(); };

export function clientForm(id) {
  const c = get('clients', id) || {};
  modal(id ? 'Editar cliente' : 'Novo cliente', `<form data-submit="saveClient" data-id="${id || ''}"><div class="fg">
    ${F('name', 'Nome', c.name, { req: true, full: true })}
    ${F('kind', 'Tipo', c.kind || 'PF', { type: 'select', opts: [['PF', 'Pessoa física'], ['PJ', 'Pessoa jurídica']] })}${F('doc', 'CPF / CNPJ', c.doc)}
    ${F('phone', 'Telefone / WhatsApp', c.phone, { type: 'tel' })}${F('phone2', 'Telefone 2 (opcional)', c.phone2 || '', { type: 'tel' })}
    ${F('email', 'E-mail', c.email || '', { type: 'email', full: true })}
    <div class="sub" style="grid-column:1/-1">Endereço</div>
    ${F('cep', 'CEP', c.cep || '')}${F('city', 'Cidade', c.city)}
    ${F('address', 'Rua / avenida', c.address, { full: true })}
    ${F('number', 'Número', c.number || '')}${F('complement', 'Complemento', c.complement || '')}
    ${F('neighborhood', 'Bairro', c.neighborhood || '', { full: true })}
    ${F('notes', 'Observações', c.notes, { type: 'textarea', full: true })}</div>
    <div class="btns"><button class="btn">Salvar cliente</button></div></form>`);
}
ACT.newClient = () => clientForm();
ACT.editClient = d => clientForm(d.id);
ACT.saveClient = async (d, f) => {
  const v = readForm(f), o = { ...(get('clients', d.id) || {}), ...v };
  await put('clients', o); closeModal(); app.refresh(); toast('Cliente salvo');
};
ACT.deleteClient = async d => {
  const c = get('clients', d.id);
  const used = DB.os.some(o => o.clientId === d.id) || DB.quotes.some(x => x.clientId === d.id);
  if (!confirm(`Excluir ${c.name}?${used ? '\nEle tem OS ou orçamentos, que continuarão no sistema sem nome de cliente.' : ''}`)) return;
  await del('clients', d.id); closeModal(); app.refresh(); toast('Cliente excluído');
};

/* ---------- ficha do cliente ---------- */
ACT.openClient = d => {
  const c = get('clients', d.id); if (!c) return;
  const eq = DB.equipment.filter(e => e.clientId === c.id), os = DB.os.filter(o => o.clientId === c.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const qs = DB.quotes.filter(x => x.clientId === c.id).sort((a, b) => b.num - a.num), ct = DB.contracts.filter(x => x.clientId === c.id);
  const pend = DB.finance.filter(f => f.clientId === c.id && f.type === 'receber' && !f.paid);
  modal(c.name, `
    <div class="meta" style="margin-bottom:4px">${[c.phone, c.phone2, c.email, c.doc, addrLine(c)].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</div>
    ${c.notes ? `<p class="hint">${esc(c.notes)}</p>` : ''}
    <div class="btns">
      ${c.phone ? `<a class="btn ok" href="${waLink(c.phone, '')}" target="_blank" rel="noopener">${ic('wa')} WhatsApp</a><a class="btn ghost" href="tel:${digits(c.phone)}">${ic('phone')} Ligar</a>` : ''}
      <button class="btn ghost" data-act="newOSFor" data-id="${c.id}">${ic('clip')} Nova OS</button>
      <button class="btn ghost" data-act="newQuoteFor" data-id="${c.id}">${ic('doc')} Novo orçamento</button>
      <button class="btn ghost" data-act="newEquipFor" data-id="${c.id}">${ic('shield')} Novo equipamento</button>
      <button class="btn ghost" data-act="editClient" data-id="${c.id}">${ic('edit')} Editar</button>
    </div>
    ${pend.length ? `<div class="sub">A receber</div><p>${brl(sum(pend))} em ${pend.length} lançamento(s)</p>` : ''}
    <div class="sub">Equipamentos instalados (${eq.length})</div>
    ${eq.length ? eq.map(e => { const w = warrantyState(e); return `<div class="li" data-act="openEquip" data-id="${e.id}"><div class="av">${ic('shield')}</div><div class="lt"><b>${esc(e.type)} – ${esc(e.model)}</b>${meta(esc(e.location), 'garantia até ' + fmtDate(e.equipEnd))}</div><div class="rt">${badge(w.text, w.tone)}</div></div>`; }).join('') : '<p class="hint">Nenhum equipamento registrado.</p>'}
    ${(() => { const cm = DB.moves.filter(m => m.consumo && m.clientId === c.id), by = {};
      cm.forEach(m => { const p = get('products', m.pid); if (!p) return; (by[p.id] ||= { p, q: 0 }).q -= +m.qty || 0; });
      const l = Object.values(by).filter(x => x.q > 0);
      return l.length ? `<div class="sub">Material de consumo usado neste cliente</div>${l.map(x => `<div class="li"><div class="av">${ic('box')}</div><div class="lt"><b>${esc(x.p.name)}</b></div><div class="rt"><span class="v">${+x.q.toFixed(2)} ${esc(x.p.unit || 'un')}</span></div></div>`).join('')}` : ''; })()}
    <div class="sub">Ordens de serviço (${os.length})</div>
    ${os.length ? os.slice(0, 8).map(osRow).join('') : '<p class="hint">Nenhuma OS.</p>'}
    <div class="sub">Orçamentos (${qs.length})</div>
    ${qs.length ? qs.slice(0, 6).map(quoteRow).join('') : '<p class="hint">Nenhum orçamento.</p>'}
    ${ct.length ? `<div class="sub">Contratos</div>${ct.map(x => `<div class="li" data-act="openContract" data-id="${x.id}"><div class="av">${ic('repeat')}</div><div class="lt"><b>${esc(x.name)}</b>${meta(brl(x.value) + ' por mês', 'próxima visita ' + fmtDate(x.nextVisit))}</div></div>`).join('')}` : ''}
    <div class="btns"><button class="btn danger" data-act="deleteClient" data-id="${c.id}">${ic('trash')} Excluir cliente</button></div>`, { wide: true });
};
ACT.newOSFor = d => { closeModal(); ACT.newOS({ clientId: d.id }); };
ACT.newQuoteFor = d => { closeModal(); ACT.newQuote({ clientId: d.id }); };
ACT.newEquipFor = d => { closeModal(); ACT.newEquip({ clientId: d.id }); };

/* ---------- importar CSV ---------- */
ACT.importCSV = (d, el) => {
  const file = el.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = async () => {
    const rows = parseCSV(String(r.result).replace(/^﻿/, ''));
    if (!rows.length) return toast('A planilha está vazia');
    const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
    const heads = rows[0].map(norm), find = n => heads.findIndex(h => n.some(x => h.includes(x)));
    let ix = { name: find(['nome', 'cliente', 'razao']), phone: find(['telefone', 'celular', 'whats', 'fone', 'tel']), city: find(['cidade', 'municipio']), address: find(['endereco', 'logradouro', 'rua']), notes: find(['obs']), doc: find(['cpf', 'cnpj', 'documento']) };
    let body = rows.slice(1);
    if (ix.name < 0) { ix = { name: 0, phone: 1, city: 2, address: 3, notes: 4, doc: -1 }; body = rows; }
    const g = (row, k) => ix[k] >= 0 ? (row[ix[k]] || '').trim() : '';
    let added = 0;
    for (const row of body) {
      const name = g(row, 'name'); if (!name) continue;
      const phone = g(row, 'phone');
      if (DB.clients.some(c => c.name.toLowerCase() === name.toLowerCase() && digits(c.phone) === digits(phone))) continue;
      await put('clients', { id: uid(), name, phone, city: g(row, 'city'), address: g(row, 'address'), notes: g(row, 'notes'), doc: g(row, 'doc') }); added++;
    }
    el.value = ''; app.refresh(); toast(`${added} cliente(s) importado(s)`);
  };
  r.readAsText(file, 'UTF-8');
};
