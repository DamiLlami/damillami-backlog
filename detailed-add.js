// Detailed Add form. Loaded before the main script in index.html.
  // ============================================================
  // DETAILED ADD — pre-fill all card fields before saving
  // ============================================================
  // Reuses existing pieces: getAllGenres() for genre options, showPicker() for
  // candidate search, refetchFromUrl() for URL parsing/fetching. The state lives
  // in a transient object that's reset every time the modal opens.
  // ============================================================
  const detailedAddState = {
    mediaType: 'game',
    status: 'backlog',
    metadata: null, // populated when picker/URL fetch succeeds
  };

  function openDetailedAdd() {
    // Reset transient state
    detailedAddState.mediaType = 'game';
    detailedAddState.status = 'backlog';
    detailedAddState.metadata = null;

    // Reset UI
    document.getElementById('detailedAddTitle').value = '';
    document.getElementById('detailedAddUrl').value = '';
    document.getElementById('detailedAddYear').value = '';
    document.getElementById('detailedAddRating').value = '0';
    document.getElementById('detailedAddRatingValue').textContent = '—';
    document.getElementById('detailedAddNotes').value = '';
    document.getElementById('detailedAddError').style.display = 'none';
    document.getElementById('detailedAddMetaBadge').style.display = 'none';

    // Reset type pills and status pips
    document.querySelectorAll('#detailedAddBackdrop .detailed-type-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.daType === 'game');
    });
    document.querySelectorAll('#detailedAddBackdrop [data-da-status]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.daStatus === 'backlog');
    });

    populateDetailedAddGenres('game');
    document.getElementById('detailedAddBackdrop').style.display = 'flex';
    setTimeout(() => {
      try { document.getElementById('detailedAddTitle').focus(); } catch (e) {}
    }, 100);
  }

  function closeDetailedAdd() {
    document.getElementById('detailedAddBackdrop').style.display = 'none';
  }

  function populateDetailedAddGenres(mediaType) {
    const sel = document.getElementById('detailedAddGenre');
    const genres = getAllGenres(mediaType);
    sel.innerHTML = '<option value="">(auto-classify after save)</option>' +
      genres.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(genreLabel(g))}</option>`).join('');
  }

  function selectDetailedAddType(type) {
    if (!['game', 'movie', 'tv', 'book', 'album'].includes(type)) return;
    detailedAddState.mediaType = type;
    document.querySelectorAll('#detailedAddBackdrop .detailed-type-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.daType === type);
    });
    populateDetailedAddGenres(type);
    // Reset metadata if type changes — fetched metadata is type-specific
    detailedAddState.metadata = null;
    document.getElementById('detailedAddMetaBadge').style.display = 'none';
  }

  function selectDetailedAddStatus(status) {
    if (!['backlog', 'in-progress', 'played'].includes(status)) return;
    detailedAddState.status = status;
    document.querySelectorAll('#detailedAddBackdrop [data-da-status]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.daStatus === status);
    });
  }

  function showDetailedAddMetaBadge(source, title) {
    const el = document.getElementById('detailedAddMetaBadge');
    el.style.display = 'flex';
    el.innerHTML = `✓ Metadata loaded from <strong style="color: var(--gold); margin-left: 4px;">${escapeHtml(source)}</strong> for <em style="color: var(--text); margin-left: 4px;">${escapeHtml(title)}</em>`;
  }

  // Search by title using existing picker flow, populate form with chosen candidate
  async function detailedAddSearchAndPick() {
    const title = document.getElementById('detailedAddTitle').value.trim();
    if (!title) {
      document.getElementById('detailedAddError').textContent = 'Enter a title first, then click search.';
      document.getElementById('detailedAddError').style.display = 'block';
      return;
    }
    // Hide the Detailed Add modal while the picker is open. Two reasons:
    //   1. Both modals share .modal-backdrop with z-index 200. Detailed Add is later
    //      in DOM order so it stacks on top of picker, hiding it. Hiding Detailed Add
    //      lets the picker show through cleanly.
    //   2. Visually cleaner — one modal at a time, no stacked backdrop blur.
    // We restore Detailed Add when the picker resolves (success OR cancel).
    const detailedBackdrop = document.getElementById('detailedAddBackdrop');
    detailedBackdrop.style.display = 'none';

    let picked;
    try {
      // First fetch candidates the same way addTitle does, so the picker has results to show
      const candidates = await fetchCandidates(title, detailedAddState.mediaType);
      if (candidates === null) {
        // Source doesn't support candidate listing (none/claude). Restore + show error.
        detailedBackdrop.style.display = 'flex';
        document.getElementById('detailedAddError').textContent =
          `The current source for ${mediaTypeLabel(detailedAddState.mediaType)} doesn't support search. Use the URL paste or fill fields manually.`;
        document.getElementById('detailedAddError').style.display = 'block';
        return;
      }
      picked = await showPicker(title, detailedAddState.mediaType, candidates);
    } catch (e) {
      detailedBackdrop.style.display = 'flex';
      document.getElementById('detailedAddError').textContent = 'Picker failed: ' + (e.message || 'unknown error');
      document.getElementById('detailedAddError').style.display = 'block';
      return;
    }

    // Always restore the Detailed Add modal — user is mid-flow, returning them to the
    // main screen would be a bug. They may have entered other fields they don't want
    // to lose.
    detailedBackdrop.style.display = 'flex';

    // Handle picker return values: 'cancel' (string), 'manual' (string), or candidate (object)
    if (picked === 'cancel' || picked === null || picked === undefined) {
      // User canceled — no fields populated, just return to Detailed Add with whatever
      // they had before. No error shown; canceling is a normal action.
      return;
    }
    if (picked === 'manual') {
      // User clicked "Add manually" in the picker — we don't have metadata, but they
      // can still fill the fields by hand. Same return-to-form behavior.
      return;
    }
    if (typeof picked !== 'object') {
      // Defensive: anything else is unexpected. Don't try to populate from a non-object.
      return;
    }

    // === Populate fields from the picked candidate ===
    // Some candidates have minimal metadata (just title + source id). For richer
    // metadata (cover, summary, platforms, etc.), the existing flow uses
    // fetchByCandidateId. We replicate that here so the saved card is fully populated.
    let fullInfo = picked;
    if (typeof fetchByCandidateId === 'function' && picked._source && picked._id) {
      try {
        const enriched = await fetchByCandidateId(picked, detailedAddState.mediaType);
        if (enriched && typeof enriched === 'object') {
          // Merge enriched metadata over the basic candidate fields
          fullInfo = { ...picked, ...enriched };
        }
      } catch (e) {
        // If enrichment fails, fall back to whatever the candidate had
        console.warn('Detailed Add: metadata enrichment failed', e);
      }
    }

    detailedAddState.metadata = fullInfo;
    if (fullInfo.title) document.getElementById('detailedAddTitle').value = fullInfo.title;
    if (fullInfo.year) document.getElementById('detailedAddYear').value = String(fullInfo.year);
    if (fullInfo.genre) {
      const sel = document.getElementById('detailedAddGenre');
      // If the genre isn't already in the dropdown, leave it on auto
      if (Array.from(sel.options).some(o => o.value === fullInfo.genre)) {
        sel.value = fullInfo.genre;
      }
    }
    showDetailedAddMetaBadge(fullInfo._source || picked._source || 'picker', fullInfo.title || title);
  }

  // Fetch metadata from a pasted URL using refetchFromUrl
  async function detailedAddFetchUrl() {
    const url = document.getElementById('detailedAddUrl').value.trim();
    if (!url) {
      document.getElementById('detailedAddError').textContent = 'Paste a URL first.';
      document.getElementById('detailedAddError').style.display = 'block';
      return;
    }
    const btn = document.getElementById('detailedAddFetchUrlBtn');
    btn.disabled = true;
    btn.textContent = 'Fetching…';
    document.getElementById('detailedAddError').style.display = 'none';
    try {
      // Build a stub game object so we can reuse refetchFromUrl. The fetcher only needs
      // mediaType + a title (for fallback display); we discard the rest.
      const titleHint = document.getElementById('detailedAddTitle').value.trim() || 'Untitled';
      const stub = { mediaType: detailedAddState.mediaType, title: titleHint };
      const result = await refetchFromUrl(stub, url);
      if (!result.ok) {
        document.getElementById('detailedAddError').textContent = result.error;
        document.getElementById('detailedAddError').style.display = 'block';
        return;
      }
      // refetchFromUrl mutates the stub with title/year/genre/etc. — read those back
      detailedAddState.metadata = { ...stub };
      if (stub.title) document.getElementById('detailedAddTitle').value = stub.title;
      if (stub.year) document.getElementById('detailedAddYear').value = String(stub.year);
      if (stub.genre) {
        const sel = document.getElementById('detailedAddGenre');
        if (Array.from(sel.options).some(o => o.value === stub.genre)) {
          sel.value = stub.genre;
        }
      }
      // Determine source from URL for the badge
      const parsed = parseSourceUrl(url);
      const sourceLabel = parsed ? parsed.source.toUpperCase() : 'URL';
      showDetailedAddMetaBadge(sourceLabel, stub.title || titleHint);
    } catch (e) {
      document.getElementById('detailedAddError').textContent = 'Fetch failed: ' + (e.message || 'unknown error');
      document.getElementById('detailedAddError').style.display = 'block';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Fetch';
    }
  }

  // Save: build the card object and push it to state.games
  async function detailedAddSave() {
    const title = document.getElementById('detailedAddTitle').value.trim();
    if (!title) {
      document.getElementById('detailedAddError').textContent = 'Title is required.';
      document.getElementById('detailedAddError').style.display = 'block';
      return;
    }
    const errEl = document.getElementById('detailedAddError');
    errEl.style.display = 'none';
    const saveBtn = document.getElementById('detailedAddSaveBtn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';

    try {
      const yearVal = document.getElementById('detailedAddYear').value.trim();
      const year = yearVal ? parseInt(yearVal, 10) : null;
      const ratingVal = parseInt(document.getElementById('detailedAddRating').value, 10);
      const rating = isNaN(ratingVal) || ratingVal === 0 ? 0 : ratingVal;
      const notes = document.getElementById('detailedAddNotes').value.trim();
      const genre = document.getElementById('detailedAddGenre').value;
      const status = detailedAddState.status;
      const mediaType = detailedAddState.mediaType;
      const meta = detailedAddState.metadata || {};

      // Build the new card. Merge in any extra metadata fields the picker/URL fetcher
      // populated (coverUrl, summary, platforms, etc.) without re-fetching.
      const newCard = {
        id: 'g_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        title,
        mediaType,
        status,
        genre: genre || (meta.genre || 'Other'),
        year: year || (typeof meta.year === 'number' ? meta.year : null),
        rating,
        notes,
        addedAt: Date.now(),
        coverUrl: meta.coverUrl,
        summary: meta.summary,
        platforms: meta.platforms,
        author: meta.author,
        pageCount: meta.pageCount,
        artist: meta.artist,
        tracks: meta.tracks,
        totalSeasons: meta.totalSeasons,
        imdbRating: meta.imdbRating,
        rtScore: meta.rtScore,
      };
      // Add timestamps appropriate to status
      if (status === 'played') newCard.completedAt = Date.now();
      else if (status === 'in-progress') newCard.startedAt = Date.now();
      // Strip undefined fields for a cleaner object
      Object.keys(newCard).forEach(k => { if (newCard[k] === undefined) delete newCard[k]; });

      // Insert at top of list (newest first)
      state.games.unshift(newCard);

      // If no genre was set AND no metadata was fetched, fire classifier async (background)
      if (!genre && !meta.genre && state.metadataSource !== 'none') {
        // Don't await — classify in the background so save feels instant
        classifyGame(title, mediaType).then(classified => {
          const card = state.games.find(g => g.id === newCard.id);
          if (card && classified && classified.genre) {
            card.genre = classified.genre;
            if (!card.year && classified.year) card.year = classified.year;
            saveState();
            render();
          }
        }).catch(() => {});
      }

      await saveState();
      render();
      closeDetailedAdd();
      showToast(`Added "${title}"`);
    } catch (e) {
      errEl.textContent = 'Save failed: ' + (e.message || 'unknown');
      errEl.style.display = 'block';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save card';
    }
  }

  // === Wire the Detailed Add UI ===
  document.getElementById('detailedAddBtn').addEventListener('click', openDetailedAdd);
  document.getElementById('detailedAddCloseBtn').addEventListener('click', closeDetailedAdd);
  document.getElementById('detailedAddCancelBtn').addEventListener('click', closeDetailedAdd);
  document.getElementById('detailedAddBackdrop').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeDetailedAdd();
  });
  document.querySelectorAll('#detailedAddBackdrop .detailed-type-btn').forEach(btn => {
    btn.addEventListener('click', () => selectDetailedAddType(btn.dataset.daType));
  });
  document.querySelectorAll('#detailedAddBackdrop [data-da-status]').forEach(btn => {
    btn.addEventListener('click', () => selectDetailedAddStatus(btn.dataset.daStatus));
  });
  document.getElementById('detailedAddSearchBtn').addEventListener('click', detailedAddSearchAndPick);
  document.getElementById('detailedAddFetchUrlBtn').addEventListener('click', detailedAddFetchUrl);
  document.getElementById('detailedAddSaveBtn').addEventListener('click', detailedAddSave);
  // Rating slider — show the value next to the label
  document.getElementById('detailedAddRating').addEventListener('input', e => {
    const v = parseInt(e.target.value, 10);
    document.getElementById('detailedAddRatingValue').textContent = v === 0 ? '—' : `${v}/10`;
  });
  document.getElementById('detailedAddRatingClear').addEventListener('click', () => {
    document.getElementById('detailedAddRating').value = '0';
    document.getElementById('detailedAddRatingValue').textContent = '—';
  });
  // Enter in title saves (convenience)
  document.getElementById('detailedAddTitle').addEventListener('keypress', e => {
    if (e.key === 'Enter') { e.preventDefault(); detailedAddSave(); }
  });
  // ============================================================
  // /DETAILED ADD
  // ============================================================
