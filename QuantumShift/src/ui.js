const editorInput = document.getElementById('editorInput');
const lineNumbers = document.getElementById('lineNumbers');
const statusText = document.getElementById('statusText');
const tabbar = document.getElementById('tabbar');
const addTabBtn = document.getElementById('addTabBtn');
const topViewButtons = document.querySelectorAll('.executor-link[data-top-view]');
const executorFrame = document.querySelector('.executor-frame');
const editorPanel = document.getElementById('editorPanel');
const scriptHubPanel = document.getElementById('scriptHubPanel');
const welcomeCard = document.getElementById('welcomeCard');
const settingsCard = document.getElementById('settingsCard');
const executorRightColumn = document.getElementById('executorRightColumn');
const domainChipBtn = document.getElementById('domainChipBtn');
const attachBtn = document.getElementById('attachBtn');
const scriptHubSearchInput = document.getElementById('scriptHubSearchInput');
const scriptHubFilterBtn = document.getElementById('scriptHubFilterBtn');
const scriptHubSearchBtn = document.getElementById('scriptHubSearchBtn');
const scriptHubResults = document.getElementById('scriptHubResults');
const scriptHubPlaceholder = document.getElementById('scriptHubPlaceholder');
const scriptHubLoadMoreBtn = document.getElementById('scriptHubLoadMoreBtn');
const scriptHubFilterModal = document.getElementById('scriptHubFilterModal');
const scriptHubFilterVerified = document.getElementById('scriptHubFilterVerified');
const scriptHubFilterUniversal = document.getElementById('scriptHubFilterUniversal');
const scriptHubFilterPatched = document.getElementById('scriptHubFilterPatched');
const scriptHubFilterKey = document.getElementById('scriptHubFilterKey');
const scriptHubFilterScriptType = document.getElementById('scriptHubFilterScriptType');
const scriptHubFilterGame = document.getElementById('scriptHubFilterGame');
const scriptHubFilterGameSuggestions = document.getElementById('scriptHubFilterGameSuggestions');
const scriptHubFilterOwner = document.getElementById('scriptHubFilterOwner');
const scriptHubFilterSortBy = document.getElementById('scriptHubFilterSortBy');
const scriptHubFilterSortDirection = document.getElementById('scriptHubFilterSortDirection');
const scriptHubFilterSaveBtn = document.getElementById('scriptHubFilterSaveBtn');
const scriptHubFilterResetBtn = document.getElementById('scriptHubFilterResetBtn');
const SCRIPT_HUB_SCROLL_THRESHOLD_PX = 240;
const SCRIPT_HUB_PREFETCH_SCROLL_RATIO = 0.7;

const executeBtn = document.getElementById('executeBtn');
const clearBtn = document.getElementById('clearBtn');
const killBtn = document.getElementById('killBtn');
const saveBtn = document.getElementById('saveBtn');
const openBtn = document.getElementById('openBtn');
const renameBtn = document.getElementById('renameBtn');
const openFileInput = document.getElementById('openFileInput');
const renameModal = document.getElementById('renameModal');
const renameInput = document.getElementById('renameInput');
const renameConfirmBtn = document.getElementById('renameConfirmBtn');
const renameCancelBtn = document.getElementById('renameCancelBtn');

let tabCounter = 3;
let renameTargetTab = null;
const tabScripts = {};
let scriptHubQuery = '';
let scriptHubMode = 'all';
let scriptHubNextPage = 1;
let scriptHubHasLoaded = false;
let scriptHubIsLoading = false;
let robloxAttached = false;
let scriptHubObserver = null;
let scriptHubSentinel = null;
const scriptHubCodeRequestCache = new Map();
const scriptHubImageRequestCache = new Map();
let scriptHubRawScripts = [];
const scriptHubLoadedScriptIds = new Set();
let scriptHubSelectedGameName = '';
let scriptHubGameSearchDebounce = null;
const scriptHubGameSuggestionCache = new Map();
let hasShownDomainStatus = false;

function getDefaultScriptHubFilters() {
  return {
    verified: false,
    universal: false,
    patched: false,
    keySystem: false,
    scriptType: 'all',
    game: '',
    owner: '',
    sortBy: 'lastBump',
    sortDirection: 'desc',
  };
}

let scriptHubFilters = getDefaultScriptHubFilters();

function setStatus(message) {
  statusText.textContent = message;
}

function getTabTitle(tabButton) {
  const titleElement = tabButton.querySelector('.tab-title');
  return titleElement ? titleElement.textContent : 'Script';
}

function applyTabTitleSizing(titleElement) {
  const minSize = 0.62;
  const step = 0.02;
  let size = 1;

  titleElement.style.fontSize = size + 'em';
  while (titleElement.scrollWidth > titleElement.clientWidth && size > minSize) {
    size -= step;
    titleElement.style.fontSize = size.toFixed(2) + 'em';
  }
}

function setTabTitle(tabButton, newTitle) {
  const titleElement = tabButton.querySelector('.tab-title');
  if (!titleElement) {
    return;
  }

  titleElement.textContent = newTitle;
  applyTabTitleSizing(titleElement);
}

function getActiveTab() {
  return tabbar.querySelector('.tab.is-active');
}

