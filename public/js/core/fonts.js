export const families = ['Default', 'Arial', 'Verdana', 'Tahoma', 'Georgia', 'Times New Roman', 'Courier New', 'sans-serif', 'serif', 'monospace'];
export const sizes = Array.from({ length: 11 }, (_, i) => 12 + i);

export function applyFont(preference) {
  const family = families.includes(preference?.family) ? preference.family : 'Default';
  const size = sizes.includes(preference?.size) ? preference.size : 14;
  const root = document.documentElement.style;
  if (family === 'Default') root.removeProperty('--app-font');
  else root.setProperty('--app-font', family);
  root.setProperty('--app-size', size + 'px');
  return { family, size };
}
