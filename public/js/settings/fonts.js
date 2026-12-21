import { App } from '../core/app.js';
import { applyFont, families, sizes } from '../core/fonts.js';

export function fontSettings(host) {
  const options = (values) => values.map((value) => `<option>${value}</option>`).join('');
  const panel = document.createElement('div');
  panel.className = 'card bar';
  panel.innerHTML = `<label>Font family <select name="family">${options(families)}</select></label>
    <label>Font size (px) <select name="size">${options(sizes)}</select></label>
    <button class="pri">${App.icon('save')}Save</button><button>Reset</button>`;
  host.appendChild(panel);
  const [family, size] = panel.querySelectorAll('select');
  const [save, reset] = panel.querySelectorAll('button');
  const show = (font) => {
    family.value = font.family;
    size.value = font.size;
  };
  show(App.font);
  const preview = () => applyFont({ family: family.value, size: Number(size.value) });
  panel.onchange = preview;
  reset.onclick = () => show(applyFont());
  save.onclick = async () => {
    const font = preview();
    save.disabled = true;
    try {
      await App.api('/api/prefs/font', { method: 'PUT', body: font });
      App.font = font;
      App.toast('Font saved', 'ok');
    } catch (error) {
      App.fail(error);
    } finally {
      save.disabled = false;
    }
  };
}
