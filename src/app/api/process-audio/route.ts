import { NextResponse } from "next/server";
import { GoogleGenAI, type GoogleGenAIInteraction } from "@google/genai";
import {
  DEMO_VISIT_TRANSCRIPT,
  parseVisitTranscript,
  patchField,
  translateKannadaToEnglish,
  type VisitDraft,
} from "@/lib/parser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ProcessMode = "transcribe" | "patch" | "unclear";

interface ParsedRequestPayload {
  mode: ProcessMode;
  audioBlob: Blob | null;
  browserTranscript: string;
  draftState: VisitDraft | null;
}

const DEFAULT_GEMINI_MODEL = "gemini-3.5-transcribe";
const GEMINI_TEXT_MODEL = "gemini-3.5-flash";
const MIN_REAL_AUDIO_BYTES = 64;
const DEMO_LATENCY_MS = 1000;
const KANNADA_SCRIPT_PATTERN = /[\u0C80-\u0CFF]/;

const PLACEHOLDER_KEYS = new Set([
  "your_key_here",
  "your_google_ai_key_here",
  "your_gemini_api_key_here",
  "replace_with_key",
]);

const UNCLEAR_PAYLOAD = {
  status: "unclear" as const,
  badge: "Audio Unclear",
  speech: "Audio note saved for review.",
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeConfiguredKey(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || PLACEHOLDER_KEYS.has(trimmed.toLowerCase())) {
    return null;
  }
  return trimmed;
}

function getGeminiApiKey(): string | null {
  return (
    normalizeConfiguredKey(process.env.GEMINI_API_KEY) ??
    normalizeConfiguredKey(process.env.GOOGLE_AI_API_KEY)
  );
}

function getGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_GEMINI_MODEL;
}

function parseMode(value: unknown): ProcessMode {
  if (typeof value !== "string") return "transcribe";
  const normalized = value.trim().toLowerCase();
  if (normalized === "patch" || normalized === "unclear" || normalized === "transcribe") {
    return normalized;
  }
  return "transcribe";
}

function isVisitDraft(value: unknown): value is VisitDraft {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.household === "string" &&
    typeof candidate.children_count === "number" &&
    Number.isFinite(candidate.children_count) &&
    Array.isArray(candidate.entries)
  );
}

