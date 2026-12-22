import electronUpdater from 'electron-updater'

/** What the start screen shows: a newer version, and the percent while it loads. */
export interface Update {
  version: string
  percent: number | null
  failed: boolean
}
const update: Update = { version: '', percent: null, failed: false }

const { autoUpdater } = electronUpdater
autoUpdater.autoDownload = false
autoUpdater.autoInstallOnAppQuit = false
autoUpdater.on('download-progress', (p) => (update.percent = Math.floor(p.percent)))
// Also comes when the installer cannot be started.
autoUpdater.on('error', () => {
  update.failed = true
  update.percent = null
})

// Offline or without a release there is simply no button.
const check = () =>
  autoUpdater.checkForUpdates().then((r) => { if (r?.isUpdateAvailable) update.version = r.updateInfo.version }, () => {})
let checked: Promise<void> | undefined

/** Answers the page: GET reports, POST downloads the update, installs it and restarts the app. */
export async function answerUpdate(method: string) {
  await (checked ??= check())
  if (method === 'POST' && update.version && update.percent === null) {
    update.failed = false
    update.percent = 0
    autoUpdater.downloadUpdate().then(() => autoUpdater.quitAndInstall(true, true), () => {})
  }
  return Response.json(update)
}
