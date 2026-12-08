import { parseHinglishVoice } from './parser.js';
import { renderUpiQrToCanvas, buildUpiUri, buildWhatsAppReminderUrl } from './qr.js';

const STORAGE_KEY = 'bolkhata_entries_v1';
const SETTINGS_KEY = 'bolkhata_settings_v1';

const DEFAULT_SETTINGS = {
  shopName: 'Sharma Kirana Store',
  upiId: 'sharmakirana@upi',
  gstin: '10AABCS1429B1Z'
};

const SEED_ENTRIES = [
  {
    id: 'tx_seed_1',
    rawTranscript: 'Verma ji ko 1,200 rupaye ka rashan udhaar diya, kal shaam denge.',
    customer: 'Verma Ji',
    type: 'udhaar',
    amount: 1200,
    dueDate: 'Tomorrow, 6:00 PM',
    category: 'Grocery',
    gstRate: 5,
    confidence: 0.96,
    needsReview: false,
    source: 'voice',
    createdAt: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
    synced: true
  },
  {
    id: 'tx_seed_2',
    rawTranscript: 'Sharma ji ko 850 rupaye ka samaan udhaar diya, kal denge.',
    customer: 'Sharma Ji',
    type: 'udhaar',
    amount: 850,
    dueDate: 'Tomorrow',
    category: 'Grocery',
    gstRate: 5,
    confidence: 0.95,
    needsReview: false,
    source: 'voice',
    createdAt: new Date(Date.now() - 3600 * 1000 * 3).toISOString(),
    synced: true
  },
  {
    id: 'tx_seed_3',
    rawTranscript: 'Ramesh ne 500 jama kiye',
    customer: 'Ramesh',
    type: 'jama',
    amount: 500,
    dueDate: 'Settled',
    category: 'General',
    gstRate: 5,
    confidence: 0.92,
    needsReview: false,
    source: 'voice',
    createdAt: new Date(Date.now() - 3600 * 1000 * 2).toISOString(),
    synced: true
  },
  {
    id: 'tx_seed_4',
    rawTranscript: '[Supplier Bill OCR] Patna Wholesale Distributors - Inv #4821',
    customer: 'Patna Wholesale Distributors',
    type: 'bill',
    amount: 4500,
    dueDate: 'ITC Eligible',
    category: 'Grocery',
    gstRate: 12,
    confidence: 0.91,
    needsReview: false,
    source: 'ocr',
    createdAt: new Date(Date.now() - 3600 * 1000 * 24).toISOString(),
    synced: true
  },
  {
    id: 'tx_seed_5',
    rawTranscript: 'Noisy shop audio: ...420 rupaye hardware saman...',
    customer: 'Walk-in Customer',
    type: 'cash',
    amount: 420,
    dueDate: 'Settled',
    category: 'Hardware',
    gstRate: 18,
    confidence: 0.68,
    needsReview: true,
    source: 'voice',
    createdAt: new Date(Date.now() - 3600 * 1000 * 1).toISOString(),
    synced: true
  }
];

let entries = loadEntries();
let settings = loadSettings();
let simulatedOffline = !navigator.onLine;
let pendingDraft = null;
let activeQrCustomer = null;
let recognition = null;
let isListening = false;
let voiceReplyEnabled = true;

// DOM Elements
const shopTitleDisplay = document.getElementById('shopTitleDisplay');
const voiceReplyBtn = document.getElementById('voiceReplyBtn');
const offlineToggleBtn = document.getElementById('offlineToggleBtn');
const networkStatusText = document.getElementById('networkStatusText');
const queueBadge = document.getElementById('queueBadge');

const kpiUdhaar = document.getElementById('kpiUdhaar');
const kpiCollected = document.getElementById('kpiCollected');
const kpiItc = document.getElementById('kpiItc');

const micBtn = document.getElementById('micBtn');
const micStatus = document.getElementById('micStatus');
const voiceAnswerBox = document.getElementById('voiceAnswerBox');
const voiceAnswerText = document.getElementById('voiceAnswerText');
const voiceInput = document.getElementById('voiceInput');
const parseBtn = document.getElementById('parseBtn');
const billFileInput = document.getElementById('billFileInput');
const demoBillBtn = document.getElementById('demoBillBtn');

