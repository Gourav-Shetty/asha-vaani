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
}

export const DEMO_VISIT_TRANSCRIPT =
  "Hubli ward naalku, Anitha aavara maneyalli ibbaru makkalu, chikkavalige polio drop kotve mattu Anitha avarige iron tablets kotve, naale follow up.";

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
  ondu: 1,
  obbaru: 1,
  obbale: 1,
  one: 1,
  single: 1,
  "ಒಂದು": 1,
  "ಒಬ್ಬರು": 1,
  "2": 2,
  ibbaru: 2,
  eradu: 2,
  erad: 2,
  two: 2,
  couple: 2,
  "ಇಬ್ಬರು": 2,
  "ಎರಡು": 2,
  "3": 3,
  moovaru: 3,
  mooru: 3,
  muru: 3,
  three: 3,
  "ಮೂವರು": 3,
  "ಮೂರು": 3,
  "4": 4,
  naalku: 4,
  naalakku: 4,
  nalku: 4,
  nalvaru: 4,
  four: 4,
  "ನಾಲ್ಕು": 4,
  "ನಾಲ್ವರು": 4,
  "5": 5,
  aidu: 5,
  aydu: 5,
  aivaru: 5,
  five: 5,
  "ಐದು": 5,
  "ಐವರು": 5,
  "6": 6,
  aaru: 6,
  aru: 6,
  six: 6,
  "ಆರು": 6,
  "7": 7,
  eelu: 7,
  elu: 7,
  yelu: 7,
  seven: 7,
  "ಏಳು": 7,
  "8": 8,
  entu: 8,
  yentu: 8,
  eight: 8,
  "ಎಂಟು": 8,
  "9": 9,
  ombattu: 9,
  nine: 9,
  "ಒಂಬತ್ತು": 9,
  "10": 10,
  hattu: 10,
  ten: 10,
  "ಹತ್ತು": 10,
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
    patterns: [/\bors(?:\s+packets?)?\b/i, /\boral\s+rehydration\b/i, /ಓಆರ್‌ಎಸ್|ಒಆರ್‌ಎಸ್|ಜೀವಜಲ/],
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

const HOUSEHOLD_KEYWORD_PATTERN =
  /\b(?:maneyalli|mane|aavara|avara|house|household|home|ward|hubli|hubballi)\b|ಮನೆ|ಮನೆಯಲ್ಲಿ|ಅವರ|ವಾರ್ಡ್|ಹುಬ್ಬಳ್ಳಿ/i;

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

function parseNumberToken(rawToken: string): number | null {
  const normalized = rawToken.trim().toLowerCase();
  return NUMBER_VALUE_MAP[normalized] ?? null;
}

function extractWardLabel(text: string): string | null {
  const hasHubli = /\bhubli\b|\bhubballi\b|ಹುಬ್ಬಳ್ಳಿ/i.test(text);
  const wardRegex =
    /(?:\bward\b|ವಾರ್ಡ್)\s*(?:no\.?|number)?\s*([0-9]{1,2}|[a-zA-Z]+|[\u0C80-\u0CFF]+)/i;
  const match = text.match(wardRegex);
  if (!match) return null;

  const rawNum = match[1];
  const mapped = parseNumberToken(rawNum);
  const wardNumber = mapped !== null ? String(mapped) : /^\d+$/.test(rawNum) ? rawNum : null;
  if (!wardNumber) return null;

  return hasHubli ? `Hubli Ward ${wardNumber}` : `Ward ${wardNumber}`;
}

