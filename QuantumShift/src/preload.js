const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
	attachRoblox: () => ipcRenderer.invoke('roblox:attach'),
	executeRoblox: (payload) => ipcRenderer.invoke('roblox:execute', payload),
	killRoblox: () => ipcRenderer.invoke('roblox:kill'),
	scriptHubQuery: (payload) => ipcRenderer.invoke('scripthub:query', payload),
	scriptHubCode: (payload) => ipcRenderer.invoke('scripthub:code', payload),
});
