const { app, BrowserWindow, Menu, ipcMain } = require('electron');
const path = require('node:path');
const { execFile } = require('node:child_process');

const SCRIPTBLOX_BASE_URL = 'https://scriptblox.com/api/script';
const SCRIPTHUB_PAGE_CACHE_TTL_MS = 60 * 1000;
const SCRIPTHUB_CODE_CACHE_TTL_MS = 10 * 60 * 1000;
const scriptHubPageCache = new Map();
const scriptHubInFlight = new Map();
const scriptHubCodeCache = new Map();
const INJECTOR_ENDPOINT = process.env.QUANTUMSHIFT_INJECTOR_ENDPOINT || '';
const INJECTOR_COMMAND = process.env.QUANTUMSHIFT_INJECTOR_COMMAND || '';
const INJECTOR_AUTH_TOKEN = process.env.QUANTUMSHIFT_INJECTOR_AUTH_TOKEN || '';
const INJECTOR_AUTH_HEADER = process.env.QUANTUMSHIFT_INJECTOR_AUTH_HEADER || 'Authorization';
const DEFAULT_INJECTOR_TIMEOUT_MS = 15000;
const parsedInjectorTimeoutMs = Number(process.env.QUANTUMSHIFT_INJECTOR_TIMEOUT_MS);
const INJECTOR_TIMEOUT_MS = Number.isFinite(parsedInjectorTimeoutMs) && parsedInjectorTimeoutMs > 0
  ? Math.floor(parsedInjectorTimeoutMs)
  : DEFAULT_INJECTOR_TIMEOUT_MS;

if (process.platform === 'win32') {
  app.setAppUserModelId('com.quantumshift.app');
}

if (require('electron-squirrel-startup')) {
  app.quit();
}

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 800,
    height: 600,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  mainWindow.removeMenu();
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
};

