/**
 * BolKhata On-Device Hinglish NLP & JSON Structuring Engine
 * Parses natural spoken Hinglish phrases into structured ledger entries
 * at zero API cost, with confidence scoring for CA review.
 */

const CATEGORY_KEYWORDS = [
  {
    category: 'Grocery',
    gstRate: 5,
    words: ['rashan', 'ration', 'samaan', 'kirana', 'atta', 'chawal', 'dal', 'chini', 'tel', 'masala', 'chai', 'sabzi', 'grocery', 'biscuit', 'namkeen']
  },
  {
    category: 'Medical',
    gstRate: 12,
    words: ['dawai', 'dawa', 'medicine', 'tablet', 'syrup', 'medical', 'pharma', 'goli', 'injection', 'bandage']
  },
  {
    category: 'Hardware',
    gstRate: 18,
    words: ['hardware', 'paint', 'pipe', 'wire', 'bulb', 'switch', 'cement', 'keel', 'hammer', 'tool', 'lock', 'tala', 'plumbing']
  },
  {
    category: 'Dairy & Snacks',
    gstRate: 5,
    words: ['doodh', 'milk', 'paneer', 'dahi', 'bread', 'butter', 'cold drink', 'coke', 'pepsi', 'chips', 'chocolate']
  }
];

const NUMBER_WORDS = {
  ek: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10,
  gyarah: 11, barah: 12, pandrah: 15, bees: 20, pachees: 25, tees: 30, chalis: 40, pachas: 50,
  saath: 60, sattar: 70, assi: 80, nabbe: 90, sau: 100, hazaar: 1000, hajar: 1000,
  dedh: 150, dhai: 250, adhai: 250
};

function extractAmount(text) {
  // First try numeric patterns like "1,200", "850", "₹500"
  const numMatch = text.match(/(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)/i);
  if (numMatch) {
    return parseFloat(numMatch[1].replace(/,/g, ''));
  }

  // Fallback: simple Hinglish number word parser
  const tokens = text.toLowerCase().split(/\s+/);
  let total = 0;
  let current = 0;
  for (const t of tokens) {
    const val = NUMBER_WORDS[t];
    if (!val) continue;
    if (val === 100 || val === 1000) {
      current = (current || 1) * val;
      total += current;
      current = 0;
    } else if (val >= 100) {
      total += val;
    } else {
      current += val;
    }
  }
  total += current;
  return total > 0 ? total : null;
}

function extractType(lower) {
  const jamaWords = ['jama', 'diye', 'diya hai', 'mila', 'mile', 'wapas', 'vasool', 'paid', 'received', 'aaye', 'bheja', 'upi kiya', 'gpay', 'phonepe', 'paytm'];
  const udhaarWords = ['udhaar', 'udhar', 'baki', 'baaki', 'likh', 'likhna', 'likh lena', 'credit', 'kal denge', 'baad me', 'baad mein', 'dena hai', 'khata'];
  const cashWords = ['cash', 'nagad', 'bikri', 'becha', 'bechi', 'sale'];

  // Special disambiguation: "ne <amt> jama kiye" vs "ko <amt> udhaar diya"
  if (/\bjama\b|\bpaid\b|\bwapas\b|\bvasool\b|\breceived\b|\bupi\b/.test(lower)) {
    return 'jama';
  }
  for (const w of udhaarWords) {
    if (lower.includes(w)) return 'udhaar';
  }
  for (const w of jamaWords) {
    if (lower.includes(w)) return 'jama';
  }
  for (const w of cashWords) {
    if (lower.includes(w)) return 'cash';
  }
  // Default for "ko X diya" is udhaar
  if (/\bko\b.*\bdiya\b/.test(lower)) return 'udhaar';
  if (/\bne\b.*\b(diya|diye)\b/.test(lower)) return 'jama';
  return 'udhaar';
}

