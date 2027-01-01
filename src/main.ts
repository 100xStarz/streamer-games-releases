import { app, BrowserWindow, Menu, net, protocol, session } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { answerPictures } from './pictures.ts'
import { answerUpdate } from './update.ts'

const ORIGIN = 'app://couchrunde'
const DIST = path.join(import.meta.dirname, '../dist')

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

export function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 810,
    minWidth: 1100,
    minHeight: 660,
    useContentSize: true,
    backgroundColor: '#060a13',
    // Throttled timers would make a minimised host miss its heartbeats.
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('before-input-event', (e, input) => {
    if (input.key !== 'F11') return
    e.preventDefault()
    if (input.type === 'keyDown' && !input.isAutoRepeat) win.setFullScreen(!win.isFullScreen())
  })
  void win.loadURL(`${ORIGIN}/index.html`)
  return win
}

const isOwnPage = (url: string | undefined) => !!url && new URL(url).host === 'couchrunde' && url.startsWith('app://')

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  // Two processes cannot share one profile, so a second start opens a second window here.
  app.on('second-instance', () => createWindow())
  app.on('window-all-closed', () => app.quit())

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null)

    protocol.handle('app', (request) => {
      const url = new URL(request.url)
      if (url.host === 'couchrunde' && url.pathname === '/update') return answerUpdate(request.method)
      if (url.host === 'couchrunde' && url.pathname === '/fullscreen' && request.method === 'POST') {
        // Only the window in front can have been clicked.
        const win = BrowserWindow.getFocusedWindow()
        win?.setFullScreen(!win.isFullScreen())
        return new Response(null, { status: 204 })
      }
      if (url.host === 'couchrunde' && url.pathname.startsWith('/pictures/')) return answerPictures(path.join(app.getPath('documents'), 'Streamer Games Bilder'), url.pathname)
      const file = path.join(DIST, decodeURIComponent(url.pathname))
      if (url.host !== 'couchrunde' || !file.startsWith(DIST + path.sep)) return new Response(null, { status: 404 })
      return net.fetch(pathToFileURL(file).href)
    })

    session.defaultSession.setPermissionRequestHandler((_wc, permission, done, details) => {
      const own = isOwnPage(details.requestingUrl)
      const videoOnly = 'mediaTypes' in details && details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'video'
      done(own && ((permission === 'media' && videoOnly) || permission === 'clipboard-sanitized-write'))
    })
    session.defaultSession.setPermissionCheckHandler(
      (_wc, permission, origin, details) =>
        isOwnPage(origin) &&
        ((permission === 'media' && details.mediaType !== 'audio') || permission === 'clipboard-sanitized-write'),
    )

    createWindow()
  })
}
