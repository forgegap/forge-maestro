import { useId, useRef, useState } from "react";
import { AudioLines, FileUp, Play, Square, Trash2 } from "lucide-react";
import type { Clip } from "../contracts";
import { AUDIO_FILE_ACCEPT } from "./capture";

type Draft = { id: string; file: File; transcript: string; error?: string };

export function AudioImports({ maxSeconds, saved, playingClip, onPlay, onSave, onBusy }: {
  maxSeconds: number;
  saved: Clip[];
  playingClip: string | null;
  onPlay: (clipId: string) => void;
  onSave: (draft: Draft) => Promise<void>;
  onBusy: (busy: boolean) => void;
}) {
  const titleId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  function addFiles(files: FileList | null) {
    if (!files?.length || busy) return;
    const additions = Array.from(files, file => ({ id: "I-" + crypto.randomUUID(), file, transcript: "" }));
    setDrafts(current => [...current, ...additions]);
    setNotice("");
  }

  async function saveFiles() {
    if (busy || !drafts.length || drafts.some(draft => !draft.transcript.trim())) return;
    setBusy(true);
    onBusy(true);
    setNotice("");
    let accepted = 0;
    try {
      for (const draft of drafts) {
        try {
          await onSave(draft);
          setDrafts(current => current.filter(item => item.id !== draft.id));
          accepted++;
        } catch (error) {
          const message = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, "") : "This file could not be saved.";
          setDrafts(current => current.map(item => item.id === draft.id ? { ...item, error: message } : item));
        }
      }
      if (accepted) setNotice(accepted === 1 ? "1 clip added." : `${accepted} clips added.`);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }

  return <section className="rec-import" aria-labelledby={titleId}>
    <div className="rec-import-drop" onDragOver={event => event.preventDefault()} onDrop={event => {
      event.preventDefault();
      addFiles(event.dataTransfer.files);
    }}>
      <div className="rec-mark"><FileUp size={21} aria-hidden="true" /></div>
      <div className="rec-import-copy">
        <h2 id={titleId}>Import audio files</h2>
        <p>Use short recordings of your voice. Enter exactly what you said in each clip.</p>
        <p className="rec-import-limit">Up to {maxSeconds} seconds and 32 MB per file.</p>
      </div>
      <button type="button" className="button button-secondary" disabled={busy} onClick={() => input.current?.click()}>
        <FileUp size={16} aria-hidden="true" /> Choose files
      </button>
      <input type="file" multiple accept={AUDIO_FILE_ACCEPT} hidden ref={input} aria-label="Choose audio files" onChange={event => {
        addFiles(event.currentTarget.files);
        event.currentTarget.value = "";
      }} />
    </div>
    {!!drafts.length && <form className="rec-import-form" onSubmit={event => { event.preventDefault(); void saveFiles(); }}>
      <ul className="rec-import-list">
        {drafts.map(draft => <li className="rec-import-row" key={draft.id}>
          <div className="rec-import-row-top">
            <strong>{draft.file.name}</strong>
            <button type="button" className="icon-button" aria-label={`Remove ${draft.file.name}`} disabled={busy} onClick={() => {
              setDrafts(current => current.filter(item => item.id !== draft.id));
            }}><Trash2 size={16} aria-hidden="true" /></button>
          </div>
          <textarea className="field" aria-label={`Transcript for ${draft.file.name}`} placeholder="What did you say?" rows={2}
            maxLength={4000} value={draft.transcript} disabled={busy} onChange={event => {
              const transcript = event.currentTarget.value;
              setDrafts(current => current.map(item => item.id === draft.id ? { ...item, transcript } : item));
            }} />
          {draft.error && <p className="rec-error" role="alert">{draft.error}</p>}
        </li>)}
      </ul>
      <button type="submit" className="button button-primary" disabled={busy || drafts.some(draft => !draft.transcript.trim())}>
        {busy ? "Adding clips…" : drafts.length === 1 ? "Add clip" : `Add ${drafts.length} clips`}
      </button>
    </form>}
    {notice && <p className="rec-feedback" role="status">{notice}</p>}
    {!!saved.length && <div className="rec-import-saved">
      <h3><AudioLines size={17} aria-hidden="true" /> Imported takes</h3>
      <ul className="rec-import-list">
        {saved.map((clip, index) => <li key={clip.id} className="rec-import-saved-row">
          <div><strong>Clip {index + 1}</strong><p>{clip.text}</p></div>
          <button type="button" className="icon-button" aria-label={(playingClip === clip.id ? "Stop" : "Play") + ` imported clip ${index + 1}`}
            disabled={busy} onClick={() => onPlay(clip.id)}>
            {playingClip === clip.id ? <Square size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          </button>
        </li>)}
      </ul>
    </div>}
  </section>;
}
