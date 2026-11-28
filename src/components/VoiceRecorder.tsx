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
  XCircle,
} from "lucide-react";
import {
  buildDaySummarySpeech,
  buildDraftReadbackSpeech,
  countUniqueHouseholds,
  createUnclearVisitRecord,
  DEMO_VISIT_TRANSCRIPT,
  draftToVisitRecords,
  formatKannadaHouseCountSpeech,
  isConfirmCommand,
  isRejectCommand,
  isSummaryCommand,
  parseVisitTranscript,
  patchField,
  PRE_SEEDED_HUBLI_RECORDS,
  recordsToCsv,
  type VisitDraft,
  type VisitRecordItem,
} from "@/lib/parser";

interface VoiceRecorderProps {
  hasGeminiKey: boolean;
}

type MicStatus = "requesting" | "ready" | "denied" | "unsupported";
type EditableField = "children_count" | "dose" | "follow_up_date" | "household";

interface ProcessAudioTranscribeOkResponse {
  status: "ok";
  transcription: string;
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

const STORAGE_KEY = "ashavaani_hubli_records_v1";
const GREETING_TEXT = "Namaskara. Yaava maneyinda baruttiddira?";
const UNCLEAR_SPEECH = "Audio save aagide, aamele nodona";
const FIELD_CHOICE_SPEECH = "Yaava maahiti badalayisabeku?";
const QUICK_CORRECTION_PILL = "Badalayisi, makkalu moovaru";

const EDITABLE_FIELD_CHIPS: Array<{
  key: EditableField;
  label: string;
  kannada: string;
}> = [
  { key: "children_count", label: "Children Count", kannada: "ಮಕ್ಕಳ ಸಂಖ್ಯೆ" },
  { key: "dose", label: "Dose", kannada: "ಔಷಧಿ / ಲಸಿಕೆ" },
  { key: "follow_up_date", label: "Follow-up", kannada: "ಮುಂದಿನ ಭೇಟಿ" },
  { key: "household", label: "Household", kannada: "ಮನೆ" },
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
    return UNCLEAR_SPEECH;
  }
  return `${item.household}. ${item.member_name}, ${item.dose}. Follow up ${item.follow_up_date}.`;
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

