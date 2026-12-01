/* Recebe os avisos (push) do Firebase com o app fechado. O envio às 6h30 é feito pela função em functions/. */
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js', 'https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
firebase.initializeApp({
  apiKey: 'AIzaSyBFcPpMYnr4y3deij8xD1Cgx_6r6XmvC7M',
  authDomain: 'pontocomgestao-83a8b.firebaseapp.com',
  projectId: 'pontocomgestao-83a8b',
  appId: '1:945432252131:web:d9c5af03a9bfdd9cd2bfd6',
  messagingSenderId: '945432252131'
});
firebase.messaging();   // com payload de notificação, o navegador mostra o aviso sozinho e abre o link ao tocar