function parseDraftStateInput(value: unknown): VisitDraft | null {
  if (isVisitDraft(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    try {
      const parsed: unknown = JSON.parse(value);
      return isVisitDraft(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function normalizeAudioMimeType(rawType: string | undefined): string {
  const base = (rawType ?? "").split(";")[0].trim().toLowerCase();
  if (base.startsWith("audio/")) {
    return base;
  }
  if (base === "video/webm") {
    return "audio/webm";
  }
  return "audio/webm";
}

const EMPTY_PAYLOAD: ParsedRequestPayload = {
  mode: "transcribe",
  audioBlob: null,
  browserTranscript: "",
  draftState: null,
};

function parseJsonObjectPayload(rawBody: unknown): ParsedRequestPayload {
  if (typeof rawBody !== "object" || rawBody === null) {
    return EMPTY_PAYLOAD;
  }
  const body = rawBody as Record<string, unknown>;
  const rawTranscript = body.transcript ?? body.browserTranscript;
  return {
    mode: parseMode(body.mode),
    audioBlob: null,
    browserTranscript:
      typeof rawTranscript === "string" ? rawTranscript.trim() : "",
    draftState: parseDraftStateInput(body.state ?? body.draftState),
  };
}

async function extractRequestPayload(request: Request): Promise<ParsedRequestPayload> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

  if (contentType.includes("multipart/form-data")) {
    try {
      const formData = await request.formData();
      const rawAudio = formData.get("audio");
      const rawTranscript =
        formData.get("browserTranscript") ?? formData.get("transcript");
      const rawState = formData.get("draftState") ?? formData.get("state");

      return {
        mode: parseMode(formData.get("mode")),
        audioBlob: rawAudio instanceof Blob ? rawAudio : null,
        browserTranscript:
          typeof rawTranscript === "string" ? rawTranscript.trim() : "",
        draftState: parseDraftStateInput(rawState),
      };
    } catch {
      return EMPTY_PAYLOAD;
    }
  }

  try {
    const rawText = (await request.text()).trim();
    if (contentType.includes("application/json") || rawText.startsWith("{")) {
      return parseJsonObjectPayload(JSON.parse(rawText));
    }
  } catch {
    // Ignore empty, binary, or malformed streams on fallback demo requests.
  }

  return EMPTY_PAYLOAD;
}

function extractInteractionText(interaction: GoogleGenAIInteraction): string {
  if (typeof interaction.output_text === "string") {
    const trimmed = interaction.output_text.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }

  const chunks: string[] = [];
  for (const step of interaction.steps ?? []) {
    if (step.type !== "model_output" || !Array.isArray(step.content)) {
      continue;
    }
    for (const part of step.content) {
      if (part.type === "text" && typeof part.text === "string") {
        chunks.push(part.text);
      }
    }
  }

  return chunks.join("").trim();
}

async function transcribeWithGemini(
  audioBlob: Blob,
  apiKey: string,
  model: string
): Promise<string> {
  const mimeType = normalizeAudioMimeType(audioBlob.type);
  const uploadBlob =
    audioBlob.type === mimeType
      ? audioBlob
      : new Blob([await audioBlob.arrayBuffer()], { type: mimeType });

  const ai = new GoogleGenAI({ apiKey });
  let uploadedFileName: string | undefined;

  try {
    let uploaded = await ai.files.upload({
      file: uploadBlob,
      config: { mimeType },
    });
    uploadedFileName = uploaded.name;

    let attempts = 0;
    while (uploaded.state === "PROCESSING" && uploaded.name && attempts < 6) {
      await delay(400);
      uploaded = await ai.files.get({ name: uploaded.name });
      attempts += 1;
    }

    if (
      uploaded.state === "FAILED" ||
      uploaded.state === "PROCESSING" ||
      !uploaded.uri
    ) {
      throw new Error("Uploaded audio file is not active for transcription.");
    }

    const interaction = await ai.interactions.create({
      model,
      input: [
        {
          type: "audio",
          uri: uploaded.uri,
          mime_type: normalizeAudioMimeType(uploaded.mimeType ?? mimeType),
        },
        {
          type: "text",
          text: "Transcribe this Kannada and English ASHA field worker visit audio verbatim.",
        },
      ],
      generation_config: {
        transcription_config: {
          language_codes: ["kn-IN", "en-IN"],
          custom_vocabulary: [
            "ward",
            "household",
            "Anitha",
            "Kavitha",
            "polio drop",
            "iron tablets",
            "makkalu",
            "ibbaru",
            "moovaru",
            "naalku",
            "naale",
            "kelisuttilla",
            "badalayisi",
            "houdhu",
            "illa",
          ],
        },
      },
    });

    if (interaction.status === "failed") {
      throw new Error("Gemini transcription interaction failed.");
    }

    const transcript = extractInteractionText(interaction);
    if (!transcript) {
      throw new Error("Gemini returned an empty transcription.");
    }

    return transcript;
  } finally {
    if (uploadedFileName) {
      try {
        await ai.files.delete({ name: uploadedFileName });
      } catch {
        // Best-effort cleanup of uploaded temporary audio file.
      }
    }
  }
}

async function translateTranscriptWithGemini(
  rawTranscript: string,
  apiKey: string
): Promise<string> {
  const trimmed = rawTranscript.trim();
  if (!trimmed) return "";

  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: GEMINI_TEXT_MODEL,
      input:
        "Translate the following Kannada or mixed Kannada-English ASHA community health worker visit transcript " +
        "into 1-2 clear, natural English sentences. Preserve all person names, ward numbers, children count, " +
        "treatments/doses (e.g. Polio Drop, Iron Tablets (IFA), BCG Vaccine, ORS, ANC Checkup, Vitamin A), " +
        "and follow-up dates accurately. Output only the English translation without Kannada script.\n\n" +
        `Transcript: "${trimmed}"`,
    });

    if (interaction.status === "failed") {
      return translateKannadaToEnglish(trimmed);
    }

    const translated = extractInteractionText(interaction);
    if (!translated || KANNADA_SCRIPT_PATTERN.test(translated)) {
      return translateKannadaToEnglish(trimmed);
    }

    return translated;
  } catch {
    return translateKannadaToEnglish(trimmed);
  }
}

async function tryGeminiPatchFallback(
  state: VisitDraft,
  transcript: string,
  apiKey: string
): Promise<ReturnType<typeof patchField> | null> {
  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: GEMINI_TEXT_MODEL,
      input:
        `Current ASHA visit draft JSON: ${JSON.stringify({
          household: state.household,
          children_count: state.children_count,
          entries: state.entries,
          follow_up_date: state.follow_up_date,
        })}\n` +
        `User spoken correction: "${transcript}"\n` +
        `Rewrite ONLY the intended field update as a short explicit command such as ` +
        `"children: 3", "follow up: Next Week", "dose: ORS", or "household: Kavitha House". ` +
        `Reply with only that short command.`,
    });

    const rawNormalized = extractInteractionText(interaction);
    if (!rawNormalized) return null;

    const normalized = rawNormalized.replace(
      /\b(children_count|follow_up_date|follow_up|member_name)\b/gi,
      (token) => token.replace(/_/g, " ")
    );

    const retried = patchField(state, normalized);
    return retried.matched ? retried : null;
  } catch {
    return null;
  }
}