function cleanCandidateName(rawName: string): string | null {
  const tokens = rawName
    .replace(/['’]s$/i, "")
    .trim()
    .split(/\s+/)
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

function isNoiseOrUnclear(trimmed: string): string | null {
  if (!trimmed) {
    return "Transcript was blank.";
  }

  for (const pattern of UNCLEAR_EXPLICIT_PATTERNS) {
    if (pattern.test(trimmed)) {
      return "Audio unclear (kelisuttilla).";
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

/**
 * Deterministically parses a Kannada/English/Kanglish ASHA visit transcript
 * into a structured VisitDraft or an unclear result.
 */
export function parseVisitTranscript(
  transcript: string,
  options: ParseVisitOptions = {}
): ParseVisitResult {
  const trimmed = typeof transcript === "string" ? transcript.trim() : "";
  const unclearReason = isNoiseOrUnclear(trimmed);
  if (unclearReason) {
    return { status: "unclear", reason: unclearReason };
  }

  const hasHouseholdSignal = HOUSEHOLD_KEYWORD_PATTERN.test(trimmed);
  const hasChildSignal =
    CHILD_KEYWORD_PATTERN.test(trimmed) || PERSON_COUNT_PATTERN.test(trimmed);
  const allTreatments = matchTreatmentsInText(trimmed);

  if (!hasHouseholdSignal && !hasChildSignal && allTreatments.length === 0) {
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

  let household = "Hubli Household";
  if (householderName && wardLabel) {
    household = `${householderName} House (${wardLabel})`;
  } else if (householderName) {
    household = `${householderName} House`;
  } else if (wardLabel) {
    household = wardLabel.includes("Hubli")
      ? `${wardLabel} Household`
      : `Hubli Household (${wardLabel})`;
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
        memberName = householderName ?? (childrenCount > 0 ? "Child" : "Household Member");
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

  const primaryMemberName = entries[0].member_name;

  return {
    status: "ok",
    draft: {
      visitId,
      date,
      household,
      member_name: primaryMemberName,
      children_count: childrenCount,
      entries,
      follow_up_date: globalFollowUp,
      transcription: trimmed,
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
  const explicitCount = extractExplicitChildCount(transcript);
  if (explicitCount !== null) return explicitCount;

  const stripped = stripCorrectionLeadIn(transcript).replace(/[.!?,;\s]+$/, "");
  if (
    !/\bward\b|ವಾರ್ಡ್/i.test(stripped) &&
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
    const customDose = toTitleCase(customDoseMatch[1]);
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
  const explicitHousehold = transcript.match(
    /\b(?:household|house\s+name)\s*(?:is|to|=|:)?\s+([A-Za-z0-9\u0C80-\u0CFF][A-Za-z0-9\s()'.,\-\u0C80-\u0CFF]{1,50})$/i
  );
  if (explicitHousehold) {
    const value = explicitHousehold[1].trim();
    if (value) {
      return /house|ward|household/i.test(value)
        ? toTitleCase(value)
        : `${toTitleCase(value)} House`;
    }
  }

  const newHouseholder = extractHouseholderName(transcript);
  const newWard = extractWardLabel(transcript);
  const existingWardMatch = currentHousehold.match(/\(([^)]*Ward[^)]*)\)/i);
  const existingNameMatch = currentHousehold.match(/^(.+?)\s+House\b/i);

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
  const trimmed = typeof transcript === "string" ? transcript.trim() : "";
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

/** Detects spoken confirmation commands ("houdhu", "ಹೌದು", "save maadi", "ಸೇವ್ ಮಾಡಿ", "yes", "confirm"). */
export function isConfirmCommand(text: string): boolean {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) return false;
  if (/\b(?:illa|no|wrong|cancel|beda|maadbeda)\b|ಇಲ್ಲ|ಬೇಡ|ಮಾಡಬೇಡ/i.test(trimmed)) {
    return false;
  }
  return (
    /\b(?:houdhu|houdu|hawdu|save\s*maadi|save\s*madi|yes|confirm)\b/i.test(trimmed) ||
    /ಹೌದು|ಸೇವ್\s*ಮಾಡಿ/.test(trimmed)
  );
}

/** Detects spoken rejection/edit commands ("illa", "ಇಲ್ಲ", "no", "wrong"). */
export function isRejectCommand(text: string): boolean {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) return false;
  return (
    /\b(?:illa|no|wrong|incorrect|beda|tappu)\b/i.test(trimmed) ||
    /(?:^|\s|[,.;!?])(?:ಇಲ್ಲ|ಬೇಡ|ತಪ್ಪು)(?:$|\s|[,.;!?])/.test(trimmed)
  );
}

/** Detects spoken day-summary commands ("dina helu", "ದಿನ ಹೇಳು", "day summary"). */
export function isSummaryCommand(text: string): boolean {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) return false;
  return (
    /\b(?:dina\s*helu|day\s*summary|today\s*summary)\b/i.test(trimmed) ||
    /ದಿನ\s*ಹೇಳು/.test(trimmed)
  );
}

function buildPreSeededRecords(): VisitRecordItem[] {
  const today = getTodayIsoDate();
  return [
    {
      id: "pre-hubli-1",
      visitId: "visit-hubli-1",
      date: today,
      household: "Lakshmi House (Hubli Ward 2)",
      member_name: "Lakshmi's Child",
      event_type: "Immunization",
      dose: "Polio Drop",
      follow_up_date: "Next Month",
      needs_review: false,
      children_count: 1,
      transcription: "Vidyanagar ward 2, Lakshmi maneyalli maguvige polio drop kotve.",
      source: "demo",
      createdAt: `${today}T08:30:00.000Z`,
    },
    {
      id: "pre-hubli-2",
      visitId: "visit-hubli-2",
      date: today,
      household: "Savitha House (Hubli Ward 5)",
      member_name: "Savitha",
      event_type: "ANC Checkup",
      dose: "ANC Checkup",
      follow_up_date: "Next Week",
      needs_review: false,
      children_count: 0,
      transcription: "Keshwapur ward 5, Savitha avarige ANC checkup maadidve.",
      source: "demo",
      createdAt: `${today}T09:05:00.000Z`,
    },
    {
      id: "pre-hubli-3",
      visitId: "visit-hubli-3",
      date: today,
      household: "Renuka House (Hubli Ward 8)",
      member_name: "Renuka's Child",
      event_type: "Immunization",
      dose: "BCG Vaccine",
      follow_up_date: "Next Week",
      needs_review: false,
      children_count: 1,
      transcription: "Gokul Road ward 8, Renuka maneyalli maguvige BCG vaccine kotve.",
      source: "demo",
      createdAt: `${today}T09:40:00.000Z`,
    },
    {
      id: "pre-hubli-4",
      visitId: "visit-hubli-4",
      date: today,
      household: "Parvathi House (Hubli Ward 11)",
      member_name: "Parvathi",
      event_type: "Supplement",
      dose: "Iron Tablets (IFA)",
      follow_up_date: "Tomorrow",
      needs_review: false,
      children_count: 2,
      transcription: "Old Hubli ward 11, Parvathi avarige iron tablets kotve.",
      source: "demo",
      createdAt: `${today}T10:15:00.000Z`,
    },
    {
      id: "pre-hubli-5",
      visitId: "visit-hubli-5",
      date: today,
      household: "Geetha House (Hubli Ward 3)",
      member_name: "Geetha's Child",
      event_type: "Treatment",
      dose: "ORS",
      follow_up_date: "Tomorrow",
      needs_review: false,
      children_count: 2,
      transcription: "Unkal ward 3, Geetha maneyalli makkalige ORS kotve.",
      source: "demo",
      createdAt: `${today}T10:50:00.000Z`,
    },
    {
      id: "pre-hubli-6",
      visitId: "visit-hubli-6",
      date: today,
      household: "Suma House (Hubli Ward 6)",
      member_name: "Suma's Child",
      event_type: "Supplement",
      dose: "Vitamin A",
      follow_up_date: "Next Month",
      needs_review: false,
      children_count: 1,
      transcription: "Deshpande Nagar ward 6, Suma maneyalli maguvige Vitamin A kotve.",
      source: "demo",
      createdAt: `${today}T11:25:00.000Z`,
    },
  ];
}

export const PRE_SEEDED_HUBLI_RECORDS: VisitRecordItem[] = buildPreSeededRecords();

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

/** Formats the Kannada TTS confirmation message for the saved unique household count. */
export function formatKannadaHouseCountSpeech(houseCount: number): string {
  if (houseCount <= 0) {
    return "Save aagide. Ee dina yaavude mane illa.";
  }
  const word = KANNADA_NUMBER_WORDS[houseCount];
  if (word) {
    const suffix = houseCount === 1 ? "mane" : "manegalu";
    return `Save aagide. Ee dina ${word} ${suffix}.`;
  }
  return `Save aagide. Ee dina ${houseCount} manegalu.`;
}

/** Builds the Kannada read-back confirmation prompt for a parsed VisitDraft. */
export function buildDraftReadbackSpeech(draft: VisitDraft): string {
  const doses = draft.entries
    .map((entry) => entry.dose.trim())
    .filter((dose) => dose.length > 0);
  const dosesSummary = doses.length > 0 ? doses.join(" mattu ") : "No treatment";
  return `${draft.household}, ${draft.children_count} makkalu, ${dosesSummary}. Sariyaagideya? Houdhu heli, athava badalayisi`;
}

/** Builds a concise Kannada/English summary string for "Dina helu" voice readout. */
export function buildDaySummarySpeech(records: VisitRecordItem[]): string {
  const houseCount = countUniqueHouseholds(records);
  const houseWord = KANNADA_NUMBER_WORDS[houseCount] ?? String(houseCount);
  const pendingReviewCount = records.filter((record) => record.needs_review).length;
  const completedRecords = records.filter((record) => !record.needs_review);
  const doses = Array.from(
    new Set(completedRecords.map((record) => record.dose).filter(Boolean))
  );
  const doseSummary = doses.length > 0 ? doses.join(", ") : "No treatments yet";
  const reviewPhrase =
    pendingReviewCount > 0
      ? `${pendingReviewCount} audio review baaki ide.`
      : "Yaavude audio review baaki illa.";

  return `Ee dina ${houseWord} manegalu, ${completedRecords.length} dakhalegalu: ${doseSummary}. ${reviewPhrase}`;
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
    source: draft.source,
    createdAt,
  }));
}

/** Creates a lightweight metadata-only unclear-audio VisitRecordItem (no audio blob). */
export function createUnclearVisitRecord(
  transcription = "Kelisuttilla — audio saved for review"
): VisitRecordItem {
  const today = getTodayIsoDate();
  return {
    id: createId("unclear"),
    visitId: createId("visit"),
    date: today,
    household: "Unclear Audio Note",
    member_name: "Pending Review",
    event_type: "Audio Note",
    dose: "Kelisuttilla",
    follow_up_date: "Pending",
    needs_review: true,
    transcription,
    source: "unclear",
    createdAt: new Date().toISOString(),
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
