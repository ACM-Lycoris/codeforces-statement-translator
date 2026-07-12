import { CACHE_PREFIX, DEFAULT_CONFIG, CONFIG_STORAGE_KEY, loadConfig, saveConfig } from '../shared/config.js';

const form = document.querySelector('#settings-form');
const status = document.querySelector('#status');
const fields = {
  apiBaseUrl: document.querySelector('#apiBaseUrl'),
  apiKey: document.querySelector('#apiKey'),
  model: document.querySelector('#model'),
  translateUi: document.querySelector('#translateUi'),
};

function showStatus(message, error = false) {
  status.textContent = message;
  status.style.color = error ? '#b3261e' : '#176b3a';
}

async function fillForm() {
  const config = await loadConfig();
  fields.apiBaseUrl.value = config.apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl;
  fields.apiKey.value = config.apiKey;
  fields.model.value = config.model || DEFAULT_CONFIG.model;
  fields.translateUi.checked = config.translateUi;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await saveConfig({
      apiBaseUrl: fields.apiBaseUrl.value,
      apiKey: fields.apiKey.value,
      model: fields.model.value,
      translateUi: fields.translateUi.checked,
    });
    showStatus('设置已保存。');
  } catch (error) {
    showStatus(error.message || '保存失败', true);
  }
});

document.querySelector('#testConnection').addEventListener('click', async () => {
  try {
    await saveConfig({
      apiBaseUrl: fields.apiBaseUrl.value,
      apiKey: fields.apiKey.value,
      model: fields.model.value,
      translateUi: fields.translateUi.checked,
    });
    const result = await chrome.runtime.sendMessage({ type: 'testConnection' });
    showStatus(result?.ok ? '连接成功。' : (result?.error || '连接失败。'), !result?.ok);
  } catch (error) {
    showStatus(error.message || '连接失败', true);
  }
});

document.querySelector('#clearCache').addEventListener('click', async () => {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((key) => key.startsWith(CACHE_PREFIX));
  if (keys.length) await chrome.storage.local.remove(keys);
  showStatus(`已清空 ${keys.length} 条翻译缓存。`);
});

void CONFIG_STORAGE_KEY;
fillForm().catch((error) => showStatus(error.message || '读取设置失败', true));
