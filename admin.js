// Admin codes and analytics panels. Loaded before the main script in index.html.
  // ============================================================
  // ADMIN PANEL — code management (Session 3)
  // ============================================================
  // Admins can generate, list, rotate, and revoke access codes for friends.
  // All actions go through the existing /api/admin/codes endpoints — the UI here is
  // just a friendlier wrapper around what /admin.html already does.
  // ============================================================

  // Cache of the last loaded codes list, so per-row actions don't need to re-fetch
  // before re-rendering. Refresh button forces a server fetch.
  let adminCodesCache = null;

  // Format a timestamp as a relative or short absolute string for the codes list.
  function fmtAdminTime(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    const now = Date.now();
    const diff = now - ts;
    const min = 60 * 1000;
    const hour = 60 * min;
    const day = 24 * hour;
    if (diff < min) return 'just now';
    if (diff < hour) return Math.floor(diff / min) + 'm ago';
    if (diff < day) return Math.floor(diff / hour) + 'h ago';
    if (diff < 7 * day) return Math.floor(diff / day) + 'd ago';
    return d.toLocaleDateString();
  }

  // Build the URL someone would use to claim/use a code: just the app origin + ?code=X
  function buildShareUrl(code) {
    return `${location.origin}/?code=${encodeURIComponent(code)}`;
  }

  // Mask a code for display: show first segment, then bullets, then last 4 chars.
  // E.g., "swift-a1b2-c3d4" → "swift-••••-c3d4"
  function maskCode(code) {
    if (!code) return '—';
    const parts = code.split('-');
    if (parts.length < 2) return '••••' + code.slice(-4);
    return parts[0] + '-••••-' + code.slice(-4);
  }

  // Re-render the admin codes list using the cache.
  function renderAdminCodes() {
    const listEl = document.getElementById('adminCodesList');
    if (!listEl) return;
    if (!Array.isArray(adminCodesCache)) {
      listEl.innerHTML = '<div class="admin-empty">Click ↻ to load codes</div>';
      return;
    }
    if (adminCodesCache.length === 0) {
      listEl.innerHTML = '<div class="admin-empty">No codes yet. Generate one above.</div>';
      return;
    }
    listEl.innerHTML = adminCodesCache.map(c => {
      const isAdminRow = !!c.isAdmin;
      const revoked = c.status === 'revoked-strict' || c.status === 'revoked-graceful';
      const nameDisplay = c.isAdmin
        ? `<span class="admin-code-name">${escapeHtml(c.displayName || 'Admin')}<span class="admin-tag">ADMIN</span></span>`
        : c.displayName
          ? `<span class="admin-code-name">${escapeHtml(c.displayName)}</span>`
          : `<span class="admin-code-unclaimed">unclaimed</span>`;
      const noteLine = c.note
        ? `<div class="label">Note</div><div class="value">${escapeHtml(c.note)}</div>`
        : '';
      // Code display is masked by default; clicking the 👁 reveals the full code inline.
      const codeId = 'codecell-' + c.code.replace(/[^a-z0-9]/gi, '-');
      const actions = isAdminRow
        ? '<button type="button" data-admin-copy data-code="' + escapeHtml(c.code) + '" title="Copy this code">📋 Copy code</button>'
        : `
            <button type="button" data-admin-copy data-code="${escapeHtml(c.code)}" title="Copy the raw code">📋 Copy code</button>
            <button type="button" data-admin-copy-url data-code="${escapeHtml(c.code)}" title="Copy the shareable invite URL">🔗 Copy URL</button>
            ${revoked ? '' : `
              <button type="button" data-admin-rotate data-code="${escapeHtml(c.code)}" data-name="${escapeHtml(c.displayName || c.code)}">↻ Rotate</button>
              <button type="button" class="danger" data-admin-revoke data-code="${escapeHtml(c.code)}" data-name="${escapeHtml(c.displayName || c.code)}">✕ Revoke</button>
            `}
          `;
      return `
        <div class="admin-code-row ${isAdminRow ? 'is-admin-row' : ''} ${revoked ? 'revoked-row' : ''}">
          <div class="admin-code-header">
            ${nameDisplay}
            <span class="admin-code-status ${c.status}">${c.status}</span>
          </div>
          <div class="admin-code-details">
            <div class="label">Code</div>
            <div class="value">
              <span id="${codeId}" class="value-code" data-code-cell data-full="${escapeHtml(c.code)}" data-revealed="false">${escapeHtml(maskCode(c.code))}</span>
              <button type="button" class="reveal-btn" data-admin-reveal data-target="${codeId}" title="Reveal full code">👁</button>
            </div>
            ${noteLine}
            <div class="label">Entries</div>
            <div class="value">${typeof c.entryCount === 'number' ? c.entryCount : '—'}</div>
            <div class="label">Claimed</div>
            <div class="value">${fmtAdminTime(c.claimedAt)}</div>
            <div class="label">Last seen</div>
            <div class="value">${fmtAdminTime(c.lastSeenAt)}</div>
          </div>
          <div class="admin-code-actions">${actions}</div>
        </div>
      `;
    }).join('');
  }

  // Fetch all codes from the server. Called when the Admin tab opens, when the user
  // clicks the refresh button, and after any successful generate/rotate/revoke.
  async function refreshAdminCodes() {
    if (!auth.isAdmin) return;
    const listEl = document.getElementById('adminCodesList');
    const refreshBtn = document.getElementById('adminRefreshBtn');
    if (listEl) listEl.innerHTML = '<div class="admin-empty">Loading codes…</div>';
    if (refreshBtn) refreshBtn.disabled = true;
    try {
      const resp = await authedFetch('/api/admin/codes', { method: 'GET' });
      if (!resp.ok) {
        listEl.innerHTML = `<div class="admin-empty" style="color: #E89090;">Failed to load codes (${resp.status})</div>`;
        return;
      }
      const data = await resp.json();
      adminCodesCache = Array.isArray(data.codes) ? data.codes : [];
      renderAdminCodes();
    } catch (e) {
      listEl.innerHTML = `<div class="admin-empty" style="color: #E89090;">Network error: ${escapeHtml(e.message)}</div>`;
    } finally {
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  // Generate a new code via the server endpoint
  async function adminGenerateCode() {
    const noteInput = document.getElementById('adminGenNote');
    const prefixInput = document.getElementById('adminGenPrefix');
    const btn = document.getElementById('adminGenBtn');
    const resultEl = document.getElementById('adminGenResult');
    const note = noteInput.value.trim();
    const prefix = prefixInput.value.trim().toLowerCase();
    btn.disabled = true;
    btn.textContent = 'Generating…';
    resultEl.style.display = 'none';
    try {
      const resp = await authedFetch('/api/admin/codes', {
        method: 'POST',
        body: JSON.stringify({ note, prefix }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.code) {
        showToast('Failed to generate: ' + (data.error || 'unknown error'));
        return;
      }
      const shareUrl = buildShareUrl(data.code);
      resultEl.innerHTML = `
        <strong style="color: var(--text);">✓ Code generated</strong><br>
        <span class="gen-code">${escapeHtml(data.code)}</span>
        <div class="gen-actions">
          <button type="button" data-gen-copy-code data-code="${escapeHtml(data.code)}">📋 Copy code</button>
          <button type="button" data-gen-copy-url data-code="${escapeHtml(data.code)}">🔗 Copy invite URL</button>
        </div>
        <div style="margin-top: 8px; color: var(--text-faint); font-size: 11px;">
          Share via DM, text, etc. Recipient pastes it on the login screen.
        </div>
      `;
      resultEl.style.display = 'block';
      noteInput.value = '';
      prefixInput.value = '';
      // Refresh the list so the new code appears
      await refreshAdminCodes();
    } catch (e) {
      showToast('Network error: ' + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Generate';
    }
  }

  // Rotate a code: server makes a new code pointing to the same library, marks the old
  // one revoked. The current user (admin) shares the new code with the affected friend.
  async function adminRotateCode(code, name) {
    const confirmed = await confirmAction({
      title: 'Rotate this code?',
      body: `<p>This will generate a new code for <strong>${escapeHtml(name)}</strong> pointing to the same library — their data is preserved.</p><p>Their old code will be revoked. You'll need to share the new code with them.</p>`,
      okLabel: 'Rotate',
      danger: false,
    });
    if (!confirmed) return;

    try {
      const resp = await authedFetch(`/api/admin/codes/${encodeURIComponent(code)}/action`, {
        method: 'POST',
        body: JSON.stringify({ action: 'rotate', mode: 'strict' }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        showToast('Rotate failed: ' + (data.error || 'unknown error'));
        return;
      }
      // Show the new code in a dedicated modal so the admin can copy it before refresh
      const shareUrl = buildShareUrl(data.newCode);
      await showInfoModal({
        title: '✓ Code rotated',
        body: `
          <p>New code for <strong>${escapeHtml(name)}</strong>:</p>
          <div style="margin: 12px 0; padding: 10px; background: var(--bg); border-radius: 6px;">
            <span class="gen-code" style="font-family: 'JetBrains Mono', monospace; color: var(--gold); font-size: 13px; font-weight: 600;">${escapeHtml(data.newCode)}</span>
          </div>
          <p style="font-size: 12px; color: var(--text-muted);">Send this to them — the old code is now revoked.</p>
        `,
        copyValue: data.newCode,
        copyLabel: '📋 Copy new code',
      });
      await refreshAdminCodes();
    } catch (e) {
      showToast('Network error: ' + e.message);
    }
  }

  // Revoke a code: lock out a friend's device. Two modes:
  //   strict = device immediately blocked from reading/writing
  //   graceful = device can still read but writes are blocked (useful while transitioning)
  async function adminRevokeCode(code, name) {
    // Two-step: first ask which mode, then confirm
    const mode = await chooseRevokeMode(name);
    if (!mode) return;
    const confirmed = await confirmAction({
      title: `Revoke ${mode === 'strict' ? '(strict)' : '(graceful)'}?`,
      body: mode === 'strict'
        ? `<p><strong>${escapeHtml(name)}</strong>'s device will be locked out immediately. They won't be able to read or modify the library.</p><p>This can't be undone except by rotating to a new code or asking them to sign in again.</p>`
        : `<p><strong>${escapeHtml(name)}</strong>'s device will still be able to read their library, but any saves will be blocked.</p><p>Useful for transitions — gives them a chance to see a "your code is being replaced" banner instead of being locked out cold.</p>`,
      okLabel: mode === 'strict' ? 'Revoke immediately' : 'Revoke gracefully',
      danger: true,
    });
    if (!confirmed) return;

    try {
      const resp = await authedFetch(`/api/admin/codes/${encodeURIComponent(code)}/action`, {
        method: 'POST',
        body: JSON.stringify({ action: 'revoke', mode }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        showToast('Revoke failed: ' + (data.error || 'unknown error'));
        return;
      }
      showToast(`Code for ${name} revoked (${mode})`);
      await refreshAdminCodes();
    } catch (e) {
      showToast('Network error: ' + e.message);
    }
  }

  // Show a small chooser modal: which revoke mode (strict vs graceful)?
  function chooseRevokeMode(name) {
    return new Promise(resolve => {
      const backdrop = document.getElementById('confirmBackdrop');
      const titleEl = document.getElementById('confirmTitle');
      const bodyEl = document.getElementById('confirmBody');
      const okBtn = document.getElementById('confirmOkBtn');
      const cancelBtn = document.getElementById('confirmCancelBtn');
      titleEl.textContent = `Revoke code for ${name}`;
      bodyEl.innerHTML = `
        <p>Pick a revoke mode:</p>
        <div style="display: flex; flex-direction: column; gap: 8px; margin-top: 12px;">
          <button type="button" class="btn btn-ghost" id="revokeStrictChoiceBtn" style="text-align: left;">
            <strong>Strict</strong> — block immediately (read and write)
          </button>
          <button type="button" class="btn btn-ghost" id="revokeGracefulChoiceBtn" style="text-align: left;">
            <strong>Graceful</strong> — block writes only, allow reads
          </button>
        </div>
      `;
      // Hide the standard OK button (we use the inline buttons instead)
      okBtn.style.display = 'none';
      cancelBtn.textContent = 'Cancel';
      const cleanup = () => {
        backdrop.style.display = 'none';
        okBtn.style.display = '';
        okBtn.classList.remove('danger');
        cancelBtn.onclick = null;
        const s = document.getElementById('revokeStrictChoiceBtn');
        const g = document.getElementById('revokeGracefulChoiceBtn');
        if (s) s.onclick = null;
        if (g) g.onclick = null;
      };
      cancelBtn.onclick = () => { cleanup(); resolve(null); };
      document.getElementById('revokeStrictChoiceBtn').onclick = () => { cleanup(); resolve('strict'); };
      document.getElementById('revokeGracefulChoiceBtn').onclick = () => { cleanup(); resolve('graceful'); };
      backdrop.style.display = 'flex';
    });
  }

  // Generic confirmation modal. opts: { title, body (HTML), okLabel, danger }
  // Returns a Promise<boolean>.
  function confirmAction(opts) {
    return new Promise(resolve => {
      const backdrop = document.getElementById('confirmBackdrop');
      const titleEl = document.getElementById('confirmTitle');
      const bodyEl = document.getElementById('confirmBody');
      const okBtn = document.getElementById('confirmOkBtn');
      const cancelBtn = document.getElementById('confirmCancelBtn');
      titleEl.textContent = opts.title || 'Are you sure?';
      bodyEl.innerHTML = opts.body || '';
      okBtn.textContent = opts.okLabel || 'Confirm';
      okBtn.classList.toggle('danger', !!opts.danger);
      okBtn.style.display = '';
      cancelBtn.textContent = opts.cancelLabel || 'Cancel';
      const cleanup = () => {
        backdrop.style.display = 'none';
        okBtn.classList.remove('danger');
        okBtn.onclick = null;
        cancelBtn.onclick = null;
      };
      okBtn.onclick = () => { cleanup(); resolve(true); };
      cancelBtn.onclick = () => { cleanup(); resolve(false); };
      backdrop.style.display = 'flex';
    });
  }

  // Info-only modal with a single "Copy" action. Used after a code is generated/rotated
  // so the admin can grab the new value before the modal closes. Resolves on close.
  function showInfoModal(opts) {
    return new Promise(resolve => {
      const backdrop = document.getElementById('confirmBackdrop');
      const titleEl = document.getElementById('confirmTitle');
      const bodyEl = document.getElementById('confirmBody');
      const okBtn = document.getElementById('confirmOkBtn');
      const cancelBtn = document.getElementById('confirmCancelBtn');
      titleEl.textContent = opts.title || 'Done';
      let bodyHtml = opts.body || '';
      if (opts.copyValue && opts.copyLabel) {
        bodyHtml += `<button type="button" id="infoCopyBtn" class="btn btn-ghost" style="margin-top: 12px;">${escapeHtml(opts.copyLabel)}</button>`;
      }
      bodyEl.innerHTML = bodyHtml;
      okBtn.textContent = 'Close';
      okBtn.classList.remove('danger');
      okBtn.style.display = '';
      cancelBtn.style.display = 'none';
      const cleanup = () => {
        backdrop.style.display = 'none';
        cancelBtn.style.display = '';
        okBtn.onclick = null;
        const copyBtn = document.getElementById('infoCopyBtn');
        if (copyBtn) copyBtn.onclick = null;
      };
      okBtn.onclick = () => { cleanup(); resolve(); };
      const copyBtn = document.getElementById('infoCopyBtn');
      if (copyBtn) {
        copyBtn.onclick = async () => {
          try {
            await navigator.clipboard.writeText(opts.copyValue);
            copyBtn.textContent = '✓ Copied';
            setTimeout(() => { copyBtn.textContent = opts.copyLabel; }, 1500);
          } catch (e) {
            showToast('Copy failed — select and copy manually');
          }
        };
      }
      backdrop.style.display = 'flex';
    });
  }

  // === Wire admin panel buttons ===
  document.getElementById('adminGenBtn').addEventListener('click', adminGenerateCode);
  document.getElementById('adminRefreshBtn').addEventListener('click', refreshAdminCodes);

  // === Custom Achievements Creator ===
  const ACH_EMOJIS = [
    '🏆','🥇','🥈','🥉','🎖️','🏅','⭐','🌟','💫','✨','🔥','⚡','💥','❄️','🌊','🌀',
    '🗡️','⚔️','🛡️','🏹','🔫','💣','🧨','🎯','🎮','🕹️','👾','🤖','👻','💀','☠️','👹',
    '🐉','🦊','🐺','🦅','🐍','🦁','🐻','🐲','🦇','🕷️','🦑','🐙','🐠','🦈','🐋','🦖',
    '💎','💰','🔮','🧿','🪄','⚗️','🔬','🧬','🧪','🌍','🌌','🛸','🚀','⛩️','🏰','🗿',
    '🎭','🎪','🎬','📺','🎵','🎸','🎹','🥁','📖','📓','📜','🗺️','⏳','⏰','🌙','☀️',
    '🌈','🍀','🌸','🌺','🍄','🍕','🍜','🍩','☕','🧊','🩸','💔','❤️','🖤','💜','💙',
  ];

  let selectedAchIcon = '🏆';

  function initEmojiGrid() {
    const grid = document.getElementById('customAchEmojiGrid');
    if (!grid || grid.children.length > 0) return;
    ACH_EMOJIS.forEach(emoji => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = emoji;
      btn.addEventListener('click', () => {
        selectedAchIcon = emoji;
        document.getElementById('customAchIconBtn').textContent = emoji;
        grid.style.display = 'none';
      });
      grid.appendChild(btn);
    });
  }

  document.getElementById('customAchIconBtn').addEventListener('click', () => {
    initEmojiGrid();
    const grid = document.getElementById('customAchEmojiGrid');
    grid.style.display = grid.style.display === 'none' ? 'grid' : 'none';
  });

  function renderCustomAchList() {
    const el = document.getElementById('customAchList');
    if (!el) return;
    const customs = Array.isArray(state.customAchievements) ? state.customAchievements : [];
    if (customs.length === 0) {
      el.innerHTML = '<div style="font-size:12px; color:var(--text-faint); padding:8px;">No custom achievements yet.</div>';
      return;
    }
    el.innerHTML = customs.map((ca, i) => {
      const tier = RARITY_TIERS[ca.rarity || 'silver'] || RARITY_TIERS.silver;
      return `
      <div class="custom-ach-item" style="border-left: 3px solid ${tier.color};">
        <span class="custom-ach-item-icon">${ca.icon}</span>
        <div class="custom-ach-item-info">
          <div class="custom-ach-item-name">${escapeHtml(ca.name)} <span style="font-size:9px; color:${tier.color}; font-family:'JetBrains Mono',monospace;">${tier.label}</span></div>
          <div class="custom-ach-item-desc">${escapeHtml(ca.desc)}</div>
          <div class="custom-ach-item-kw">${ca.keywords.map(k => escapeHtml(k)).join(', ')}</div>
        </div>
        <button class="custom-ach-item-del" data-del-ach="${i}" title="Delete">×</button>
      </div>`;
    }).join('');
    el.querySelectorAll('[data-del-ach]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const idx = parseInt(btn.dataset.delAch, 10);
        if (!confirm('Delete this custom achievement?')) return;
        state.customAchievements.splice(idx, 1);
        await saveState();
        renderCustomAchList();
        showToast('Achievement deleted');
      });
    });
  }

  document.getElementById('customAchAddBtn').addEventListener('click', async () => {
    const name = document.getElementById('customAchName').value.trim();
    const desc = document.getElementById('customAchDesc').value.trim();
    const kwRaw = document.getElementById('customAchKeywords').value.trim();
    if (!name) { showToast('Name is required'); return; }
    if (!kwRaw) { showToast('At least one keyword is required'); return; }
    const keywords = kwRaw.split(',').map(k => k.trim().toLowerCase()).filter(k => k.length > 0);
    if (!Array.isArray(state.customAchievements)) state.customAchievements = [];
    state.customAchievements.push({
      id: 'custom_' + Date.now(),
      icon: selectedAchIcon,
      name,
      desc,
      keywords,
      rarity: document.getElementById('customAchRarity').value || 'silver',
    });
    await saveState();
    // Clear form
    document.getElementById('customAchName').value = '';
    document.getElementById('customAchDesc').value = '';
    document.getElementById('customAchKeywords').value = '';
    selectedAchIcon = '🏆';
    document.getElementById('customAchIconBtn').textContent = '🏆';
    renderCustomAchList();
    showToast('🏆 Achievement created!');
  });

  // Enter key in either input also triggers generate
  document.getElementById('adminGenNote').addEventListener('keypress', e => {
    if (e.key === 'Enter') { e.preventDefault(); adminGenerateCode(); }
  });
  document.getElementById('adminGenPrefix').addEventListener('keypress', e => {
    if (e.key === 'Enter') { e.preventDefault(); adminGenerateCode(); }
  });

  // Delegated handlers for buttons in code rows + generate result
  document.getElementById('settingsPanelAdmin').addEventListener('click', async e => {
    const target = e.target;

    // Copy raw code (per-row + after-generate)
    if (target.matches('[data-admin-copy]') || target.matches('[data-gen-copy-code]')) {
      const code = target.dataset.code;
      try {
        await navigator.clipboard.writeText(code);
        const original = target.textContent;
        target.textContent = '✓ Copied';
        setTimeout(() => { target.textContent = original; }, 1200);
      } catch (err) {
        showToast('Copy failed — select and copy manually');
      }
      return;
    }

    // Copy share URL (per-row + after-generate)
    if (target.matches('[data-admin-copy-url]') || target.matches('[data-gen-copy-url]')) {
      const url = buildShareUrl(target.dataset.code);
      try {
        await navigator.clipboard.writeText(url);
        const original = target.textContent;
        target.textContent = '✓ Copied';
        setTimeout(() => { target.textContent = original; }, 1200);
      } catch (err) {
        showToast('Copy failed');
      }
      return;
    }

    // Reveal full code in cell (toggle)
    if (target.matches('[data-admin-reveal]')) {
      const cell = document.getElementById(target.dataset.target);
      if (!cell) return;
      const revealed = cell.dataset.revealed === 'true';
      if (revealed) {
        cell.textContent = maskCode(cell.dataset.full);
        cell.dataset.revealed = 'false';
        target.textContent = '👁';
        target.title = 'Reveal full code';
      } else {
        cell.textContent = cell.dataset.full;
        cell.dataset.revealed = 'true';
        target.textContent = '🙈';
        target.title = 'Hide code';
      }
      return;
    }

    // Rotate
    if (target.matches('[data-admin-rotate]')) {
      await adminRotateCode(target.dataset.code, target.dataset.name);
      return;
    }

    // Revoke
    if (target.matches('[data-admin-revoke]')) {
      await adminRevokeCode(target.dataset.code, target.dataset.name);
      return;
    }
  });

  // ============================================================
  // /ADMIN PANEL
  // ============================================================

  // ============================================================
  // ANALYTICS PANEL — per-user aggregate stats (Session 4)
  // ============================================================
  // Admin views per-user counts/breakdowns. Server enforces opt-out — users who toggled
  // off in their Account tab are listed but their stats are hidden ("opted out").
  // ============================================================

  let analyticsCache = null;

  // Format a date as a short relative string ("3d ago", "just now").
  function fmtAnalyticsTime(ts) {
    if (!ts) return '—';
    const diff = Date.now() - ts;
    const min = 60 * 1000, hour = 60 * min, day = 24 * hour;
    if (diff < min) return 'just now';
    if (diff < hour) return Math.floor(diff / min) + 'm ago';
    if (diff < day) return Math.floor(diff / hour) + 'h ago';
    if (diff < 7 * day) return Math.floor(diff / day) + 'd ago';
    return new Date(ts).toLocaleDateString();
  }

  async function refreshAnalytics() {
    if (!auth.isAdmin) return;
    const listEl = document.getElementById('analyticsUsersList');
    const summaryEl = document.getElementById('analyticsSummary');
    const summarySection = document.getElementById('analyticsSummarySection');
    const btn = document.getElementById('analyticsRefreshBtn');
    if (listEl) listEl.innerHTML = '<div class="admin-empty">Loading analytics…</div>';
    if (btn) btn.disabled = true;
    try {
      const resp = await authedFetch('/api/admin/analytics', { method: 'GET' });
      if (!resp.ok) {
        listEl.innerHTML = `<div class="admin-empty" style="color: #E89090;">Failed to load (${resp.status})</div>`;
        return;
      }
      const data = await resp.json();
      analyticsCache = data;
      renderAnalytics();
    } catch (e) {
      listEl.innerHTML = `<div class="admin-empty" style="color: #E89090;">Network error: ${escapeHtml(e.message)}</div>`;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function renderAnalytics() {
    const listEl = document.getElementById('analyticsUsersList');
    const summaryEl = document.getElementById('analyticsSummary');
    const summarySection = document.getElementById('analyticsSummarySection');
    if (!analyticsCache || !Array.isArray(analyticsCache.users)) {
      listEl.innerHTML = '<div class="admin-empty">No data yet.</div>';
      return;
    }
    if (analyticsCache.users.length === 0) {
      listEl.innerHTML = '<div class="admin-empty">No users yet.</div>';
      return;
    }

    // Per-user cards
    listEl.innerHTML = analyticsCache.users.map(u => {
      if (u.optedOut) {
        return `
          <div class="analytics-user-card opted-out">
            <div class="analytics-user-header">
              <span class="analytics-user-name">
                ${escapeHtml(u.displayName)}${u.isAdmin ? '<span class="admin-tag">ADMIN</span>' : ''}
              </span>
            </div>
            <div class="opted-out-message">🔒 This user opted out of analytics. Their library stats are hidden.</div>
          </div>
        `;
      }

      // Media type breakdown rows (only show types with count > 0)
      const mtCounts = u.mediaTypeCounts || {};
      const mtRows = [
        { key: 'game',  label: '🎮 Games',  count: mtCounts.game || 0 },
        { key: 'movie', label: '🎬 Movies', count: mtCounts.movie || 0 },
        { key: 'tv',    label: '📺 TV',     count: mtCounts.tv || 0 },
        { key: 'book',  label: '📚 Books',  count: mtCounts.book || 0 },
        { key: 'album', label: '💿 Albums', count: mtCounts.album || 0 },
      ].filter(r => r.count > 0);

      const mtHtml = mtRows.length
        ? mtRows.map(r => `
            <div class="analytics-stat-row">
              <span class="analytics-stat-row-label">${r.label}</span>
              <span class="analytics-stat-row-value">${r.count}</span>
            </div>
          `).join('')
        : '<div class="analytics-stat-row analytics-stat-row-label" style="font-style: italic;">No entries yet</div>';

      // Status breakdown — three buckets (Backlog / In Progress / Completed)
      const statusCounts = u.statusCounts || {};
      const statusHtml = `
        <div class="analytics-stat-row">
          <span class="analytics-stat-row-label">Backlog</span>
          <span class="analytics-stat-row-value">${statusCounts.backlog || 0}</span>
        </div>
        <div class="analytics-stat-row">
          <span class="analytics-stat-row-label">In Progress</span>
          <span class="analytics-stat-row-value">${statusCounts['in-progress'] || 0}</span>
        </div>
        <div class="analytics-stat-row">
          <span class="analytics-stat-row-label">Completed</span>
          <span class="analytics-stat-row-value">${statusCounts.played || 0}</span>
        </div>
      `;

      // Top genres
      const genresHtml = (Array.isArray(u.topGenres) && u.topGenres.length)
        ? u.topGenres.map(g => `
            <div class="analytics-stat-row">
              <span class="analytics-stat-row-label">${escapeHtml(g.name)}</span>
              <span class="analytics-stat-row-value">${g.count}</span>
            </div>
          `).join('')
        : '<div class="analytics-stat-row analytics-stat-row-label" style="font-style: italic;">—</div>';

      const recent = (typeof u.entriesAddedLast30d === 'number') ? u.entriesAddedLast30d : 0;
      const ratingInfo = (u.avgRating !== null && u.avgRating !== undefined)
        ? `Avg rating: <span style="color: var(--gold);">${u.avgRating}</span>/10 (${u.ratedCount} rated)`
        : 'No ratings yet';

      return `
        <div class="analytics-user-card ${u.isAdmin ? 'is-admin-card' : ''}">
          <div class="analytics-user-header">
            <span class="analytics-user-name">
              ${escapeHtml(u.displayName)}${u.isAdmin ? '<span class="admin-tag">ADMIN</span>' : ''}
            </span>
            <span class="analytics-entry-count">${u.entryCount} ${u.entryCount === 1 ? 'entry' : 'entries'}</span>
          </div>
          <div class="analytics-stats-grid">
            <div class="analytics-stat-block">
              <div class="analytics-stat-block-title">Media</div>
              ${mtHtml}
            </div>
            <div class="analytics-stat-block">
              <div class="analytics-stat-block-title">Status</div>
              ${statusHtml}
            </div>
            <div class="analytics-stat-block">
              <div class="analytics-stat-block-title">Top Genres</div>
              ${genresHtml}
            </div>
          </div>
          <div class="analytics-meta-row">
            <span>${ratingInfo}</span>
            <span>+${recent} last 30 days</span>
            <span>Joined ${fmtAnalyticsTime(u.claimedAt)}</span>
            <span>Last seen ${fmtAnalyticsTime(u.lastSeenAt)}</span>
          </div>
        </div>
      `;
    }).join('');

    // Summary section (across all included users)
    const s = analyticsCache.summary || {};
    if (summarySection && summaryEl) {
      const mtb = s.mediaTypeBreakdown || {};
      const mtTotal = (mtb.game || 0) + (mtb.movie || 0) + (mtb.tv || 0) + (mtb.book || 0) + (mtb.album || 0);
      const topGenresText = (Array.isArray(s.topGenres) && s.topGenres.length)
        ? s.topGenres.slice(0, 3).map(g => g.name).join(', ')
        : '—';
      summaryEl.innerHTML = `
        <div class="analytics-summary-stat">
          <div class="analytics-summary-stat-value">${s.totalUsers || 0}</div>
          <div class="analytics-summary-stat-label">Total users</div>
        </div>
        <div class="analytics-summary-stat">
          <div class="analytics-summary-stat-value">${s.activeUsers || 0}</div>
          <div class="analytics-summary-stat-label">Active (≥1 entry)</div>
        </div>
        <div class="analytics-summary-stat">
          <div class="analytics-summary-stat-value">${s.totalEntries || 0}</div>
          <div class="analytics-summary-stat-label">Total entries</div>
        </div>
        <div class="analytics-summary-stat">
          <div class="analytics-summary-stat-value">${s.optedOutCount || 0}</div>
          <div class="analytics-summary-stat-label">Opted out</div>
        </div>
      `;
      summarySection.style.display = 'block';
    }
  }

  // Wire analytics refresh button
  document.getElementById('analyticsRefreshBtn').addEventListener('click', refreshAnalytics);

  // === Admin error log ===
  async function loadErrorLog() {
    const listEl = document.getElementById('errorLogList');
    if (!listEl) return;
    listEl.innerHTML = '<div class="admin-empty">Loading…</div>';
    try {
      const resp = await authedFetch('/api/error-log', { method: 'GET' });
      if (!resp.ok) {
        listEl.innerHTML = `<div class="admin-empty">Could not load (${resp.status})</div>`;
        return;
      }
      const data = await resp.json();
      const errors = Array.isArray(data.errors) ? data.errors : [];
      if (errors.length === 0) {
        listEl.innerHTML = '<div class="admin-empty">No errors logged. 🎉</div>';
        return;
      }
      listEl.innerHTML = errors.map(e => {
        const when = new Date(e.lastAt || e.firstAt || Date.now()).toLocaleString();
        const countTag = (e.count && e.count > 1) ? `<span class="error-log-count">×${e.count}</span>` : '';
        return `
          <div class="error-log-row">
            <div class="error-log-msg">${escapeHtml(e.message || 'Unknown')}${countTag}</div>
            <div class="error-log-meta">${escapeHtml(e.v || '?')} · ${escapeHtml(e.loc || 'no location')} · ${escapeHtml(e.who || '')} · ${when}</div>
          </div>
        `;
      }).join('');
    } catch (err) {
      listEl.innerHTML = '<div class="admin-empty">Failed to load error log</div>';
    }
  }
  const errLogBtn = document.getElementById('errorLogRefreshBtn');
  if (errLogBtn) errLogBtn.addEventListener('click', loadErrorLog);

  // === Analytics opt-out toggle wiring ===
  // When toggled, updates state, persists locally + syncs to cloud immediately so the
  // change applies before the next admin analytics fetch.
  document.getElementById('analyticsOptOutToggle').addEventListener('change', async e => {
    const isOptedOut = e.target.checked;
    state.userPreferences = state.userPreferences || { analyticsOptOut: false };
    state.userPreferences.analyticsOptOut = isOptedOut;
    // Persist to IndexedDB
    try {
      await db.set('user_preferences', JSON.stringify(state.userPreferences));
    } catch (err) {
      console.error('Failed to save user preferences:', err);
    }
    // Visual hint while saving
    const hintEl = document.getElementById('analyticsOptOutHint');
    if (hintEl) {
      hintEl.style.display = 'block';
      hintEl.textContent = isOptedOut
        ? '✓ Opted out. Your stats are now hidden from the admin.'
        : '✓ Opted back in. The admin can see your aggregate stats.';
      setTimeout(() => { if (hintEl) hintEl.style.display = 'none'; }, 3000);
    }
    // Sync to cloud immediately — the opt-out only takes effect server-side
    if (typeof flushSync === 'function') flushSync();
    else if (typeof debouncedSync === 'function') debouncedSync();
  });

  // ============================================================
  // /ANALYTICS PANEL
  // ============================================================
