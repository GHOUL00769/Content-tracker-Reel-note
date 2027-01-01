'use strict';

/**
 * ReelDB — IndexedDB storage engine with schema migration, automatic
 * localStorage fallback, safe try/catch error reporting, strict JSON
 * backup validation, and optional demo data loader.
 */
window.ReelDB = (() => {
  const DB_NAME = 'reelnote_db';
  const DB_VERSION = 2; // v1: items + meta, v2: dismissed store + secondary indexes
  const STORE_ITEMS = 'items';
  const STORE_DISMISSED = 'dismissed';
  const STORE_META = 'meta';

  const LS_ITEMS_KEY = 'reelnote_ls_items_v2';
  const LS_DISMISSED_KEY = 'reelnote_ls_dismissed_v2';
  const LS_SETTINGS_KEY = 'reelnote_ls_settings_v2';

  const VALID_TYPES = ['anime', 'movie', 'series', 'youtube'];
  const VALID_STATUSES = ['watchlist', 'watching', 'watched', 'dropped'];

  const DEFAULT_SETTINGS = {
    theme: 'dark',
    loadThumbnails: true
  };

  let dbInstance = null;
  let useFallback = false;
  let initPromise = null;

  function safeHttpUrl(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
      return '';
    } catch (e) {
      return '';
    }
  }

  function extractYouTubeId(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const url = new URL(trimmed);
      const host = url.hostname.replace(/^www\./, '').toLowerCase();
      let candidate = '';
      if (host === 'youtu.be') {
        candidate = url.pathname.split('/').filter(Boolean)[0] || '';
      } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
        if (url.pathname === '/watch') {
          candidate = url.searchParams.get('v') || '';
        } else if (url.pathname.startsWith('/shorts/') || url.pathname.startsWith('/embed/') || url.pathname.startsWith('/live/')) {
          candidate = url.pathname.split('/')[2] || '';
        }
      }
      return /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : '';
    } catch (e) {
      return '';
    }
  }

  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'rn_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
  }

  function sanitizeInt(val, fallback, min, max) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    const rounded = Math.round(n);
    return Math.min(max, Math.max(min, rounded));
  }

  function normalizeItem(raw) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 180) : '';
    if (!title) return null;

    const type = VALID_TYPES.includes(raw.type) ? raw.type : 'movie';
    const status = VALID_STATUSES.includes(raw.status) ? raw.status : 'watchlist';

    let genres = [];
    if (Array.isArray(raw.genres)) {
      genres = raw.genres
        .map((g) => (typeof g === 'string' ? g.trim().slice(0, 32) : ''))
        .filter(Boolean);
    } else if (typeof raw.genres === 'string') {
      genres = raw.genres
        .split(',')
        .map((g) => g.trim().slice(0, 32))
        .filter(Boolean);
    }
    // Deduplicate case-insensitively, cap at 10 tags
    const seen = new Set();
    genres = genres.filter((g) => {
      const k = g.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 10);

    const rawRating = raw.rating === null || raw.rating === '' || raw.rating === undefined ? 0 : Number(raw.rating);
    const rating = Number.isFinite(rawRating) && rawRating > 0
      ? sanitizeInt(rawRating, 0, 1, 10)
      : 0;

    const progIn = raw.progress && typeof raw.progress === 'object' ? raw.progress : {};
    const current = sanitizeInt(progIn.current, 0, 0, 100000);
    const total = sanitizeInt(progIn.total, type === 'movie' ? 1 : 0, 0, 100000);
    const season = sanitizeInt(progIn.season, type === 'series' ? 1 : 0, 0, 200);
    const timestamp = typeof progIn.timestamp === 'string' ? progIn.timestamp.trim().slice(0, 32) : '';
    const duration = typeof progIn.duration === 'string' ? progIn.duration.trim().slice(0, 32) : '';

    const url = safeHttpUrl(raw.url || '');
    let thumbnailUrl = safeHttpUrl(raw.thumbnailUrl || '');
    if (!thumbnailUrl && type === 'youtube' && url) {
      const ytId = extractYouTubeId(url);
      if (ytId) {
        thumbnailUrl = `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`;
      }
    }

    const now = Date.now();
    const dateAdded = Number.isFinite(Number(raw.dateAdded)) && Number(raw.dateAdded) > 0
      ? Number(raw.dateAdded)
      : now;
    const dateUpdated = Number.isFinite(Number(raw.dateUpdated)) && Number(raw.dateUpdated) > 0
      ? Number(raw.dateUpdated)
      : dateAdded;

    return {
      id: (typeof raw.id === 'string' && raw.id.trim()) ? raw.id.trim().slice(0, 80) : generateId(),
      title,
      type,
      status,
      genres,
      rating,
      progress: {
        current,
        total,
        season,
        timestamp,
        duration
      },
      url,
      notes: typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 2000) : '',
      thumbnailUrl,
      dateAdded,
      dateUpdated,
      isFavorite: Boolean(raw.isFavorite),
      rewatchCount: sanitizeInt(raw.rewatchCount, 0, 0, 999)
    };
  }

  function lsRead(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function lsWrite(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      throw new Error('Local storage quota exceeded or blocked.');
    }
  }

  function openIndexedDB() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window) || !window.indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('IndexedDB open timed out'));
        }
      }, 3000);

      let request;
      try {
        request = window.indexedDB.open(DB_NAME, DB_VERSION);
      } catch (err) {
        clearTimeout(timer);
        reject(err);
        return;
      }

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        const oldVersion = event.oldVersion || 0;

        if (oldVersion < 1) {
          if (!db.objectStoreNames.contains(STORE_ITEMS)) {
            const itemsStore = db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
            itemsStore.createIndex('by_status', 'status', { unique: false });
            itemsStore.createIndex('by_type', 'type', { unique: false });
            itemsStore.createIndex('by_updated', 'dateUpdated', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_META)) {
            db.createObjectStore(STORE_META, { keyPath: 'key' });
          }
        }

        if (oldVersion < 2) {
          if (!db.objectStoreNames.contains(STORE_DISMISSED)) {
            db.createObjectStore(STORE_DISMISSED, { keyPath: 'id' });
          }
          if (event.target.transaction && db.objectStoreNames.contains(STORE_ITEMS)) {
            const itemsStore = event.target.transaction.objectStore(STORE_ITEMS);
            if (!itemsStore.indexNames.contains('by_status')) {
              itemsStore.createIndex('by_status', 'status', { unique: false });
            }
            if (!itemsStore.indexNames.contains('by_type')) {
              itemsStore.createIndex('by_type', 'type', { unique: false });
            }
            if (!itemsStore.indexNames.contains('by_updated')) {
              itemsStore.createIndex('by_updated', 'dateUpdated', { unique: false });
            }
          }
        }
      };

      request.onsuccess = (event) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const db = event.target.result;
        db.onversionchange = () => {
          try { db.close(); } catch (e) {}
          dbInstance = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(request.error || new Error('IndexedDB open failed'));
      };

      request.onblocked = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error('IndexedDB open blocked'));
      };
    });
  }

  function init() {
    if (initPromise) return initPromise;
    initPromise = openIndexedDB()
      .then((db) => {
        dbInstance = db;
        useFallback = false;
        return { engine: 'IndexedDB', fallback: false };
      })
      .catch(() => {
        dbInstance = null;
        useFallback = true;
        return { engine: 'localStorage', fallback: true };
      });
    return initPromise;
  }

  function getEngineInfo() {
    return {
      engine: useFallback ? 'localStorage' : 'IndexedDB',
      fallback: useFallback
    };
  }

  function txPromise(storeNames, mode, executor) {
    return new Promise((resolve, reject) => {
      try {
        const tx = dbInstance.transaction(storeNames, mode);
        let result;
        const req = executor(tx);
        if (req) {
          req.onsuccess = () => { result = req.result; };
          req.onerror = () => reject(req.error || new Error('Storage request failed'));
        }
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || new Error('Storage transaction failed'));
        tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
      } catch (err) {
        reject(err);
      }
    });
  }

  async function getAllItems() {
    await init();
    if (!useFallback && dbInstance) {
      try {
        const raw = await txPromise([STORE_ITEMS], 'readonly', (tx) =>
          tx.objectStore(STORE_ITEMS).getAll()
        );
        return (Array.isArray(raw) ? raw : []).map(normalizeItem).filter(Boolean);
      } catch (err) {
        useFallback = true;
      }
    }
    const raw = lsRead(LS_ITEMS_KEY, []);
    return (Array.isArray(raw) ? raw : []).map(normalizeItem).filter(Boolean);
  }

  async function putItem(rawItem) {
    await init();
    const item = normalizeItem(rawItem);
    if (!item) throw new Error('Item must include a valid title.');

    if (!useFallback && dbInstance) {
      try {
        await txPromise([STORE_ITEMS], 'readwrite', (tx) =>
          tx.objectStore(STORE_ITEMS).put(item)
        );
        return item;
      } catch (err) {
        useFallback = true;
      }
    }
    const list = lsRead(LS_ITEMS_KEY, []);
    const arr = Array.isArray(list) ? list : [];
    const idx = arr.findIndex((x) => x && x.id === item.id);
    if (idx >= 0) {
      arr[idx] = item;
    } else {
      arr.push(item);
    }
    lsWrite(LS_ITEMS_KEY, arr);
    return item;
  }

  async function bulkPutItems(rawItems) {
    await init();
    const clean = (Array.isArray(rawItems) ? rawItems : []).map(normalizeItem).filter(Boolean);
    if (!useFallback && dbInstance) {
      try {
        await txPromise([STORE_ITEMS], 'readwrite', (tx) => {
          const store = tx.objectStore(STORE_ITEMS);
          for (let i = 0; i < clean.length; i += 1) {
            store.put(clean[i]);
          }
          return null;
        });
        return clean;
      } catch (err) {
        useFallback = true;
      }
    }
    const existing = lsRead(LS_ITEMS_KEY, []);
    const map = new Map();
    if (Array.isArray(existing)) {
      for (let i = 0; i < existing.length; i += 1) {
        if (existing[i] && existing[i].id) map.set(existing[i].id, existing[i]);
      }
    }
    for (let i = 0; i < clean.length; i += 1) {
      map.set(clean[i].id, clean[i]);
    }
    lsWrite(LS_ITEMS_KEY, Array.from(map.values()));
    return clean;
  }

  async function deleteItem(id) {
    await init();
    if (!useFallback && dbInstance) {
      try {
        await txPromise([STORE_ITEMS], 'readwrite', (tx) =>
          tx.objectStore(STORE_ITEMS).delete(id)
        );
        return;
      } catch (err) {
        useFallback = true;
      }
    }
    const list = lsRead(LS_ITEMS_KEY, []);
    const filtered = (Array.isArray(list) ? list : []).filter((x) => x && x.id !== id);
    lsWrite(LS_ITEMS_KEY, filtered);
  }

  async function clearItems() {
    await init();
    if (!useFallback && dbInstance) {
      try {
        await txPromise([STORE_ITEMS], 'readwrite', (tx) =>
          tx.objectStore(STORE_ITEMS).clear()
        );
        return;
      } catch (err) {
        useFallback = true;
      }
    }
    lsWrite(LS_ITEMS_KEY, []);
  }

  async function getDismissedIds() {
    await init();
    if (!useFallback && dbInstance) {
      try {
        const rows = await txPromise([STORE_DISMISSED], 'readonly', (tx) =>
          tx.objectStore(STORE_DISMISSED).getAll()
        );
        return new Set(
          (Array.isArray(rows) ? rows : [])
            .map((r) => (r && typeof r.id === 'string' ? r.id : ''))
            .filter(Boolean)
        );
      } catch (err) {
        useFallback = true;
      }
    }
    const arr = lsRead(LS_DISMISSED_KEY, []);
    return new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []);
  }

  async function addDismissedId(id) {
    await init();
    if (typeof id !== 'string' || !id.trim()) return;
    const cleanId = id.trim();
    if (!useFallback && dbInstance) {
      try {
        await txPromise([STORE_DISMISSED], 'readwrite', (tx) =>
          tx.objectStore(STORE_DISMISSED).put({ id: cleanId, dismissedAt: Date.now() })
        );
        return;
      } catch (err) {
        useFallback = true;
      }
    }
    const arr = lsRead(LS_DISMISSED_KEY, []);
    const set = new Set(Array.isArray(arr) ? arr : []);
    set.add(cleanId);
    lsWrite(LS_DISMISSED_KEY, Array.from(set));
  }

  async function bulkSetDismissedIds(ids, replace) {
    await init();
    const cleanIds = Array.from(new Set(
      (Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim())
    ));
    if (!useFallback && dbInstance) {
      try {
        await txPromise([STORE_DISMISSED], 'readwrite', (tx) => {
          const store = tx.objectStore(STORE_DISMISSED);
          if (replace) store.clear();
          const now = Date.now();
          for (let i = 0; i < cleanIds.length; i += 1) {
            store.put({ id: cleanIds[i], dismissedAt: now });
          }
          return null;
        });
        return;
      } catch (err) {
        useFallback = true;
      }
    }
    if (replace) {
      lsWrite(LS_DISMISSED_KEY, cleanIds);
    } else {
      const existing = lsRead(LS_DISMISSED_KEY, []);
      const set = new Set(Array.isArray(existing) ? existing : []);
      cleanIds.forEach((id) => set.add(id));
      lsWrite(LS_DISMISSED_KEY, Array.from(set));
    }
  }

  async function clearDismissedIds() {
    await init();
    if (!useFallback && dbInstance) {
      try {
        await txPromise([STORE_DISMISSED], 'readwrite', (tx) =>
          tx.objectStore(STORE_DISMISSED).clear()
        );
        return;
      } catch (err) {
        useFallback = true;
      }
    }
    lsWrite(LS_DISMISSED_KEY, []);
  }

  async function getSettings() {
    await init();
    let stored = null;
    if (!useFallback && dbInstance) {
      try {
        const rec = await txPromise([STORE_META], 'readonly', (tx) =>
          tx.objectStore(STORE_META).get('settings')
        );
        stored = rec && rec.value ? rec.value : null;
      } catch (err) {
        useFallback = true;
      }
    }
    if (!stored) {
      stored = lsRead(LS_SETTINGS_KEY, null);
    }
    return {
      theme: stored && stored.theme === 'light' ? 'light' : DEFAULT_SETTINGS.theme,
      loadThumbnails: stored && typeof stored.loadThumbnails === 'boolean'
        ? stored.loadThumbnails
        : DEFAULT_SETTINGS.loadThumbnails
    };
  }

  async function saveSettings(partial) {
    await init();
    const current = await getSettings();
    const merged = {
      theme: partial && partial.theme === 'light' ? 'light' : (partial && partial.theme === 'dark' ? 'dark' : current.theme),
      loadThumbnails: partial && typeof partial.loadThumbnails === 'boolean'
        ? partial.loadThumbnails
        : current.loadThumbnails
    };
    if (!useFallback && dbInstance) {
      try {
        await txPromise([STORE_META], 'readwrite', (tx) =>
          tx.objectStore(STORE_META).put({ key: 'settings', value: merged })
        );
        return merged;
      } catch (err) {
        useFallback = true;
      }
    }
    lsWrite(LS_SETTINGS_KEY, merged);
    return merged;
  }

  /**
   * Builds a complete backup object ready for JSON.stringify().
   */
  async function exportBackupPayload() {
    const [items, dismissedSet, settings] = await Promise.all([
      getAllItems(),
      getDismissedIds(),
      getSettings()
    ]);
    return {
      app: 'ReelNote',
      schemaVersion: DB_VERSION,
      exportedAt: new Date().toISOString(),
      items,
      dismissedIds: Array.from(dismissedSet),
      settings
    };
  }

  /**
   * Strict backup validation before modifying any user data.
   * Rejects malformed structures cleanly without throwing unhandled errors.
   */
  function validateBackupPayload(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) {
      return { ok: false, error: 'The selected file is empty.' };
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (e) {
      return { ok: false, error: 'Invalid JSON syntax. Your library was not modified.' };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Backup root must be a JSON object.' };
    }

    if (!Array.isArray(parsed.items)) {
      return { ok: false, error: 'Missing valid "items" array in backup file.' };
    }

    const validItems = [];
    let skipped = 0;
    for (let i = 0; i < parsed.items.length; i += 1) {
      const candidate = parsed.items[i];
      if (!candidate || typeof candidate !== 'object' || typeof candidate.title !== 'string' || !candidate.title.trim()) {
        skipped += 1;
        continue;
      }
      if (candidate.type && !VALID_TYPES.includes(candidate.type)) {
        skipped += 1;
        continue;
      }
      if (candidate.status && !VALID_STATUSES.includes(candidate.status)) {
        skipped += 1;
        continue;
      }
      const norm = normalizeItem(candidate);
      if (norm) {
        validItems.push(norm);
      } else {
        skipped += 1;
      }
    }

    if (parsed.items.length > 0 && validItems.length === 0) {
      return { ok: false, error: 'No valid entries found in backup. Existing data kept safe.' };
    }

    const dismissedIds = Array.isArray(parsed.dismissedIds)
      ? parsed.dismissedIds.filter((x) => typeof x === 'string' && x.trim()).slice(0, 2000)
      : [];

    const settings = parsed.settings && typeof parsed.settings === 'object'
      ? {
          theme: parsed.settings.theme === 'light' ? 'light' : 'dark',
          loadThumbnails: typeof parsed.settings.loadThumbnails === 'boolean'
            ? parsed.settings.loadThumbnails
            : true
        }
      : null;

    return {
      ok: true,
      data: {
        items: validItems,
        dismissedIds,
        settings,
        skipped
      }
    };
  }

  async function importBackupData(validatedData, mode) {
    const isReplace = mode === 'replace';
    if (isReplace) {
      await clearItems();
      await bulkPutItems(validatedData.items);
      await bulkSetDismissedIds(validatedData.dismissedIds, true);
    } else {
      const existing = await getAllItems();
      const existingIds = new Set(existing.map((i) => i.id));
      const existingTitleType = new Set(
        existing.map((i) => i.type + '::' + i.title.toLowerCase())
      );
      const toAdd = [];
      for (let i = 0; i < validatedData.items.length; i += 1) {
        const item = validatedData.items[i];
        const key = item.type + '::' + item.title.toLowerCase();
        if (existingIds.has(item.id) || existingTitleType.has(key)) {
          // Keep newer update when merging duplicates by ID
          const prev = existing.find((x) => x.id === item.id);
          if (prev && item.dateUpdated > prev.dateUpdated) {
            toAdd.push(item);
          }
          continue;
        }
        toAdd.push(item);
      }
      if (toAdd.length > 0) {
        await bulkPutItems(toAdd);
      }
      if (validatedData.dismissedIds.length > 0) {
        await bulkSetDismissedIds(validatedData.dismissedIds, false);
      }
    }
    if (validatedData.settings) {
      await saveSettings(validatedData.settings);
    }
  }

  function getDemoItems() {
    const now = Date.now();
    const day = 86400000;
    return [
      {
        id: 'demo_anime_1',
        title: 'Pluto',
        type: 'anime',
        status: 'watching',
        genres: ['Sci-Fi', 'Mystery', 'Thriller'],
        rating: 9,
        progress: { current: 5, total: 8, season: 1, timestamp: '', duration: '' },
        url: 'https://myanimelist.net/anime/35737/Pluto',
        notes: 'Incredible slow-burn detective pacing and gorgeous atmosphere.',
        thumbnailUrl: '',
        dateAdded: now - day * 5,
        dateUpdated: now - day * 0.2,
        isFavorite: true,
        rewatchCount: 0
      },
      {
        id: 'demo_series_1',
        title: 'Severance',
        type: 'series',
        status: 'watching',
        genres: ['Sci-Fi', 'Thriller', 'Mystery'],
        rating: 9,
        progress: { current: 7, total: 9, season: 1, timestamp: '', duration: '' },
        url: 'https://www.themoviedb.org/search?query=Severance',
        notes: 'Every single episode ends on a sharp mystery hook.',
        thumbnailUrl: '',
        dateAdded: now - day * 9,
        dateUpdated: now - day * 0.5,
        isFavorite: true,
        rewatchCount: 0
      },
      {
        id: 'demo_yt_1',
        title: '3Blue1Brown — But what is a Fourier Transform?',
        type: 'youtube',
        status: 'watching',
        genres: ['Science', 'Engineering'],
        rating: 10,
        progress: { current: 0, total: 1, season: 0, timestamp: '11:40', duration: '20:56' },
        url: 'https://www.youtube.com/watch?v=spUNpyF58BY',
        notes: 'Best visual math explanation on YouTube. Worth rewatching.',
        thumbnailUrl: 'https://i.ytimg.com/vi/spUNpyF58BY/mqdefault.jpg',
        dateAdded: now - day * 4,
        dateUpdated: now - day * 1,
        isFavorite: true,
        rewatchCount: 2
      },
      {
        id: 'demo_movie_1',
        title: 'Arrival',
        type: 'movie',
        status: 'watched',
        genres: ['Sci-Fi', 'Drama', 'Mystery'],
        rating: 9,
        progress: { current: 1, total: 1, season: 0, timestamp: '', duration: '1:56:00' },
        url: 'https://www.themoviedb.org/search?query=Arrival',
        notes: 'Thoughtful sci-fi about language, grief, and memory.',
        thumbnailUrl: '',
        dateAdded: now - day * 20,
        dateUpdated: now - day * 12,
        isFavorite: true,
        rewatchCount: 1
      },
      {
        id: 'demo_anime_2',
        title: 'Monster',
        type: 'anime',
        status: 'watched',
        genres: ['Thriller', 'Mystery', 'Psychological'],
        rating: 10,
        progress: { current: 74, total: 74, season: 1, timestamp: '', duration: '' },
        url: 'https://myanimelist.net/anime/19/Monster',
        notes: 'Unforgettable cat-and-mouse psychological drama.',
        thumbnailUrl: '',
        dateAdded: now - day * 45,
        dateUpdated: now - day * 15,
        isFavorite: true,
        rewatchCount: 0
      },
      {
        id: 'demo_watchlist_1',
        title: 'Dark',
        type: 'series',
        status: 'watchlist',
        genres: ['Sci-Fi', 'Mystery', 'Thriller'],
        rating: 0,
        progress: { current: 0, total: 26, season: 1, timestamp: '', duration: '' },
        url: 'https://www.themoviedb.org/search?query=Dark',
        notes: 'Recommended for tight time-travel plotting.',
        thumbnailUrl: '',
        dateAdded: now - day * 3,
        dateUpdated: now - day * 3,
        isFavorite: false,
        rewatchCount: 0
      }
    ];
  }

  return {
    VALID_TYPES,
    VALID_STATUSES,
    init,
    getEngineInfo,
    generateId,
    safeHttpUrl,
    extractYouTubeId,
    normalizeItem,
    getAllItems,
    putItem,
    bulkPutItems,
    deleteItem,
    clearItems,
    getDismissedIds,
    addDismissedId,
    clearDismissedIds,
    getSettings,
    saveSettings,
    exportBackupPayload,
    validateBackupPayload,
    importBackupData,
    getDemoItems
  };
})();
