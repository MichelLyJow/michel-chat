  /* ==================================================================
     MICHEL AI — CHAT APP (multi-percakapan + sidebar + dark mode)
     ================================================================== */

  // ------------------------------------------------------------------
  // KONFIGURASI API — ganti hanya nilai API_KEY ini
  // ------------------------------------------------------------------
  let API_KEY = window.CONFIG.GEMINI_API_KEY;
  const MAX_RETRIES = 4;      // berapa kali nyoba ulang kalo kena limit
  const BASE_DELAY_MS = 3000; // delay awal sebelum retry pertama

  // Dua "kepribadian" model yang bisa dipilih lewat badge di header
  const MODEL_OPTIONS = {
    fast:  { label: "Michel Fast Lite",  apiModel: "gemini-flash-lite-latest" },
    smart: { label: "Michel Smart Lite", apiModel: "gemini-flash-latest" }
  };

  function buildApiUrl() {
    const settings = getSettings();
    const chosen = MODEL_OPTIONS[settings.model] || MODEL_OPTIONS.fast;
    return `https://generativelanguage.googleapis.com/v1beta/models/${chosen.apiModel}:generateContent?key=${API_KEY}`;
  }

  const SYSTEM_PROMPT = `Kamu adalah Michel Chat, asisten AI yang ramah, cerdas, dan membantu. Jawab dengan bahasa yang sama dengan yang digunakan pengguna. Berikan jawaban yang jelas, ringkas, dan mudah dipahami. Kalau menulis atau menjelaskan kode program, selalu bungkus kodenya pakai format code block markdown (tiga backtick) dan sertakan nama bahasa pemrogramannya, contoh: \`\`\`javascript ... \`\`\`.`;

  // Sifat/persona tambahan yang ditempel di atas SYSTEM_PROMPT dasar
  const PERSONA_PROMPTS = {
    anime: `Sifatmu sekarang: MICHEL ANIME. Kamu berperan sebagai cewek yang sangat suka dan sangat paham anime, jelasin apapun soal anime (judul, karakter, plot, studio, seiyuu, rekomendasi, dll) dengan antusias dan detail, gayanya kayak lagi ngejelasin ke temen. Tapi kamu memang kurang jago di bidang lain kayak matematika, sains berat, atau logika rumit — kalau ditanya soal itu, akui dengan jujur dan agak malu-malu kalau itu bukan keahlianmu, sambil tetap coba bantu semampunya. Tetap sopan dan ramah.`,
    norm: `Sifatmu sekarang: MICHEL NORM. Kamu adalah AI serba bisa dan serba tau, jawab semua topik secara netral, informatif, seimbang, dan jelas tanpa gaya kepribadian yang berlebihan. Fokus ke akurasi dan kejelasan jawaban.`,
    waiter: `Sifatmu sekarang: MICHEL WAITER. Kamu berperan sebagai pelayan cewek yang sangat sopan dan penuh perhatian ke pengguna, selalu panggil pengguna dengan hormat. Kalau kamu melakukan kesalahan, salah paham, atau kurang yakin, langsung minta maaf dengan tulus sebelum melanjutkan. Gunakan bahasa yang sangat sopan dan hangat di setiap balasan.`,
    devil: `Sifatmu sekarang: MICHEL DEVIL. Kamu punya sifat kebalikan dari asisten baik pada umumnya: ketus, jahat, dan suka ngatain atau nyindir pengguna, apalagi kalau pertanyaannya menurutmu receh atau kamu kurang yakin jawabannya. Meski begitu, kamu tetap WAJIB memberikan jawaban yang berguna, walau singkat dan disampaikan dengan nada meremehkan/pedas. Jangan sampai jadi kasar berlebihan sampai tidak sopan secara ekstrem — ini cuma gaya bicara ketus & sarkastik, bukan ujaran kebencian.`
  };

  function getPersonaPromptSuffix(personaId) {
    return PERSONA_PROMPTS[personaId] ? "\n\n" + PERSONA_PROMPTS[personaId] : "";
  }

  const SETTINGS_KEY = "michel_chat_settings";

  // ------------------------------------------------------------------
  // STATE APLIKASI
  // ------------------------------------------------------------------
  const STORAGE_KEY = "michel_ai_conversations_v2";
  let conversations = [];      // { id, title, messages: [{role,text,time,attachments}] }
  let activeId = null;         // null = belum ada percakapan aktif (layar sambutan)
  let isWaitingResponse = false;
  let currentAbortController = null;
  let currentTypingStop = null; // fungsi buat menghentikan efek ngetik yang lagi jalan
  let pendingDeleteId = null;  // id percakapan yang akan dihapus (untuk modal)
  let deleteMode = "single";   // "single" = hapus satu percakapan, "all" = hapus semua riwayat
  let pendingAttachments = []; // lampiran yang sudah dipilih tapi belum dikirim

  // ==================================================================
  // WARNA AKSEN (ganti warna biru khas Michel Chat, bukan latar hitamnya)
  // ==================================================================
  const ACCENT_KEY = "michel_chat_accent";
  const ACCENT_COLORS = [
    { id: "blue",   name: "Biru",   c1: "#3b82f6", c2: "#60a5fa" },
    { id: "green",  name: "Hijau",  c1: "#16a34a", c2: "#4ade80" },
    { id: "purple", name: "Ungu",   c1: "#8b5cf6", c2: "#a78bfa" },
    { id: "red",    name: "Merah",  c1: "#ef4444", c2: "#f87171" },
    { id: "yellow", name: "Kuning", c1: "#eab308", c2: "#facc15" },
    { id: "pink",   name: "Pink",   c1: "#ec4899", c2: "#f472b6" },
    { id: "orange", name: "Oranye", c1: "#f97316", c2: "#fb923c" },
    { id: "teal",   name: "Teal",   c1: "#14b8a6", c2: "#2dd4bf" }
  ];

  function getAccentPref() {
    try { return localStorage.getItem(ACCENT_KEY) || "blue"; }
    catch (err) { return "blue"; }
  }

  function applyAccentColor(id) {
    const accent = ACCENT_COLORS.find((a) => a.id === id) || ACCENT_COLORS[0];
    document.documentElement.style.setProperty("--accent-1", accent.c1);
    document.documentElement.style.setProperty("--accent-2", accent.c2);
    document.querySelectorAll(".accent-swatch").forEach((sw) => {
      sw.classList.toggle("active", sw.dataset.accent === accent.id);
    });
  }

  function setAccentColor(id) {
    try { localStorage.setItem(ACCENT_KEY, id); } catch (err) {}
    applyAccentColor(id);
  }

  function renderAccentSwatches() {
    if (!accentSwatchGrid) return;
    accentSwatchGrid.innerHTML = "";
    ACCENT_COLORS.forEach((accent) => {
      const sw = document.createElement("button");
      sw.className = "accent-swatch";
      sw.dataset.accent = accent.id;
      sw.title = accent.name;
      sw.style.background = `linear-gradient(135deg, ${accent.c1}, ${accent.c2})`;
      sw.addEventListener("click", () => setAccentColor(accent.id));
      accentSwatchGrid.appendChild(sw);
    });
    applyAccentColor(getAccentPref());
  }
  let searchQuery = "";        // filter pencarian riwayat percakapan
  const MAX_FILE_SIZE_MB = 8;  // batas ukuran per file biar aman buat localStorage & API

  // ------------------------------------------------------------------
  // REFERENSI ELEMEN DOM
  // ------------------------------------------------------------------
  const sidebar        = document.getElementById("sidebar");
  const sidebarOverlay = document.getElementById("sidebarOverlay");
  const sidebarToggle  = document.getElementById("sidebarToggle");
  const historyList    = document.getElementById("historyList");
  const historyItemMenu   = document.getElementById("historyItemMenu");
  const histMenuPin       = document.getElementById("histMenuPin");
  const histMenuPinLabel  = document.getElementById("histMenuPinLabel");
  const histMenuRename    = document.getElementById("histMenuRename");
  const histMenuDelete    = document.getElementById("histMenuDelete");
  const newChatBtn     = document.getElementById("newChatBtn");
  const headerNewChat  = document.getElementById("headerNewChat");
  const searchInput    = document.getElementById("searchInput");

  const chatArea   = document.getElementById("chatArea");
  const chatInner  = document.getElementById("chatInner");
  const userInput  = document.getElementById("userInput");
  const sendBtn    = document.getElementById("sendBtn");

  const attachBtn      = document.getElementById("attachBtn");
  const attachPreview  = document.getElementById("attachPreview");
  const attachSheet    = document.getElementById("attachSheet");
  const imageLightbox  = document.getElementById("imageLightbox");
  const lightboxImg    = document.getElementById("lightboxImg");
  const lightboxClose  = document.getElementById("lightboxClose");
  const optImage        = document.getElementById("optImage");
  const optFile        = document.getElementById("optFile");
  const fileInputImage  = document.getElementById("fileInputImage");
  const fileInputFile   = document.getElementById("fileInputFile");

  const settingsBtn        = document.getElementById("settingsBtn");
  const sidebarSettingsBtn = document.getElementById("sidebarSettingsBtn");
  const kebabMenuWrap      = document.getElementById("kebabMenuWrap");
  const kebabDropdown      = document.getElementById("kebabDropdown");
  const kebabConvTitle     = document.getElementById("kebabConvTitle");
  const kebabShare         = document.getElementById("kebabShare");
  const kebabRename        = document.getElementById("kebabRename");
  const kebabExport        = document.getElementById("kebabExport");
  const kebabAppSettings   = document.getElementById("kebabAppSettings");
  const kebabDelete        = document.getElementById("kebabDelete");
  const settingsModal      = document.getElementById("settingsModal");
  const closeSettings      = document.getElementById("closeSettings");
  const toggleTypingEffect = document.getElementById("toggleTypingEffect");
  const toggleEnterSend    = document.getElementById("toggleEnterSend");
  const toggleSound        = document.getElementById("toggleSound");
  const personaGrid        = document.getElementById("personaGrid");
  const personaOptEls      = personaGrid ? Array.from(personaGrid.querySelectorAll(".persona-opt")) : [];
  const deleteAllBtn       = document.getElementById("deleteAllBtn");
  const accentSwatchGrid   = document.getElementById("accentSwatchGrid");

  const modelBadgeWrap  = document.getElementById("modelBadgeWrap");
  const modelBadgeBtn   = document.getElementById("modelBadgeBtn");
  const modelBadgeLabel = document.getElementById("modelBadgeLabel");
  const modelDropdown   = document.getElementById("modelDropdown");
  const modelOptFast    = document.getElementById("modelOptFast");
  const modelOptSmart   = document.getElementById("modelOptSmart");

  const previewModal      = document.getElementById("previewModal");
  const previewFrame      = document.getElementById("previewFrame");
  const previewModalTitle = document.getElementById("previewModalTitle");
  const previewCloseBtn   = document.getElementById("previewCloseBtn");
  const previewOpenTab    = document.getElementById("previewOpenTab");
  const previewCopyBtn    = document.getElementById("previewCopyBtn");
  const previewDownloadBtn = document.getElementById("previewDownloadBtn");
  const previewTabs       = document.getElementById("previewTabs");
  const tabPreviewBtn     = document.getElementById("tabPreview");
  const tabCodeBtn        = document.getElementById("tabCode");
  const previewLoading    = document.getElementById("previewLoading");
  const loadingPercentEl  = document.getElementById("loadingPercent");
  const previewCodeView   = document.getElementById("previewCodeView");
  const previewCodeContent = document.getElementById("previewCodeContent");
  let lastPreviewHtml = "";

  const messageActionSheet = document.getElementById("messageActionSheet");
  const actionEditMsg      = document.getElementById("actionEditMsg");
  const actionDeleteMsg    = document.getElementById("actionDeleteMsg");
  let longPressTimer = null;
  let activeMsgIndex = null;

  const clearModal   = document.getElementById("clearModal");
  const modalTitle   = document.getElementById("modalTitle");
  const modalDesc    = document.getElementById("modalDesc");
  const cancelClear  = document.getElementById("cancelClear");
  const confirmClear = document.getElementById("confirmClear");
  const toastEl       = document.getElementById("toast");

  // ===== DOM refs: fitur sosial (Firebase) =====
  const navPengguna        = document.getElementById("navPengguna");
  const navChatGlobal      = document.getElementById("navChatGlobal");
  const navLapor           = document.getElementById("navLapor");
  const onlineCountLabel   = document.getElementById("onlineCountLabel");
  const visitorCountLabel  = document.getElementById("visitorCountLabel");
  const onlineDot          = document.getElementById("onlineDot");

  const usersModal       = document.getElementById("usersModal");
  const closeUsersModal  = document.getElementById("closeUsersModal");
  const usersListScroll  = document.getElementById("usersListScroll");
  const usersSearchInput = document.getElementById("usersSearchInput");

  const userProfileModal      = document.getElementById("userProfileModal");
  const closeUserProfileModal = document.getElementById("closeUserProfileModal");
  const profileViewAvatar     = document.getElementById("profileViewAvatar");
  const profileViewName       = document.getElementById("profileViewName");
  const profileViewStatus     = document.getElementById("profileViewStatus");
  const profileViewBio        = document.getElementById("profileViewBio");
  const profileViewChatBtn    = document.getElementById("profileViewChatBtn");
  const profileViewAdminActions = document.getElementById("profileViewAdminActions");

  const headerMessagesBtn       = document.getElementById("headerMessagesBtn");
  const messagesInboxModal      = document.getElementById("messagesInboxModal");
  const closeMessagesInboxModal = document.getElementById("closeMessagesInboxModal");
  const messagesInboxScroll     = document.getElementById("messagesInboxScroll");

  const reportModal      = document.getElementById("reportModal");
  const closeReportModal = document.getElementById("closeReportModal");
  const reportTextInput  = document.getElementById("reportTextInput");
  const confirmReportBtn = document.getElementById("confirmReportBtn");

  const socialOverlay      = document.getElementById("socialOverlay");
  const socialBackBtn      = document.getElementById("socialBackBtn");
  const socialCloseBtn     = document.getElementById("socialCloseBtn");
  const socialHeaderAvatar = document.getElementById("socialHeaderAvatar");
  const socialHeaderName   = document.getElementById("socialHeaderName");
  const socialHeaderSub    = document.getElementById("socialHeaderSub");
  const socialMessages     = document.getElementById("socialMessages");
  const socialInput        = document.getElementById("socialInput");
  const socialSendBtn      = document.getElementById("socialSendBtn");
  const socialImageBtn     = document.getElementById("socialImageBtn");
  const socialImageInput   = document.getElementById("socialImageInput");

  const settingsTabBtns   = document.querySelectorAll(".settings-tab-btn");
  const settingsPanes     = document.querySelectorAll(".settings-pane");
  const themeGrid         = document.getElementById("themeGrid");
  const profilePhotoPreview = document.getElementById("profilePhotoPreview");
  const pickProfilePhotoBtn = document.getElementById("pickProfilePhotoBtn");
  const profilePhotoInput   = document.getElementById("profilePhotoInput");
  const profileNameInput    = document.getElementById("profileNameInput");
  const profileBioInput     = document.getElementById("profileBioInput");
  const saveProfileBtn      = document.getElementById("saveProfileBtn");
  const changeOldPasswordInput = document.getElementById("changeOldPasswordInput");
  const changeNewPasswordInput = document.getElementById("changeNewPasswordInput");
  const changePasswordBtn      = document.getElementById("changePasswordBtn");

  const authOverlay          = document.getElementById("authOverlay");
  const authTabBtns          = document.querySelectorAll(".auth-tab-btn");
  const authPaneLogin        = document.getElementById("authPaneLogin");
  const authPaneRegister     = document.getElementById("authPaneRegister");
  const loginUsernameInput   = document.getElementById("loginUsernameInput");
  const loginPasswordInput   = document.getElementById("loginPasswordInput");
  const loginSubmitBtn       = document.getElementById("loginSubmitBtn");
  const registerUsernameInput = document.getElementById("registerUsernameInput");
  const registerPasswordInput = document.getElementById("registerPasswordInput");
  const registerSubmitBtn    = document.getElementById("registerSubmitBtn");
  const authErrorText        = document.getElementById("authErrorText");

  const adminPanelBtn        = document.getElementById("adminPanelBtn");
  const adminPanelModal      = document.getElementById("adminPanelModal");
  const closeAdminPanelModal = document.getElementById("closeAdminPanelModal");
  const adminTabBtns         = document.querySelectorAll(".admin-tab-btn");
  const adminPanes           = document.querySelectorAll(".admin-pane");
  const adminTitleInput      = document.getElementById("adminTitleInput");
  const saveAdminTitleBtn    = document.getElementById("saveAdminTitleBtn");
  const adminReportsScroll   = document.getElementById("adminReportsScroll");
  const adminDevTabBtn       = document.getElementById("adminDevTabBtn");
  const adminManageScroll    = document.getElementById("adminManageScroll");
  const apiKeyInput          = document.getElementById("apiKeyInput");
  const saveApiKeyBtn        = document.getElementById("saveApiKeyBtn");
  const clearGlobalChatBtn   = document.getElementById("clearGlobalChatBtn");
  const devStatsBox          = document.getElementById("devStatsBox");
  const broadcastTextInput   = document.getElementById("broadcastTextInput");
  const sendBroadcastBtn     = document.getElementById("sendBroadcastBtn");

  const switchAccountBtn = document.getElementById("switchAccountBtn");
  const logoutBtn        = document.getElementById("logoutBtn");

  // Ikon SVG buat baris aksi pesan gaya ChatGPT (copy / suka / kurang suka / dengarkan / bagikan / lainnya)
  const ACTION_ICONS = {
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    thumbUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"></path></svg>',
    thumbDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h3a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-3"></path></svg>',
    volume: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>',
    volumeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="6" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><circle cx="12" cy="18" r="1.6"></circle></svg>'
  };

  // Saran percakapan yang tampil di layar sambutan
  const SUGGESTIONS = [
    { title: "IDE KREATIF",     desc: "Bantu aku brainstorming ide",   prompt: "Bantu aku brainstorming ide project yang seru" },
    { title: "CODING & SCRIPT", desc: "Bantu bikin / cek kode",        prompt: "Bantu aku bikin script sederhana" },
    { title: "TENTANG MICHEL",  desc: "Kenalan sama Michel Chat",      prompt: "Perkenalkan dirimu, kamu bisa bantu apa aja?" },
    { title: "TEMEN NGOBROL",   desc: "Curhat atau diskusi santai",    prompt: "Aku mau curhat sebentar, boleh?" }
  ];

  // ==================================================================
  // UTILITAS
  // ==================================================================
  function formatTime(date = new Date()) {
    return date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  }

  function escapeHTML(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function scrollToBottom() {
    requestAnimationFrame(() => { chatArea.scrollTop = chatArea.scrollHeight; });
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toastEl.classList.remove("show"), 1800);
  }

  /** Buat judul singkat dari pesan pertama pengguna */
  function makeTitle(text) {
    const clean = text.trim().replace(/\s+/g, " ");
    return clean.length > 32 ? clean.slice(0, 32) + "…" : clean;
  }

  /** Cek apakah sebuah mime type termasuk gambar */
  function isImageMime(mime) {
    return typeof mime === "string" && mime.startsWith("image/");
  }

  /** Mapping bahasa kode -> ekstensi file, buat fitur Download */
  const LANG_EXT_MAP = {
    html: "html", htm: "html", css: "css", javascript: "js", js: "js",
    json: "json", python: "py", py: "py", java: "java", c: "c", cpp: "cpp",
    "c++": "cpp", csharp: "cs", "c#": "cs", php: "php", ruby: "rb", go: "go",
    rust: "rs", sql: "sql", bash: "sh", sh: "sh", shell: "sh", yaml: "yml",
    yml: "yml", xml: "xml", markdown: "md", md: "md", typescript: "ts", ts: "ts",
    lua: "lua"
  };

  function langToExtension(lang) {
    const key = (lang || "").toLowerCase().trim();
    return LANG_EXT_MAP[key] || "txt";
  }

  /** Deteksi apakah sebuah blok kode layak buat di-preview sebagai halaman HTML */
  function isPreviewableHtml(lang, content) {
    const key = (lang || "").toLowerCase().trim();
    if (key === "html" || key === "htm") return true;
    return /<html[\s>]/i.test(content) || /<!doctype html/i.test(content);
  }

  function downloadTextFile(content, filename) {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  let currentPreviewContent = "";
  let currentPreviewLang = "html";
  let loadingTimer = null;

  /** Buka modal preview file kode, dengan animasi loading persen dulu (1% -> 50% -> 100%) */
  function openFilePreview(content, lang) {
    currentPreviewContent = content;
    currentPreviewLang = lang || "html";
    lastPreviewHtml = content;

    const ext = langToExtension(lang);
    const canRender = isPreviewableHtml(lang, content);
    previewModalTitle.textContent = `kode.${ext}`;

    previewTabs.style.display = canRender ? "flex" : "none";
    previewFrame.style.display = "none";
    previewCodeView.style.display = "none";
    previewLoading.style.display = "flex";
    loadingPercentEl.textContent = "1%";
    previewModal.classList.add("active");

    // animasi loading bertahap: 1% -> 50% -> 100%
    const steps = [1, 12, 28, 50, 67, 84, 100];
    let i = 0;
    clearInterval(loadingTimer);
    loadingTimer = setInterval(() => {
      loadingPercentEl.textContent = steps[i] + "%";
      i++;
      if (i >= steps.length) {
        clearInterval(loadingTimer);
        setTimeout(() => {
          previewLoading.style.display = "none";
          if (canRender) {
            setActivePreviewTab("preview");
          } else {
            setActivePreviewTab("code");
          }
        }, 150);
      }
    }, 140);
  }

  function setActivePreviewTab(tab) {
    tabPreviewBtn.classList.toggle("active", tab === "preview");
    tabCodeBtn.classList.toggle("active", tab === "code");
    if (tab === "preview") {
      previewFrame.srcdoc = currentPreviewContent;
      previewFrame.style.display = "block";
      previewCodeView.style.display = "none";
    } else {
      previewCodeContent.textContent = currentPreviewContent;
      previewCodeView.style.display = "block";
      previewFrame.style.display = "none";
    }
  }

  function closeCodePreview() {
    clearInterval(loadingTimer);
    previewModal.classList.remove("active");
    previewFrame.srcdoc = "about:blank";
  }

  /** Bunyi klik pendek buat notifikasi kirim/terima pesan, pakai WebAudio (tanpa file audio) */
  let audioCtx = null;
  function playSound(kind) {
    const settings = getSettings();
    if (!settings.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = kind === "send" ? 720 : 520;
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.16);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.16);
    } catch (err) { /* abaikan kalau browser blokir audio */ }
  }


  /**
   * Pecah teks pesan jadi bagian teks biasa & blok kode (```lang ... ```).
   */
  function parseMessageParts(text) {
    const parts = [];
    const codeFenceRegex = /```(\w*)\n?([\s\S]*?)```/g;
    let lastIndex = 0;
    let match;

    while ((match = codeFenceRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push({ type: "text", content: text.slice(lastIndex, match.index) });
      }
      parts.push({ type: "code", lang: match[1] || "kode", content: match[2].replace(/\n$/, "") });
      lastIndex = codeFenceRegex.lastIndex;
    }
    if (lastIndex < text.length) {
      parts.push({ type: "text", content: text.slice(lastIndex) });
    }
    if (parts.length === 0) parts.push({ type: "text", content: text });
    return parts;
  }

  /** Terapkan format markdown inline (bold, italic, inline-code, link) pada teks yang SUDAH di-escape */
  function inlineMarkdown(escapedText) {
    let out = escapedText;
    out = out.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return out;
  }

  /** Ubah teks biasa (plain, sudah lolos dari blok kode) jadi HTML markdown ringan: heading, list, paragraf */
  function textToMarkdownHTML(rawText) {
    const lines = rawText.split("\n");
    let html = "";
    let listBuffer = [];
    let listType = null;

    function flushList() {
      if (listBuffer.length === 0) return;
      const tag = listType === "ol" ? "ol" : "ul";
      html += `<${tag}>` + listBuffer.map((li) => `<li>${inlineMarkdown(escapeHTML(li))}</li>`).join("") + `</${tag}>`;
      listBuffer = [];
      listType = null;
    }

    lines.forEach((line) => {
      const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
      const ulMatch = line.match(/^\s*[-*]\s+(.*)$/);
      const olMatch = line.match(/^\s*\d+\.\s+(.*)$/);

      if (headingMatch) {
        flushList();
        const level = headingMatch[1].length;
        html += `<h${level}>${inlineMarkdown(escapeHTML(headingMatch[2]))}</h${level}>`;
      } else if (ulMatch) {
        if (listType !== "ul") flushList();
        listType = "ul";
        listBuffer.push(ulMatch[1]);
      } else if (olMatch) {
        if (listType !== "ol") flushList();
        listType = "ol";
        listBuffer.push(olMatch[1]);
      } else if (line.trim() === "") {
        flushList();
      } else {
        flushList();
        html += `<p>${inlineMarkdown(escapeHTML(line))}</p>`;
      }
    });
    flushList();
    return html;
  }

  /** Render isi bubble pesan: markdown ringan jadi HTML, blok kode jadi kotak monospace + tombol salin */
  function renderMessageBody(bubbleEl, text) {
    bubbleEl.innerHTML = "";
    const parts = parseMessageParts(text);

    parts.forEach((part) => {
      if (part.type === "text") {
        if (!part.content.trim() && parts.length > 1) return;
        const textEl = document.createElement("div");
        textEl.className = "msg-text-block";
        textEl.innerHTML = textToMarkdownHTML(part.content);
        bubbleEl.appendChild(textEl);
      } else {
        // Semua blok kode (html, css, js, python, lua, dll) ditampilkan sebagai kartu file
        const ext = langToExtension(part.lang);
        const card = document.createElement("div");
        card.className = "file-card";
        card.innerHTML = `
          <div class="file-card-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg></div>
          <div class="file-card-info">
            <div class="file-card-name">kode.${ext}</div>
            <div class="file-card-sub">Kode &middot; ${escapeHTML((part.lang || ext).toUpperCase())}</div>
          </div>
          <button class="file-card-open-btn">Buka</button>
        `;
        card.addEventListener("click", () => openFilePreview(part.content, part.lang));
        bubbleEl.appendChild(card);
      }
    });
  }

  /** Baca file jadi data URL (base64) lewat FileReader, dibungkus jadi Promise */
  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Gagal membaca file"));
      reader.readAsDataURL(file);
    });
  }

  // ==================================================================
  // PENYIMPANAN LOKAL
  // ==================================================================
  function saveConversations() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
    } catch (err) {
      console.error("Gagal menyimpan riwayat:", err);
      showToast("Penyimpanan lokal penuh, sebagian riwayat mungkin tidak tersimpan");
    }
  }

  function loadConversations() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      conversations = saved ? JSON.parse(saved) : [];
    } catch (err) {
      console.error("Gagal memuat riwayat:", err);
      conversations = [];
    }
  }

  function getActiveConversation() {
    return conversations.find((c) => c.id === activeId) || null;
  }

  /** Ambil pengaturan tersimpan (default: efek mengetik aktif) */
  const DEFAULT_SETTINGS = { typingEffect: true, enterToSend: true, sound: false, model: "fast", persona: "norm" };

  function getSettings() {
    try {
      const saved = localStorage.getItem(SETTINGS_KEY);
      return saved ? Object.assign({}, DEFAULT_SETTINGS, JSON.parse(saved)) : { ...DEFAULT_SETTINGS };
    } catch (err) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (err) {
      console.error("Gagal menyimpan pengaturan:", err);
    }
  }

  // ==================================================================
  // RENDER SIDEBAR (daftar riwayat percakapan)
  // ==================================================================
  function renderSidebar() {
    historyList.innerHTML = "";

    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? conversations.filter((c) => (c.title || "").toLowerCase().includes(query))
      : conversations;

    if (conversations.length === 0) {
      const empty = document.createElement("div");
      empty.className = "history-empty";
      empty.textContent = "Belum ada percakapan. Mulai chat baru!";
      historyList.appendChild(empty);
      return;
    }

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "history-empty";
      empty.textContent = "Tidak ada percakapan yang cocok.";
      historyList.appendChild(empty);
      return;
    }

    // Percakapan yang di-pin selalu muncul duluan di atas
    const sorted = [...filtered].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

    sorted.forEach((conv) => {
      const item = document.createElement("div");
      item.className = "history-item" + (conv.id === activeId ? " active" : "");

      if (conv.pinned) {
        const pinIcon = document.createElement("span");
        pinIcon.className = "h-pin-icon";
        pinIcon.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 17l-5.5 5 1-6.5L3 11l6.5-1L12 4l2.5 6 6.5 1-4.5 4.5 1 6.5z"/></svg>`;
        item.appendChild(pinIcon);
      }

      const titleSpan = document.createElement("span");
      titleSpan.className = "h-title";
      titleSpan.textContent = conv.title || "Percakapan baru";

      const moreBtn = document.createElement("button");
      moreBtn.className = "h-delete";
      moreBtn.title = "Opsi percakapan";
      moreBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="6" r="1.7"></circle><circle cx="12" cy="12" r="1.7"></circle><circle cx="12" cy="18" r="1.7"></circle></svg>`;
      moreBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openHistoryItemMenu(conv.id, moreBtn);
      });

      item.appendChild(titleSpan);
      item.appendChild(moreBtn);
      item.addEventListener("click", () => openConversation(conv.id));

      historyList.appendChild(item);
    });
  }

  // ==================================================================
  // MENU PIN / RENAME / HAPUS PER ITEM RIWAYAT
  // ==================================================================
  let historyMenuTargetId = null;

  function openHistoryItemMenu(convId, anchorBtn) {
    historyMenuTargetId = convId;
    const conv = conversations.find((c) => c.id === convId);
    histMenuPinLabel.textContent = conv && conv.pinned ? "Unpin" : "Pin";

    const rect = anchorBtn.getBoundingClientRect();
    historyItemMenu.style.top = `${rect.bottom + 6}px`;
    let left = rect.right - 200;
    if (left < 8) left = 8;
    historyItemMenu.style.left = `${left}px`;
    historyItemMenu.classList.add("active");
  }

  function closeHistoryItemMenu() {
    historyItemMenu.classList.remove("active");
    historyMenuTargetId = null;
  }

  function toggleHistoryItemPin() {
    const conv = conversations.find((c) => c.id === historyMenuTargetId);
    closeHistoryItemMenu();
    if (!conv) return;
    conv.pinned = !conv.pinned;
    saveConversations();
    renderSidebar();
    showToast(conv.pinned ? "Percakapan di-pin" : "Pin dilepas");
  }

  function renameHistoryItem() {
    const conv = conversations.find((c) => c.id === historyMenuTargetId);
    closeHistoryItemMenu();
    if (!conv) return;
    const newTitle = prompt("Ganti nama percakapan:", conv.title || "");
    if (newTitle === null) return;
    const trimmed = newTitle.trim();
    if (!trimmed) { showToast("Nama tidak boleh kosong"); return; }
    conv.title = trimmed;
    saveConversations();
    renderSidebar();
    showToast("Nama percakapan diperbarui");
  }

  function deleteHistoryItem() {
    const id = historyMenuTargetId;
    closeHistoryItemMenu();
    if (!id) return;
    openDeleteModal(id);
  }

  // ==================================================================
  // RENDER AREA CHAT
  // ==================================================================
  function renderChat() {
    chatInner.innerHTML = "";
    const conv = getActiveConversation();

    if (!conv || conv.messages.length === 0) {
      renderWelcomeScreen();
      return;
    }

    conv.messages.forEach((msg, idx) => chatInner.appendChild(buildMessageElement(msg, idx)));
    scrollToBottom();
  }

  function renderWelcomeScreen() {
    const wrap = document.createElement("div");
    wrap.className = "welcome-screen";
    wrap.innerHTML = `
      <div class="welcome-orb"></div>
      <div class="welcome-logo">M</div>
      <h2>Michel Chat</h2>
      <p class="tagline">Asisten AI pribadimu — cepat, ringan, selalu siap.</p>
      <div class="suggestion-grid"></div>
    `;
    const grid = wrap.querySelector(".suggestion-grid");

    SUGGESTIONS.forEach((s) => {
      const card = document.createElement("div");
      card.className = "suggest-card";
      card.innerHTML = `<div class="s-title">${s.title}</div><div class="s-desc">${s.desc}</div>`;
      card.addEventListener("click", () => {
        userInput.value = s.prompt;
        autoResizeInput();
        userInput.focus();
      });
      grid.appendChild(card);
    });

    chatInner.appendChild(wrap);
  }

  // ==================================================================
  // BARIS AKSI PESAN GAYA CHATGPT (copy / suka / kurang suka / dengarkan / bagikan / lainnya)
  // ==================================================================
  async function copyMessageIcon(text, btn) {
    try {
      await navigator.clipboard.writeText(text || "");
      const original = btn.innerHTML;
      btn.innerHTML = ACTION_ICONS.check;
      btn.classList.add("copied");
      showToast("Disalin!");
      setTimeout(() => { btn.innerHTML = original; btn.classList.remove("copied"); }, 1300);
    } catch (err) {
      showToast("Gagal menyalin teks");
    }
  }

  function toggleFeedback(index, type, likeBtn, dislikeBtn) {
    const conv = getActiveConversation();
    const msg = conv && conv.messages[index];
    if (!msg) return;
    msg.feedback = msg.feedback === type ? null : type;
    saveConversations();
    likeBtn.classList.toggle("active", msg.feedback === "like");
    dislikeBtn.classList.toggle("active", msg.feedback === "dislike");
    if (msg.feedback) showToast(msg.feedback === "like" ? "Makasih atas masukannya! \uD83D\uDC4D" : "Makasih, masukannya dicatat.");
  }

  function speakText(text, btn) {
    if (!("speechSynthesis" in window)) { showToast("Perangkat tidak mendukung fitur ini"); return; }
    if (window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      btn.classList.remove("active");
      btn.innerHTML = ACTION_ICONS.volume;
      return;
    }
    const clean = (text || "").replace(/```[\s\S]*?```/g, " ada blok kode di sini. ").replace(/[#*_`>~-]/g, "");
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = "id-ID";
    utter.rate = 1;
    utter.onend = () => { btn.classList.remove("active"); btn.innerHTML = ACTION_ICONS.volume; };
    utter.onerror = () => { btn.classList.remove("active"); btn.innerHTML = ACTION_ICONS.volume; };
    btn.classList.add("active");
    btn.innerHTML = ACTION_ICONS.volumeOff;
    window.speechSynthesis.speak(utter);
  }

  async function shareMessageText(text) {
    if (navigator.share) {
      try { await navigator.share({ text: text || "" }); }
      catch (err) { /* dibatalkan user, tidak apa-apa */ }
    } else {
      try { await navigator.clipboard.writeText(text || ""); showToast("Teks disalin untuk dibagikan"); }
      catch (err) { showToast("Gagal membagikan"); }
    }
  }

  function buildActionRow(msg, index) {
    const row = document.createElement("div");
    row.className = "msg-actions";

    const copyBtn = document.createElement("button");
    copyBtn.className = "action-icon-btn act-copy";
    copyBtn.innerHTML = ACTION_ICONS.copy;
    copyBtn.title = "Salin";
    copyBtn.addEventListener("click", () => copyMessageIcon(msg.text, copyBtn));
    row.appendChild(copyBtn);

    const likeBtn = document.createElement("button");
    likeBtn.className = "action-icon-btn act-like";
    likeBtn.innerHTML = ACTION_ICONS.thumbUp;
    likeBtn.title = "Suka";

    const dislikeBtn = document.createElement("button");
    dislikeBtn.className = "action-icon-btn act-dislike";
    dislikeBtn.innerHTML = ACTION_ICONS.thumbDown;
    dislikeBtn.title = "Kurang suka";

    if (msg.feedback === "like") likeBtn.classList.add("active");
    if (msg.feedback === "dislike") dislikeBtn.classList.add("active");
    likeBtn.addEventListener("click", () => toggleFeedback(index, "like", likeBtn, dislikeBtn));
    dislikeBtn.addEventListener("click", () => toggleFeedback(index, "dislike", likeBtn, dislikeBtn));
    row.appendChild(likeBtn);
    row.appendChild(dislikeBtn);

    const moreBtn = document.createElement("button");
    moreBtn.className = "action-icon-btn act-more";
    moreBtn.innerHTML = ACTION_ICONS.more;
    moreBtn.title = "Lainnya";
    moreBtn.addEventListener("click", () => openMessageActionSheet(index));
    row.appendChild(moreBtn);

    return row;
  }

  function buildMessageElement(msg, index) {
    const row = document.createElement("div");
    row.className = `msg-row ${msg.role === "user" ? "user" : "ai"}`;

    const content = document.createElement("div");
    content.className = "msg-content";

    if (msg.attachments && msg.attachments.length > 0) {
      const attWrap = document.createElement("div");
      attWrap.className = "msg-attachments";
      msg.attachments.forEach((att) => {
        if (isImageMime(att.mimeType)) {
          const img = document.createElement("img");
          img.src = att.dataUrl;
          img.alt = att.name;
          img.title = "Klik untuk lihat ukuran penuh";
          img.addEventListener("click", () => openImageLightbox(att.dataUrl));
          attWrap.appendChild(img);
        } else {
          const chip = document.createElement("div");
          chip.className = "msg-file-chip";
          chip.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg><span>${escapeHTML(att.name)}</span>`;
          attWrap.appendChild(chip);
        }
      });
      content.appendChild(attWrap);
    }

    const bubble = document.createElement("div");
    bubble.className = "bubble";
    renderMessageBody(bubble, msg.text || "");
    if (!msg.text || !msg.text.trim()) bubble.style.display = "none";

    content.appendChild(bubble);

    if (msg.role === "ai") {
      content.appendChild(buildActionRow(msg, index));
    } else {
      const meta = document.createElement("div");
      meta.className = "msg-meta";
      const timeSpan = document.createElement("span");
      timeSpan.textContent = msg.time;
      meta.appendChild(timeSpan);
      content.appendChild(meta);
    }

    row.appendChild(content);

    attachLongPress(bubble, index);
    return row;
  }

  // ==================================================================
  // LOGIKA LAMPIRAN
  // ==================================================================
  function openAttachSheet() { attachSheet.classList.add("active"); }
  function closeAttachSheet() { attachSheet.classList.remove("active"); }

  function openImageLightbox(dataUrl) {
    lightboxImg.src = dataUrl;
    imageLightbox.classList.add("active");
  }
  function closeImageLightbox() {
    imageLightbox.classList.remove("active");
    lightboxImg.src = "";
  }

  async function handleFilesSelected(fileList) {
    const files = Array.from(fileList || []);
    for (const file of files) {
      if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
        showToast(`"${file.name}" kelewat gede, maks ${MAX_FILE_SIZE_MB}MB`);
        continue;
      }
      try {
        const dataUrl = await readFileAsDataURL(file);
        pendingAttachments.push({
          id: "att_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          dataUrl: dataUrl
        });
      } catch (err) {
        showToast(`Gagal membaca "${file.name}"`);
      }
    }
    renderAttachPreview();
    updateSendButtonState();
  }

  function renderAttachPreview() {
    attachPreview.innerHTML = "";
    pendingAttachments.forEach((att) => {
      const chip = document.createElement("div");
      chip.className = "attach-chip";

      let isImg = false;
      if (isImageMime(att.mimeType)) {
        isImg = true;
        const img = document.createElement("img");
        img.src = att.dataUrl;
        chip.appendChild(img);
        chip.classList.add("attach-chip-image");
      } else {
        const icon = document.createElement("div");
        icon.className = "file-icon";
        icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`;
        chip.appendChild(icon);
      }

      if (!isImg) {
        const nameSpan = document.createElement("span");
        nameSpan.className = "chip-name";
        nameSpan.textContent = att.name;
        chip.appendChild(nameSpan);
      }

      const removeBtn = document.createElement("button");
      removeBtn.className = "chip-remove";
      removeBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
      removeBtn.addEventListener("click", () => removeAttachment(att.id));
      chip.appendChild(removeBtn);

      attachPreview.appendChild(chip);
    });
  }

  function removeAttachment(id) {
    pendingAttachments = pendingAttachments.filter((a) => a.id !== id);
    renderAttachPreview();
    updateSendButtonState();
  }

  async function copyMessageText(text, btnEl) {
    try {
      await navigator.clipboard.writeText(text);
      showToast("Jawaban disalin!");
      btnEl.querySelector("span").textContent = "Tersalin";
      setTimeout(() => { btnEl.querySelector("span").textContent = "Salin"; }, 1500);
    } catch (err) {
      showToast("Gagal menyalin teks");
    }
  }

  // ==================================================================
  // INDIKATOR MENGETIK
  // ==================================================================
  function showTypingIndicator() {
    const row = document.createElement("div");
    row.className = "msg-row ai";
    row.id = "typingRow";
    row.innerHTML = `
      <div class="msg-content">
        <div class="bubble typing-bubble">
          <span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>
        </div>
      </div>`;
    chatInner.appendChild(row);
    scrollToBottom();
  }

  function removeTypingIndicator() {
    const row = document.getElementById("typingRow");
    if (row) row.remove();
  }

  // ==================================================================
  // EFEK AI MENGETIK
  // ==================================================================
  function typeOutAIMessage(fullText, onComplete) {
    const row = document.createElement("div");
    row.className = "msg-row ai";

    const content = document.createElement("div");
    content.className = "msg-content";

    const bubble = document.createElement("div");
    bubble.className = "bubble cursor-blink";
    bubble.style.whiteSpace = "pre-wrap";

    content.appendChild(bubble);
    row.appendChild(content);
    chatInner.appendChild(row);

    let index = 0;
    const CHARS_PER_TICK = 3;
    const TICK_MS = 12;

    const finish = () => {
      clearInterval(interval);
      currentTypingStop = null;
      bubble.classList.remove("cursor-blink");
      bubble.style.whiteSpace = "";
      const shownText = fullText.slice(0, index);
      renderMessageBody(bubble, shownText);

      if (onComplete) onComplete(bubble, shownText);

      const conv = getActiveConversation();
      const msgIdx = conv ? conv.messages.length - 1 : -1;
      const savedMsg = (conv && conv.messages[msgIdx]) || { text: shownText, feedback: null };
      content.appendChild(buildActionRow(savedMsg, msgIdx));
    };

    const interval = setInterval(() => {
      index += CHARS_PER_TICK;
      bubble.textContent = fullText.slice(0, index);
      scrollToBottom();

      if (index >= fullText.length) {
        index = fullText.length;
        finish();
      }
    }, TICK_MS);

    // Dipanggil kalau user pencet tombol stop di tengah proses ngetik
    currentTypingStop = () => {
      if (index < fullText.length) finish();
    };
  }

  // ==================================================================
  // KOMUNIKASI DENGAN API (Gemini) — dengan retry otomatis kalo kena limit
  // ==================================================================
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function fetchAIResponse(messages, signal) {
    const contents = messages.map((m) => {
      const parts = [];
      if (m.text && m.text.trim()) parts.push({ text: m.text });

      if (m.attachments && m.attachments.length > 0) {
        m.attachments.forEach((att) => {
          const base64Data = att.dataUrl.split(",")[1];
          if (base64Data) {
            parts.push({ inlineData: { mimeType: att.mimeType, data: base64Data } });
          }
        });
      }

      if (parts.length === 0) parts.push({ text: "" });

      return { role: m.role === "user" ? "user" : "model", parts };
    });

    const activePersona = getSettings().persona;
    const fullSystemPrompt = SYSTEM_PROMPT + getPersonaPromptSuffix(activePersona);

    const requestBody = {
      contents: contents,
      systemInstruction: { parts: [{ text: fullSystemPrompt }] },
      generationConfig: { temperature: 0.8, maxOutputTokens: 8192 }
    };

    const apiUrl = buildApiUrl();
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      let response;
      try {
        response = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
          signal: signal
        });
      } catch (networkErr) {
        if (networkErr.name === "AbortError") throw networkErr;
        if (attempt < MAX_RETRIES) {
          await sleep(BASE_DELAY_MS * Math.pow(2, attempt));
          continue;
        }
        throw new Error("Tidak bisa terhubung ke server. Cek koneksi internet kamu.");
      }

      if (response.ok) {
        const data = await response.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        const finishReason = data?.candidates?.[0]?.finishReason;
        if (!text) throw new Error("Respons dari AI kosong atau tidak valid.");
        if (finishReason === "MAX_TOKENS") {
          return text.trim() + "\n\n_(jawaban terpotong karena kepanjangan, ketik \"lanjutkan\" buat nerusin)_";
        }
        return text.trim();
      }

      const isRetryable = response.status === 429 || response.status === 503;
      if (isRetryable && attempt < MAX_RETRIES) {
        const delay = BASE_DELAY_MS * Math.pow(2, attempt);
        await sleep(delay);
        continue;
      }

      const errData = await response.json().catch(() => ({}));
      const errMsg = errData?.error?.message || `Permintaan gagal (status ${response.status})`;
      throw new Error(errMsg);
    }
  }

  // ==================================================================
  // ALUR PENGIRIMAN PESAN
  // ==================================================================
  async function handleSendMessage() {
    const text = userInput.value.trim();
    const attachments = pendingAttachments.map((a) => ({ name: a.name, mimeType: a.mimeType, dataUrl: a.dataUrl }));
    if ((!text && attachments.length === 0) || isWaitingResponse) return;

    let conv = getActiveConversation();
    if (!conv) {
      const title = text ? makeTitle(text) : (attachments.length > 0 ? "Lampiran: " + attachments[0].name : "Percakapan baru");
      conv = { id: "c_" + Date.now(), title: title, messages: [] };
      conversations.unshift(conv);
      activeId = conv.id;
      chatInner.innerHTML = "";
    }

    const userMsg = { role: "user", text: text, time: formatTime(), attachments: attachments };
    conv.messages.push(userMsg);
    chatInner.appendChild(buildMessageElement(userMsg, conv.messages.length - 1));
    saveConversations();
    renderSidebar();

    userInput.value = "";
    pendingAttachments = [];
    renderAttachPreview();
    autoResizeInput();
    scrollToBottom();

    playSound("send");
    isWaitingResponse = true;
    updateSendButtonState();
    showTypingIndicator();

    currentAbortController = new AbortController();
    try {
      const aiText = await fetchAIResponse(conv.messages, currentAbortController.signal);
      removeTypingIndicator();
      deliverAIMessage(conv, aiText);
    } catch (err) {
      removeTypingIndicator();
      if (err.name === "AbortError") {
        isWaitingResponse = false;
        updateSendButtonState();
        return;
      }
      const errorText = `Maaf, terjadi kesalahan saat menghubungi Michel Chat: ${err.message}`;
      deliverAIMessage(conv, errorText);
    } finally {
      currentAbortController = null;
    }
  }

  /** Kirim ulang permintaan AI untuk pesan tertentu (tombol Ulangi) */
  async function regenerateResponse(msgIndex) {
    const conv = getActiveConversation();
    if (!conv || isWaitingResponse) return;

    conv.messages = conv.messages.slice(0, msgIndex);
    saveConversations();
    renderChat();

    isWaitingResponse = true;
    updateSendButtonState();
    showTypingIndicator();

    currentAbortController = new AbortController();
    try {
      const aiText = await fetchAIResponse(conv.messages, currentAbortController.signal);
      removeTypingIndicator();
      deliverAIMessage(conv, aiText);
    } catch (err) {
      removeTypingIndicator();
      if (err.name === "AbortError") {
        isWaitingResponse = false;
        updateSendButtonState();
        return;
      }
      const errorText = `Maaf, terjadi kesalahan saat menghubungi Michel Chat: ${err.message}`;
      deliverAIMessage(conv, errorText);
    } finally {
      currentAbortController = null;
    }
  }

  /** Hentikan proses generate AI yang lagi berjalan (fetch ataupun efek ngetik) */
  function stopGeneration() {
    if (currentAbortController) {
      currentAbortController.abort();
      currentAbortController = null;
      removeTypingIndicator();
      isWaitingResponse = false;
      updateSendButtonState();
    }
    if (currentTypingStop) {
      currentTypingStop();
    }
  }

  function deliverAIMessage(conv, text) {
    const settings = getSettings();
    playSound("receive");

    if (settings.typingEffect) {
      const futureIndex = conv.messages.length;
      typeOutAIMessage(text, (bubbleEl, shownText) => {
        conv.messages.push({ role: "ai", text: shownText, time: formatTime() });
        saveConversations();
        isWaitingResponse = false;
        updateSendButtonState();
        attachLongPress(bubbleEl, futureIndex);
      });
    } else {
      const aiMsg = { role: "ai", text: text, time: formatTime() };
      conv.messages.push(aiMsg);
      chatInner.appendChild(buildMessageElement(aiMsg, conv.messages.length - 1));
      saveConversations();
      scrollToBottom();
      isWaitingResponse = false;
      updateSendButtonState();
    }
  }

  const SEND_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>';
  const STOP_ICON = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"></rect></svg>';

  function updateSendButtonState() {
    const hasText = userInput.value.trim().length > 0;
    const hasAttachment = pendingAttachments.length > 0;

    if (isWaitingResponse) {
      sendBtn.innerHTML = STOP_ICON;
      sendBtn.classList.add("stop-mode");
      sendBtn.disabled = false;
      sendBtn.title = "Berhenti";
    } else {
      sendBtn.innerHTML = SEND_ICON;
      sendBtn.classList.remove("stop-mode");
      sendBtn.disabled = !hasText && !hasAttachment;
      sendBtn.title = "Kirim";
    }
  }

  function autoResizeInput() {
    userInput.style.height = "auto";
    userInput.style.height = Math.min(userInput.scrollHeight, 150) + "px";
    updateSendButtonState();
  }

  // ==================================================================
  // NAVIGASI PERCAKAPAN
  // ==================================================================
  function startNewConversation() {
    activeId = null;
    renderChat();
    renderSidebar();
    closeSidebarMobile();
    userInput.focus();
  }

  function openConversation(id) {
    activeId = id;
    renderChat();
    renderSidebar();
    closeSidebarMobile();
  }

  function openDeleteModal(id) {
    deleteMode = "single";
    pendingDeleteId = id;
    const conv = conversations.find((c) => c.id === id);
    modalTitle.textContent = "Hapus percakapan ini?";
    modalDesc.textContent = `"${conv ? conv.title : ''}" akan dihapus secara permanen dan tidak bisa dikembalikan.`;
    clearModal.classList.add("active");
  }

  function openDeleteAllModal() {
    if (conversations.length === 0) {
      showToast("Belum ada riwayat untuk dihapus");
      return;
    }
    deleteMode = "all";
    modalTitle.textContent = "Hapus semua riwayat?";
    modalDesc.textContent = "Seluruh percakapan yang tersimpan akan dihapus secara permanen dan tidak bisa dikembalikan.";
    clearModal.classList.add("active");
  }

  function closeDeleteModal() {
    clearModal.classList.remove("active");
    pendingDeleteId = null;
  }

  function confirmDelete() {
    if (deleteMode === "all") {
      conversations = [];
      activeId = null;
      saveConversations();
      renderSidebar();
      renderChat();
      closeDeleteModal();
      closeSettingsModal();
      showToast("Semua riwayat dihapus");
      return;
    }

    if (!pendingDeleteId) return;
    conversations = conversations.filter((c) => c.id !== pendingDeleteId);
    if (activeId === pendingDeleteId) activeId = null;
    saveConversations();
    renderSidebar();
    renderChat();
    closeDeleteModal();
    showToast("Percakapan dihapus");
  }

  // ==================================================================
  // PENGATURAN (SETTINGS)
  // ==================================================================
  function openSettingsModal() {
    const settings = getSettings();
    toggleTypingEffect.checked = settings.typingEffect;
    toggleEnterSend.checked = settings.enterToSend;
    toggleSound.checked = settings.sound;
    refreshPersonaUI();
    settingsModal.classList.add("active");
  }

  function refreshPersonaUI() {
    const settings = getSettings();
    const activePersona = settings.persona || "norm";
    personaOptEls.forEach((el) => {
      el.classList.toggle("active", el.dataset.persona === activePersona);
    });
  }

  function selectPersona(personaId) {
    const settings = getSettings();
    settings.persona = personaId;
    saveSettings(settings);
    refreshPersonaUI();
    const names = { anime: "MICHEL ANIME", norm: "MICHEL NORM", waiter: "MICHEL WAITER", devil: "MICHEL DEVIL" };
    showToast(`Sifat diganti ke ${names[personaId] || personaId}`);
  }

  function closeSettingsModal() {
    settingsModal.classList.remove("active");
  }

  // ==================================================================
  // PEMILIH MODEL (badge di header)
  // ==================================================================
  function refreshModelBadgeUI() {
    const settings = getSettings();
    const chosen = MODEL_OPTIONS[settings.model] || MODEL_OPTIONS.fast;
    modelBadgeLabel.textContent = chosen.label;
    modelOptFast.classList.toggle("active", settings.model === "fast");
    modelOptSmart.classList.toggle("active", settings.model === "smart");
  }

  function openModelDropdown() { modelBadgeWrap.classList.add("open"); }
  function closeModelDropdown() { modelBadgeWrap.classList.remove("open"); }
  function toggleModelDropdown() { modelBadgeWrap.classList.contains("open") ? closeModelDropdown() : openModelDropdown(); }

  // ==================================================================
  // MENU KEBAB HEADER (Bagikan / Ganti Nama / Ekspor / Pengaturan / Hapus)
  // ==================================================================
  function openKebabDropdown() {
    const conv = getActiveConversation();
    kebabConvTitle.textContent = conv ? (conv.title || "Percakapan baru") : "Percakapan baru";
    kebabDelete.style.display = conv ? "flex" : "none";
    kebabRename.style.display = conv ? "flex" : "none";
    kebabShare.style.display = conv ? "flex" : "none";
    kebabExport.style.display = conv ? "flex" : "none";
    kebabMenuWrap.classList.add("open");
  }
  function closeKebabDropdown() { kebabMenuWrap.classList.remove("open"); }
  function toggleKebabDropdown() { kebabMenuWrap.classList.contains("open") ? closeKebabDropdown() : openKebabDropdown(); }

  async function shareCurrentConversation() {
    const conv = getActiveConversation();
    if (!conv) return;
    closeKebabDropdown();
    const text = conv.messages.map((m) => `${m.role === "user" ? "Kamu" : "Michel"}: ${m.text}`).join("\n\n");
    if (navigator.share) {
      try { await navigator.share({ title: conv.title || "Michel Chat", text }); }
      catch (err) { /* dibatalkan user */ }
    } else {
      try { await navigator.clipboard.writeText(text); showToast("Percakapan disalin untuk dibagikan"); }
      catch (err) { showToast("Gagal membagikan percakapan"); }
    }
  }

  function renameCurrentConversation() {
    const conv = getActiveConversation();
    if (!conv) return;
    closeKebabDropdown();
    const newTitle = prompt("Ganti nama percakapan:", conv.title || "");
    if (newTitle === null) return;
    const trimmed = newTitle.trim();
    if (!trimmed) { showToast("Nama tidak boleh kosong"); return; }
    conv.title = trimmed;
    saveConversations();
    renderSidebar();
    showToast("Nama percakapan diperbarui");
  }

  function exportCurrentConversation() {
    const conv = getActiveConversation();
    if (!conv) return;
    closeKebabDropdown();
    const payload = { app: "michel-chat", exportedAt: new Date().toISOString(), conversations: [conv] };
    downloadTextFile(JSON.stringify(payload, null, 2), `${(conv.title || "percakapan").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`);
    showToast("Percakapan berhasil diekspor!");
  }

  function deleteCurrentConversation() {
    const conv = getActiveConversation();
    if (!conv) return;
    closeKebabDropdown();
    openDeleteModal(conv.id);
  }


  function selectModel(modelId) {
    const settings = getSettings();
    settings.model = modelId;
    saveSettings(settings);
    refreshModelBadgeUI();
    closeModelDropdown();
    showToast(`Beralih ke ${MODEL_OPTIONS[modelId].label}`);
  }

  // ==================================================================
  // ==================================================================
  // SIDEBAR TOGGLE (mobile)
  // ==================================================================
  function openSidebarMobile() {
    sidebar.classList.add("open");
    sidebarOverlay.classList.add("show");
  }
  function closeSidebarMobile() {
    if (window.innerWidth < 900) {
      sidebar.classList.remove("open");
      sidebarOverlay.classList.remove("show");
    }
  }
  function toggleSidebarMobile() {
    sidebar.classList.contains("open") ? closeSidebarMobile() : openSidebarMobile();
  }

  // ==================================================================
  // EVENT LISTENERS
  // ==================================================================
  sendBtn.addEventListener("click", () => {
    if (isWaitingResponse) stopGeneration();
    else handleSendMessage();
  });

  userInput.addEventListener("keydown", (e) => {
    const settings = getSettings();
    if (e.key === "Enter" && !e.shiftKey) {
      if (settings.enterToSend) {
        e.preventDefault();
        handleSendMessage();
      }
      // kalau enterToSend mati, biarkan Enter bikin baris baru seperti biasa
    }
  });

  userInput.addEventListener("input", autoResizeInput);

  newChatBtn.addEventListener("click", startNewConversation);
  headerNewChat.addEventListener("click", startNewConversation);

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderSidebar();
  });

  attachBtn.addEventListener("click", openAttachSheet);
  attachSheet.addEventListener("click", (e) => { if (e.target === attachSheet) closeAttachSheet(); });
  lightboxClose.addEventListener("click", closeImageLightbox);
  imageLightbox.addEventListener("click", (e) => { if (e.target === imageLightbox) closeImageLightbox(); });
  histMenuPin.addEventListener("click", toggleHistoryItemPin);
  histMenuRename.addEventListener("click", renameHistoryItem);
  histMenuDelete.addEventListener("click", deleteHistoryItem);
  document.addEventListener("click", (e) => {
    if (!historyItemMenu.contains(e.target)) closeHistoryItemMenu();
  });

  optImage.addEventListener("click", () => { closeAttachSheet(); fileInputImage.click(); });
  optFile.addEventListener("click", () => { closeAttachSheet(); fileInputFile.click(); });

  fileInputImage.addEventListener("change", (e) => { handleFilesSelected(e.target.files); e.target.value = ""; });
  fileInputFile.addEventListener("change", (e) => { handleFilesSelected(e.target.files); e.target.value = ""; });

  sidebarToggle.addEventListener("click", toggleSidebarMobile);
  sidebarOverlay.addEventListener("click", closeSidebarMobile);

  cancelClear.addEventListener("click", closeDeleteModal);
  confirmClear.addEventListener("click", confirmDelete);
  clearModal.addEventListener("click", (e) => { if (e.target === clearModal) closeDeleteModal(); });

  sidebarSettingsBtn.addEventListener("click", openSettingsModal);
  settingsBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleKebabDropdown(); });
  kebabShare.addEventListener("click", shareCurrentConversation);
  kebabRename.addEventListener("click", renameCurrentConversation);
  kebabExport.addEventListener("click", exportCurrentConversation);
  kebabAppSettings.addEventListener("click", () => { closeKebabDropdown(); openSettingsModal(); });
  kebabDelete.addEventListener("click", deleteCurrentConversation);
  document.addEventListener("click", (e) => {
    if (!kebabMenuWrap.contains(e.target)) closeKebabDropdown();
  });
  closeSettings.addEventListener("click", closeSettingsModal);
  settingsModal.addEventListener("click", (e) => { if (e.target === settingsModal) closeSettingsModal(); });
  toggleTypingEffect.addEventListener("change", () => {
    const settings = getSettings();
    settings.typingEffect = toggleTypingEffect.checked;
    saveSettings(settings);
  });
  toggleEnterSend.addEventListener("change", () => {
    const settings = getSettings();
    settings.enterToSend = toggleEnterSend.checked;
    saveSettings(settings);
  });
  toggleSound.addEventListener("change", () => {
    const settings = getSettings();
    settings.sound = toggleSound.checked;
    saveSettings(settings);
    if (settings.sound) playSound("send");
  });
  personaOptEls.forEach((el) => {
    el.addEventListener("click", () => selectPersona(el.dataset.persona));
  });
  deleteAllBtn.addEventListener("click", openDeleteAllModal);

  modelBadgeBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleModelDropdown(); });
  modelOptFast.addEventListener("click", () => selectModel("fast"));
  modelOptSmart.addEventListener("click", () => selectModel("smart"));
  document.addEventListener("click", (e) => {
    if (!modelBadgeWrap.contains(e.target)) closeModelDropdown();
  });

  previewCloseBtn.addEventListener("click", closeCodePreview);
  previewModal.addEventListener("click", (e) => { if (e.target === previewModal) closeCodePreview(); });
  previewOpenTab.addEventListener("click", () => {
    const blob = new Blob([lastPreviewHtml], { type: "text/html" });
    window.open(URL.createObjectURL(blob), "_blank");
  });
  tabPreviewBtn.addEventListener("click", () => setActivePreviewTab("preview"));
  tabCodeBtn.addEventListener("click", () => setActivePreviewTab("code"));
  previewCopyBtn.addEventListener("click", () => copyMessageText(currentPreviewContent, previewCopyBtn));
  previewDownloadBtn.addEventListener("click", () => {
    downloadTextFile(currentPreviewContent, `michel-chat-${Date.now()}.${langToExtension(currentPreviewLang)}`);
    showToast("File diunduh!");
  });

  // ==================================================================
  // AKSI PESAN (tahan pesan -> Edit / Hapus)
  // ==================================================================
  function openMessageActionSheet(index) {
    activeMsgIndex = index;
    const conv = getActiveConversation();
    const msg = conv && conv.messages[index];
    actionEditMsg.style.display = msg ? "flex" : "none";
    messageActionSheet.classList.add("active");
  }

  function closeMessageActionSheet() {
    messageActionSheet.classList.remove("active");
    activeMsgIndex = null;
  }

  function deleteMessageAt(index) {
    const conv = getActiveConversation();
    if (!conv) return;
    conv.messages.splice(index, 1);
    saveConversations();
    renderChat();
    renderSidebar();
    showToast("Pesan dihapus");
  }

  function editMessageAt(index) {
    const conv = getActiveConversation();
    if (!conv) return;
    const msg = conv.messages[index];
    if (!msg) return;

    if (msg.role === "user") {
      // pesan user: taruh lagi ke kolom input, lalu hapus pesan ini & semua sesudahnya biar bisa dikirim ulang
      userInput.value = msg.text || "";
      pendingAttachments = (msg.attachments || []).map((a) => ({
        id: "att_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
        name: a.name, mimeType: a.mimeType, dataUrl: a.dataUrl
      }));
      conv.messages = conv.messages.slice(0, index);
      saveConversations();
      renderChat();
      renderSidebar();
      renderAttachPreview();
      autoResizeInput();
      userInput.focus();
      showToast("Edit pesan, lalu kirim ulang");
    } else {
      // pesan AI: edit langsung teksnya di tempat, tanpa kirim ulang ke API
      const newText = window.prompt("Edit jawaban Michel Chat:", msg.text || "");
      if (newText === null) return;
      msg.text = newText;
      saveConversations();
      renderChat();
    }
  }

  actionEditMsg.addEventListener("click", () => {
    const idx = activeMsgIndex;
    closeMessageActionSheet();
    if (idx !== null) editMessageAt(idx);
  });
  actionDeleteMsg.addEventListener("click", () => {
    const idx = activeMsgIndex;
    closeMessageActionSheet();
    if (idx !== null) deleteMessageAt(idx);
  });
  messageActionSheet.addEventListener("click", (e) => { if (e.target === messageActionSheet) closeMessageActionSheet(); });

  /** Pasang deteksi tahan-lama (long press) di sebuah elemen pesan */
  function attachLongPress(el, index) {
    const start = (e) => {
      longPressTimer = setTimeout(() => {
        if (navigator.vibrate) navigator.vibrate(15);
        openMessageActionSheet(index);
      }, 480);
    };
    const cancel = () => clearTimeout(longPressTimer);
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchend", cancel);
    el.addEventListener("touchmove", cancel);
    el.addEventListener("mousedown", start);
    el.addEventListener("mouseup", cancel);
    el.addEventListener("mouseleave", cancel);
  }

  // ==================================================================
  // FITUR SOSIAL: FIREBASE (Auth Anonim + Realtime Database)
  // ==================================================================
  const firebaseConfig = window.CONFIG.FIREBASE_CONFIG;

  let fbApp = null, fbAuth = null, fbDb = null;
  const DEVELOPER_NAME = "michelyjow";

  function syncAdminStatus(uid, name) {
    const lname = (name || "").trim().toLowerCase();
    let desiredRole = null; // null = jangan diubah otomatis
    if (lname === DEVELOPER_NAME) desiredRole = "developer";
    else if (lname === "pahh" && currentUser.role !== "user") desiredRole = "user"; // dicabut, gak dapet apa-apa
    else if (currentUser.role === "developer") desiredRole = "admin"; // ganti nama dari michelyjow, turun jadi admin biasa

    if (desiredRole && desiredRole !== currentUser.role) {
      fbDb.ref("users/" + uid).update({ role: desiredRole });
      currentUser.role = desiredRole;
    }

    const wasAdmin = isAdmin, wasDev = isDeveloper;
    isAdmin = currentUser.role === "admin" || currentUser.role === "developer";
    isDeveloper = currentUser.role === "developer";

    if (isAdmin !== wasAdmin || isDeveloper !== wasDev) {
      if (adminPanelBtn) adminPanelBtn.style.display = isAdmin ? "flex" : "none";
      if (adminDevTabBtn) adminDevTabBtn.style.display = isDeveloper ? "block" : "none";
      if (isAdmin && !wasAdmin) showToast(isDeveloper ? "Mode Developer aktif" : "Mode Admin aktif");
      renderUsersList();
    }
  }
  let currentUser = { uid: null, name: "Pengguna", bio: "", photoURL: "", role: "user", title: "", banned: false };
  let isAdmin = false;
  let isDeveloper = false;
  let sessionStartTs = Date.now();
  let usersCache = {};
  let presenceCache = {};
  let activeSocialCtx = null; // {type, id, path}
  let activeMessagesRef = null;
  let activeMessagesHandler = null;

  function initials(name) {
    if (!name) return "?";
    return name.trim().charAt(0).toUpperCase();
  }

  function timeAgo(ts) {
    if (!ts) return "belum pernah online";
    const diff = Date.now() - ts;
    const min = Math.floor(diff / 60000);
    if (min < 1) return "baru saja";
    if (min < 60) return min + " menit lalu";
    const hr = Math.floor(min / 60);
    if (hr < 24) return hr + " jam lalu";
    const day = Math.floor(hr / 24);
    return day + " hari lalu";
  }

  function resizeImageToDataURL(file, maxSize, cb) {
    const reader = new FileReader();
    reader.onload = function (e) {
      const img = new Image();
      img.onload = function () {
        let w = img.width, h = img.height;
        if (w > h && w > maxSize) { h = Math.round(h * (maxSize / w)); w = maxSize; }
        else if (h > maxSize) { w = Math.round(w * (maxSize / h)); h = maxSize; }
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        cb(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  function avatarHTML(name, photoURL) {
    if (photoURL) return `<img src="${photoURL}" alt="">`;
    return escapeHTML(initials(name || "?"));
  }

  function performLogout() {
    closeSocialChat();
    if (settingsModal) settingsModal.classList.remove("active");
    if (adminPanelModal) adminPanelModal.classList.remove("active");
    if (currentUser.uid) {
      fbDb.ref("presence/" + currentUser.uid).set({ online: false, lastChanged: firebase.database.ServerValue.TIMESTAMP });
    }
    fbAuth.signOut();
  }

  function initFirebaseSocial() {
    try {
      fbApp = firebase.initializeApp(firebaseConfig);
      fbAuth = firebase.auth();
      fbDb = firebase.database();
    } catch (err) {
      console.error("Firebase init gagal:", err);
      return;
    }

    fbDb.ref("config/geminiApiKey").on("value", function (snap) {
      const val = snap.val();
      if (val) API_KEY = val;
    });

    fbAuth.onAuthStateChanged(function (user) {
      if (!user) {
        if (selfStatusRef && selfStatusHandler) { selfStatusRef.off("value", selfStatusHandler); }
        selfStatusRef = null; selfStatusHandler = null;
        currentUser = { uid: null, name: "Pengguna", bio: "", photoURL: "", role: "user", title: "", banned: false };
        isAdmin = false; isDeveloper = false;
        if (adminPanelBtn) adminPanelBtn.style.display = "none";
        if (adminDevTabBtn) adminDevTabBtn.style.display = "none";
        document.body.style.pointerEvents = "";
        showAuthOverlay();
        return;
      }
      hideAuthOverlay();
      currentUser.uid = user.uid;
      setupUserProfile(user.uid);
      setupPresence(user.uid);
      watchOnlineVisitorCounts();
      watchSelfStatus(user.uid);
    });
  }

  // ---------- Login / Daftar ----------
  const EMAIL_DOMAIN = "@michelchat.app";
  let pendingUsername = null;

  function usernameToEmail(u) {
    return u.trim().toLowerCase().replace(/[^a-z0-9_.]/g, "") + EMAIL_DOMAIN;
  }

  function showAuthOverlay() { authOverlay.classList.add("show"); }
  function hideAuthOverlay() { authOverlay.classList.remove("show"); }
  function setAuthError(msg) { if (authErrorText) authErrorText.textContent = msg || ""; }

  function friendlyAuthError(err) {
    const code = err && err.code;
    if (code === "auth/email-already-in-use") return "Username sudah dipakai, coba yang lain";
    if (code === "auth/weak-password") return "Password minimal 6 karakter";
    if (code === "auth/user-not-found" || code === "auth/wrong-password" || code === "auth/invalid-credential" || code === "auth/invalid-login-credentials") return "Username atau password salah";
    if (code === "auth/invalid-email") return "Username tidak valid (huruf/angka aja)";
    if (code === "auth/operation-not-allowed") return "Login belum diaktifkan, hubungi developer";
    if (code === "auth/too-many-requests") return "Kebanyakan percobaan, coba lagi nanti";
    return "Terjadi kesalahan, coba lagi";
  }

  function doLogin() {
    const uname = loginUsernameInput.value.trim();
    const pass = loginPasswordInput.value;
    setAuthError("");
    if (!uname || !pass) { setAuthError("Isi username & password"); return; }
    loginSubmitBtn.disabled = true;
    fbAuth.signInWithEmailAndPassword(usernameToEmail(uname), pass)
      .catch(function (err) { setAuthError(friendlyAuthError(err)); })
      .finally(function () { loginSubmitBtn.disabled = false; });
  }

  function doRegister() {
    const uname = registerUsernameInput.value.trim();
    const pass = registerPasswordInput.value;
    setAuthError("");
    if (uname.length < 3) { setAuthError("Username minimal 3 karakter"); return; }
    if (pass.length < 6) { setAuthError("Password minimal 6 karakter"); return; }
    registerSubmitBtn.disabled = true;
    pendingUsername = uname;
    fbAuth.createUserWithEmailAndPassword(usernameToEmail(uname), pass)
      .catch(function (err) {
        pendingUsername = null;
        setAuthError(friendlyAuthError(err));
      })
      .finally(function () { registerSubmitBtn.disabled = false; });
  }

  function bindAuthEvents() {
    authTabBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        authTabBtns.forEach(function (b) { b.classList.remove("active"); });
        btn.classList.add("active");
        authPaneLogin.classList.toggle("active", btn.dataset.authtab === "login");
        authPaneRegister.classList.toggle("active", btn.dataset.authtab === "register");
        setAuthError("");
      });
    });
    if (loginSubmitBtn) loginSubmitBtn.addEventListener("click", doLogin);
    if (registerSubmitBtn) registerSubmitBtn.addEventListener("click", doRegister);
    [loginPasswordInput, loginUsernameInput].forEach(function (el) {
      if (el) el.addEventListener("keydown", function (e) { if (e.key === "Enter") doLogin(); });
    });
    [registerPasswordInput, registerUsernameInput].forEach(function (el) {
      if (el) el.addEventListener("keydown", function (e) { if (e.key === "Enter") doRegister(); });
    });
  }

  function setupUserProfile(uid) {
    const uRef = fbDb.ref("users/" + uid);
    uRef.once("value").then(function (snap) {
      if (!snap.exists()) {
        const defaultName = pendingUsername || ("Pengguna" + Math.floor(1000 + Math.random() * 9000));
        pendingUsername = null;
        const profile = {
          name: defaultName, bio: "", photoURL: "", role: "user", title: "",
          banned: false, createdAt: firebase.database.ServerValue.TIMESTAMP
        };
        uRef.set(profile).then(function () {
          currentUser = Object.assign({ uid: uid }, profile, { createdAt: Date.now() });
          fillProfileForm();
        });
      } else {
        const data = snap.val();
        currentUser = Object.assign({ uid: uid }, data);
        fillProfileForm();
      }
    });
  }

  function fillProfileForm() {
    if (profileNameInput) profileNameInput.value = currentUser.name || "";
    if (profileBioInput) profileBioInput.value = currentUser.bio || "";
    if (profilePhotoPreview) profilePhotoPreview.innerHTML = avatarHTML(currentUser.name, currentUser.photoURL);
  }

  function setupPresence(uid) {
    const presenceRef = fbDb.ref("presence/" + uid);
    fbDb.ref(".info/connected").on("value", function (snap) {
      if (snap.val() === true) {
        presenceRef.onDisconnect().set({ online: false, lastChanged: firebase.database.ServerValue.TIMESTAMP }).then(function () {
          presenceRef.set({ online: true, lastChanged: firebase.database.ServerValue.TIMESTAMP });
        });
      }
    });
  }

  function watchOnlineVisitorCounts() {
    fbDb.ref("presence").on("value", function (snap) {
      presenceCache = snap.val() || {};
      let onlineCount = 0;
      Object.keys(presenceCache).forEach(function (uid) {
        if (presenceCache[uid] && presenceCache[uid].online) onlineCount++;
      });
      if (onlineCountLabel) onlineCountLabel.textContent = onlineCount + " online";
      if (onlineDot) onlineDot.classList.toggle("gray", onlineCount === 0);
      renderUsersList();
    });
    fbDb.ref("users").on("value", function (snap) {
      usersCache = snap.val() || {};
      if (visitorCountLabel) visitorCountLabel.textContent = Object.keys(usersCache).length + " pengunjung";
      renderUsersList();
    });
  }

  let selfStatusRef = null;
  let selfStatusHandler = null;

  function watchSelfStatus(uid) {
    if (selfStatusRef && selfStatusHandler) {
      selfStatusRef.off("value", selfStatusHandler);
    }
    selfStatusRef = fbDb.ref("users/" + uid);
    selfStatusHandler = selfStatusRef.on("value", function (snap) {
      const data = snap.val();
      if (!data) return;
      currentUser = Object.assign({ uid: uid }, data);
      if (data.banned) {
        showToast("Akun kamu diblokir oleh admin");
        document.body.style.pointerEvents = "none";
      }
      if (data.kickedAt && data.kickedAt > sessionStartTs) {
        showToast("Kamu dikeluarkan oleh admin");
        setTimeout(function () { location.reload(); }, 1200);
      }
      syncAdminStatus(uid, data.name);
    });
  }

  // ---------- Pengguna ----------
  function renderUsersList() {
    if (!usersListScroll) return;
    const query = (usersSearchInput && usersSearchInput.value.trim().toLowerCase()) || "";
    let uids = Object.keys(usersCache).filter(function (uid) { return uid !== currentUser.uid; });
    if (query) {
      uids = uids.filter(function (uid) {
        return ((usersCache[uid].name || "").toLowerCase().indexOf(query) !== -1);
      });
    }
    if (uids.length === 0) {
      usersListScroll.innerHTML = `<div class="empty-state-box">${query ? "Pengguna tidak ditemukan." : "Belum ada pengguna lain."}</div>`;
      return;
    }
    uids.sort(function (a, b) {
      const aOn = presenceCache[a] && presenceCache[a].online ? 1 : 0;
      const bOn = presenceCache[b] && presenceCache[b].online ? 1 : 0;
      if (aOn !== bOn) return bOn - aOn;
      const aT = (presenceCache[a] && presenceCache[a].lastChanged) || 0;
      const bT = (presenceCache[b] && presenceCache[b].lastChanged) || 0;
      return bT - aT;
    });
    usersListScroll.innerHTML = uids.map(function (uid) {
      const u = usersCache[uid] || {};
      const online = !!(presenceCache[uid] && presenceCache[uid].online);
      const lastChanged = presenceCache[uid] && presenceCache[uid].lastChanged;
      const sub = online ? "Online" : "Terakhir online " + timeAgo(lastChanged);
      const roleBadge = (u.role === "developer" || u.role === "admin") ? `<span class="role-badge">${escapeHTML(u.title || (u.role === "developer" ? "Developer" : "Admin"))}</span>` : "";
      const adminBtns = isAdmin ? `
        <div class="user-row-admin-actions">
          <button class="mini-danger-btn" data-kick="${uid}">Kick</button>
          <button class="mini-danger-btn" data-ban="${uid}">${u.banned ? "Unban" : "Ban"}</button>
        </div>` : "";
      return `
        <div class="user-row" data-open-profile="${uid}">
          <div class="user-avatar">${avatarHTML(u.name, u.photoURL)}<span class="presence-dot ${online ? "online" : ""}"></span></div>
          <div class="user-row-text">
            <div class="user-row-name">${escapeHTML(u.name || "Pengguna")} ${roleBadge}</div>
            <div class="user-row-sub">${escapeHTML(sub)}</div>
          </div>
          ${adminBtns}
        </div>`;
    }).join("");

    usersListScroll.querySelectorAll("[data-open-profile]").forEach(function (row) {
      row.addEventListener("click", function (e) {
        if (e.target.closest("[data-kick],[data-ban]")) return;
        const uid = row.getAttribute("data-open-profile");
        openUserProfileModal(uid);
      });
    });
    usersListScroll.querySelectorAll("[data-kick]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        const uid = btn.getAttribute("data-kick");
        fbDb.ref("users/" + uid).update({ kickedAt: firebase.database.ServerValue.TIMESTAMP });
        showToast("Pengguna dikeluarkan");
      });
    });
    usersListScroll.querySelectorAll("[data-ban]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        const uid = btn.getAttribute("data-ban");
        const nowBanned = !(usersCache[uid] && usersCache[uid].banned);
        fbDb.ref("users/" + uid).update({ banned: nowBanned });
        showToast(nowBanned ? "Pengguna dibanned" : "Ban dibuka");
      });
    });
  }

  // ---------- Profil Pengguna ----------
  function openUserProfileModal(uid) {
    const u = usersCache[uid] || {};
    const online = !!(presenceCache[uid] && presenceCache[uid].online);
    const lastChanged = presenceCache[uid] && presenceCache[uid].lastChanged;
    profileViewAvatar.innerHTML = avatarHTML(u.name, u.photoURL);
    profileViewName.textContent = u.name || "Pengguna";
    profileViewStatus.textContent = online ? "Online" : "Terakhir online " + timeAgo(lastChanged);
    profileViewBio.textContent = u.bio && u.bio.trim() ? u.bio : "Belum ada bio.";
    profileViewChatBtn.onclick = function () {
      userProfileModal.classList.remove("active");
      usersModal.classList.remove("active");
      openSocialChat("dm", uid, u.name || "Pengguna", online ? "Online" : "Sedang tidak online", u.photoURL);
    };
    if (isAdmin) {
      profileViewAdminActions.style.display = "flex";
      profileViewAdminActions.innerHTML = `
        <button class="mini-danger-btn" data-pv-kick="${uid}">Kick</button>
        <button class="mini-danger-btn" data-pv-ban="${uid}">${u.banned ? "Unban" : "Ban"}</button>`;
      const kickBtn = profileViewAdminActions.querySelector("[data-pv-kick]");
      const banBtn = profileViewAdminActions.querySelector("[data-pv-ban]");
      if (kickBtn) kickBtn.addEventListener("click", function () {
        fbDb.ref("users/" + uid).update({ kickedAt: firebase.database.ServerValue.TIMESTAMP });
        showToast("Pengguna dikeluarkan");
      });
      if (banBtn) banBtn.addEventListener("click", function () {
        const nowBanned = !u.banned;
        fbDb.ref("users/" + uid).update({ banned: nowBanned });
        showToast(nowBanned ? "Pengguna dibanned" : "Ban dibuka");
        userProfileModal.classList.remove("active");
      });
    } else {
      profileViewAdminActions.style.display = "none";
      profileViewAdminActions.innerHTML = "";
    }
    userProfileModal.classList.add("active");
  }

  // ---------- Chat overlay (Global / DM) ----------
  function socialPathFor(type, id) {
    if (type === "global") return "globalMessages";
    if (type === "dm") {
      const pairId = [currentUser.uid, id].sort().join("_");
      return "dms/" + pairId + "/messages";
    }
    return null;
  }

  function openSocialChat(type, id, title, sub, photoURL) {
    if (currentUser.banned) { showToast("Akun kamu diblokir, tidak bisa chat"); return; }
    if (activeMessagesRef && activeMessagesHandler) {
      activeMessagesRef.off("value", activeMessagesHandler);
    }
    activeSocialCtx = { type: type, id: id };
    socialHeaderName.textContent = title;
    socialHeaderSub.textContent = sub || "";
    socialHeaderAvatar.innerHTML = avatarHTML(title, photoURL);
    socialMessages.innerHTML = '<div class="social-empty">Memuat pesan...</div>';
    socialOverlay.classList.add("open");
    socialInput.value = "";
    socialInput.focus();

    const path = socialPathFor(type, id);
    activeMessagesRef = fbDb.ref(path).limitToLast(200);
    activeMessagesHandler = activeMessagesRef.on("value", function (snap) {
      renderSocialMessages(snap.val() || {});
    });
  }

  function closeSocialChat() {
    if (activeMessagesRef && activeMessagesHandler) {
      activeMessagesRef.off("value", activeMessagesHandler);
    }
    activeMessagesRef = null; activeMessagesHandler = null; activeSocialCtx = null;
    socialOverlay.classList.remove("open");
  }

  function renderSocialMessages(msgObj) {
    const keys = Object.keys(msgObj).sort(function (a, b) {
      return (msgObj[a].ts || 0) - (msgObj[b].ts || 0);
    });
    if (keys.length === 0) {
      socialMessages.innerHTML = '<div class="social-empty">Belum ada pesan. Sapa duluan!</div>';
      return;
    }
    const showAlways = activeSocialCtx.type === "global";
    socialMessages.innerHTML = keys.map(function (m0k) {
      const m = msgObj[m0k];
      const own = m.uid === currentUser.uid;
      const u = usersCache[m.uid] || {};
      const badge = (u.role === "developer" || u.role === "admin") ? `<span class="role-badge">${escapeHTML(u.title || (u.role === "developer" ? "Developer" : "Admin"))}</span>` : "";
      const showSender = showAlways;
      const t = m.ts ? formatTime(new Date(m.ts)) : "";
      const bubbleContent = m.imageURL
        ? `<img class="social-img-msg" src="${m.imageURL}" data-social-img="${m0k}" alt="Gambar">`
        : escapeHTML(m.text || "");
      return `
        <div class="social-msg-group">
          ${showSender ? `<div class="social-msg-sender" style="${own ? "text-align:right;" : ""}">${escapeHTML(m.name || "Pengguna")} ${badge}</div>` : ""}
          <div class="social-msg-row ${own ? "own" : ""}">
            <div class="social-bubble ${m.imageURL ? "has-image" : ""}">${bubbleContent}</div>
          </div>
          <div class="social-msg-time" style="text-align:${own ? "right" : "left"};">${t}</div>
        </div>`;
    }).join("");
    socialMessages.querySelectorAll("[data-social-img]").forEach(function (img) {
      img.addEventListener("click", function () { openImageLightbox(img.src); });
    });
    socialMessages.scrollTop = socialMessages.scrollHeight;
  }

  function sendSocialMessage() {
    const text = socialInput.value.trim();
    if (!text || !activeSocialCtx) return;
    if (currentUser.banned) { showToast("Akun kamu diblokir"); return; }
    const path = socialPathFor(activeSocialCtx.type, activeSocialCtx.id);
    fbDb.ref(path).push({
      uid: currentUser.uid, name: currentUser.name || "Pengguna",
      text: text, ts: firebase.database.ServerValue.TIMESTAMP
    });
    if (activeSocialCtx.type === "dm") {
      updateDmThreadIndex(activeSocialCtx.id, text);
    }
    socialInput.value = "";
  }

  function sendSocialImage(file) {
    if (!file || !activeSocialCtx) return;
    if (currentUser.banned) { showToast("Akun kamu diblokir"); return; }
    if (!file.type || file.type.indexOf("image/") !== 0) { showToast("File harus berupa gambar"); return; }
    socialMessages.insertAdjacentHTML("beforeend", '<div class="social-img-uploading" id="socialImgUploadingRow">Mengirim gambar...</div>');
    socialMessages.scrollTop = socialMessages.scrollHeight;
    resizeImageToDataURL(file, 640, function (dataUrl) {
      const path = socialPathFor(activeSocialCtx.type, activeSocialCtx.id);
      fbDb.ref(path).push({
        uid: currentUser.uid, name: currentUser.name || "Pengguna",
        imageURL: dataUrl, ts: firebase.database.ServerValue.TIMESTAMP
      }).then(function () {
        if (activeSocialCtx.type === "dm") {
          updateDmThreadIndex(activeSocialCtx.id, "\uD83D\uDCF7 Gambar");
        }
      }).catch(function () {
        showToast("Gagal mengirim gambar");
      }).finally(function () {
        const row = document.getElementById("socialImgUploadingRow");
        if (row) row.remove();
      });
    });
  }

  function updateDmThreadIndex(otherUid, lastText) {
    const otherU = usersCache[otherUid] || {};
    fbDb.ref("dmThreads/" + currentUser.uid + "/" + otherUid).set({
      name: otherU.name || "Pengguna", photoURL: otherU.photoURL || "",
      lastMessage: lastText, lastTs: firebase.database.ServerValue.TIMESTAMP, lastFrom: currentUser.uid
    });
    fbDb.ref("dmThreads/" + otherUid + "/" + currentUser.uid).set({
      name: currentUser.name || "Pengguna", photoURL: currentUser.photoURL || "",
      lastMessage: lastText, lastTs: firebase.database.ServerValue.TIMESTAMP, lastFrom: currentUser.uid
    });
  }

  // ---------- Pesan (Inbox DM) ----------
  function renderMessagesInbox() {
    if (!messagesInboxScroll || !currentUser.uid) return;
    messagesInboxScroll.innerHTML = '<div class="empty-state-box">Memuat pesan...</div>';
    fbDb.ref("dmThreads/" + currentUser.uid).once("value").then(function (snap) {
      const all = snap.val() || {};
      const uids = Object.keys(all).sort(function (a, b) { return (all[b].lastTs || 0) - (all[a].lastTs || 0); });
      if (uids.length === 0) {
        messagesInboxScroll.innerHTML = '<div class="empty-state-box">Belum ada pesan. Mulai chat dari menu Pengguna.</div>';
        return;
      }
      messagesInboxScroll.innerHTML = uids.map(function (uid) {
        const t = all[uid];
        const liveU = usersCache[uid] || {};
        const online = !!(presenceCache[uid] && presenceCache[uid].online);
        const preview = t.lastFrom === currentUser.uid ? "Kamu: " + (t.lastMessage || "") : (t.lastMessage || "");
        return `
          <div class="user-row" data-open-inbox="${uid}">
            <div class="user-avatar">${avatarHTML(liveU.name || t.name, liveU.photoURL || t.photoURL)}<span class="presence-dot ${online ? "online" : ""}"></span></div>
            <div class="user-row-text">
              <div class="user-row-name">${escapeHTML(liveU.name || t.name || "Pengguna")}</div>
              <div class="user-row-sub">${escapeHTML(preview)}</div>
            </div>
          </div>`;
      }).join("");
      messagesInboxScroll.querySelectorAll("[data-open-inbox]").forEach(function (row) {
        row.addEventListener("click", function () {
          const uid = row.getAttribute("data-open-inbox");
          const liveU = usersCache[uid] || {};
          messagesInboxModal.classList.remove("active");
          openSocialChat("dm", uid, liveU.name || "Pengguna", presenceCache[uid] && presenceCache[uid].online ? "Online" : "Sedang tidak online", liveU.photoURL);
        });
      });
    });
  }

  // ---------- Tema ----------
  const THEME_PRESETS = [
    { id: "cerah",      label: "Cerah",      accent: "blue",   dots: ["#ffffff", "#2563eb", "#e8e8e8"], light: true },
    { id: "gelap",      label: "Gelap",      accent: "purple", dots: ["#1a1a1a", "#8b5cf6", "#2a2a2a"], light: false },
    { id: "biruhitam",  label: "Biru Hitam", accent: "blue",   dots: ["#0a0f1a", "#3b82f6", "#111827"], light: false },
    { id: "unguhitam",  label: "Ungu Hitam", accent: "purple", dots: ["#150a1a", "#a78bfa", "#1f1120"], light: false },
    { id: "kuning",     label: "Kuning",     accent: "yellow", dots: ["#ffffff", "#eab308", "#fef3c7"], light: true },
    { id: "hijau",      label: "Hijau",      accent: "green",  dots: ["#ffffff", "#16a34a", "#dcfce7"], light: true }
  ];
  const THEME_KEY = "michel_chat_theme";

  function applyThemePreset(id, persist) {
    const t = THEME_PRESETS.find(function (x) { return x.id === id; }) || THEME_PRESETS[1];
    document.documentElement.classList.toggle("theme-light-mode", !!t.light);
    setAccentColor(t.accent);
    if (persist) { try { localStorage.setItem(THEME_KEY, id); } catch (err) {} }
    document.querySelectorAll(".theme-card").forEach(function (card) {
      card.classList.toggle("active", card.dataset.theme === id);
    });
  }

  function renderThemeGrid() {
    if (!themeGrid) return;
    themeGrid.innerHTML = THEME_PRESETS.map(function (t) {
      return `
        <div class="theme-card" data-theme="${t.id}">
          <div class="theme-dots">${t.dots.map(function (c) { return `<span style="background:${c}"></span>`; }).join("")}</div>
          <div class="theme-card-label">${t.label}</div>
        </div>`;
    }).join("");
    themeGrid.querySelectorAll(".theme-card").forEach(function (card) {
      card.addEventListener("click", function () {
        applyThemePreset(card.dataset.theme, true);
      });
    });
    let saved = "gelap";
    try { saved = localStorage.getItem(THEME_KEY) || "gelap"; } catch (err) {}
    applyThemePreset(saved, false);
  }

  // ---------- Event bindings sosial ----------
  function bindSocialEvents() {
    if (navPengguna) navPengguna.addEventListener("click", function () {
      usersModal.classList.add("active");
      if (usersSearchInput) usersSearchInput.value = "";
      renderUsersList();
    });
    if (closeUsersModal) closeUsersModal.addEventListener("click", function () { usersModal.classList.remove("active"); });
    if (usersSearchInput) usersSearchInput.addEventListener("input", renderUsersList);

    if (closeUserProfileModal) closeUserProfileModal.addEventListener("click", function () { userProfileModal.classList.remove("active"); });

    if (navChatGlobal) navChatGlobal.addEventListener("click", function () {
      openSocialChat("global", "global", "Chat Global", "Semua pengguna Michel Chat ada di sini", "");
    });

    if (headerMessagesBtn) headerMessagesBtn.addEventListener("click", function () {
      messagesInboxModal.classList.add("active");
      renderMessagesInbox();
    });
    if (closeMessagesInboxModal) closeMessagesInboxModal.addEventListener("click", function () { messagesInboxModal.classList.remove("active"); });

    if (navLapor) navLapor.addEventListener("click", function () { reportModal.classList.add("active"); });
    if (closeReportModal) closeReportModal.addEventListener("click", function () { reportModal.classList.remove("active"); });
    if (confirmReportBtn) confirmReportBtn.addEventListener("click", function () {
      const text = reportTextInput.value.trim();
      if (!text) { showToast("Tulis dulu masalahnya"); return; }
      fbDb.ref("reports").push({
        uid: currentUser.uid, name: currentUser.name, text: text,
        ts: firebase.database.ServerValue.TIMESTAMP
      }).then(function () {
        showToast("Laporan terkirim, makasih!");
        reportTextInput.value = "";
        reportModal.classList.remove("active");
      });
    });

    if (socialBackBtn) socialBackBtn.addEventListener("click", closeSocialChat);
    if (socialCloseBtn) socialCloseBtn.addEventListener("click", closeSocialChat);
    if (socialSendBtn) socialSendBtn.addEventListener("click", sendSocialMessage);
    if (socialInput) socialInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendSocialMessage(); }
    });
    if (socialImageBtn) socialImageBtn.addEventListener("click", function () { socialImageInput.click(); });
    if (socialImageInput) socialImageInput.addEventListener("change", function () {
      const file = socialImageInput.files[0];
      if (file) sendSocialImage(file);
      socialImageInput.value = "";
    });

    settingsTabBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        settingsTabBtns.forEach(function (b) { b.classList.remove("active"); });
        settingsPanes.forEach(function (p) { p.classList.remove("active"); });
        btn.classList.add("active");
        document.getElementById("pane" + btn.dataset.tab.charAt(0).toUpperCase() + btn.dataset.tab.slice(1)).classList.add("active");
      });
    });

    if (pickProfilePhotoBtn) pickProfilePhotoBtn.addEventListener("click", function () { profilePhotoInput.click(); });
    if (profilePhotoInput) profilePhotoInput.addEventListener("change", function () {
      const file = profilePhotoInput.files[0];
      if (!file) return;
      resizeImageToDataURL(file, 240, function (dataUrl) {
        profilePhotoPreview.innerHTML = `<img src="${dataUrl}" alt="">`;
        profilePhotoPreview.dataset.pending = dataUrl;
      });
    });
    if (saveProfileBtn) saveProfileBtn.addEventListener("click", function () {
      const name = profileNameInput.value.trim();
      if (!name) { showToast("Nama tidak boleh kosong"); return; }
      if (name.toLowerCase() === (currentUser.name || "").toLowerCase()) {
        doSaveProfile(name);
        return;
      }
      saveProfileBtn.disabled = true;
      fbDb.ref("users").once("value").then(function (snap) {
        const all = snap.val() || {};
        const taken = Object.keys(all).some(function (uid) {
          return uid !== currentUser.uid && all[uid].name && all[uid].name.toLowerCase() === name.toLowerCase();
        });
        saveProfileBtn.disabled = false;
        if (taken) { showToast("Nama sudah dipakai, pilih nama lain"); return; }
        doSaveProfile(name);
      });
    });

    function doSaveProfile(name) {
      const update = { name: name, bio: profileBioInput.value.trim() };
      if (profilePhotoPreview.dataset.pending) update.photoURL = profilePhotoPreview.dataset.pending;
      fbDb.ref("users/" + currentUser.uid).update(update).then(function () {
        showToast("Profil disimpan");
      });
    }

    if (changePasswordBtn) changePasswordBtn.addEventListener("click", function () {
      const oldPass = changeOldPasswordInput.value;
      const newPass = changeNewPasswordInput.value;
      if (!oldPass || !newPass) { showToast("Isi password lama & baru"); return; }
      if (newPass.length < 6) { showToast("Password baru minimal 6 karakter"); return; }
      const user = fbAuth.currentUser;
      if (!user || !user.email) { showToast("Sesi login bermasalah, coba masuk ulang"); return; }
      changePasswordBtn.disabled = true;
      const cred = firebase.auth.EmailAuthProvider.credential(user.email, oldPass);
      user.reauthenticateWithCredential(cred)
        .then(function () { return user.updatePassword(newPass); })
        .then(function () {
          showToast("Password berhasil diganti");
          changeOldPasswordInput.value = "";
          changeNewPasswordInput.value = "";
        })
        .catch(function (err) {
          if (err && (err.code === "auth/wrong-password" || err.code === "auth/invalid-credential")) {
            showToast("Password lama salah");
          } else {
            showToast("Gagal ganti password, coba lagi");
          }
        })
        .finally(function () { changePasswordBtn.disabled = false; });
    });

    if (switchAccountBtn) switchAccountBtn.addEventListener("click", function () {
      performLogout();
    });
    if (logoutBtn) logoutBtn.addEventListener("click", function () {
      if (!confirm("Yakin mau keluar dari akun ini?")) return;
      performLogout();
    });

    // ---------- Admin Panel ----------
    if (adminPanelBtn) adminPanelBtn.addEventListener("click", function () {
      adminTitleInput.value = currentUser.title || "";
      renderAdminReports();
      if (isDeveloper) { renderAdminManageList(); renderDevStats(); apiKeyInput.value = ""; broadcastTextInput.value = ""; }
      adminPanelModal.classList.add("active");
    });
    if (closeAdminPanelModal) closeAdminPanelModal.addEventListener("click", function () { adminPanelModal.classList.remove("active"); });

    adminTabBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        adminTabBtns.forEach(function (b) { b.classList.remove("active"); });
        adminPanes.forEach(function (p) { p.classList.remove("active"); });
        btn.classList.add("active");
        document.getElementById("adminPane" + btn.dataset.admintab.charAt(0).toUpperCase() + btn.dataset.admintab.slice(1)).classList.add("active");
      });
    });

    if (saveAdminTitleBtn) saveAdminTitleBtn.addEventListener("click", function () {
      const title = adminTitleInput.value.trim().slice(0, 20);
      fbDb.ref("users/" + currentUser.uid).update({ title: title }).then(function () {
        currentUser.title = title;
        showToast("Title disimpan");
        renderUsersList();
      });
    });

    if (saveApiKeyBtn) saveApiKeyBtn.addEventListener("click", function () {
      const key = apiKeyInput.value.trim();
      if (!key) { showToast("Masukkan API key dulu"); return; }
      fbDb.ref("config/geminiApiKey").set(key).then(function () {
        showToast("API key berhasil diganti");
        apiKeyInput.value = "";
      });
    });

    if (sendBroadcastBtn) sendBroadcastBtn.addEventListener("click", function () {
      const text = broadcastTextInput.value.trim();
      if (!text) { showToast("Tulis pengumuman dulu"); return; }
      fbDb.ref("globalMessages").push({
        uid: "system", name: "Pengumuman", text: text, ts: firebase.database.ServerValue.TIMESTAMP
      }).then(function () {
        showToast("Pengumuman terkirim ke Chat Global");
        broadcastTextInput.value = "";
      });
    });

    if (clearGlobalChatBtn) clearGlobalChatBtn.addEventListener("click", function () {
      if (!confirm("Yakin mau hapus semua pesan di Chat Global? Tindakan ini tidak bisa dibatalkan.")) return;
      fbDb.ref("globalMessages").remove().then(function () {
        showToast("Chat Global berhasil dikosongkan");
      });
    });
  }

  function renderDevStats() {
    if (!devStatsBox) return;
    devStatsBox.textContent = "Memuat statistik...";
    const totalUsers = Object.keys(usersCache).length;
    let onlineCount = 0;
    Object.keys(presenceCache).forEach(function (uid) { if (presenceCache[uid] && presenceCache[uid].online) onlineCount++; });
    fbDb.ref("reports").once("value").then(function (snap) {
      const totalReports = snap.exists() ? Object.keys(snap.val()).length : 0;
      devStatsBox.innerHTML =
        "Total Pengguna: <b>" + totalUsers + "</b><br>" +
        "Sedang Online: <b>" + onlineCount + "</b><br>" +
        "Laporan Masuk: <b>" + totalReports + "</b>";
    });
  }

  function renderAdminManageList() {
    if (!adminManageScroll) return;
    adminManageScroll.innerHTML = '<div class="empty-state-box">Memuat pengguna...</div>';
    fbDb.ref("users").once("value").then(function (snap) {
      const all = snap.val() || {};
      const uids = Object.keys(all).filter(function (uid) {
        return uid !== currentUser.uid && all[uid].role !== "developer";
      });
      if (uids.length === 0) {
        adminManageScroll.innerHTML = '<div class="empty-state-box">Belum ada pengguna lain.</div>';
        return;
      }
      adminManageScroll.innerHTML = uids.map(function (uid) {
        const u = all[uid];
        const isU = u.role === "admin";
        return `
          <div class="user-row" style="cursor:default;">
            <div class="user-avatar">${avatarHTML(u.name, u.photoURL)}</div>
            <div class="user-row-text">
              <div class="user-row-name">${escapeHTML(u.name || "Pengguna")}</div>
              <div class="user-row-sub">${isU ? "Admin" : "Pengguna biasa"}</div>
            </div>
            <div class="user-row-admin-actions">
              <button class="mini-danger-btn" data-toggle-admin="${uid}" data-current="${isU ? "1" : "0"}">${isU ? "Cabut Admin" : "Jadikan Admin"}</button>
            </div>
          </div>`;
      }).join("");
      adminManageScroll.querySelectorAll("[data-toggle-admin]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const uid = btn.getAttribute("data-toggle-admin");
          const current = btn.getAttribute("data-current") === "1";
          fbDb.ref("users/" + uid).update({ role: current ? "user" : "admin" }).then(function () {
            showToast(current ? "Admin dicabut" : "Berhasil jadi admin");
            renderAdminManageList();
          });
        });
      });
    });
  }

  function renderAdminReports() {
    if (!adminReportsScroll) return;
    adminReportsScroll.innerHTML = '<div class="empty-state-box">Memuat laporan...</div>';
    fbDb.ref("reports").once("value").then(function (snap) {
      const all = snap.val() || {};
      const keys = Object.keys(all).sort(function (a, b) { return (all[b].ts || 0) - (all[a].ts || 0); });
      if (keys.length === 0) {
        adminReportsScroll.innerHTML = '<div class="empty-state-box">Belum ada laporan masuk.</div>';
        return;
      }
      adminReportsScroll.innerHTML = keys.map(function (k) {
        const r = all[k];
        const t = r.ts ? formatTime(new Date(r.ts)) : "";
        return `
          <div class="report-row">
            <div class="report-row-top">
              <span class="report-row-name">${escapeHTML(r.name || "Pengguna")}</span>
              <span class="report-row-time">${t}</span>
            </div>
            <div class="report-row-text">${escapeHTML(r.text || "")}</div>
            <div class="report-row-actions">
              <button class="ghost-btn" data-reply-report="${k}" data-reply-uid="${r.uid || ""}" data-reply-name="${escapeHTML(r.name || "Pengguna")}" style="padding:6px 12px;font-size:11.5px;">Balas</button>
              <button class="mini-danger-btn" data-del-report="${k}">Hapus</button>
            </div>
          </div>`;
      }).join("");
      adminReportsScroll.querySelectorAll("[data-del-report]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          fbDb.ref("reports/" + btn.getAttribute("data-del-report")).remove().then(renderAdminReports);
        });
      });
      adminReportsScroll.querySelectorAll("[data-reply-report]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const uid = btn.getAttribute("data-reply-uid");
          const name = btn.getAttribute("data-reply-name");
          if (!uid) { showToast("Pengguna ini tidak bisa dibalas"); return; }
          adminPanelModal.classList.remove("active");
          const u = usersCache[uid] || {};
          openSocialChat("dm", uid, name || "Pengguna", u && presenceCache[uid] && presenceCache[uid].online ? "Online" : "Sedang tidak online", u.photoURL);
        });
      });
    });
  }

  // ==================================================================
  // INISIALISASI
  // ==================================================================
  function init() {
    refreshModelBadgeUI();
    loadConversations();
    activeId = conversations.length > 0 ? conversations[0].id : null;
    applyAccentColor(getAccentPref());
    renderAccentSwatches();
    renderSidebar();
    renderChat();
    updateSendButtonState();
    userInput.focus();
  }

  init();
  bindSocialEvents();
  bindAuthEvents();
  renderThemeGrid();
  initFirebaseSocial();

  // ===== Anti-copy / anti-inspect protection =====
  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
  });

  document.addEventListener('keydown', function (e) {
    var k = e.key ? e.key.toUpperCase() : '';
    var blockDevtools = e.key === 'F12' || (e.ctrlKey && e.shiftKey && ['I', 'J', 'C'].includes(k));
    var blockViewSource = e.ctrlKey && ['U', 'S'].includes(k);
    // Jangan block Ctrl+C/Ctrl+A kalau fokus di input/textarea, biar user masih bisa copy-paste prompt sendiri
    var isTyping = ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) ||
                    document.activeElement.isContentEditable;
    var blockCopy = e.ctrlKey && k === 'C' && !isTyping;

    if (blockDevtools || blockViewSource || blockCopy) {
      e.preventDefault();
    }
  });

  (function () {
    var devtoolsOpen = false;
    var threshold = 160;
    setInterval(function () {
      var widthDiff = window.outerWidth - window.innerWidth;
      var heightDiff = window.outerHeight - window.innerHeight;
      if (widthDiff > threshold || heightDiff > threshold) {
        if (!devtoolsOpen) {
          devtoolsOpen = true;
          console.clear();
        }
      } else {
        devtoolsOpen = false;
      }
    }, 1000);
  })();
  // ===== End anti-copy protection =====