function runCommand(command, args, options = {}) {
  const timeout = Number.isFinite(options.timeout) && options.timeout > 0
    ? Math.floor(options.timeout)
    : 0;

  return new Promise((resolve, reject) => {
    execFile(command, args, { windowsHide: true, timeout }, (error, stdout, stderr) => {
      if (error) {
        reject({ error, stdout, stderr });
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function safeParseJson(rawValue) {
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    return null;
  }

  try {
    return JSON.parse(rawValue);
  } catch (_error) {
    return null;
  }
}

function normalizeInjectorResult(rawResult, fallbackMessage) {
  if (typeof rawResult === 'boolean') {
    return {
      ok: rawResult,
      message: rawResult ? fallbackMessage : 'Injector backend returned false.',
    };
  }

  if (typeof rawResult === 'string') {
    const trimmed = rawResult.trim();
    return {
      ok: trimmed.length > 0,
      message: trimmed || fallbackMessage,
    };
  }

  const objectResult = rawResult && typeof rawResult === 'object' ? rawResult : {};
  const nested = objectResult.data && typeof objectResult.data === 'object'
    ? objectResult.data
    : objectResult.result && typeof objectResult.result === 'object'
      ? objectResult.result
      : null;
  const candidate = nested || objectResult;

  const ok = typeof candidate.ok === 'boolean'
    ? candidate.ok
    : (typeof candidate.success === 'boolean'
      ? candidate.success
      : (typeof candidate.status === 'string'
        ? candidate.status.toLowerCase() === 'ok' || candidate.status.toLowerCase() === 'success'
        : false));

  const message = candidate.message || candidate.error || candidate.reason || fallbackMessage;

  return {
    ok,
    message: String(message),
  };
}

async function runInjectorViaEndpoint(action, payload) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (INJECTOR_AUTH_TOKEN.trim()) {
    const authValue = INJECTOR_AUTH_HEADER.toLowerCase() === 'authorization'
      ? 'Bearer ' + INJECTOR_AUTH_TOKEN
      : INJECTOR_AUTH_TOKEN;
    headers[INJECTOR_AUTH_HEADER] = authValue;
  }

  const abortController = new AbortController();
  const timeoutHandle = setTimeout(() => abortController.abort(), INJECTOR_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(INJECTOR_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, payload }),
      signal: abortController.signal,
    });
  } catch (error) {
    if (error && error.name === 'AbortError') {
      throw new Error('Injector endpoint timed out after ' + INJECTOR_TIMEOUT_MS + 'ms.');
    }
    throw error;
  } finally {
    clearTimeout(timeoutHandle);
  }

  if (!response.ok) {
    throw new Error('Injector endpoint returned status ' + response.status + '.');
  }

  const json = await response.json();
  return normalizeInjectorResult(json, 'Injector request completed.');
}

async function runInjectorViaCommand(action, payload) {
  const args = [action];
  if (action === 'execute') {
    args.push(payload && payload.script ? String(payload.script) : '');
  }

  const { stdout, stderr } = await runCommand(INJECTOR_COMMAND, args, {
    timeout: INJECTOR_TIMEOUT_MS,
  });
  const parsed = safeParseJson(stdout);
  if (parsed && typeof parsed === 'object') {
    return normalizeInjectorResult(parsed, 'Injector request completed.');
  }

  return {
    ok: true,
    message: (stdout || '').trim() || (stderr || '').trim() || 'Injector request completed.',
  };
}

async function callInjectorBackend(action, payload) {
  if (INJECTOR_ENDPOINT.trim()) {
    return runInjectorViaEndpoint(action, payload);
  }

  if (INJECTOR_COMMAND.trim()) {
    return runInjectorViaCommand(action, payload);
  }

  return {
    ok: false,
    message: 'Injector backend not configured. Set QUANTUMSHIFT_INJECTOR_ENDPOINT or QUANTUMSHIFT_INJECTOR_COMMAND.',
  };
}

async function isRobloxRunningWindows() {
  const imageNames = ['RobloxPlayerBeta.exe', 'RobloxStudioBeta.exe'];

  for (const imageName of imageNames) {
    try {
      const { stdout } = await runCommand('tasklist', ['/FI', 'IMAGENAME eq ' + imageName]);
      if (stdout && new RegExp(imageName.replace('.', '\\.'), 'i').test(stdout)) {
        return true;
      }
    } catch (_error) {
    }
  }

  return false;
}

async function killRobloxWindows() {
  const imageNames = ['RobloxPlayerBeta.exe', 'RobloxStudioBeta.exe'];
  const killed = [];

  for (const imageName of imageNames) {
    try {
      await runCommand('taskkill', ['/F', '/IM', imageName]);
      killed.push(imageName);
    } catch (result) {
      const output = (result.stdout || '') + (result.stderr || '');
      const notFound = /not found|no running instance/i.test(output);
      if (!notFound) {
        throw new Error(output.trim() || 'Failed to kill ' + imageName);
      }
    }
  }

  return killed;
}

ipcMain.handle('roblox:kill', async () => {
  try {
    if (process.platform === 'win32') {
      const killed = await killRobloxWindows();
      if (!killed.length) {
        return { ok: true, message: 'No Roblox process was running.' };
      }
      return { ok: true, message: 'Closed: ' + killed.join(', ') + '.' };
    }

    return { ok: false, message: 'Kill Roblox is currently supported on Windows only.' };
  } catch (error) {
    return { ok: false, message: 'Failed to close Roblox: ' + error.message };
  }
});

ipcMain.handle('roblox:attach', async () => {
  try {
    if (process.platform !== 'win32') {
      return { ok: false, message: 'Attach is currently supported on Windows only.' };
    }

    const running = await isRobloxRunningWindows();
    if (!running) {
      return { ok: false, message: 'Roblox is not running. Open Roblox first, then attach.' };
    }

    const backendResult = await callInjectorBackend('attach', {});
    if (!backendResult.ok) {
      return {
        ok: false,
        message: backendResult.message || 'Attach failed in injector backend.',
      };
    }

    return {
      ok: true,
      message: backendResult.message || 'Attached to Roblox successfully.',
    };
  } catch (error) {
    return { ok: false, message: 'Failed to attach: ' + error.message };
  }
});

ipcMain.handle('roblox:execute', async (_event, payload) => {
  try {
    if (process.platform !== 'win32') {
      return { ok: false, message: 'Execute is currently supported on Windows only.' };
    }

    const safePayload = payload && typeof payload === 'object' ? payload : {};
    const script = typeof safePayload.script === 'string' ? safePayload.script : '';
    const trimmedScript = script.trim();

    if (!trimmedScript) {
      return { ok: false, message: 'Cannot execute an empty script.' };
    }

    const running = await isRobloxRunningWindows();
    if (!running) {
      return { ok: false, message: 'Roblox is not running. Open Roblox first, then attach.' };
    }

    const backendResult = await callInjectorBackend('execute', { script: trimmedScript });
    if (!backendResult.ok) {
      return {
        ok: false,
        message: backendResult.message || 'Execute failed in injector backend.',
      };
    }

    return {
      ok: true,
      message: backendResult.message || ('Execution request sent (' + trimmedScript.length + ' chars).'),
    };
  } catch (error) {
    return { ok: false, message: 'Failed to execute: ' + error.message };
  }
});

function normalizeScriptBloxScript(script) {
  const gameName = script && script.game && script.game.name ? script.game.name : 'Unknown Game';
  const views = typeof script.views === 'number' ? script.views : 0;
  const hasKeySystem = Boolean(script && script.key);
  const key = hasKeySystem ? 'Key System' : 'No Key';
  const thumbnail = script && script.image
    ? script.image
    : (script && script.game && script.game.imageUrl ? script.game.imageUrl : '');
  const owner = script && script.owner && script.owner.username
    ? script.owner.username
    : (script && script.user && script.user.username ? script.user.username : '');
  const stars = typeof (script && script.likeCount) === 'number'
    ? script.likeCount
    : (typeof (script && script.dislikeCount) === 'number' ? script.dislikeCount : 0);

  return {
    id: script && script._id ? script._id : '',
    title: script && script.title ? script.title : 'Untitled Script',
    game: gameName,
    scriptType: script && script.scriptType ? script.scriptType : 'Script',
    views,
    key,
    keySystem: hasKeySystem,
    verified: Boolean(script && script.verified),
    isUniversal: Boolean(script && script.isUniversal),
    isPatched: Boolean(script && script.isPatched),
    slug: script && script.slug ? script.slug : '',
    owner,
    stars,
    lastBump: script && script.lastBump ? script.lastBump : '',
    createdAt: script && script.createdAt ? script.createdAt : '',
    thumbnail,
    priceLabel: 'free',
  };
}

function getScriptHubPageCacheKey(query, page, mode) {
  return (query || '') + '::' + String(page) + '::' + (mode || 'all');
}

function getCachedScriptHubPage(cacheKey) {
  const cached = scriptHubPageCache.get(cacheKey);
  if (!cached) {
    return null;
  }

  if (cached.expiresAt < Date.now()) {
    scriptHubPageCache.delete(cacheKey);
    return null;
  }

  return cached.value;
}

function setCachedScriptHubPage(cacheKey, value) {
  scriptHubPageCache.set(cacheKey, {
    value,
    expiresAt: Date.now() + SCRIPTHUB_PAGE_CACHE_TTL_MS,
  });
}

function setCachedScriptCode(id, code) {
  if (!id || typeof code !== 'string') {
    return;
  }

  scriptHubCodeCache.set(id, {
    code,
    expiresAt: Date.now() + SCRIPTHUB_CODE_CACHE_TTL_MS,
  });
}

function getCachedScriptCode(id) {
  const cached = scriptHubCodeCache.get(id);
  if (!cached) {
    return null;
  }

  if (cached.expiresAt < Date.now()) {
    scriptHubCodeCache.delete(id);
    return null;
  }

  return cached.code;
}

async function fetchScriptHubPage(query, page, mode) {
  const endpoint = query ? 'search' : 'fetch';
  const params = new URLSearchParams();
  params.set('page', String(page));
  if (mode === 'free' || mode === 'paid') {
    params.set('mode', mode);
  }
  if (query) {
    params.set('q', query);
  }

  const url = SCRIPTBLOX_BASE_URL + '/' + endpoint + '?' + params.toString();
  const json = await requestScriptBloxJson(url);
  const result = json && json.result ? json.result : {};
  const rawScripts = Array.isArray(result.scripts) ? result.scripts : [];
  const scripts = rawScripts.map((script) => {
    if (script && script._id && typeof script.script === 'string') {
      setCachedScriptCode(script._id, script.script);
    }
    return normalizeScriptBloxScript(script);
  });
  const totalPages = Number(result.totalPages || 1);
  const nextPageFromApi = Number(result.nextPage);
  const hasApiNextPage = Number.isFinite(nextPageFromApi) && nextPageFromApi > 0;
  const hasMoreByTotalPages = Number.isFinite(totalPages) && totalPages > page;
  const nextPage = hasApiNextPage
    ? nextPageFromApi
    : (hasMoreByTotalPages ? page + 1 : 0);

  return {
    ok: true,
    scripts,
    totalPages: Number.isFinite(totalPages) && totalPages > 0 ? totalPages : 1,
    nextPage: Number.isFinite(nextPage) && nextPage > 0 ? nextPage : 0,
    page,
    query,
    mode: mode || 'all',
  };
}

async function requestScriptBloxJson(url) {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'QuantumShift/1.0 (+https://quantumshift.io)',
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error('ScriptBlox request failed with status ' + response.status);
  }

  return response.json();
}

