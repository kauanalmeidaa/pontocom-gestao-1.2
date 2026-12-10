/* ============================================================
   store.js — ÚNICO arquivo que mexe com armazenamento.
   Hoje: IndexedDB no próprio navegador (teste local).
   Depois: trocar as funções put/del/loadAll por chamadas ao
   Supabase e o resto do sistema continua igual.
   ============================================================ */
import * as Cloud from './cloud.js';
export const cloud = Cloud.enabled;
const COLS = ['clients','products','moves','os','quotes','finance','contracts','equipment','kits','users','meta'];
export const DB = Object.fromEntries(COLS.map(c => [c, []]));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const DEFAULTS = {
  bank: null,                  // saldo da conta da empresa conferido pelo dono: { value, date, at }
  bankLog: [],
  company: 'PontoCom Tecnologia',
  whats: '(88) 98170-5071',
  city: 'Senador Pompeu - CE',
  doc: '',
  color: '#053565',            // azul-marinho da logo (cor principal)
  accent: '#06bf2f',           // verde da logo (destaques)
  logo: 'assets/logo.png',     // logo completa (login e PDFs)
  icon: 'assets/logo-icon.png',// só o escudo (menu, ícone pequeno)
  brandV: 2,
  warrantyEquip: 12,
  warrantyLabor: 6,
  validity: 7,
  terms: 'Garantia de 12 meses nos equipamentos e 6 meses na mão de obra.',   // condições de garantia (texto padrão)
  contractTerms: '',                         // condições contratuais (texto padrão)
  defNotes: '',                              // observações (texto padrão)
  expenseCats: ['Compra de material', 'Combustível', 'Alimentação', 'Mão de obra / terceiros', 'Aluguel', 'Água, luz e internet', 'Impostos e taxas', 'Veículo e manutenção', 'Ferramentas e equipamentos', 'Marketing e publicidade', 'Outros'],  // categorias das saídas (editáveis em Ajustes)
  defPay: [],                                // formas de pagamento já marcadas nos novos orçamentos
  checklists: {
    'Cerca elétrica': ['Instalar hastes e isoladores','Passar o fio e fechar os circuitos','Instalar e testar a central de choque','Instalar a sirene','Testar o aterramento','Instalar as placas de aviso','Testar o funcionamento e orientar o cliente'],
    'Cerca cortante': ['Fixar suportes e cabo de aço','Instalar a concertina','Conferir fixação e acabamento','Orientar o cliente'],
    'Motor de portão': ['Verificar roldanas, trilho e estado do portão','Fixar motor e cremalheira','Ajustar o fim de curso','Cadastrar os controles','Testar o sensor anti-esmagamento','Orientar o cliente'],
    'Interfone': ['Passar o cabeamento','Instalar a unidade externa','Instalar os terminais internos','Testar áudio e abertura da fechadura','Orientar o cliente'],
    'Câmeras de segurança': ['Definir os pontos de instalação','Instalar câmeras e cabeamento','Instalar e configurar DVR/NVR e HD','Configurar acesso remoto no celular do cliente','Testar gravação e imagem noturna','Orientar o cliente'],
    'Alarme': ['Instalar a central','Instalar os sensores','Instalar a sirene','Cadastrar controles e senhas','Testar todos os setores','Orientar o cliente'],
    'Manutenção': ['Inspeção geral','Limpar e reapertar as conexões','Testar o funcionamento','Registrar defeitos encontrados','Orientar o cliente'],
    'Outro': ['Executar o serviço','Testar o funcionamento','Orientar o cliente']
  }
};

/* No modo online cada empresa começa totalmente em branco (nada da PontoCom vai para o cliente). */
if (cloud) Object.assign(DEFAULTS, { company: '', whats: '', city: '', doc: '', logo: '', icon: '', warrantyEquip: 3, warrantyLabor: 3, terms: '', contractTerms: '', defNotes: '' });

