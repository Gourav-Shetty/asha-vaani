"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  Home,
  Loader2,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Sparkles,
  Stethoscope,
  Trash2,
  User,
  Users,
  Volume2,
  WifiOff,
  X,
  XCircle,
} from "lucide-react";
import {
  buildDaySummarySpeech,
  buildDraftReadbackSpeech,
  countUniqueHouseholds,
  createUnclearVisitRecord,
  DEMO_VISIT_TRANSCRIPT,
  draftToVisitRecords,
  formatHouseCountSpeech,
  isConfirmCommand,
  isRejectCommand,
  isSummaryCommand,
  parseVisitTranscript,
  patchField,
  PRE_SEEDED_RECORDS,
  recordsToCsv,
  unclearRecordToDraft,
  type VisitDraft,
  type VisitRecordItem,
} from "@/lib/parser";

interface VoiceRecorderProps {
  hasGeminiKey: boolean;
}

type MicStatus = "requesting" | "ready" | "denied" | "unsupported";
type EditableField =
  | "children_count"
  | "ward"
  | "household"
  | "member_name"
  | "dose"
  | "follow_up_date";

interface ProcessAudioTranscribeOkResponse {
  status: "ok";
  transcription: string;
  rawTranscription?: string;
  draft: VisitDraft;
  source: "gemini" | "speech-recognition" | "demo";
  fallback?: boolean;
}

interface ProcessAudioUnclearResponse {
  status: "unclear";
  badge: string;
  speech: string;
  reason?: string;
  transcription?: string;
  rawTranscription?: string;
}

interface ProcessAudioPatchOkResponse {
  status: "ok";
  state: VisitDraft;
  changedFields: string[];
  matched: boolean;
}

interface ProcessAudioErrorResponse {
  status: "error";
  error: string;
}

