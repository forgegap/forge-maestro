import { useEffect, useId, useRef, useState } from "react";
import { AudioLines, FileAudio, Plus, Trash2, Upload } from "lucide-react";
import { AudioWaveform } from "../ui/AudioPlayer";
import type { Clip } from "../contracts";
import { AUDIO_FILE_ACCEPT } from "./capture";
import { TakeAudio, type TakeAudioActions } from "./TakeAudio";

type Draft = { id: string; file: File; transcript: string; error?: string };

function DraftPreview({ file }: { file: File }) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (file.size > 32 * 1024 * 1024) return;
    const source = URL.createObjectURL(file);
    const observer = new IntersectionObserver(([entry]) => setUrl(entry.isIntersecting ? source : ""));
    observer.observe(ref.current!);
    return () => { observer.disconnect(); URL.revokeObjectURL(source); };
  }, [file]);
  return <div className="rec-draft-wave" ref={ref}>{url && <AudioWaveform url={url} fraction={1} />}</div>;
}

export function AudioImports({ maxSeconds, saved, audioActions, onSave, onBusy }: {
  maxSeconds: number;
  saved: Clip[];
  audioActions: TakeAudioActions;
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

  return <section className="rec-import" aria-label="Import audio files" onDragOver={event => event.preventDefault()} onDrop={event => {
    event.preventDefault();
    addFiles(event.dataTransfer.files);
  }}>
    <input type="file" multiple accept={AUDIO_FILE_ACCEPT} hidden ref={input} aria-label="Choose audio files" onChange={event => {
      addFiles(event.currentTarget.files);
      event.currentTarget.value = "";
    }} />
    {!drafts.length && <>
      <button type="button" className="rec-import-drop" disabled={busy} onClick={() => input.current?.click()}>
        <span className="section-icon"><Upload size={17} aria-hidden="true" /></span>
        <span>Drop audio files here or <u>choose files</u></span>
        <span className="rec-note">Up to 32 MB per file · {maxSeconds} sec per clip</span>
      </button>
      <p className="rec-note">Use short recordings of your voice. Enter exactly what you said in each clip.</p>
    </>}
    {!!drafts.length && <form className="rec-import-form" aria-labelledby={titleId} onSubmit={event => { event.preventDefault(); void saveFiles(); }}>
      <div className="rec-import-toolbar">
        <h2 className="fg-title" id={titleId}>Transcripts</h2>
        <span className="rec-note">{drafts.length} {drafts.length === 1 ? "file" : "files"}</span>
      </div>
      <ul className="rec-import-list">
        {drafts.map(draft => <li className="rec-import-row card" key={draft.id}>
          <div className="rec-import-row-top">
            <span className="section-icon"><FileAudio size={17} aria-hidden="true" /></span>
            <strong>{draft.file.name}</strong>
            <DraftPreview file={draft.file} />
            <button type="button" className="icon-button" aria-label={`Remove ${draft.file.name}`} disabled={busy} onClick={() => {
              setDrafts(current => current.filter(item => item.id !== draft.id));
            }}><Trash2 size={16} aria-hidden="true" /></button>
          </div>
          <label className="sample-label">Exact transcript
            <textarea className="field" aria-label={`Transcript for ${draft.file.name}`} placeholder="Enter the words in the clip" rows={2}
              maxLength={4000} value={draft.transcript} disabled={busy} onChange={event => {
                const transcript = event.currentTarget.value;
                setDrafts(current => current.map(item => item.id === draft.id ? { ...item, transcript } : item));
              }} />
          </label>
          {draft.error && <p className="rec-error" role="alert">{draft.error}</p>}
        </li>)}
      </ul>
      <div className="rec-import-toolbar">
        <button type="button" className="button button-secondary" disabled={busy} onClick={() => input.current?.click()}>
          <Plus size={15} aria-hidden="true" /> Add files
        </button>
        <button type="submit" className="button button-primary" disabled={busy || drafts.some(draft => !draft.transcript.trim())}>
          {busy ? "Adding clips…" : drafts.length === 1 ? "Import 1 file" : `Import ${drafts.length} files`}
        </button>
      </div>
    </form>}
    {notice && <p className="rec-feedback" role="status">{notice}</p>}
    {!!saved.length && <div className="rec-import-saved">
      <h3 className="fg-title"><AudioLines size={17} aria-hidden="true" /> Imported takes</h3>
      <ul className="rec-import-list">
        {saved.map((clip, index) => <li key={clip.id} className="rec-import-row card">
          <div><strong>Clip {index + 1}</strong><p>{clip.text}</p></div>
          <TakeAudio clip={clip} actions={audioActions} disabled={busy} />
        </li>)}
      </ul>
    </div>}
  </section>;
}
