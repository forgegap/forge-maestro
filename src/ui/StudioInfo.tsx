import { useId, useRef } from 'react'
import {
  Activity, AudioLines, BadgeInfo, CheckCheck, FileAudio, Headphones, Info,
  Library, ListMusic, Mic, ShieldCheck, Tag, X,
} from 'lucide-react'
import './studio-ui.css'

const topics = {
  usage: {
    label: 'model licenses',
    title: 'Personal and commercial use',
    icon: ShieldCheck,
    summary: 'Your choice filters the model catalog. Personal use includes F5-TTS, whose model weights carry a noncommercial license.',
    detailLabel: 'Using your voice for work',
    detail: 'Choose commercial use for client work, paid content or a product. Check the license listed for your model before sharing its trained files.',
  },
  engine: {
    label: 'choosing a model',
    title: 'Choosing a model',
    icon: AudioLines,
    summary: 'Models differ in how they learn your voice and how you guide its delivery. Qwen3-TTS trains a named voice. GPT-SoVITS and F5-TTS can use a reference take to guide a reading.',
    detailLabel: 'Where you can train',
    detail: 'Check the hardware listed for each model. Sesame CSM trains through MLX on Apple Silicon. ForgeMaestro downloads the base model and prepares its runtime on your first training run.',
  },
  setup: {
    label: 'voice projects',
    title: 'Your voice project',
    icon: Tag,
    summary: 'A project keeps your recordings, training runs and finished voices together. Give it a name you’ll recognize in the studio and voice library.',
    detailLabel: 'Comparing models',
    detail: 'Create a project for each model you want to compare. Use the same test lines in the voice library to judge each voice.',
  },
  readiness: {
    label: 'training readiness',
    title: 'Getting ready to train',
    icon: CheckCheck,
    summary: 'ForgeMaestro checks free space on the drive where it stores your voices, along with your RAM, available accelerator and local training runtime.',
    detailLabel: 'What the result means',
    detail: 'Storage and memory figures are estimates. Resolve any required items before training. You can still record your voice while those issues are open.',
  },
  recording: {
    label: 'recording a take',
    title: 'Recording a take',
    icon: Mic,
    summary: 'With Hands-free on, a short pause after you speak saves the take and advances. Turn it off to choose when to save and move on.',
    detailLabel: 'Review or replace a take',
    detail: 'Select a saved line and choose Play take. Choose Record again to replace it, or Import WAV to bring in an existing recording.',
  },
  training: {
    label: 'how training works',
    title: 'What happens in training',
    icon: Activity,
    summary: 'The first run downloads model files and prepares the runtime. Your recordings and trained voice files stay on this device.',
    detailLabel: 'Epochs and progress',
    detail: 'An epoch is one pass through your training recordings. Start with the model’s default. Follow the current stage in Training, or open the logs for details.',
  },
  library: {
    label: 'the voice library',
    title: 'Your trained voices',
    icon: Library,
    summary: 'A completed training run adds a voice to your library. Choose a voice, enter text and generate audio to hear it.',
    detailLabel: 'Audio and model files',
    detail: 'To export a reading, select an audio format such as WAV or MP3 and choose Save audio. Use Model files to open the trained voice files on this device.',
  },
  script: {
    label: 'the recording script',
    title: 'Training and reference lines',
    icon: ListMusic,
    summary: 'Training lines cover sounds, names and delivery styles. Read the displayed words and follow the delivery cue.',
    detailLabel: 'Reference takes and listening tests',
    detail: 'Reference takes can guide delivery on models that support them. The voice library’s test prompts are kept out of training so you can hear the voice read new text.',
  },
  production: {
    label: 'turning scripts into audio',
    title: 'Turn a script into audio',
    icon: FileAudio,
    summary: 'Write or paste up to 20,000 characters, or use Import script to open a plain text or Markdown file. Choose Generate audio to hear it in the selected voice.',
    detailLabel: 'Save a reading',
    detail: 'When the audio is ready, choose a format and select Save audio to pick where it goes.',
  },
  playground: {
    label: 'auditioning a voice',
    title: 'Auditioning a voice',
    icon: Headphones,
    summary: 'Choose a test prompt to hear text kept out of training. Listen for your accent, timing and how the voice handles difficult words.',
    detailLabel: 'Try a different delivery',
    detail: 'If the voice has saved reference deliveries, choose one before generating to hear how it changes the reading.',
  },
  profile: {
    label: 'voice profiles',
    title: 'Voice profiles',
    icon: Tag,
    summary: 'Change the name you see in the voice library or add labels to describe the voice. Labels help you organize your work.',
    detailLabel: 'Add a laugh recording',
    detail: 'Import a WAV of your laugh. When this voice reads a script, [laughs] plays that take at the cue.',
  },
  audition: {
    label: 'voice audition samples',
    title: 'Try different readings',
    icon: Headphones,
    summary: 'Choose a sample to load its text into the script. Generate it to hear how your trained voice handles that kind of reading.',
    detailLabel: 'What to listen for',
    detail: 'Check pacing, clarity and names. Try the same sample with another voice or saved delivery to compare.',
  },
  dialogue: {
    label: 'writing dialogue',
    title: 'Write dialogue with multiple voices',
    icon: AudioLines,
    summary: 'Assign a trained voice to each turn and arrange the turns in playback order. Choose a language and a saved delivery when the voice supports them.',
    detailLabel: 'Add cues',
    detail: '[pause] inserts a short silence. [laughs] plays a saved laugh take. Insert a saved delivery to change how the voice reads the following text, or use [neutral] to return to its default delivery.',
  },
  pronunciation: {
    label: 'pronunciation',
    title: 'Pronouncing uncommon words',
    icon: BadgeInfo,
    summary: 'Add names, abbreviations or technical terms to the customizable training lines. Read each term as you’d say it in conversation.',
    detailLabel: 'When a generated word sounds wrong',
    detail: 'Try spelling the word as it sounds. For initialisms, try writing the letters with spaces between them.',
  },
} as const