const confirmCard = document.getElementById('confirmCard');
const confirmTypeBadge = document.getElementById('confirmTypeBadge');
const confirmConfidence = document.getElementById('confirmConfidence');
const editCustomer = document.getElementById('editCustomer');
const editAmount = document.getElementById('editAmount');
const editType = document.getElementById('editType');
const editCategory = document.getElementById('editCategory');
const confirmDueMeta = document.getElementById('confirmDueMeta');
const cancelConfirmBtn = document.getElementById('cancelConfirmBtn');
const saveConfirmBtn = document.getElementById('saveConfirmBtn');

const recentList = document.getElementById('recentList');
const txCountPill = document.getElementById('txCountPill');
const customerList = document.getElementById('customerList');

const gstTotalSales = document.getElementById('gstTotalSales');
const gstOutputTax = document.getElementById('gstOutputTax');
const gstInputCredit = document.getElementById('gstInputCredit');
const gstNetPayable = document.getElementById('gstNetPayable');
const gstTableBody = document.getElementById('gstTableBody');
const reviewCountText = document.getElementById('reviewCountText');
const exportCsvBtn = document.getElementById('exportCsvBtn');

// Modals
const qrModal = document.getElementById('qrModal');
const closeQrModal = document.getElementById('closeQrModal');
const qrCustomerName = document.getElementById('qrCustomerName');
const qrCanvas = document.getElementById('qrCanvas');
const qrAmountText = document.getElementById('qrAmountText');
const qrUriText = document.getElementById('qrUriText');
const customerPhoneInput = document.getElementById('customerPhoneInput');
const whatsappShareLink = document.getElementById('whatsappShareLink');
const markPaidBtn = document.getElementById('markPaidBtn');

const settingsBtn = document.getElementById('settingsBtn');
const settingsModal = document.getElementById('settingsModal');
const closeSettingsModal = document.getElementById('closeSettingsModal');
const settingShopName = document.getElementById('settingShopName');
const settingUpiId = document.getElementById('settingUpiId');
const settingGstin = document.getElementById('settingGstin');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const resetDemoBtn = document.getElementById('resetDemoBtn');
const toastEl = document.getElementById('toast');

function loadEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* ignore */ }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_ENTRIES));
  return [...SEED_ENTRIES];
}

function saveEntries() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch (e) { /* ignore */ }
  return { ...DEFAULT_SETTINGS };
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add('hidden'), 2600);
}

function formatINR(num) {
  return '₹' + Math.round(Number(num || 0)).toLocaleString('en-IN');
}

function speakHinglish(text) {
  if (!voiceReplyEnabled || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const indianVoice = voices.find((v) => v.lang.includes('hi-IN') || v.lang.includes('en-IN'));
    if (indianVoice) utter.voice = indianVoice;
    utter.lang = indianVoice ? indianVoice.lang : 'en-IN';
    utter.rate = 1.0;
    window.speechSynthesis.speak(utter);
  } catch (e) { /* ignore TTS errors */ }
}

function showVoiceAnswer(text) {
  voiceAnswerText.textContent = text;
  voiceAnswerBox.classList.remove('hidden');
  speakHinglish(text);
}

function handleParsedVoice(transcript) {
  const parsed = parseHinglishVoice(transcript);
  if (parsed.isQuery) {
    confirmCard.classList.add('hidden');
    const balances = getCustomerBalances();
    if (parsed.customer) {
      const match = balances.find((c) => c.name.toLowerCase().includes(parsed.customer.toLowerCase()));
      if (match && match.balance > 0) {
        showVoiceAnswer(`${match.name} ka ${Math.round(match.balance)} rupaye udhaar baaki hai.`);
      } else if (match) {
        showVoiceAnswer(`${match.name} ka koi udhaar baaki nahi hai, hisaab clear hai.`);
      } else {
        showVoiceAnswer(`${parsed.customer} ke naam par abhi koi udhaar nahi hai.`);
      }
    } else {
      const total = balances.reduce((s, c) => s + Math.max(0, c.balance), 0);
      showVoiceAnswer(`Kul ${Math.round(total)} rupaye ka udhaar baaki hai.`);
    }
    return;
  }

  voiceAnswerBox.classList.add('hidden');
  openConfirmCard(parsed);
  if (parsed.amount > 0) {
    const verb = parsed.type === 'jama' ? 'jama' : parsed.type === 'cash' ? 'cash bikri' : 'udhaar';
    speakHinglish(`${parsed.customer}, ${Math.round(parsed.amount)} rupaye ${verb}. Save karne ke liye tap karein.`);
  }
}

