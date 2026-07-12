const TOKEN_PATTERN = /(`[^`]*`|```[\s\S]*?```|https?:\/\/[^\s]+|\$[^$\n]+\$|\\\([^\n]+?\\\))/g;

export function protectText(text) {
  const tokens = [];
  const protectedText = String(text).replace(TOKEN_PATTERN, (match) => {
    const index = tokens.push(match) - 1;
    return `__CFZH_TOKEN_${index}__`;
  });
  return { text: protectedText, tokens };
}

export function restoreText(text, tokens) {
  return String(text).replace(/__CFZH_TOKEN_(\d+)__/g, (full, index) => {
    const value = tokens[Number(index)];
    return value === undefined ? full : value;
  });
}
