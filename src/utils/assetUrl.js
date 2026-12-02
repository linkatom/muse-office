export function resolveAssetUrl(url) {
  if (!url) return '';
  const raw = String(url);
  if (/^(https?:|blob:|data:|preset:)/i.test(raw)) return raw;
  return `./${raw.replace(/^\.?\//, '')}`;
}
