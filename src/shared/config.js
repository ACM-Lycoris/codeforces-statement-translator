export const CONFIG_STORAGE_KEY = 'cfZhConfig';
export const CACHE_PREFIX = 'cfZhCache:';

export const DEFAULT_CONFIG = Object.freeze({
  apiBaseUrl: 'https://api.deepseek.com',
  apiKey: '',
  model: 'deepseek-v4-flash',
  translateUi: true,
});

export function normalizeConfig(input = {}) {
  let apiBaseUrl = String(input.apiBaseUrl ?? DEFAULT_CONFIG.apiBaseUrl)
    .trim().replace(/\/+$/, '');
  if (apiBaseUrl === 'https://api.deepseek.com/v1') apiBaseUrl = DEFAULT_CONFIG.apiBaseUrl;
  const rawModel = String(input.model ?? DEFAULT_CONFIG.model).trim();
  const model = rawModel === 'v4-flash' ? DEFAULT_CONFIG.model : rawModel;
  return {
    apiBaseUrl: apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl,
    apiKey: String(input.apiKey ?? '').trim(),
    model: model || DEFAULT_CONFIG.model,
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
