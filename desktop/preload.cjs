const { contextBridge, ipcRenderer } = require('electron')

const send = (command) => (args) => ipcRenderer.invoke(`maestro:${command}`, args)
const sendBytes = (command) => async (args) => {
  const audio = await send(command)(args)
  if (ArrayBuffer.isView(audio)) {
    return audio.buffer.slice(audio.byteOffset, audio.byteOffset + audio.byteLength)
  }
  return audio
}

contextBridge.exposeInMainWorld('maestro', {
  getMcpStatus: send('getMcpStatus'),
  setMcpEnabled: send('setMcpEnabled'),
  installMcpClient: send('installMcpClient'),
  copyMcpConfig: send('copyMcpConfig'),
  getState: send('getState'),
  createProject: send('createProject'),
  setRecordingLevel: send('setRecordingLevel'),
  saveClip: send('saveClip'),
  getClip: sendBytes('getClip'),
  enhanceClip: send('enhanceClip'),
  selectClipVariant: send('selectClipVariant'),
  checkTakeSounds: send('checkTakeSounds'),
  getDeviceReadiness: send('getDeviceReadiness'),
  startPreparation: send('startPreparation'),
  startRecordingExample: send('startRecordingExample'),
  startTraining: send('startTraining'),
  cancelJob: send('cancelJob'),
  startSynthesis: send('startSynthesis'),
  startDialogue: send('startDialogue'),
  saveVoiceProfile: send('saveVoiceProfile'),
  saveVoiceDelivery: send('saveVoiceDelivery'),
  saveVoiceEffect: send('saveVoiceEffect'),
  getVoiceEffect: sendBytes('getVoiceEffect'),
  getAudio: sendBytes('getAudio'),
  exportAudio: send('exportAudio'),
  revealModel: send('revealModel'),
  onChange(callback) {
    if (typeof callback !== 'function') throw new TypeError('A change callback is required.')
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('maestro:change', listener)
    return () => ipcRenderer.removeListener('maestro:change', listener)
  },
})