function buildParsedResponse(
  transcript: string,
  source: "gemini" | "speech-recognition" | "demo",
  fallback = false,
  englishTranslation?: string
) {
  let parsed = parseVisitTranscript(transcript, {
    source,
    ...(englishTranslation ? { englishTranslation } : {}),
  });

  if (
    parsed.status === "unclear" &&
    englishTranslation &&
    englishTranslation.trim().length > 0 &&
    !/kelisuttilla|ಕೇಳಿಸುತ್ತಿಲ್ಲ|ಕೇಳಿಸ್ತಿಲ್ಲ|audio unclear/i.test(transcript)
  ) {
    const reparsed = parseVisitTranscript(englishTranslation, {
      source,
      englishTranslation,
    });
    if (reparsed.status === "ok") {
      parsed = {
        status: "ok",
        draft: {
          ...reparsed.draft,
          rawTranscription: transcript,
        },
      };
    }
  }

  if (parsed.status === "unclear") {
    return NextResponse.json(
      {
        ...UNCLEAR_PAYLOAD,
        reason: parsed.reason,
        transcription:
          englishTranslation?.trim() ||
          translateKannadaToEnglish(transcript) ||
          transcript,
        rawTranscription: transcript,
        source,
        ...(fallback ? { fallback: true } : {}),
      },
      { status: 200 }
    );
  }

  return NextResponse.json(
    {
      status: "ok" as const,
      transcription: parsed.draft.transcription,
      rawTranscription: parsed.draft.rawTranscription ?? transcript,
      draft: parsed.draft,
      source,
      ...(fallback ? { fallback: true } : {}),
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const payload = await extractRequestPayload(request);
  const geminiKey = getGeminiApiKey();

  if (payload.mode === "unclear") {
    return NextResponse.json(
      {
        ...UNCLEAR_PAYLOAD,
        source: "unclear" as const,
        ...(payload.browserTranscript
          ? {
              transcription: translateKannadaToEnglish(payload.browserTranscript),
              rawTranscription: payload.browserTranscript,
            }
          : {}),
      },
      { status: 200 }
    );
  }

  if (payload.mode === "patch") {
    if (!payload.draftState) {
      return NextResponse.json(
        { status: "error" as const, error: "Missing or invalid draft state for patch." },
        { status: 400 }
      );
    }

    let effectiveTranscript = payload.browserTranscript;
    if (
      !effectiveTranscript &&
      geminiKey &&
      payload.audioBlob &&
      payload.audioBlob.size > MIN_REAL_AUDIO_BYTES
    ) {
      try {
        effectiveTranscript = await transcribeWithGemini(
          payload.audioBlob,
          geminiKey,
          getGeminiModel()
        );
      } catch {
        effectiveTranscript = "";
      }
    }

    const deterministicPatch = patchField(payload.draftState, effectiveTranscript);
    if (deterministicPatch.matched || !geminiKey || !effectiveTranscript) {
      return NextResponse.json(
        {
          status: "ok" as const,
          ...deterministicPatch,
        },
        { status: 200 }
      );
    }

    const geminiPatch = await tryGeminiPatchFallback(
      payload.draftState,
      effectiveTranscript,
      geminiKey
    );

    return NextResponse.json(
      {
        status: "ok" as const,
        ...(geminiPatch ?? deterministicPatch),
      },
      { status: 200 }
    );
  }

  if (
    geminiKey &&
    payload.audioBlob &&
    payload.audioBlob.size > MIN_REAL_AUDIO_BYTES
  ) {
    try {
      const rawTranscript = await transcribeWithGemini(
        payload.audioBlob,
        geminiKey,
        getGeminiModel()
      );
      const englishTranslation = await translateTranscriptWithGemini(
        rawTranscript,
        geminiKey
      );
      return buildParsedResponse(
        rawTranscript,
        "gemini",
        false,
        englishTranslation
      );
    } catch (error) {
      console.warn(
        "Gemini transcription failed; falling back:",
        error instanceof Error ? error.message : "unknown error"
      );
      if (payload.browserTranscript.length > 0) {
        return buildParsedResponse(
          payload.browserTranscript,
          "speech-recognition",
          true
        );
      }
      return buildParsedResponse(DEMO_VISIT_TRANSCRIPT, "demo", true);
    }
  }

  if (payload.browserTranscript.length > 0) {
    return buildParsedResponse(payload.browserTranscript, "speech-recognition");
  }

  await delay(DEMO_LATENCY_MS);
  return buildParsedResponse(DEMO_VISIT_TRANSCRIPT, "demo");
}