ipcMain.handle('scripthub:query', async (_event, payload) => {
  try {
    const safePayload = payload && typeof payload === 'object' ? payload : {};
    const query = typeof safePayload.query === 'string' ? safePayload.query.trim() : '';
    const mode = safePayload.mode === 'free' || safePayload.mode === 'paid' ? safePayload.mode : 'all';
    const rawPage = Number(safePayload.page || 1);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;

    const cacheKey = getScriptHubPageCacheKey(query, page, mode);
    const cachedPage = getCachedScriptHubPage(cacheKey);
    if (cachedPage) {
      return cachedPage;
    }

    const inFlight = scriptHubInFlight.get(cacheKey);
    if (inFlight) {
      return inFlight;
    }

    const requestPromise = fetchScriptHubPage(query, page, mode)
      .then((result) => {
        setCachedScriptHubPage(cacheKey, result);
        scriptHubInFlight.delete(cacheKey);
        return result;
      })
      .catch((error) => {
        scriptHubInFlight.delete(cacheKey);
        throw error;
      });

    scriptHubInFlight.set(cacheKey, requestPromise);
    return requestPromise;
  } catch (error) {
    return {
      ok: false,
      scripts: [],
      totalPages: 1,
      nextPage: 0,
      page: 1,
      query: '',
      mode: 'all',
      message: 'Failed to load ScriptHub data: ' + error.message,
    };
  }
});

ipcMain.handle('scripthub:code', async (_event, payload) => {
  try {
    const safePayload = payload && typeof payload === 'object' ? payload : {};
    const id = typeof safePayload.id === 'string' ? safePayload.id.trim() : '';
    if (!id) {
      return { ok: false, code: '', message: 'Missing script id.' };
    }

    const cachedCode = getCachedScriptCode(id);
    if (typeof cachedCode === 'string') {
      return { ok: true, code: cachedCode };
    }

    return { ok: false, code: '', message: 'Script code is not cached yet. Reload ScriptHub and try again.' };
  } catch (error) {
    return { ok: false, code: '', message: 'Failed to load script code: ' + error.message };
  }
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});