voiceReplyBtn.addEventListener('click', () => {
  voiceReplyEnabled = !voiceReplyEnabled;
  voiceReplyBtn.classList.toggle('online', voiceReplyEnabled);
  voiceReplyBtn.classList.toggle('offline', !voiceReplyEnabled);
  voiceReplyBtn.querySelector('span').textContent = voiceReplyEnabled ? '🔊 Voice Reply' : '🔇 Muted';
  if (!voiceReplyEnabled && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  showToast(voiceReplyEnabled ? 'BolKhata voice reply ON' : 'Voice reply muted');
});

// Tabs
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    });
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    btn.setAttribute('aria-selected', 'true');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
  });
});

// Offline Queue Simulation & Sync
function updateNetworkUI() {
  const unsyncedCount = entries.filter((e) => !e.synced).length;
  if (simulatedOffline) {
    offlineToggleBtn.classList.remove('online');
    offlineToggleBtn.classList.add('offline');
    networkStatusText.textContent = 'Offline Queue';
  } else {
    offlineToggleBtn.classList.remove('offline');
    offlineToggleBtn.classList.add('online');
    networkStatusText.textContent = 'Online';
  }
  if (unsyncedCount > 0) {
    queueBadge.textContent = unsyncedCount;
    queueBadge.classList.remove('hidden');
  } else {
    queueBadge.classList.add('hidden');
  }
}

offlineToggleBtn.addEventListener('click', () => {
  simulatedOffline = !simulatedOffline;
  if (!simulatedOffline) {
    const pending = entries.filter((e) => !e.synced).length;
    entries = entries.map((e) => ({ ...e, synced: true }));
    saveEntries();
    if (pending > 0) showToast(`4G restored — ${pending} queued entries synced!`);
    else showToast('Online mode active');
  } else {
    showToast('Offline mode simulated — entries will queue locally');
  }
  renderAll();
});

window.addEventListener('online', () => {
  simulatedOffline = false;
  entries = entries.map((e) => ({ ...e, synced: true }));
  saveEntries();
  renderAll();
});

window.addEventListener('offline', () => {
  simulatedOffline = true;
  renderAll();
});

// Web Speech API (Hinglish Voice Capture)
function setupSpeechRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const rec = new SR();
  rec.lang = 'en-IN';
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  rec.onstart = () => {
    isListening = true;
    micBtn.classList.add('listening');
    micStatus.textContent = 'Listening... Speak in Hinglish';
  };

  rec.onresult = (event) => {
    let transcript = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    voiceInput.value = transcript;
    if (event.results[event.results.length - 1].isFinal) {
      handleParsedVoice(transcript);
    }
  };

  rec.onerror = () => {
    isListening = false;
    micBtn.classList.remove('listening');
    micStatus.textContent = 'Mic unavailable — try Demo Chips or Type';
  };

  rec.onend = () => {
    isListening = false;
    micBtn.classList.remove('listening');
    micStatus.textContent = 'Tap Mic & Speak in Hinglish';
  };

  return rec;
}

micBtn.addEventListener('click', () => {
  if (!recognition) recognition = setupSpeechRecognition();
  if (!recognition) {
    showToast('Browser Speech API not available — tap a Demo Chip below!');
    return;
  }
  if (isListening) {
    recognition.stop();
  } else {
    try {
      recognition.start();
    } catch (e) {
      showToast('Tap a Demo Chip or type Hinglish below');
    }
  }
});

// Demo Hinglish Chips
document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const phrase = chip.dataset.phrase;
    voiceInput.value = phrase;
    handleParsedVoice(phrase);
  });
});

function triggerStructure() {
  const txt = voiceInput.value.trim();
  if (!txt) {
    showToast('Speak or enter a Hinglish phrase first');
    return;
  }
  handleParsedVoice(txt);
}

