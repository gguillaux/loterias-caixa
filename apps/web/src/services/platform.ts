import { CaixaApiError, defaultFetchJson, type FetchJsonFn } from '@loterias/core';

export type CaixaIpcResult =
  | { ok: true; data: unknown }
  | { ok: false; status?: number; message: string; aborted?: boolean };

export interface DesktopAPI {
  isElectron: true;
  fetchCaixa: (url: string, requestId?: string) => Promise<CaixaIpcResult>;
  abortCaixaFetch: (requestId: string) => Promise<void>;
  saveTextFile: (options: {
    defaultName: string;
    content: string;
    filters?: Array<{ name: string; extensions: string[] }>;
  }) => Promise<boolean>;
  openTextFile: (options: {
    filters?: Array<{ name: string; extensions: string[] }>;
  }) => Promise<{ name: string; content: string } | null>;
}

declare global {
  interface Window {
    desktopAPI?: DesktopAPI;
  }
}

let ipcReqCounter = 1;

export function isElectronApp(): boolean {
  return Boolean(window.desktopAPI?.isElectron);
}

export const fetchCaixaJson: FetchJsonFn = async (url: string, signal?: AbortSignal) => {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (window.desktopAPI?.isElectron) {
    const requestId = `caixa-${ipcReqCounter++}`;
    const onAbort = () => {
      void window.desktopAPI?.abortCaixaFetch(requestId);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const result = await window.desktopAPI.fetchCaixa(url, requestId);
      if (!result.ok) {
        if (result.aborted || signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        throw new CaixaApiError(result.message, result.status, url);
      }
      return result.data;
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }
  return defaultFetchJson(url, signal);
};

export async function saveTextFile(
  defaultName: string,
  content: string,
  mimeType: string,
  filters?: Array<{ name: string; extensions: string[] }>,
): Promise<boolean> {
  if (window.desktopAPI?.isElectron) {
    return window.desktopAPI.saveTextFile({ defaultName, content, filters });
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = defaultName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;

export async function openTextFile(
  accept: string,
  filters?: Array<{ name: string; extensions: string[] }>,
): Promise<{ name: string; content: string } | null> {
  if (window.desktopAPI?.isElectron) {
    return window.desktopAPI.openTextFile({ filters });
  }
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        reject(new Error('File exceeds maximum allowed size (25 MB)'));
        return;
      }
      try {
        const content = await file.text();
        resolve({ name: file.name, content });
      } catch (err) {
        reject(err);
      }
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}