function sanitizeFilename(name) {
  const cleaned = name.replace(/[<>:"/\\|?*]+/g, '').trim();
  return cleaned || 'script';
}

function updateLineNumbers() {
  const totalLines = editorInput.value.split('\n').length;
  const numbers = Array.from({ length: totalLines }, (_, i) => String(i + 1)).join('\n');
  lineNumbers.textContent = numbers;
}

function getTabId(tabButton) {
  return tabButton ? tabButton.dataset.tabId : '';
}

function ensureTabState(tabButton) {
  const tabId = getTabId(tabButton);
  if (!tabId) {
    return;
  }

  if (!(tabId in tabScripts)) {
    tabScripts[tabId] = '';
  }
}

function loadEditorFromTab(tabButton) {
  ensureTabState(tabButton);
  const tabId = getTabId(tabButton);
  editorInput.value = tabScripts[tabId] || '';
  updateLineNumbers();
}

function saveEditorToActiveTab() {
  const activeTab = getActiveTab();
  if (!activeTab) {
    return;
  }

  ensureTabState(activeTab);
  tabScripts[getTabId(activeTab)] = editorInput.value;
}

function setActiveTab(tabButton) {
  saveEditorToActiveTab();
  const allTabs = tabbar.querySelectorAll('.tab');
  allTabs.forEach((tab) => tab.classList.remove('is-active'));
  tabButton.classList.add('is-active');
  loadEditorFromTab(tabButton);
  setStatus(getTabTitle(tabButton) + ' selected.');
}

function createTab(name) {
  const button = document.createElement('button');
  button.className = 'tab';
  button.dataset.tabId = String(tabCounter);
  button.innerHTML = '<span class="tab-title">' + name + '</span><span class="tab-close" data-close-tab="' + tabCounter + '">x</span>';
  tabbar.insertBefore(button, addTabBtn);
  ensureTabState(button);
  const titleElement = button.querySelector('.tab-title');
  if (titleElement) {
    applyTabTitleSizing(titleElement);
  }
  return button;
}

function renameTab(tabTarget) {
  const newName = renameInput.value.trim();
  if (!newName) {
    setStatus('Script name cannot be empty.');
    renameInput.focus();
    return;
  }

  setTabTitle(tabTarget, newName);
  setStatus('Renamed to ' + newName + '.');
}

function openRenameModal(tabTarget) {
  renameTargetTab = tabTarget;
  renameInput.value = getTabTitle(tabTarget);
  renameModal.classList.add('is-open');
  renameModal.setAttribute('aria-hidden', 'false');
  window.requestAnimationFrame(() => {
    renameInput.focus();
    renameInput.select();
  });
}

function closeRenameModal() {
  renameModal.classList.remove('is-open');
  renameModal.setAttribute('aria-hidden', 'true');
  renameTargetTab = null;
}

function setTopView(viewName) {
  executorFrame.classList.remove('view-dashboard', 'view-scripts', 'view-scripthub', 'view-settings');
  executorFrame.classList.add('view-' + viewName);

  topViewButtons.forEach((button) => {
    button.classList.toggle('is-active', button.dataset.topView === viewName);
  });

  const showScriptsView = viewName === 'scripts';
  const showScriptHubView = viewName === 'scripthub';
  const showDashboardView = viewName === 'dashboard';
  const showSettingsView = viewName === 'settings';
  const showRightColumn = viewName === 'dashboard' || viewName === 'scripts';

  editorPanel.classList.toggle('hidden', !showScriptsView);
  scriptHubPanel.classList.toggle('hidden', !showScriptHubView);
  welcomeCard.classList.toggle('hidden', !showDashboardView);
  settingsCard.classList.toggle('hidden', !showSettingsView);
  executorRightColumn.classList.toggle('hidden', !showRightColumn);

  if (!showScriptsView) {
    closeRenameModal();
  }

  if (showScriptHubView && !scriptHubHasLoaded) {
    loadScriptHubScripts({ reset: true });
  }

  setStatus(viewName.charAt(0).toUpperCase() + viewName.slice(1) + ' opened.');
}

async function attemptRobloxAttach() {
  const result = await runRobloxButtonAction({
    button: attachBtn,
    apiMethod: 'attachRoblox',
    busyLabel: 'Attaching...',
    idleLabel: 'Attach',
    startStatus: 'Attempting to attach to Roblox...',
    unavailableStatus: 'Attach API is unavailable in this build.',
    failedFallbackStatus: 'Attach failed.',
    errorPrefix: 'Attach failed: ',
  });

  robloxAttached = Boolean(result && result.ok);

  if (attachBtn) {
    attachBtn.classList.toggle('is-attached', robloxAttached);
    attachBtn.textContent = robloxAttached ? 'Attached' : 'Attach';
  }

  return robloxAttached;
}

async function runRobloxButtonAction(options) {
  const {
    button,
    apiMethod,
    busyLabel,
    idleLabel,
    startStatus,
    unavailableStatus,
    failedFallbackStatus,
    errorPrefix,
    payload,
  } = options;

  const api = window.electronAPI && typeof window.electronAPI[apiMethod] === 'function'
    ? window.electronAPI[apiMethod]
    : null;

  if (!api) {
    setStatus(unavailableStatus);
    return null;
  }

  if (button) {
    button.disabled = true;
    button.textContent = busyLabel;
  }

  setStatus(startStatus);

  try {
    const result = await api(payload);
    if (!result || !result.ok) {
      setStatus(result && result.message ? result.message : failedFallbackStatus);
    } else {
      setStatus(result.message || 'Request sent.');
    }
    return result;
  } catch (error) {
    setStatus(errorPrefix + error.message);
    return null;
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = idleLabel;
    }
  }
}

function formatCompactNumber(value) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric)) {
    return '0';
  }
  return numeric.toLocaleString();
}

