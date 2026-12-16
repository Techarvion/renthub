"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icons";

// One shared audio element for the whole app: only one soundtrack can play,
// nothing autoplays, playback stops when the player unmounts. The element is
// created lazily in the browser so SSR is untouched.
let audioEl = null;
const listeners = new Set();

function ensureAudio() {
  if (typeof window === "undefined") return null;
  if (!audioEl) {
    audioEl = new Audio();
    audioEl.preload = "none";
    ["play", "pause", "ended", "error"].forEach((evt) => audioEl.addEventListener(evt, notify));
  }
  return audioEl;
}

function snapshot() {
  if (!audioEl) return null;
  return {
    url: audioEl.dataset.url || "",
    playing: !audioEl.paused && !audioEl.ended && !!audioEl.currentSrc,
    failed: !!audioEl.error,
  };
}

function notify() {
  const s = snapshot();
  if (s) listeners.forEach((fn) => fn(s));
}

export function useSharedAudio(url) {
  const [state, setState] = useState({ playing: false, failed: false });

  const onState = useCallback(
    (s) => {
      if (s.url === url) setState({ playing: s.playing, failed: s.failed });
      else setState((prev) => (prev.playing ? { ...prev, playing: false } : prev));
    },
    [url]
  );

  useEffect(() => {
    listeners.add(onState);
    return () => {
      listeners.delete(onState);
    };
  }, [onState]);

  // Stop the shared audio if the track that is playing belongs to this player
  // and the player goes away (navigating off a listing, closing the wizard).
  useEffect(() => {
    return () => {
      if (audioEl && audioEl.dataset.url === url) {
        audioEl.pause();
        audioEl.removeAttribute("src");
        try {
          audioEl.load();
        } catch {
          /* noop */
        }
        audioEl.dataset.url = "";
        notify();
      }
    };
  }, [url]);

  const toggle = useCallback(() => {
    const a = ensureAudio();
    if (!a || !url) return;
    if (a.dataset.url !== url) {
      a.pause();
      a.src = url;
      a.dataset.url = url;
      a.currentTime = 0;
    }
    if (!a.paused) {
      a.pause();
      return;
    }
    a.play()
      .then(() => notify())
      .catch(() => {
        setState((prev) => ({ ...prev, failed: true, playing: false }));
        notify();
      });
  }, [url]);

  return { ...state, toggle };
}

// Inline player chip for a listing's soundtrack.
export function MusicChip({ music, className = "" }) {
  const { playing, failed, toggle } = useSharedAudio(music?.url || "");

  if (!music?.url) return null;

  return (
    <div
      className={`inline-flex max-w-full items-center gap-3 rounded-full border border-line bg-paper py-1.5 pl-1.5 pr-4 ${className}`}
    >
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause soundtrack" : "Play soundtrack"}
        aria-pressed={playing}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pink text-white transition hover:bg-pink-deep"
      >
        <Icon name={playing ? "pause" : "play"} className="h-4 w-4" />
      </button>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold text-ink">
          Soundtrack · {music.title}
        </span>
        <span className="block truncate text-[11px] text-muted">
          {failed ? "Track unavailable right now" : music.credit || music.mood || "Rent Hub Studio"}
        </span>
      </span>
      {!failed && (
        <span className="ml-1 hidden shrink-0 text-[11px] font-medium text-muted sm:block">
          {Math.round(music.durationSec || 0)}s
        </span>
      )}
    </div>
  );
}

// Tiny preview control used by the create-listing music picker.
export function TrackPreviewButton({ url, label }) {
  const { playing, failed, toggle } = useSharedAudio(url);
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={playing ? `Pause ${label || "preview"}` : `Play ${label || "preview"}`}
      aria-pressed={playing}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${
        playing ? "border-pink bg-pink text-white" : "border-line bg-paper text-ink hover:border-ink"
      } ${failed ? "opacity-50" : ""}`}
    >
      <Icon name={playing ? "pause" : "play"} className="h-3.5 w-3.5" />
    </button>
  );
}
