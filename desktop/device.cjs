const { execFile } = require('node:child_process')
const { stat, statfs } = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')

const run = promisify(execFile)
const GiB = 1024 ** 3
const MiB = 1024 ** 2

// Local Apple Silicon smoke runs used about 4.8 GiB of Qwen cache and 2.3 GiB
// per exported checkpoint, 4 GiB of F5 cache and 1.3 GiB for the voice, and
// 3.7 GiB of CSM cache. GPT-SoVITS used roughly 2 GiB of model assets in its
// checkout. Disk pairs give a start floor and a larger working allowance for
// extraction, copies, optimizer state and longer takes. Memory estimates include
// OS headroom. They are advisory because memory use varies by dataset and device.
const engines = new Map([
  ['voxcpm2', {
    // VoxCPM2 is a 2B model. Estimates include room for Torch and downloads.
    memory: [16, 32], work: [0.5, 4], runtime: [2, 6], weights: [5, 8],
    label: 'VoxCPM2', revision: '7936080b41163874f38610f46f438e2c0757f9fd',
    files: ['config.json', 'model.safetensors', 'audiovae.pth', 'special_tokens_map.json',
      'tokenizer_config.json', 'tokenizer.json', 'tokenization_voxcpm2.py'],
  }],
  ['qwen', {
    memory: [8, 16], work: [2, 8], runtime: [1, 3], weights: [2, 3],
    label: 'Qwen3-TTS 0.6B', revision: '5d83992436eae1d760afd27aff78a71d676296fc',
    files: ['model.safetensors', 'speech_tokenizer/model.safetensors'],
  }],
  ['gpt-sovits', {
    memory: [8, 16], work: [0.25, 8], runtime: [1, 3], weights: [1, 3],
    label: 'GPT-SoVITS v2Pro', revision: '8f8857563c040d542de108a2c18b0425abd6c9c5',
    files: ['s1v3.ckpt', 'v2Pro/s2Gv2Pro.pth', 'v2Pro/s2Dv2Pro.pth', 'sv/pretrained_eres2netv2w24s4ep4.ckpt'],
  }],
  ['f5', {
    memory: [8, 16], work: [1, 8], runtime: [1, 3], weights: [1, 2],
    label: 'F5-TTS v1 Base', revision: '84e5a410d9cead4de2f847e7c9369a6440bdfaca',
    files: ['F5TTS_v1_Base/model_1250000.safetensors', 'F5TTS_v1_Base/vocab.txt'],
  }],
  ['csm', {
    memory: [12, 24], work: [0.25, 8], runtime: [0, 1], weights: [2, 4],
    label: 'Sesame CSM 1B', revision: '10c4a461aea3cc4445f4b12ad24eed4cbc1f1be7',
    files: ['ckpt.safetensors'],
  }],
])
const supportedPlatforms = new Set(['darwin', 'win32', 'linux'])
const noAdditionalSpace = [0, 0]

function isIntelMac({ platform, arch }) {
  return platform === 'darwin' && arch === 'x64'
}

function engineSupportIssue(engine, runtime) {
  if (engine === 'voxcpm2' && !(runtime.platform === 'darwin' && runtime.arch === 'arm64') &&
      !(['win32', 'linux'].includes(runtime.platform) && runtime.arch === 'x64')) {
    return 'VoxCPM2 requires Apple Silicon or a 64-bit Windows or Linux computer.'
  }
  if (engine === 'csm' && (runtime.platform !== 'darwin' || runtime.arch !== 'arm64')) {
    return 'Sesame CSM requires an Apple Silicon Mac.'
  }
  if (isIntelMac(runtime) && engine !== 'qwen' && engine !== 'kokoro') return 'Choose Qwen3-TTS to train or generate speech on an Intel Mac.'
  if (!supportedPlatforms.has(runtime.platform)) return 'Local voice models require macOS, Windows or Linux.'
  return null
}

async function existingFile(filename, nonempty = false) {
  try {
    const info = await stat(filename)
    return info.isFile() && (!nonempty || info.size > 0)
  } catch {
    return false
  }
}