function formatScriptHubDate(rawDate) {
  if (!rawDate) {
    return 'Unknown date';
  }

  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown date';
  }

  return date.toLocaleDateString();
}

async function getScriptCode(script) {
  if (!script || typeof script !== 'object') {
    return '';
  }

  if (typeof script.code === 'string' && script.code.length > 0) {
    return script.code;
  }

  const scriptId = typeof script.id === 'string' ? script.id : '';
  if (!scriptId) {
    return '';
  }

  if (scriptHubCodeRequestCache.has(scriptId)) {
    return scriptHubCodeRequestCache.get(scriptId);
  }

  const scriptHubCodeApi = window.electronAPI && typeof window.electronAPI.scriptHubCode === 'function'
    ? window.electronAPI.scriptHubCode
    : null;

  if (!scriptHubCodeApi) {
    return '';
  }

  const requestPromise = scriptHubCodeApi({ id: scriptId })
    .then((response) => {
      const resolvedCode = response && response.ok && typeof response.code === 'string' ? response.code : '';
      if (resolvedCode) {
        script.code = resolvedCode;
      }
      return resolvedCode;
    })
    .catch(() => '')
    .finally(() => {
      scriptHubCodeRequestCache.delete(scriptId);
    });

  scriptHubCodeRequestCache.set(scriptId, requestPromise);
  return requestPromise;
}

function copyTextToClipboard(text) {
  const safeText = typeof text === 'string' ? text : '';
  if (!safeText.trim()) {
    return Promise.resolve(false);
  }

  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(safeText)
      .then(() => true)
      .catch(() => false);
  }

  const helperTextArea = document.createElement('textarea');
  helperTextArea.value = safeText;
  helperTextArea.setAttribute('readonly', 'true');
  helperTextArea.style.position = 'fixed';
  helperTextArea.style.opacity = '0';
  document.body.appendChild(helperTextArea);
  helperTextArea.select();
  const copied = document.execCommand('copy');
  document.body.removeChild(helperTextArea);
  return Promise.resolve(Boolean(copied));
}

function openScriptInNewTab(script) {
  tabCounter += 1;
  const newTab = createTab('Script ' + tabCounter);
  setActiveTab(newTab);

  editorInput.value = script.code || '';
  saveEditorToActiveTab();
  updateLineNumbers();

  if (script.title) {
    setTabTitle(newTab, script.title);
  }

  setTopView('scripts');
  setStatus((script.title || 'Script') + ' opened in a new tab.');
}

function createScriptHubNoImageLabel() {
  const noImage = document.createElement('div');
  noImage.className = 'script-hub-no-image';
  noImage.textContent = 'No image';
  return noImage;
}

function preloadImage(url) {
  if (!url) {
    return Promise.resolve(false);
  }

  const existingPromise = scriptHubImageRequestCache.get(url);
  if (existingPromise) {
    return existingPromise;
  }

  const requestPromise = new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    image.src = url;
  });

  scriptHubImageRequestCache.set(url, requestPromise);
  return requestPromise;
}

async function hydrateScriptHubThumbnail(thumbWrap, thumbnailUrl, title) {
  thumbWrap.classList.add('is-loading');

  if (!thumbnailUrl) {
    thumbWrap.classList.remove('is-loading');
    thumbWrap.appendChild(createScriptHubNoImageLabel());
    return;
  }

  const imageReady = await preloadImage(thumbnailUrl);
  thumbWrap.classList.remove('is-loading');
  thumbWrap.innerHTML = '';

  if (!imageReady) {
    thumbWrap.appendChild(createScriptHubNoImageLabel());
    return;
  }

  const thumb = document.createElement('img');
  thumb.className = 'script-hub-thumb';
  thumb.alt = (title || 'Script') + ' thumbnail';
  thumb.loading = 'eager';
  thumb.src = thumbnailUrl;
  thumb.addEventListener('error', () => {
    thumbWrap.innerHTML = '';
    thumbWrap.appendChild(createScriptHubNoImageLabel());
  });
  thumbWrap.appendChild(thumb);
}

