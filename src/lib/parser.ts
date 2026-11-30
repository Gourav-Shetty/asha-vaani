export type RecordSource =
  | "speech-recognition"
  | "demo"
  | "gemini"
  | "unclear"
  | "manual";

export type DraftSource = "speech-recognition" | "demo" | "gemini";

export interface VisitEntry {
  member_name: string;
  event_type: string;
  dose: string;
  follow_up_date: string;
}

export interface VisitRecordItem {
  id: string;
  visitId: string;
  date: string;
  household: string;
  member_name: string;
  event_type: string;
  dose: string;
  follow_up_date: string;
  needs_review: boolean;
  children_count?: number;
  transcription: string;
  rawTranscription?: string;
  source: RecordSource;
  createdAt: string;
}

export interface VisitDraft {
  visitId: string;
  date: string;
  household: string;
  member_name: string;
  children_count: number;
  entries: Array<{
    member_name: string;
    event_type: string;
    dose: string;
    follow_up_date: string;
  }>;
  follow_up_date: string;
  transcription: string;
  rawTranscription?: string;
  source: DraftSource;
}

export type ParseVisitResult =
  | { status: "ok"; draft: VisitDraft }
  | { status: "unclear"; reason: string };

export interface PatchFieldResult {
  state: VisitDraft;
  changedFields: string[];
  matched: boolean;
}

export interface ParseVisitOptions {
  source?: DraftSource;
  date?: string;
  visitId?: string;
  englishTranslation?: string;
}

export interface BilingualSpeech {
  kn: string;
  en: string;
}

export const DEMO_VISIT_TRANSCRIPT =
  "ವಾರ್ಡ್ 4, ಅನಿತಾ ಅವರ ಮನೆಯಲ್ಲಿ ಇಬ್ಬರು ಮಕ್ಕಳು, ಚಿಕ್ಕವಳಿಗೆ ಪೋಲಿಯೋ ಹನಿ ಕೊಟ್ಟೆ ಮತ್ತು ಅನಿತಾ ಅವರಿಗೆ ಕಬ್ಬಿಣಾಂಶ ಮಾತ್ರೆ ಕೊಟ್ಟೆ, ನಾಳೆ ಭೇಟಿ.";

export const KANNADA_NUMBER_WORDS: Record<number, string> = {
  1: "ondu",
  2: "eradu",
  3: "moovaru",
  4: "naalku",
  5: "aidu",
  6: "aaru",
  7: "eelu",
  8: "entu",
  9: "ombattu",
  10: "hattu",
};

const KANNADA_SCRIPT_NUMBERS: Record<number, string> = {
  1: "ಒಂದು",
  2: "ಎರಡು",
  3: "ಮೂರು",
  4: "ನಾಲ್ಕು",
  5: "ಐದು",
  6: "ಆರು",
  7: "ಏಳು",
  8: "ಎಂಟು",
  9: "ಒಂಬತ್ತು",
  10: "ಹತ್ತು",
};

const CSV_HEADER =
  "date,household,member_name,event_type,dose,follow_up_date,needs_review";

interface NumberToken {
  pattern: RegExp;
  value: number;
  isPersonCount?: boolean;
}

const NUMBER_TOKENS: NumberToken[] = [
  { pattern: /\b(?:ondu|obbaru|obbale|one|single|1)\b|ಒಂದು|ಒಬ್ಬರು/gi, value: 1, isPersonCount: false },
  { pattern: /\b(?:ibbaru|2)\b|ಇಬ್ಬರು/gi, value: 2, isPersonCount: true },
  { pattern: /\b(?:eradu|erad|two|couple)\b|ಎರಡು/gi, value: 2, isPersonCount: false },
  { pattern: /\b(?:moovaru|3)\b|ಮೂವರು/gi, value: 3, isPersonCount: true },
  { pattern: /\b(?:mooru|muru|three)\b|ಮೂರು/gi, value: 3, isPersonCount: false },
  { pattern: /\b(?:nalvaru)\b|ನಾಲ್ವರು/gi, value: 4, isPersonCount: true },
  { pattern: /\b(?:naalku|naalakku|nalku|four|4)\b|ನಾಲ್ಕು/gi, value: 4, isPersonCount: false },
  { pattern: /\b(?:aivaru)\b|ಐವರು/gi, value: 5, isPersonCount: true },
  { pattern: /\b(?:aidu|aydu|five|5)\b|ಐದು/gi, value: 5, isPersonCount: false },
  { pattern: /\b(?:aaru|aru|six|6)\b|ಆರು/gi, value: 6, isPersonCount: false },
  { pattern: /\b(?:eelu|elu|yelu|seven|7)\b|ಏಳು/gi, value: 7, isPersonCount: false },
  { pattern: /\b(?:entu|yentu|eight|8)\b|ಎಂಟು/gi, value: 8, isPersonCount: false },
  { pattern: /\b(?:ombattu|nine|9)\b|ಒಂಬತ್ತು/gi, value: 9, isPersonCount: false },
  { pattern: /\b(?:hattu|ten|10)\b|ಹತ್ತು/gi, value: 10, isPersonCount: false },
];

const NUMBER_VALUE_MAP: Record<string, number> = {
  "1": 1,
  "1st": 1,
  "1ನೇ": 1,
  "1ನೆ": 1,
  first: 1,
  ondu: 1,
  obbaru: 1,
  obbale: 1,
  one: 1,
  single: 1,
  "ಒಂದು": 1,
  "ಒಬ್ಬರು": 1,
  "ಒಂದನೇ": 1,
  "ಒಂದನೆ": 1,
  "2": 2,
  "2nd": 2,
  "2ನೇ": 2,
  "2ನೆ": 2,
  second: 2,
  ibbaru: 2,
  eradu: 2,
  erad: 2,
  two: 2,
  couple: 2,
  "ಇಬ್ಬರು": 2,
  "ಎರಡು": 2,
  "ಎರಡನೇ": 2,
  "ಎರಡನೆ": 2,
  "3": 3,
  "3rd": 3,
  "3ನೇ": 3,
  "3ನೆ": 3,
  third: 3,
  moovaru: 3,
  mooru: 3,
  muru: 3,
  three: 3,
  "ಮೂವರು": 3,
  "ಮೂರು": 3,
  "ಮೂರನೇ": 3,
  "ಮೂರನೆ": 3,
  "4": 4,
  "4th": 4,
  "4ನೇ": 4,
  "4ನೆ": 4,
  fourth: 4,
  naalku: 4,
  naalakku: 4,
  nalku: 4,
  nalvaru: 4,
  four: 4,
  "ನಾಲ್ಕು": 4,
  "ನಾಲ್ವರು": 4,
  "ನಾಲ್ಕನೇ": 4,
  "ನಾಲ್ಕನೆ": 4,
  "5": 5,
  "5th": 5,
  "5ನೇ": 5,
  "5ನೆ": 5,
  fifth: 5,
  aidu: 5,
  aydu: 5,
  aivaru: 5,
  five: 5,
  "ಐದು": 5,
  "ಐವರು": 5,
  "ಐದನೇ": 5,
  "ಐದನೆ": 5,
  "6": 6,
  "6th": 6,
  "6ನೇ": 6,
  "6ನೆ": 6,
  sixth: 6,
  aaru: 6,
  aru: 6,
  six: 6,
  "ಆರು": 6,
  "ಆರನೇ": 6,
  "ಆರನೆ": 6,
  "7": 7,
  "7th": 7,
  "7ನೇ": 7,
  "7ನೆ": 7,
  seventh: 7,
  eelu: 7,
  elu: 7,
  yelu: 7,
  seven: 7,
  "ಏಳು": 7,
  "ಏಳನೇ": 7,
  "ಏಳನೆ": 7,
  "8": 8,
  "8th": 8,
  "8ನೇ": 8,
  "8ನೆ": 8,
  eighth: 8,
  entu: 8,
  yentu: 8,
  eight: 8,
  "ಎಂಟು": 8,
  "ಎಂಟನೇ": 8,
  "ಎಂಟನೆ": 8,
  "9": 9,
  "9th": 9,
  "9ನೇ": 9,
  "9ನೆ": 9,
  ninth: 9,
  ombattu: 9,
  nine: 9,
  "ಒಂಬತ್ತು": 9,
  "ಒಂಬತ್ತನೇ": 9,
  "ಒಂಬತ್ತನೆ": 9,
  "10": 10,
  "10th": 10,
  "10ನೇ": 10,
  "10ನೆ": 10,
  tenth: 10,
  hattu: 10,
  ten: 10,
  "ಹತ್ತು": 10,
  "ಹತ್ತನೇ": 10,
  "ಹತ್ತನೆ": 10,
};

interface TreatmentRule {
  id: string;
  event_type: string;
  dose: string;
  defaultRecipient: "child" | "adult" | "context";
  patterns: RegExp[];
  isGenericVaccine?: boolean;
}