parseBtn.addEventListener('click', triggerStructure);
voiceInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    triggerStructure();
  }
});

// Supplier Bill OCR
function handleSupplierBill(fileName) {
  const billDraft = {
    id: 'tx_bill_' + Date.now(),
    rawTranscript: `[Supplier Bill OCR] ${fileName}`,
    customer: fileName.toLowerCase().includes('med') ? 'Bihar Pharma Agencies' : 'Mahavir Kirana Wholesale',
    type: 'bill',
    amount: 3250,
    dueDate: 'ITC Eligible',
    category: fileName.toLowerCase().includes('med') ? 'Medical' : 'Grocery',
    gstRate: fileName.toLowerCase().includes('med') ? 12 : 5,
    confidence: 0.88,
    needsReview: false,
    source: 'ocr',
    createdAt: new Date().toISOString(),
    synced: !simulatedOffline
  };
  openConfirmCard(billDraft);
  showToast('Bill OCR extracted — verify & tap Save!');
}

billFileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) handleSupplierBill(file.name);
  billFileInput.value = '';
});

demoBillBtn.addEventListener('click', () => {
  handleSupplierBill('Wholesale_Rashan_Bill_Inv109.jpg');
});

// 1-Tap Visual Confirmation Card
function openConfirmCard(draft) {
  pendingDraft = draft;
  confirmCard.classList.remove('hidden');
  confirmTypeBadge.textContent = draft.type.toUpperCase();
  confirmTypeBadge.className = 'badge ' + draft.type;
  confirmConfidence.textContent = `${Math.round(draft.confidence * 100)}% Match` + (draft.needsReview ? ' (CA Review)' : '');

  editCustomer.value = draft.customer;
  editAmount.value = draft.amount || '';
  if (draft.type === 'bill') {
    if (![...editType.options].some((o) => o.value === 'bill')) {
      const opt = document.createElement('option');
      opt.value = 'bill';
      opt.textContent = 'Supplier Bill (ITC)';
      editType.appendChild(opt);
    }
    editType.value = 'bill';
  } else {
    editType.value = draft.type;
  }
  editCategory.value = `${draft.category}|${draft.gstRate}`;
  confirmDueMeta.textContent = `Due / Status: ${draft.dueDate} • Source: ${draft.source.toUpperCase()}`;
}

cancelConfirmBtn.addEventListener('click', () => {
  pendingDraft = null;
  confirmCard.classList.add('hidden');
});

saveConfirmBtn.addEventListener('click', () => {
  if (!pendingDraft) return;
  const amt = parseFloat(editAmount.value);
  if (!amt || amt <= 0) {
    showToast('Please enter a valid amount');
    return;
  }
  const [cat, gst] = editCategory.value.split('|');
  const saved = {
    ...pendingDraft,
    customer: editCustomer.value.trim() || 'Walk-in Customer',
    amount: amt,
    type: editType.value,
    category: cat,
    gstRate: Number(gst),
    synced: !simulatedOffline,
    needsReview: pendingDraft.confidence < 0.80 || editCustomer.value.trim() === 'Walk-in Customer'
  };
  entries.unshift(saved);
  saveEntries();
  pendingDraft = null;
  voiceInput.value = '';
  confirmCard.classList.add('hidden');
  showToast(simulatedOffline ? 'Saved to Offline Queue!' : 'Entry saved to Khata!');
  speakHinglish(`${saved.customer} ki entry save ho gayi.`);
  renderAll();
});

// Customer Udhaar Aggregation
function getCustomerBalances() {
  const map = new Map();
  for (const tx of entries) {
    if (tx.type !== 'udhaar' && tx.type !== 'jama') continue;
    const key = tx.customer.trim();
    if (!map.has(key)) {
      map.set(key, { name: key, balance: 0, lastDue: tx.dueDate, lastTx: tx.createdAt });
    }
    const rec = map.get(key);
    if (tx.type === 'udhaar') rec.balance += tx.amount;
    if (tx.type === 'jama') rec.balance -= tx.amount;
    if (new Date(tx.createdAt) > new Date(rec.lastTx)) {
      rec.lastTx = tx.createdAt;
      if (tx.dueDate) rec.lastDue = tx.dueDate;
    }
  }
  return Array.from(map.values()).sort((a, b) => b.balance - a.balance);
}

