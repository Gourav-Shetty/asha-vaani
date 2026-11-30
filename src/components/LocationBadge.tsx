"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MapPin, RefreshCw } from "lucide-react";

type LocationState =
  | { status: "detecting" }
  | { status: "ready"; label: string }
  | { status: "off" };

interface BigDataCloudResponse {
  city?: string;
  locality?: string;
  principalSubdivision?: string;
  countryName?: string;
}

function formatCoordinates(lat: number, lon: number): string {
  const latDir = lat >= 0 ? "N" : "S";
  const lonDir = lon >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(2)}°${latDir}, ${Math.abs(lon).toFixed(2)}°${lonDir}`;
}

export default function LocationBadge() {
  const [locationState, setLocationState] = useState<LocationState>({
    status: "detecting",
  });
  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const detectLocation = useCallback(() => {
    if (
      typeof navigator === "undefined" ||
      !("geolocation" in navigator) ||
      typeof navigator.geolocation.getCurrentPosition !== "function"
    ) {
      setLocationState({ status: "off" });
      return;
    }

    abortControllerRef.current?.abort();
    setLocationState({ status: "detecting" });

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!mountedRef.current) return;

        const { latitude, longitude } = position.coords;
        const coordFallback = formatCoordinates(latitude, longitude);

        const controller = new AbortController();
        abortControllerRef.current = controller;
        const timeoutId = window.setTimeout(() => controller.abort(), 3500);

        const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
          latitude
        )}&longitude=${encodeURIComponent(longitude)}&localityLanguage=en`;

        void fetch(url, { signal: controller.signal })
          .then(async (response) => {
            if (!response.ok) {
              throw new Error(`HTTP ${response.status}`);
            }
            const data = (await response.json()) as BigDataCloudResponse;
            if (!mountedRef.current) return;

            const city = (data.city || data.locality || "").trim();
            const state = (
              data.principalSubdivision ||
              data.countryName ||
              ""
            ).trim();

            if (city && state && city.toLowerCase() !== state.toLowerCase()) {
              setLocationState({ status: "ready", label: `${city}, ${state}` });
            } else if (city || state) {
              setLocationState({ status: "ready", label: city || state });
            } else {
              setLocationState({ status: "ready", label: coordFallback });
            }
          })
          .catch(() => {
            if (!mountedRef.current) return;
            setLocationState({ status: "ready", label: coordFallback });
          })
          .finally(() => {
            window.clearTimeout(timeoutId);
          });
      },
      () => {
        if (!mountedRef.current) return;
        setLocationState({ status: "off" });
      },
      {
        enableHighAccuracy: false,
        timeout: 6000,
        maximumAge: 300000,
      }
    );
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    detectLocation();
    return () => {
      mountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, [detectLocation]);

  if (locationState.status === "off") {
    return (
      <button
        type="button"
        onClick={detectLocation}
        title="Enable live location"
        className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-xs font-bold text-white/95 ring-1 ring-white/25 transition hover:bg-white/25 active:scale-95"
      >
        <MapPin className="h-3 w-3 shrink-0 text-amber-200" aria-hidden="true" />
        <span>Location Off</span>
        <RefreshCw className="h-2.5 w-2.5 shrink-0 text-emerald-100" aria-hidden="true" />
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-xs font-bold text-white/95">
      <MapPin className="h-3 w-3 shrink-0 text-emerald-200" aria-hidden="true" />
      <span className="truncate">
        {locationState.status === "detecting"
          ? "Detecting location..."
          : locationState.label}
      </span>
    </span>
  );
}
