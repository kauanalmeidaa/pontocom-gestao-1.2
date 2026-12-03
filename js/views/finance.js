import { DB, get, put, del } from '../store.js';
import { $, ACT, ic, esc, brl, fmtDate, today, addMonths, addDays, lastMonths, monthLabel, barChart, meta, badge, F, readForm, modal, closeModal, toast, app, daysBetween, pad } from '../util.js';
import { clientOpts, clientName, sum, total } from '../domain.js';
import { settings } from '../store.js';
import { receiptButtons } from '../docs.js';

let tab = 'receber', flt = 'pendentes', gP = 1, gCat = '';
const INCOME_CATS = ['Serviços', 'Produtos', 'Contratos de manutenção', 'Outros'];
const catList = (type, cur) => { const l = type === 'pagar' ? [...(settings().expenseCats || [])] : INCOME_CATS; if (cur && !l.includes(cur)) l.push(cur); return l; };
const METHODS = ['PIX', 'Dinheiro', 'Cartão', 'Boleto', 'Transferência'];

export function render(root) {
  const t = today(), all = DB.finance.filter(f => tab === 'fluxo' || f.type === tab);
  const pend = DB.finance.filter(f => !f.paid);
  const rec = pend.filter(f => f.type === 'receber'), pay = pend.filter(f => f.type === 'pagar');
  const late = rec.filter(f => f.due < t);
  const month = t.slice(0, 7);
  const inMonth = DB.finance.filter(f => f.paid && (f.paidDate || '').slice(0, 7) === month);
  root.innerHTML = `<div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
      <div class="kpi"><div class="k"><span class="led info"></span>A receber</div><b>${brl(sum(rec))}</b><small>${rec.length} lançamento(s)</small></div>
      <div class="kpi"><div class="k"><span class="led ${late.length ? 'bad' : 'ok'}"></span>Em atraso</div><b>${brl(sum(late))}</b><small>${late.length} cobrança(s)</small></div>
      <div class="kpi"><div class="k"><span class="led warn"></span>A pagar</div><b>${brl(sum(pay))}</b><small>${pay.length} conta(s)</small></div>
      <div class="kpi"><div class="k"><span class="led ok"></span>Saldo do mês</div><b>${brl(sum(inMonth.filter(f => f.type === 'receber')) - sum(inMonth.filter(f => f.type === 'pagar')))}</b><small>recebido menos pago</small></div>
      <div class="kpi link" data-act="finTab" data-v="gastos"><div class="k"><span class="led warn"></span>Gasto no mês</div><b>${brl(sum(inMonth.filter(f => f.type === 'pagar')))}</b><small>ver com o que gastei</small></div></div>
    <div class="toolbar"><div class="chips" style="margin:0;flex:1">${[['receber', 'A receber'], ['pagar', 'A pagar'], ['gastos', 'Gastos'], ['fluxo', 'Fluxo de caixa']].map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-act="finTab" data-v="${k}">${l}</button>`).join('')}</div>
      <button class="btn" data-act="newFin">${ic('plus')} Novo lançamento</button></div>
    ${tab === 'fluxo' ? flow() : tab === 'gastos' ? gastos() : `<div class="chips">${[['pendentes', 'Pendentes'], ['atrasados', 'Atrasados'], ['pagos', 'Pagos'], ['todos', 'Todos']].map(([k, l]) => `<button class="chip ${flt === k ? 'on' : ''}" data-act="finFlt" data-v="${k}">${l}</button>`).join('')}</div><div class="card" id="flist">${rows(all)}</div>`}`;
}
function rows(all) {
  const t = today();
  const l = all.filter(f => flt === 'todos' || (flt === 'pendentes' && !f.paid) || (flt === 'pagos' && f.paid) || (flt === 'atrasados' && !f.paid && f.due < t))
    .sort((a, b) => flt === 'pagos' ? (b.paidDate || '').localeCompare(a.paidDate || '') : (a.due || '').localeCompare(b.due || ''));
  if (!l.length) return `<div class="empty"><b>Nada por aqui</b>${tab === 'receber' ? 'As cobranças das OS concluídas aparecem sozinhas nesta lista.' : 'Lance contas como aluguel, combustível e compras.'}</div>`;
  return l.map(f => {
    const late = !f.paid && f.due < t, d = daysBetween(t, f.due);
    return `<div class="li" data-act="openFin" data-id="${f.id}"><div class="av">${ic('money')}</div><div class="lt"><b>${esc(f.desc)}</b>${meta(f.clientId ? esc(clientName(f.clientId)) : '', f.paid ? 'pago em ' + fmtDate(f.paidDate) + (f.method ? ' (' + esc(f.method) + ')' : '') : 'vence ' + fmtDate(f.due), esc(f.category))}</div>
      <div class="rt"><span class="v">${brl(f.value)}</span>${f.paid ? badge('Pago', 'ok') : late ? badge('Atrasado ' + (-d) + 'd', 'bad') : d <= 3 ? badge('Vence em breve', 'warn') : badge('Pendente', 'info')}</div></div>`;
  }).join('');
}
/* ---------- gastos: quanto já foi pago e com o quê ---------- */
const G_OPTS = [[1, 'Este mês'], [3, 'Últimos 3 meses'], [6, 'Últimos 6 meses'], [12, 'Últimos 12 meses'], [0, 'Tudo']];
function gastos() {
  const start = +gP ? addMonths(today().slice(0, 8) + '01', -(+gP - 1)) : '';
  const all = DB.finance.filter(f => f.type === 'pagar' && f.paid && (f.paidDate || '') >= start);
  const tot = sum(all), cats = {};
  all.forEach(f => { const c = f.category || 'Sem categoria'; (cats[c] ||= { v: 0, n: 0 }); cats[c].v += +f.value || 0; cats[c].n++; });
  const list = Object.entries(cats).sort((a, b) => b[1].v - a[1].v), max = list[0]?.[1].v || 1;
  const items = all.filter(f => !gCat || (f.category || 'Sem categoria') === gCat).sort((a, b) => (b.paidDate || '').localeCompare(a.paidDate || '')).slice(0, 150);
  const aPagar = sum(DB.finance.filter(f => f.type === 'pagar' && !f.paid));
  return `<div class="toolbar"><div class="f" style="min-width:220px">${F('gp', 'Período', gP, { type: 'select', opts: G_OPTS, attrs: 'data-change="gastoP"' })}</div></div>
    <div class="card"><div class="k" style="display:flex;align-items:center;gap:8px;color:var(--mut)"><span class="led warn"></span>Total gasto no período</div><b style="display:block;font-size:30px;letter-spacing:-.03em;margin:6px 0 2px">${brl(tot)}</b><small style="color:var(--mut)">${all.length} pagamento(s)${aPagar ? ' · ainda a pagar: ' + brl(aPagar) : ''}</small></div>
    <div class="card"><h3>Com o que gastei<small>toque numa categoria para ver os itens</small></h3>${list.length ? list.map(([c, x]) => `<div class="gcat ${gCat === c ? 'on' : ''}" data-act="gastoCat" data-v="${esc(c)}"><div style="display:flex;justify-content:space-between;gap:10px"><span>${esc(c)} <small style="color:var(--mut)">${x.n}×</small></span><b>${brl(x.v)} <small style="color:var(--mut);font-weight:500">${Math.round(x.v / tot * 100)}%</small></b></div><div class="bar"><i style="width:${Math.max(3, Math.round(x.v / max * 100))}%"></i></div></div>`).join('') : '<div class="empty"><b>Nenhum gasto pago neste período</b>Lance uma conta em “Novo lançamento” (tipo A pagar) e dê baixa quando pagar.</div>'}</div>
    ${list.length ? `<div class="card"><h3>${gCat ? esc(gCat) : 'Todos os gastos'}<small>${items.length} item(ns)</small></h3>${items.map(f => `<div class="li" data-act="openFin" data-id="${f.id}"><div class="av">${ic('money')}</div><div class="lt"><b>${esc(f.desc)}</b>${meta(fmtDate(f.paidDate), esc(f.category || 'Sem categoria'), f.method ? esc(f.method) : '')}</div><div class="rt"><span class="v">${brl(f.value)}</span></div></div>`).join('')}</div>` : ''}`;
}
ACT.gastoP = (d, el) => { gP = +el.value; gCat = ''; app.refresh(); };
ACT.gastoCat = d => { gCat = gCat === d.v ? '' : d.v; app.refresh(); };

function flow() {
  const months = lastMonths(6), ahead = [1, 2].map(n => addMonths(today().slice(0, 8) + '01', n).slice(0, 7));
  const ms = [...months, ...ahead], cur = today().slice(0, 7);
  const val = (type, m) => sum(DB.finance.filter(f => f.type === type && (f.paid ? (f.paidDate || '').slice(0, 7) : (f.due || '').slice(0, 7)) === m));
  const ins = ms.map(m => val('receber', m)), outs = ms.map(m => val('pagar', m));
  return `<div class="card"><h3>Fluxo de caixa<small>meses futuros mostram o que está previsto</small></h3>${barChart(ms.map(monthLabel), [{ name: 'Entradas', color: 'var(--brand)', values: ins, faded: ms.map(m => m > cur) }, { name: 'Saídas', color: '#64748b', values: outs, faded: ms.map(m => m > cur) }])}
    <div class="scroll-x" style="margin-top:12px"><table class="t"><thead><tr><th>Mês</th><th class="r">Entradas</th><th class="r">Saídas</th><th class="r">Resultado</th></tr></thead><tbody>${ms.map((m, i) => `<tr><td>${monthLabel(m)}${m > cur ? ' (previsto)' : ''}</td><td class="r">${brl(ins[i])}</td><td class="r">${brl(outs[i])}</td><td class="r"><b>${brl(ins[i] - outs[i])}</b></td></tr>`).join('')}</tbody></table></div></div>`;
}
ACT.finTab = d => { tab = d.v; app.refresh(); };
ACT.finFlt = d => { flt = d.v; app.refresh(); };

function form(id, pre = {}) {
  const f = get('finance', id) || { type: (tab === 'pagar' || tab === 'gastos') ? 'pagar' : 'receber', due: today(), ...pre };
  modal(id ? 'Lançamento' : 'Novo lançamento', `<form data-submit="saveFin" data-id="${id || ''}"><div class="fg">
    ${F('type', 'Tipo', f.type, { type: 'select', opts: [['receber', 'A receber (entrada)'], ['pagar', 'A pagar (saída)']], attrs: 'data-change="finType"' })}${F('value', 'Valor (R$)', f.value ?? '', { type: 'money', req: true })}
    ${F('desc', 'Descrição', f.desc, { req: true, full: true })}
    ${F('due', 'Vencimento', f.due, { type: 'date' })}${F('category', 'Categoria', f.category || '', { type: 'select', opts: [['', 'Escolha…'], ...catList(f.type, f.category).map(x => [x, x])] })}
    ${F('clientId', 'Cliente (opcional)', f.clientId || '', { type: 'select', opts: clientOpts(), full: true })}</div>
    <div class="btns"><button class="btn">Salvar</button></div></form>
    ${id ? `<div class="btns">${f.paid ? `${f.type === 'receber' ? receiptButtons(f) : ''}<button class="btn ghost" data-act="unpay" data-id="${id}">Desfazer baixa</button>` : `<button class="btn ok" data-act="pay" data-id="${id}">${ic('check')} Dar baixa (pago)</button>`}<button class="btn danger" data-act="deleteFin" data-id="${id}">${ic('trash')} Excluir</button></div>` : ''}`);
}
ACT.finType = (d, el) => { const sel = el.closest('form').elements.category, cur = sel.value; sel.innerHTML = '<option value="">Escolha…</option>' + catList(el.value, '').map(x => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join(''); };
ACT.newFin = () => form('');
ACT.openFin = d => form(d.id);
ACT.saveFin = async (d, f) => { const v = readForm(f); await put('finance', { ...(get('finance', d.id) || { paid: false }), ...v }); closeModal(); app.refresh(); toast('Lançamento salvo'); };
ACT.deleteFin = async d => { if (!confirm('Excluir este lançamento?')) return; await del('finance', d.id); closeModal(); app.refresh(); toast('Lançamento excluído'); };
ACT.pay = d => {
  const f = get('finance', d.id);
  modal('Dar baixa', `<form data-submit="savePay" data-id="${f.id}"><p style="margin-bottom:12px"><b>${esc(f.desc)}</b><br>${brl(f.value)}</p><div class="fg">${F('paidDate', 'Data do pagamento', today(), { type: 'date' })}${F('method', 'Forma de pagamento', 'PIX', { type: 'select', opts: METHODS })}</div><div class="btns"><button class="btn ok">Confirmar pagamento</button></div></form>`);
};
ACT.savePay = async (d, f) => { const v = readForm(f), x = get('finance', d.id); x.paid = true; x.paidDate = v.paidDate; x.method = v.method; await put('finance', x); closeModal(); app.refresh(); toast('Baixa registrada'); if (x.type === 'receber') ACT.receiptPrompt({ id: x.id }); };
ACT.unpay = async d => { const x = get('finance', d.id); x.paid = false; x.paidDate = ''; x.method = ''; await put('finance', x); closeModal(); app.refresh(); toast('Baixa desfeita'); };

/* ---------- cobrança da OS: já pagou, paga depois ou parcelado ---------- */
const planDocs = o => DB.finance.filter(f => f.osId === o.id && f.type === 'receber');
/* botões extras na tela da OS (parcelas e forma de pagamento) */
export function planButtons(o) {
  const docs = planDocs(o); if (!docs.length) return '';
  const any = docs.some(f => f.paid), main = get('finance', o.finId);
  return `<div class="btns">${docs.length > 1 ? `<p class="hint" style="width:100%;margin:0">Parcelado: ${docs.filter(f => f.paid).length} de ${docs.length} recebido(s) · falta receber ${brl(sum(docs.filter(f => !f.paid)))}</p><button type="button" class="btn ghost" data-act="seePlan">${ic('money')} Ver parcelas no financeiro</button>` : ''}${!any && main ? `<button type="button" class="btn ghost" data-act="chargePrompt" data-id="${main.id}" data-back="${o.id}">${ic('money')} Forma de pagamento / parcelar</button>` : ''}</div>`;
}
ACT.seePlan = () => { closeModal(); tab = 'receber'; flt = 'todos'; if (location.hash === '#/finance') app.refresh(); else location.hash = '#/finance'; };
ACT.payLater = d => d.back ? ACT.openOS({ id: d.back }) : closeModal();

function buildPlan(tot, x) {
  const T = Math.round(tot * 100), entry = Math.round((+x.entry || 0) * 100), n = Math.min(60, Math.max(1, Math.floor(+x.n) || 1));
  if (entry < 0) return { err: 'A entrada não pode ser negativa.' };
  if (entry >= T) return { err: 'A entrada precisa ser menor que o total. Se o cliente pagou tudo, use “Já pagou”.' };
  const pv = Math.round((+x.pv || 0) * 100), rest = T - entry, first = x.first || addMonths(today(), 1), rows = [];
  const cnt = pv > 0 ? Math.ceil(rest / pv) : n;                      // se informou o valor da parcela, a quantidade sai da conta
  if (cnt > 120) return { err: 'Parcelas demais. Aumente o valor da parcela.' };
  const base = pv > 0 ? pv : Math.floor(rest / cnt);
  const dueOf = i => x.freq === '7' ? addDays(first, 7 * i) : x.freq === '14' ? addDays(first, 14 * i) : addMonths(first, i);
  if (entry) rows.push({ part: 'Entrada', value: entry / 100, due: x.entryDate || today(), paid: !!x.entryPaid, paidDate: x.entryDate || today(), method: x.entryMethod });
  for (let i = 0; i < cnt; i++) rows.push({ part: `Parcela ${i + 1}/${cnt}`, value: (i === cnt - 1 ? rest - base * (cnt - 1) : base) / 100, due: dueOf(i), paid: false, planMethod: x.planMethod2 });
  return { rows };
}
ACT.chargePrompt = d => {
  const f = get('finance', d.id); if (!f) return;
  const o = f.osId ? get('os', f.osId) : null;
  if (o && planDocs(o).some(g => g.paid)) return toast('Já existe pagamento recebido nesta OS. Ajuste cada parcela no Financeiro.');
  const tot = o ? total(o) : +f.value, t = today(), M = METHODS.map(x => [x, x]);
  modal('Pagamento da OS', `<form data-submit="savePlan" data-id="${f.id}" data-back="${o ? o.id : ''}" data-tot="${tot}">
    <p style="margin-bottom:2px"><b>${esc(f.desc.split(' – Parcela')[0].split(' – Entrada')[0])}</b></p>
    <p class="hint" style="margin:0 0 12px">Valor total: <b>${brl(tot)}</b>. Só entra no que você recebeu quando for pago.</p>
    <input type="hidden" name="mode" value="now">
    <div class="chips" style="flex-wrap:wrap;overflow:visible">${[['now', 'Já pagou'], ['later', 'Vai pagar depois'], ['parc', 'Parcelado']].map(([k, l], i) => `<button type="button" class="chip ${i ? '' : 'on'}" data-act="payMode" data-v="${k}">${l}</button>`).join('')}</div>
    <div data-pm="now"><div class="fg">${F('paidDate', 'Data do pagamento', t, { type: 'date' })}${F('method', 'Forma de pagamento', 'PIX', { type: 'select', opts: M })}</div></div>
    <div data-pm="later" hidden><div class="fg">${F('dueLater', 'Data combinada para o cliente pagar', addDays(t, 7), { type: 'date' })}${F('planMethod', 'Forma de pagamento prevista', 'PIX', { type: 'select', opts: M })}</div><p class="hint">A cobrança fica em “A receber” e avisa nos Lembretes perto do vencimento.</p></div>
    <div data-pm="parc" hidden><div class="fg">${F('entry', 'Entrada (R$) — deixe vazio se não houver', '', { type: 'money', attrs: 'data-input="payCalc"' })}${F('entryDate', 'Data da entrada', t, { type: 'date', attrs: 'data-input="payCalc"' })}
      ${F('entryMethod', 'Forma da entrada', 'PIX', { type: 'select', opts: M })}<div class="f"><label>&nbsp;</label><label class="chk" style="border:0"><input type="checkbox" name="entryPaid" checked data-change="payCalc"><span>Já recebi a entrada</span></label></div>
      ${F('freq', 'Parcelas', 'm', { type: 'select', opts: [['7', 'Toda semana'], ['14', 'A cada 15 dias'], ['m', 'Todo mês']], attrs: 'data-change="payFreq"' })}${F('first', 'Vencimento da 1ª parcela', addMonths(t, 1), { type: 'date', attrs: 'data-input="payCalc"' })}
      ${F('pv', 'Valor de cada parcela (R$)', '', { type: 'money', attrs: 'data-input="payCalc"' })}${F('n', 'ou quantidade de parcelas', 2, { type: 'number', attrs: 'min="1" max="60" step="1" data-input="payCalc"' })}
      <p class="hint full" style="grid-column:1/-1;margin:-4px 0 0">Informe o valor de cada parcela <b>ou</b> a quantidade. Se informar o valor, a quantidade é calculada e a última parcela leva o que sobrar.</p>
      ${F('planMethod2', 'Forma prevista das parcelas', 'PIX', { type: 'select', opts: M, full: true })}</div>
      <div id="payPrev" style="margin-top:10px"></div></div>
    <div class="btns"><button class="btn">${ic('check')} Salvar</button><button type="button" class="btn ghost" data-act="payLater" data-back="${o ? o.id : ''}">Decidir depois</button></div></form>`);
  ACT.payCalc({}, $('#modal form [name=n]'));
};
ACT.payMode = (d, el) => {
  const f = el.closest('form'); f.elements.mode.value = d.v;
  f.querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b === el));
  f.querySelectorAll('[data-pm]').forEach(p => p.hidden = p.dataset.pm !== d.v);
};
ACT.payFreq = (d, el) => {
  const f = el.closest('form'), t = today();
  f.elements.first.value = el.value === '7' ? addDays(t, 7) : el.value === '14' ? addDays(t, 14) : addMonths(t, 1);
  ACT.payCalc({}, el);
};
ACT.payCalc = (d, el) => {
  const f = el.closest('form'), out = $('#payPrev', f); if (!out) return;
  const p = buildPlan(+f.dataset.tot, readForm(f));
  out.innerHTML = p.err ? `<p class="err">${esc(p.err)}</p>` : `<div class="scroll-x"><table class="t"><thead><tr><th>Quando</th><th>Vencimento</th><th class="r">Valor</th></tr></thead><tbody>${p.rows.map(r => `<tr><td>${esc(r.part)}${r.paid ? ' <small style="color:var(--ok)">recebida</small>' : ''}</td><td>${fmtDate(r.due)}</td><td class="r"><b>${brl(r.value)}</b></td></tr>`).join('')}</tbody></table></div><p class="hint">Cada linha vira um lançamento em “A receber” e só conta como recebido quando você der baixa nela.</p>`;
};
ACT.savePlan = async (d, form) => {
  const x = readForm(form), f = get('finance', d.id); if (!f) return;
  const o = f.osId ? get('os', f.osId) : null, tot = +form.dataset.tot;
  const base = o ? `OS ${pad(o.num)} – ${clientName(o.clientId)}` : f.desc.split(' – Parcela')[0].split(' – Entrada')[0];
  const reset = () => { delete f.part; delete f.grp; delete f.planMethod; f.paid = false; f.paidDate = ''; f.method = ''; f.desc = base; f.value = tot; };
  let plan = null;
  if (x.mode === 'parc') { plan = buildPlan(tot, x); if (plan.err) return toast(plan.err); }
  if (o) for (const g of planDocs(o)) if (g.id !== f.id && !g.paid) await del('finance', g.id);   // refazer o plano: tira as parcelas antigas
  reset();
  let paidId = '';
  if (x.mode === 'now') { f.paid = true; f.paidDate = x.paidDate; f.method = x.method; paidId = f.id; }
  else if (x.mode === 'later') { f.due = x.dueLater || f.due; f.planMethod = x.planMethod; }
  else {
    const grp = o ? o.id : f.id;
    for (const [i, r] of plan.rows.entries()) {
      const doc = i ? { type: 'receber', osId: f.osId, clientId: f.clientId, category: f.category || 'Serviços' } : f;
      Object.assign(doc, { desc: `${base} – ${r.part}`, value: r.value, due: r.due, paid: !!r.paid, paidDate: r.paid ? r.paidDate : '', method: r.paid ? r.method : '', part: r.part, grp });
      if (r.planMethod) doc.planMethod = r.planMethod;
      const saved = i ? await put('finance', doc) : doc;
      if (r.paid && !paidId) paidId = saved.id || f.id;
    }
  }
  await put('finance', f);
  if (o) await put('os', { ...get('os', o.id), payAsked: true });
  app.refresh();
  toast(x.mode === 'now' ? 'Pagamento registrado' : x.mode === 'later' ? 'Cobrança agendada para ' + fmtDate(f.due) : 'Parcelamento lançado no financeiro');
  if (paidId) ACT.receiptPrompt({ id: paidId }); else d.back ? ACT.openOS({ id: d.back }) : closeModal();
};