// UPI QR & WhatsApp Modal
function openQrModal(customerName, amount) {
  activeQrCustomer = { name: customerName, amount };
  qrCustomerName.textContent = customerName;
  qrAmountText.textContent = formatINR(amount);

  const upiUri = buildUpiUri({
    upiId: settings.upiId,
    shopName: settings.shopName,
    amount,
    note: `BolKhata Udhaar - ${customerName}`
  });
  qrUriText.textContent = upiUri;
  renderUpiQrToCanvas(qrCanvas, upiUri, 210);

  const updateWaLink = () => {
    whatsappShareLink.href = buildWhatsAppReminderUrl({
      customer: customerName,
      amount,
      shopName: settings.shopName,
      upiUri,
      phone: customerPhoneInput.value
    });
  };
  updateWaLink();
  customerPhoneInput.oninput = updateWaLink;
  qrModal.classList.remove('hidden');
}

closeQrModal.addEventListener('click', () => qrModal.classList.add('hidden'));

markPaidBtn.addEventListener('click', () => {
  if (!activeQrCustomer) return;
  entries.unshift({
    id: 'tx_paid_' + Date.now(),
    rawTranscript: `${activeQrCustomer.name} ne ${activeQrCustomer.amount} jama kiye (UPI Recovery)`,
    customer: activeQrCustomer.name,
    type: 'jama',
    amount: activeQrCustomer.amount,
    dueDate: 'Settled',
    category: 'General',
    gstRate: 5,
    confidence: 1.0,
    needsReview: false,
    source: 'upi',
    createdAt: new Date().toISOString(),
    synced: !simulatedOffline
  });
  saveEntries();
  qrModal.classList.add('hidden');
  showToast(`${activeQrCustomer.name} marked as Paid!`);
  renderAll();
});