function extractDueDate(lower) {
  if (lower.includes('kal shaam') || lower.includes('kal sham')) return 'Tomorrow, 6:00 PM';
  if (lower.includes('kal subah')) return 'Tomorrow, 10:00 AM';
  if (/\bkal\b/.test(lower)) return 'Tomorrow';
  if (/\bparso\b/.test(lower)) return 'Day After Tomorrow';
  if (lower.includes('agle hafte') || lower.includes('next week')) return 'Next Week';
  if (lower.includes('mahine ke end') || lower.includes('month end')) return 'Month End';
  if (/\baaj\b/.test(lower)) return 'Today';
  return null;
}

function extractCategoryAndGst(lower) {
  for (const entry of CATEGORY_KEYWORDS) {
    for (const word of entry.words) {
      if (lower.includes(word)) {
        return { category: entry.category, gstRate: entry.gstRate };
      }
    }
  }
  return { category: 'General', gstRate: 5 };
}

function extractCustomer(rawText) {
  // Pattern 1: "<Name> ji ko/ne/se" or "<Name> ko/ne/se"
  const p1 = rawText.match(/^([A-Za-z]+(?:\s+(?:ji|bhai|sir|madam|devi|lal|kumar|sharma|verma|gupta|singh|patel|yadav))?)\s+(?:ko|ne|se|ka|ki)\b/i);
  if (p1 && p1[1]) {
    return toTitleCase(p1[1].trim());
  }

  // Pattern 2: "ko/par <Name>" at end
  const p2 = rawText.match(/\b(?:ko|par|pe|from|to)\s+([A-Z][a-z]+(?:\s+(?:ji|bhai|sir))?)/i);
  if (p2 && p2[1]) {
    const candidate = p2[1].trim();
    const stopWords = ['kal', 'aaj', 'parso', 'rupaye', 'rs', 'udhaar', 'jama', 'cash', 'samaan', 'rashan'];
    if (!stopWords.includes(candidate.toLowerCase())) {
      return toTitleCase(candidate);
    }
  }

  // Pattern 3: After amount + type, e.g. "500 jama Mohan"
  const p3 = rawText.match(/\b(?:jama|udhaar|udhar|cash)\s+([A-Za-z]+(?:\s+ji)?)$/i);
  if (p3 && p3[1]) {
    const candidate = p3[1].trim();
    const stopWords = ['kiye', 'kiya', 'diya', 'diye', 'mila', 'hai', 'denge', 'lena'];
    if (!stopWords.includes(candidate.toLowerCase())) {
      return toTitleCase(candidate);
    }
  }

  return 'Walk-in Customer';
}

function toTitleCase(str) {
  return str
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function parseHinglishVoice(transcript) {
  const raw = (transcript || '').trim();
  const lower = raw.toLowerCase();

  // Detect if user is asking for udhaar balance (e.g. "Sharma ji ka kitna udhaar hai?")
  const isQuestion = /\b(kitna|kitne|hisaab|hisab|batao|bata|status|check|total)\b|\?/.test(lower)
    && !/\b(diya|diye|jama|becha|bechi|liye)\b/.test(lower);

  if (isQuestion) {
    const customer = extractCustomer(raw);
    return {
      isQuery: true,
      rawTranscript: raw,
      customer: customer === 'Walk-in Customer' ? null : customer
    };
  }

  const amount = extractAmount(raw);
  const type = extractType(lower);
  const customer = extractCustomer(raw);
  const dueDate = type === 'udhaar' ? (extractDueDate(lower) || 'In 3 Days') : 'Settled';
  const { category, gstRate } = extractCategoryAndGst(lower);

  // Confidence scoring
  let confidence = 0.55;
  if (amount !== null && amount > 0) confidence += 0.25;
  if (customer !== 'Walk-in Customer') confidence += 0.12;
  if (category !== 'General') confidence += 0.05;
  if (raw.split(/\s+/).length >= 3) confidence += 0.03;
  confidence = Math.min(0.99, Number(confidence.toFixed(2)));

  const needsReview = !amount || customer === 'Walk-in Customer' || confidence < 0.80;

  return {
    id: 'tx_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    rawTranscript: raw,
    customer,
    type, // 'udhaar' | 'jama' | 'cash'
    amount: amount || 0,
    dueDate,
    category,
    gstRate,
    confidence,
    needsReview,
    source: 'voice',
    createdAt: new Date().toISOString(),
    synced: navigator.onLine
  };
}
