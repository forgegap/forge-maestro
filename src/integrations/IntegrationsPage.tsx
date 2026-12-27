import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Bot, CodeXml, Copy, Download, Monitor, Plug, ShieldCheck, Terminal } from 'lucide-react'
import type { McpClient, McpStatus } from '../contracts'
import './integrations.css'

const clients = [
  { id: 'codex', name: 'Codex', detail: 'App, editor and CLI', icon: CodeXml },
  { id: 'claude-desktop', name: 'Claude Desktop', detail: 'Local Code tab sessions', icon: Monitor },
  { id: 'claude-code', name: 'Claude Code CLI', detail: 'Terminal profile', icon: Terminal },
  { id: 'grok-build', name: 'Grok Build', detail: 'Agents Window and CLI', icon: Bot },
  { id: 'other', name: 'Other MCP clients', detail: 'Manual stdio setup', icon: Plug },
] as const

type Action = 'install' | 'copy'
type Feedback = { message: string; kind: 'success' | 'error' }

export function IntegrationsPage({ hasProject, hasVoices, onTrain, report }: {
  hasProject: boolean
  hasVoices: boolean
  onTrain: () => void
  report: (cause: unknown) => string
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [status, setStatus] = useState<McpStatus>()
  const [accessError, setAccessError] = useState('')
  const [updating, setUpdating] = useState(false)
  const [pending, setPending] = useState<{ client: McpClient; action: Action }>()
  const [feedback, setFeedback] = useState<Partial<Record<McpClient, Feedback>>>({})
  const enabled = status?.enabled === true

  const loadStatus = useCallback(async (signal?: AbortSignal) => {
    setAccessError('')
    try {
      const next = await window.maestro.getMcpStatus()
      if (!signal?.aborted) setStatus(next)
    } catch (cause) {
      if (!signal?.aborted) setAccessError(report(cause))
    }
  }, [report])

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    const controller = new AbortController()
    void loadStatus(controller.signal)
    return () => controller.abort()
  }, [loadStatus])

  async function toggleAccess() {
    if (!status || updating || pending) return
    setUpdating(true)
    setAccessError('')
    try {
      setStatus(await window.maestro.setMcpEnabled({ enabled: !enabled }))
    } catch (cause) {
      setAccessError(report(cause))
    } finally {
      setUpdating(false)
    }
  }

  async function run(client: McpClient, action: Action) {
    if (pending || updating || (action === 'install' && !enabled)) return
    setPending({ client, action })
    setFeedback(previous => ({ ...previous, [client]: undefined }))
    try {
      const isClaudeDesktop = client === 'claude-desktop'
      let message: string
      if (action === 'install') {
        const { status } = await window.maestro.installMcpClient({ client })
        const outcome = status === 'already-installed' ? 'Already configured.' : 'Installed.'
        const nextStep = isClaudeDesktop
          ? 'Quit and reopen Claude Desktop, then start a local session in the Code tab.'
          : 'Open a new client session to use ForgeMaestro.'
        message = `${outcome} ${nextStep}`
      } else {
        await window.maestro.copyMcpConfig({ client })
        const nextStep = isClaudeDesktop
          ? 'Add the ForgeMaestro entry under mcpServers in claude_desktop_config.json, then quit and reopen Claude Desktop.'
          : 'Add it to your client’s MCP configuration.'
        const enableStep = enabled ? '' : ' Turn on local MCP access to use ForgeMaestro.'
        message = `Setup copied. ${nextStep}${enableStep}`
      }
      setFeedback(previous => ({ ...previous, [client]: { kind: 'success', message } }))
    } catch (cause) {
      setFeedback(previous => ({ ...previous, [client]: { kind: 'error', message: report(cause) } }))
    } finally {
      setPending(undefined)
    }
  }

  return <div className="mcp-page">
    <div className="page-title">
      <h1 ref={heading} tabIndex={-1}>Integrations</h1>
    </div>
    <section className="card fg-lit mcp-card" aria-labelledby="mcp-access-title">
      <div className="mcp-access">
        <div className="card-title">
          <span className={enabled ? 'symbol large mint' : 'symbol large'}><ShieldCheck size={22} aria-hidden="true" /></span>
          <div>
            <h2 className="fg-title-sm" id="mcp-access-title">Local MCP access</h2>
            <p className="muted fg-body-sm" id="mcp-access-description">Clients can see voice names and paths to generated files. Keep ForgeMaestro open.</p>
          </div>
        </div>
        {accessError && !status ? <button type="button" className="button button-secondary"
          onClick={() => void loadStatus()}>Try again</button>
          : <button type="button" role="switch" aria-checked={enabled} aria-labelledby="mcp-access-title"
            aria-describedby="mcp-access-description" className="mcp-switch" disabled={!status || updating || Boolean(pending)}
            onClick={() => void toggleAccess()}>
            <span className="mcp-switch-track" aria-hidden="true" />
            {(updating || !status) && <span className="fg-caption muted">{updating ? 'Saving…' : 'Checking…'}</span>}
          </button>}
      </div>
      {accessError && <p className="error" role="alert">{accessError}</p>}
      <p className="mcp-sr-only" role="status" aria-atomic="true">
        {status && (enabled ? 'Local MCP access is on.' : 'Local MCP access is off.')}
      </p>
    </section>

    <section className="mcp-clients" aria-labelledby="mcp-clients-title">
      <h2 className="fg-title" id="mcp-clients-title">Connect a client</h2>
      <ul className="card fg-lit mcp-client-list" role="list">
        {clients.map(({ id, name, detail, icon: Icon }) => {
          const result = feedback[id]
          return <li key={id} className="mcp-client">
            <div className="mcp-client-row">
              <div className="mcp-client-profile">
                <span className="symbol"><Icon size={16} aria-hidden="true" /></span>
                <div><h3>{name}</h3><p className="muted fg-caption">{detail}</p></div>
              </div>
              <div className="mcp-client-actions">
                <button type="button" aria-label={`Copy setup for ${name}`} className="button button-ghost"
                  disabled={Boolean(pending) || updating} onClick={() => void run(id, 'copy')}>
                  <Copy size={14} aria-hidden="true" /> {pending?.client === id && pending.action === 'copy' ? 'Copying…' : 'Copy setup'}
                </button>
                {id !== 'other' && <button type="button" aria-label={`Install ForgeMaestro for ${name}`} className="button button-secondary"
                  disabled={!enabled || Boolean(pending) || updating} onClick={() => void run(id, 'install')}>
                  <Download size={14} aria-hidden="true" /> {pending?.client === id && pending.action === 'install' ? 'Installing…' : 'Install'}
                </button>}
              </div>
            </div>
            <div className="mcp-client-feedback" aria-live="polite" aria-atomic="true">
              {result && <p className={result.kind === 'error' ? 'error' : undefined}>{result.message}</p>}
            </div>
          </li>
        })}
      </ul>
      {status && !enabled && <p className="muted fg-caption">Enable local MCP access to install a client configuration.</p>}
    </section>

    {!hasVoices && <section className="card fg-lit mcp-card" aria-label="Voice availability">
      <div className="mcp-voice-empty"><p className="muted">Train a voice to generate speech.</p>
        <button type="button" className="button button-ghost" onClick={onTrain}>
          {hasProject ? 'Open training' : 'Create a voice project'} <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </section>}
    <details className="mcp-commands">
      <summary>Client commands</summary>
      <div className="mcp-command-help">
        <p className="muted">Start a new client session or reload MCP tools after setup.</p>
        <dl>
          <div><dt><code>list_voices</code></dt><dd>Find a voice and its ID.</dd></div>
          <div><dt><code>generate_speech</code></dt><dd>Send the voice ID and script.</dd></div>
          <div><dt><code>get_speech</code></dt><dd>Use the job ID to find the local WAV file.</dd></div>
          <div><dt><code>cancel_speech</code></dt><dd>Cancel a job started through MCP.</dd></div>
        </dl>
      </div>
    </details>
  </div>
}