function createScriptHubCard(script) {
  const card = document.createElement('article');
  card.className = 'script-hub-card';

  const thumbWrap = document.createElement('div');
  thumbWrap.className = 'script-hub-thumb-wrap';
  const thumbnailUrl = typeof script.thumbnail === 'string' ? script.thumbnail.trim() : '';
  hydrateScriptHubThumbnail(thumbWrap, thumbnailUrl, script.title);

  const content = document.createElement('div');
  content.className = 'script-hub-card-content';

  const titleRow = document.createElement('div');
  titleRow.className = 'script-hub-title-row';

  const title = document.createElement('h4');
  title.className = 'script-hub-card-title';
  title.textContent = script.title || 'Untitled Script';

  const typePill = document.createElement('span');
  typePill.className = 'script-hub-type-pill';
  typePill.textContent = (script.scriptType || 'Universal').toUpperCase();

  const category = document.createElement('div');
  category.className = 'script-hub-category';
  const gameLabel = script && script.isUniversal
    ? 'Universal'
    : (script && script.game ? String(script.game).trim() : 'Unknown Game');
  category.textContent = gameLabel || 'Unknown Game';

  const meta = document.createElement('div');
  meta.className = 'script-hub-meta';

  const views = document.createElement('span');
  views.className = 'script-hub-meta-item';
  views.innerHTML = '<span class="script-hub-meta-icon">&#9675;</span>' + formatCompactNumber(script.views);

  const stars = document.createElement('span');
  stars.className = 'script-hub-meta-item';
  stars.innerHTML = '<span class="script-hub-meta-icon">&#9734;</span>' + formatCompactNumber(script.stars);

  const price = document.createElement('span');
  price.className = 'script-hub-meta-item';
  price.innerHTML = '<span class="script-hub-meta-icon">&#8681;</span>' + (script.priceLabel || 'free');

  meta.appendChild(views);
  meta.appendChild(stars);
  meta.appendChild(price);

  const divider = document.createElement('hr');
  divider.className = 'script-hub-divider';

  const footer = document.createElement('div');
  footer.className = 'script-hub-footer';

  const date = document.createElement('span');
  date.className = 'script-hub-date';
  date.textContent = formatScriptHubDate(script.createdAt);

  const actions = document.createElement('div');
  actions.className = 'script-hub-actions';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'script-hub-action-btn is-icon';
  copyBtn.type = 'button';
  copyBtn.setAttribute('aria-label', 'Copy script');
  copyBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="9" y="9" width="10" height="10" rx="2" /><path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1" /></svg>';
  copyBtn.addEventListener('click', async () => {
    const scriptCode = await getScriptCode(script);
    const copied = await copyTextToClipboard(scriptCode);
    if (copied) {
      setStatus((script.title || 'Script') + ' copied to clipboard.');
      return;
    }
    setStatus('Copy failed for ' + (script.title || 'script') + '.');
  });

  const openBtn = document.createElement('button');
  openBtn.className = 'script-hub-action-btn';
  openBtn.type = 'button';
  openBtn.textContent = 'Open in Tab';
  openBtn.addEventListener('click', async () => {
    openBtn.disabled = true;
    const originalText = openBtn.textContent;
    openBtn.textContent = 'Loading...';

    const scriptCode = await getScriptCode(script);
    if (scriptCode) {
      script.code = scriptCode;
      openScriptInNewTab(script);
    } else {
      setStatus('Script code is not ready yet. Please refresh ScriptHub and try again.');
    }

    openBtn.disabled = false;
    openBtn.textContent = originalText;
  });

  actions.appendChild(copyBtn);
  actions.appendChild(openBtn);
  footer.appendChild(date);
  footer.appendChild(actions);

  titleRow.appendChild(title);
  titleRow.appendChild(typePill);

  content.appendChild(titleRow);
  content.appendChild(category);
  content.appendChild(meta);
  content.appendChild(divider);
  content.appendChild(footer);

  card.appendChild(thumbWrap);
  card.appendChild(content);

  return card;
}

function syncScriptHubFilterControlsFromState() {
  if (!scriptHubFilterVerified) {
    return;
  }

  scriptHubFilterVerified.checked = Boolean(scriptHubFilters.verified);
  scriptHubFilterUniversal.checked = Boolean(scriptHubFilters.universal);
  scriptHubFilterPatched.checked = Boolean(scriptHubFilters.patched);
  scriptHubFilterKey.checked = Boolean(scriptHubFilters.keySystem);
  scriptHubFilterScriptType.value = scriptHubFilters.scriptType || 'all';
  scriptHubFilterGame.value = scriptHubFilters.game || '';
  scriptHubSelectedGameName = scriptHubFilters.game || '';
  scriptHubFilterOwner.value = scriptHubFilters.owner || '';
  scriptHubFilterSortBy.value = scriptHubFilters.sortBy || 'lastBump';
  scriptHubFilterSortDirection.value = scriptHubFilters.sortDirection || 'desc';
}

function readScriptHubFiltersFromControls() {
  return {
    verified: Boolean(scriptHubFilterVerified && scriptHubFilterVerified.checked),
    universal: Boolean(scriptHubFilterUniversal && scriptHubFilterUniversal.checked),
    patched: Boolean(scriptHubFilterPatched && scriptHubFilterPatched.checked),
    keySystem: Boolean(scriptHubFilterKey && scriptHubFilterKey.checked),
    scriptType: scriptHubFilterScriptType ? scriptHubFilterScriptType.value : 'all',
    game: scriptHubFilterGame ? scriptHubFilterGame.value.trim() : '',
    owner: scriptHubFilterOwner ? scriptHubFilterOwner.value.trim() : '',
    sortBy: scriptHubFilterSortBy ? scriptHubFilterSortBy.value : 'lastBump',
    sortDirection: scriptHubFilterSortDirection ? scriptHubFilterSortDirection.value : 'desc',
  };
}

function updateScriptHubFilterButtonLabel() {
  const labelSpan = scriptHubFilterBtn ? scriptHubFilterBtn.querySelector('span') : null;
  if (!labelSpan) {
    return;
  }

  const activeCount = [
    scriptHubFilters.verified,
    scriptHubFilters.universal,
    scriptHubFilters.patched,
    scriptHubFilters.keySystem,
    scriptHubFilters.game.length > 0,
    scriptHubFilters.owner.length > 0,
    scriptHubFilters.scriptType !== 'all',
    scriptHubFilters.sortBy !== 'lastBump',
    scriptHubFilters.sortDirection !== 'desc',
  ].filter(Boolean).length;

  labelSpan.textContent = activeCount > 0 ? 'Filter (' + activeCount + ')' : 'Filter';
}