  // Two-step confirmation & patch loop state
  const [activeDraft, setActiveDraft] = useState<VisitDraft | null>(null);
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
  const recordsRef = useRef<VisitRecordItem[]>([]);
  const draftCardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    activeDraftRef.current = activeDraft;
  }, [activeDraft]);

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

    try {
      const synth = window.speechSynthesis;
      synth.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      const availableVoices =
        voicesRef.current.length > 0 ? voicesRef.current : synth.getVoices();

      const kannadaVoice = availableVoices.find((voice) =>
        voice.lang.toLowerCase().startsWith("kn")
      );

      if (kannadaVoice) {
        utterance.voice = kannadaVoice;
        utterance.lang = kannadaVoice.lang;
      } else {
        const genericVoice =
          availableVoices.find((voice) => voice.default) ?? availableVoices[0];
        if (genericVoice) {
          utterance.voice = genericVoice;
          utterance.lang = genericVoice.lang;
        } else {
          utterance.lang = "kn-IN";
        }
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

  // Pre-seed Hubli households ONLY on first visit when STORAGE_KEY === null,
  // load speech voices, check SpeechRecognition support, and request mic access.
  useEffect(() => {
    setSpeechSupported(getSpeechRecognitionCtor() !== null);

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        const seeded = PRE_SEEDED_HUBLI_RECORDS.map((item) => ({ ...item }));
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

  // Scroll Draft Confirmation Card into view when a new draft opens
  useEffect(() => {
    if (activeDraft && draftCardRef.current) {
      draftCardRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeDraft]);

  const handleDinaHelu = useCallback(() => {
    const summarySpeech = buildDaySummarySpeech(recordsRef.current);
    setErrorMessage(null);
    setLastUnclearBadge(null);
    setStatusBanner(summarySpeech);
    speak(summarySpeech);
  }, [speak]);

  const triggerKelisuttilla = useCallback(
    async (transcriptionNote?: string) => {
      setIsProcessing(true);
      setErrorMessage(null);
      setLastUnclearBadge("Kelisuttilla");

      let speech = UNCLEAR_SPEECH;
      let resolvedNote =
        transcriptionNote?.trim() || "Kelisuttilla — audio saved for review";

      try {
        const response = await fetch("/api/process-audio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "unclear",
            ...(transcriptionNote ? { browserTranscript: transcriptionNote } : {}),
          }),
        });
        if (response.ok) {
          const payload = (await response.json()) as ProcessAudioUnclearResponse;
          if (payload.speech) {
            speech = payload.speech;
          }
          if (payload.badge) {
            setLastUnclearBadge(payload.badge);
          }
          if (payload.transcription) {
            resolvedNote = payload.transcription;
          }
        }
      } catch {
        // Offline fallback: save lightweight metadata locally without failing.
      } finally {
        setIsProcessing(false);
      }

      const unclearRecord = createUnclearVisitRecord(resolvedNote);
      persistRecords([unclearRecord, ...recordsRef.current]);
      setStatusBanner(`Kelisuttilla — ${speech}`);
      speak(speech);
    },
    [persistRecords, speak]
  );

  const openDraftForConfirmation = useCallback(
    (draft: VisitDraft) => {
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

  const commitActiveDraft = useCallback(
    (draftToCommit?: VisitDraft) => {
      const target = draftToCommit ?? activeDraftRef.current;
      if (!target) return;

      const rows = draftToVisitRecords(target);
      const nextRecords = [...rows, ...recordsRef.current];
      persistRecords(nextRecords);

      const nextHouseCount = countUniqueHouseholds(nextRecords);
      const savedSpeech = formatKannadaHouseCountSpeech(nextHouseCount);

      setActiveDraft(null);
      setAwaitingFieldChoice(false);
      setSelectedField(null);
      setPatchedFields([]);
      setFieldEditInput("");
      setLastUnclearBadge(null);
      setErrorMessage(null);
      setStatusBanner(savedSpeech);
      speak(savedSpeech);
    },
    [persistRecords, speak]
  );

  const triggerRejectDraft = useCallback(() => {
    if (!activeDraftRef.current) return;
    setAwaitingFieldChoice(true);
    setSelectedField(null);
    setFieldEditInput("");
    setErrorMessage(null);
    setStatusBanner(`${FIELD_CHOICE_SPEECH} (Select a field or speak a correction)`);
    speak(FIELD_CHOICE_SPEECH);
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
            `Could not match field update from "${trimmed || "audio"}". ${FIELD_CHOICE_SPEECH}`
          );
          speak(FIELD_CHOICE_SPEECH);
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
    async (options: { audioBlob?: Blob | null; browserTranscript?: string }) => {
      const audioBlob = options.audioBlob ?? null;
      const browserTranscript = (options.browserTranscript ?? "").trim();

      setIsProcessing(true);
      setErrorMessage(null);
      setLastUnclearBadge(null);
      setStatusBanner("Processing Kannada visit... • ಧ್ವನಿ ಸಂಸ್ಕರಿಸಲಾಗುತ್ತಿದೆ...");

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
          // Offline local-first fallback: parse locally without failing!
          const fallbackTranscript = browserTranscript || DEMO_VISIT_TRANSCRIPT;
          const fallbackSource = browserTranscript ? "speech-recognition" : "demo";
          const localParsed = parseVisitTranscript(fallbackTranscript, {
            source: fallbackSource,
          });
          if (localParsed.status === "unclear") {
            payload = {
              status: "unclear",
              badge: "Kelisuttilla",
              speech: UNCLEAR_SPEECH,
              reason: localParsed.reason,
              transcription: fallbackTranscript,
            };
          } else {
            payload = {
              status: "ok",
              transcription: fallbackTranscript,
              draft: localParsed.draft,
              source: fallbackSource,
            };
          }
        }

        if (!payload) {
          return;
        }

        if (payload.status === "unclear") {
          setIsProcessing(false);
          await triggerKelisuttilla(
            payload.transcription || browserTranscript || undefined
          );
          return;
        }

        if (payload.status === "ok" && "draft" in payload) {
          openDraftForConfirmation(payload.draft);
        }
      } catch {
        setErrorMessage(
          "Could not process voice note. Please use Demo or Kelisuttilla."
        );
        setStatusBanner(null);
      } finally {
        setIsProcessing(false);
      }
    },
    [openDraftForConfirmation, triggerKelisuttilla]
  );

  const processCapturedVoice = useCallback(
    async (
      audioBlob: Blob | null,
      transcript: string,
      speechError: string | null
    ) => {
      const cleaned = transcript.trim();
      const currentDraft = activeDraftRef.current;

      // Active draft confirmation / patch loop takes precedence
      if (currentDraft) {
        if (cleaned) {
          if (isConfirmCommand(cleaned)) {
            commitActiveDraft(currentDraft);
            return;
          }
          if (isRejectCommand(cleaned)) {
            triggerRejectDraft();
            return;
          }
          await applyPatchToDraft(currentDraft, cleaned, audioBlob);
          return;
        }

        if (hasGeminiKey && audioBlob && audioBlob.size > 64) {
          await applyPatchToDraft(currentDraft, "", audioBlob);
          return;
        }

        setStatusBanner(
          "Voice command not heard. Tap Houdhu, Illa, or a correction pill."
        );
        return;
      }

      // Idle spoken command: "Dina helu"
      if (cleaned && isSummaryCommand(cleaned)) {
        handleDinaHelu();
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
        await triggerKelisuttilla("Kelisuttilla — unclear or quiet microphone audio");
        return;
      }

      setStatusBanner(
        hasGeminiKey
          ? "No speech captured — hold longer or tap Demo / Kelisuttilla."
          : "AI transcription not configured — use Demo or speak clearly in Chrome."
      );
    },
    [
      applyPatchToDraft,
      commitActiveDraft,
      handleDinaHelu,
      hasGeminiKey,
      submitVisitTranscription,
      triggerKelisuttilla,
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
      window.setTimeout(finish, 350);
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
        "Microphone permission is blocked or unavailable. Use Demo (Polio + Iron) or Kelisuttilla below."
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

  const handleKelisuttillaButton = () => {
    if (isProcessing || isRecording) return;
    void triggerKelisuttilla();
  };

  const handleSelectFieldChip = (field: EditableField) => {
    if (!activeDraft) return;
    setSelectedField(field);
    if (field === "children_count") {
      setFieldEditInput(String(activeDraft.children_count));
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
      command = `makkalu ${raw}`;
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
    const fresh = PRE_SEEDED_HUBLI_RECORDS.map((item) => ({ ...item }));
    persistRecords(fresh);
    setActiveDraft(null);
    setAwaitingFieldChoice(false);
    setSelectedField(null);
    setPatchedFields([]);
    setLastUnclearBadge(null);
    setErrorMessage(null);
    setStatusBanner("Reset to 6 Hubli households • 6 ಹುಬ್ಬಳ್ಳಿ ಮನೆಗಳು");
  };

  const handleClearAll = () => {
    persistRecords([]);
    setActiveDraft(null);
    setAwaitingFieldChoice(false);
    setSelectedField(null);
    setPatchedFields([]);
    setLastUnclearBadge(null);
    setErrorMessage(null);
    setStatusBanner("All local records cleared.");
  };

  const handleDeleteRecord = (id: string) => {
    persistRecords(records.filter((item) => item.id !== id));
  };

  const handleExportCsv = () => {
    const csv = recordsToCsv(records);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ashavaani-hubli-records.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusBanner(`Exported ${records.length} row(s) to ashavaani-hubli-records.csv`);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Greeting Bar with Clickable TTS Replay */}
      <section
        aria-label="Kannada Voice Greeting"
        className="border-b border-slate-200 bg-white px-4 py-3"
      >
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-slate-950 leading-snug">
              {GREETING_TEXT}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-emerald-900">
              ನಮಸ್ಕಾರ. ಯಾವ ಮನೆಯಿಂದ ಬರುತ್ತಿದ್ದೀರಾ?
            </p>
          </div>
          <button
            type="button"
            onClick={() => speak(GREETING_TEXT)}
            aria-label="Replay Kannada greeting"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800 active:scale-95"
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            <span>Listen</span>
          </button>
        </div>

        {/* Status Indicators Strip */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-[11px] font-extrabold text-slate-900">
            <WifiOff className="h-3 w-3 text-slate-700" aria-hidden="true" />
            Offline - aamele kalsona
          </span>

          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-950">
            <Home className="h-3 w-3 text-emerald-800" aria-hidden="true" />
            {houseCount} {houseCount === 1 ? "House" : "Houses"}
          </span>

          {pendingReviewCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-100 px-2.5 py-1 text-[11px] font-extrabold text-amber-950">
              <AlertCircle className="h-3 w-3 text-amber-800" aria-hidden="true" />
              {pendingReviewCount} Kelisuttilla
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
        {/* Two-Step Draft Confirmation Card (never blind auto-save) */}
        {activeDraft && (
          <article
            ref={draftCardRef}
            aria-label="Draft Visit Confirmation"
            className="space-y-3 rounded-2xl border-2 border-emerald-700 bg-white p-4 shadow-md ring-4 ring-emerald-100"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white">
                  Draft Review • ಪರಿಶೀಲಿಸಿ
                </span>
                <h2 className="mt-1.5 text-base font-extrabold text-slate-950">
                  {activeDraft.household}
                </h2>
                <p className="text-xs font-semibold text-slate-600">
                  {activeDraft.date} • Source: {activeDraft.source}
                </p>
              </div>
              <button
                type="button"
                onClick={() => speak(buildDraftReadbackSpeech(activeDraft))}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-extrabold text-slate-900 transition hover:bg-emerald-50 active:scale-95"
              >
                <Volume2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Read Back
              </button>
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
                  {activeDraft.children_count} makkalu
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
                    patchedFields.includes("dose")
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
                Patched field(s): {patchedFields.join(", ")}
              </p>
            )}

            <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium italic text-slate-800">
              &ldquo;{activeDraft.transcription}&rdquo;
            </p>

            {/* Primary Draft Confirmation Buttons: Houdhu / Save maadi & Illa */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => commitActiveDraft(activeDraft)}
                disabled={isProcessing}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Houdhu • Save maadi</span>
              </button>

              <button
                type="button"
                onClick={triggerRejectDraft}
                disabled={isProcessing}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-amber-500 bg-amber-100 px-3 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-amber-200 active:scale-[0.98] disabled:opacity-50"
              >
                <XCircle className="h-4 w-4 text-amber-900" aria-hidden="true" />
                <span>Illa</span>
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
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-slate-950">
                  {awaitingFieldChoice
                    ? "Yaava maahiti badalayisabeku? (Choose field or speak):"
                    : "Quick correction (or tap Illa / hold mic):"}
                </p>
              </div>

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

              {/* Required Quick Correction Pill */}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    void applyPatchToDraft(activeDraft, QUICK_CORRECTION_PILL)
                  }
                  disabled={isProcessing}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700 bg-emerald-100 px-3 py-1.5 text-xs font-extrabold text-emerald-950 transition hover:bg-emerald-200 active:scale-95 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                  <span>{QUICK_CORRECTION_PILL}</span>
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
                            void applyPatchToDraft(activeDraft, `makkalu ${num}`)
                          }
                          className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-extrabold text-slate-900 hover:bg-emerald-100"
                        >
                          {num}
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
                      placeholder={`Update ${selectedField}...`}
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
            className="flex items-center justify-between gap-2 rounded-xl border-2 border-amber-400 bg-amber-100 px-3.5 py-2.5 text-xs font-extrabold text-slate-950"
          >
            <div className="flex items-center gap-2">
              <AlertCircle
                className="h-4 w-4 shrink-0 text-amber-800"
                aria-hidden="true"
              />
              <span>{UNCLEAR_SPEECH}</span>
            </div>
            <span className="rounded-full bg-amber-900 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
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

        {/* Ledger Header & Actions: Dina helu, Export CSV, Reset (6), Clear */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList
                className="h-5 w-5 text-emerald-700"
                aria-hidden="true"
              />
              <h2 className="text-base font-extrabold text-slate-950 leading-tight">
                Saved Records{" "}
                <span className="font-bold text-emerald-800">• ದಾಖಲೆಗಳು</span>
              </h2>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-extrabold text-emerald-900">
                {records.length}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleDinaHelu}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-700 px-3 py-1.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800 active:scale-95"
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dina helu</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-900 shadow-xs transition hover:bg-slate-100 active:scale-95"
            >
              <Download className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={handleResetPreSeeded}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100 active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset (6)</span>
            </button>

            {records.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-rose-50 hover:text-rose-800 active:scale-95"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Ledger Cards (7-Column Schema + needs_review/Kelisuttilla + Listen + Delete) */}
        {records.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white px-5 py-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-800">
              <Mic className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900">
              No saved records yet
            </h3>
            <p className="mt-0.5 text-xs font-semibold text-emerald-800">
              ಇನ್ನೂ ಯಾವುದೇ ದಾಖಲೆಗಳಿಲ್ಲ
            </p>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Hold the mic to speak in Kannada, tap Demo (Polio + Iron), or tap
              Reset (6) to load sample Hubli households.
            </p>
          </div>
        ) : (
          <ul className="space-y-3 pb-2">
            {records.map((item) => {
              const isUnclear = item.needs_review || item.source === "unclear";
              return (
                <li
                  key={item.id}
                  className={`rounded-2xl border-2 bg-white p-3.5 shadow-xs ${
                    isUnclear
                      ? "border-amber-400 bg-amber-50/40"
                      : "border-slate-200"
                  }`}
                >
                  {/* Card Top Row: Date, Household, Badges, Listen, Delete */}
                  <div className="mb-2.5 flex items-start justify-between gap-2 border-b border-slate-200 pb-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-extrabold text-slate-900">
                          {item.date}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {formatTimestamp(item.createdAt)}
                        </span>
                        {isUnclear ? (
                          <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-extrabold text-slate-950">
                            Kelisuttilla • needs_review
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-900">
                            Verified
                          </span>
                        )}
                      </div>
                      <p className="mt-1 flex items-center gap-1 text-sm font-extrabold text-slate-950">
                        <Home
                          className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.household}</span>
                      </p>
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
                          {item.children_count} makkalu
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Transcript Preview */}
                  <p className="mt-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium italic text-slate-700">
                    &ldquo;{item.transcription}&rdquo;
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Bottom Sticky Thumb-Friendly Hold-to-Talk + Demo + Kelisuttilla Dock */}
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
                Processing Kannada voice... • ಸಂಸ್ಕರಿಸಲಾಗುತ್ತಿದೆ...
              </span>
            </div>
          ) : (
            <p className="text-center text-xs font-extrabold text-slate-900">
              {activeDraft
                ? "Hold mic: say Houdhu, Illa, or Badalayisi..."
                : "Hold to Talk • ಮಾತನಾಡಲು ಹಿಡಿದುಕೊಳ್ಳಿ"}{" "}
              {speechSupported && (
                <span className="font-bold text-emerald-700">(kn-IN)</span>
              )}
            </p>
          )}
        </div>

        {/* Hold-to-Talk Mic + Always-Visible Demo & Kelisuttilla Triggers */}
        <div className="flex items-center justify-between gap-2.5">
          {/* Path 2: Always-visible Demo button */}
          <button
            type="button"
            onClick={handleDemoVisit}
            disabled={isProcessing || isRecording}
            className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-slate-900 px-3 py-2 text-center text-xs font-extrabold text-white shadow-sm transition hover:bg-slate-800 active:scale-95 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
            <span className="leading-tight">Demo (Polio + Iron) • ಡೆಮೊ</span>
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
              aria-label="Hold to Talk in Kannada"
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

          {/* Path 3: Always-visible Kelisuttilla unclear trigger */}
          <button
            type="button"
            onClick={handleKelisuttillaButton}
            disabled={isProcessing || isRecording}
            className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl border-2 border-amber-500 bg-amber-100 px-3 py-2 text-center text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-amber-200 active:scale-95 disabled:opacity-50"
          >
            <AlertCircle
              className="h-3.5 w-3.5 shrink-0 text-amber-800"
              aria-hidden="true"
            />
            <span className="leading-tight">Kelisuttilla</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
