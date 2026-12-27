import { useEffect, useRef, useState } from "react";
import { AudioPlayer, AudioWaveform } from "../ui/AudioPlayer";
import { Play, RotateCcw, Sparkles, Square } from "lucide-react";
import type { AudioVariant, Clip } from "../contracts";

type AudioClip = Pick<Clip, "id" | "text" | "recordingId" | "enhancement" | "audioVariant">;
export type TakeAudioActions = {
  projectId: string;
  onStop: () => void;
  onPlayerStart: (audio: HTMLAudioElement) => void;
  playingClip: string | null;
  busyClips: ReadonlySet<string>;
  onPlay: (clipId: string, atMs?: number, variant?: AudioVariant) => void;
  onSelect: (clipId: string, variant: AudioVariant) => void;
  onEnhance: (clipId: string) => void;
};

export function takePlaybackKey(id: string, variant: AudioVariant) {
  return `${id}:${variant}`;
}

// Preload nearby cards without opening all of the recordings in a large import list.
export function TakePreview({ clip, actions, disabled, waveformOnly = false }: {
  clip: AudioClip;
  actions: TakeAudioActions;
  disabled?: boolean;
  waveformOnly?: boolean;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const { projectId } = actions;
  const variant = clip.audioVariant ?? "original";
  useEffect(() => {
    setFailed(false);
    setUrl("");
    let disposed = false;
    let objectUrl = "";
    const target = element.current!;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || disposed) return;
      observer.disconnect();
      void window.maestro.getClip({ projectId, promptId: clip.id, variant }).then(bytes => {
        if (disposed) return;
        const data = bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes);
        objectUrl = URL.createObjectURL(new Blob([data], { type: "audio/wav" }));
        setUrl(objectUrl);
      }).catch(() => { if (!disposed) setFailed(true); });
    }, { root: target.closest(".workspace-content"), rootMargin: "800px 0px" });
    observer.observe(target);
    return () => {
      disposed = true;
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [projectId, clip.id, clip.recordingId, variant]);

  return <div ref={element} className={waveformOnly ? "rec-finish-wave" : "rec-player card"}>
    {url && !failed && (waveformOnly ? <AudioWaveform url={url} fraction={1} /> :
      <>
        <span className="rec-note">{variant === "enhanced" ? "Noise reduced" : "Original recording"}</span>
        <AudioPlayer url={url} label={variant === "enhanced" ? "Noise reduced" : "Original recording"}
          disabled={disabled} onPlay={actions.onPlayerStart} />
      </>)}
    {!waveformOnly && failed && <p className="rec-error" role="alert">Couldn’t open this take. Try playing the {variant} audio again.</p>}
  </div>;
}

export function TakeAudio({ clip, actions, disabled = false }: {
  clip: AudioClip;
  actions: TakeAudioActions;
  disabled?: boolean;
}) {
  const selected = clip.audioVariant ?? "original";
  const ready = clip.enhancement === "ready";
  const pending = clip.enhancement === "pending";
  const failed = clip.enhancement === "failed";
  const busy = actions.busyClips.has(clip.id);
  const evaluation = /^T\d/i.test(clip.id);
  const purpose = evaluation ? "playback" : "training";
  const status = pending || (busy && !ready) ? "Removing noise…" : failed ? "Noise removal failed" : "";

  function variantControl(variant: AudioVariant) {
    const playing = actions.playingClip === takePlaybackKey(clip.id, variant);
    const label = variant === "original" ? "Original" : "Enhanced";
    const active = selected === variant;
    const playLabel = `${playing ? "Stop" : "Play"} ${variant}`;
    return <div className="rec-take-variant" data-selected={active} key={variant}>
      {ready ? <button type="button" className="rec-take-choose" disabled={disabled || busy}
        aria-pressed={active} aria-label={`Use ${variant} for ${purpose}: ${clip.text || clip.id}`}
        title={`Use ${variant} for ${purpose}`} onClick={() => { if (!active) actions.onSelect(clip.id, variant); }}>
        {label}
      </button> : <span className="rec-take-choose">{label}</span>}
      <button type="button" className="rec-take-play" disabled={disabled}
        aria-label={`${playLabel}: ${clip.text || clip.id}`} title={playLabel}
        onClick={() => actions.onPlay(clip.id, undefined, variant)}>
        {playing ? <Square size={13} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
      </button>
    </div>;
  }

  return <div className="rec-take-audio" role="group" aria-label={`${evaluation ? "Playback audio" : "Training audio"}: ${clip.text || clip.id}`}>
    <div className="rec-take-header">
      <span className="rec-take-purpose">{evaluation ? "Playback audio" : "Training audio"}</span>
      <div className="rec-take-variants rec-toggle">
        {variantControl("original")}
        {ready && variantControl("enhanced")}
      </div>
      {status && <span className="rec-take-status" role="status">{status}</span>}
      {!pending && !ready && <button type="button" className="button button-ghost rec-take-enhance" disabled={disabled || busy}
        onClick={() => actions.onEnhance(clip.id)}>
        {failed ? <RotateCcw size={13} aria-hidden="true" /> : <Sparkles size={13} aria-hidden="true" />}
        {failed ? "Retry" : "Remove noise"}
      </button>}
    </div>
    <TakePreview key={`${clip.id}-${clip.recordingId}-${selected}`} clip={clip} actions={actions} disabled={disabled} />
  </div>;
}