function scriptPassesFilters(script) {
  if (scriptHubFilters.verified && !script.verified) {
    return false;
  }
  if (scriptHubFilters.universal && !script.isUniversal) {
    return false;
  }
  if (scriptHubFilters.patched && !script.isPatched) {
    return false;
  }
  if (scriptHubFilters.keySystem && !script.keySystem) {
    return false;
  }

  const scriptType = typeof script.scriptType === 'string' ? script.scriptType.toLowerCase() : '';
  if (scriptHubFilters.scriptType !== 'all' && scriptType !== scriptHubFilters.scriptType) {
    return false;
  }

  if (scriptHubFilters.game) {
    const gameName = String(script.game || '').toLowerCase();
    if (gameName !== scriptHubFilters.game.toLowerCase()) {
      return false;
    }
  }

  if (scriptHubFilters.owner) {
    const ownerName = String(script.owner || '').toLowerCase();
    if (!ownerName.includes(scriptHubFilters.owner.toLowerCase())) {
      return false;
    }
  }

  return true;
}

function hideScriptHubGameSuggestions() {
  if (!scriptHubFilterGameSuggestions) {
    return;
  }
  scriptHubFilterGameSuggestions.innerHTML = '';
  scriptHubFilterGameSuggestions.classList.add('hidden');
}

function showScriptHubGameSuggestions(games) {
  if (!scriptHubFilterGameSuggestions) {
    return;
  }

  scriptHubFilterGameSuggestions.innerHTML = '';
  if (!games.length) {
    hideScriptHubGameSuggestions();
    return;
  }

  const fragment = document.createDocumentFragment();
  games.forEach((gameName) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'script-hub-filter-suggestion-btn';
    btn.textContent = gameName;
    btn.addEventListener('click', () => {
      if (scriptHubFilterGame) {
        scriptHubFilterGame.value = gameName;
      }
      scriptHubSelectedGameName = gameName;
      hideScriptHubGameSuggestions();
    });
    fragment.appendChild(btn);
  });

  scriptHubFilterGameSuggestions.appendChild(fragment);
  scriptHubFilterGameSuggestions.classList.remove('hidden');
}

async function fetchScriptHubGameSuggestions(query) {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) {
    return [];
  }

  const cached = scriptHubGameSuggestionCache.get(normalizedQuery);
  if (cached) {
    return cached;
  }

  const scriptHubApi = window.electronAPI && typeof window.electronAPI.scriptHubQuery === 'function'
    ? window.electronAPI.scriptHubQuery
    : null;

  if (!scriptHubApi) {
    return [];
  }

  const localSet = new Set(
    scriptHubRawScripts
      .map((script) => String(script.game || '').trim())
      .filter(Boolean)
      .filter((name) => name.toLowerCase().includes(normalizedQuery)),
  );

  const response = await scriptHubApi({ query, page: 1, mode: 'all' });
  const remoteSet = new Set();
  if (response && response.ok && Array.isArray(response.scripts)) {
    response.scripts.forEach((script) => {
      const gameName = String(script.game || '').trim();
      if (gameName && gameName.toLowerCase().includes(normalizedQuery)) {
        remoteSet.add(gameName);
      }
    });
  }

  const merged = [...localSet, ...remoteSet]
    .sort((a, b) => {
      const aStarts = a.toLowerCase().startsWith(normalizedQuery) ? 0 : 1;
      const bStarts = b.toLowerCase().startsWith(normalizedQuery) ? 0 : 1;
      if (aStarts !== bStarts) {
        return aStarts - bStarts;
      }
      return a.localeCompare(b);
    })
    .slice(0, 12);

  scriptHubGameSuggestionCache.set(normalizedQuery, merged);
  return merged;
}

function getScriptSortValue(script, sortBy) {
  if (sortBy === 'views') {
    return Number(script.views || 0);
  }

  if (sortBy === 'title') {
    return String(script.title || '').toLowerCase();
  }

  if (sortBy === 'createdAt') {
    const created = Date.parse(script.createdAt || '');
    return Number.isNaN(created) ? 0 : created;
  }

  const bumped = Date.parse(script.lastBump || script.createdAt || '');
  return Number.isNaN(bumped) ? 0 : bumped;
}

function getFilteredAndSortedScripts() {
  const filtered = scriptHubRawScripts.filter(scriptPassesFilters);
  const direction = scriptHubFilters.sortDirection === 'asc' ? 1 : -1;
  const sortBy = scriptHubFilters.sortBy || 'lastBump';

  filtered.sort((a, b) => {
    const left = getScriptSortValue(a, sortBy);
    const right = getScriptSortValue(b, sortBy);

    if (typeof left === 'string' || typeof right === 'string') {
      return direction * String(left).localeCompare(String(right));
    }

    return direction * (Number(left) - Number(right));
  });

  return filtered;
}

function renderScriptHubResults() {
  if (!scriptHubResults) {
    return;
  }

  const scripts = getFilteredAndSortedScripts();
  scriptHubResults.innerHTML = '';

  if (!scripts.length) {
    setScriptHubPlaceholder('No scripts match current filters.');
    scriptHubResults.appendChild(scriptHubPlaceholder);
    return;
  }

  const fragment = document.createDocumentFragment();
  scripts.forEach((script) => {
    fragment.appendChild(createScriptHubCard(script));
  });
  scriptHubResults.appendChild(fragment);
  ensureScriptHubSentinel();
}

function setScriptHubPlaceholder(text) {
  if (!scriptHubPlaceholder) {
    return;
  }

  scriptHubPlaceholder.textContent = text;
}