const TREATMENT_RULES: TreatmentRule[] = [
  {
    id: "polio",
    event_type: "Immunization",
    dose: "Polio Drop",
    defaultRecipient: "child",
    patterns: [/\bpolio(?:\s+drops?)?\b/i, /\bopv\b/i, /ಪೋಲಿಯೋ(?:\s+ಹನಿ)?/],
  },
  {
    id: "iron",
    event_type: "Supplement",
    dose: "Iron Tablets (IFA)",
    defaultRecipient: "adult",
    patterns: [
      /\biron(?:\s*(?:and\s*folic|folic|tablets?|tabs?|pills?|supplements?|syrup))?\b/i,
      /\bifa(?:\s*tablets?)?\b/i,
      /\bfolic\s*acid\b/i,
      /ರಕ್ತಹೀನತೆ\s*ಮಾತ್ರೆ/,
      /ಕಬ್ಬಿಣಾಂಶ\s*ಮಾತ್ರೆ/,
      /ಐರನ್/,
    ],
  },
  {
    id: "bcg",
    event_type: "Immunization",
    dose: "BCG Vaccine",
    defaultRecipient: "child",
    patterns: [/\bbcg(?:\s+vaccine)?\b/i, /ಬಿಸಿಜಿ/],
  },
  {
    id: "ors",
    event_type: "Treatment",
    dose: "ORS",
    defaultRecipient: "context",
    patterns: [/\bors(?:\s+packets?)?\b/i, /\boral\s+rehydration\b/i, /[ಓಒ]\s*ಆರ್\u200C?\s*ಎಸ್|ಜೀವಜಲ/],
  },
  {
    id: "anc",
    event_type: "ANC Checkup",
    dose: "ANC Checkup",
    defaultRecipient: "adult",
    patterns: [
      /\banc(?:\s+checkup)?\b/i,
      /\bantenatal(?:\s+checkup)?\b/i,
      /\bgarbhini\b/i,
      /ಗರ್ಭಿಣಿ(?:\s+ತಪಾಸಣೆ)?/,
      /ಪ್ರಸವಪೂರ್ವ/,
    ],
  },
  {
    id: "vitamin_a",
    event_type: "Supplement",
    dose: "Vitamin A",
    defaultRecipient: "child",
    patterns: [/\bvit(?:amin)?\s*-?\s*a\b/i, /ವಿಟಮಿನ್\s*ಎ/],
  },
  {
    id: "pentavalent",
    event_type: "Immunization",
    dose: "Pentavalent",
    defaultRecipient: "child",
    patterns: [/\bpentavalent\b/i, /\bpenta\b/i, /ಪೆಂಟಾವೇಲೆಂಟ್/],
  },
  {
    id: "measles",
    event_type: "Immunization",
    dose: "Measles / MR",
    defaultRecipient: "child",
    patterns: [/\bmeasles\b/i, /\bmr\s+vaccine\b/i, /ದಡಾರ/],
  },
  {
    id: "dpt",
    event_type: "Immunization",
    dose: "DPT",
    defaultRecipient: "child",
    patterns: [/\bdpt\b/i],
  },
  {
    id: "tt",
    event_type: "Immunization",
    dose: "TT Injection",
    defaultRecipient: "adult",
    patterns: [/\btt(?:\s+injection|\s+vaccine)?\b/i, /\btetanus\b/i],
  },
  {
    id: "generic_vaccine",
    event_type: "Immunization",
    dose: "Vaccine",
    defaultRecipient: "child",
    isGenericVaccine: true,
    patterns: [/\bvaccines?\b/i, /\blasike\b/i, /\bimmunization\b/i, /ಲಸಿಕೆ/, /ಟೀಕೆ/],
  },
];

const STOPWORD_NAMES = new Set([
  "hubli",
  "hubballi",
  "dharwad",
  "ward",
  "naalku",
  "ondu",
  "eradu",
  "ibbaru",
  "moovaru",
  "mooru",
  "aidu",
  "aaru",
  "eelu",
  "entu",
  "ombattu",
  "hattu",
  "mattu",
  "and",
  "in",
  "at",
  "to",
  "for",
  "from",
  "the",
  "this",
  "that",
  "ee",
  "aa",
  "naale",
  "today",
  "tomorrow",
  "chikkavalige",
  "chikkavanige",
  "doddavalige",
  "doddavanige",
  "makkalige",
  "makkalu",
  "maguvige",
  "magu",
  "child",
  "children",
  "baby",
  "mother",
  "taayige",
  "badalayisi",
  "change",
  "kotve",
  "kottiddu",
  "dose",
  "tablet",
  "tablets",
  "drop",
  "drops",
  "aavara",
  "avara",
  "avaru",
  "avr",
  "ravara",
  "garu",
  "avarige",
  "aavarige",
  "avrige",
  "avge",
  "avargu",
  "ಅವರ",
  "ರವರ",
  "ಅವರಿಗೆ",
  "ರವರಿಗೆ",
  "ಕೊಟ್ಟೆ",
  "ಕೊಟ್ವಿ",
  "ಕೊಡಲಾಗಿದೆ",
  "ಭೇಟಿ",
  "ಮಾತ್ರೆ",
  "ಹನಿ",
  "ಫಾಲೋ",
  "ಅಪ್",
  "ಚಿಕ್ಕವಳಿಗೆ",
  "ಚಿಕ್ಕವನಿಗೆ",
  "ಮಕ್ಕಳಿಗೆ",
  "ಮಗುವಿಗೆ",
  "ಮಕ್ಕಳು",
  "ಮಗು",
  "ಬದಲಾಯಿಸಿ",
  "ದಿನ",
  "ಹೇಳು",
  "ಸೇವ್",
  "ಮಾಡಿ",
  "ಹೌದು",
  "ಇಲ್ಲ",
]);

const UNCLEAR_EXPLICIT_PATTERNS: RegExp[] = [
  /\bkelisuttilla\b/i,
  /\bkelisilla\b/i,
  /\bkelistilla\b/i,
  /ಕೇಳಿಸುತ್ತಿಲ್ಲ/,
  /ಕೇಳಿಸ್ತಿಲ್ಲ/,
  /\binaudible\b/i,
  /\bunclear\b/i,
  /\bcannot\s+hear\b/i,
  /\bcan't\s+hear\b/i,
  /\bcouldn't\s+hear\b/i,
  /\bnot\s+clear\b/i,
  /\bno\s+audio\b/i,
  /\bnoise\s+only\b/i,
  /^[\s.,!?;:\-_~*()[\]{}]+$/,
  /^\[(?:inaudible|noise|silence|static|blank_audio)\]$/i,
  /^\((?:inaudible|noise|silence|static)\)$/i,
];

const NOISE_ONLY_WORDS = new Set([
  "uh",
  "um",
  "umm",
  "hmm",
  "hm",
  "ah",
  "er",
  "aaa",
  "noise",
  "static",
  "silence",
  "inaudible",
  "blank",
  "test",
  "testing",
  "hello",
  "mic",
]);

const CHILD_KEYWORD_PATTERN =
  /\b(?:makkalu|makkalige|magu|maguvige|chikkavalige|chikkavanige|doddavalige|doddavanige|child|children|kids?|bab(?:y|ies)|infants?)\b|ಮಕ್ಕಳು|ಮಕ್ಕಳಿಗೆ|ಮಗು|ಮಗುವಿಗೆ|ಚಿಕ್ಕವಳಿಗೆ|ಚಿಕ್ಕವನಿಗೆ/i;

const WARD_WORD_PATTERN =
  /(?:\b(?:ward|word|board)\b|ವಾರ್ಡಲ್ಲಿ|ವಾರ್ಡಿನ|ವಾರ್ಡಿಗೆ|ವಾರ್ಡ್ಗೆ|ವಾರ್ಡ್|ವರ್ಡ್|ವಾಡ್)/i;

const HOUSEHOLD_KEYWORD_PATTERN =
  /\b(?:maneyalli|mane|aavara|avara|house|household|home|ward|word|board|hubli|hubballi)\b|ಮನೆ|ಮನೆಯಲ್ಲಿ|ಅವರ|ವಾರ್ಡಲ್ಲಿ|ವಾರ್ಡಿನ|ವಾರ್ಡಿಗೆ|ವಾರ್ಡ್ಗೆ|ವಾರ್ಡ್|ವರ್ಡ್|ವಾಡ್|ಹುಬ್ಬಳ್ಳಿ/i;

const PERSON_COUNT_PATTERN =
  /\b(?:obbaru|ibbaru|moovaru|nalvaru|aivaru)\b|ಒಬ್ಬರು|ಇಬ್ಬರು|ಮೂವರು|ನಾಲ್ವರು|ಐವರು/i;