type ProcessAudioResponse =
  | ProcessAudioTranscribeOkResponse
  | ProcessAudioUnclearResponse
  | ProcessAudioPatchOkResponse
  | ProcessAudioErrorResponse;

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionResultList {
  length: number;
  [index: number]: BrowserSpeechRecognitionResult;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: BrowserSpeechRecognitionResultList;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

type WindowWithSpeechRecognition = Window & {
  SpeechRecognition?: BrowserSpeechRecognitionConstructor;
  webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
};

const STORAGE_KEY = "ashavaani_en_records_v1";
const GREETING_TEXT = "Hello. Which house are you visiting?";
const UNCLEAR_SPEECH_TEXT = "Audio note saved for review.";
const FIELD_CHOICE_TEXT = "Which detail needs changing?";
const REVIEW_OPEN_SPEECH_TEXT =
  "Reviewing unclear audio note. Hold the mic to re-speak, or edit the fields below.";
const QUICK_CORRECTION_COMMAND = "Badalayisi, makkalu moovaru";

const EDITABLE_FIELD_CHIPS: Array<{
  key: EditableField;
  label: string;
}> = [
  { key: "children_count", label: "Children Count" },
  { key: "ward", label: "Ward" },
  { key: "household", label: "Household" },
  { key: "member_name", label: "Member" },
  { key: "dose", label: "Dose" },
  { key: "follow_up_date", label: "Follow-up" },
];

const WARD_QUICK_OPTIONS = [
  "Ward 1",
  "Ward 2",
  "Ward 3",
  "Ward 4",
  "Ward 5",
  "Ward 6",
  "Ward 7",
  "Ward 8",
];

const DOSE_QUICK_OPTIONS = [
  "Polio Drop",
  "Iron Tablets (IFA)",
  "BCG Vaccine",
  "ORS",
  "Vitamin A",
  "ANC Checkup",
];

const FOLLOW_UP_QUICK_OPTIONS = [
  "Tomorrow",
  "Day After Tomorrow",
  "Next Week",
  "Next Month",
];

const BARE_NUMBER_PATTERN =
  /^(?:\d{1,2}|[\u0CE6-\u0CEF]{1,2}|ondu|eradu|mooru|muru|naalku|nalku|aidu|aaru|eelu|entu|ombattu|hattu|one|two|three|four|five|six|seven|eight|nine|ten|ಒಂದು|ಎರಡು|ಮೂರು|ನಾಲ್ಕು|ಐದು|ಆರು|ಏಳು|ಎಂಟು|ಒಂಬತ್ತು|ಹತ್ತು)$/i;

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function formatTimestamp(isoString: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function getSpeechRecognitionCtor(): BrowserSpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as WindowWithSpeechRecognition;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function buildRecordListenSpeech(item: VisitRecordItem): string {
  if (item.needs_review || item.source === "unclear") {
    return UNCLEAR_SPEECH_TEXT;
  }
  return `${item.household}. ${item.member_name}, ${item.dose}. Follow up ${item.follow_up_date}.`;
}

function selectEnglishVoice(
  voices: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | undefined {
  const lower = (lang: string) => lang.trim().toLowerCase();
  return (
    voices.find(
      (v) => lower(v.lang) === "en-in" || lower(v.lang).startsWith("en-in")
    ) ??
    voices.find((v) => lower(v.lang) === "en-us" || lower(v.lang) === "en-gb") ??
    voices.find((v) => lower(v.lang).startsWith("en")) ??
    voices.find((v) => v.default && !lower(v.lang).startsWith("kn")) ??
    voices.find((v) => !lower(v.lang).startsWith("kn"))
  );
}

function isPlaceholderDraft(draft: VisitDraft): boolean {
  return (
    draft.household === "Field Household" &&
    draft.entries.length === 1 &&
    draft.entries[0]?.dose === "General Checkup"
  );
}

function normalizeWardCommand(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return "";
  if (/(?:\b(?:ward|word|board)\b|ವಾರ್ಡ್|ವರ್ಡ್|ವಾಡ್|ನೇ)/i.test(trimmed)) {
    return trimmed;
  }
  return `Ward ${trimmed}`;
}

export default function VoiceRecorder({ hasGeminiKey }: VoiceRecorderProps) {
  const [records, setRecords] = useState<VisitRecordItem[]>([]);
  const [micStatus, setMicStatus] = useState<MicStatus>("requesting");
  const [speechSupported, setSpeechSupported] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [lastUnclearBadge, setLastUnclearBadge] = useState<string | null>(null);

  // Two-step confirmation, patch loop & unclear review state
  const [activeDraft, setActiveDraft] = useState<VisitDraft | null>(null);
  const [reviewingRecordId, setReviewingRecordId] = useState<string | null>(null);
  const [awaitingFieldChoice, setAwaitingFieldChoice] = useState(false);
  const [selectedField, setSelectedField] = useState<EditableField | null>(null);
  const [patchedFields, setPatchedFields] = useState<string[]>([]);
  const [fieldEditInput, setFieldEditInput] = useState("");

  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const speechFinalRef = useRef("");
  const speechInterimRef = useRef("");
  const speechErrorRef = useRef<string | null>(null);
  const speechEndResolverRef = useRef<(() => void) | null>(null);
  const isRecordingRef = useRef(false);
  const isPressedRef = useRef(false);
  const lastTouchAtRef = useRef(0);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const activeDraftRef = useRef<VisitDraft | null>(null);
  const reviewingRecordIdRef = useRef<string | null>(null);
  const selectedFieldRef = useRef<EditableField | null>(null);
  const recordsRef = useRef<VisitRecordItem[]>([]);
  const draftCardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    activeDraftRef.current = activeDraft;
  }, [activeDraft]);

  useEffect(() => {
    reviewingRecordIdRef.current = reviewingRecordId;
  }, [reviewingRecordId]);

  useEffect(() => {
    selectedFieldRef.current = selectedField;
  }, [selectedField]);

  useEffect(() => {
    recordsRef.current = records;
  }, [records]);

  const houseCount = useMemo(() => countUniqueHouseholds(records), [records]);
  const pendingReviewCount = useMemo(
    () => records.filter((record) => record.needs_review).length,
    [records]
  );

  const persistRecords = useCallback((nextRecords: VisitRecordItem[]) => {
    recordsRef.current = nextRecords;
    setRecords(nextRecords);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextRecords));
    } catch {
      setErrorMessage(
        "Could not write to localStorage (storage full or blocked)."
      );
    }
  }, []);

  const speak = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) return;

    try {
      const synth = window.speechSynthesis;
      synth.cancel();

      const freshVoices = synth.getVoices();
      const availableVoices =
        freshVoices.length > 0 ? freshVoices : voicesRef.current;

      const englishVoice = selectEnglishVoice(availableVoices);
      const utterance = new SpeechSynthesisUtterance(trimmed);

      if (englishVoice) {
        utterance.voice = englishVoice;
        utterance.lang = englishVoice.lang || "en-IN";
      } else {
        utterance.lang = "en-IN";
      }

      utterance.rate = 0.95;
      synth.speak(utterance);
    } catch {
      // Never crash if browser speech synthesis fails.
    }
  }, []);

  const requestMicAccess = useCallback(async (): Promise<MediaStream | null> => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function" ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicStatus("unsupported");
      return null;
    }

    const existing = streamRef.current;
    if (
      existing &&
      existing.getAudioTracks().some((track) => track.readyState === "live")
    ) {
      setMicStatus("ready");
      return existing;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setMicStatus("ready");
      setErrorMessage(null);
      return stream;
    } catch {
      setMicStatus("denied");
      return null;
    }
  }, []);

  // Pre-seed sample households ONLY on first visit when STORAGE_KEY === null,
  // load speech voices, check SpeechRecognition support, and request mic access.
  useEffect(() => {
    setSpeechSupported(getSpeechRecognitionCtor() !== null);

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        const seeded = PRE_SEEDED_RECORDS.map((item) => ({ ...item }));
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
        recordsRef.current = seeded;
        setRecords(seeded);
      } else {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const valid = parsed as VisitRecordItem[];
          recordsRef.current = valid;
          setRecords(valid);
        }
      }
    } catch {
      // Fall back to empty list if stored JSON is malformed
    }

    void requestMicAccess();

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const synth = window.speechSynthesis;
      const syncVoices = () => {
        voicesRef.current = synth.getVoices();
      };
      syncVoices();
      synth.addEventListener("voiceschanged", syncVoices);

      return () => {
        synth.removeEventListener("voiceschanged", syncVoices);
        synth.cancel();
        recognitionRef.current?.abort?.();
        streamRef.current?.getTracks().forEach((track) => track.stop());
      };
    }

    return () => {
      recognitionRef.current?.abort?.();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [requestMicAccess]);

  // Recording elapsed timer
  useEffect(() => {
    if (!isRecording) {
      setRecordingSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRecordingSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  // Scroll Draft Confirmation Card into view when a new draft or review opens
  useEffect(() => {
    if (activeDraft && draftCardRef.current) {
      draftCardRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeDraft, reviewingRecordId]);

  const handleDaySummary = useCallback(() => {
    const summarySpeech = buildDaySummarySpeech(recordsRef.current);
    setErrorMessage(null);
    setLastUnclearBadge(null);
    setStatusBanner(summarySpeech);
    speak(summarySpeech);
  }, [speak]);

  const triggerAudioUnclear = useCallback(
    async (transcriptionNote?: string, rawSpokenNote?: string) => {
      setIsProcessing(true);
      setErrorMessage(null);
      setLastUnclearBadge("Audio Unclear");

      let resolvedSpeech = UNCLEAR_SPEECH_TEXT;
      let resolvedNote =
        transcriptionNote?.trim() || "Audio unclear — saved for review";
      let resolvedRaw = rawSpokenNote?.trim() || undefined;

      try {
        const response = await fetch("/api/process-audio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "unclear",
            ...(rawSpokenNote || transcriptionNote
              ? { browserTranscript: rawSpokenNote || transcriptionNote }
              : {}),
          }),
        });
        if (response.ok) {
          const payload = (await response.json()) as ProcessAudioUnclearResponse;
          if (payload.speech) {
            resolvedSpeech = payload.speech;
          }
          if (payload.badge) {
            setLastUnclearBadge(payload.badge);
          }
          if (payload.transcription) {
            resolvedNote = payload.transcription;
          }
          if (payload.rawTranscription) {
            resolvedRaw = payload.rawTranscription;
          }
        }
      } catch {
        // Offline fallback: save lightweight metadata locally without failing.
      } finally {
        setIsProcessing(false);
      }

      const unclearRecord = createUnclearVisitRecord(resolvedNote, resolvedRaw);
      persistRecords([unclearRecord, ...recordsRef.current]);
      setStatusBanner(resolvedSpeech);
      speak(resolvedSpeech);
    },
    [persistRecords, speak]
  );

  const openDraftForConfirmation = useCallback(
    (draft: VisitDraft, options?: { preserveReview?: boolean }) => {
      if (!options?.preserveReview) {
        reviewingRecordIdRef.current = null;
        setReviewingRecordId(null);
      }
      setActiveDraft(draft);
      setAwaitingFieldChoice(false);
      setSelectedField(null);
      setPatchedFields([]);
      setFieldEditInput("");
      setLastUnclearBadge(null);
      setErrorMessage(null);

      const readback = buildDraftReadbackSpeech(draft);
      setStatusBanner(`Draft ready: ${readback}`);
      speak(readback);
    },
    [speak]
  );

  const handleStartReview = useCallback(
    (record: VisitRecordItem) => {
      const reviewDraft = unclearRecordToDraft(record);
      reviewingRecordIdRef.current = record.id;
      setReviewingRecordId(record.id);
      setActiveDraft(reviewDraft);
      setAwaitingFieldChoice(true);
      setSelectedField(null);
      setPatchedFields([]);
      setFieldEditInput("");
      setLastUnclearBadge(null);
      setErrorMessage(null);
      setStatusBanner(REVIEW_OPEN_SPEECH_TEXT);
      speak(REVIEW_OPEN_SPEECH_TEXT);
    },
    [speak]
  );

  const handleCancelReview = useCallback(() => {
    reviewingRecordIdRef.current = null;
    setReviewingRecordId(null);
    setActiveDraft(null);
    setAwaitingFieldChoice(false);
    setSelectedField(null);
    setPatchedFields([]);
    setFieldEditInput("");
    setStatusBanner("Review cancelled.");
  }, []);

  const commitActiveDraft = useCallback(
    (draftToCommit?: VisitDraft) => {
      const target = draftToCommit ?? activeDraftRef.current;
      if (!target) return;

      const rows = draftToVisitRecords(target);
      const activeReviewId = reviewingRecordIdRef.current;

      const nextRecords = activeReviewId
        ? recordsRef.current.flatMap((rec) =>
            rec.id === activeReviewId ? rows : [rec]
          )
        : [...rows, ...recordsRef.current];

      persistRecords(nextRecords);

      const nextHouseCount = countUniqueHouseholds(nextRecords);
      const houseSpeech = formatHouseCountSpeech(nextHouseCount);
      const finalSpeech = activeReviewId
        ? `Review resolved. ${houseSpeech}`
        : houseSpeech;

      reviewingRecordIdRef.current = null;
      setReviewingRecordId(null);
      setActiveDraft(null);
      setAwaitingFieldChoice(false);
      setSelectedField(null);
      setPatchedFields([]);
      setFieldEditInput("");
      setLastUnclearBadge(null);
      setErrorMessage(null);
      setStatusBanner(finalSpeech);
      speak(finalSpeech);
    },
    [persistRecords, speak]
  );

  const triggerRejectDraft = useCallback(() => {
    if (!activeDraftRef.current) return;
    setAwaitingFieldChoice(true);
    setSelectedField(null);
    setFieldEditInput("");
    setErrorMessage(null);
    setStatusBanner(
      `${FIELD_CHOICE_TEXT} Select a field chip or speak a correction.`
    );
    speak(FIELD_CHOICE_TEXT);
  }, [speak]);

  const applyPatchToDraft = useCallback(
    async (
      draft: VisitDraft,
      correctionTranscript: string,
      audioBlob?: Blob | null
    ) => {
      const trimmed = correctionTranscript.trim();
      if (!trimmed && !(hasGeminiKey && audioBlob && audioBlob.size > 64)) {
        return;
      }

      setIsProcessing(true);
      setErrorMessage(null);

      try {
        let patchResult: {
          state: VisitDraft;
          changedFields: string[];
          matched: boolean;
        } | null = null;

        try {
          let response: Response;
          if (audioBlob && audioBlob.size > 64 && hasGeminiKey) {
            const formData = new FormData();
            formData.append("mode", "patch");
            formData.append("draftState", JSON.stringify(draft));
            if (trimmed) {
              formData.append("browserTranscript", trimmed);
            }
            formData.append("audio", audioBlob, "asha-patch.webm");
            response = await fetch("/api/process-audio", {
              method: "POST",
              body: formData,
            });
          } else {
            response = await fetch("/api/process-audio", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                mode: "patch",
                state: draft,
                transcript: trimmed,
              }),
            });
          }

          if (response.ok) {
            const payload = (await response.json()) as ProcessAudioResponse;
            if (payload.status === "ok" && "state" in payload) {
              patchResult = {
                state: payload.state,
                changedFields: payload.changedFields,
                matched: payload.matched,
              };
            }
          }
        } catch {
          // Offline fallback to deterministic patchField
          patchResult = patchField(draft, trimmed);
        }

        if (!patchResult) {
          patchResult = patchField(draft, trimmed);
        }

        if (!patchResult.matched) {
          setAwaitingFieldChoice(true);
          setStatusBanner(
            `Could not match field update from "${trimmed || "audio"}". ${FIELD_CHOICE_TEXT}`
          );
          speak(FIELD_CHOICE_TEXT);
          return;
        }

        setActiveDraft(patchResult.state);
        setAwaitingFieldChoice(false);
        setSelectedField(null);
        setFieldEditInput("");
        setPatchedFields(patchResult.changedFields);

        const updatedReadback = buildDraftReadbackSpeech(patchResult.state);
        setStatusBanner(
          `Updated ${patchResult.changedFields.join(", ")}: ${updatedReadback}`
        );
        speak(updatedReadback);
      } finally {
        setIsProcessing(false);
      }
    },
    [hasGeminiKey, speak]
  );

  const submitVisitTranscription = useCallback(
    async (options: {
      audioBlob?: Blob | null;
      browserTranscript?: string;
      preserveReview?: boolean;
    }) => {
      const audioBlob = options.audioBlob ?? null;
      const browserTranscript = (options.browserTranscript ?? "").trim();

      setIsProcessing(true);
      setErrorMessage(null);
      setLastUnclearBadge(null);
      setStatusBanner("Processing voice note...");

      try {
        let payload: ProcessAudioResponse | null = null;

        try {
          const formData = new FormData();
          formData.append("mode", "transcribe");
          if (audioBlob && audioBlob.size > 0) {
            formData.append("audio", audioBlob, "asha-voice-note.webm");
          }
          if (browserTranscript) {
            formData.append("browserTranscript", browserTranscript);
          }

          const response = await fetch("/api/process-audio", {
            method: "POST",
            body: formData,
          });
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          payload = (await response.json()) as ProcessAudioResponse;
        } catch {
          // Offline local-first fallback: parse & translate locally without failing!
          const fallbackTranscript = browserTranscript || DEMO_VISIT_TRANSCRIPT;
          const fallbackSource = browserTranscript
            ? "speech-recognition"
            : "demo";
          const localParsed = parseVisitTranscript(fallbackTranscript, {
            source: fallbackSource,
          });
          if (localParsed.status === "unclear") {
            payload = {
              status: "unclear",
              badge: "Audio Unclear",
              speech: UNCLEAR_SPEECH_TEXT,
              reason: localParsed.reason,
              transcription: "Audio unclear — saved for review",
              rawTranscription: fallbackTranscript,
            };
          } else {
            payload = {
              status: "ok",
              transcription: localParsed.draft.transcription,
              rawTranscription: localParsed.draft.rawTranscription,
              draft: localParsed.draft,
              source: fallbackSource,
            };
          }
        }

        if (!payload) {
          return;
        }

        if (payload.status === "unclear") {
          if (options.preserveReview) {
            setStatusBanner(
              `Speech unclear while reviewing. ${REVIEW_OPEN_SPEECH_TEXT}`
            );
            speak(REVIEW_OPEN_SPEECH_TEXT);
            return;
          }
          setIsProcessing(false);
          await triggerAudioUnclear(
            payload.transcription || "Audio unclear — saved for review",
            payload.rawTranscription || browserTranscript || undefined
          );
          return;
        }

        if (payload.status === "ok" && "draft" in payload) {
          const existingDraft = activeDraftRef.current;
          const draft: VisitDraft = {
            ...payload.draft,
            ...(options.preserveReview && existingDraft
              ? {
                  visitId: existingDraft.visitId,
                  date: existingDraft.date,
                }
              : {}),
            transcription: payload.draft.transcription || payload.transcription,
            ...(payload.draft.rawTranscription || payload.rawTranscription
              ? {
                  rawTranscription:
                    payload.draft.rawTranscription ?? payload.rawTranscription,
                }
              : {}),
          };
          openDraftForConfirmation(draft, {
            preserveReview: options.preserveReview,
          });
        }
      } catch {
        setErrorMessage(
          "Could not process voice note. Please use Demo or Couldn't Hear."
        );
        setStatusBanner(null);
      } finally {
        setIsProcessing(false);
      }
    },
    [openDraftForConfirmation, speak, triggerAudioUnclear]
  );

  const processCapturedVoice = useCallback(
    async (
      audioBlob: Blob | null,
      transcript: string,
      speechError: string | null
    ) => {
      const cleaned = transcript.trim();
      const currentDraft = activeDraftRef.current;
      const isReviewing = reviewingRecordIdRef.current !== null;

      // Active draft confirmation / patch / review loop takes precedence
      if (currentDraft) {
        if (cleaned) {
          if (isConfirmCommand(cleaned)) {
            commitActiveDraft(currentDraft);
            return;
          }

          // If Ward chip is open and user speaks a bare number like "6" or "six"
          const effectiveCommand =
            selectedFieldRef.current === "ward" &&
            BARE_NUMBER_PATTERN.test(cleaned)
              ? normalizeWardCommand(cleaned)
              : cleaned;

          const directPatch = patchField(currentDraft, effectiveCommand);

          // During unclear-audio review, check parseVisitTranscript when the draft
          // is still placeholder-like OR when full visit terms are spoken and
          // patchField didn't match (or both household + treatment are present).
          if (isReviewing) {
            const reparsed = parseVisitTranscript(cleaned, {
              source: "speech-recognition",
              visitId: currentDraft.visitId,
              date: currentDraft.date,
            });

            if (reparsed.status === "ok") {
              const hasRichHousehold =
                reparsed.draft.household !== "Field Household";
              const hasRealTreatment = reparsed.draft.entries.some(
                (entry) => entry.dose !== "General Checkup"
              );
              const shouldReplaceFromReparse =
                (isPlaceholderDraft(currentDraft) &&
                  (hasRichHousehold || hasRealTreatment)) ||
                (!directPatch.matched && (hasRichHousehold || hasRealTreatment)) ||
                (hasRichHousehold && hasRealTreatment);

              if (shouldReplaceFromReparse) {
                await submitVisitTranscription({
                  audioBlob,
                  browserTranscript: cleaned,
                  preserveReview: true,
                });
                return;
              }
            }
          }

          // Check patchField BEFORE isRejectCommand so phrases like
          // "change children to 3" or "word 6" apply directly instead of prompting.
          if (directPatch.matched) {
            await applyPatchToDraft(currentDraft, effectiveCommand, audioBlob);
            return;
          }
          if (isRejectCommand(cleaned)) {
            triggerRejectDraft();
            return;
          }
          await applyPatchToDraft(currentDraft, effectiveCommand, audioBlob);
          return;
        }

        if (hasGeminiKey && audioBlob && audioBlob.size > 64) {
          if (isReviewing && isPlaceholderDraft(currentDraft)) {
            await submitVisitTranscription({
              audioBlob,
              browserTranscript: "",
              preserveReview: true,
            });
          } else {
            await applyPatchToDraft(currentDraft, "", audioBlob);
          }
          return;
        }

        setStatusBanner(
          isReviewing
            ? "Voice not heard. Hold mic to re-speak or edit the fields below."
            : "Voice command not heard. Tap Confirm & Save, No, Edit, or a quick change."
        );
        return;
      }

      // Idle spoken command: "Day Summary"
      if (cleaned && isSummaryCommand(cleaned)) {
        handleDaySummary();
        return;
      }

      // Normal transcription path (Gemini audio or SpeechRecognition transcript)
      if (cleaned || (hasGeminiKey && audioBlob && audioBlob.size > 64)) {
        await submitVisitTranscription({
          audioBlob,
          browserTranscript: cleaned,
        });
        return;
      }

      // Unclear / empty speech when keyless
      if (speechError === "no-speech" || speechError === "audio-capture") {
        await triggerAudioUnclear("Audio unclear — quiet or unrecognized speech");
        return;
      }

      setStatusBanner(
        hasGeminiKey
          ? "No speech captured — hold longer or tap Demo / Couldn't Hear."
          : "AI transcription not configured — use Demo or speak clearly in Chrome."
      );
    },
    [
      applyPatchToDraft,
      commitActiveDraft,
      handleDaySummary,
      hasGeminiKey,
      submitVisitTranscription,
      triggerAudioUnclear,
      triggerRejectDraft,
    ]
  );

  const stopRecording = useCallback(() => {
    isPressedRef.current = false;
    if (!isRecordingRef.current) return;

    isRecordingRef.current = false;
    setIsRecording(false);

    const recorder = mediaRecorderRef.current;
    const recognition = recognitionRef.current;

    const recorderPromise = new Promise<Blob | null>((resolve) => {
      if (!recorder || recorder.state === "inactive") {
        resolve(null);
        return;
      }
      recorder.onstop = () => {
        const type = recorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type });
        audioChunksRef.current = [];
        resolve(blob);
      };
      try {
        recorder.stop();
      } catch {
        resolve(null);
      }
    });

    const speechPromise = new Promise<void>((resolve) => {
      if (!recognition) {
        resolve();
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        speechEndResolverRef.current = null;
        resolve();
      };
      speechEndResolverRef.current = finish;
      window.setTimeout(finish, 700);
      try {
        recognition.stop();
      } catch {
        finish();
      }
    });

    void Promise.all([recorderPromise, speechPromise]).then(([blob]) => {
      const combined = [speechFinalRef.current, speechInterimRef.current]
        .filter(Boolean)
        .join(" ")
        .trim();
      const err = speechErrorRef.current;
      recognitionRef.current = null;
      setLiveTranscript("");
      void processCapturedVoice(blob, combined, err);
    });
  }, [processCapturedVoice]);

  // Global release listeners so dragging finger off button still stops recording cleanly
  useEffect(() => {
    if (!isRecording) return;

    const handleGlobalRelease = () => {
      stopRecording();
    };

    window.addEventListener("mouseup", handleGlobalRelease);
    window.addEventListener("touchend", handleGlobalRelease);
    window.addEventListener("touchcancel", handleGlobalRelease);

    return () => {
      window.removeEventListener("mouseup", handleGlobalRelease);
      window.removeEventListener("touchend", handleGlobalRelease);
      window.removeEventListener("touchcancel", handleGlobalRelease);
    };
  }, [isRecording, stopRecording]);

  const startRecording = useCallback(async () => {
    if (isProcessing || isRecordingRef.current) return;

    isPressedRef.current = true;
    setErrorMessage(null);
    setStatusBanner(null);
    setLastUnclearBadge(null);
    speechFinalRef.current = "";
    speechInterimRef.current = "";
    speechErrorRef.current = null;
    setLiveTranscript("");

    const SpeechCtor = getSpeechRecognitionCtor();
    const stream = await requestMicAccess();

    if (!isPressedRef.current) {
      return;
    }

    if (!stream && !SpeechCtor) {
      setErrorMessage(
        "Microphone permission is blocked or unavailable. Use Demo (Polio + Iron) or Couldn't Hear below."
      );
      return;
    }

    let startedAnyCapture = false;

    if (stream) {
      try {
        const mimeType = pickSupportedMimeType();
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

        audioChunksRef.current = [];
        recorder.ondataavailable = (event: BlobEvent) => {
          if (event.data && event.data.size > 0) {
            audioChunksRef.current.push(event.data);
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start();
        startedAnyCapture = true;
      } catch {
        mediaRecorderRef.current = null;
      }
    }

    if (SpeechCtor) {
      try {
        const recognition = new SpeechCtor();
        recognition.lang = "kn-IN";
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
          let finalText = "";
          let interimText = "";
          for (let i = 0; i < event.results.length; i += 1) {
            const res = event.results[i];
            const piece = res?.[0]?.transcript ?? "";
            if (!piece) continue;
            if (res.isFinal) {
              finalText += (finalText ? " " : "") + piece.trim();
            } else {
              interimText += (interimText ? " " : "") + piece.trim();
            }
          }
          speechFinalRef.current = finalText.trim();
          speechInterimRef.current = interimText.trim();
          setLiveTranscript(
            [speechFinalRef.current, speechInterimRef.current]
              .filter(Boolean)
              .join(" ")
          );
        };

        recognition.onerror = (event: { error?: string }) => {
          speechErrorRef.current = event.error ?? "unknown";
        };

        recognition.onend = () => {
          speechEndResolverRef.current?.();
        };

        recognitionRef.current = recognition;
        recognition.start();
        startedAnyCapture = true;
      } catch {
        recognitionRef.current = null;
      }
    }

    if (startedAnyCapture) {
      isRecordingRef.current = true;
      setIsRecording(true);
    } else {
      setErrorMessage("Unable to start audio recording on this device.");
    }
  }, [isProcessing, requestMicAccess]);

  const handleTouchStart = (e: React.TouchEvent<HTMLButtonElement>) => {
    lastTouchAtRef.current = Date.now();
    e.preventDefault();
    void startRecording();
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLButtonElement>) => {
    lastTouchAtRef.current = Date.now();
    e.preventDefault();
    stopRecording();
  };

  const handleMouseDown = () => {
    if (Date.now() - lastTouchAtRef.current < 700) return;
    void startRecording();
  };

  const handleMouseUp = () => {
    if (Date.now() - lastTouchAtRef.current < 700) return;
    stopRecording();
  };

  const handleDemoVisit = () => {
    if (isProcessing || isRecording) return;
    void submitVisitTranscription({ audioBlob: null, browserTranscript: "" });
  };

  const handleCouldntHearButton = () => {
    if (isProcessing || isRecording) return;
    void triggerAudioUnclear();
  };

  const handleSelectFieldChip = (field: EditableField) => {
    if (!activeDraft) return;
    setSelectedField(field);
    if (field === "children_count") {
      setFieldEditInput(String(activeDraft.children_count));
    } else if (field === "ward") {
      const wardMatch = activeDraft.household.match(/Ward\s+([A-Za-z0-9]+)/i);
      setFieldEditInput(wardMatch ? `Ward ${wardMatch[1]}` : "");
    } else if (field === "member_name") {
      setFieldEditInput(activeDraft.member_name);
    } else if (field === "dose") {
      setFieldEditInput(activeDraft.entries[0]?.dose ?? "");
    } else if (field === "follow_up_date") {
      setFieldEditInput(activeDraft.follow_up_date);
    } else {
      setFieldEditInput(activeDraft.household);
    }
  };

  const handleFieldPatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDraft || !selectedField) return;
    const raw = fieldEditInput.trim();
    if (!raw) return;

    let command = raw;
    if (selectedField === "children_count") {
      command = `children ${raw}`;
    } else if (selectedField === "ward") {
      command = normalizeWardCommand(raw);
    } else if (selectedField === "member_name") {
      command = `member name: ${raw}`;
    } else if (selectedField === "dose") {
      command = `dose: ${raw}`;
    } else if (selectedField === "follow_up_date") {
      command = `follow_up: ${raw}`;
    } else if (selectedField === "household") {
      command = `household: ${raw}`;
    }

    void applyPatchToDraft(activeDraft, command);
  };

  const handleResetPreSeeded = () => {
    const fresh = PRE_SEEDED_RECORDS.map((item) => ({ ...item }));
    persistRecords(fresh);
    reviewingRecordIdRef.current = null;
    setReviewingRecordId(null);
    setActiveDraft(null);
    setAwaitingFieldChoice(false);
    setSelectedField(null);
    setPatchedFields([]);
    setLastUnclearBadge(null);
    setErrorMessage(null);
    setStatusBanner("Reset to 6 sample households.");
  };

  const handleClearAll = () => {
    persistRecords([]);
    reviewingRecordIdRef.current = null;
    setReviewingRecordId(null);
    setActiveDraft(null);
    setAwaitingFieldChoice(false);
    setSelectedField(null);
    setPatchedFields([]);
    setLastUnclearBadge(null);
    setErrorMessage(null);
    setStatusBanner("All local records cleared.");
  };

  const handleDeleteRecord = (id: string) => {
    if (reviewingRecordIdRef.current === id) {
      reviewingRecordIdRef.current = null;
      setReviewingRecordId(null);
      setActiveDraft(null);
      setAwaitingFieldChoice(false);
      setSelectedField(null);
      setPatchedFields([]);
    }
    persistRecords(records.filter((item) => item.id !== id));
  };

  const handleExportCsv = () => {
    const csv = recordsToCsv(records);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ashavaani-records.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusBanner(`Exported ${records.length} row(s) to ashavaani-records.csv`);
  };

  const isReviewMode = reviewingRecordId !== null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Greeting Bar with Pure English TTS Replay */}
      <section
        aria-label="Voice Greeting"
        className="border-b border-slate-200 bg-white px-4 py-3"
      >
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5">
          <p className="min-w-0 text-sm font-extrabold leading-snug text-slate-950">
            {GREETING_TEXT}
          </p>
          <button
            type="button"
            onClick={() => speak(GREETING_TEXT)}
            aria-label="Replay voice greeting"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800 active:scale-95"
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            <span>Listen</span>
          </button>
        </div>

        {/* Status Indicators Strip */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-[11px] font-extrabold text-slate-900">
            <WifiOff className="h-3 w-3 shrink-0 text-slate-700" aria-hidden="true" />
            <span>Offline • Sync Later</span>
          </span>

          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-950">
            <Home className="h-3 w-3 text-emerald-800" aria-hidden="true" />
            {houseCount} {houseCount === 1 ? "House" : "Houses"}
          </span>

          {pendingReviewCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-100 px-2.5 py-1 text-[11px] font-extrabold text-amber-950">
              <AlertCircle className="h-3 w-3 text-amber-800" aria-hidden="true" />
              <span>{pendingReviewCount} Audio Unclear</span>
            </span>
          )}

          {!hasGeminiKey ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950">
              AI transcription not configured — use Demo.
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Gemini Audio Active
            </span>
          )}
        </div>
      </section>

      {/* Center Scrollable Workspace: Draft Confirmation + Feedback + Ledger */}
      <section
        aria-label="Saved Records and Draft Review"
        className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5"
      >
        {/* Two-Step Draft Confirmation / Unclear Audio Review Card */}
        {activeDraft && (
          <article
            ref={draftCardRef}
            aria-label="Draft Visit Confirmation"
            className={`space-y-3 rounded-2xl border-2 bg-white p-4 shadow-md ring-4 ${
              isReviewMode
                ? "border-amber-500 ring-amber-100"
                : "border-emerald-700 ring-emerald-100"
            }`}
          >
            <div className="space-y-2 border-b border-slate-200 pb-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${
                    isReviewMode
                      ? "bg-amber-400 text-slate-950"
                      : "bg-emerald-700 text-white"
                  }`}
                >
                  {isReviewMode
                    ? "Reviewing Unclear Audio • Needs Review"
                    : "Draft Review"}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {isReviewMode && (
                    <button
                      type="button"
                      onClick={handleCancelReview}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-800 transition hover:bg-slate-100 active:scale-95"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Cancel Review</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => speak(buildDraftReadbackSpeech(activeDraft))}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-extrabold text-slate-900 transition hover:bg-emerald-50 active:scale-95"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Read Back</span>
                  </button>
                </div>
              </div>

              <div>
                <h2 className="text-base font-extrabold leading-snug text-slate-950">
                  {activeDraft.household}
                </h2>
                <p className="text-xs font-semibold text-slate-600">
                  {activeDraft.date} • Source: {activeDraft.source}
                </p>
              </div>
            </div>

            {/* Structured Draft Fields */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div
                className={`rounded-xl border p-2.5 ${
                  patchedFields.includes("children_count")
                    ? "border-emerald-500 bg-emerald-50"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <p className="flex items-center gap-1 font-bold text-slate-600">
                  <Users className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  Children Count
                </p>
                <p className="mt-0.5 text-base font-extrabold text-slate-950">
                  {activeDraft.children_count}{" "}
                  {activeDraft.children_count === 1 ? "child" : "children"}
                </p>
              </div>

              <div
                className={`rounded-xl border p-2.5 ${
                  patchedFields.includes("follow_up_date")
                    ? "border-emerald-500 bg-emerald-50"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <p className="flex items-center gap-1 font-bold text-slate-600">
                  <CalendarClock className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                  Follow-up
                </p>
                <p className="mt-0.5 text-sm font-extrabold text-slate-950">
                  {activeDraft.follow_up_date}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              {activeDraft.entries.map((entry, idx) => (
                <div
                  key={`draft-entry-${idx}`}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 text-xs ${
                    patchedFields.includes("dose") ||
                    patchedFields.includes("member_name")
                      ? "border-emerald-500 bg-emerald-50"
                      : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <div>
                    <p className="font-extrabold text-slate-950">
                      {entry.member_name}
                    </p>
                    <p className="font-semibold text-slate-600">
                      {entry.event_type} • Follow-up: {entry.follow_up_date}
                    </p>
                  </div>
                  <span className="rounded-lg bg-emerald-800 px-2.5 py-1 text-xs font-extrabold text-white">
                    {entry.dose}
                  </span>
                </div>
              ))}
            </div>

            {patchedFields.length > 0 && (
              <p className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-extrabold text-emerald-900">
                Updated field(s): {patchedFields.join(", ")}
              </p>
            )}

            {/* Primary English Translation + Optional Heard (Kannada) */}
            <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <p className="font-semibold text-slate-900">
                &ldquo;{activeDraft.transcription}&rdquo;
              </p>
              {activeDraft.rawTranscription &&
                activeDraft.rawTranscription !== activeDraft.transcription && (
                  <p className="text-[11px] font-medium text-slate-600">
                    Heard (Kannada): {activeDraft.rawTranscription}
                  </p>
                )}
            </div>

            {/* Primary Draft Confirmation Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => commitActiveDraft(activeDraft)}
                disabled={isProcessing}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isReviewMode ? "Confirm & Resolve" : "Confirm & Save"}
                </span>
              </button>

              <button
                type="button"
                onClick={triggerRejectDraft}
                disabled={isProcessing}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-amber-500 bg-amber-100 px-3 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-amber-200 active:scale-[0.98] disabled:opacity-50"
              >
                <XCircle className="h-4 w-4 shrink-0 text-amber-900" aria-hidden="true" />
                <span>No, Edit</span>
              </button>
            </div>

            {/* Field Choice Prompt & Highlighted Editable Chips */}
            <div
              className={`space-y-2 rounded-xl border p-3 transition ${
                awaitingFieldChoice
                  ? "border-amber-500 bg-amber-50 ring-2 ring-amber-300"
                  : "border-slate-200 bg-slate-50"
              }`}
            >
              <p className="text-xs font-extrabold text-slate-950">
                {awaitingFieldChoice
                  ? FIELD_CHOICE_TEXT
                  : "Quick edit or voice correction:"}
              </p>

              {/* Editable Field Chips */}
              <div className="flex flex-wrap gap-1.5">
                {EDITABLE_FIELD_CHIPS.map((chip) => {
                  const isSelected = selectedField === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => handleSelectFieldChip(chip.key)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-extrabold transition active:scale-95 ${
                        isSelected
                          ? "border-emerald-700 bg-emerald-700 text-white"
                          : awaitingFieldChoice
                            ? "border-amber-600 bg-white text-slate-950 ring-1 ring-amber-400 hover:bg-amber-100"
                            : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                      }`}
                    >
                      <Edit3 className="h-3 w-3" aria-hidden="true" />
                      <span>{chip.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Quick Correction Pill */}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    void applyPatchToDraft(activeDraft, QUICK_CORRECTION_COMMAND)
                  }
                  disabled={isProcessing}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700 bg-emerald-100 px-3 py-1.5 text-xs font-extrabold text-emerald-950 transition hover:bg-emerald-200 active:scale-95 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-800" aria-hidden="true" />
                  <span>Change children to 3</span>
                </button>
              </div>

              {/* Inline Chip Editor when Kavitha taps a specific field chip */}
              {selectedField && (
                <form
                  onSubmit={handleFieldPatchSubmit}
                  className="space-y-2 rounded-xl border border-slate-300 bg-white p-2.5"
                >
                  {selectedField === "children_count" && (
                    <div className="flex flex-wrap gap-1.5">
                      {[1, 2, 3, 4, 5].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() =>
                            void applyPatchToDraft(activeDraft, `children ${num}`)
                          }
                          className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-extrabold text-slate-900 hover:bg-emerald-100"
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  )}

                  {selectedField === "ward" && (
                    <div className="flex flex-wrap gap-1.5">
                      {WARD_QUICK_OPTIONS.map((wardOption) => (
                        <button
                          key={wardOption}
                          type="button"
                          onClick={() =>
                            void applyPatchToDraft(activeDraft, wardOption)
                          }
                          className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-900 hover:bg-emerald-100"
                        >
                          {wardOption}
                        </button>
                      ))}
                    </div>
                  )}

                  {selectedField === "dose" && (
                    <div className="flex flex-wrap gap-1.5">
                      {DOSE_QUICK_OPTIONS.map((doseOption) => (
                        <button
                          key={doseOption}
                          type="button"
                          onClick={() =>
                            void applyPatchToDraft(
                              activeDraft,
                              `dose: ${doseOption}`
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-900 hover:bg-emerald-100"
                        >
                          {doseOption}
                        </button>
                      ))}
                    </div>
                  )}

                  {selectedField === "follow_up_date" && (
                    <div className="flex flex-wrap gap-1.5">
                      {FOLLOW_UP_QUICK_OPTIONS.map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() =>
                            void applyPatchToDraft(
                              activeDraft,
                              `follow_up: ${option}`
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-900 hover:bg-emerald-100"
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={fieldEditInput}
                      onChange={(e) => setFieldEditInput(e.target.value)}
                      placeholder={
                        selectedField === "ward"
                          ? "Enter ward number (e.g. Ward 6)..."
                          : selectedField === "member_name"
                            ? "Enter member name..."
                            : `Update ${selectedField}...`
                      }
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-950 focus:border-emerald-700 focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isProcessing}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      Apply
                    </button>
                  </div>
                </form>
              )}
            </div>
          </article>
        )}

        {/* Inline Feedback Banners */}
        {lastUnclearBadge && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl border-2 border-amber-400 bg-amber-100 px-3.5 py-2.5 text-xs text-slate-950"
          >
            <div className="flex items-center gap-2">
              <AlertCircle
                className="h-4 w-4 shrink-0 text-amber-800"
                aria-hidden="true"
              />
              <span className="font-extrabold">{UNCLEAR_SPEECH_TEXT}</span>
            </div>
            <span className="shrink-0 rounded-full bg-amber-900 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
              {lastUnclearBadge}
            </span>
          </div>
        )}

        {statusBanner && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-950"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <span>{statusBanner}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-900"
          >
            {errorMessage}
          </div>
        )}

        {/* Ledger Header & Actions: Day Summary, Export CSV, Reset (6), Clear */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList
                className="h-5 w-5 text-emerald-700"
                aria-hidden="true"
              />
              <h2 className="text-base font-extrabold leading-tight text-slate-950">
                Saved Records
              </h2>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-extrabold text-emerald-900">
                {records.length}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleDaySummary}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-700 px-3 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800 active:scale-95"
            >
              <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Day Summary</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400 bg-white px-3 py-2 text-xs font-extrabold text-slate-900 shadow-xs transition hover:bg-slate-100 active:scale-95"
            >
              <Download className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={handleResetPreSeeded}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-100 active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset (6)</span>
            </button>

            {records.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-rose-50 hover:text-rose-800 active:scale-95"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Ledger Cards (7-Column Schema + Review & Resolve + Listen + Delete) */}
        {records.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white px-5 py-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-800">
              <Mic className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900">
              No saved records yet
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Hold the mic to speak in Kannada, tap Demo (Polio + Iron), or tap
              Reset (6) to load sample households.
            </p>
          </div>
        ) : (
          <ul className="space-y-3 pb-2">
            {records.map((item) => {
              const isUnclear = item.needs_review || item.source === "unclear";
              const isBeingReviewed = reviewingRecordId === item.id;
              return (
                <li
                  key={item.id}
                  className={`rounded-2xl border-2 bg-white p-3.5 shadow-xs ${
                    isBeingReviewed
                      ? "border-amber-600 bg-amber-50/80 ring-2 ring-amber-300"
                      : isUnclear
                        ? "border-amber-400 bg-amber-50/40"
                        : "border-slate-200"
                  }`}
                >
                  {/* Card Top Row: Date, Badges, Listen, Delete + Full-width Household */}
                  <div className="mb-2.5 space-y-1.5 border-b border-slate-200 pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-extrabold text-slate-900">
                          {item.date}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {formatTimestamp(item.createdAt)}
                        </span>
                        {isUnclear ? (
                          <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-extrabold text-slate-950">
                            Audio Unclear
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-900">
                            Verified
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => speak(buildRecordListenSpeech(item))}
                          aria-label={`Listen to ${item.household}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-extrabold text-slate-900 transition hover:bg-emerald-50 hover:text-emerald-900 active:scale-95"
                        >
                          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Listen</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRecord(item.id)}
                          aria-label={`Delete ${item.household}`}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-700 active:scale-95"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex min-w-0 items-center gap-1 text-sm font-extrabold text-slate-950">
                        <Home
                          className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.household}</span>
                      </p>
                      {isUnclear && (
                        <button
                          type="button"
                          onClick={() => handleStartReview(item)}
                          disabled={isProcessing || isRecording}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-600 bg-amber-300 px-2.5 py-1 text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-amber-400 active:scale-95 disabled:opacity-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Review &amp; Resolve</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* All 7 Columns Structured Details */}
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs ring-1 ring-slate-200/80">
                    <div className="flex items-start gap-1.5">
                      <User
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-bold text-slate-500">Member</p>
                        <p className="font-extrabold text-slate-950">
                          {item.member_name}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-1.5">
                      <Stethoscope
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-bold text-slate-500">Event Type</p>
                        <p className="font-extrabold text-slate-950">
                          {item.event_type}
                        </p>
                      </div>
                    </div>

                    <div>
                      <p className="font-bold text-slate-500">Dose</p>
                      <p
                        className={`font-extrabold ${
                          isUnclear ? "text-amber-900" : "text-emerald-900"
                        }`}
                      >
                        {item.dose}
                      </p>
                    </div>

                    <div>
                      <p className="font-bold text-slate-500">Follow-up</p>
                      <p className="font-extrabold text-slate-950">
                        {item.follow_up_date}
                      </p>
                    </div>

                    <div>
                      <p className="font-bold text-slate-500">Needs Review</p>
                      <p className="font-extrabold text-slate-900">
                        {item.needs_review ? "true" : "false"}
                      </p>
                    </div>

                    {typeof item.children_count === "number" && (
                      <div>
                        <p className="font-bold text-slate-500">Children</p>
                        <p className="font-extrabold text-slate-900">
                          {item.children_count}{" "}
                          {item.children_count === 1 ? "child" : "children"}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Primary English Translation + Optional Heard (Kannada) */}
                  <div className="mt-2 space-y-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
                    <p className="font-semibold text-slate-800">
                      &ldquo;{item.transcription}&rdquo;
                    </p>
                    {item.rawTranscription &&
                      item.rawTranscription !== item.transcription && (
                        <p className="text-[11px] font-medium text-slate-500">
                          Heard (Kannada): {item.rawTranscription}
                        </p>
                      )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Bottom Sticky Thumb-Friendly Hold-to-Talk + Demo + Couldn't Hear Dock */}
      <footer className="sticky bottom-0 z-20 border-t-2 border-slate-200 bg-white px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(15,23,42,0.08)]">
        {/* Live Recording Waveform & Live Transcript Strip */}
        <div className="mb-2.5 flex min-h-7 flex-col items-center justify-center gap-1">
          {isRecording ? (
            <>
              <div className="flex items-center gap-3 rounded-full bg-rose-50 px-4 py-1.5 ring-1 ring-rose-300">
                <div className="flex h-4 items-center gap-1" aria-hidden="true">
                  {[0, 120, 240, 150, 60].map((delayMs, idx) => (
                    <span
                      key={idx}
                      style={{ animationDelay: `${delayMs}ms` }}
                      className="animate-voice-wave h-4 w-1 rounded-full bg-rose-600"
                    />
                  ))}
                </div>
                <span className="text-xs font-extrabold text-rose-800">
                  Listening ({formatDuration(recordingSeconds)}) • Release
                </span>
              </div>
              {liveTranscript && (
                <p className="max-w-full truncate rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">
                  {liveTranscript}
                </p>
              )}
            </>
          ) : isProcessing ? (
            <div className="flex items-center gap-2 rounded-full bg-emerald-50 px-4 py-1.5 ring-1 ring-emerald-300">
              <Loader2
                className="h-4 w-4 animate-spin text-emerald-700"
                aria-hidden="true"
              />
              <span className="text-xs font-extrabold text-emerald-900">
                Processing voice note...
              </span>
            </div>
          ) : (
            <p className="text-center text-xs font-extrabold text-slate-900">
              {isReviewMode
                ? "Hold mic: re-speak visit or say Yes to resolve"
                : activeDraft
                  ? 'Hold mic: say "Yes", "No", or a correction'
                  : "Hold to Talk (Speak in Kannada / ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡಿ)"}{" "}
              {speechSupported && (
                <span className="font-bold text-emerald-700">(kn-IN)</span>
              )}
            </p>
          )}
        </div>

        {/* Hold-to-Talk Mic + Always-Visible Demo & Couldn't Hear Triggers */}
        <div className="flex items-center justify-between gap-2.5">
          {/* Path 2: Always-visible Demo button */}
          <button
            type="button"
            onClick={handleDemoVisit}
            disabled={isProcessing || isRecording}
            className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-slate-900 px-3 py-2 text-center text-xs font-extrabold text-white shadow-sm transition hover:bg-slate-800 active:scale-95 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
            <span className="leading-tight">Demo (Polio + Iron)</span>
          </button>

          {/* Path 1: Massive Center Hold-to-Talk Button */}
          <div className="relative flex shrink-0 items-center justify-center">
            {isRecording && (
              <span
                aria-hidden="true"
                className="animate-mic-ripple pointer-events-none absolute inset-0 rounded-full bg-rose-500"
              />
            )}
            <button
              type="button"
              onMouseDown={handleMouseDown}
              onMouseUp={handleMouseUp}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={stopRecording}
              onContextMenu={(e) => e.preventDefault()}
              disabled={isProcessing}
              aria-label="Hold to Talk"
              aria-pressed={isRecording}
              className={`hold-to-talk-surface relative flex h-20 w-20 items-center justify-center rounded-full shadow-lg ring-4 transition-transform focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 ${
                isRecording
                  ? "scale-105 bg-rose-600 text-white ring-rose-200"
                  : "bg-emerald-700 text-white ring-emerald-100 hover:bg-emerald-800 active:scale-95"
              }`}
            >
              {isProcessing ? (
                <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
              ) : micStatus === "denied" || micStatus === "unsupported" ? (
                <MicOff className="h-8 w-8" aria-hidden="true" />
              ) : (
                <Mic className="h-9 w-9" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Path 3: Always-visible Couldn't Hear trigger */}
          <button
            type="button"
            onClick={handleCouldntHearButton}
            disabled={isProcessing || isRecording}
            className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl border-2 border-amber-500 bg-amber-100 px-3 py-2 text-center text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-amber-200 active:scale-95 disabled:opacity-50"
          >
            <AlertCircle
              className="h-3.5 w-3.5 shrink-0 text-amber-800"
              aria-hidden="true"
            />
            <span className="leading-tight">Couldn&apos;t Hear</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
