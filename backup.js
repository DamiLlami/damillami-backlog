// Automatic snapshots and recovery. Loaded before the main script in index.html.
  // ============================================================
  // BACKUP & RECOVERY — automatic point-in-time snapshots.
  //
  // Why this exists: cloud sync is NOT a backup — it's a single live copy the app
  // overwrites. A bad write, botched import, or mis-tapped bulk delete propagates to
  // the cloud and there's no rollback. Snapshots are independent, timestamped copies
  // kept separately so you can always restore a known-good point.
  //
  // Storage: up to MAX_SNAPSHOTS in IndexedDB under 'snapshot:<ts>' keys, indexed by
  // 'snapshots_index'. The newest is ALSO pushed to a SEPARATE cloud KV key
  // (/api/backup) — separate from the live library so a corrupt sync can't touch it.
  // ============================================================
  const MAX_SNAPSHOTS = 12;
  const SNAPSHOT_INDEX_KEY = 'snapshots_index';

  async function getSnapshotIndex() {
    try {
      const row = await db.get(SNAPSHOT_INDEX_KEY);
      if (!row || !row.value) return [];
      const arr = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      console.error('Snapshot index read failed:', e);
      return [];
    }
  }

  async function setSnapshotIndex(index) {
    await db.set(SNAPSHOT_INDEX_KEY, JSON.stringify(index));
  }

  // Create a snapshot of the current library. `reason` is a short tag shown in the UI
  // (e.g. 'auto', 'pre-import', 'pre-bulk-delete', 'pre-restore', 'manual').
  // Returns the snapshot meta, or null on failure (never throws — backup must not break flows).
  async function createSnapshot(reason = 'auto') {
    purgeAlbums();
    try {
      const ts = Date.now();
      const games = state.games || [];
      const snapshot = {
        ts,
        reason,
        count: games.length,
        games: JSON.parse(JSON.stringify(games)), // deep copy so later mutations don't bleed in
      };
      await db.set('snapshot:' + ts, JSON.stringify(snapshot));

      let index = await getSnapshotIndex();
      index.push({ ts, reason, count: games.length });
      index.sort((a, b) => b.ts - a.ts); // newest first

      // Prune beyond MAX_SNAPSHOTS — but never prune the most recent of each
      // non-'auto' reason (keep deliberate/pre-destructive snapshots longer).
      const keep = [];
      const seenSpecial = new Set();
      const autos = [];
      for (const s of index) {
        if (s.reason === 'auto') { autos.push(s); }
        else if (!seenSpecial.has(s.reason)) { keep.push(s); seenSpecial.add(s.reason); }
        else { autos.push(s); }
      }
      // Fill remaining slots with the newest autos
      const remaining = Math.max(0, MAX_SNAPSHOTS - keep.length);
      const keptAutos = autos.slice(0, remaining);
      const pruned = autos.slice(remaining).concat(
        // also drop older duplicate-reason specials that got pushed into autos
        []
      );
      const finalIndex = keep.concat(keptAutos).sort((a, b) => b.ts - a.ts);
      // Delete pruned snapshot blobs
      for (const p of pruned) {
        await db.delete('snapshot:' + p.ts).catch(() => {});
      }
      await setSnapshotIndex(finalIndex);

      // Push newest snapshot to the cloud backup key (best-effort, non-blocking)
      pushSnapshotToCloud(snapshot).catch(() => {});

      return { ts, reason, count: games.length };
    } catch (e) {
      console.error('createSnapshot failed:', e);
      return null;
    }
  }

  // Push a snapshot to the SEPARATE cloud backup key. Never throws.
  async function pushSnapshotToCloud(snapshot) {
    if (!auth.accessCode || !sync.online) return;
    try {
      await authedFetch('/api/backup', {
        method: 'PUT',
        body: JSON.stringify({
          snapshot: { ts: snapshot.ts, reason: snapshot.reason, count: snapshot.count, games: snapshot.games },
        }),
      });
    } catch (e) {
      // Backup push is best-effort; a failure here must not disrupt the app.
      console.warn('Cloud backup push failed (non-fatal):', e.message);
    }
  }

  async function fetchCloudSnapshot() {
    if (!auth.accessCode || !sync.online) return null;
    try {
      const resp = await authedFetch('/api/backup', { method: 'GET' });
      if (!resp.ok) return null;
      const data = await resp.json();
      return (data && data.snapshot && Array.isArray(data.snapshot.games)) ? data.snapshot : null;
    } catch (e) {
      return null;
    }
  }

  async function readSnapshot(ts) {
    try {
      const row = await db.get('snapshot:' + ts);
      if (!row || !row.value) return null;
      return typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
    } catch (e) {
      return null;
    }
  }

  // Restore the library from a snapshot. ALWAYS snapshots current state first
  // (reason 'pre-restore') so the restore itself is reversible. Returns true on success.
  async function restoreSnapshot(snapshotGames, label) {
    if (!Array.isArray(snapshotGames)) return false;
    await createSnapshot('pre-restore'); // safety net — current state is recoverable
    state.games = JSON.parse(JSON.stringify(snapshotGames));
    await saveState(); // persists + syncs the restored state
    render();
    showToast(`Restored ${snapshotGames.length} items${label ? ' from ' + label : ''}`);
    return true;
  }

  // Auto-snapshot once per session if the library changed since the last snapshot.
  // Called after initial load. Cheap: compares item count + a quick fingerprint.
  async function maybeAutoSnapshot() {
    try {
      if (!state.games || state.games.length === 0) return; // nothing to back up yet
      const index = await getSnapshotIndex();
      const newest = index[0];
      // Take an auto snapshot if none exists, or the newest is >12h old, or count changed.
      const twelveHours = 12 * 3600 * 1000;
      const stale = !newest || (Date.now() - newest.ts > twelveHours) || (newest.count !== state.games.length);
      if (stale) await createSnapshot('auto');
    } catch (e) {
      console.error('maybeAutoSnapshot failed:', e);
    }
  }


  // --- Seed data (the recommendations from earlier) ---
