import { app, BrowserWindow, dialog, ipcMain, net, protocol, session, shell } from 'electron';
import * as fsSync from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

const ALLOWED_API_HOST = 'servicebus2.caixa.gov.br';
const CAIXA_PATH_REGEX = /^\/portaldeloterias\/api\/(lotofacil|lotomania|megasena)(\/\d{1,6})?$/;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const APP_SCHEME = 'app';
const APP_HOST = 'loterias';
const CAIXA_REQUEST_TIMEOUT_MS = 15_000;
const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self' https://servicebus2.caixa.gov.br",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

function isTrustedOrigin(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === `${APP_SCHEME}:` && parsed.hostname === APP_HOST) {
      return true;
    }
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl) {
      const devParsed = new URL(devUrl);
      return parsed.origin === devParsed.origin;
    }
    return false;
  } catch {
    return false;
  }
}

type CaixaIpcResult =
  | { ok: true; data: unknown }
  | { ok: false; status?: number; message: string; aborted?: boolean };

const inflightCaixaRequests = new Map<string, AbortController>();

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function getWebDistDir(): string {
  return app.isPackaged
    ? path.resolve(__dirname, '../web/dist')
    : path.resolve(__dirname, '../../web/dist');
}

function registerAppProtocol(): void {
  const distDir = getWebDistDir();

  protocol.handle(APP_SCHEME, async (request) => {
    let reqUrl: URL;
    try {
      reqUrl = new URL(request.url);
    } catch {
      return new Response('Bad Request', {
        status: 400,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      });
    }
    if (reqUrl.hostname !== APP_HOST) {
      return new Response('Forbidden', {
        status: 403,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      });
    }
    let relPath: string;
    try {
      relPath = decodeURIComponent(reqUrl.pathname);
    } catch {
      return new Response('Malformed URL encoding', {
        status: 400,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      });
    }
    if (relPath === '/' || relPath === '') {
      relPath = '/index.html';
    }

    const candidate = path.resolve(distDir, `.${relPath}`);
    const isInsideDist = candidate.startsWith(distDir + path.sep) || candidate === distDir;
    let targetPath = isInsideDist ? candidate : path.join(distDir, 'index.html');

    try {
      const stat = await fs.stat(targetPath);
      if (stat.isDirectory()) {
        targetPath = path.join(distDir, 'index.html');
      }
    } catch {
      targetPath = path.join(distDir, 'index.html');
    }

    let data: Buffer;
    try {
      data = await fs.readFile(targetPath);
    } catch {
      return new Response('Web app bundle not found. Run npm run build first.', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
    };
    if (ext === '.html') {
      headers['Content-Security-Policy'] = CSP_HEADER;
    }

    return new Response(new Uint8Array(data), {
      status: 200,
      headers,
    });
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle(
    'caixa:fetch',
    async (event, rawUrl: unknown, requestId?: unknown): Promise<CaixaIpcResult> => {
      if (!isTrustedOrigin(event.senderFrame?.url)) {
        return { ok: false, status: 403, message: 'Untrusted IPC sender origin' };
      }
      if (typeof rawUrl !== 'string') {
        return { ok: false, status: 400, message: 'Disallowed Caixa API URL' };
      }
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        return { ok: false, status: 400, message: 'Invalid Caixa API URL' };
      }
      if (
        parsed.protocol !== 'https:' ||
        parsed.hostname !== ALLOWED_API_HOST ||
        parsed.search !== '' ||
        parsed.hash !== '' ||
        !CAIXA_PATH_REGEX.test(parsed.pathname)
      ) {
        return { ok: false, status: 400, message: 'Disallowed Caixa API endpoint' };
      }

      const id = typeof requestId === 'string' && requestId.length > 0 ? requestId : null;
      const controller = new AbortController();
      if (id) {
        inflightCaixaRequests.set(id, controller);
      }
      const timeout = setTimeout(() => {
        controller.abort(new Error(`Request timed out after ${CAIXA_REQUEST_TIMEOUT_MS}ms`));
      }, CAIXA_REQUEST_TIMEOUT_MS);

      try {
        const res = await net.fetch(parsed.toString(), {
          method: 'GET',
          redirect: 'error',
          headers: {
            Accept: 'application/json',
            'User-Agent':
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          },
          signal: controller.signal,
        });

        if (!res.ok) {
          return {
            ok: false,
            status: res.status,
            message: `Caixa API HTTP ${res.status} for ${parsed.pathname}`,
          };
        }
        const data = await res.json();
        return { ok: true, data };
      } catch (err) {
        return {
          ok: false,
          aborted: controller.signal.aborted,
          message: err instanceof Error ? err.message : String(err),
        };
      } finally {
        clearTimeout(timeout);
        if (id) {
          inflightCaixaRequests.delete(id);
        }
      }
    },
  );

  ipcMain.handle('caixa:abort', (event, requestId: unknown): void => {
    if (!isTrustedOrigin(event.senderFrame?.url)) return;
    if (typeof requestId !== 'string' || requestId.length === 0) return;
    const controller = inflightCaixaRequests.get(requestId);
    if (controller) {
      controller.abort();
      inflightCaixaRequests.delete(requestId);
    }
  });

  ipcMain.handle(
    'file:save',
    async (
      event,
      options: {
        defaultName: string;
        content: string;
        filters?: Array<{ name: string; extensions: string[] }>;
      },
    ) => {
      if (!isTrustedOrigin(event.senderFrame?.url)) {
        throw new Error('Untrusted IPC sender origin');
      }
      if (typeof options?.content !== 'string') {
        throw new Error('Invalid file content');
      }
      if (Buffer.byteLength(options.content, 'utf-8') > MAX_FILE_BYTES) {
        throw new Error('File exceeds maximum allowed size (25 MB)');
      }
      const safeDefaultName = path.basename(options.defaultName || 'export.txt');
      const result = await dialog.showSaveDialog({
        defaultPath: safeDefaultName,
        filters: options.filters,
      });
      if (result.canceled || !result.filePath) {
        return false;
      }
      await fs.writeFile(result.filePath, options.content, 'utf-8');
      return true;
    },
  );

  ipcMain.handle(
    'file:open',
    async (
      event,
      options: { filters?: Array<{ name: string; extensions: string[] }> },
    ) => {
      if (!isTrustedOrigin(event.senderFrame?.url)) {
        throw new Error('Untrusted IPC sender origin');
      }
      const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: options.filters,
      });
      const filePath = result.filePaths[0];
      if (result.canceled || !filePath) {
        return null;
      }
      const stat = await fs.stat(filePath);
      if (stat.size > MAX_FILE_BYTES) {
        throw new Error('File exceeds maximum allowed size (25 MB)');
      }
      const content = await fs.readFile(filePath, 'utf-8');
      return { name: path.basename(filePath), content };
    },
  );
}

function getAppIconPath(): string | undefined {
  const candidates = [
    path.join(getWebDistDir(), 'pwa-512x512.png'),
    path.resolve(__dirname, '../../web/public/pwa-512x512.png'),
  ];
  return candidates.find((p) => fsSync.existsSync(p));
}

function createMainWindow(): void {
  const icon = getAppIconPath();
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    title: 'Loterias Caixa Analytics',
    backgroundColor: '#0b1020',
    autoHideMenuBar: true,
    ...(icon ? { icon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isTrustedOrigin(targetUrl)) {
      event.preventDefault();
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:') {
        void shell.openExternal(parsed.toString());
      }
    } catch {
      // Ignore malformed URLs
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
    if (process.env.ELECTRON_OPEN_DEVTOOLS === '1') {
      win.webContents.openDevTools({ mode: 'detach' });
    }
  } else {
    void win.loadURL(`${APP_SCHEME}://${APP_HOST}/index.html`);
  }
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });
  registerAppProtocol();
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