function setScriptHubLoadMoreVisible(visible) {
  if (!scriptHubLoadMoreBtn) {
    return;
  }

  scriptHubLoadMoreBtn.classList.add('hidden');
}

function ensureScriptHubSentinel() {
  if (!scriptHubResults) {
    return;
  }

  if (!scriptHubSentinel) {
    scriptHubSentinel = document.createElement('div');
    scriptHubSentinel.className = 'script-hub-sentinel';
    scriptHubSentinel.setAttribute('aria-hidden', 'true');
  }

  if (!scriptHubSentinel.parentElement) {
    scriptHubResults.appendChild(scriptHubSentinel);
  }
}

function setupScriptHubObserver() {
  if (!scriptHubResults || scriptHubObserver || typeof IntersectionObserver !== 'function') {
    return;
  }

  scriptHubObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        maybeLoadMoreScriptHubFromScroll();
      }
    });
  }, {
    root: scriptHubResults,
    threshold: 0.01,
    rootMargin: '0px 0px 300px 0px',
  });

  ensureScriptHubSentinel();
  if (scriptHubSentinel) {
    scriptHubObserver.observe(scriptHubSentinel);
  }
}

function maybeLoadMoreScriptHubFromScroll() {
  if (!scriptHubResults || scriptHubIsLoading || scriptHubNextPage <= 0) {
    return;
  }

  const remainingInResults = scriptHubResults.scrollHeight - scriptHubResults.scrollTop - scriptHubResults.clientHeight;
  const maxResultsScrollTop = Math.max(1, scriptHubResults.scrollHeight - scriptHubResults.clientHeight);
  const resultsScrollRatio = scriptHubResults.scrollTop / maxResultsScrollTop;
  const remainingInPanel = scriptHubPanel
    ? scriptHubPanel.scrollHeight - scriptHubPanel.scrollTop - scriptHubPanel.clientHeight
    : Number.POSITIVE_INFINITY;
  const panelScrollRatio = scriptHubPanel
    ? scriptHubPanel.scrollTop / Math.max(1, scriptHubPanel.scrollHeight - scriptHubPanel.clientHeight)
    : 0;

  const nearBottom = remainingInResults <= SCRIPT_HUB_SCROLL_THRESHOLD_PX || remainingInPanel <= SCRIPT_HUB_SCROLL_THRESHOLD_PX;
  const reachedPrefetchRatio = resultsScrollRatio >= SCRIPT_HUB_PREFETCH_SCROLL_RATIO || panelScrollRatio >= SCRIPT_HUB_PREFETCH_SCROLL_RATIO;

  if (nearBottom || reachedPrefetchRatio) {
    loadScriptHubScripts({ reset: false, query: scriptHubQuery, mode: scriptHubMode });
  }
}

async function loadScriptHubScripts(options = {}) {
  const reset = Boolean(options.reset);
  if (!scriptHubResults || scriptHubIsLoading) {
    return;
  }

  const query = typeof options.query === 'string' ? options.query.trim() : scriptHubQuery;
  const mode = options.mode === 'free' || options.mode === 'paid' || options.mode === 'all'
    ? options.mode
    : scriptHubMode;
  const page = reset ? 1 : scriptHubNextPage;
  const scriptHubApi = window.electronAPI && typeof window.electronAPI.scriptHubQuery === 'function'
    ? window.electronAPI.scriptHubQuery
    : null;

  if (!scriptHubApi) {
    setStatus('ScriptHub API is unavailable in this build.');
    setScriptHubPlaceholder('ScriptHub API is unavailable in this build.');
    return;
  }

  scriptHubIsLoading = true;
  setScriptHubLoadMoreVisible(false);

  if (reset) {
    scriptHubQuery = query;
    scriptHubMode = mode;
    scriptHubNextPage = 1;
    scriptHubHasLoaded = true;
    scriptHubRawScripts = [];
    scriptHubLoadedScriptIds.clear();
    scriptHubResults.innerHTML = '';
    setScriptHubPlaceholder('Loading scripts...');
    scriptHubResults.appendChild(scriptHubPlaceholder);
    ensureScriptHubSentinel();
    if (scriptHubSentinel && scriptHubSentinel.parentElement) {
      scriptHubSentinel.parentElement.removeChild(scriptHubSentinel);
    }
  }

  try {
    const response = await scriptHubApi({ query, page, mode });
    if (!response || !response.ok) {
      const message = response && response.message ? response.message : 'Unable to load scripts.';
      setStatus(message);
      if (!scriptHubResults.children.length) {
        setScriptHubPlaceholder(message);
        scriptHubResults.appendChild(scriptHubPlaceholder);
      }
      return;
    }

    const scripts = Array.isArray(response.scripts) ? response.scripts : [];

    if (reset) {
      scriptHubResults.innerHTML = '';
    }

    if (!scripts.length && reset) {
      setScriptHubPlaceholder('No scripts found for this search.');
      scriptHubResults.appendChild(scriptHubPlaceholder);
      scriptHubNextPage = 0;
      setStatus('No scripts found.');
      return;
    }

    scripts.forEach((script) => {
      const scriptId = typeof script.id === 'string' && script.id ? script.id : '';
      if (scriptId) {
        if (scriptHubLoadedScriptIds.has(scriptId)) {
          return;
        }
        scriptHubLoadedScriptIds.add(scriptId);
      }
      scriptHubRawScripts.push(script);
    });

    renderScriptHubResults();

    const nextPage = Number(response.nextPage || 0);
    scriptHubNextPage = Number.isFinite(nextPage) && nextPage > 0 ? nextPage : 0;
    setScriptHubLoadMoreVisible(scriptHubNextPage > 0);

    const prefix = query ? 'Search loaded' : 'Loaded';
    setStatus(prefix + ' ' + scripts.length + ' scripts (' + scriptHubRawScripts.length + ' total loaded).');

    // Keep loading until the list can scroll so users can continue seamlessly.
    window.requestAnimationFrame(() => {
      maybeLoadMoreScriptHubFromScroll();
    });
  } catch (error) {
    setStatus('Failed to load ScriptHub scripts: ' + error.message);
    if (!scriptHubResults.children.length) {
      setScriptHubPlaceholder('Failed to load scripts. Try again.');
      scriptHubResults.appendChild(scriptHubPlaceholder);
    }
  } finally {
    scriptHubIsLoading = false;
  }
}

