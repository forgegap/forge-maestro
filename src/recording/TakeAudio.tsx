import { useId } from "react";
import { Play, RotateCcw, Sparkles, Square } from "lucide-react";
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
  const radioName = useId();
  const selected = clip.audioVariant ?? "original";
  const ready = clip.enhancement === "ready";
  const pending = clip.enhancement === "pending";
  const failed = clip.enhancement === "failed";
  const busy = actions.busyClips.has(clip.id);
  const evaluation = /^T\d/i.test(clip.id);

  function preview(variant: AudioVariant) {
    const playing = actions.playingClip === takePlaybackKey(clip.id, variant);
    const label = variant === "original" ? "original" : "enhanced";
    return <button type="button" className="button button-secondary" disabled={disabled}
      aria-label={`${playing ? "Stop" : "Play"} ${label}: ${clip.text || clip.id}`}
      onClick={() => actions.onPlay(clip.id, undefined, variant)}>
      {playing ? <Square size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
      {playing ? `Stop ${label}` : `Play ${label}`}
    </button>;
  }

  return <div className="rec-take-audio">
    <div className="rec-take-audio-status">
      <span><Sparkles size={14} aria-hidden="true" /> Noise removal</span>
      <span role="status">{pending || (busy && !ready) ? "Enhancing…" : ready ? "Enhanced audio ready" : failed ? "Enhancement failed. Original saved." : "Original audio saved"}</span>
    </div>
    <div className="rec-take-audio-controls">
      <div className="rec-take-preview" role="group" aria-label={`Audio previews: ${clip.text || clip.id}`}>
        {preview("original")}
        {ready && preview("enhanced")}
        {!pending && !ready && <button type="button" className="button button-ghost" disabled={disabled || busy}
          onClick={() => actions.onEnhance(clip.id)}>
          {failed ? <RotateCcw size={14} aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
          {failed ? "Retry noise removal" : "Remove noise"}
        </button>}
      </div>
      {ready && <fieldset className="rec-take-selection" disabled={disabled || busy}>
        <legend>{evaluation ? "Use for playback" : "Use for training"}</legend>
        <div>
          {(["original", "enhanced"] as const).map(variant => <label key={variant}>
            <input type="radio" name={radioName} checked={selected === variant} onChange={() => actions.onSelect(clip.id, variant)} />
            {variant === "original" ? "Original" : "Enhanced"}
          </label>)}
        </div>
      </fieldset>}
    </div>
  </div>;
}
