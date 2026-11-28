import { AlertTriangle, HeartPulse, MapPin, ShieldCheck } from "lucide-react";
import VoiceRecorder from "@/components/VoiceRecorder";

export const dynamic = "force-dynamic";

const PLACEHOLDER_KEYS = new Set([
  "your_key_here",
  "your_google_ai_key_here",
  "your_gemini_api_key_here",
  "replace_with_key",
]);

function isKeyConfigured(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && !PLACEHOLDER_KEYS.has(trimmed.toLowerCase());
}

export default function HomePage() {
  const hasGeminiKey =
    isKeyConfigured(process.env.GEMINI_API_KEY) ||
    isKeyConfigured(process.env.GOOGLE_AI_API_KEY);
  const hasAnyApiKey =
    hasGeminiKey || isKeyConfigured(process.env.OPENAI_API_KEY);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-slate-50 shadow-xl sm:border-x sm:border-slate-300">
      {/* High-Contrast App Header */}
      <header className="sticky top-0 z-20 border-b-2 border-emerald-900/30 bg-emerald-800 px-4 py-3 text-white shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
              <HeartPulse
                className="h-6 w-6 text-emerald-100"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold tracking-tight leading-tight">
                AshaVaani
              </h1>
              <p className="text-xs font-semibold text-emerald-100">
                ASHA Field Log • ಹುಬ್ಬಳ್ಳಿ
              </p>
              <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-white/95">
                <MapPin className="h-3 w-3 shrink-0 text-emerald-200" aria-hidden="true" />
                <span className="truncate">Kavitha • Hubli, Karnataka</span>
              </p>
            </div>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-extrabold ring-1 ${
              hasAnyApiKey
                ? "bg-emerald-950/60 text-emerald-100 ring-emerald-300/40"
                : "bg-amber-300 text-slate-950 ring-amber-100"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {hasAnyApiKey ? "Key Ready" : "Keyless Mode"}
          </span>
        </div>
      </header>

      {/* Keyless Mode Banner when no AI API key is configured */}
      {!hasAnyApiKey && (
        <div
          role="status"
          className="border-b-2 border-amber-400 bg-amber-100 px-4 py-2.5 text-slate-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-800"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-extrabold leading-snug text-slate-950">
                Keyless mode — Demo and mic work without a key.
              </p>
              <p className="mt-0.5 text-xs font-semibold text-amber-950">
                ಕೀ ರಹಿತ ಮೋಡ್ • ಡೆಮೊ ಮತ್ತು ಮೈಕ್ ಕೀ ಇಲ್ಲದೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Main Client Workspace: Greeting + Draft Confirmation + Ledger + Hold-to-Talk */}
      <VoiceRecorder hasGeminiKey={hasGeminiKey} />
    </main>
  );
}