// CA-Ready GST CSV Export
exportCsvBtn.addEventListener('click', () => {
  const headers = [
    'Date',
    'Entry_ID',
    'Party_Name',
    'Transaction_Type',
    'Category',
    'Taxable_Amount_INR',
    'GST_Rate_%',
    'GST_Amount_INR',
    'ITC_Eligible_INR',
    'Confidence_%',
    'CA_Review_Flag',
    'Raw_Transcript_or_Source'
  ];

  const rows = entries.map((tx) => {
    const gstAmt = (tx.amount * (tx.gstRate || 0)) / 100;
    const itcAmt = tx.type === 'bill' ? gstAmt : 0;
    const flag = tx.needsReview ? 'YELLOW_FLAG_REVIEW' : 'OK';
    return [
      new Date(tx.createdAt).toLocaleDateString('en-IN'),
      tx.id,
      `"${tx.customer.replace(/"/g, '""')}"`,
      tx.type.toUpperCase(),
      tx.category,
      tx.amount.toFixed(2),
      tx.gstRate,
      gstAmt.toFixed(2),
      itcAmt.toFixed(2),
      Math.round((tx.confidence || 0.9) * 100),
      flag,
      `"${(tx.rawTranscript || '').replace(/"/g, '""')}"`
    ].join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `BolKhata_CA_GST_Export_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('CA-Ready GST Excel (CSV) downloaded!');
});

// Settings Modal
settingsBtn.addEventListener('click', () => {
  settingShopName.value = settings.shopName;
  settingUpiId.value = settings.upiId;
  settingGstin.value = settings.gstin;
  settingsModal.classList.remove('hidden');
});

closeSettingsModal.addEventListener('click', () => settingsModal.classList.add('hidden'));

saveSettingsBtn.addEventListener('click', () => {
  settings = {
    shopName: settingShopName.value.trim() || DEFAULT_SETTINGS.shopName,
    upiId: settingUpiId.value.trim() || DEFAULT_SETTINGS.upiId,
    gstin: settingGstin.value.trim() || DEFAULT_SETTINGS.gstin
  };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  settingsModal.classList.add('hidden');
  showToast('Shop & UPI settings saved!');
  renderAll();
});

resetDemoBtn.addEventListener('click', () => {
  entries = [...SEED_ENTRIES];
  saveEntries();
  settingsModal.classList.add('hidden');
  showToast('Demo data restored');
  renderAll();
});

// Render Functions
function renderAll() {
  shopTitleDisplay.textContent = settings.shopName;
  updateNetworkUI();

  // KPIs & GST Math
  const balances = getCustomerBalances();
  const totalPendingUdhaar = balances.reduce((s, c) => s + Math.max(0, c.balance), 0);

  let collectedAndCash = 0;
  let totalSales = 0;
  let outputGst = 0;
  let inputItc = 0;
  let flaggedCount = 0;

  for (const tx of entries) {
    if (tx.needsReview) flaggedCount++;
    const tax = (tx.amount * (tx.gstRate || 0)) / 100;
    if (tx.type === 'jama' || tx.type === 'cash') collectedAndCash += tx.amount;
    if (tx.type === 'udhaar' || tx.type === 'cash') {
      totalSales += tx.amount;
      outputGst += tax;
    }
    if (tx.type === 'bill') {
      inputItc += tax;
    }
  }

  kpiUdhaar.textContent = formatINR(totalPendingUdhaar);
  kpiCollected.textContent = formatINR(collectedAndCash);
  kpiItc.textContent = formatINR(inputItc);

  gstTotalSales.textContent = formatINR(totalSales);
  gstOutputTax.textContent = formatINR(outputGst);
  gstInputCredit.textContent = formatINR(inputItc);
  gstNetPayable.textContent = formatINR(Math.max(0, outputGst - inputItc));
  reviewCountText.textContent = `${flaggedCount} flagged for CA`;

  // Recent List
  txCountPill.textContent = `${entries.length} entries`;
  recentList.innerHTML = entries
    .slice(0, 15)
    .map((tx) => {
      const timeStr = new Date(tx.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
      const syncTag = tx.synced ? '' : ' • Queued Offline';
      const flagTag = tx.needsReview ? ' • Yellow Flag (Review)' : '';
      return `
        <div class="entry-card ${tx.needsReview ? 'flagged' : ''}">
          <div class="entry-left">
            <div class="entry-title">${tx.customer}</div>
            <div class="entry-sub">${tx.category} (${tx.gstRate}% GST) • ${timeStr}${syncTag}${flagTag}</div>
          </div>
          <div class="entry-right">
            <span class="entry-amount">${formatINR(tx.amount)}</span>
            <span class="badge ${tx.type}">${tx.type}</span>
          </div>
        </div>
      `;
    })
    .join('');

  // Customer Udhaar List
  const pendingCustomers = balances.filter((c) => c.balance > 0);
  if (pendingCustomers.length === 0) {
    customerList.innerHTML = `<div class="entry-card"><span class="muted-text">All udhaar settled! No pending balances.</span></div>`;
  } else {
    customerList.innerHTML = pendingCustomers
      .map(
        (c) => `
        <div class="customer-card">
          <div>
            <div class="entry-title">${c.name}</div>
            <div class="entry-sub">Due: ${c.lastDue || 'Pending'}</div>
          </div>
          <div class="customer-actions">
            <strong class="entry-amount text-amber">${formatINR(c.balance)}</strong>
            <button type="button" class="btn-emerald recover-btn" data-name="${c.name}" data-amount="${c.balance}">
              UPI QR + WhatsApp
            </button>
          </div>
        </div>
      `
      )
      .join('');

    customerList.querySelectorAll('.recover-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openQrModal(btn.dataset.name, Number(btn.dataset.amount));
      });
    });
  }

  // GST Table
  gstTableBody.innerHTML = entries
    .map((tx) => {
      const tax = (tx.amount * (tx.gstRate || 0)) / 100;
      return `
        <tr class="${tx.needsReview ? 'flagged-row' : ''}">
          <td>${new Date(tx.createdAt).toLocaleDateString('en-IN')}</td>
          <td>${tx.customer}</td>
          <td>${tx.type.toUpperCase()}</td>
          <td>${formatINR(tx.amount)}</td>
          <td>${tx.gstRate}%</td>
          <td>${formatINR(tax)}</td>
          <td>${tx.needsReview ? 'Review' : 'Verified'}</td>
        </tr>
      `;
    })
    .join('');
}

// Register Service Worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

renderAll();
