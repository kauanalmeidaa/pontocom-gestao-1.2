import { DB, get, put, del } from '../store.js';
import { $, ACT, ic, esc, compressImage, brl, fmtDate, today, addDays, meta, badge, F, readForm, modal, closeModal, toast, app } from '../util.js';
import { clientName } from '../domain.js';
import { stockLow, addMove, osRow } from '../domain.js';

let q = '', onlyLow = false, tab = 'prod', days = 30;

const tabs = () => `<div class="chips">${[['prod', 'Produtos'], ['serv', 'Serviços'], ['cons', 'Consumo e compras']].map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-act="stockTab" data-v="${k}">${l}</button>`).join('')}</div>`;
const isServ = p => p.kind === 'servico';
ACT.stockTab = d => { tab = d.v; app.refresh(); };
ACT.consDays = d => { days = +d.v; app.refresh(); };

/* ---------- consumo e compras: para o setor de compras não deixar faltar material ---------- */
function consumption() {
  const from = addDays(today(), -days), rows = [];
  for (const p of DB.products.filter(x => !isServ(x))) {
    const mv = DB.moves.filter(m => m.pid === p.id && m.date > from && (m.type === 'saida' || m.consumo));
    const out = -mv.reduce((a, m) => a + (+m.qty || 0), 0), cons = -mv.filter(m => m.consumo).reduce((a, m) => a + (+m.qty || 0), 0);
    const avg = out / days, st = +p.stock || 0, left = avg > 0 ? st / avg : Infinity, min = +p.min || 0;
    if (out <= 0 && !(min > 0 && st <= min)) continue;
    rows.push({ p, out, cons, avg, st, min, left, buy: Math.max(0, Math.ceil(avg * 30 + min - st)) });
  }
  return rows.sort((a, b) => a.left - b.left || a.p.name.localeCompare(b.p.name));
}
function renderCons(root) {
  const rows = consumption(), urgent = rows.filter(r => r.left < 7 || (r.min > 0 && r.st <= r.min)).length;
  const last = DB.moves.filter(m => m.consumo && m.qty < 0).sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 12);
  root.innerHTML = `${tabs()}
  <div class="card" style="margin-bottom:12px"><div class="chips" style="margin:0">${[30, 60, 90].map(n => `<button class="chip ${days === n ? 'on' : ''}" data-act="consDays" data-v="${n}">Últimos ${n} dias</button>`).join('')}</div>
    <p class="hint" style="margin:8px 0 0">${urgent ? `<b>${urgent} material(is) pedem compra agora.</b> ` : ''}A sugestão de compra cobre os próximos 30 dias no ritmo de uso do período e ainda repõe o estoque mínimo.</p></div>
  <div class="card">${rows.length ? `<table class="buy-t"><thead><tr><th>Material</th><th class="r">Em estoque</th><th class="r">Usado no período</th><th class="r">Média por dia</th><th class="r">Dura cerca de</th><th class="r">Sugestão de compra</th><th></th></tr></thead><tbody>${rows.map(r => {
    const tone = (r.left < 7 || (r.min > 0 && r.st <= r.min)) ? 'bad' : r.left < 15 ? 'warn' : 'ok', u = esc(r.p.unit || 'un');
    return `<tr><td>${esc(r.p.name)}</td><td class="r" data-l="Em estoque">${r.st} ${u}${r.min ? `<br><small class="hint">mínimo ${r.min}</small>` : ''}</td><td class="r" data-l="Usado">${+r.out.toFixed(2)} ${u}${r.cons ? `<br><small class="hint">${+r.cons.toFixed(2)} de consumo em OS</small>` : ''}</td><td class="r" data-l="Média/dia">${+r.avg.toFixed(2)} ${u}</td><td class="r" data-l="Dura">${r.left === Infinity ? '–' : badge(Math.floor(r.left) + ' dia(s)', tone)}</td><td class="r" data-l="Comprar"><b>${r.buy ? r.buy + ' ' + u : 'não precisa'}</b></td><td class="r"><button class="btn ghost sm" data-act="entry" data-id="${r.p.id}">Entrada</button></td></tr>`; }).join('')}</tbody></table>`
    : `<div class="empty"><b>Ainda não há consumo registrado</b>Quando alguém der baixa de material na aba “Material de consumo” da OS, o uso aparece aqui, com a sugestão de compra.</div>`}</div>
  <div class="card" style="margin-top:12px"><h3>Últimos consumos em OS</h3>${last.length ? last.map(m => { const p = get('products', m.pid), o = m.osId ? get('os', m.osId) : null;
    return `<div class="li"><div class="av">${ic('box')}</div><div class="lt"><b>${esc(p ? p.name : 'Material')}</b>${meta(fmtDate(m.date), o ? 'OS ' + String(o.num).padStart(4, '0') : '', esc(m.clientId ? clientName(m.clientId) : ''))}</div><div class="rt"><span class="v">${-m.qty} ${esc(p?.unit || 'un')}</span></div></div>`; }).join('') : '<p class="hint">Nada registrado ainda.</p>'}</div>`;
}

export function render(root) {
  if (tab === 'cons') return renderCons(root);
  if (tab === 'serv') return renderServ(root);
  const low = stockLow();
  const val = DB.products.filter(p => !isServ(p)).reduce((a, p) => a + (p.stock || 0) * (p.cost || 0), 0);
  root.innerHTML = `${tabs()}<div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">
      <div class="kpi"><div class="k"><span class="led info"></span>Produtos</div><b>${DB.products.filter(p => !isServ(p)).length}</b></div>
      <div class="kpi link" data-act="toggleLow"><div class="k"><span class="led ${low.length ? 'bad' : 'ok'}"></span>Estoque baixo</div><b>${low.length}</b><small>toque para filtrar</small></div>
      <div class="kpi"><div class="k"><span class="led ok"></span>Valor em estoque</div><b>${brl(val)}</b><small>a preço de custo</small></div></div>
    <div class="toolbar"><div class="search">${ic('search')}<input placeholder="Buscar produto ou código" value="${esc(q)}" data-input="stockSearch"></div>
      <button class="btn" data-act="newProduct">${ic('plus')} Novo produto</button></div>
    ${onlyLow ? `<div class="chips"><button class="chip on" data-act="toggleLow">Mostrando só estoque baixo</button></div>` : ''}
    <div class="card" id="plist"></div>`;
  list();
}
function list() {
  const k = q.toLowerCase();
  const l = DB.products.filter(p => !isServ(p) && (!onlyLow || stockLow().includes(p)) && (!k || (p.name + ' ' + (p.sku || '')).toLowerCase().includes(k))).sort((a, b) => a.name.localeCompare(b.name));
  $('#plist').innerHTML = l.length ? l.map(p => { const lw = p.min > 0 && (p.stock || 0) <= p.min;
    return `<div class="li ${lw ? 'low' : ''}" data-act="openProduct" data-id="${p.id}"><div class="av">${p.photo ? `<img src="${esc(p.photo)}" alt="" class="av-img">` : ic('box')}</div><div class="lt"><b>${esc(p.name)}</b>${meta(esc(p.sku), 'custo ' + brl(p.cost), 'venda ' + brl(p.price))}</div><div class="rt"><span class="v">${p.stock || 0} ${esc(p.unit || 'un')}</span>${lw ? badge('Estoque baixo', 'bad') : ''}</div></div>`; }).join('')
    : `<div class="empty"><b>${DB.products.some(x => !isServ(x)) ? 'Nenhum produto encontrado' : 'Nenhum produto cadastrado'}</b>${DB.products.some(x => !isServ(x)) ? '' : 'Cadastre câmeras, centrais, motores, cabos e o que você usa nas instalações.'}</div>`;
}
ACT.stockSearch = (d, el) => { q = el.value; list(); };
ACT.toggleLow = () => { onlyLow = !onlyLow; app.refresh(); };

const photoField = p => `<input type="hidden" name="photo" value="${esc(p.photo || '')}">
  <div class="f full"><label>Foto (aparece sozinha nos orçamentos)</label><div class="iphw"><img class="iphp" id="pph" alt="" ${p.photo ? `src="${esc(p.photo)}"` : 'hidden'}>
    <label class="file sm">${ic('camera')} <span id="pphl">${p.photo ? 'Trocar foto' : 'Adicionar foto'}</span><input type="file" accept="image/*" data-change="prodPhoto"></label>
    <button type="button" class="btn ghost sm" id="pphx" data-act="rmProdPhoto" ${p.photo ? '' : 'hidden'}>Remover foto</button></div></div>`;
function setProdPhoto(src) { const f = $('#modal form'); f.elements.photo.value = src; const im = $('#pph'); im.hidden = !src; if (src) im.src = src; else im.removeAttribute('src'); $('#pphl').textContent = src ? 'Trocar foto' : 'Adicionar foto'; $('#pphx').hidden = !src; }
ACT.prodPhoto = async (d, el) => { const f = el.files[0]; if (!f) return; setProdPhoto(await compressImage(f, 640, 0.6)); el.value = ''; };
ACT.rmProdPhoto = () => setProdPhoto('');

function productForm(id, kind = 'produto') {
  const p = get('products', id) || {}, sv = (p.kind || kind) === 'servico';
  modal(id ? (sv ? 'Editar serviço' : 'Editar produto') : (sv ? 'Novo serviço' : 'Novo produto'), `<form data-submit="saveProduct" data-id="${id || ''}"><input type="hidden" name="kind" value="${sv ? 'servico' : 'produto'}"><div class="fg">
    ${F('name', sv ? 'Nome do serviço' : 'Nome do produto', p.name, { req: true, full: true })}
    ${sv ? F('sku', 'Código (opcional)', p.sku) + F('price', 'Valor do serviço (R$)', p.price ?? '', { type: 'money' }) + F('cost', 'Custo (R$, opcional)', p.cost ?? '', { type: 'money', full: true })
      : F('sku', 'Código / referência', p.sku) + F('unit', 'Unidade', p.unit || 'un', { ph: 'un, m, rolo…' }) + F('cost', 'Preço de custo (R$)', p.cost ?? '', { type: 'money' }) + F('price', 'Preço de venda (R$)', p.price ?? '', { type: 'money' })
        + (id ? '' : F('stock', 'Quantidade em estoque agora', p.stock ?? '', { type: 'number', step: 'any' })) + F('min', 'Avisar quando chegar em (mínimo)', p.min ?? '', { type: 'number', step: 'any' })}
    ${photoField(p)}</div>
    <div class="btns"><button class="btn">${sv ? 'Salvar serviço' : 'Salvar produto'}</button>${id && sv ? `<button type="button" class="btn danger" data-act="deleteProduct" data-id="${id}">${ic('trash')} Excluir serviço</button>` : ''}</div></form>`);
}
/* ---------- aba Serviços (sem estoque) ---------- */
function renderServ(root) {
  root.innerHTML = `${tabs()}<div class="toolbar"><div class="search">${ic('search')}<input placeholder="Buscar serviço" value="${esc(q)}" data-input="servSearch"></div>
    <button class="btn" data-act="newService">${ic('plus')} Novo serviço</button></div><div class="card" id="slist"></div>`;
  servList();
}
function servList() {
  const k = q.toLowerCase(), l = DB.products.filter(p => isServ(p) && (!k || (p.name + ' ' + (p.sku || '')).toLowerCase().includes(k))).sort((a, b) => a.name.localeCompare(b.name));
  $('#slist').innerHTML = l.length ? l.map(p => `<div class="li" data-act="editProduct" data-id="${p.id}"><div class="av">${p.photo ? `<img src="${esc(p.photo)}" alt="" class="av-img">` : ic('clip')}</div><div class="lt"><b>${esc(p.name)}</b>${meta(esc(p.sku), p.cost ? 'custo ' + brl(p.cost) : '')}</div><div class="rt"><span class="v">${brl(p.price)}</span></div></div>`).join('')
    : `<div class="empty"><b>${DB.products.some(isServ) ? 'Nenhum serviço encontrado' : 'Nenhum serviço cadastrado'}</b>${DB.products.some(isServ) ? '' : 'Cadastre instalação de câmeras, manutenção de cerca, visita técnica… Eles aparecem separados dos produtos no orçamento e na OS.'}</div>`;
}
ACT.servSearch = (d, el) => { q = el.value; servList(); };
ACT.newService = () => productForm('', 'servico');
ACT.newProduct = () => productForm('', 'produto');
ACT.editProduct = d => productForm(d.id);
ACT.saveProduct = async (d, f) => {
  const v = readForm(f), old = get('products', d.id);
  const o = { ...(old || { stock: 0 }), ...v };
  if (!old) o.stock = +v.stock || 0;
  if (v.kind === 'servico') { o.stock = 0; o.min = 0; o.unit = 'serv'; }
  await put('products', o); closeModal(); app.refresh(); toast('Produto salvo');
};
ACT.deleteProduct = async d => {
  if (!confirm('Excluir este produto? O histórico de movimentações também some.')) return;
  for (const m of DB.moves.filter(m => m.pid === d.id)) await del('moves', m.id);
  await del('products', d.id); closeModal(); app.refresh(); toast('Produto excluído');
};

ACT.openProduct = d => {
  const p = get('products', d.id), mv = DB.moves.filter(m => m.pid === p.id).sort((a, b) => (b.date || '').localeCompare(a.date || '') || 0).slice(0, 12);
  modal(p.name, `${p.photo ? `<img src="${esc(p.photo)}" alt="" style="max-width:150px;max-height:150px;border-radius:12px;margin-bottom:10px">` : ''}
    <div class="kpis" style="grid-template-columns:repeat(3,1fr)"><div class="kpi"><div class="k">Em estoque</div><b>${p.stock || 0}</b><small>${esc(p.unit || 'un')}</small></div><div class="kpi"><div class="k">Custo</div><b>${brl(p.cost)}</b></div><div class="kpi"><div class="k">Venda</div><b>${brl(p.price)}</b></div></div>
    <div class="btns" style="margin-top:0"><button class="btn" data-act="entry" data-id="${p.id}">${ic('plus')} Entrada de estoque</button><button class="btn ghost" data-act="adjust" data-id="${p.id}">Ajustar quantidade</button><button class="btn ghost" data-act="editProduct" data-id="${p.id}">${ic('edit')} Editar</button></div>
    <div class="sub">Últimas movimentações</div>
    ${mv.length ? `<table class="t"><tbody>${mv.map(m => `<tr><td>${fmtDate(m.date)}</td><td>${m.type === 'entrada' ? 'Entrada' : m.type === 'saida' ? 'Saída' : 'Ajuste'}${m.note ? ' – ' + esc(m.note) : ''}</td><td class="r"><b>${m.qty > 0 ? '+' : ''}${m.qty}</b></td></tr>`).join('')}</tbody></table>` : '<p class="hint">Nenhuma movimentação ainda. As saídas acontecem sozinhas quando você conclui uma OS com este produto.</p>'}
    <div class="btns"><button class="btn danger" data-act="deleteProduct" data-id="${p.id}">${ic('trash')} Excluir produto</button></div>`);
};

ACT.entry = d => {
  const p = get('products', d.id);
  modal('Entrada – ' + p.name, `<form data-submit="saveEntry" data-id="${p.id}"><div class="fg">
    ${F('qty', 'Quantidade que chegou', '', { type: 'number', step: 'any', req: true })}${F('cost', 'Custo unitário (R$)', p.cost ?? '', { type: 'money' })}
    ${F('supplier', 'Fornecedor / observação', '', { full: true })}
    <div class="f full"><label class="chk"><input type="checkbox" name="payable" checked><span>Lançar em Contas a pagar</span></label></div>
    ${F('due', 'Vencimento do pagamento', addDays(today(), 7), { type: 'date' })}</div>
    <div class="btns"><button class="btn">Registrar entrada</button></div></form>`);
};
ACT.saveEntry = async (d, f) => {
  const v = readForm(f), p = get('products', d.id); if (!(v.qty > 0)) return toast('Informe a quantidade');
  if (v.cost > 0) { p.cost = v.cost; await put('products', p); }
  await addMove(p.id, 'entrada', v.qty, { note: v.supplier || 'Compra' });
  if (v.payable && v.cost > 0) await put('finance', { type: 'pagar', desc: `Compra: ${p.name} (${v.qty} ${p.unit || 'un'})${v.supplier ? ' – ' + v.supplier : ''}`, value: v.qty * v.cost, due: v.due, paid: false, category: 'Compra de material' });
  closeModal(); app.refresh(); toast('Entrada registrada');
};
ACT.adjust = d => {
  const p = get('products', d.id);
  modal('Ajustar – ' + p.name, `<form data-submit="saveAdjust" data-id="${p.id}"><div class="fg">
    ${F('real', 'Quantidade real em estoque', p.stock || 0, { type: 'number', step: 'any', req: true })}${F('why', 'Motivo (contagem, perda, devolução…)', '')}</div>
    <div class="btns"><button class="btn">Ajustar</button></div></form>`);
};
ACT.saveAdjust = async (d, f) => {
  const v = readForm(f), p = get('products', d.id), diff = v.real - (p.stock || 0);
  if (diff !== 0) await addMove(p.id, 'ajuste', diff, { note: v.why || 'Ajuste de contagem' });
  closeModal(); app.refresh(); toast('Estoque ajustado');
};