/** Returns today's calendar date formatted as YYYY-MM-DD in local time. */
export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const CURATED_KANNADA_TRANSLITERATIONS: Record<string, string> = {
  "ಅನಿತಾ": "Anitha",
  "ಅನಿತ": "Anitha",
  "ಲಕ್ಷ್ಮಿ": "Lakshmi",
  "ಲಕ್ಷ್ಮೀ": "Lakshmi",
  "ಸವಿತಾ": "Savitha",
  "ಸವಿತ": "Savitha",
  "ರೇಣುಕಾ": "Renuka",
  "ರೇಣುಕ": "Renuka",
  "ಪಾರ್ವತಿ": "Parvathi",
  "ಪಾರ್ವತೀ": "Parvathi",
  "ಗೀತಾ": "Geetha",
  "ಗೀತ": "Geetha",
  "ಸುಮಾ": "Suma",
  "ಸುಮ": "Suma",
  "ಕವಿತಾ": "Kavitha",
  "ಕವಿತ": "Kavitha",
  "ಮೀನಾ": "Meena",
  "ಮೀನ": "Meena",
  "ರಮೇಶ್": "Ramesh",
  "ರಮೇಶ": "Ramesh",
  "ಸೀತಾ": "Seetha",
  "ಸೀತ": "Seetha",
  "ಕಾವ್ಯ": "Kavya",
  "ಕಾವ್ಯಾ": "Kavya",
  "ಮಂಜುಳಾ": "Manjula",
  "ಮಂಜುಳ": "Manjula",
  "ಲಕ್ಷ್ಮಣ": "Lakshmana",
  "ಲಕ್ಷ್ಮಣ್": "Lakshmana",
  "ದೀಪಾ": "Deepa",
  "ಸುಜಾತಾ": "Sujatha",
  "ಶೋಭಾ": "Shobha",
  "ರಾಧಾ": "Radha",
  "ವನಿತಾ": "Vanitha",
  "ಭಾಗ್ಯ": "Bhagya",
  "ನಾಗವೇಣಿ": "Nagaveni",
  "ರತ್ನ": "Ratna",
  "ಮಾಲತಿ": "Malathi",
  "ಮಹೇಶ್": "Mahesh",
  "ಸುರೇಶ್": "Suresh",
  "ವಾರ್ಡ್": "Ward",
  "ಹುಬ್ಬಳ್ಳಿ": "Hubli",
  "ಬೆಂಗಳೂರು": "Bengaluru",
  "ಧಾರವಾಡ": "Dharwad",
  "ಮೈಸೂರು": "Mysuru",
};

const KANNADA_VOWELS: Record<string, string> = {
  "ಅ": "a",
  "ಆ": "aa",
  "ಇ": "i",
  "ಈ": "ee",
  "ಉ": "u",
  "ಊ": "oo",
  "ಋ": "ru",
  "ೠ": "roo",
  "ಎ": "e",
  "ಏ": "e",
  "ಐ": "ai",
  "ಒ": "o",
  "ಓ": "o",
  "ಔ": "au",
};

const KANNADA_MATRAS: Record<string, string> = {
  "ಾ": "a",
  "ಿ": "i",
  "ೀ": "ee",
  "ು": "u",
  "ೂ": "oo",
  "ೃ": "ru",
  "ೄ": "roo",
  "ೆ": "e",
  "ೇ": "e",
  "ೈ": "ai",
  "ೊ": "o",
  "ೋ": "o",
  "ೌ": "au",
};

const KANNADA_CONSONANTS: Record<string, string> = {
  "ಕ": "k",
  "ಖ": "kh",
  "ಗ": "g",
  "ಘ": "gh",
  "ಙ": "ng",
  "ಚ": "ch",
  "ಛ": "chh",
  "ಜ": "j",
  "ಝ": "jh",
  "ಞ": "nj",
  "ಟ": "t",
  "ಠ": "th",
  "ಡ": "d",
  "ಢ": "dh",
  "ಣ": "n",
  "ತ": "t",
  "ಥ": "th",
  "ದ": "d",
  "ಧ": "dh",
  "ನ": "n",
  "ಪ": "p",
  "ಫ": "ph",
  "ಬ": "b",
  "ಭ": "bh",
  "ಮ": "m",
  "ಯ": "y",
  "ರ": "r",
  "ಱ": "r",
  "ಲ": "l",
  "ವ": "v",
  "ಶ": "sh",
  "ಷ": "sh",
  "ಸ": "s",
  "ಹ": "h",
  "ಳ": "l",
  "ೞ": "zh",
};

const KANNADA_DIGITS: Record<string, string> = {
  "೦": "0",
  "೧": "1",
  "೨": "2",
  "೩": "3",
  "೪": "4",
  "೫": "5",
  "೬": "6",
  "೭": "7",
  "೮": "8",
  "೯": "9",
};

const KANNADA_LABIALS = new Set(["ಪ", "ಫ", "ಬ", "ಭ", "ಮ"]);
const KANNADA_VIRAMA = "್";

function transliterateKannadaToken(token: string): string {
  const curated = CURATED_KANNADA_TRANSLITERATIONS[token];
  if (curated) return curated;

  let out = "";
  const chars = Array.from(token);
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (KANNADA_DIGITS[ch] !== undefined) {
      out += KANNADA_DIGITS[ch];
      continue;
    }
    if (KANNADA_VOWELS[ch] !== undefined) {
      out += KANNADA_VOWELS[ch];
      continue;
    }
    if (KANNADA_CONSONANTS[ch] !== undefined) {
      const base = KANNADA_CONSONANTS[ch];
      const next = chars[i + 1];
      if (next === KANNADA_VIRAMA) {
        out += base;
        i += 1;
      } else if (next && KANNADA_MATRAS[next] !== undefined) {
        out += base + KANNADA_MATRAS[next];
        i += 1;
      } else {
        out += `${base}a`;
      }
      continue;
    }
    if (ch === "ಂ") {
      const next = chars[i + 1];
      out += !next || KANNADA_LABIALS.has(next) ? "m" : "n";
      continue;
    }
    if (ch === "ಃ") {
      out += "h";
      continue;
    }
    if (ch === "\u0CBC" || ch === "\u200C" || ch === "\u200D") {
      continue;
    }
    if (KANNADA_MATRAS[ch] !== undefined) {
      out += KANNADA_MATRAS[ch];
    }
  }

  return out ? toTitleCase(out) : token;
}

/**
 * Transliterates Kannada Unicode script tokens into clean Latin/English Title Case
 * using curated Karnataka name mappings and a syllable-level Kannada Unicode fallback.
 */
export function transliterateKannadaText(input: string): string {
  if (typeof input !== "string" || !input) return "";
  return input.replace(/[\u0C80-\u0CFF\u200C\u200D]+/g, (segment) => {
    const stripped = segment.replace(/[\u200C\u200D]/g, "");
    if (!stripped) return "";
    return transliterateKannadaToken(stripped);
  });
}

