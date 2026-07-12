export const CONFIG_STORAGE_KEY = 'cfZhConfig';
export const CACHE_PREFIX = 'cfZhCache:';

export const DEFAULT_CONFIG = Object.freeze({
  apiBaseUrl: 'https://api.deepseek.com',
  apiKey: '',
  model: 'deepseek-v4-flash',
  translateUi: true,
});

export function normalizeConfig(input = {}) {
  const apiBaseUrl = String(input.apiBaseUrl ?? DEFAULT_CONFIG.apiBaseUrl)
    .trim().replace(/\/+$/, '');
  return {
    apiBaseUrl: apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl,
    apiKey: String(input.apiKey ?? '').trim(),
    model: String(input.model ?? DEFAULT_CONFIG.model).trim() || DEFAULT_CONFIG.model,
    translateUi: input.translateUi !== false,
  };
}

export async function loadConfig() {
  const stored = await chrome.storage.local.get(CONFIG_STORAGE_KEY);
  return normalizeConfig(stored[CONFIG_STORAGE_KEY]);
}

export async function saveConfig(partial) {
  const next = normalizeConfig(partial);
  await chrome.storage.local.set({ [CONFIG_STORAGE_KEY]: next });
  return next;
}
