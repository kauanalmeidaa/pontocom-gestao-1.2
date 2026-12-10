import { DB, get, put, del } from '../store.js';
import { $, ACT, ic, esc, brl, fmtDate, today, addMonths, addDays, lastMonths, monthLabel, barChart, meta, badge, F, readForm, modal, closeModal, toast, app, daysBetween, pad } from '../util.js';
import { clientOpts, clientName, sum, total, balanceOf, syncAdv, bankBalance, bankMoves, can } from '../domain.js';
import { settings, saveSettings } from '../store.js';
import { receiptButtons } from '../docs.js';

let tab = 'receber', flt = 'pendentes';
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
  const bank = bankBalance();
  root.innerHTML = `<div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
      <div class="kpi link" data-act="bankSet"><div class="k"><span class="led ${bank && bank.value < 0 ? 'bad' : 'ok'}"></span>Saldo em conta</div><b>${bank ? brl(bank.value) : 'Informar'}</b><small>${bank ? 'previsto ' + brl(bank.value + sum(rec) - sum(pay)) + ' · toque p/ conferir' : 'toque e informe o saldo do banco'}</small></div>
      <div class="kpi"><div class="k"><span class="led info"></span>A receber</div><b>${brl(sum(rec))}</b><small>${rec.length} lançamento(s)</small></div>
      <div class="kpi"><div class="k"><span class="led ${late.length ? 'bad' : 'ok'}"></span>Em atraso</div><b>${brl(sum(late))}</b><small>${late.length} cobrança(s)</small></div>
      <div class="kpi"><div class="k"><span class="led warn"></span>A pagar</div><b>${brl(sum(pay))}</b><small>${pay.length} conta(s)</small></div>
      <div class="kpi"><div class="k"><span class="led ok"></span>Saldo do mês</div><b>${brl(sum(inMonth.filter(f => f.type === 'receber')) - sum(inMonth.filter(f => f.type === 'pagar')))}</b><small>recebido menos pago</small></div>
      <div class="kpi link" data-act="finTab" data-v="gastos"><div class="k"><span class="led warn"></span>Gasto no mês</div><b>${brl(sum(inMonth.filter(f => f.type === 'pagar')))}</b><small>ver com o que gastei</small></div></div>
    <div class="toolbar"><div class="chips" style="margin:0;flex:1">${[['receber', 'A receber'], ['pagar', 'A pagar'], ['gastos', 'Gastos'], ['fluxo', 'Fluxo de caixa']].map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-act="finTab" data-v="${k}">${l}</button>`).join('')}</div>
      <button class="btn" data-act="newFin">${ic('plus')} Novo lançamento</button></div>
    ${tab === 'fluxo' ? flow() : `${tab === 'gastos' ? '' : `<div class="chips">${[['pendentes', 'Pendentes'], ['atrasados', 'Atrasados'], ['pagos', 'Pagos'], ['todos', 'Todos']].map(([k, l]) => `<button class="chip ${flt === k ? 'on' : ''}" data-act="finFlt" data-v="${k}">${l}</button>`).join('')}</div>`}${filterBar()}<div id="fres">${tab === 'gastos' ? gastos() : listBody()}</div>`}`;
}
/* ---------- filtros e agrupamento (A receber, A pagar e Gastos) ---------- */
const PER = [['any', 'Qualquer data'], ['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7d', 'Últimos 7 dias'], ['sem', 'Esta semana'], ['dia', 'Um dia específico'], ['mes', 'Este mês'], ['mes-1', 'Mês passado'], ['prox30', 'Próximos 30 dias'], ['3m', 'Últimos 3 meses'], ['6m', 'Últimos 6 meses'], ['ano', 'Este ano'], ['custom', 'Escolher datas']];
const dflt = per => ({ q: '', per, from: '', to: '', cli: '', cat: '', met: '', ord: 'data', grp: 'dia', more: false });
const FQ = { receber: dflt('any'), pagar: dflt('any'), gastos: dflt('mes') };
const norm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const monthEnd = d => addDays(addMonths(d.slice(0, 8) + '01', 1), -1);
function span(x) {
  const t = today(), m0 = t.slice(0, 8) + '01';
  switch (x.per) {
    case 'mes': return [m0, monthEnd(t)];
    case 'mes-1': { const p = addMonths(m0, -1); return [p, monthEnd(p)]; }
    case 'prox30': return [t, addDays(t, 30)];
    case '3m': return [addMonths(m0, -2), monthEnd(t)];
    case '6m': return [addMonths(m0, -5), monthEnd(t)];
    case 'ano': return [t.slice(0, 4) + '-01-01', t.slice(0, 4) + '-12-31'];
    case 'hoje': return [t, t];
    case 'ontem': return [addDays(t, -1), addDays(t, -1)];
    case '7d': return [addDays(t, -6), t];
    case 'sem': { const w = new Date(t + 'T12:00').getDay(), ini = addDays(t, -((w + 6) % 7)); return [ini, addDays(ini, 6)]; }
    case 'dia': return [x.from || t, x.from || t];
    case 'custom': return [x.from || '', x.to || '9999-12-31'];
    default: return ['', '9999-12-31'];
  }
}
const refDate = f => (f.paid ? f.paidDate : f.due) || f.due || '';      // pago: data do pagamento; pendente: vencimento
function applyF(list, x) {
  const [a, b] = span(x), q = norm(x.q);
  return list.filter(f => { const d = refDate(f); return d >= a && d <= b && (!x.cli || f.clientId === x.cli) && (!x.cat || (f.category || 'Sem categoria') === x.cat) && (!x.met || f.method === x.met)
    && (!q || norm([f.desc, f.clientId ? clientName(f.clientId) : '', f.category, f.method, brl(f.value), f.value].join(' ')).includes(q)); });
}
const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
function dayLabel(iso) {
  if (!iso) return 'Sem data';
  const t = today(), d = new Date(iso + 'T12:00'), base = `${WD[d.getDay()]}, ${fmtDate(iso).slice(0, 5)}`;
  return iso === t ? 'Hoje · ' + base : iso === addDays(t, -1) ? 'Ontem · ' + base : iso === addDays(t, 1) ? 'Amanhã · ' + base : base + (iso.slice(0, 4) !== t.slice(0, 4) ? '/' + iso.slice(0, 4) : '');
}
const uniq = a => [...new Set(a.filter(Boolean))].sort((p, q) => p.localeCompare(q, 'pt-BR'));
function filterBar() {
  const x = FQ[tab], base = DB.finance.filter(f => tab === 'gastos' ? f.type === 'pagar' && f.paid : f.type === tab);
  const n = (x.q ? 1 : 0) + (x.per !== dflt(tab === 'gastos' ? 'mes' : 'any').per ? 1 : 0) + (x.cli ? 1 : 0) + (x.cat ? 1 : 0) + (x.met ? 1 : 0) + (x.ord !== 'data' ? 1 : 0) + (x.grp !== 'dia' ? 1 : 0);
  const at = k => `data-change="finF" data-k="${k}"`;
  const cats = uniq([...base.map(f => f.category || 'Sem categoria'), ...(tab === 'pagar' || tab === 'gastos' ? settings().expenseCats || [] : [])]);
  return `<div class="card fbar"><input type="search" class="fsearch" placeholder="Buscar por descrição, cliente, categoria, forma de pagamento ou valor" value="${esc(x.q)}" data-input="finQ" aria-label="Buscar lançamentos">
    <div class="chips" style="margin:10px 0 0">${[['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7d', '7 dias'], ['mes', 'Este mês'], ['any', 'Tudo']].map(([k, l]) => `<button type="button" class="chip ${x.per === k ? 'on' : ''}" data-act="finPer" data-v="${k}">${l}</button>`).join('')}</div>
    ${x.per === 'dia' ? `<div style="display:flex;align-items:center;gap:8px;margin-top:10px"><button type="button" class="btn ghost" data-act="finDay" data-v="-1" aria-label="Dia anterior">‹</button><input type="date" value="${x.from || today()}" data-change="finF" data-k="from" style="flex:1"><button type="button" class="btn ghost" data-act="finDay" data-v="1" aria-label="Próximo dia">›</button></div>` : ''}
    <div class="fg" style="margin-top:10px">${F('per', 'Período', x.per, { type: 'select', opts: PER, attrs: at('per') })}${x.per === 'custom' ? `${F('from', 'De', x.from, { type: 'date', attrs: at('from') })}${F('to', 'Até', x.to, { type: 'date', attrs: at('to') })}` : ''}</div>
    <div class="chips" style="margin:8px 0 0"><button type="button" class="chip ${x.more ? 'on' : ''}" data-act="finMore">Mais filtros${n ? ' · ' + n + ' ativo(s)' : ''}</button>${n ? '<button type="button" class="chip" data-act="finClear">Limpar filtros</button>' : ''}</div>
    ${x.more ? `<div class="fg" style="margin-top:10px">${tab === 'receber' ? F('cli', 'Cliente', x.cli, { type: 'select', opts: [['', 'Todos os clientes'], ...DB.clients.map(c => [c.id, c.name]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))], attrs: at('cli') }) : ''}
      ${F('cat', 'Categoria', x.cat, { type: 'select', opts: [['', 'Todas as categorias'], ...cats.map(c => [c, c])], attrs: at('cat') })}
      ${F('met', 'Forma de pagamento', x.met, { type: 'select', opts: [['', 'Todas'], ...uniq([...METHODS, ...base.map(f => f.method)]).map(m => [m, m])], attrs: at('met') })}
      ${tab === 'gastos' ? '' : `${F('ord', 'Ordenar por', x.ord, { type: 'select', opts: [['data', 'Data (padrão)'], ['recente', 'Mais recentes primeiro'], ['valor', 'Maior valor'], ['nome', 'Nome (A–Z)']], attrs: at('ord') })}
      ${F('grp', 'Agrupar por', x.grp, { type: 'select', opts: [['dia', 'Dia'], ['mes', 'Mês'], [tab === 'receber' ? 'cli' : 'cat', tab === 'receber' ? 'Cliente' : 'Categoria'], ['none', 'Sem agrupar']], attrs: at('grp') })}`}</div>` : ''}</div>`;
}
ACT.finF = (d, el) => { FQ[tab][d.k] = el.value; if (d.k === 'per' && el.value === 'dia' && !FQ[tab].from) FQ[tab].from = today(); app.refresh(); };
ACT.finPer = d => { FQ[tab].per = d.v; app.refresh(); };
ACT.finDay = d => { const x = FQ[tab]; x.from = addDays(x.from || today(), +d.v); app.refresh(); };
ACT.finQ = (d, el) => { FQ[tab].q = el.value; const r = $('#fres'); if (r) r.innerHTML = tab === 'gastos' ? gastos() : listBody(); };
ACT.finMore = () => { FQ[tab].more = !FQ[tab].more; app.refresh(); };
ACT.finClear = () => { FQ[tab] = { ...dflt(tab === 'gastos' ? 'mes' : 'any'), more: FQ[tab].more }; app.refresh(); };

function finRow(f) {
  const t = today(), late = !f.paid && f.due < t, d = daysBetween(t, f.due);
  return `<div class="li" data-act="openFin" data-id="${f.id}"><div class="av">${ic('money')}</div><div class="lt"><b>${esc(f.desc)}</b>${meta(f.clientId ? esc(clientName(f.clientId)) : '', f.paid ? 'pago em ' + fmtDate(f.paidDate) + (f.method ? ' (' + esc(f.method) + ')' : '') : 'vence ' + fmtDate(f.due), esc(f.category))}</div>
      <div class="rt"><span class="v">${brl(f.value)}</span>${f.paid ? badge('Pago', 'ok') : late ? badge('Atrasado ' + (-d) + 'd', 'bad') : d <= 3 ? badge('Vence em breve', 'warn') : badge('Pendente', 'info')}</div></div>`;
}
function listBody() {
  const t = today(), x = FQ[tab];
  let l = applyF(DB.finance.filter(f => f.type === tab), x).filter(f => flt === 'todos' || (flt === 'pendentes' && !f.paid) || (flt === 'pagos' && f.paid) || (flt === 'atrasados' && !f.paid && f.due < t));
  const byDate = (a, b) => flt === 'pagos' ? (b.paidDate || '').localeCompare(a.paidDate || '') : (a.due || '').localeCompare(b.due || '');
  l = l.sort(x.ord === 'recente' ? (a, b) => refDate(b).localeCompare(refDate(a)) : x.ord === 'valor' ? (a, b) => b.value - a.value || byDate(a, b) : x.ord === 'nome' ? (a, b) => a.desc.localeCompare(b.desc, 'pt-BR') : byDate);
  if (!l.length) return `<div class="empty"><b>${DB.finance.some(f => f.type === tab) ? 'Nada com esses filtros' : 'Nada por aqui'}</b>${DB.finance.some(f => f.type === tab) ? 'Mude o período ou toque em “Limpar filtros”.' : tab === 'receber' ? 'As cobranças das OS concluídas aparecem sozinhas nesta lista.' : 'Lance contas como aluguel, combustível e compras.'}</div>`;
  const head = `<div class="fsum"><b>${l.length}</b> lançamento(s) · total <b>${brl(sum(l))}</b></div>`;
  if (x.grp === 'none') return `${head}<div class="card">${l.map(finRow).join('')}</div>`;
  const key = f => x.grp === 'dia' ? refDate(f) : x.grp === 'mes' ? refDate(f).slice(0, 7) : x.grp === 'cli' ? (f.clientId ? clientName(f.clientId) : 'Sem cliente') : (f.category || 'Sem categoria');
  const g = new Map(); l.forEach(f => { const k = key(f); (g.get(k) || g.set(k, []).get(k)).push(f); });
  let groups = [...g.entries()]; if (x.grp === 'cli' || x.grp === 'cat') groups.sort((a, b) => sum(b[1]) - sum(a[1]));
  return head + groups.map(([k, items]) => `<div class="fgh"><b>${x.grp === 'dia' ? dayLabel(k) : x.grp === 'mes' ? (k ? monthLabel(k) : 'Sem data') : esc(k)}${x.grp === 'dia' && k && k < t && items.every(i => !i.paid) ? ' <small style="color:var(--bad,#dc2626);font-weight:600">vencido</small>' : ''}</b><span>${items.length} · ${brl(sum(items))}</span></div><div class="card" style="padding:4px 8px;margin-bottom:12px">${items.map(finRow).join('')}</div>`).join('');
}
/* ---------- gastos: quanto já foi pago e com o quê ---------- */
function gastos() {
  const x = FQ.gastos, paid = DB.finance.filter(f => f.type === 'pagar' && f.paid);
  const all = applyF(paid, { ...x, cat: '' }), tot = sum(all), cats = {};
  all.forEach(f => { const c = f.category || 'Sem categoria'; (cats[c] ||= { v: 0, n: 0 }); cats[c].v += +f.value || 0; cats[c].n++; });
  const list = Object.entries(cats).sort((a, b) => b[1].v - a[1].v), max = list[0]?.[1].v || 1;
  const items = all.filter(f => !x.cat || (f.category || 'Sem categoria') === x.cat).sort((a, b) => (b.paidDate || '').localeCompare(a.paidDate || '') || (b.paidAt || '').localeCompare(a.paidAt || ''));
  const aPagar = sum(DB.finance.filter(f => f.type === 'pagar' && !f.paid));
  const days = new Map(); items.forEach(f => { const k = f.paidDate || ''; (days.get(k) || days.set(k, []).get(k)).push(f); });
  const row = f => `<div class="li" data-act="openFin" data-id="${f.id}"><div class="av">${ic('money')}</div><div class="lt"><b>${esc(f.desc)}</b>${meta(esc(f.category || 'Sem categoria'), f.method ? esc(f.method) : '')}</div><div class="rt"><span class="v">${brl(f.value)}</span></div></div>`;
  return `<div class="card"><div class="k" style="display:flex;align-items:center;gap:8px;color:var(--mut)"><span class="led warn"></span>Total gasto no período${x.cat ? ' · ' + esc(x.cat) : ''}</div><b style="display:block;font-size:30px;letter-spacing:-.03em;margin:6px 0 2px">${brl(sum(items))}</b><small style="color:var(--mut)">${items.length} pagamento(s) em ${days.size} dia(s)${days.size > 1 ? ' · média ' + brl(sum(items) / days.size) + ' por dia com gasto' : ''}${aPagar ? ' · ainda a pagar: ' + brl(aPagar) : ''}</small></div>
    ${days.size ? `<div class="fsum" style="margin-top:12px">Dia a dia<small style="color:var(--mut)"> · do mais recente para o mais antigo</small></div>${[...days.entries()].map(([k, l]) => `<div class="fgh"><b>${dayLabel(k)}</b><span>${l.length} · ${brl(sum(l))}</span></div><div class="card" style="padding:4px 8px;margin-bottom:12px">${l.map(row).join('')}</div>`).join('')}` : '<div class="empty"><b>Nenhum gasto pago com esses filtros</b>Mude o período ou lance uma saída em “Novo lançamento” e marque “Já foi pago”.</div>'}
    ${list.length ? `<div class="card"><h3>Com o que gastei<small>toque numa categoria para filtrar os dias</small></h3>${list.map(([c, v]) => `<div class="gcat ${x.cat === c ? 'on' : ''}" data-act="gastoCat" data-v="${esc(c)}"><div style="display:flex;justify-content:space-between;gap:10px"><span>${esc(c)} <small style="color:var(--mut)">${v.n}×</small></span><b>${brl(v.v)} <small style="color:var(--mut);font-weight:500">${Math.round(v.v / tot * 100)}%</small></b></div><div class="bar"><i style="width:${Math.max(3, Math.round(v.v / max * 100))}%"></i></div></div>`).join('')}</div>` : ''}`;
}
ACT.gastoCat = d => { FQ.gastos.cat = FQ.gastos.cat === d.v ? '' : d.v; app.refresh(); };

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
    ${f.paid ? '' : `<input type="hidden" name="situ" value="pend"><div class="f full"><label>Situação</label><div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible"><button type="button" class="chip on" data-act="finSit" data-v="pend" id="sitPend">${f.type === 'pagar' ? 'Ainda vou pagar' : 'Ainda vou receber'}</button><button type="button" class="chip" data-act="finSit" data-v="paid" id="sitPaid">${f.type === 'pagar' ? 'Já foi pago' : 'Já recebi'}</button></div></div>
    <div data-sit="paid" hidden style="grid-column:1/-1"><div class="fg">${F('paidDate', 'Data do pagamento', today(), { type: 'date' })}${F('method', 'Forma de pagamento', 'PIX', { type: 'select', opts: METHODS.map(m => [m, m]) })}</div><p class="hint" style="margin:6px 0 0">Já entra como pago e acerta o saldo da conta. Não precisa dar baixa depois.</p></div>`}
    ${F('due', 'Vencimento', f.due, { type: 'date' })}${F('category', 'Categoria', f.category || '', { type: 'select', opts: [['', 'Escolha…'], ...catList(f.type, f.category).map(x => [x, x])] })}
    ${F('clientId', 'Cliente (opcional)', f.clientId || '', { type: 'select', opts: clientOpts(), full: true })}</div>
    <div class="btns"><button class="btn">Salvar</button></div></form>
    ${id ? `<div class="btns">${f.paid ? `${f.type === 'receber' ? receiptButtons(f) : ''}<button class="btn ghost" data-act="unpay" data-id="${id}">Desfazer baixa</button>` : `<button class="btn ok" data-act="pay" data-id="${id}">${ic('check')} Dar baixa (pago)</button>`}<button class="btn danger" data-act="deleteFin" data-id="${id}">${ic('trash')} Excluir</button></div>` : ''}`);
}
ACT.finSit = (d, el) => {
  const f = el.closest('form'); f.elements.situ.value = d.v;
  f.querySelectorAll('[data-act=finSit]').forEach(b => b.classList.toggle('on', b === el));
  f.querySelectorAll('[data-sit]').forEach(p => p.hidden = d.v !== 'paid');
};
ACT.finType = (d, el) => {
  const pg = $('#sitPend', el.closest('form')), pd = $('#sitPaid', el.closest('form'));
  if (pg) { pg.textContent = el.value === 'pagar' ? 'Ainda vou pagar' : 'Ainda vou receber'; pd.textContent = el.value === 'pagar' ? 'Já foi pago' : 'Já recebi'; } const sel = el.closest('form').elements.category, cur = sel.value; sel.innerHTML = '<option value="">Escolha…</option>' + catList(el.value, '').map(x => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join(''); };
ACT.newFin = () => form('');
ACT.openFin = d => form(d.id);
ACT.saveFin = async (d, f) => {
  const { situ, paidDate, method, ...v } = readForm(f), paid = situ === 'paid';
  if (paid && !paidDate) return toast('Informe a data do pagamento.');
  const x = await put('finance', { ...(get('finance', d.id) || { paid: false }), ...v, ...(paid ? { paid: true, paidDate, method } : {}) });
  closeModal(); app.refresh(); toast(paid ? (x.type === 'pagar' ? 'Saída salva e já marcada como paga' : 'Entrada salva e já marcada como recebida') : 'Lançamento salvo');
  if (paid && x.type === 'receber') ACT.receiptPrompt({ id: x.id });
};
ACT.deleteFin = async d => { if (!confirm('Excluir este lançamento?')) return; const x0 = get('finance', d.id); await del('finance', d.id); if (x0?.adv && x0.osId) await syncAdv(x0.osId); closeModal(); app.refresh(); toast('Lançamento excluído'); };
ACT.pay = d => {
  const f = get('finance', d.id);
  modal('Dar baixa', `<form data-submit="savePay" data-id="${f.id}"><p style="margin-bottom:12px"><b>${esc(f.desc)}</b><br>${brl(f.value)}</p><div class="fg">${F('paidDate', 'Data do pagamento', today(), { type: 'date' })}${F('method', 'Forma de pagamento', 'PIX', { type: 'select', opts: METHODS })}</div><div class="btns"><button class="btn ok">Confirmar pagamento</button></div></form>`);
};
ACT.savePay = async (d, f) => { const v = readForm(f), x = get('finance', d.id); x.paid = true; x.paidDate = v.paidDate; x.method = v.method; await put('finance', x); closeModal(); app.refresh(); toast('Baixa registrada'); if (x.type === 'receber') ACT.receiptPrompt({ id: x.id }); };
ACT.unpay = async d => { const x = get('finance', d.id); x.paid = false; x.paidDate = ''; x.method = ''; await put('finance', x); if (x.adv && x.osId) await syncAdv(x.osId); closeModal(); app.refresh(); toast('Baixa desfeita'); };

/* ---------- cobrança da OS: já pagou, paga depois ou parcelado ---------- */
const planDocs = o => DB.finance.filter(f => f.osId === o.id && f.type === 'receber');
/* cartão "Pagamentos desta OS": sinal, recibos e saldo, direto na tela da OS */
export function osMoney(o) {
  const docs = planDocs(o).sort((a, b) => (b.paid - a.paid) || (a.paidDate || a.due || '').localeCompare(b.paidDate || b.due || ''));
  const tot = total(o), got = sum(docs.filter(f => f.paid)), bal = Math.max(0, Math.round((tot - got) * 100) / 100);
  const pct = tot ? Math.min(100, Math.round(got / tot * 100)) : 0, main = o.finId ? get('finance', o.finId) : null;
  const canPlan = main && !main.paid && !docs.some(g => g.paid && g.grp);
  const row = f => `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;justify-content:space-between;padding:8px 0;border-top:1px solid var(--bd)"><div><b>${esc(f.part || (f.paid ? 'Pagamento' : 'Saldo a receber'))} – ${brl(f.value)}</b><div style="font-size:12.5px;color:var(--mut)">${f.paid ? `Recebido em ${fmtDate(f.paidDate)}${f.method ? ' · ' + esc(f.method) : ''}` : `Vence ${fmtDate(f.due)}`}</div></div><div class="btns" style="margin:0">${f.paid ? receiptButtons(f) : `<button type="button" class="btn ok" data-act="pay" data-id="${f.id}">${ic('check')} Receber</button>`}</div></div>`;
  return `<div class="card" style="margin-bottom:12px"><h3>Pagamentos desta OS<small>total ${brl(tot)} · recebido ${brl(got)} · falta ${brl(bal)}</small></h3>
    <div class="bar"><i style="width:${pct}%"></i></div>
    ${docs.length ? docs.map(row).join('') : '<p class="hint" style="margin:8px 0 0">Quando o cliente pagar o sinal (ex.: 50% para reservar a agenda e comprar o material), toque em “Receber sinal / pagamento” e já emita o recibo.</p>'}
    <div class="btns">${bal > 0 ? `<button type="button" class="btn" data-act="recvOS" data-id="${o.id}">${ic('money')} Receber sinal / pagamento</button>` : ''}${canPlan && bal > 0 ? `<button type="button" class="btn ghost" data-act="chargePrompt" data-id="${main.id}" data-back="${o.id}">Parcelar o saldo</button>` : ''}${docs.length > 1 && docs.some(f => f.grp) ? `<button type="button" class="btn ghost" data-act="seePlan">Ver parcelas no financeiro</button>` : ''}</div>
    <p class="hint" style="margin:6px 0 0">Os valores usam a OS já salva. Se mudou os itens, salve a OS antes de receber.</p></div>`;
}
/* receber sinal ou pagamento adiantado, antes de concluir a OS */
ACT.recvOS = d => {
  const o = get('os', d.id); if (!o) return;
  const bal = balanceOf(o), first = !(+o.recvTotal), def = first ? Math.round(bal * 50) / 100 : bal, M = METHODS.map(x => [x, x]);
  modal('Receber pagamento', `<form data-submit="saveRecv" data-id="${o.id}" data-bal="${bal}">
    <p style="margin-bottom:2px"><b>OS ${pad(o.num)} – ${esc(clientName(o.clientId))}</b></p>
    <p class="hint" style="margin:0 0 10px">Total ${brl(total(o))} · já recebido ${brl(o.recvTotal || 0)} · <b>falta ${brl(bal)}</b></p>
    <div class="chips" style="flex-wrap:wrap;overflow:visible">${[30, 50].map(p => `<button type="button" class="chip" data-act="recvPct" data-v="${p}">${p}% (${brl(Math.round(bal * p) / 100)})</button>`).join('')}<button type="button" class="chip" data-act="recvPct" data-v="100">Tudo (${brl(bal)})</button></div>
    <div class="fg">${F('value', 'Valor recebido (R$)', def, { type: 'money' })}${F('part', 'Referente a', first ? 'Sinal' : 'Pagamento', { type: 'select', opts: [['Sinal', 'Sinal (reserva da agenda e material)'], ['Pagamento', 'Pagamento parcial'], ['Pagamento final', 'Pagamento final']] })}
    ${F('paidDate', 'Data do pagamento', today(), { type: 'date' })}${F('method', 'Forma de pagamento', 'PIX', { type: 'select', opts: M })}</div>
    <div class="btns"><button class="btn ok">${ic('check')} Registrar e emitir recibo</button><button type="button" class="btn ghost" data-act="openOS" data-id="${o.id}">Voltar</button></div></form>`);
};
ACT.recvPct = (d, el) => {
  const f = el.closest('form'), bal = +f.dataset.bal; f.elements.value.value = String(Math.round(bal * +d.v) / 100);
  f.querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b === el));
};
ACT.saveRecv = async (d, form) => {
  const x = readForm(form), o = get('os', d.id), bal = +form.dataset.bal, val = Math.round((+x.value || 0) * 100) / 100;
  if (!(val > 0)) return toast('Informe o valor recebido.');
  if (val > bal + 0.005) return toast('O valor passa do que falta receber (' + brl(bal) + ').');
  const f = await put('finance', { type: 'receber', desc: `OS ${pad(o.num)} – ${clientName(o.clientId)} – ${x.part}`, value: val, due: x.paidDate, paid: true, paidDate: x.paidDate, method: x.method, osId: o.id, clientId: o.clientId, category: 'Serviços', part: x.part, adv: true });
  await syncAdv(o.id);
  app.refresh(); toast('Pagamento registrado');
  ACT.receiptPrompt({ id: f.id, back: o.id });
};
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
  if (o && planDocs(o).some(g => g.paid && g.grp)) return toast('Já existe parcela recebida nesta OS. Ajuste cada parcela no Financeiro.');
  const tot = o ? balanceOf(o) : +f.value, t = today(), M = METHODS.map(x => [x, x]);
  modal('Pagamento da OS', `<form data-submit="savePlan" data-id="${f.id}" data-back="${o ? o.id : ''}" data-tot="${tot}">
    <p style="margin-bottom:2px"><b>${esc(f.desc.split(' – Parcela')[0].split(' – Entrada')[0])}</b></p>
    <p class="hint" style="margin:0 0 12px">${o && +o.recvTotal ? `Total da OS ${brl(total(o))} · já recebido ${brl(o.recvTotal)} · <b>falta ${brl(tot)}</b>` : `Valor total: <b>${brl(tot)}</b>`}. Só entra no que você recebeu quando for pago.</p>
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

/* ---------- saldo da conta da empresa ---------- */
ACT.bankSet = () => {
  if (!can('settings')) return toast('Só o dono ajusta o saldo da conta.');
  const b = bankBalance(), log = settings().bankLog || [];
  modal('Saldo da conta da empresa', `<form data-submit="saveBank">
    ${b ? `<p style="margin:0 0 4px">O app calcula hoje: <b style="font-size:18px">${brl(b.value)}</b></p><p class="hint" style="margin:0 0 12px">Saldo informado em ${fmtDate(b.date)}: ${brl(b.base)} · depois entraram ${brl(b.in)} e saíram ${brl(b.out)} (${b.n} baixa(s)).</p>` : `<p class="hint" style="margin:0 0 12px">Informe quanto tem hoje na conta da empresa. A partir daí, cada recebimento soma e cada pagamento com baixa subtrai, e o saldo acompanha o banco.</p>`}
    <div class="fg">${F('real', b ? 'Saldo atual no banco (R$)' : 'Saldo atual na conta (R$)', '', { type: 'money', req: true, full: true, attrs: 'data-input="bankDiff"' })}</div>
    <div id="bankHint"></div>
    <div class="card" style="background:var(--panel2);margin:10px 0 0"><b style="font-size:13px">Para o saldo bater com o banco</b><ol style="margin:6px 0 0 18px;padding:0;font-size:13px;color:var(--mut);line-height:1.5"><li>Antes de salvar, dê baixa no que já saiu ou entrou na conta e ainda não está lançado.</li><li>Olhe o saldo no app do banco e digite aqui.</li><li>De tempos em tempos (uma vez por semana, por exemplo), confira de novo. Se o app calcular diferente do banco, falta lançar algo, como tarifa ou PIX sem registro.</li></ol></div>
    <div class="btns"><button class="btn ok">${ic('check')} Salvar saldo</button></div></form>
    ${b ? `<div class="card" style="margin-top:10px"><b style="font-size:13px">Movimentações desde ${fmtDate(b.date)} (${b.n}) — compare com o extrato do banco</b>${bankMoves().slice(0, 60).map(m => `<div data-act="openFin" data-id="${m.id}" style="display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:6px 0;border-top:1px solid var(--bd);cursor:pointer"><span>${fmtDate(m.paidDate)} · ${esc(m.desc)}</span><b style="color:${m.type === 'pagar' ? 'var(--bad,#dc2626)' : 'var(--ok,#16a34a)'}">${m.type === 'pagar' ? '−' : '+'}${brl(m.value)}</b></div>`).join('') || '<p class="hint" style="margin:6px 0 0">Nada baixado ainda.</p>'}</div>` : ''}
    ${log.length ? `<div class="card" style="margin-top:10px"><b style="font-size:13px">Últimas conferências</b>${log.slice(0, 5).map(l => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:5px 0;border-top:1px solid var(--bd)"><span>${fmtDate(l.date)} · banco ${brl(l.real)}</span><span style="color:${l.diff ? 'var(--bad,#dc2626)' : 'var(--mut)'}">${l.app === null ? 'saldo inicial' : l.diff ? 'diferença ' + brl(l.diff) : 'bateu'}</span></div>`).join('')}</div>` : ''}`);
};
/* ajuda a achar a diferença entre o app e o banco */
ACT.bankDiff = (d, el) => {
  const out = $('#bankHint', el.closest('.m-box')) || $('#bankHint'), b = bankBalance(); if (!out) return;
  const real = Math.round((+el.value) * 100) / 100;
  if (!b || el.value === '' || !Number.isFinite(real)) { out.innerHTML = ''; return; }
  const diff = Math.round((real - b.value) * 100) / 100, A = Math.abs(diff), eq = v => Math.abs(v - A) < 0.005;
  if (!diff) { out.innerHTML = '<div class="card" style="background:rgba(22,163,74,.12);margin-top:10px"><b>Bateu! ✓</b> O app e o banco estão iguais.</div>'; return; }
  const moves = bankMoves(), pend = DB.finance.filter(f => !f.paid);
  const less = diff < 0;      // banco com MENOS dinheiro que o app
  const pool = less ? [...pend.filter(f => f.type === 'pagar'), ...moves.filter(f => f.type === 'receber')] : [...pend.filter(f => f.type === 'receber'), ...moves.filter(f => f.type === 'pagar')];
  const why = f => !f.paid ? (f.type === 'pagar' ? 'saída ainda pendente — se já pagou, dê baixa' : 'entrada ainda pendente — se já recebeu, dê baixa') : (f.type === 'pagar' ? 'saída baixada — confira se saiu mesmo da conta, ou se o valor está certo' : 'entrada baixada — confira se já caiu no banco');
  const one = pool.filter(f => eq(+f.value)).slice(0, 4);
  const pairs = []; for (let i = 0; i < pool.length && pairs.length < 3; i++) for (let j = i + 1; j < pool.length && pairs.length < 3; j++) if (Math.abs((+pool[i].value) + (+pool[j].value) - A) < 0.005) pairs.push([pool[i], pool[j]]);
  const seen = {}, dup = []; moves.forEach(m => { const k = [m.type, m.value, (m.desc || '').toLowerCase()].join('|'); (seen[k] ||= []).push(m); }); Object.values(seen).forEach(g => g.length > 1 && dup.push(g));
  const link = f => `<div data-act="openFin" data-id="${f.id}" style="padding:6px 0;border-top:1px solid var(--bd);cursor:pointer;font-size:13px"><b>${esc(f.desc)}</b> · ${brl(f.value)} <span style="color:var(--mut)">(${fmtDate(f.paid ? f.paidDate : f.due)}) — ${why(f)}</span></div>`;
  out.innerHTML = `<div class="card" style="background:rgba(220,38,38,.08);margin-top:10px"><b>Diferença de ${brl(A)}</b>: o banco tem ${brl(A)} a ${less ? 'menos' : 'mais'} que o app (app ${brl(b.value)} · banco ${brl(real)}).
    <p class="hint" style="margin:6px 0 0">${less ? 'Normalmente é uma saída que saiu da conta e não foi lançada (tarifa, taxa, compra no débito/PIX), ou uma entrada marcada como recebida que ainda não caiu.' : 'Normalmente é uma entrada que caiu na conta e não foi lançada, ou uma saída marcada como paga que na verdade ainda não saiu (ou lançada com valor maior).'}</p>
    ${one.length ? `<b style="font-size:13px;display:block;margin-top:8px">Lançamentos de ${brl(A)}</b>${one.map(link).join('')}` : ''}
    ${pairs.length ? `<b style="font-size:13px;display:block;margin-top:8px">Dois lançamentos que somam ${brl(A)}</b>${pairs.map(([a, c]) => link(a) + link(c)).join('')}` : ''}
    ${dup.length ? `<b style="font-size:13px;display:block;margin-top:8px">Possível lançamento em duplicidade</b>${dup.slice(0, 3).map(g => link(g[0]) + `<div style="font-size:12.5px;color:var(--mut)">aparece ${g.length}×</div>`).join('')}` : ''}
    ${!one.length && !pairs.length && !dup.length ? `<p class="hint" style="margin:8px 0 0"><b>Nenhum lançamento bate com ${brl(A)}.</b> Compare a lista de movimentações abaixo com o extrato do banco, linha por linha: o que estiver no banco e não estiver aqui é o que falta lançar. Se preferir, salve o saldo do banco para recomeçar a conta e lance a diferença depois.</p>` : ''}</div>`;
};
ACT.saveBank = async (d, f) => {
  const real = Math.round((+readForm(f).real) * 100) / 100, b = bankBalance(), s = settings();
  if (!Number.isFinite(real)) return toast('Informe o saldo.');
  const entry = { date: today(), at: new Date().toISOString(), real, app: b ? b.value : null, diff: b ? Math.round((real - b.value) * 100) / 100 : 0 };
  await saveSettings({ ...s, bank: { value: real, date: entry.date, at: entry.at }, bankLog: [entry, ...(s.bankLog || [])].slice(0, 12) });
  closeModal(); app.refresh();
  toast(b && entry.diff ? `Saldo ajustado. O app calculava ${brl(b.value)}, diferença de ${brl(entry.diff)}` : 'Saldo da conta salvo');
};
