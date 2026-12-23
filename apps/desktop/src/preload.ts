import { contextBridge, ipcRenderer } from 'electron';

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

const api: DesktopAPI = {
  isElectron: true,
  fetchCaixa: (url) => ipcRenderer.invoke('caixa:fetch', url),
  saveTextFile: (options) => ipcRenderer.invoke('file:save', options),
  openTextFile: (options) => ipcRenderer.invoke('file:open', options),
};

contextBridge.exposeInMainWorld('desktopAPI', api);