async function assetsFor(dataDir, engine, settings, platform, arch) {
  const cache = path.join(dataDir, 'runtimes', engine)
  const intelMac = isIntelMac({ platform, arch })
  const runtime = path.join(cache, intelMac ? 'intel-python312-v1' : engine === 'voxcpm2' ? 'python311-v1' : 'python312-v1')
  const envKey = engine.replaceAll('-', '_').toUpperCase()
  const pythonOverride = process.env[`MAESTRO_${envKey}_PYTHON`]
  const weightsOverride = process.env[`MAESTRO_${envKey}_BASE`]
  const weightsDir = weightsOverride || path.join(cache, 'weights', settings.label)
  const python = path.join(runtime, intelMac ? '.pixi/envs/default/bin/python' : platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
  const [runtimeFiles, weightsFiles] = await Promise.all([
    Promise.all(pythonOverride
      ? [existingFile(pythonOverride)]
      : [existingFile(python), existingFile(path.join(runtime, '.maestro-ready'))]),
    Promise.all([
      weightsOverride ? true : existingFile(path.join(weightsDir, `.maestro-${settings.revision}`)),
      ...settings.files.map((file) => existingFile(path.join(weightsDir, file), true)),
    ]),
  ])
  return { cachedRuntime: runtimeFiles.every(Boolean), cachedWeights: weightsFiles.every(Boolean) }
}

async function localCommand(command, args) {
  try {
    const { stdout } = await run(command, args, {
      timeout: 1500, killSignal: 'SIGKILL', maxBuffer: 8192, windowsHide: true,
    })
    return stdout
  } catch {
    return null
  }
}

async function detectNvidia(platform) {
  if (platform !== 'win32' && platform !== 'linux') return null
  const executable = platform === 'win32' ? 'nvidia-smi.exe' : 'nvidia-smi'
  const directories = [
    ...(platform === 'win32' ? [
      path.join(process.env.SystemRoot || 'C:\\Windows', 'System32'),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'NVIDIA Corporation', 'NVSMI'),
    ] : ['/usr/bin', '/usr/local/bin', '/usr/lib/wsl/lib']),
    ...(process.env.PATH ?? '').split(path.delimiter),
  ]
  const candidates = [...new Set(directories.filter((directory) => path.isAbsolute(directory)))]
    .map((directory) => path.join(directory, executable))
  const exists = await Promise.all(candidates.map((file) => existingFile(file)))
  const command = candidates.find((_file, index) => exists[index])
  if (!command) return null

  const output = await localCommand(command, ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'])
  if (!output) return null
  const devices = output.trim().split(/\r?\n/).flatMap((line) => {
    const result = /^([^\x00-\x1f]{1,100}),\s*(\d+|\[?N\/A\]?)\s*$/.exec(line)
    if (!result) return []
    const memory = Number(result[2])
    return [{ name: result[1].trim(), memoryBytes: Number.isFinite(memory) ? memory * MiB : null }]
  })
  return devices.sort((a, b) => (b.memoryBytes ?? 0) - (a.memoryBytes ?? 0))[0] ?? null
}

function trainingModeFor(engine, mode) {
  if (engine !== 'voxcpm2') {
    if (mode !== undefined) throw new Error('Voice creation mode is only available for VoxCPM2.')
    return undefined
  }
  if (mode === undefined) return 'clone'
  if (mode !== 'clone' && mode !== 'finetune') throw new Error('Choose a valid VoxCPM2 voice creation mode.')
  return mode
}

function limitsFor(engine, device, assets, trainingMode) {
  const settings = engines.get(engine)
  if (!settings) throw new Error('Select a supported model.')
  const { cachedRuntime, cachedWeights } = assets
  // The Intel environment needs room for its Conda packages and their extracted files.
  const runtime = cachedRuntime ? noAdditionalSpace : isIntelMac(device) ? [3, 6] : settings.runtime
  // Torch installations on Windows and Linux can bring additional CUDA wheels.
  const installationHeadroom = !cachedRuntime && device.platform !== 'darwin' ? 5 : 0
  const weights = cachedWeights ? noAdditionalSpace : settings.weights
  const finetuning = trainingMode === 'finetune'
  const appleSilicon = device.platform === 'darwin' && device.arch === 'arm64'
  const memory = finetuning ? (appleSilicon ? [64, 64] : [32, 64]) : settings.memory
  const work = finetuning ? [5, 20] : settings.work
  return {
    minimumMemoryBytes: memory[0] * GiB,
    recommendedMemoryBytes: memory[1] * GiB,
    minimumDiskBytes: (work[0] + runtime[0] + weights[0]) * GiB,
    recommendedDiskBytes: (work[1] + runtime[1] + weights[1] + installationHeadroom) * GiB,
    cachedRuntime,
    cachedWeights,
    cachedAssets: cachedRuntime && cachedWeights,
  }
}

function buildDeviceReadinessReport(engine, device, assets, mode) {
  const trainingMode = trainingModeFor(engine, mode)
  const limits = limitsFor(engine, device, assets, trainingMode)
  const issues = []
  const add = (id, severity, message) => issues.push({ id, severity, message })
  const supportIssue = engineSupportIssue(engine, device)
  if (supportIssue) add('platform', 'blocker', supportIssue)
  if (!device.uvAvailable) {
    add('uv', 'blocker', 'ForgeMaestro couldn’t start uv, which prepares the local Python runtime. Reopen the bundled app or install uv and check again.')
  }
  if (device.freeDiskBytes === null) {
    add('disk-unknown', 'recommendation', 'ForgeMaestro couldn’t measure free space on the drive that stores your voices.')
  } else if (device.freeDiskBytes < limits.minimumDiskBytes) {
    add('disk-minimum', 'blocker', `Make ${limits.minimumDiskBytes / GiB} GiB available on the drive that stores your voices, then check again.`)
  } else if (device.freeDiskBytes < limits.recommendedDiskBytes) {
    const action = trainingMode === 'clone' ? 'setup and cloning' : 'setup and training'
    add('disk-recommended', 'recommendation', `Allow ${limits.recommendedDiskBytes / GiB} GiB of free space for ${action}. Longer recordings can need more.`)
  }
  if (device.totalMemoryBytes < limits.recommendedMemoryBytes) {
    const capacity = device.totalMemoryBytes < limits.minimumMemoryBytes
      ? `This device has less than the estimated ${limits.minimumMemoryBytes / GiB} GiB starting point.`
      : trainingMode === 'clone' ? 'VoxCPM2 can use additional memory for inference.'
        : 'Training can use additional memory as recordings get longer.'
    add('memory', 'recommendation', `${capacity} Allow ${limits.recommendedMemoryBytes / GiB} GiB if possible.`)
  }
  if (trainingMode === 'finetune') {
    if (device.platform === 'darwin' && device.arch === 'arm64') {
      if (device.totalMemoryBytes < 64 * GiB) {
        add('voxcpm2-mps-memory', 'blocker', 'Experimental VoxCPM2 fine-tuning on Apple Silicon needs at least 64 GiB unified memory. Reference cloning remains available.')
      } else {
        add('voxcpm2-mps', 'recommendation', 'Apple Silicon fine-tuning is experimental and can be slow. Start with a short training set before trying the Professional plan.')
      }
    } else if (device.accelerator !== 'nvidia-detected' || !device.nvidia) {
      add('voxcpm2-cuda', 'blocker', 'VoxCPM2 fine-tuning requires an NVIDIA CUDA GPU or a high-memory Apple Silicon Mac. Reference cloning remains available.')
    } else if (device.nvidia.memoryBytes !== null && device.nvidia.memoryBytes < 20_000_000_000) {
      add('voxcpm2-vram', 'blocker', 'VoxCPM2 fine-tuning needs about 20 GB of GPU memory. Use a GPU with at least 24 GiB VRAM or choose reference cloning.')
    } else {
      add('voxcpm2-vram', 'recommendation', 'Allow at least 24 GiB of VRAM for VoxCPM2 fine-tuning. The training runtime verifies CUDA and memory before starting.')
    }
  } else if (trainingMode === 'clone') {
    if (Number.isFinite(device.nvidia?.memoryBytes) && device.nvidia.memoryBytes < 8_000_000_000) {
      add('voxcpm2-inference-vram', 'recommendation', 'This NVIDIA GPU has less than 8 GB VRAM. VoxCPM2 will use the slower CPU runtime.')
    }
    add('voxcpm2-hardware', 'recommendation', 'VoxCPM2 is demanding. Allow at least 16 GiB of memory, ideally 32 GiB. Apple Silicon and CPU playback can be slow. NVIDIA CUDA with at least 8 GB VRAM is preferred.')
  } else if (engine === 'f5' || (engine !== 'csm' && device.accelerator === 'cpu')) {
    add('cpu', 'recommendation', 'CPU training can take longer. Start with a short recording session.')
  } else if (device.accelerator === 'nvidia-detected') {
    add('nvidia', 'recommendation', 'ForgeMaestro detected an NVIDIA GPU. The training runtime checks CUDA support when it starts.')
  }
  return {
    engine, ...(trainingMode ? { trainingMode } : {}), checkedAt: new Date().toISOString(), ready: issues.every((issue) => issue.severity !== 'blocker'),
    device, limits, issues,
  }
}

async function checkDeviceReadiness({ dataDir, engine, uvCommand, trainingMode }) {
  const settings = engines.get(engine)
  if (!settings) throw new Error('Select a supported model.')
  if (typeof dataDir !== 'string' || !path.isAbsolute(dataDir)) throw new Error('The local voice storage path is unavailable.')

  const { platform, arch } = process
  const [disk, uv, nvidia, assets] = await Promise.all([
    statfs(dataDir, { bigint: true }).catch(() => null),
    typeof uvCommand === 'string' && uvCommand ? localCommand(uvCommand, ['--version']) : null,
    detectNvidia(platform),
    assetsFor(dataDir, engine, settings, platform, arch),
  ])
  const device = {
    platform, arch, totalMemoryBytes: os.totalmem(), freeMemoryBytes: os.freemem(),
    freeDiskBytes: disk ? Number(disk.bavail * disk.bsize) : null,
    accelerator: platform === 'darwin' && arch === 'arm64' ? 'apple-gpu' : nvidia ? 'nvidia-detected' : 'cpu',
    uvAvailable: /^uv\s+\d/.test(uv ?? ''),
    nvidia,
  }
  return buildDeviceReadinessReport(engine, device, assets, trainingMode)
}

module.exports = { buildDeviceReadinessReport, checkDeviceReadiness, engineSupportIssue, isIntelMac, trainingModeFor }
