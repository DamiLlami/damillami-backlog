// Card display: grouping, cards, series entries and season controls.
  // Render a column (backlog OR played) as one or more grouped sections
  // by media type. If type filter is set to something specific, render
  // a single flat list (no grouping).
  function renderGroupedSections(items, columnType) {
    if (items.length === 0) {
      return emptyState(columnType);
    }

    const typeFilter = state.typeFilter || 'all';

    // If a single media type is selected, no need to group
    if (typeFilter !== 'all') {
      const sorted = sortItems(items, columnType);
      const groupKey = `${columnType}:${typeFilter}`;
      return renderGroupSection(sorted, columnType, typeFilter, groupKey, false);
    }

    // Group by media type, keep section ordering: games → movies → tv → books → albums
    const order = ['game', 'movie', 'tv', 'book', 'album'];
    const groups = { game: [], movie: [], tv: [], book: [], album: [] };
    for (const item of items) {
      const mt = item.mediaType || 'game';
      (groups[mt] || groups.game).push(item);
    }
    const sections = [];
    for (const mt of order) {
      if (groups[mt].length === 0) continue;
      const sorted = sortItems(groups[mt], columnType);
      const groupKey = `${columnType}:${mt}`;
      sections.push(renderGroupSection(sorted, columnType, mt, groupKey, true));
    }
    return sections.join('');
  }

  function sortItems(items, columnType) {
    const arr = items.slice();
    const by = state.sortBy || 'added';
    const dir = state.sortDir === 'asc' ? 1 : -1;

    // Comparator helpers. Each returns a value where HIGHER = "later" in descending order.
    const titleOf = g => (g.title || '').toLowerCase();
    const ratingOf = g => (typeof g.rating === 'number' ? g.rating : 0);
    const yearOf = g => (typeof g.year === 'number' ? g.year : 0);
    const addedOf = g => (g.addedAt || 0);
    const completedOf = g => (g.completedAt || 0);

    let cmp;
    switch (by) {
      case 'title':
        // Alphabetical. asc = A→Z. Use localeCompare for proper ordering.
        cmp = (a, b) => titleOf(a).localeCompare(titleOf(b)) * dir;
        break;
      case 'rating':
        // By rating, then title as a tiebreaker.
        cmp = (a, b) => (ratingOf(a) - ratingOf(b)) * dir
          || titleOf(a).localeCompare(titleOf(b));
        break;
      case 'year':
        // By release year, then title.
        cmp = (a, b) => (yearOf(a) - yearOf(b)) * dir
          || titleOf(a).localeCompare(titleOf(b));
        break;
      case 'completed':
        // By completion date. Items with no completion date sink to the bottom.
        cmp = (a, b) => (completedOf(a) - completedOf(b)) * dir
          || (addedOf(a) - addedOf(b)) * dir;
        break;
      case 'added':
      default:
        // By date added.
        cmp = (a, b) => (addedOf(a) - addedOf(b)) * dir;
        break;
    }
    arr.sort(cmp);
    return arr;
  }

  function renderGroupSection(items, columnType, mediaType, groupKey, showHeader) {
    const isCollapsed = collapsedGroups.has(groupKey);
    const total = items.length;
    // itemsPerGroup is the user's chosen base count (configurable in Settings).
    // 0 means "unlimited" — render everything.
    const baseCount = state.itemsPerGroup || 0;
    // Per-group override: how many should this specific group show?
    // Defaults to baseCount. Each "Show more" click bumps it up by baseCount.
    const overrideCount = groupShowCount.get(groupKey);
    const showCount = overrideCount !== undefined ? overrideCount : baseCount;
    // If baseCount is 0 (unlimited) OR the count meets/exceeds total, show all
    const showAll = baseCount === 0 || showCount >= total;
    const visible = showAll ? total : showCount;
    const slice = items.slice(0, visible);

    let header = '';
    if (showHeader) {
      const icon = mediaTypeIcon(mediaType);
      const label = ({ game: 'Games', movie: 'Movies', tv: 'TV Shows', book: 'Books', album: 'Albums' })[mediaType] || 'Items';
      header = `
        <div class="group-header" data-group-action="toggle-collapse" data-group="${groupKey}">
          <div class="group-title"><span class="group-icon">${icon}</span>${label}</div>
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="group-count">${total} ${total === 1 ? 'item' : 'items'}</span>
            <span class="group-toggle">▾</span>
          </div>
        </div>
      `;
    }

    const cardsHtml = renderItemsWithSeriesSubgroups(slice, groupKey);

    // Pagination footer: "Show N more" or "Show less" buttons.
    // Two scenarios:
    //   1. There are more items beyond the current visible count → show "Show N more" + maybe "Show all"
    //   2. The user has expanded past the base → show "Show less" to collapse back
    let showMore = '';
    if (!isCollapsed && baseCount > 0 && total > baseCount) {
      if (!showAll) {
        const remaining = total - visible;
        const nextChunk = Math.min(baseCount, remaining);
        const moreLabel = nextChunk === remaining
          ? `Show last ${remaining} ↓`
          : `Show ${nextChunk} more ↓`;
        const allLabel = remaining > nextChunk ? ` <span class="show-more-divider">·</span> <span class="show-all-link" data-group-action="show-all" data-group="${groupKey}">Show all ${total}</span>` : '';
        showMore = `
          <div class="show-more-row">
            <button class="show-more-btn" data-group-action="show-more" data-group="${groupKey}">${moreLabel}</button>
            ${allLabel}
          </div>
        `;
      } else if (overrideCount !== undefined) {
        // User expanded past the base count — give them a way to collapse back
        showMore = `
          <div class="show-more-row">
            <button class="show-more-btn" data-group-action="show-less" data-group="${groupKey}">Show less ↑</button>
          </div>
        `;
      }
    }

    return `
      <div class="group-section${isCollapsed ? ' collapsed' : ''}">
        ${header}
        <div class="card-list">
          ${cardsHtml}
        </div>
        ${showMore}
      </div>
    `;
  }

  // Render a list of items, grouping consecutive items that share a series under a sub-header.
  // Items with no series, or items whose series only appears once in the slice, render flat.
  function renderItemsWithSeriesSubgroups(items, parentGroupKey) {
    // Multi-entry series cards now physically merge entries inside one card.
    // No visual sub-grouping needed at this level.
    return items.map(renderCard).join('');
  }

  function handleGroupAction(e) {
    const action = e.currentTarget.dataset.groupAction;
    const groupKey = e.currentTarget.dataset.group;
    if (action === 'toggle-collapse') {
      if (collapsedGroups.has(groupKey)) collapsedGroups.delete(groupKey);
      else collapsedGroups.add(groupKey);
    } else if (action === 'show-more') {
      // Bump the group's visible count by one chunk of itemsPerGroup
      const baseCount = state.itemsPerGroup || 20;
      const current = groupShowCount.get(groupKey) || baseCount;
      groupShowCount.set(groupKey, current + baseCount);
    } else if (action === 'show-all') {
      // Use Infinity so render math always shows everything regardless of total
      groupShowCount.set(groupKey, Infinity);
    } else if (action === 'show-less') {
      // Collapse back to the base count by clearing the override
      groupShowCount.delete(groupKey);
    }
    render();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // Format a timestamp as MM/DD/YYYY for display
  function formatDateMMDDYYYY(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return `${(d.getMonth() + 1).toString().padStart(2, '0')}/${d.getDate().toString().padStart(2, '0')}/${d.getFullYear()}`;
  }

  // Parse a YYYY-MM-DD value (from a <input type="date">) into a local-noon timestamp
  function parseLocalDate(value) {
    if (!value) return null;
    const [y, m, d] = value.split('-').map(n => parseInt(n));
    return new Date(y, m - 1, d, 12, 0, 0).getTime();
  }

  // User's preferred platforms (for highlighting)
  const USER_PLATFORMS = ['PC', 'Xbox'];

  function renderCard(g) {
    // Series card (multi-entry — games or movies grouped under one franchise)
    // gets its own dedicated renderer; everything below is for single-entry cards
    if (isSeriesCard(g)) {
      return renderSeriesCard(g);
    }

    const status = normalizeStatus(g.status);
    const isPlayed = status === 'played';
    const isInProgress = status === 'in-progress';
    const isBacklog = status === 'backlog';
    const mediaType = g.mediaType || 'game';

    // Lazy backfill: if this is a TV show with totalSeasons but no seasons array,
    // generate one. Don't save here — it'll save on the next interaction.
    if (mediaType === 'tv' && g.totalSeasons && !Array.isArray(g.seasons)) {
      ensureSeasonsArray(g);
    }
    const notes = g.notes
      ? `<div class="card-notes">${escapeHtml(g.notes)}</div>`
      : '';

    // Segmented control: three pips showing all three statuses, active one highlighted.
    // Click any pip to jump the card to that status. Replaces the old binary check button.
    // Uses media-type-aware labels for the "completed" state (Played/Watched/Read/etc.).
    const playedLabel = completedLabel(mediaType);
    const ipLabel = inProgressLabel(mediaType);
    const statusSegment = `
      <div class="status-segment" data-card-id="${g.id}" role="group" aria-label="Status">
        <button type="button" class="seg-pip ${isBacklog ? 'active' : ''}"
                data-action="set-status" data-id="${g.id}" data-status="backlog"
                title="Move to Backlog" aria-pressed="${isBacklog}">Backlog</button>
        <button type="button" class="seg-pip seg-pip-mid ${isInProgress ? 'active' : ''}"
                data-action="set-status" data-id="${g.id}" data-status="in-progress"
                title="Mark as ${ipLabel}" aria-pressed="${isInProgress}">${ipLabel}</button>
        <button type="button" class="seg-pip ${isPlayed ? 'active' : ''}"
                data-action="set-status" data-id="${g.id}" data-status="played"
                title="Mark as ${playedLabel}" aria-pressed="${isPlayed}">${isPlayed ? '✓ ' : ''}${playedLabel}</button>
      </div>
    `;

    // Status badge (the visible pill in the card meta row)
    const rawStatus = (g.status || 'backlog').toLowerCase();
    let statusBadge;
    if (rawStatus === 'on-hold') {
      statusBadge = '<span class="status-badge on-hold">⏸ On Hold</span>';
    } else if (rawStatus === 'dropped') {
      statusBadge = '<span class="status-badge dropped">✗ Dropped</span>';
    } else if (rawStatus === 'waiting') {
      statusBadge = '<span class="status-badge waiting">⏳ Waiting</span>';
    } else {
      statusBadge = isPlayed
        ? `<span class="status-badge played"><span class="check">✓</span>${playedLabel}</span>`
        : isInProgress
          ? `<span class="status-badge in-progress">${ipLabel}</span>`
          : `<span class="status-badge backlog">Backlog</span>`;
    }
    const classifyingClass = g.classifying ? ' classifying' : '';

    // Media type badge (game/movie/tv)
    const mediaIcon = mediaTypeIcon(mediaType);
    const mediaBadge = `<span class="media-badge ${mediaType}">${mediaIcon} ${mediaTypeLabel(mediaType)}</span>`;

    const yearHtml = g.year ? `<span class="meta-text">${g.year}</span>` : '';

    // Unreleased / upcoming indicator
    let upcomingBadge = '';
    const today = new Date(); today.setHours(0,0,0,0);
    const isUnreleased = g.releaseDate
      ? new Date(g.releaseDate) > today
      : (typeof g.year === 'number' && g.year > today.getFullYear());
    if (isUnreleased) {
      if (g.releaseDate) {
        const rel = new Date(g.releaseDate);
        const daysUntil = Math.ceil((rel - today) / 86400000);
        const dateStr = rel.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
        upcomingBadge = daysUntil <= 30
          ? `<span class="upcoming-badge pulse">🔮 ${daysUntil}d</span>`
          : `<span class="upcoming-badge">🔮 ${dateStr}</span>`;
      } else {
        upcomingBadge = `<span class="upcoming-badge">🔮 ${g.year}</span>`;
      }
    }

    // (Backlog items never go stale — no dead-item badge.)
    const deadBadge = '';

    // Stalled detection — in-progress items not updated in 14+ days
    let stalledBadge = '';
    if (normalizeStatus(g.status) === 'in-progress') {
      const lastTouch = g.updatedAt || g.startedAt || g.addedAt || 0;
      const daysSinceTouch = Math.floor((Date.now() - lastTouch) / 86400000);
      if (daysSinceTouch >= 14) {
        stalledBadge = `<span class="stalled-badge" title="Not updated in ${daysSinceTouch} days">⚠️ ${daysSinceTouch}d stalled</span>`;
      }
    }

    // Backlog age — show how long items have been waiting
    let backlogAgeBadge = '';
    if (normalizeStatus(g.status) === 'backlog' && g.addedAt && !isUnreleased) {
      const daysWaiting = Math.floor((Date.now() - g.addedAt) / 86400000);
      if (daysWaiting >= 30) {
        const label = daysWaiting >= 365 ? Math.floor(daysWaiting/365) + 'y' : Math.floor(daysWaiting/30) + 'mo';
        backlogAgeBadge = `<span class="backlog-age-badge" title="In backlog for ${daysWaiting} days">⏳ ${label}</span>`;
      }
    }

    // Series completion percentage
    let seriesCompBadge = '';
    if (Array.isArray(g.entries) && g.entries.length > 0) {
      const totalEntries = g.entries.length;
      const completedEntries = g.entries.filter(e => normalizeStatus(e.status) === 'played').length;
      const pct = Math.round((completedEntries / totalEntries) * 100);
      const color = pct === 100 ? 'var(--sage)' : pct > 50 ? 'var(--copper)' : 'var(--text-faint)';
      seriesCompBadge = `<span class="series-comp-badge" style="color:${color}" title="${completedEntries} of ${totalEntries} completed">${completedEntries}/${totalEntries} (${pct}%)</span>`;
    }

    // Platforms (games only)
    const platformsHtml = (mediaType === 'game' && g.platforms && g.platforms.length)
      ? `<span class="platform-list">${g.platforms.map(p =>
          `<span class="platform-pill${USER_PLATFORMS.includes(p) ? ' match' : ''}">${escapeHtml(p)}</span>`
        ).join('')}</span>`
      : '';

    // RT score (movies — fresh ≥60%, rotten <60%)
    let rtHtml = '';
    if (mediaType === 'movie' && typeof g.rtScore === 'number') {
      const fresh = g.rtScore >= 60;
      const icon = fresh ? '🍅' : '🤢';
      rtHtml = `<span class="rt-score ${fresh ? 'fresh' : 'rotten'}" title="Rotten Tomatoes Score"><span class="rt-score-icon">${icon}</span>${g.rtScore}%</span>`;
    }

    // IMDb rating (TV — RT not available, or movies as supplement)
    let imdbHtml = '';
    if (typeof g.imdbRating === 'number' && (mediaType === 'tv' || (mediaType === 'movie' && !rtHtml))) {
      imdbHtml = `<span class="imdb-rating" title="IMDb Rating"><span class="imdb-rating-label">IMDb</span>${g.imdbRating.toFixed(1)}</span>`;
    }

    // Seasons row (TV only) — always present, content varies by data state
    let seasonsHtml = '';
    let seasonsRow = '';
    if (mediaType === 'tv') {
      const progress = seasonProgress(g);
      if (progress.total > 0 && Array.isArray(g.seasons) && g.seasons.length) {
        seasonsHtml = `<span class="meta-text">${progress.watched}/${progress.total} seasons</span>`;

        // One row per season — each row: [toggle pill] [date if watched] [rating pills if watched]
        const open = g.seasons.find(s => s.number === g._openSeason);
        const watching = g.seasons.filter(s => s.inProgress).length;
        if (watching) seasonsHtml += `<span class="meta-text">${watching} watching</span>`;
        const seasonRows = g.seasons.map(s => renderSeasonPill(g, s)).join('');
        const seasonPanel = open ? renderSeasonRow(g, open) : '';
        const progressBadge = `<span class="seasons-progress">${progress.watched}<span class="progress-max">/${progress.total}</span></span>`;
        const addBtn = `<button type="button" class="season-add-btn" data-action="add-season" data-id="${g.id}" title="Add a season">+ Add season</button>`;

        seasonsRow = `
          <div class="seasons-row">
            <div style="display:flex; align-items:center; justify-content:space-between; width:100%; margin-bottom:6px;">
              <span class="seasons-label">Seasons</span>
              ${progressBadge}
            </div>
            <div class="season-grid">${seasonRows}</div>
            ${seasonPanel}
            <div style="margin-top:6px;">${addBtn}</div>
          </div>
        `;
      } else if (g.totalSeasons) {
        // Have totalSeasons but no seasons array yet — meta text + show pills (lazy backfill should have run)
        seasonsHtml = `<span class="meta-text">${g.totalSeasons} season${g.totalSeasons === 1 ? '' : 's'}</span>`;
      } else {
        // No season data at all — show prompt to set count manually
        seasonsRow = `
          <div class="seasons-row">
            <span class="seasons-label">Seasons</span>
            <button type="button" class="season-set-btn" data-action="set-season-count" data-id="${g.id}" title="How many seasons does this show have?">+ Set season count</button>
          </div>
        `;
      }
    }

    // Tracks row (albums only) — collapsible track listing with heart toggles
    let tracksRow = '';
    if (mediaType === 'album' && Array.isArray(g.tracks) && g.tracks.length > 0) {
      const isExpanded = !!g._tracksExpanded;
      const heartedCount = g.tracks.filter(t => t.hearted).length;
      const summary = `${g.tracks.length} track${g.tracks.length === 1 ? '' : 's'}${heartedCount > 0 ? ` · ${heartedCount} ♥` : ''}`;
      const toggleLabel = isExpanded ? '▾ Hide tracks' : `▸ Show ${g.tracks.length} tracks`;
      const trackList = isExpanded
        ? `<div class="track-list">${g.tracks.map(t => renderTrackRow(g, t)).join('')}</div>`
        : '';
      tracksRow = `
        <div class="tracks-row">
          <div style="display:flex; align-items:center; justify-content:space-between; width:100%; margin-bottom:6px;">
            <button type="button" class="tracks-toggle" data-action="toggle-tracks" data-id="${g.id}">${toggleLabel}</button>
            <span class="meta-text">${summary}</span>
          </div>
          ${trackList}
        </div>
      `;
    }

    // Inline 1-10 rating bar (your personal rating, played items only)
    let inlineRating = '';
    if (isPlayed) {
      const currentRating = g.rating || 0;
      const pills = [];
      for (let i = 1; i <= 10; i++) {
        let cls = 'inline-rating-pill';
        if (i <= currentRating) cls += (i === currentRating) ? ' peak' : ' filled';
        pills.push(`<button type="button" class="${cls}" data-action="rate" data-id="${g.id}" data-val="${i}" title="Rate ${i}/10">${i}</button>`);
      }
      const display = currentRating
        ? `<span class="inline-rating-display">${currentRating}<span class="max">/10</span></span>`
        : `<span class="inline-rating-display" style="color:var(--text-faint);font-weight:400;">unrated</span>`;
      const clearBtn = currentRating
        ? `<button type="button" class="inline-rating-clear" data-action="rate" data-id="${g.id}" data-val="0" title="Clear rating">Clear</button>`
        : '';
      inlineRating = `
        <div class="inline-rating">
          <span class="inline-rating-label">My Rating</span>
          <div class="inline-rating-pills">${pills.join('')}</div>
          ${clearBtn}
          ${display}
        </div>
      `;
    }

    // Title clickable if there's anything to show in details (summary, RT, IMDb, etc.)
    const hasDetails = !!(g.summary || g.rtScore || g.imdbRating || g.year);
    const titleClass = hasDetails ? 'card-title clickable' : 'card-title';
    const titleAttrs = hasDetails ? `data-action="details" data-id="${g.id}" title="Click for details"` : '';

    // Build meta row in a sensible order
    const metaParts = [statusBadge, mediaBadge, `<span class="genre-tag">${genreLabel(g.genre)}</span>`];
    // Author for books (prominent, identity-level info)
    if (mediaType === 'book' && g.author) {
      metaParts.push(`<span class="byline-tag">by ${escapeHtml(g.author)}</span>`);
    }
    // Artist for albums (same prominence as author)
    if (mediaType === 'album' && g.artist) {
      metaParts.push(`<span class="byline-tag">by ${escapeHtml(g.artist)}</span>`);
    }
    // Album type badge (only if non-default)
    if (mediaType === 'album' && g.albumType && g.albumType !== 'album') {
      metaParts.push(`<span class="album-type-tag">${escapeHtml(g.albumType.toUpperCase())}</span>`);
    }
    if (yearHtml) metaParts.push(yearHtml);
    if (upcomingBadge) metaParts.push(upcomingBadge);
    if (deadBadge) metaParts.push(deadBadge);
    if (stalledBadge) metaParts.push(stalledBadge);
    if (backlogAgeBadge) metaParts.push(backlogAgeBadge);
    if (seriesCompBadge) metaParts.push(seriesCompBadge);
    if (seasonsHtml) metaParts.push(seasonsHtml);
    if (rtHtml) metaParts.push(rtHtml);
    if (imdbHtml) metaParts.push(imdbHtml);
    if (platformsHtml) metaParts.push(platformsHtml);
    // Page count for books
    if (mediaType === 'book' && typeof g.pageCount === 'number') {
      metaParts.push(`<span class="meta-text">${g.pageCount} pages</span>`);
    }
    // Track count for albums (only when no track list is shown)
    if (mediaType === 'album' && typeof g.trackCount === 'number' && !Array.isArray(g.tracks)) {
      metaParts.push(`<span class="meta-text">${g.trackCount} tracks</span>`);
    }
    // Source badge — shows where this card's metadata came from (OMDb, IGDB, Jikan, etc.)
    // Helps compare source quality when adding the same title from different providers.
    if (g.sourceLabel && state.showSourceBadges !== false) {
      metaParts.push(`<span class="source-badge" title="Metadata source">via ${escapeHtml(g.sourceLabel)}</span>`);
    }
    // Tag badges — user's custom tags (cozy, replayable, etc.)
    if (Array.isArray(g.tags) && g.tags.length) {
      g.tags.forEach(t => metaParts.push(`<span class="card-tag">${escapeHtml(t)}</span>`));
    }
    // Progress indicator for in-progress items
    if (normalizeStatus(g.status) === 'in-progress') {
      let prog = '';
      if (mediaType === 'tv' && g.currentSeason) {
        prog = `S${g.currentSeason}${g.currentEpisode ? 'E' + g.currentEpisode : ''}`;
        if (g.totalSeasons) prog += ` of ${g.totalSeasons}`;
      } else if (mediaType === 'book' && g.currentPage) {
        prog = `p.${g.currentPage}`;
        if (g.pageCount) prog += ` / ${g.pageCount}`;
      } else if (mediaType === 'game' && g.hoursPlayed) {
        prog = `${g.hoursPlayed}h`;
      }
      if (prog) metaParts.push(`<span class="meta-text" style="color:var(--copper)">📊 ${prog}</span>`);
    }

    // Completion date (played items only — but NOT TV shows, since per-season dates handle that)
    let completionDateHtml = '';
    if (isPlayed && mediaType !== 'tv') {
      const editingDate = g._editingDate; // transient flag
      if (editingDate) {
        const dateStr = g.completedAt ? new Date(g.completedAt).toISOString().slice(0, 10) : '';
        completionDateHtml = `
          <input
            type="date"
            class="completion-date-input"
            data-id="${g.id}"
            value="${dateStr}"
            autofocus
          />
        `;
      } else if (g.completedAt) {
        completionDateHtml = `
          <button class="completion-date" data-action="edit-date" data-id="${g.id}" title="Edit completion date">
            <span class="cal-icon">📅</span>${formatDateMMDDYYYY(g.completedAt)}
          </button>
        `;
      } else {
        completionDateHtml = `
          <button class="completion-date empty" data-action="edit-date" data-id="${g.id}" title="Set completion date">
            <span class="cal-icon">📅</span>Set date
          </button>
        `;
      }
      metaParts.push(completionDateHtml);
    }

    // Sync issue indicator
    let syncDotHtml = '';
    if (g.syncIssue && !g.classifying) {
      const isError = g.syncIssue === 'error';
      const tooltipTitle = isError ? 'Connection error' : 'Could not find metadata';
      const errorDetail = g.syncError ? `<p style="color:var(--crimson);font-size:11px;font-family:'JetBrains Mono',monospace;">${escapeHtml(g.syncError)}</p>` : '';
      const sourceName = sourceFor(mediaType);
      const sourceLabel = { igdb: 'IGDB', rawg: 'RAWG.io', omdb: 'OMDb', claude: 'Claude API' }[sourceName] || 'configured source';
      syncDotHtml = `
        <div class="sync-dot" data-action="sync-info" data-id="${g.id}" title="Metadata sync issue — click for details"></div>
        <div class="sync-tooltip" data-tooltip-for="${g.id}">
          <strong>${tooltipTitle}</strong>
          ${errorDetail}
          <p>${sourceLabel} returned no useful data for this title. Common causes:</p>
          <ul>
            <li>Title spelled differently than the database lists it</li>
            <li>Title is too new or too obscure for the source</li>
            <li>Source credentials need configuration (Settings)</li>
          </ul>
          <p>You can retry with a different spelling, switch source, or fill in details manually.</p>
          <div class="sync-tooltip-actions">
            <button data-action="retry-sync" data-id="${g.id}">↻ Retry</button>
            <button data-action="edit" data-id="${g.id}">✎ Fill in</button>
          </div>
        </div>
      `;
    }

    // Cover art thumbnail
    let thumbHtml = '';
    if (g.coverUrl) {
      thumbHtml = `
        <div class="card-thumb">
          <img src="${escapeHtml(g.coverUrl)}" alt="" loading="lazy" onerror="this.parentElement.innerHTML='<div class=\\'card-thumb-placeholder\\'>${mediaIcon}</div>';"/>
        </div>
      `;
    } else {
      thumbHtml = `
        <div class="card-thumb">
          <div class="card-thumb-placeholder">${mediaIcon}</div>
        </div>
      `;
    }

    return `
      <article class="card ${g.status}${classifyingClass}${getMergeCardClasses(g)}${getBulkCardClasses(g)}" data-card-id="${g.id}">
        <div class="merge-checkbox"></div>
        ${syncDotHtml}
        <div class="card-top">
          ${thumbHtml}
          <div class="card-content">
            <div class="${titleClass}" ${titleAttrs}>${escapeHtml(g.title)}</div>
            <div class="card-meta">
              ${metaParts.join('')}
            </div>
          </div>
          <div class="card-actions">
            ${isBacklog ? `
              <button class="icon-btn up-next-toggle${g.upNext ? ' active' : ''}"
                      data-action="toggle-up-next"
                      data-id="${g.id}"
                      data-media-type="${mediaType}"
                      title="${g.upNext ? 'Remove from Up Next' : 'Flag as Up Next'}">
                ⬆
              </button>
            ` : ''}
            ${(isBacklog || isInProgress) ? `
              <button class="icon-btn dnf-btn"
                      data-action="mark-dnf"
                      data-id="${g.id}"
                      title="Did Not Finish — move to DNF list">
                💀
              </button>
            ` : ''}
            ${mediaType === 'tv' ? `
              <button class="complete-toggle${g.completed ? ' active' : ''}"
                      data-action="toggle-complete"
                      data-id="${g.id}"
                      title="${g.completed ? 'Series complete — click to unmark' : 'Mark show as complete'}">
                ${g.completed ? '<span class="check-mark">✓</span>Completed' : 'Completed'}
              </button>
            ` : ''}
            ${(mediaType === 'game' || mediaType === 'movie') ? `
              <button class="series-card-toggle${g.series ? ' active' : ''}"
                      data-action="toggle-series-tag"
                      data-id="${g.id}"
                      title="${g.series ? 'Tagged as part of \"' + escapeHtml(g.series) + '\" — click to manage' : 'Mark as part of a series'}">
                <span class="series-toggle-icon">⛓</span>${g.series ? escapeHtml(g.series) : 'Series'}
              </button>
            ` : ''}
            <button class="icon-btn" data-action="edit" data-id="${g.id}" title="Edit">✎</button>
            <button class="icon-btn danger" data-action="delete" data-id="${g.id}" title="Remove">✕</button>
          </div>
        </div>
        ${statusSegment}
        ${notes}
        ${seasonsRow}
        ${tracksRow}
        ${inlineRating}
      </article>
    `;
  }

  // Render a multi-entry series card (games or movies under a franchise)
  function renderSeriesCard(g) {
    const mediaType = g.mediaType || 'game';
    const mediaIcon = mediaTypeIcon(mediaType);
    const progress = seriesProgress(g);
    const parentStatus = normalizeStatus(g.status);
    const isParentPlayed = parentStatus === 'played';
    const isParentInProgress = parentStatus === 'in-progress';
    const playedLabel = completedLabel(mediaType);
    const ipLabel = inProgressLabel(mediaType);
    const statusBadge = isParentPlayed
      ? `<span class="status-badge played"><span class="check">✓</span>${playedLabel}</span>`
      : isParentInProgress
        ? `<span class="status-badge in-progress">${ipLabel}</span>`
        : `<span class="status-badge backlog">Backlog</span>`;
    const mediaBadge = `<span class="media-badge ${mediaType}">${mediaIcon} ${mediaTypeLabel(mediaType)}</span>`;
    // Progress badge: shows played/total with the in-progress count as a hint when there's mid-state
    const progressText = progress.inProgress > 0
      ? `${progress.played}/${progress.total} done · ${progress.inProgress} active`
      : `${progress.played}/${progress.total} ${playedLabel.toLowerCase()}`;
    const seriesBadge = `<span class="series-badge"><span class="series-icon">⛓</span>Series · ${progressText}</span>`;

    // Cover (use parent's selected cover, computed by recomputeSeriesAggregate)
    let thumbHtml;
    if (g.coverUrl) {
      thumbHtml = `
        <div class="card-thumb">
          <img src="${escapeHtml(g.coverUrl)}" alt="" loading="lazy" onerror="this.parentElement.innerHTML='<div class=\\'card-thumb-placeholder\\'>${mediaIcon}</div>';"/>
        </div>
      `;
    } else {
      thumbHtml = `<div class="card-thumb"><div class="card-thumb-placeholder">${mediaIcon}</div></div>`;
    }

    const isExpanded = !!g._expanded;
    const expandToggle = `
      <button class="series-card-expand" data-action="toggle-series-expand" data-id="${g.id}" title="${isExpanded ? 'Collapse' : 'Expand'} series">
        ${isExpanded ? '▾' : '▸'}
      </button>
    `;

    const entriesHtml = isExpanded
      ? `<div class="series-entries">${g.entries.map(e => renderSeriesEntry(g, e)).join('')}</div>`
      : '';

    return `
      <article class="card series-card ${g.status}${getMergeCardClasses(g)}${getBulkCardClasses(g)}" data-card-id="${g.id}">
        <div class="merge-checkbox"></div>
        <div class="card-top">
          ${thumbHtml}
          <div class="card-content">
            <div class="card-title series-title" data-action="toggle-series-expand" data-id="${g.id}" title="Click to ${isExpanded ? 'collapse' : 'expand'}">
              ${escapeHtml(g.title)}
            </div>
            <div class="card-meta">
              ${statusBadge}
              ${mediaBadge}
              ${seriesBadge}
            </div>
          </div>
          <div class="card-actions">
            ${expandToggle}
            <button class="icon-btn" data-action="edit" data-id="${g.id}" title="Edit series">✎</button>
            <button class="icon-btn danger" data-action="delete-series" data-id="${g.id}" title="Remove series">✕</button>
          </div>
        </div>
        ${entriesHtml}
      </article>
    `;
  }

  // Render one entry inside a series card
  function renderSeriesEntry(parent, e) {
    const status = normalizeStatus(e.status);
    const isPlayed = status === 'played';
    const isInProgress = status === 'in-progress';
    const isBacklog = status === 'backlog';
    const mediaType = parent.mediaType || 'game';
    const playedVerb = completedVerb(mediaType);
    const playedLabel = completedLabel(mediaType);
    const ipLabel = inProgressLabel(mediaType);

    // Mini cover
    let miniThumb;
    if (e.coverUrl) {
      miniThumb = `<div class="entry-thumb"><img src="${escapeHtml(e.coverUrl)}" alt="" loading="lazy"/></div>`;
    } else {
      miniThumb = `<div class="entry-thumb"><div class="card-thumb-placeholder" style="font-size:18px;">${mediaTypeIcon(mediaType)}</div></div>`;
    }

    // Year chip
    const yearChip = e.year ? `<span class="entry-year">${e.year}</span>` : '';

    // Platforms (games only) — show as small inline chips
    let platformChips = '';
    if (mediaType === 'game' && Array.isArray(e.platforms) && e.platforms.length) {
      platformChips = e.platforms.slice(0, 4).map(p =>
        `<span class="entry-platform">${escapeHtml(p)}</span>`
      ).join('');
    }

    // RT or IMDb chip
    let scoreChip = '';
    if (mediaType === 'movie' && typeof e.rtScore === 'number') {
      const fresh = e.rtScore >= 60;
      scoreChip = `<span class="entry-score ${fresh ? 'rt-fresh' : 'rt-rotten'}">${fresh ? '🍅' : '🤢'} ${e.rtScore}%</span>`;
    } else if (typeof e.imdbRating === 'number') {
      scoreChip = `<span class="entry-score imdb">IMDb ${e.imdbRating.toFixed(1)}</span>`;
    }

    // Three-way status segment for the entry. Compact variant — single-letter abbreviations
    // when there's no space; full labels on wider screens (CSS handles this).
    const statusBtn = `
      <div class="status-segment status-segment-compact" role="group" aria-label="Status">
        <button type="button" class="seg-pip ${isBacklog ? 'active' : ''}"
                data-action="entry-set-status" data-id="${parent.id}" data-entry="${e.entryId}" data-status="backlog"
                title="Move to Backlog" aria-pressed="${isBacklog}">Backlog</button>
        <button type="button" class="seg-pip seg-pip-mid ${isInProgress ? 'active' : ''}"
                data-action="entry-set-status" data-id="${parent.id}" data-entry="${e.entryId}" data-status="in-progress"
                title="${ipLabel}" aria-pressed="${isInProgress}">${ipLabel}</button>
        <button type="button" class="seg-pip ${isPlayed ? 'active' : ''}"
                data-action="entry-set-status" data-id="${parent.id}" data-entry="${e.entryId}" data-status="played"
                title="${playedLabel}" aria-pressed="${isPlayed}">${isPlayed ? '✓ ' : ''}${playedLabel}</button>
      </div>
    `;

    // Per-entry rating (only when played) — compact 1-10 pills
    let entryRating = '';
    if (isPlayed) {
      const cur = e.rating || 0;
      const pills = [];
      for (let i = 1; i <= 10; i++) {
        let cls = 'season-rating-pill';
        if (i <= cur) cls += (i === cur) ? ' peak' : ' filled';
        pills.push(`<button type="button" class="${cls}" data-action="entry-rate" data-id="${parent.id}" data-entry="${e.entryId}" data-val="${i}" title="Rate ${i}/10">${i}</button>`);
      }
      const display = cur
        ? `<span class="season-rating-display">${cur}<span class="max">/10</span></span>`
        : `<span class="season-rating-empty">unrated</span>`;
      entryRating = `
        <div class="entry-rating-row">
          <span class="season-rating-label">My rating</span>
          ${pills.join('')}
          ${display}
        </div>
      `;
    }

    // Per-entry completion date (only when played)
    let entryDate = '';
    if (isPlayed) {
      if (parent._editingEntryDate === e.entryId) {
        const dateStr = e.completedAt ? new Date(e.completedAt).toISOString().slice(0, 10) : '';
        entryDate = `<input type="date" class="entry-date-input" data-id="${parent.id}" data-entry="${e.entryId}" value="${dateStr}" autofocus />`;
      } else if (e.completedAt) {
        entryDate = `<button class="entry-date" data-action="entry-edit-date" data-id="${parent.id}" data-entry="${e.entryId}" title="Edit completion date">📅 ${formatDateMMDDYYYY(e.completedAt)}</button>`;
      } else {
        entryDate = `<button class="entry-date empty" data-action="entry-edit-date" data-id="${parent.id}" data-entry="${e.entryId}" title="Set completion date">📅 set date</button>`;
      }
    }

    return `
      <div class="series-entry${isPlayed ? ' played' : ''}">
        ${miniThumb}
        <div class="entry-body">
          <div class="entry-title-row">
            <span class="entry-title">${escapeHtml(e.title)}</span>
            ${yearChip}
            ${scoreChip}
            <button class="icon-btn entry-icon-btn danger" data-action="entry-delete" data-id="${parent.id}" data-entry="${e.entryId}" title="Remove this entry">✕</button>
          </div>
          ${platformChips ? `<div class="entry-platforms">${platformChips}</div>` : ''}
          <div class="entry-controls">
            ${statusBtn}
            ${entryDate}
          </div>
          ${entryRating}
        </div>
      </div>
    `;
  }

  function genreLabel(g) {
    return ({
      // Game genres
      RPG: 'RPG',
      Indie: 'Indie',
      Shooter: 'Shooter',
      Puzzle: 'Puzzle',
      Strategy: 'Strategy',
      Coop: 'Co-op',
      // Movie/TV genres mostly speak for themselves
      'Sci-Fi': 'Sci-Fi',
      Other: 'Other'
    })[g] || g;
  }

  function emptyState(which) {
    return `
      <div class="empty-state">
        <em>${which === 'backlog' ? 'Nothing queued.' : 'Nothing logged yet.'}</em>
        ${which === 'backlog'
          ? 'Add a game above, or load some suggestions.'
          : 'Mark a backlog game as played to add it here.'}
      </div>
    `;
  }

  // Render a single series-entry row inside a parent card
  // Render a single season row: toggle pill + (date + rating, if watched)
  function renderSeasonPill(g, s) {
    const state = s.watched ? 'watched' : s.inProgress ? 'watching' : 'not started';
    const cls = (s.watched ? ' watched' : s.inProgress ? ' watching' : '') + (g._openSeason === s.number ? ' open' : '');
    return `<button type="button" class="season-pill${cls}" data-action="select-season" data-id="${g.id}"
      data-season="${s.number}" aria-expanded="${g._openSeason === s.number}"
      aria-label="Season ${s.number}, ${state}">S${s.number}</button>`;
  }

  // Panel for the selected season: pick its state, then date and rating once watched
  function renderSeasonRow(g, s) {
    const current = s.watched ? 'watched' : s.inProgress ? 'watching' : 'none';
    const choices = [['none', 'Not started'], ['watching', 'Watching'], ['watched', 'Watched']].map(([v, label]) =>
      `<button type="button" class="season-choice ${v}" data-action="season-state" data-id="${g.id}"
        data-season="${s.number}" data-state="${v}" aria-pressed="${current === v}">${label}</button>`).join('');
    const picker = `<span class="season-panel-title">Season ${s.number}</span><div class="season-choices">${choices}</div>`;

    if (!s.watched) {
      return `<div class="season-panel">${picker}</div>`;
    }

    // Date control (inline button or input field if editing)
    let dateControl;
    if (g._editingSeasonDate === s.number) {
      const dateStr = s.completedAt ? new Date(s.completedAt).toISOString().slice(0, 10) : '';
      dateControl = `
        <input type="date"
               class="season-row-date-input"
               data-id="${g.id}"
               data-season="${s.number}"
               value="${dateStr}"
               autofocus />
      `;
    } else if (s.completedAt) {
      dateControl = `
        <button type="button" class="season-row-date"
                data-action="edit-season-date"
                data-id="${g.id}"
                data-season="${s.number}"
                title="Edit watch date for S${s.number}">📅 ${formatDateMMDDYYYY(s.completedAt)}</button>
      `;
    } else {
      dateControl = `
        <button type="button" class="season-row-date empty"
                data-action="edit-season-date"
                data-id="${g.id}"
                data-season="${s.number}"
                title="Set watch date for S${s.number}">📅 set date</button>
      `;
    }

    // Per-season rating (1-10 mini pills)
    const currentRating = s.rating || 0;
    const ratingPills = [];
    for (let i = 1; i <= 10; i++) {
      let cls = 'season-rating-pill';
      if (i <= currentRating) cls += (i === currentRating) ? ' peak' : ' filled';
      ratingPills.push(`<button type="button" class="${cls}" data-action="rate-season" data-id="${g.id}" data-season="${s.number}" data-val="${i}" title="Rate S${s.number}: ${i}/10">${i}</button>`);
    }
    const ratingDisplay = currentRating
      ? `<span class="season-rating-display">${currentRating}<span class="max">/10</span></span>`
      : '';
    const ratingControl = `
      <span class="season-row-rating">
        <span class="season-rating-label">Rate</span>
        ${ratingPills.join('')}
        ${ratingDisplay}
      </span>
    `;

    return `
      <div class="season-panel">
        ${picker}
        ${dateControl}
        ${ratingControl}
      </div>
    `;
  }

  // Format track duration in milliseconds → "M:SS"
  function formatDuration(ms) {
    if (typeof ms !== 'number' || ms <= 0) return '';
    const totalSec = Math.round(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

