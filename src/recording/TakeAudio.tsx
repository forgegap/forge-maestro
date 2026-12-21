import { Check, Play, RotateCcw, Sparkles, Square } from "lucide-react";
import type { AudioVariant, Clip } from "../contracts";

type AudioClip = Pick<Clip, "id" | "text" | "enhancement" | "audioVariant">;
export type TakeAudioActions = {
  playingClip: string | null;
  busyClips: ReadonlySet<string>;
  onPlay: (clipId: string, atMs?: number, variant?: AudioVariant) => void;
  onSelect: (clipId: string, variant: AudioVariant) => void;
  onEnhance: (clipId: string) => void;
};

export function takePlaybackKey(id: string, variant: AudioVariant) {
  return `${id}:${variant}`;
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
        <Check size={13} aria-hidden="true" className="rec-take-check" />{label}
      </button> : <span className="rec-take-choose">{label}</span>}
      <button type="button" className="rec-take-play" disabled={disabled}
        aria-label={`${playLabel}: ${clip.text || clip.id}`} title={playLabel}
        onClick={() => actions.onPlay(clip.id, undefined, variant)}>
        {playing ? <Square size={13} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
      </button>
    </div>;
  }

  return <div className="rec-take-audio" role="group" aria-label={`${evaluation ? "Playback audio" : "Training audio"}: ${clip.text || clip.id}`}>
    <span className="rec-take-purpose">{evaluation ? "Playback audio" : "Training audio"}</span>
    <div className="rec-take-variants">
      {variantControl("original")}
      {ready && variantControl("enhanced")}
    </div>
    <span className={`rec-take-status${status ? "" : " rec-take-status-hidden"}`} role="status">{ready ? "Enhanced audio ready" : status}</span>
    {!pending && !ready && <button type="button" className="button button-ghost rec-take-enhance" disabled={disabled || busy}
      onClick={() => actions.onEnhance(clip.id)}>
      {failed ? <RotateCcw size={13} aria-hidden="true" /> : <Sparkles size={13} aria-hidden="true" />}
      {failed ? "Retry" : "Remove noise"}
    </button>}
  </div>;
}
