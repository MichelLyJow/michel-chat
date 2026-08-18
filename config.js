/* ==================================================================
   MICHEL CHAT — KONFIGURASI (API KEY & FIREBASE)
   File ini yang perlu diedit kalau mau ganti API key / project Firebase.
   Pastikan file ini di-load SEBELUM app.js di index.html.
   ================================================================== */

// Gemini API key default (nilai fallback ini bakal langsung ke-override
// sama Realtime Database "config/geminiApiKey" begitu Firebase kekoneksi,
// jadi kalo mau ganti API key permanen, ganti lewat panel admin/dev di app-nya)
window.CONFIG = {
  GEMINI_API_KEY: "AQ.Ab8RN6Io8z1Qd7SRJ9TrBj9-KzBAjj8YguH3W_jh5giOagUffA",

  FIREBASE_CONFIG: {
    apiKey: "AIzaSyD3-eADaN7rnO_dgBGY1x4HyryoYxKBmv8",
    authDomain: "michel-chat.firebaseapp.com",
    databaseURL: "https://michel-chat-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "michel-chat",
    storageBucket: "michel-chat.firebasestorage.app",
    messagingSenderId: "177571092191",
    appId: "1:177571092191:web:ae08e7714b6238d39e7b6a"
  }
};