export type StudioInfoTopic = keyof typeof topics

export function StudioInfo({ topic, className }: { topic: StudioInfoTopic; className?: string }) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const beganOnBackdrop = useRef(false)
  const { label, title, icon: Icon, summary, detailLabel, detail } = topics[topic]

  function open() {
    if (!dialog.current || dialog.current.open) return
    dialog.current.showModal()
    heading.current?.focus({ preventScroll: true })
  }

  function close() {
    dialog.current?.close()
  }

  return <>
    <button
      ref={trigger}
      type="button"
      className={className ? `studio-info-button ${className}` : 'studio-info-button'}
      aria-label={`About ${label}`}
      aria-haspopup="dialog"
      aria-controls={id}
      title={`About ${label}`}
      onClick={open}
    >
      <Info size={17} strokeWidth={1.8} aria-hidden="true" />
    </button>
    <dialog
      ref={dialog}
      id={id}
      className="studio-info-dialog"
      aria-labelledby={`${id}-title`}
      onClose={() => trigger.current?.focus({ preventScroll: true })}
      onPointerDown={event => { beganOnBackdrop.current = event.target === event.currentTarget }}
      onClick={event => {
        if (beganOnBackdrop.current && event.target === event.currentTarget) close()
        beganOnBackdrop.current = false
      }}
    >
      <div className="studio-info-content">
        <div className="studio-info-icon"><Icon size={22} strokeWidth={1.9} aria-hidden="true" /></div>
        <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>{title}</h2>
        <button type="button" className="icon-button studio-info-dismiss" aria-label="Close explanation" onClick={close}><X size={19} aria-hidden="true" /></button>
        <p>{summary}</p>
        <div className="studio-info-detail">
          <h3>{detailLabel}</h3>
          <p>{detail}</p>
        </div>
        <footer><button type="button" className="button button-primary" onClick={close}>Got it</button></footer>
      </div>
    </dialog>
  </>
}
