import { contextBridge, ipcRenderer } from 'electron';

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

const api: DesktopAPI = {
  isElectron: true,
  fetchCaixa: (url, requestId) => ipcRenderer.invoke('caixa:fetch', url, requestId),
  abortCaixaFetch: (requestId) => ipcRenderer.invoke('caixa:abort', requestId),
  saveTextFile: (options) => ipcRenderer.invoke('file:save', options),
  openTextFile: (options) => ipcRenderer.invoke('file:open', options),
};

contextBridge.exposeInMainWorld('desktopAPI', api);