tabbar.addEventListener('click', (event) => {
  const closeTarget = event.target.closest('.tab-close');
  if (closeTarget) {
    const tab = closeTarget.closest('.tab');
    const allTabs = Array.from(tabbar.querySelectorAll('.tab'));

    if (allTabs.length === 1) {
      setStatus('At least one tab is required.');
      return;
    }

    const wasActive = tab.classList.contains('is-active');
    const tabName = getTabTitle(tab);
    const tabId = getTabId(tab);
    tab.remove();
    delete tabScripts[tabId];
    setStatus(tabName + ' closed.');

    if (wasActive) {
      const next = tabbar.querySelector('.tab');
      if (next) {
        setActiveTab(next);
      }
    }

    return;
  }

  const tabTarget = event.target.closest('.tab');
  if (tabTarget) {
    setActiveTab(tabTarget);
  }
});

renameBtn.addEventListener('click', () => {
  const activeTab = getActiveTab();
  if (!activeTab) {
    setStatus('No active script to rename.');
    return;
  }

  openRenameModal(activeTab);
});

renameConfirmBtn.addEventListener('click', () => {
  if (!renameTargetTab) {
    closeRenameModal();
    return;
  }

  renameTab(renameTargetTab);
  if (renameInput.value.trim()) {
    closeRenameModal();
  }
});

renameCancelBtn.addEventListener('click', () => {
  closeRenameModal();
  setStatus('Rename canceled.');
});

renameInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    renameConfirmBtn.click();
  }

  if (event.key === 'Escape') {
    event.preventDefault();
    renameCancelBtn.click();
  }
});

renameModal.addEventListener('click', (event) => {
  if (event.target === renameModal) {
    renameCancelBtn.click();
  }
});

topViewButtons.forEach((button) => {
  button.addEventListener('click', () => {
    setTopView(button.dataset.topView);
  });
});

domainChipBtn.addEventListener('click', () => {
  if (hasShownDomainStatus) {
    return;
  }
  hasShownDomainStatus = true;
  setStatus('QuantumShift');
});

if (attachBtn) {
  attachBtn.addEventListener('click', async () => {
    await attemptRobloxAttach();
  });
}

function openScriptHubFilterModal() {
  if (!scriptHubFilterModal) {
    return;
  }
  syncScriptHubFilterControlsFromState();
  scriptHubFilterModal.classList.add('is-open');
  scriptHubFilterModal.setAttribute('aria-hidden', 'false');
}

function closeScriptHubFilterModal() {
  if (!scriptHubFilterModal) {
    return;
  }
  scriptHubFilterModal.classList.remove('is-open');
  scriptHubFilterModal.setAttribute('aria-hidden', 'true');
}

if (scriptHubFilterBtn) {
  scriptHubFilterBtn.addEventListener('click', () => {
    openScriptHubFilterModal();
  });
}

if (scriptHubFilterSaveBtn) {
  scriptHubFilterSaveBtn.addEventListener('click', () => {
    const typedGame = scriptHubFilterGame ? scriptHubFilterGame.value.trim() : '';
    if (typedGame && typedGame !== scriptHubSelectedGameName) {
      setStatus('Select a game from suggestions before saving filters.');
      return;
    }

    scriptHubFilters = readScriptHubFiltersFromControls();
    scriptHubFilters.game = scriptHubSelectedGameName || '';
    scriptHubMode = scriptHubFilters.scriptType;
    updateScriptHubFilterButtonLabel();
    closeScriptHubFilterModal();
    loadScriptHubScripts({
      reset: true,
      query: scriptHubSearchInput.value.trim(),
      mode: scriptHubMode,
    });
    setStatus('Filters applied.');
  });
}

if (scriptHubFilterResetBtn) {
  scriptHubFilterResetBtn.addEventListener('click', () => {
    scriptHubFilters = getDefaultScriptHubFilters();
    scriptHubMode = 'all';
    scriptHubSelectedGameName = '';
    syncScriptHubFilterControlsFromState();
    hideScriptHubGameSuggestions();
    updateScriptHubFilterButtonLabel();
    loadScriptHubScripts({
      reset: true,
      query: scriptHubSearchInput.value.trim(),
      mode: scriptHubMode,
    });
    setStatus('Filters reset.');
  });
}

if (scriptHubFilterModal) {
  scriptHubFilterModal.addEventListener('click', (event) => {
    if (event.target === scriptHubFilterModal) {
      hideScriptHubGameSuggestions();
      closeScriptHubFilterModal();
    }
  });
}