function toTitleCase(input: string): string {
  return input
    .trim()
    .split(/\s+/)
    .map((word) => {
      if (/^[A-Za-z]/.test(word)) {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      return word;
    })
    .join(" ");
}

function stripZeroWidth(text: string): string {
  return text.replace(/[\u200B\u200C\u200D\uFEFF]/g, "");
}

function parseNumberToken(rawToken: string): number | null {
  const cleaned = stripZeroWidth(rawToken).trim().toLowerCase();
  if (!cleaned) return null;

  if (NUMBER_VALUE_MAP[cleaned] !== undefined) {
    return NUMBER_VALUE_MAP[cleaned];
  }

  const asciiDigits = cleaned.replace(/[೦-೯]/g, (ch) =>
    String(ch.charCodeAt(0) - 0x0ce6)
  );
  if (NUMBER_VALUE_MAP[asciiDigits] !== undefined) {
    return NUMBER_VALUE_MAP[asciiDigits];
  }

  const digitMatch = asciiDigits.match(/^(\d{1,2})(?:st|nd|rd|th|ನೇ|ನೆ)?$/i);
  if (digitMatch) {
    const parsed = Number(digitMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }

  return null;
}

function extractWardLabel(text: string): string | null {
  const clean = stripZeroWidth(text);
  const hasHubli = /\bhubli\b|\bhubballi\b|ಹುಬ್ಬಳ್ಳಿ/i.test(clean);
  const wardWord =
    "(?:\\b(?:ward|word|board)\\b|ವಾರ್ಡಲ್ಲಿ|ವಾರ್ಡಿನ|ವಾರ್ಡಿಗೆ|ವಾರ್ಡ್ಗೆ|ವಾರ್ಡ್|ವರ್ಡ್|ವಾಡ್)";

  const beforeOrdinalRegex = new RegExp(
    `(?:^|[\\s,;.(])([0-9\\u0CE6-\\u0CEF]{1,2}(?:st|nd|rd|th|ನೇ|ನೆ)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|ಒಂದನೇ|ಒಂದನೆ|ಎರಡನೇ|ಎರಡನೆ|ಮೂರನೇ|ಮೂರನೆ|ನಾಲ್ಕನೇ|ನಾಲ್ಕನೆ|ಐದನೇ|ಐದನೆ|ಆರನೇ|ಆರನೆ|ಏಳನೇ|ಏಳನೆ|ಎಂಟನೇ|ಎಂಟನೆ|ಒಂಬತ್ತನೇ|ಒಂಬತ್ತನೆ|ಹತ್ತನೇ|ಹತ್ತನೆ)\\s*${wardWord}`,
    "gi"
  );
  for (const match of clean.matchAll(beforeOrdinalRegex)) {
    const num = parseNumberToken(match[1]);
    if (num !== null) {
      return hasHubli ? `Hubli Ward ${num}` : `Ward ${num}`;
    }
  }

  const afterWardRegex = new RegExp(
    `${wardWord}(?:\\s*(?:\\bnumber\\b|\\bnum\\b|\\bno\\.?|ನಂಬರ್|ಸಂಖ್ಯೆ|ನಂ\\.?|\\bis\\b|\\bto\\b|=|:)){0,2}\\s*([0-9\\u0CE6-\\u0CEF]{1,2}(?:st|nd|rd|th|ನೇ|ನೆ)?|[a-zA-Z]+|[\\u0C80-\\u0CFF]+)`,
    "gi"
  );
  for (const match of clean.matchAll(afterWardRegex)) {
    const num = parseNumberToken(match[1]);
    if (num !== null) {
      return hasHubli ? `Hubli Ward ${num}` : `Ward ${num}`;
    }
  }

  const beforeBareRegex = new RegExp(
    `(?:^|[\\s,;.(])([0-9\\u0CE6-\\u0CEF]{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|ondu|eradu|mooru|naalku|aidu|aaru|eelu|entu|ombattu|hattu|ಒಂದು|ಎರಡು|ಮೂರು|ನಾಲ್ಕು|ಐದು|ಆರು|ಏಳು|ಎಂಟು|ಒಂಬತ್ತು|ಹತ್ತು)\\s+${wardWord}`,
    "gi"
  );
  for (const match of clean.matchAll(beforeBareRegex)) {
    const num = parseNumberToken(match[1]);
    if (num !== null) {
      return hasHubli ? `Hubli Ward ${num}` : `Ward ${num}`;
    }
  }

  return null;
}

function cleanCandidateName(rawName: string): string | null {
  const tokens = rawName
    .replace(/['’]s$/i, "")
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0 && !STOPWORD_NAMES.has(token.toLowerCase()))
    .map((token) => transliterateKannadaText(token))
    .filter((token) => token.length > 0 && !STOPWORD_NAMES.has(token.toLowerCase()));

  if (tokens.length === 0) return null;
  return toTitleCase(tokens.slice(-2).join(" "));
}

function extractHouseholderName(text: string): string | null {
  const latinHousePattern =
    /([A-Za-z][A-Za-z.'-]{1,30}(?:\s+(?!aavara\b|avara\b|avaru\b|avr\b|ravara\b|garu\b|maneyalli\b|mane\b|house\b|household\b|home\b)[A-Za-z][A-Za-z.'-]{1,30})?)\s+(?:(?:aavara|avara|avaru|avr|ravara|garu)\s+)?(?:maneyalli|mane|house|household|home)\b/gi;
  for (const match of text.matchAll(latinHousePattern)) {
    const cleaned = cleanCandidateName(match[1]);
    if (cleaned) return cleaned;
  }

  const possessiveHousePattern =
    /([A-Za-z][A-Za-z.'-]{1,30})['’]s\s+(?:house|household|home)\b/gi;
  for (const match of text.matchAll(possessiveHousePattern)) {
    const cleaned = cleanCandidateName(match[1]);
    if (cleaned) return cleaned;
  }

  const kannadaHousePattern =
    /([\u0C80-\u0CFF]{2,30})(?:\s+(?:ಅವರ|ರವರ))?\s+(?:ಮನೆಯಲ್ಲಿ|ಮನೆ)/g;
  for (const match of text.matchAll(kannadaHousePattern)) {
    const cleaned = cleanCandidateName(match[1]);
    if (cleaned) return cleaned;
  }

  return null;
}

function extractRecipientNameInClause(clause: string): string | null {
  if (CHILD_KEYWORD_PATTERN.test(clause)) {
    return null;
  }

  const latinRecipient =
    /([A-Za-z][A-Za-z.'-]{1,30})\s+(?:avarige|aavarige|avrige|avge|avargu)\b/gi;
  for (const match of clause.matchAll(latinRecipient)) {
    const cleaned = cleanCandidateName(match[1]);
    if (cleaned) return cleaned;
  }

  const forRecipient = /\b(?:for|to)\s+([A-Za-z][A-Za-z.'-]{1,30})\b/gi;
  for (const match of clause.matchAll(forRecipient)) {
    const cleaned = cleanCandidateName(match[1]);
    if (cleaned) return cleaned;
  }

  const kannadaRecipient = /([\u0C80-\u0CFF]{2,30})\s+(?:ಅವರಿಗೆ|ರವರಿಗೆ)/g;
  for (const match of clause.matchAll(kannadaRecipient)) {
    const cleaned = cleanCandidateName(match[1]);
    if (cleaned) return cleaned;
  }

  return null;
}

function extractFollowUpDate(text: string, fallback = "Tomorrow"): string {
  if (/\b(?:naadiddu|day\s+after\s+tomorrow)\b|ನಾಡಿದ್ದು/i.test(text)) {
    return "Day After Tomorrow";
  }
  if (/\b(?:mundina\s+tingalu|next\s+month)\b|ಮುಂದಿನ\s+ತಿಂಗಳು/i.test(text)) {
    return "Next Month";
  }
  if (/\b(?:mundina\s+vaara|mundina\s+vara|next\s+week)\b|ಮುಂದಿನ\s+ವಾರ/i.test(text)) {
    return "Next Week";
  }
  if (/\b(?:naale|nale|tomorrow)\b|ನಾಳೆ/i.test(text)) {
    return "Tomorrow";
  }
  if (/\b(?:ivattu|ee\s+dina|today)\b|ಇವತ್ತು|ಈ\s+ದಿನ/i.test(text)) {
    return "Today";
  }
  return fallback;
}

const CHILD_COUNT_NUM_ALT =
  "10|[1-9]|ondu|obbaru|obbale|one|single|ibbaru|eradu|erad|two|couple|moovaru|mooru|muru|three|naalku|naalakku|nalku|nalvaru|four|aidu|aydu|aivaru|five|aaru|aru|six|eelu|elu|yelu|seven|entu|yentu|eight|ombattu|nine|hattu|ten|ಒಂದು|ಒಬ್ಬರು|ಇಬ್ಬರು|ಎರಡು|ಮೂವರು|ಮೂರು|ನಾಲ್ಕು|ನಾಲ್ವರು|ಐದು|ಐವರು|ಆರು|ಏಳು|ಎಂಟು|ಒಂಬತ್ತು|ಹತ್ತು";

const CHILD_COUNT_UNIT_ALT =
  "makkalu|makkalige|magu|maguvige|children(?:\\s*count)?|child|kids?|bab(?:y|ies)|infants?|ಮಕ್ಕಳು|ಮಕ್ಕಳಿಗೆ|ಮಗು|ಮಗುವಿಗೆ";

function extractExplicitChildCount(text: string): number | null {
  const beforeChild = new RegExp(
    `(?:^|\\s|[,.;!?])(${CHILD_COUNT_NUM_ALT})\\s+(?:${CHILD_COUNT_UNIT_ALT})(?:\\s|[,.;!?]|$)`,
    "i"
  );
  const beforeMatch = text.match(beforeChild);
  if (beforeMatch) {
    const parsed = parseNumberToken(beforeMatch[1]);
    if (parsed !== null) return parsed;
  }

  const afterChild = new RegExp(
    `(?:${CHILD_COUNT_UNIT_ALT})\\s*(?:is|are|count|=|:|to)?\\s*(${CHILD_COUNT_NUM_ALT})(?:\\s|[,.;!?]|$)`,
    "i"
  );
  const afterMatch = text.match(afterChild);
  if (afterMatch) {
    const parsed = parseNumberToken(afterMatch[1]);
    if (parsed !== null) return parsed;
  }

  return null;
}

function extractChildrenCount(text: string): number {
  const explicitCount = extractExplicitChildCount(text);
  if (explicitCount !== null) return explicitCount;

  for (const token of NUMBER_TOKENS) {
    if (token.isPersonCount && token.pattern.test(text)) {
      token.pattern.lastIndex = 0;
      return token.value;
    }
    token.pattern.lastIndex = 0;
  }

  if (
    CHILD_KEYWORD_PATTERN.test(text) ||
    /\b(?:polio|bcg|vit(?:amin)?\s*-?\s*a|pentavalent|measles|dpt)\b|ಪೋಲಿಯೋ|ಬಿಸಿಜಿ|ವಿಟಮಿನ್\s*ಎ|ಪೆಂಟಾವೇಲೆಂಟ್|ದಡಾರ/i.test(
      text
    )
  ) {
    return 1;
  }

  return 0;
}

function matchTreatmentsInText(text: string): TreatmentRule[] {
  const matchedSpecific: TreatmentRule[] = [];
  let genericRule: TreatmentRule | null = null;

  for (const rule of TREATMENT_RULES) {
    const hits = rule.patterns.some((pattern) => pattern.test(text));
    if (!hits) continue;
    if (rule.isGenericVaccine) {
      genericRule = rule;
    } else {
      matchedSpecific.push(rule);
    }
  }

  const hasSpecificImmunization = matchedSpecific.some(
    (rule) => rule.event_type === "Immunization"
  );
  if (genericRule && !hasSpecificImmunization && matchedSpecific.length === 0) {
    matchedSpecific.push(genericRule);
  }

  return matchedSpecific;
}

function splitClauses(transcript: string): string[] {
  return transcript
    .split(/(?:[,;.]|\b(?:mattu|haagu|and|then|also)\b|ಮತ್ತು|ಹಾಗೂ)+/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function formatEnglishList(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function formatHouseholdAsEnglishClause(household: string): string {
  const houseWithWard = household.match(/^(.+?)\s+House\s*\(([^)]+)\)$/i);
  if (houseWithWard) {
    return `${houseWithWard[2]}, ${houseWithWard[1]}'s house`;
  }
  const houseOnly = household.match(/^(.+?)\s+House$/i);
  if (houseOnly) {
    return `${houseOnly[1]}'s house`;
  }
  const genericHousehold = household.match(/^(.+?)\s+Household$/i);
  if (genericHousehold) {
    return `${genericHousehold[1]} household`;
  }
  return household;
}

function buildEnglishTranslationFromDraft(
  parsedDraft: Pick<
    VisitDraft,
    "household" | "children_count" | "entries" | "follow_up_date"
  >
): string {
  const placeClause = formatHouseholdAsEnglishClause(parsedDraft.household);
  const childClause =
    parsedDraft.children_count > 0
      ? ` (${parsedDraft.children_count} ${parsedDraft.children_count === 1 ? "child" : "children"})`
      : "";

  const entries = parsedDraft.entries ?? [];
  let actionClause = "recorded visit";
  if (entries.length > 0) {
    const allGaveEntries = entries.every(
      (entry) =>
        entry.event_type !== "ANC Checkup" && entry.event_type !== "Home Visit"
    );
    if (allGaveEntries) {
      actionClause = `gave ${formatEnglishList(
        entries.map((entry) => `${entry.dose} to ${entry.member_name}`)
      )}`;
    } else {
      actionClause = formatEnglishList(
        entries.map((entry) => {
          if (entry.event_type === "ANC Checkup") {
            return `performed ANC Checkup for ${entry.member_name}`;
          }
          if (entry.event_type === "Home Visit") {
            return `visited ${entry.member_name}`;
          }
          return `gave ${entry.dose} to ${entry.member_name}`;
        })
      );
    }
  }

  const followUp = parsedDraft.follow_up_date || "Tomorrow";
  return `${placeClause}${childClause}: ${actionClause}. Follow-up: ${followUp}.`;
}

/**
 * Produces a natural English translation sentence from Kannada/mixed ASHA speech
 * using either the parsed VisitDraft fields or deterministic phrase/transliteration fallback.
 */
export function translateKannadaToEnglish(
  rawTranscript: string,
  parsedDraft?: Pick<
    VisitDraft,
    "household" | "children_count" | "entries" | "follow_up_date"
  >
): string {
  if (parsedDraft) {
    return buildEnglishTranslationFromDraft(parsedDraft);
  }

  const trimmed = typeof rawTranscript === "string" ? rawTranscript.trim() : "";
  if (!trimmed) return "";

  const normalized = stripZeroWidth(trimmed);
  const parsed = parseVisitTranscriptCore(normalized);
  if (parsed) {
    return buildEnglishTranslationFromDraft(parsed);
  }

  const phraseReplacements: Array<[RegExp, string]> = [
    [/ಕೇಳಿಸುತ್ತಿಲ್ಲ|ಕೇಳಿಸ್ತಿಲ್ಲ|\bkelisuttilla\b/gi, "audio unclear"],
    [/ಪೋಲಿಯೋ(?:\s+ಹನಿ)?/g, "Polio Drop"],
    [/ಕಬ್ಬಿಣಾಂಶ\s*ಮಾತ್ರೆ|ರಕ್ತಹೀನತೆ\s*ಮಾತ್ರೆ/g, "Iron Tablets (IFA)"],
    [/ಗರ್ಭಿಣಿ(?:\s+ತಪಾಸಣೆ)?/g, "ANC Checkup"],
    [/ಬಿಸಿಜಿ/g, "BCG Vaccine"],
    [/ವಿಟಮಿನ್\s*ಎ/g, "Vitamin A"],
    [/[ಓಒ]\s*ಆರ್\u200C?\s*ಎಸ್|ಜೀವಜಲ/g, "ORS"],
    [/ಲಸಿಕೆ/g, "vaccine"],
    [/ವಾರ್ಡಲ್ಲಿ|ವಾರ್ಡಿನ|ವಾರ್ಡಿಗೆ|ವಾರ್ಡ್ಗೆ|ವಾರ್ಡ್|ವರ್ಡ್|ವಾಡ್/g, "Ward"],
    [/ಮನೆಯಲ್ಲಿ/g, "house"],
    [/ಮನೆ/g, "house"],
    [/ಮಕ್ಕಳಿಗೆ|ಮಕ್ಕಳು/g, "children"],
    [/ಮಗುವಿಗೆ|ಮಗು/g, "child"],
    [/ಚಿಕ್ಕವಳಿಗೆ|ಚಿಕ್ಕವನಿಗೆ/g, "for child"],
    [/ಕೊಟ್ಟೆ|ಕೊಟ್ವಿ/g, "gave"],
    [/ಮತ್ತು/g, "and"],
    [/ಮುಂದಿನ\s+ವಾರ/g, "next week"],
    [/ಮುಂದಿನ\s+ತಿಂಗಳು/g, "next month"],
    [/ನಾಡಿದ್ದು/g, "day after tomorrow"],
    [/ನಾಳೆ/g, "tomorrow"],
    [/ಭೇಟಿ/g, "visit"],
    [/ಅವರ/g, "'s"],
    [/ಅವರಿಗೆ/g, "to"],
  ];

  let translated = normalized;
  for (const [pattern, replacement] of phraseReplacements) {
    translated = translated.replace(pattern, replacement);
  }
  return transliterateKannadaText(translated)
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function isNoiseOrUnclear(trimmed: string): string | null {
  if (!trimmed) {
    return "Transcript was blank.";
  }

  for (const pattern of UNCLEAR_EXPLICIT_PATTERNS) {
    if (pattern.test(trimmed)) {
      return "Audio unclear (could not hear).";
    }
  }

  const hasWords = /[A-Za-z\u0C80-\u0CFF]{2,}/.test(trimmed);
  if (!hasWords) {
    return "Audio contained only symbols or noise.";
  }

  const words = trimmed
    .toLowerCase()
    .replace(/[^a-z\u0C80-\u0CFF0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length > 0 && words.every((word) => NOISE_ONLY_WORDS.has(word) || /^\d+$/.test(word))) {
    return "Audio contained only noise or test filler.";
  }

  return null;
}

interface ParsedVisitCore {
  household: string;
  member_name: string;
  children_count: number;
  entries: VisitEntry[];
  follow_up_date: string;
}

function parseVisitTranscriptCore(trimmed: string): ParsedVisitCore | null {
  if (!trimmed || isNoiseOrUnclear(trimmed)) {
    return null;
  }

  const hasHouseholdSignal = HOUSEHOLD_KEYWORD_PATTERN.test(trimmed);
  const hasChildSignal =
    CHILD_KEYWORD_PATTERN.test(trimmed) || PERSON_COUNT_PATTERN.test(trimmed);
  const allTreatments = matchTreatmentsInText(trimmed);

  if (!hasHouseholdSignal && !hasChildSignal && allTreatments.length === 0) {
    return null;
  }

  const wardLabel = extractWardLabel(trimmed);
  let householderName = extractHouseholderName(trimmed);
  const clauses = splitClauses(trimmed);

  if (!householderName) {
    for (const clause of clauses) {
      const candidate = extractRecipientNameInClause(clause);
      if (candidate) {
        householderName = candidate;
        break;
      }
    }
  }

  let household = "Field Household";
  if (householderName && wardLabel) {
    household = `${householderName} House (${wardLabel})`;
  } else if (householderName) {
    household = `${householderName} House`;
  } else if (wardLabel) {
    household = `${wardLabel} Household`;
  }

  const globalFollowUp = extractFollowUpDate(trimmed, "Tomorrow");
  const childrenCount = extractChildrenCount(trimmed);

  const entries: VisitEntry[] = [];
  const seenKeys = new Set<string>();

  for (const clause of clauses) {
    const clauseTreatments = matchTreatmentsInText(clause);
    if (clauseTreatments.length === 0) continue;

    const clauseFollowUp = extractFollowUpDate(clause, globalFollowUp);
    const clauseHasChild = CHILD_KEYWORD_PATTERN.test(clause);
    const explicitRecipient = extractRecipientNameInClause(clause);

    for (const rule of clauseTreatments) {
      let memberName: string;
      if (clauseHasChild) {
        memberName = householderName ? `${householderName}'s Child` : "Child";
      } else if (explicitRecipient) {
        memberName = explicitRecipient;
      } else if (rule.defaultRecipient === "child") {
        memberName = householderName ? `${householderName}'s Child` : "Child";
      } else if (rule.defaultRecipient === "adult") {
        memberName = householderName ?? (rule.id === "anc" ? "Mother" : "Adult Member");
      } else {
        memberName =
          childrenCount > 0
            ? householderName
              ? `${householderName}'s Child`
              : "Child"
            : householderName ?? "Household Member";
      }

      const dedupKey = `${memberName.toLowerCase()}::${rule.dose.toLowerCase()}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      entries.push({
        member_name: memberName,
        event_type: rule.event_type,
        dose: rule.dose,
        follow_up_date: clauseFollowUp,
      });
    }
  }

  if (entries.length === 0) {
    const fallbackMember =
      householderName ?? (childrenCount > 0 ? "Child" : "Household Member");
    entries.push({
      member_name: fallbackMember,
      event_type: "Home Visit",
      dose: "General Checkup",
      follow_up_date: globalFollowUp,
    });
  }

  return {
    household,
    member_name: entries[0].member_name,
    children_count: childrenCount,
    entries,
    follow_up_date: globalFollowUp,
  };
}

/**
 * Deterministically parses a Kannada/English/Kanglish ASHA visit transcript
 * into a structured VisitDraft (with English fields & translation + rawTranscription) or an unclear result.
 */
export function parseVisitTranscript(
  transcript: string,
  options: ParseVisitOptions = {}
): ParseVisitResult {
  const trimmed = typeof transcript === "string" ? transcript.trim() : "";
  const normalized = stripZeroWidth(trimmed);
  const unclearReason = isNoiseOrUnclear(normalized);
  if (unclearReason) {
    return { status: "unclear", reason: unclearReason };
  }

  const core = parseVisitTranscriptCore(normalized);
  if (!core) {
    return {
      status: "unclear",
      reason: "No recognizable household, child count, or treatment terms found.",
    };
  }

  const date = options.date ?? getTodayIsoDate();
  const visitId = options.visitId ?? createId("visit");
  const source: DraftSource =
    options.source ??
    (trimmed === DEMO_VISIT_TRANSCRIPT ? "demo" : "speech-recognition");
  const englishTranslation =
    options.englishTranslation?.trim() || translateKannadaToEnglish(normalized, core);

  return {
    status: "ok",
    draft: {
      visitId,
      date,
      household: core.household,
      member_name: core.member_name,
      children_count: core.children_count,
      entries: core.entries,
      follow_up_date: core.follow_up_date,
      transcription: englishTranslation,
      rawTranscription: trimmed,
      source,
    },
  };
}

function cloneDraft(state: VisitDraft): VisitDraft {
  return {
    ...state,
    entries: state.entries.map((entry) => ({ ...entry })),
  };
}

function stripCorrectionLeadIn(text: string): string {
  return text
    .replace(/^(?:badalayisi|badalisi|change|update|edit|modify|set)\s*[,:-]?\s*/i, "")
    .replace(/^(?:ಬದಲಾಯಿಸಿ)\s*[,:-]?\s*/, "")
    .trim();
}

function parsePatchChildrenCount(transcript: string): number | null {
  const clean = stripZeroWidth(transcript);
  const explicitCount = extractExplicitChildCount(clean);
  if (explicitCount !== null) return explicitCount;

  const stripped = stripCorrectionLeadIn(clean).replace(/[.!?,;\s]+$/, "");
  if (
    !WARD_WORD_PATTERN.test(stripped) &&
    !/(?:st|nd|rd|th|ನೇ|ನೆ)$/i.test(stripped) &&
    matchTreatmentsInText(stripped).length === 0 &&
    !/\b(?:follow\s*-?\s*up|naale|tomorrow|week|month|vaara|tingalu|mane|house|household|member|name|hesaru)\b|ನಾಳೆ|ವಾರ|ತಿಂಗಳು|ಮನೆ|ಹೆಸರು/i.test(
      stripped
    )
  ) {
    const bareMatch = stripped.match(new RegExp(`^(${CHILD_COUNT_NUM_ALT})$`, "i"));
    if (bareMatch) {
      return parseNumberToken(bareMatch[1]);
    }
    for (const token of NUMBER_TOKENS) {
      if (token.isPersonCount && token.pattern.test(stripped)) {
        token.pattern.lastIndex = 0;
        return token.value;
      }
      token.pattern.lastIndex = 0;
    }
  }

  return null;
}

function parsePatchFollowUp(transcript: string): string | null {
  const hasExplicitFollowUp =
    /\b(?:follow\s*-?\s*up|naadiddu|day\s+after\s+tomorrow|mundina\s+vaara|mundina\s+vara|next\s+week|mundina\s+tingalu|next\s+month|naale|nale|tomorrow|ivattu|today)\b|ನಾಡಿದ್ದು|ಮುಂದಿನ\s+ವಾರ|ಮುಂದಿನ\s+ತಿಂಗಳು|ನಾಳೆ|ಇವತ್ತು/i.test(
      transcript
    );
  if (!hasExplicitFollowUp) return null;
  return extractFollowUpDate(transcript, "Tomorrow");
}

function parsePatchDose(
  transcript: string,
  currentEntries: VisitDraft["entries"]
): { entries: VisitDraft["entries"]; changed: boolean } {
  const insteadMatch = transcript.match(
    /(?:instead\s+of|replace)\s+(.+?)(?:\s+(?:with|to)|,)\s+(.+)/i
  );
  const kannadaInsteadMatch = transcript.match(/(.+?)\s+badalu\s+(.+)/i);

  let targetHint = "";
  let searchText = transcript;
  if (insteadMatch) {
    targetHint = insteadMatch[1].trim();
    searchText = insteadMatch[2].trim();
  } else if (kannadaInsteadMatch) {
    targetHint = kannadaInsteadMatch[1].trim();
    searchText = kannadaInsteadMatch[2].trim();
  }

  const matchedRules = matchTreatmentsInText(searchText);
  if (matchedRules.length > 0) {
    const newRule = matchedRules[0];
    const nextEntries = currentEntries.map((entry) => ({ ...entry }));
    if (nextEntries.length === 0) {
      return {
        entries: [
          {
            member_name: "Household Member",
            event_type: newRule.event_type,
            dose: newRule.dose,
            follow_up_date: "Tomorrow",
          },
        ],
        changed: true,
      };
    }

    let targetIndex = -1;
    if (targetHint) {
      const hintRules = matchTreatmentsInText(targetHint);
      if (hintRules.length > 0) {
        targetIndex = nextEntries.findIndex(
          (entry) => entry.dose.toLowerCase() === hintRules[0].dose.toLowerCase()
        );
      }
    }
    if (targetIndex === -1) {
      targetIndex = nextEntries.findIndex(
        (entry) =>
          entry.event_type === newRule.event_type &&
          entry.dose.toLowerCase() !== newRule.dose.toLowerCase()
      );
    }
    if (targetIndex === -1) {
      targetIndex = 0;
    }

    nextEntries[targetIndex] = {
      ...nextEntries[targetIndex],
      event_type: newRule.event_type,
      dose: newRule.dose,
    };
    return { entries: nextEntries, changed: true };
  }

  const customDoseMatch = transcript.match(
    /\b(?:dose|treatment|medicine|tablet|drops?)\s*(?:is|to|=|:)?\s+([A-Za-z0-9\u0C80-\u0CFF][A-Za-z0-9\s().+\-\u0C80-\u0CFF]{1,40})$/i
  );
  if (customDoseMatch) {
    const customDose = toTitleCase(transliterateKannadaText(customDoseMatch[1]));
    const nextEntries = currentEntries.map((entry) => ({ ...entry }));
    if (nextEntries.length > 0) {
      nextEntries[0] = { ...nextEntries[0], dose: customDose };
    } else {
      nextEntries.push({
        member_name: "Household Member",
        event_type: "Treatment",
        dose: customDose,
        follow_up_date: "Tomorrow",
      });
    }
    return { entries: nextEntries, changed: true };
  }

  return { entries: currentEntries, changed: false };
}

function parsePatchHousehold(transcript: string, currentHousehold: string): string | null {
  const cleanTranscript = stripZeroWidth(transcript);
  const existingWardMatch =
    currentHousehold.match(/\(([^)]*Ward[^)]*)\)/i) ??
    currentHousehold.match(/^((?:Hubli\s+)?Ward\s+\d+)\s+Household$/i);
  const existingNameMatch = currentHousehold.match(/^(.+?)\s+House\b/i);

  const explicitHousehold = cleanTranscript.match(
    /\b(?:household|house\s+name)\s*(?:is|to|=|:)?\s+([A-Za-z0-9\u0C80-\u0CFF][A-Za-z0-9\s()'.,\-\u0C80-\u0CFF]{1,50})$/i
  );
  if (explicitHousehold) {
    const rawExplicit = explicitHousehold[1].trim();
    const explicitWard = extractWardLabel(rawExplicit);
    const explicitHouseholder = extractHouseholderName(rawExplicit);
    if (
      explicitWard &&
      !explicitHouseholder &&
      !/\b(?:house|household|home|mane|maneyalli)\b|ಮನೆ/i.test(rawExplicit)
    ) {
      const effectiveWard =
        /hubli/i.test(currentHousehold) && !/hubli/i.test(explicitWard)
          ? `Hubli ${explicitWard}`
          : explicitWard;
      if (existingNameMatch) {
        return `${existingNameMatch[1]} House (${effectiveWard})`;
      }
      return `${effectiveWard} Household`;
    }

    const value = transliterateKannadaText(rawExplicit);
    if (value) {
      return /house|ward|household/i.test(value)
        ? toTitleCase(value)
        : `${toTitleCase(value)} House`;
    }
  }

  const newHouseholder = extractHouseholderName(cleanTranscript);
  const newWard = extractWardLabel(cleanTranscript);

  if (newHouseholder && newWard) {
    return `${newHouseholder} House (${newWard})`;
  }
  if (newHouseholder) {
    return existingWardMatch
      ? `${newHouseholder} House (${existingWardMatch[1]})`
      : `${newHouseholder} House`;
  }
  if (newWard) {
    const effectiveWard =
      /hubli/i.test(currentHousehold) && !/hubli/i.test(newWard)
        ? `Hubli ${newWard}`
        : newWard;
    if (existingNameMatch) {
      return `${existingNameMatch[1]} House (${effectiveWard})`;
    }
    return `${effectiveWard} Household`;
  }

  return null;
}

function parsePatchMemberName(transcript: string): string | null {
  const match = transcript.match(
    /(?:\b(?:member(?:\s+name)?|patient(?:\s+name)?|hesaru)\b|(?:^|\s|[,.;!?])ಹೆಸರು)(?:\s*(?:is|to|=|:)\s*|\s+)([A-Za-z\u0C80-\u0CFF][A-Za-z\s.'\-\u0C80-\u0CFF]{1,35}?)(?:[,.;!?]|$)/i
  );
  if (!match) return null;
  const cleaned = cleanCandidateName(match[1]);
  return cleaned;
}

/**
 * Applies spoken or manual correction phrases to a cloned VisitDraft,
 * mutating nothing and changing ONLY the targeted fields.
 */
export function patchField(state: VisitDraft, transcript: string): PatchFieldResult {
  const nextState = cloneDraft(state);
  const trimmed =
    typeof transcript === "string" ? stripZeroWidth(transcript).trim() : "";
  if (!trimmed) {
    return { state: nextState, changedFields: [], matched: false };
  }

  const changedFields: string[] = [];

  const nextChildrenCount = parsePatchChildrenCount(trimmed);
  if (nextChildrenCount !== null) {
    nextState.children_count = nextChildrenCount;
    changedFields.push("children_count");
  }

  const nextFollowUp = parsePatchFollowUp(trimmed);
  if (nextFollowUp !== null) {
    nextState.follow_up_date = nextFollowUp;
    nextState.entries = nextState.entries.map((entry) => ({
      ...entry,
      follow_up_date: nextFollowUp,
    }));
    changedFields.push("follow_up_date");
  }

  const dosePatch = parsePatchDose(trimmed, nextState.entries);
  if (dosePatch.changed) {
    nextState.entries = dosePatch.entries;
    changedFields.push("dose");
  }

  const nextHousehold = parsePatchHousehold(trimmed, nextState.household);
  if (nextHousehold !== null) {
    nextState.household = nextHousehold;
    changedFields.push("household");
  }

  const nextMemberName = parsePatchMemberName(trimmed);
  if (nextMemberName !== null) {
    nextState.member_name = nextMemberName;
    if (nextState.entries.length > 0) {
      nextState.entries[0] = {
        ...nextState.entries[0],
        member_name: nextMemberName,
      };
    }
    changedFields.push("member_name");
  }

  return {
    state: nextState,
    changedFields,
    matched: changedFields.length > 0,
  };
}

/** Detects spoken confirmation commands ("yes", "confirm", "save", "houdhu", "save maadi", "ಹೌದು", "ಸೇವ್ ಮಾಡಿ"). */
export function isConfirmCommand(text: string): boolean {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) return false;
  if (
    /\b(?:illa|no|wrong|cancel|beda|maadbeda|don'?t\s+(?:save|confirm)|do\s+not\s+(?:save|confirm)|never\s+(?:save|confirm)|not\s+(?:save|confirm)|save\s+maadbeda)\b|ಇಲ್ಲ|ಬೇಡ|ಮಾಡಬೇಡ/i.test(
      trimmed
    )
  ) {
    return false;
  }
  return (
    /\b(?:houdhu|houdu|hawdu|save(?:\s*maadi|\s*madi)?|yes|confirm)\b/i.test(trimmed) ||
    /ಹೌದು|ಸೇವ್\s*ಮಾಡಿ|ಉಳಿಸಿ/.test(trimmed)
  );
}

/** Detects spoken rejection/edit commands ("no", "edit", "change", "illa", "wrong", "ಇಲ್ಲ"). */
export function isRejectCommand(text: string): boolean {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) return false;
  return (
    /\b(?:illa|no|wrong|incorrect|beda|tappu|edit|change)\b/i.test(trimmed) ||
    /(?:^|\s|[,.;!?])(?:ಇಲ್ಲ|ಬೇಡ|ತಪ್ಪು|ಬದಲಾಯಿಸಿ)(?:$|\s|[,.;!?])/.test(trimmed)
  );
}

/** Detects spoken day-summary commands ("day summary", "summary", "dina helu", "ದಿನ ಹೇಳು"). */
export function isSummaryCommand(text: string): boolean {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) return false;
  return (
    /\b(?:dina\s*helu|day\s*summary|today\s*summary|summary)\b/i.test(trimmed) ||
    /ದಿನ\s*ಹೇಳು/.test(trimmed)
  );
}

function buildPreSeededRecords(): VisitRecordItem[] {
  const today = getTodayIsoDate();
  return [
    {
      id: "pre-field-1",
      visitId: "visit-field-1",
      date: today,
      household: "Lakshmi House (Ward 2)",
      member_name: "Lakshmi's Child",
      event_type: "Immunization",
      dose: "Polio Drop",
      follow_up_date: "Next Month",
      needs_review: false,
      children_count: 1,
      transcription:
        "Ward 2, Lakshmi's house (1 child): gave Polio Drop to Lakshmi's Child. Follow-up: Next Month.",
      source: "demo",
      createdAt: `${today}T08:30:00.000Z`,
    },
    {
      id: "pre-field-2",
      visitId: "visit-field-2",
      date: today,
      household: "Savitha House (Ward 5)",
      member_name: "Savitha",
      event_type: "ANC Checkup",
      dose: "ANC Checkup",
      follow_up_date: "Next Week",
      needs_review: false,
      children_count: 0,
      transcription:
        "Ward 5, Savitha's house: performed ANC Checkup for Savitha. Follow-up: Next Week.",
      source: "demo",
      createdAt: `${today}T09:05:00.000Z`,
    },
    {
      id: "pre-field-3",
      visitId: "visit-field-3",
      date: today,
      household: "Renuka House (Ward 8)",
      member_name: "Renuka's Child",
      event_type: "Immunization",
      dose: "BCG Vaccine",
      follow_up_date: "Next Week",
      needs_review: false,
      children_count: 1,
      transcription:
        "Ward 8, Renuka's house (1 child): gave BCG Vaccine to Renuka's Child. Follow-up: Next Week.",
      source: "demo",
      createdAt: `${today}T09:40:00.000Z`,
    },
    {
      id: "pre-field-4",
      visitId: "visit-field-4",
      date: today,
      household: "Parvathi House (Ward 11)",
      member_name: "Parvathi",
      event_type: "Supplement",
      dose: "Iron Tablets (IFA)",
      follow_up_date: "Tomorrow",
      needs_review: false,
      children_count: 2,
      transcription:
        "Ward 11, Parvathi's house (2 children): gave Iron Tablets (IFA) to Parvathi. Follow-up: Tomorrow.",
      source: "demo",
      createdAt: `${today}T10:15:00.000Z`,
    },
    {
      id: "pre-field-5",
      visitId: "visit-field-5",
      date: today,
      household: "Geetha House (Ward 3)",
      member_name: "Geetha's Child",
      event_type: "Treatment",
      dose: "ORS",
      follow_up_date: "Tomorrow",
      needs_review: false,
      children_count: 2,
      transcription:
        "Ward 3, Geetha's house (2 children): gave ORS to Geetha's Child. Follow-up: Tomorrow.",
      source: "demo",
      createdAt: `${today}T10:50:00.000Z`,
    },
    {
      id: "pre-field-6",
      visitId: "visit-field-6",
      date: today,
      household: "Suma House (Ward 6)",
      member_name: "Suma's Child",
      event_type: "Supplement",
      dose: "Vitamin A",
      follow_up_date: "Next Month",
      needs_review: false,
      children_count: 1,
      transcription:
        "Ward 6, Suma's house (1 child): gave Vitamin A to Suma's Child. Follow-up: Next Month.",
      source: "demo",
      createdAt: `${today}T11:25:00.000Z`,
    },
  ];
}

export const PRE_SEEDED_RECORDS: VisitRecordItem[] = buildPreSeededRecords();
export const PRE_SEEDED_HUBLI_RECORDS: VisitRecordItem[] = PRE_SEEDED_RECORDS;

/**
 * Counts distinct non-empty household names, excluding placeholder unclear-audio notes
 * so multi-entry households count once and unreviewed audio notes do not inflate totals.
 */
export function countUniqueHouseholds(records: VisitRecordItem[]): number {
  const unique = new Set<string>();
  for (const record of records) {
    const normalized = (record.household ?? "").trim().toLowerCase();
    if (
      !normalized ||
      normalized === "-" ||
      normalized === "unknown" ||
      normalized === "unclear audio note" ||
      record.source === "unclear"
    ) {
      continue;
    }
    unique.add(normalized);
  }
  return unique.size;
}

/** Formats the pure English confirmation speech for the saved unique household count. */
export function formatHouseCountSpeech(houseCount: number): string {
  const safeCount = Math.max(0, houseCount);
  return `Saved. ${safeCount} ${safeCount === 1 ? "house" : "houses"} logged today.`;
}

/** Alias kept for backwards compatibility; returns pure natural English speech. */
export function formatKannadaHouseCountSpeech(houseCount: number): string {
  return formatHouseCountSpeech(houseCount);
}

/** Builds clean Kannada-script and English TTS confirmation strings for saved household count. */
export function formatHouseCountSpeechBilingual(houseCount: number): BilingualSpeech {
  const safeCount = Math.max(0, houseCount);
  const en = formatHouseCountSpeech(safeCount);
  let kn: string;
  if (safeCount <= 0) {
    kn = "ಉಳಿಸಲಾಗಿದೆ. ಇಂದು ಯಾವುದೇ ಮನೆ ದಾಖಲಾಗಿಲ್ಲ.";
  } else if (safeCount === 1) {
    kn = "ಉಳಿಸಲಾಗಿದೆ. ಇಂದು ಒಂದು ಮನೆ ದಾಖಲಾಗಿದೆ.";
  } else {
    const knNum = KANNADA_SCRIPT_NUMBERS[safeCount] ?? String(safeCount);
    kn = `ಉಳಿಸಲಾಗಿದೆ. ಇಂದು ${knNum} ಮನೆಗಳು ದಾಖಲಾಗಿವೆ.`;
  }
  return { kn, en };
}

/** Builds clean Kannada-script and English read-back confirmation prompts for a parsed VisitDraft. */
export function buildDraftReadbackBilingual(draft: VisitDraft): BilingualSpeech {
  const doses = draft.entries
    .map((entry) => entry.dose.trim())
    .filter((dose) => dose.length > 0);
  const dosesEn = doses.length > 0 ? formatEnglishList(doses) : "No treatment";
  const dosesKn = doses.length > 0 ? doses.join(" ಮತ್ತು ") : "ಚಿಕಿತ್ಸೆ ಇಲ್ಲ";
  const childLabelEn = `${draft.children_count} ${draft.children_count === 1 ? "child" : "children"}`;
  const followUpLower = (draft.follow_up_date || "Tomorrow").toLowerCase();
  return {
    en: `${draft.household}, ${childLabelEn}: ${dosesEn}. Follow-up ${followUpLower}. Is this correct? Say yes to save, or no to edit.`,
    kn: `${draft.household}, ${draft.children_count} ಮಕ್ಕಳು, ${dosesKn}. ಸರಿಯಾಗಿದೆಯೇ? ಉಳಿಸಲು ಹೌದು ಹೇಳಿ, ಅಥವಾ ಬದಲಾಯಿಸಲು ಇಲ್ಲ ಹೇಳಿ.`,
  };
}

/** Builds the pure English read-back confirmation prompt for a parsed VisitDraft. */
export function buildDraftReadbackSpeech(draft: VisitDraft): string {
  return buildDraftReadbackBilingual(draft).en;
}

/** Builds clean Kannada-script and English summary strings for day-summary voice readout. */
export function buildDaySummarySpeechBilingual(records: VisitRecordItem[]): BilingualSpeech {
  const houseCount = countUniqueHouseholds(records);
  const pendingReviewCount = records.filter((record) => record.needs_review).length;
  const completedRecords = records.filter((record) => !record.needs_review);
  const doses = Array.from(
    new Set(completedRecords.map((record) => record.dose).filter(Boolean))
  );

  const houseLabelEn = `${houseCount} ${houseCount === 1 ? "house" : "houses"} logged`;
  const recordLabelEn = `${completedRecords.length} saved ${completedRecords.length === 1 ? "record" : "records"}`;
  const doseClauseEn = doses.length > 0 ? `, including ${formatEnglishList(doses)}` : "";
  const reviewClauseEn =
    pendingReviewCount > 0
      ? `${pendingReviewCount} unclear audio ${pendingReviewCount === 1 ? "note" : "notes"} pending review.`
      : "No unclear audio pending review.";

  const knNum = KANNADA_SCRIPT_NUMBERS[houseCount] ?? String(houseCount);
  const knHouse = houseCount === 1 ? "ಒಂದು ಮನೆ" : `${knNum} ಮನೆಗಳು`;
  const doseClauseKn = doses.length > 0 ? `: ${doses.join(", ")}` : "";
  const reviewClauseKn =
    pendingReviewCount > 0
      ? `${pendingReviewCount} ಆಡಿಯೋ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ.`
      : "ಯಾವುದೇ ಆಡಿಯೋ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇಲ್ಲ.";

  return {
    en: `Today: ${houseLabelEn}, ${recordLabelEn}${doseClauseEn}. ${reviewClauseEn}`,
    kn: `ಇಂದು ${knHouse}, ${completedRecords.length} ದಾಖಲೆಗಳು${doseClauseKn}. ${reviewClauseKn}`,
  };
}

/** Builds a pure English summary string for day-summary voice readout. */
export function buildDaySummarySpeech(records: VisitRecordItem[]): string {
  return buildDaySummarySpeechBilingual(records).en;
}

/** Converts a confirmed VisitDraft into flat VisitRecordItem rows for ledger storage and CSV export. */
export function draftToVisitRecords(draft: VisitDraft): VisitRecordItem[] {
  const createdAt = new Date().toISOString();
  const entries =
    draft.entries.length > 0
      ? draft.entries
      : [
          {
            member_name: draft.member_name || "Household Member",
            event_type: "Home Visit",
            dose: "General Checkup",
            follow_up_date: draft.follow_up_date || "Tomorrow",
          },
        ];

  return entries.map((entry, index) => ({
    id: `${draft.visitId}-${index + 1}-${Math.random().toString(36).slice(2, 6)}`,
    visitId: draft.visitId,
    date: draft.date,
    household: draft.household,
    member_name: entry.member_name,
    event_type: entry.event_type,
    dose: entry.dose,
    follow_up_date: entry.follow_up_date || draft.follow_up_date || "Tomorrow",
    needs_review: false,
    children_count: draft.children_count,
    transcription: draft.transcription,
    ...(draft.rawTranscription ? { rawTranscription: draft.rawTranscription } : {}),
    source: draft.source,
    createdAt,
  }));
}

/** Creates a lightweight metadata-only unclear-audio VisitRecordItem (no audio blob). */
export function createUnclearVisitRecord(
  transcription = "Audio unclear — saved for review",
  rawTranscription?: string
): VisitRecordItem {
  const today = getTodayIsoDate();
  return {
    id: createId("unclear"),
    visitId: createId("visit"),
    date: today,
    household: "Unclear Audio Note",
    member_name: "Pending Review",
    event_type: "Audio Note",
    dose: "Audio Unclear",
    follow_up_date: "Pending",
    needs_review: true,
    transcription,
    ...(rawTranscription ? { rawTranscription } : {}),
    source: "unclear",
    createdAt: new Date().toISOString(),
  };
}

/** Converts an unclear VisitRecordItem (needs_review: true) into an editable VisitDraft for review & resolution. */
export function unclearRecordToDraft(record: VisitRecordItem): VisitDraft {
  const preservedSource: DraftSource =
    record.source === "demo" || record.source === "gemini"
      ? record.source
      : "speech-recognition";

  return {
    visitId: record.visitId || createId("visit"),
    date: record.date || getTodayIsoDate(),
    household: "Field Household",
    member_name: "Household Member",
    children_count: 1,
    entries: [
      {
        member_name: "Household Member",
        event_type: "Home Visit",
        dose: "General Checkup",
        follow_up_date: "Tomorrow",
      },
    ],
    follow_up_date: "Tomorrow",
    transcription: record.transcription || "Audio unclear — saved for review",
    rawTranscription: record.rawTranscription ?? record.transcription,
    source: preservedSource,
  };
}

function escapeCsvField(value: string | number | boolean | undefined): string {
  const str = value === undefined || value === null ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Serializes VisitRecordItem rows into RFC-4180 CSV with the 7-column ASHA schema. */
export function recordsToCsv(records: VisitRecordItem[]): string {
  const rows = records.map((record) =>
    [
      record.date,
      record.household,
      record.member_name,
      record.event_type,
      record.dose,
      record.follow_up_date,
      record.needs_review ? "true" : "false",
    ]
      .map(escapeCsvField)
      .join(",")
  );
  return [CSV_HEADER, ...rows].join("\r\n");
}
