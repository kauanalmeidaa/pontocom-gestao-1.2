/* ============================================================
   config.js — liga o login e o banco de dados online (Firebase).
   Esses valores são públicos por desenho (identificam o projeto);
   quem protege os dados são as regras do banco (firestore.rules).
   ============================================================ */
export const CLOUD = {
  apiKey: 'AIzaSyBFcPpMYnr4y3deij8xD1Cgx_6r6XmvC7M',
  authDomain: 'pontocomgestao-83a8b.firebaseapp.com',
  projectId: 'pontocomgestao-83a8b',
  appId: '1:945432252131:web:d9c5af03a9bfdd9cd2bfd6',
  messagingSenderId: '945432252131',
  // Aviso da agenda às 6h30: cole aqui a chave Web Push (Firebase → Configurações do projeto → Cloud Messaging → Certificados push da Web → Gerar par de chaves). Veja o LEIA-ME.
  vapidKey: 'BJTXt2mohb04nhgr0qE4iFAxKzJc-AuMWQB-EdmI1OA0fux3Bsd2NcqJYfo47U5NrAiHWpFGxGecjGwH5S3PXtw'
};
