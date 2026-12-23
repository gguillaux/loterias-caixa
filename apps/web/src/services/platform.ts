import { defaultFetchJson, type FetchJsonFn } from '@loterias/core';

export interface DesktopAPI {
  isElectron: true;
  fetchCaixa: (url: string) => Promise<unknown>;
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

export function isElectronApp(): boolean {
  return Boolean(window.desktopAPI?.isElectron);
}

export const fetchCaixaJson: FetchJsonFn = async (url: string, signal?: AbortSignal) => {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (window.desktopAPI?.isElectron) {
    return window.desktopAPI.fetchCaixa(url);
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

export async function openTextFile(
  accept: string,
  filters?: Array<{ name: string; extensions: string[] }>,
): Promise<{ name: string; content: string } | null> {
  if (window.desktopAPI?.isElectron) {
    return window.desktopAPI.openTextFile({ filters });
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const content = await file.text();
      resolve({ name: file.name, content });
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}