if (scriptHubFilterGame) {
  scriptHubFilterGame.addEventListener('input', () => {
    const query = scriptHubFilterGame.value.trim();
    scriptHubSelectedGameName = '';
    if (!query) {
      hideScriptHubGameSuggestions();
      return;
    }

    if (scriptHubGameSearchDebounce) {
      clearTimeout(scriptHubGameSearchDebounce);
    }

    scriptHubGameSearchDebounce = setTimeout(async () => {
      const suggestions = await fetchScriptHubGameSuggestions(query);
      showScriptHubGameSuggestions(suggestions);
    }, 220);
  });

  scriptHubFilterGame.addEventListener('blur', () => {
    setTimeout(() => {
      hideScriptHubGameSuggestions();
    }, 140);
  });

  scriptHubFilterGame.addEventListener('focus', async () => {
    const query = scriptHubFilterGame.value.trim();
    if (!query) {
      return;
    }
    const suggestions = await fetchScriptHubGameSuggestions(query);
    showScriptHubGameSuggestions(suggestions);
  });
}

function runScriptHubSearch() {
  const query = scriptHubSearchInput.value.trim();
  loadScriptHubScripts({ reset: true, query, mode: scriptHubMode });
}

scriptHubSearchBtn.addEventListener('click', runScriptHubSearch);

scriptHubSearchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    runScriptHubSearch();
  }
});

scriptHubLoadMoreBtn.addEventListener('click', () => {
  if (scriptHubNextPage > 0) {
    loadScriptHubScripts({ reset: false, query: scriptHubQuery, mode: scriptHubMode });
  }
});

scriptHubResults.addEventListener('scroll', () => {
  maybeLoadMoreScriptHubFromScroll();
});

scriptHubPanel.addEventListener('wheel', (event) => {
  // Allow scrolling anywhere inside ScriptHub, not only directly over the list.
  if (!scriptHubResults || event.target === scriptHubResults || scriptHubResults.contains(event.target)) {
    return;
  }

  scriptHubResults.scrollTop += event.deltaY;
  maybeLoadMoreScriptHubFromScroll();
  event.preventDefault();
}, { passive: false });

setupScriptHubObserver();

updateScriptHubFilterButtonLabel();

addTabBtn.addEventListener('click', () => {
  tabCounter += 1;
  const newTab = createTab('Script ' + tabCounter);
  setActiveTab(newTab);
});

executeBtn.addEventListener('click', async () => {
  const scriptText = editorInput.value;
  if (!scriptText.trim()) {
    setStatus('No script to execute.');
    return;
  }

  const attachedNow = await attemptRobloxAttach();
  if (!attachedNow) {
    return;
  }

  await runRobloxButtonAction({
    button: executeBtn,
    apiMethod: 'executeRoblox',
    payload: { script: scriptText },
    busyLabel: 'Executing...',
    idleLabel: 'Execute',
    startStatus: 'Executing script...',
    unavailableStatus: 'Execute API is unavailable in this build.',
    failedFallbackStatus: 'Execution failed.',
    errorPrefix: 'Execution failed: ',
  });
});

clearBtn.addEventListener('click', () => {
  editorInput.value = '';
  saveEditorToActiveTab();
  updateLineNumbers();
  setStatus('Editor cleared.');
});

killBtn.addEventListener('click', () => {
  const killApi = window.electronAPI && typeof window.electronAPI.killRoblox === 'function'
    ? window.electronAPI.killRoblox
    : null;

  if (!killApi) {
    setStatus('Kill Roblox is unavailable in this build.');
    return;
  }

  setStatus('Attempting to close Roblox...');
  killApi()
    .then((result) => {
      if (!result) {
        setStatus('Kill Roblox returned no response.');
        return;
      }

      if (result.ok) {
        robloxAttached = false;
        if (attachBtn) {
          attachBtn.classList.remove('is-attached');
          attachBtn.textContent = 'Attach';
        }
      }

      setStatus(result.message || (result.ok ? 'Roblox closed.' : 'Failed to close Roblox.'));
    })
    .catch((error) => {
      setStatus('Failed to close Roblox: ' + error.message);
    });
});

saveBtn.addEventListener('click', () => {
  const activeTab = getActiveTab();
  const activeName = activeTab ? getTabTitle(activeTab) : 'script';
  const blob = new Blob([editorInput.value], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizeFilename(activeName) + '.lua';
  link.click();
  URL.revokeObjectURL(url);
  setStatus('Saved as ' + link.download + '.');
});

openBtn.addEventListener('click', () => {
  openFileInput.click();
});

openFileInput.addEventListener('change', async () => {
  const [file] = openFileInput.files;
  if (!file) {
    return;
  }

  const text = await file.text();
  editorInput.value = text;
  saveEditorToActiveTab();
  updateLineNumbers();
  setStatus('Loaded ' + file.name + '.');
  openFileInput.value = '';
});

editorInput.addEventListener('input', () => {
  saveEditorToActiveTab();
  updateLineNumbers();
});
editorInput.addEventListener('scroll', () => {
  lineNumbers.scrollTop = editorInput.scrollTop;
});

tabbar.querySelectorAll('.tab-title').forEach((titleElement) => {
  applyTabTitleSizing(titleElement);
});

tabbar.querySelectorAll('.tab').forEach((tabButton) => {
  ensureTabState(tabButton);
});

setTopView('dashboard');
updateLineNumbers();
