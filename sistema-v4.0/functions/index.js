/* Aviso diário da agenda: todo dia às 6h30 (horário de Brasília) manda uma notificação
   a cada pessoa que ativou os avisos em Ajustes, com os serviços agendados para hoje.
   - Dono e financeiro recebem todos os serviços do dia.
   - Quem tem "acesso limitado" (técnico) recebe só as OS atribuídas a ele. */
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
initializeApp();

const SITE = 'https://www.pontocomtech.com.br/#/agenda';
const TZ = 'America/Sao_Paulo';

exports.agendaDoDia = onSchedule({ schedule: '30 6 * * *', timeZone: TZ, region: 'southamerica-east1' }, async () => {
  const db = getFirestore();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());   // AAAA-MM-DD
  const snap = await db.collection('users').where('notify', '==', true).get();
  const byCompany = {};
  snap.forEach(d => { const u = d.data(); if ((u.fcmTokens || []).length) (byCompany[u.companyId] ||= []).push({ id: d.id, ...u }); });

  for (const [cid, users] of Object.entries(byCompany)) {
    const cols = db.collection('companies').doc(cid).collection('cols');
    const [osSnap, ctSnap] = await Promise.all([
      cols.doc('os').collection('items').where('date', '==', today).get(),
      cols.doc('contracts').collection('items').where('nextVisit', '==', today).get()
    ]);
    const os = osSnap.docs.map(d => d.data()).filter(o => o.status === 'Aberta' || o.status === 'Em andamento');
    const ct = ctSnap.docs.map(d => d.data()).filter(c => c.status === 'Ativo');
    if (!os.length && !ct.length) continue;

    const ids = [...new Set([...os.map(o => o.clientId), ...ct.map(c => c.clientId)].filter(Boolean))];
    const names = {};
    if (ids.length) (await db.getAll(...ids.map(i => cols.doc('clients').collection('items').doc(String(i))))).forEach(d => { if (d.exists) names[d.id] = d.data().name; });

    for (const u of users) {
      const limited = u.role === 'dono' ? false : (u.limited ?? u.role === 'tecnico');
      const mine = limited ? os.filter(o => o.techId === u.id) : os;
      const visits = limited ? [] : ct;
      const lines = [
        ...mine.sort((a, b) => (a.time || '99').localeCompare(b.time || '99')).map(o => `${o.time ? o.time + ' ' : ''}${names[o.clientId] || 'Cliente'} – ${o.type}`),
        ...visits.map(c => `Visita de contrato – ${names[c.clientId] || 'Cliente'}`)
      ];
      if (!lines.length) continue;
      const body = lines.slice(0, 6).join('\n') + (lines.length > 6 ? `\ne mais ${lines.length - 6}` : '');
      const res = await getMessaging().sendEachForMulticast({
        tokens: u.fcmTokens,
        notification: { title: `Agenda de hoje: ${lines.length} serviço(s)`, body },
        webpush: { fcmOptions: { link: SITE } }
      });
      const dead = u.fcmTokens.filter((t, i) => !res.responses[i].success && /not-registered|invalid-argument|invalid-registration/.test(res.responses[i].error?.code || ''));
      if (dead.length) await db.collection('users').doc(u.id).update({ fcmTokens: FieldValue.arrayRemove(...dead) });
    }
  }
});