export const DEFAULT_KITS = [
  { name: 'Kit 4 câmeras', items: [['4','Câmera bullet 2MP','0'],['1','DVR 4 canais','0'],['1','HD 1TB','0'],['1','Fonte 12V e conectores','0'],['1','Mão de obra de instalação','0']] },
  { name: 'Cerca elétrica residencial', items: [['1','Central de choque','0'],['1','Sirene','0'],['1','Kit hastes e isoladores','0'],['1','Fio de aço (rolo)','0'],['1','Mão de obra de instalação','0']] },
  { name: 'Motor de portão deslizante', items: [['1','Motor deslizante','0'],['1','Cremalheira','0'],['2','Controle remoto','0'],['1','Mão de obra de instalação','0']] },
  { name: 'Interfone', items: [['1','Porteiro eletrônico','0'],['1','Terminal interno','0'],['1','Mão de obra de instalação','0']] }
];

let idb;
const req = r => new Promise((ok, err) => { r.onsuccess = () => ok(r.result); r.onerror = () => err(r.error); });
const st = (c, m = 'readonly') => idb.transaction(c, m).objectStore(c);

export function open() {
  if (cloud) return Cloud.init();
  return new Promise((ok, err) => {
    const r = indexedDB.open('pontocom-gestao', 1);
    r.onupgradeneeded = () => COLS.forEach(c => r.result.createObjectStore(c, { keyPath: 'id' }));
    r.onsuccess = () => { idb = r.result; ok(); };
    r.onerror = () => err(r.error);
  });
}
const PAGOS = new Set();     // ids já baixados quando o sistema abriu (para saber o que foi baixado depois)
const markPagos = () => { PAGOS.clear(); DB.finance.forEach(f => f.paid && PAGOS.add(f.id)); };
export async function loadAll() { if (cloud) await Cloud.loadAll(DB, COLS); else for (const c of COLS) DB[c] = await req(st(c).getAll()); markPagos(); }
export async function put(c, o) {
  if (!o.id) o.id = uid();
  if (c === 'finance') {      // guarda o momento da baixa: é com ele que o saldo da conta sabe o que entrou/saiu depois da conferência
    if (!o.paid) { delete o.paidAt; PAGOS.delete(o.id); }
    else if (!PAGOS.has(o.id)) { PAGOS.add(o.id); o.paidAt = new Date().toISOString(); }   // acabou de ser baixado
  }
  if (cloud) await Cloud.put(c, o); else await req(st(c, 'readwrite').put(o));
  const i = DB[c].findIndex(x => x.id === o.id);
  if (i >= 0) DB[c][i] = o; else DB[c].push(o);
  return o;
}
export async function del(c, id) {
  if (cloud) await Cloud.del(c, id); else await req(st(c, 'readwrite').delete(id));
  DB[c] = DB[c].filter(x => x.id !== id);
}
export const get = (c, id) => DB[c].find(x => x.id === id);

export async function nextNum(c) {
  const m = DB.meta.find(x => x.id === 'seq') || { id: 'seq' };
  m[c] = (m[c] || 0) + 1;
  await put('meta', m);
  return m[c];
}
export const settings = () => {
  const st = DB.meta.find(m => m.id === 'settings') || {}, s = { ...DEFAULTS, ...st };
  /* uma vez só: quem já tinha salvo ajustes antes da nova identidade passa a usar a logo e as cores novas */
  if (!cloud && st.brandV !== DEFAULTS.brandV) Object.assign(s, { color: DEFAULTS.color, accent: DEFAULTS.accent, logo: DEFAULTS.logo, icon: DEFAULTS.icon, brandV: DEFAULTS.brandV });
  return s;
};
export const saveSettings = s => put('meta', { ...s, id: 'settings' });

export const exportAll = () => Object.fromEntries(COLS.map(c => [c, DB[c]]));
export async function importAll(d) {
  if (cloud) { await Cloud.importAll(d, COLS); return loadAll(); }
  for (const c of COLS) {
    await req(st(c, 'readwrite').clear());
    for (const o of (d[c] || [])) await req(st(c, 'readwrite').put(o));
  }
  await loadAll();
}
