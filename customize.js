// Per-device appearance options, layered on top of the theme system.
(() => {
  const KEY = 'dami_custom';
  const root = document.documentElement;
  const COLORS = [['--bg','Background'],['--surface','Panels'],['--copper','Accent'],['--text','Text'],
    ['--cat-game','Games'],['--cat-movie','Movies'],['--cat-tv','TV shows'],['--cat-book','Books']];
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  cfg.colors = cfg.colors || {};

  function followDevice() {
    if (!cfg.follow) return;
    let id = root.getAttribute('data-theme') || 'amethyst';
    const base = id.replace(/-light$/, '');
    const want = matchMedia('(prefers-color-scheme: light)').matches ? base + '-light' : base;
    if (want === id) return;
    if (want === 'amethyst') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', want);
  }

  function apply() {
    COLORS.forEach(([v]) => cfg.colors[v] ? root.style.setProperty(v, cfg.colors[v]) : root.style.removeProperty(v));
    // Surfaces that sit above panels follow the chosen panel colour
    cfg.colors['--surface'] ? root.style.setProperty('--bg-elevated', cfg.colors['--surface']) : root.style.removeProperty('--bg-elevated');
    root.dataset.poster = cfg.poster || 'medium';
    root.dataset.density = cfg.density || 'normal';
    root.dataset.textsize = cfg.text || 'normal';
    root.classList.toggle('hide-stats', !!cfg.hideStats);
    root.classList.toggle('hide-continue', !!cfg.hideContinue);
    const dash = document.getElementById('nowDashboard'), add = document.getElementById('addForm');
    if (dash && add) cfg.addFirst ? add.after(dash) : add.before(dash);
    followDevice();
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {}
    apply();
    contrast();
  }

  // Warn when text would be hard to read on the chosen background
  function lum(value) {
    const c = document.createElement('canvas').getContext('2d');
    c.fillStyle = value.trim();
    const n = parseInt(c.fillStyle.slice(1), 16);
    const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(x => {
      x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast() {
    const note = document.getElementById('czWarn');
    if (!note) return;
    const css = getComputedStyle(root), text = lum(css.getPropertyValue('--text'));
    const bad = ['--bg', '--surface'].some(v => {
      const other = lum(css.getPropertyValue(v));
      return (Math.max(text, other) + 0.05) / (Math.min(text, other) + 0.05) < 4.5;
    });
    note.textContent = bad ? 'Text may be hard to read with these colours.' : '';
  }

  function build() {
    const panel = document.getElementById('settingsPanelThemes');
    if (!panel) return;
    const box = document.createElement('details');
    box.className = 'cz';
    const select = (key, label, options) => `<label>${label}<select data-key="${key}">${options.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`;
    const check = (key, label) => `<label><span>${label}</span><input type="checkbox" data-key="${key}"></label>`;
    box.innerHTML = `<summary>Customize this device</summary>
      <div class="cz-colors">${COLORS.map(([v, t]) => `<label>${t}<input type="color" data-color="${v}"></label>`).join('')}</div>
      <p id="czWarn" role="status"></p>
      ${select('poster', 'Poster size', [['medium','Medium'],['small','Small'],['large','Large']])}
      ${select('text', 'Text size', [['normal','Normal'],['large','Large']])}
      ${select('density', 'Spacing', [['normal','Normal'],['compact','Compact'],['roomy','Roomy']])}
      ${check('follow', 'Match device light or dark')}
      ${check('hideStats', 'Hide stats')}
      ${check('hideContinue', 'Hide Continue row')}
      ${check('addFirst', 'Put search above Continue')}
      <button type="button" id="czReset">Reset customizations</button>`;
    panel.appendChild(box);

    const fill = () => {
      const css = getComputedStyle(root), c = document.createElement('canvas').getContext('2d');
      box.querySelectorAll('[data-color]').forEach(i => {
        c.fillStyle = '#000000';
        c.fillStyle = css.getPropertyValue(i.dataset.color).trim();
        i.value = cfg.colors[i.dataset.color] || (c.fillStyle.startsWith('#') ? c.fillStyle : '#888888');
      });
      box.querySelectorAll('[data-key]').forEach(i => {
        if (i.type === 'checkbox') i.checked = !!cfg[i.dataset.key];
        else i.value = cfg[i.dataset.key] || (i.tagName === 'SELECT' ? i.options[0].value : '');
      });
      contrast();
    };
    box.addEventListener('toggle', fill);
    box.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.color) cfg.colors[t.dataset.color] = t.value;
      else if (t.dataset.key) cfg[t.dataset.key] = t.type === 'checkbox' ? t.checked : t.value;
      else return;
      save();
    });
    box.querySelector('#czReset').addEventListener('click', () => {
      const followed = cfg.follow;
      cfg = { colors: {} };
      if (followed) {
        let saved = 'amethyst';
        try { saved = localStorage.getItem('dami_theme') || saved; } catch (e) {}
        saved === 'amethyst' ? root.removeAttribute('data-theme') : root.setAttribute('data-theme', saved);
      }
      save();
      fill();
    });
  }

  build();
  apply();
  new MutationObserver(followDevice).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', followDevice);
})();
