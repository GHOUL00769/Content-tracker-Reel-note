'use strict';

/**
 * ReelNote — Main application controller.
 * Engineered for low-end Android (Galaxy M01s, 3GB RAM, PowerVR GE8320):
 * - Event delegation on list containers (zero per-card listeners)
 * - Chunked pagination (MAX 30 items per render batch) + IntersectionObserver
 * - 250ms debounced search & filter inputs
 * - Strict HTML escaping + safe http/https URL validation
 * - Global error boundary with non-intrusive toast notifications
 * - Zero external dependencies, tiny inline SVGs only
 */
(() => {
  const PAGE_SIZE = 30;
  const DISCOVER_PAGE_SIZE = 20;
  const QUICK_GENRES = [
    'Sci-Fi', 'Thriller', 'Mystery', 'Drama', 'Action',
    'Comedy', 'Fantasy', 'Crime', 'Slice of Life', 'Documentary',
    'Science', 'Engineering', 'History', 'Psychological', 'Music'
  ];

  const TAB_TITLES = {
    watching: 'Watching',
    watchlist: 'Watchlist',
    watched: 'Watched',
    discover: 'Discover',
    stats: 'Stats'
  };

  const TYPE_LABELS = {
    anime: 'Anime',
    movie: 'Movie',
    series: 'Series',
    youtube: 'YouTube'
  };

  const STATUS_LABELS = {
    watching: 'Watching',
    watchlist: 'Watchlist',
    watched: 'Watched',
    dropped: 'Dropped'
  };

  const state = {
    items: [],
    dismissedIds: new Set(),
    settings: { theme: 'dark', loadThumbnails: true },
    activeTab: 'watching',
    watchedSubTab: 'watched', // 'watched' | 'dropped'
    filters: {
      search: '',
      type: 'all',
      genre: 'all',
      minRating: 0,
      favoritesOnly: false,
      sort: 'updated'
    },
    discoverType: 'all',
    renderedCount: PAGE_SIZE,
    discoverRenderedCount: DISCOVER_PAGE_SIZE,
    editingId: null,
    lastDiscoverResults: [],
    lastTasteProfile: null,
    dialogOpen: false,
    itemModalOpen: false,
    intersectionObserver: null,
    toastTimer: null,
    lastToastErrorAt: 0,
    searchDebounceTimer: null
  };

  // --- DOM Helpers ---
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    return window.ReelDB.safeHttpUrl(url);
  }

  function typeIconSvg(type) {
    if (type === 'anime') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.6 5.3L20.5 9l-4.2 4.1 1 5.9L12 16.2 6.7 19l1-5.9L3.5 9l5.9-.7L12 3z"/></svg>';
    }
    if (type === 'movie') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/></svg>';
    }
    if (type === 'series') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 3l4 4 4-4"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M10 9l5 3-5 3V9z" fill="currentColor" stroke="none"/></svg>';
  }

  function formatProgressText(item) {
    const p = item.progress || {};
    if (item.type === 'youtube') {
      if (p.timestamp && p.duration) return `${p.timestamp} / ${p.duration}`;
      if (p.timestamp) return `At ${p.timestamp}`;
      if (p.duration) return `Length ${p.duration}`;
      return item.status === 'watched' ? 'Watched' : 'Saved video';
    }
    if (item.type === 'movie') {
      if (item.status === 'watched' || p.current >= 1) return 'Watched (1/1)';
      return p.duration ? `Movie • ${p.duration}` : 'Not started';
    }
    const seasonPrefix = p.season > 0 ? `S${p.season} • ` : '';
    if (p.total > 0) {
      return `${seasonPrefix}Ep ${p.current} / ${p.total}`;
    }
    return `${seasonPrefix}Ep ${p.current}`;
  }

  function getProgressRatio(item) {
    const p = item.progress || {};
    if (item.status === 'watched') return 1;
    if (item.type === 'movie') return p.current >= 1 ? 1 : 0;
    if (item.type === 'youtube') return 0;
    if (p.total > 0) return Math.min(1, Math.max(0, p.current / p.total));
    return 0;
  }

  // --- Notifications & Error Boundary ---
  function showToast(message, variant) {
    const toast = $('toast');
    const text = $('toast-text');
    if (!toast || !text) return;
    text.textContent = String(message || 'Done');
    toast.className = 'toast show' + (variant ? ' ' + variant : '');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      toast.classList.remove('show');
    }, variant === 'error' ? 4500 : 2600);
  }

  function showInlineError(message) {
    const box = $('inline-error');
    const txt = $('inline-error-text');
    if (!box || !txt) return;
    txt.textContent = String(message || 'Something went wrong.');
    box.classList.remove('hidden');
  }

  function hideInlineError() {
    const box = $('inline-error');
    if (box) box.classList.add('hidden');
  }

  function reportRuntimeError(err) {
    const now = Date.now();
    // Avoid toast spam on rapid errors
    if (now - state.lastToastErrorAt > 1500) {
      state.lastToastErrorAt = now;
      const msg = (err && err.message) ? err.message : String(err || 'Unexpected error');
      showToast('Error: ' + msg.slice(0, 90), 'error');
    }
    if (window.console && typeof window.console.error === 'function') {
      window.console.error('[ReelNote]', err);
    }
  }

  window.addEventListener('error', (event) => {
    reportRuntimeError(event.error || event.message);
  });

  window.addEventListener('unhandledrejection', (event) => {
    reportRuntimeError(event.reason || 'Unhandled async error');
  });

  // --- Dialog Helper ---
  function openDialog(title, message, buttons) {
    const modal = $('dialog-modal');
    const titleEl = $('dialog-title');
    const msgEl = $('dialog-message');
    const actionsEl = $('dialog-actions');
    if (!modal || !titleEl || !msgEl || !actionsEl) return;

    titleEl.textContent = title;
    msgEl.textContent = message;
    actionsEl.innerHTML = '';

    buttons.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn ' + (b.className || '');
      btn.textContent = b.label;
      btn.addEventListener('click', () => {
        closeDialog();
        if (typeof b.onClick === 'function') b.onClick();
      });
      actionsEl.appendChild(btn);
    });

    modal.classList.remove('hidden');
    state.dialogOpen = true;
  }

  function closeDialog() {
    const modal = $('dialog-modal');
    if (modal) modal.classList.add('hidden');
    state.dialogOpen = false;
  }

  // --- Filtering & Sorting ---
  function getTargetStatusForTab() {
    if (state.activeTab === 'watching') return 'watching';
    if (state.activeTab === 'watchlist') return 'watchlist';
    if (state.activeTab === 'watched') return state.watchedSubTab;
    return 'watching';
  }

  function getFilteredItems() {
    const status = getTargetStatusForTab();
    const q = state.filters.search.trim().toLowerCase();
    const fType = state.filters.type;
    const fGenre = state.filters.genre.toLowerCase();
    const minRating = Number(state.filters.minRating) || 0;
    const favOnly = state.filters.favoritesOnly;

    const filtered = state.items.filter((item) => {
      if (item.status !== status) return false;
      if (fType !== 'all' && item.type !== fType) return false;
      if (favOnly && !item.isFavorite) return false;
      if (minRating > 0 && item.rating < minRating) return false;
      if (fGenre !== 'all') {
        const hasGenre = (item.genres || []).some((g) => g.toLowerCase() === fGenre);
        if (!hasGenre) return false;
      }
      if (q) {
        const hay = [
          item.title,
          item.notes || '',
          (item.genres || []).join(' '),
          TYPE_LABELS[item.type] || ''
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sortKey = state.filters.sort;
    filtered.sort((a, b) => {
      if (sortKey === 'title') {
        return a.title.localeCompare(b.title);
      }
      if (sortKey === 'rating') {
        if (b.rating !== a.rating) return b.rating - a.rating;
        return (b.dateUpdated || 0) - (a.dateUpdated || 0);
      }
      if (sortKey === 'added') {
        return (b.dateAdded || 0) - (a.dateAdded || 0);
      }
      return (b.dateUpdated || 0) - (a.dateUpdated || 0);
    });

    return filtered;
  }

  function refreshGenreFilterOptions() {
    const select = $('filter-genre');
    if (!select) return;
    const current = state.filters.genre;
    const genres = new Map();
    for (let i = 0; i < state.items.length; i += 1) {
      const list = state.items[i].genres || [];
      for (let g = 0; g < list.length; g += 1) {
        const raw = list[g].trim();
        if (!raw) continue;
        const key = raw.toLowerCase();
        if (!genres.has(key)) genres.set(key, raw);
      }
    }
    const sorted = Array.from(genres.values()).sort((a, b) => a.localeCompare(b));
    select.innerHTML = '<option value="all">All Genres</option>';
    for (let i = 0; i < sorted.length; i += 1) {
      const opt = document.createElement('option');
      opt.value = sorted[i];
      opt.textContent = sorted[i];
      select.appendChild(opt);
    }
    if (current !== 'all' && genres.has(current.toLowerCase())) {
      select.value = genres.get(current.toLowerCase());
    } else {
      select.value = 'all';
      state.filters.genre = 'all';
    }
  }

  // --- Card Markup (strictly escaped) ---
  function renderThumbHtml(item) {
    const isYt = item.type === 'youtube';
    const cls = isYt ? 'thumb-box thumb-wide' : 'thumb-box';
    const fallbackLabel = escapeHtml(TYPE_LABELS[item.type] || 'Media');
    const fallbackHtml = `<div class="thumb-fallback thumb-${escapeHtml(item.type)}">${typeIconSvg(item.type)}<span>${fallbackLabel}</span></div>`;
    const thumb = state.settings.loadThumbnails ? safeUrl(item.thumbnailUrl) : '';
    if (!thumb) {
      return `<div class="${cls}">${fallbackHtml}</div>`;
    }
    // Use data-fallback trigger handled via capture 'error' listener (no inline JS!)
    return `<div class="${cls}"><img src="${escapeHtml(thumb)}" alt="" loading="lazy" decoding="async" data-thumb-type="${escapeHtml(item.type)}"></div>`;
  }

  function renderCardHtml(item) {
    const id = escapeHtml(item.id);
    const title = escapeHtml(item.title);
    const typeLabel = escapeHtml(TYPE_LABELS[item.type] || item.type);
    const genres = (item.genres || []).slice(0, 4);
    const safeLink = safeUrl(item.url);
    const progText = escapeHtml(formatProgressText(item));
    const ratio = getProgressRatio(item);
    const showProgressBar = (item.status === 'watching' && (item.type === 'anime' || item.type === 'series') && item.progress.total > 0);
    const pctScale = Math.max(0.02, ratio).toFixed(3);

    const ratingBadge = item.rating > 0
      ? `<span class="badge badge-rating">★ ${item.rating}/10</span>`
      : '';

    const rewatchBadge = item.rewatchCount > 0
      ? `<span class="badge">↻ ${item.rewatchCount}×</span>`
      : '';

    const genreHtml = genres.length > 0
      ? `<div class="genre-row">${genres.map((g) => `<span class="genre-tag">${escapeHtml(g)}</span>`).join('')}</div>`
      : '';

    const notesHtml = item.notes
      ? `<p class="card-notes">${escapeHtml(item.notes)}</p>`
      : '';

    const progressHtml = showProgressBar
      ? `<div class="progress-wrap">
           <div class="progress-header">
             <span>${progText}</span>
             <span>${Math.round(ratio * 100)}%</span>
           </div>
           <div class="progress-track">
             <div class="progress-fill${ratio >= 1 ? ' done' : ''}" style="transform: scaleX(${pctScale});"></div>
           </div>
         </div>`
      : `<div class="meta-row"><span class="badge">${progText}</span></div>`;

    let primaryActionHtml = '';
    if (item.status === 'watching') {
      if (item.type === 'youtube' || item.type === 'movie') {
        primaryActionHtml = `<button type="button" class="btn btn-primary" data-action="mark-watched" data-id="${id}">✓ Done</button>`;
      } else {
        primaryActionHtml = `<button type="button" class="btn btn-primary" data-action="inc-progress" data-id="${id}">+1 Ep</button>`;
      }
    } else if (item.status === 'watchlist') {
      primaryActionHtml = `<button type="button" class="btn btn-teal" data-action="start-watching" data-id="${id}">▶ Start</button>`;
    } else if (item.status === 'watched') {
      primaryActionHtml = `<button type="button" class="btn" data-action="inc-rewatch" data-id="${id}">↻ Rewatch</button>`;
    } else {
      primaryActionHtml = `<button type="button" class="btn" data-action="start-watching" data-id="${id}">Resume</button>`;
    }

    const linkBtnHtml = safeLink
      ? `<a class="btn" href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer" aria-label="Open link for ${title}">
           <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
             <path d="M14 3h7v7M10 14L21 3M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/>
           </svg>
         </a>`
      : '';

    const favClass = item.isFavorite ? 'btn btn-fav active' : 'btn btn-fav';
    const favChar = item.isFavorite ? '★' : '☆';

    const statusOptions = window.ReelDB.VALID_STATUSES.map((st) =>
      `<option value="${st}"${item.status === st ? ' selected' : ''}>${escapeHtml(STATUS_LABELS[st])}</option>`
    ).join('');

    return `
      <article class="card" data-card-id="${id}">
        <div class="card-top">
          ${renderThumbHtml(item)}
          <div class="card-info">
            <div class="card-title-row">
              <h2 class="card-title">${title}</h2>
            </div>
            <div class="meta-row">
              <span class="badge badge-${escapeHtml(item.type)}">${typeLabel}</span>
              ${ratingBadge}
              ${rewatchBadge}
            </div>
            ${genreHtml}
          </div>
        </div>
        ${progressHtml}
        ${notesHtml}
        <div class="card-actions">
          ${primaryActionHtml}
          <button type="button" class="${favClass}" data-action="toggle-fav" data-id="${id}" aria-label="${item.isFavorite ? 'Remove favorite' : 'Add favorite'}">${favChar}</button>
          ${linkBtnHtml}
          <div class="card-actions-spacer"></div>
          <select class="status-select-mini" data-action="change-status" data-id="${id}" aria-label="Change status for ${title}">
            ${statusOptions}
          </select>
          <button type="button" class="btn" data-action="edit" data-id="${id}" aria-label="Edit ${title}">Edit</button>
        </div>
      </article>
    `;
  }

  function renderEmptyStateHtml(kind) {
    if (kind === 'no_matches') {
      return `
        <div class="empty-state">
          <div class="empty-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>
            </svg>
          </div>
          <h2 class="empty-title">No matching items</h2>
          <p class="empty-text">Try adjusting your search keywords, content type, or rating filter.</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-primary" data-action="reset-filters">Reset Filters</button>
          </div>
        </div>
      `;
    }

    if (kind === 'empty_watching') {
      return `
        <div class="empty-state">
          <div class="empty-icon">${typeIconSvg('anime')}</div>
          <h2 class="empty-title">Nothing in progress yet</h2>
          <p class="empty-text">Add an anime, movie, series, or worthy YouTube video to track your progress offline.</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-primary" data-action="open-add">+ Add Item</button>
            <button type="button" class="btn btn-teal" data-action="load-demo">Load Demo Library</button>
          </div>
        </div>
      `;
    }

    if (kind === 'empty_watchlist') {
      return `
        <div class="empty-state">
          <div class="empty-icon">${typeIconSvg('series')}</div>
          <h2 class="empty-title">Your watchlist is clear</h2>
          <p class="empty-text">Save shows or video essays for later, or browse personalized picks in Discover.</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-primary" data-action="go-discover">Explore Discover</button>
            <button type="button" class="btn" data-action="open-add">+ Add Manually</button>
          </div>
        </div>
      `;
    }

    if (kind === 'empty_dropped') {
      return `
        <div class="empty-state">
          <div class="empty-icon">${typeIconSvg('movie')}</div>
          <h2 class="empty-title">No dropped titles</h2>
          <p class="empty-text">Items you decide to pause or drop will be stored neatly here.</p>
        </div>
      `;
    }

    return `
      <div class="empty-state">
        <div class="empty-icon">${typeIconSvg('movie')}</div>
        <h2 class="empty-title">Nothing finished yet</h2>
        <p class="empty-text">Complete items from Watching to unlock your Taste Profile and Stats insights.</p>
        <div class="empty-actions">
          <button type="button" class="btn btn-primary" data-action="open-add">+ Log Completed Title</button>
        </div>
      </div>
    `;
  }

  // --- Render Views ---
  function updateCountsHeader() {
    const watchingCount = state.items.filter((i) => i.status === 'watching').length;
    const watchlistCount = state.items.filter((i) => i.status === 'watchlist').length;
    const watchedCount = state.items.filter((i) => i.status === 'watched').length;
    const droppedCount = state.items.filter((i) => i.status === 'dropped').length;

    const titleEl = $('header-title');
    const countEl = $('header-count');
    if (titleEl) titleEl.textContent = TAB_TITLES[state.activeTab] || 'ReelNote';

    let badge = state.items.length;
    if (state.activeTab === 'watching') badge = watchingCount;
    else if (state.activeTab === 'watchlist') badge = watchlistCount;
    else if (state.activeTab === 'watched') badge = state.watchedSubTab === 'dropped' ? droppedCount : watchedCount;
    else if (state.activeTab === 'discover') badge = state.lastDiscoverResults.length;
    if (countEl) countEl.textContent = String(badge);

    const segW = $('seg-watched');
    const segD = $('seg-dropped');
    if (segW) {
      segW.textContent = `Watched (${watchedCount})`;
      segW.classList.toggle('active', state.watchedSubTab === 'watched');
      segW.setAttribute('aria-selected', String(state.watchedSubTab === 'watched'));
    }
    if (segD) {
      segD.textContent = `Dropped (${droppedCount})`;
      segD.classList.toggle('active', state.watchedSubTab === 'dropped');
      segD.setAttribute('aria-selected', String(state.watchedSubTab === 'dropped'));
    }
  }

  function renderLibrary() {
    const listEl = $('content-list');
    const moreWrap = $('load-more-wrap');
    const moreBtn = $('btn-load-more');
    const hintEl = $('pagination-hint');
    if (!listEl) return;

    const filtered = getFilteredItems();
    const total = filtered.length;

    if (total === 0) {
      const status = getTargetStatusForTab();
      const hasAnyInStatus = state.items.some((i) => i.status === status);
      const hasActiveFilter = Boolean(
        state.filters.search.trim() ||
        state.filters.type !== 'all' ||
        state.filters.genre !== 'all' ||
        state.filters.minRating > 0 ||
        state.filters.favoritesOnly
      );
      if (hasAnyInStatus && hasActiveFilter) {
        listEl.innerHTML = renderEmptyStateHtml('no_matches');
      } else {
        listEl.innerHTML = renderEmptyStateHtml('empty_' + status);
      }
      if (moreWrap) moreWrap.classList.add('hidden');
      updateCountsHeader();
      return;
    }

    const sliceEnd = Math.min(state.renderedCount, total);
    const chunk = filtered.slice(0, sliceEnd);
    listEl.innerHTML = chunk.map(renderCardHtml).join('');

    const remaining = total - sliceEnd;
    if (moreWrap && moreBtn && hintEl) {
      if (remaining > 0) {
        moreWrap.classList.remove('hidden');
        moreBtn.textContent = `Load more (${Math.min(PAGE_SIZE, remaining)} of ${remaining} remaining)`;
        hintEl.textContent = `Showing ${sliceEnd} of ${total} items`;
      } else {
        moreWrap.classList.add('hidden');
      }
    }

    updateCountsHeader();
  }

  function renderDiscover() {
    const profileBox = $('taste-profile-container');
    const listEl = $('discover-list');
    const moreWrap = $('discover-more-wrap');
    const moreBtn = $('btn-discover-more');
    if (!profileBox || !listEl) return;

    const { profile, recommendations } = window.ReelRecommender.getRecommendations(
      state.items,
      state.dismissedIds,
      state.discoverType
    );
    state.lastDiscoverResults = recommendations;
    state.lastTasteProfile = profile;

    const topGenreLabels = profile.topGenres.slice(0, 4).map((g) => g.label);
    const topType = profile.preferredTypes.length > 0 ? TYPE_LABELS[profile.preferredTypes[0].type] : '';
    const querySeed = topGenreLabels.slice(0, 2).join(' ') + (topType ? ' ' + topType : '');
    const onlineLinks = window.ReelRecommender.buildSearchOnlineLinks(
      querySeed.trim() || 'highly rated sci fi thriller',
      profile.preferredTypes.length > 0 ? profile.preferredTypes[0].type : 'all'
    );

    const profileSummary = profile.signalCount > 0
      ? `Based on ${profile.signalCount} watched & active item${profile.signalCount === 1 ? '' : 's'}${profile.avgRating > 0 ? ` (avg ${profile.avgRating.toFixed(1)}/10)` : ''}.`
      : 'Rate or mark titles as Watching/Watched to personalize your offline ranking.';

    const profileBadges = topGenreLabels.length > 0
      ? topGenreLabels.map((g) => `<span class="badge badge-match">${escapeHtml(g)}</span>`).join('') +
        (topType ? `<span class="badge">${escapeHtml(topType)} fan</span>` : '')
      : '<span class="badge">Starter curation active</span>';

    profileBox.innerHTML = `
      <div class="taste-card">
        <div class="taste-title-row">
          <h2 class="taste-title">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z"/>
            </svg>
            Your Taste Profile
          </h2>
          <span class="badge">${recommendations.length} picks</span>
        </div>
        <p class="taste-desc">${escapeHtml(profileSummary)}</p>
        <div class="meta-row">${profileBadges}</div>
        <div class="search-online-row">
          ${onlineLinks.map((lk) => `
            <a class="btn" href="${escapeHtml(lk.url)}" target="_blank" rel="noopener noreferrer" style="font-size:12px;">
              Search ${escapeHtml(lk.label)} ↗
            </a>
          `).join('')}
        </div>
      </div>
    `;

    if (recommendations.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${typeIconSvg('youtube')}</div>
          <h2 class="empty-title">No remaining suggestions</h2>
          <p class="empty-text">You've added or dismissed everything in this category. Reset dismissed picks to browse again.</p>
          <div class="empty-actions">
            ${state.dismissedIds.size > 0
              ? '<button type="button" class="btn btn-primary" data-action="reset-dismissed">Reset Dismissed Picks</button>'
              : ''}
            <button type="button" class="btn" data-action="show-all-discover">Show All Types</button>
          </div>
        </div>
      `;
      if (moreWrap) moreWrap.classList.add('hidden');
      updateCountsHeader();
      return;
    }

    const sliceEnd = Math.min(state.discoverRenderedCount, recommendations.length);
    const slice = recommendations.slice(0, sliceEnd);

    listEl.innerHTML = slice.map((rec) => {
      const e = rec.entry;
      const eid = escapeHtml(e.id);
      const safeLink = safeUrl(e.url);
      const countText = e.type === 'movie' || e.type === 'youtube'
        ? (e.total > 1 ? `${e.total} parts` : TYPE_LABELS[e.type])
        : `${e.total} eps`;

      return `
        <article class="card">
          <div class="card-top">
            <div class="thumb-box">
              <div class="thumb-fallback thumb-${escapeHtml(e.type)}">
                ${typeIconSvg(e.type)}
                <span>${escapeHtml(TYPE_LABELS[e.type])}</span>
              </div>
            </div>
            <div class="card-info">
              <h3 class="card-title">${escapeHtml(e.title)}</h3>
              <div class="meta-row">
                <span class="badge badge-${escapeHtml(e.type)}">${escapeHtml(countText)}</span>
                <span class="badge badge-match">${escapeHtml(rec.reason)}</span>
              </div>
              <div class="genre-row">
                ${e.genres.map((g) => `<span class="genre-tag">${escapeHtml(g)}</span>`).join('')}
              </div>
            </div>
          </div>
          <p class="pitch-text">${escapeHtml(e.pitch)}</p>
          <div class="card-actions">
            <button type="button" class="btn btn-primary" data-action="add-suggestion" data-cat-id="${eid}">+ Add to Watchlist</button>
            <button type="button" class="btn" data-action="dismiss-suggestion" data-cat-id="${eid}">Not Interested</button>
            ${safeLink
              ? `<a class="btn" href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer" aria-label="Search ${escapeHtml(e.title)}">↗</a>`
              : ''}
          </div>
        </article>
      `;
    }).join('');

    if (moreWrap && moreBtn) {
      const rem = recommendations.length - sliceEnd;
      if (rem > 0) {
        moreWrap.classList.remove('hidden');
        moreBtn.textContent = `Show more (${rem} remaining)`;
      } else {
        moreWrap.classList.add('hidden');
      }
    }

    updateCountsHeader();
  }

  function renderStats() {
    const container = $('view-stats');
    if (!container) return;

    const watched = state.items.filter((i) => i.status === 'watched');
    const byType = { anime: 0, movie: 0, series: 0, youtube: 0 };
    let totalEpisodes = 0;
    let ratingSum = 0;
    let ratingCount = 0;
    let favCount = 0;
    const genreCounts = {};
    const genreDisplay = {};

    for (let i = 0; i < state.items.length; i += 1) {
      const it = state.items[i];
      if (it.isFavorite) favCount += 1;
      if (it.type === 'anime' || it.type === 'series') {
        totalEpisodes += (it.progress && it.progress.current) ? it.progress.current : 0;
        if (it.status === 'watched' && it.rewatchCount > 0 && it.progress && it.progress.total > 0) {
          totalEpisodes += it.rewatchCount * it.progress.total;
        }
      }
      if (it.rating > 0) {
        ratingSum += it.rating;
        ratingCount += 1;
      }
      if (it.status === 'watched') {
        if (Object.prototype.hasOwnProperty.call(byType, it.type)) {
          byType[it.type] += 1;
        }
        (it.genres || []).forEach((g) => {
          const k = g.toLowerCase();
          genreDisplay[k] = genreDisplay[k] || g;
          genreCounts[k] = (genreCounts[k] || 0) + 1;
        });
      }
    }

    // If no watched items yet, count genres across full library for helpful chart
    let genreChartLabel = 'Top 3 Favorite Genres (Watched)';
    if (Object.keys(genreCounts).length === 0) {
      genreChartLabel = 'Top 3 Genres (Library)';
      state.items.forEach((it) => {
        (it.genres || []).forEach((g) => {
          const k = g.toLowerCase();
          genreDisplay[k] = genreDisplay[k] || g;
          genreCounts[k] = (genreCounts[k] || 0) + 1;
        });
      });
    }

    const avgRating = ratingCount > 0 ? (ratingSum / ratingCount).toFixed(1) : '—';
    const maxTypeCount = Math.max(1, byType.anime, byType.movie, byType.series, byType.youtube);
    const topGenres = Object.keys(genreCounts)
      .sort((a, b) => genreCounts[b] - genreCounts[a])
      .slice(0, 3)
      .map((k) => ({ label: genreDisplay[k], count: genreCounts[k] }));
    const maxGenreCount = topGenres.length > 0 ? Math.max(1, topGenres[0].count) : 1;

    const eng = window.ReelDB.getEngineInfo();

    const genreBarsHtml = topGenres.length > 0
      ? topGenres.map((g) => `
          <div class="bar-row">
            <div class="bar-meta">
              <span>${escapeHtml(g.label)}</span>
              <span>${g.count}</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill bar-genre" style="width:${Math.round((g.count / maxGenreCount) * 100)}%;"></div>
            </div>
          </div>
        `).join('')
      : '<p class="setting-hint">Log a few titles with genres to see your top 3 favorites here.</p>';

    container.innerHTML = `
      <div class="stats-grid">
        <div class="stat-tile">
          <div class="stat-value">${watched.length}</div>
          <div class="stat-label">Total Watched</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value">${totalEpisodes}</div>
          <div class="stat-label">Episodes Logged</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value">${escapeHtml(avgRating)}</div>
          <div class="stat-label">Average Rating</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value">${favCount}</div>
          <div class="stat-label">Favorites</div>
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M4 20h16M7 16v-5M12 16V7M17 16v-8"/>
          </svg>
          Watched by Type
        </h2>
        <div class="bar-chart">
          ${(['anime', 'movie', 'series', 'youtube']).map((t) => `
            <div class="bar-row">
              <div class="bar-meta">
                <span>${escapeHtml(TYPE_LABELS[t])}</span>
                <span>${byType[t]}</span>
              </div>
              <div class="bar-track">
                <div class="bar-fill bar-${t}" style="width:${Math.round((byType[t] / maxTypeCount) * 100)}%;"></div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 3l2.6 5.3L20.5 9l-4.2 4.1 1 5.9L12 16.2 6.7 19l1-5.9L3.5 9l5.9-.7L12 3z"/>
          </svg>
          ${escapeHtml(genreChartLabel)}
        </h2>
        <div class="bar-chart">${genreBarsHtml}</div>
      </div>

      <div class="panel">
        <h2 class="panel-title">Preferences</h2>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">Theme</div>
            <div class="setting-hint">Dark mode reduces battery drain on mobile screens.</div>
          </div>
          <button type="button" class="btn" id="btn-toggle-theme">
            ${state.settings.theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
          </button>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">Lazy Thumbnails</div>
            <div class="setting-hint">Off saves mobile data and RAM (uses SVG badges only).</div>
          </div>
          <button type="button" class="btn" id="btn-toggle-thumbs">
            ${state.settings.loadThumbnails ? 'On' : 'Data Saver'}
          </button>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">Local Storage Engine</div>
            <div class="setting-hint">${state.items.length} saved items • ${state.dismissedIds.size} dismissed picks</div>
          </div>
          <span class="storage-pill${eng.fallback ? ' fallback' : ''}">${escapeHtml(eng.engine)}</span>
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">Backup & Data Safety</h2>
        <div class="settings-btn-stack">
          <button type="button" class="btn btn-primary" id="btn-export-json">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M12 3v12M7 10l5 5 5-5M4 19h16"/>
            </svg>
            Export Backup (JSON)
          </button>
          <button type="button" class="btn" id="btn-import-json">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M12 15V3M7 8l5-5 5 5M4 19h16"/>
            </svg>
            Import Backup (JSON)
          </button>
          <button type="button" class="btn btn-teal" id="btn-load-demo-settings">
            Load Demo Library (6 Sample Items)
          </button>
          <button type="button" class="btn" id="btn-reset-dismissed-settings">
            Reset Dismissed Discover Suggestions (${state.dismissedIds.size})
          </button>
          <button type="button" class="btn btn-danger" id="btn-clear-all-data">
            Clear Entire Library
          </button>
        </div>
      </div>
    `;

    updateCountsHeader();
  }

  function renderActiveView() {
    const isLibrary = state.activeTab === 'watching' || state.activeTab === 'watchlist' || state.activeTab === 'watched';
    const isDiscover = state.activeTab === 'discover';
    const isStats = state.activeTab === 'stats';

    $('filter-section').classList.toggle('hidden', !isLibrary);
    $('watched-subnav').classList.toggle('hidden', state.activeTab !== 'watched');
    $('view-library').classList.toggle('hidden', !isLibrary);
    $('view-discover').classList.toggle('hidden', !isDiscover);
    $('view-stats').classList.toggle('hidden', !isStats);

    const navBtns = document.querySelectorAll('.nav-item');
    navBtns.forEach((btn) => {
      const active = btn.getAttribute('data-tab') === state.activeTab;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    if (isLibrary) {
      refreshGenreFilterOptions();
      renderLibrary();
    } else if (isDiscover) {
      renderDiscover();
    } else if (isStats) {
      renderStats();
    }
  }

  // --- Theme ---
  function applyTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', t === 'light' ? '#F4F6F9' : '#0F141C');
  }

  // --- Add / Edit Modal ---
  function syncFormTypeFields() {
    const type = $('field-type').value;
    const isYt = type === 'youtube';
    $('progress-ep-row').classList.toggle('hidden', isYt);
    $('progress-yt-row').classList.toggle('hidden', !isYt);
  }

  function renderQuickGenreButtons() {
    const bar = $('quick-genres-bar');
    if (!bar) return;
    const current = new Set(
      $('field-genres').value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    );
    bar.innerHTML = QUICK_GENRES.map((g) =>
      `<button type="button" class="quick-genre-btn${current.has(g.toLowerCase()) ? ' picked' : ''}" data-qgenre="${escapeHtml(g)}">${escapeHtml(g)}</button>`
    ).join('');
  }

  function openItemModal(item) {
    const modal = $('item-modal');
    const titleEl = $('item-modal-title');
    const deleteBtn = $('btn-delete-item');
    const errBox = $('form-error');
    if (!modal) return;

    errBox.classList.add('hidden');
    $('yt-detect-hint').textContent = 'YouTube links auto-detect type and lightweight thumbnail.';
    $('yt-detect-hint').className = 'form-hint';

    if (item) {
      state.editingId = item.id;
      titleEl.textContent = 'Edit Item';
      $('field-id').value = item.id;
      $('field-title').value = item.title;
      $('field-type').value = item.type;
      $('field-status').value = item.status;
      $('field-current').value = item.progress.current;
      $('field-total').value = item.progress.total;
      $('field-season').value = item.progress.season;
      $('field-timestamp').value = item.progress.timestamp || '';
      $('field-duration').value = item.progress.duration || '';
      $('field-rating').value = String(item.rating || 0);
      $('field-rewatch').value = String(item.rewatchCount || 0);
      $('field-genres').value = (item.genres || []).join(', ');
      $('field-url').value = item.url || '';
      $('field-thumb').value = item.thumbnailUrl || '';
      $('field-favorite').checked = Boolean(item.isFavorite);
      $('field-notes').value = item.notes || '';
      deleteBtn.classList.remove('hidden');
    } else {
      state.editingId = null;
      titleEl.textContent = 'Add Content';
      $('field-id').value = '';
      $('field-title').value = '';
      $('field-type').value = 'anime';
      $('field-status').value = state.activeTab === 'watchlist'
        ? 'watchlist'
        : (state.activeTab === 'watched' ? 'watched' : 'watching');
      $('field-current').value = '0';
      $('field-total').value = '12';
      $('field-season').value = '1';
      $('field-timestamp').value = '';
      $('field-duration').value = '';
      $('field-rating').value = '0';
      $('field-rewatch').value = '0';
      $('field-genres').value = '';
      $('field-url').value = '';
      $('field-thumb').value = '';
      $('field-favorite').checked = false;
      $('field-notes').value = '';
      deleteBtn.classList.add('hidden');
    }

    syncFormTypeFields();
    renderQuickGenreButtons();
    modal.classList.remove('hidden');
    state.itemModalOpen = true;
    setTimeout(() => $('field-title').focus(), 60);
  }

  function closeItemModal() {
    const modal = $('item-modal');
    if (modal) modal.classList.add('hidden');
    state.itemModalOpen = false;
    state.editingId = null;
  }

  function handleUrlAutoDetect() {
    const raw = $('field-url').value.trim();
    const hint = $('yt-detect-hint');
    const ytId = window.ReelDB.extractYouTubeId(raw);
    if (ytId) {
      $('field-type').value = 'youtube';
      if (!$('field-thumb').value.trim()) {
        $('field-thumb').value = `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`;
      }
      hint.textContent = `YouTube ID detected (${ytId}) — lightweight mqdefault thumbnail ready.`;
      hint.className = 'form-hint ok';
      syncFormTypeFields();
    } else {
      hint.textContent = 'YouTube links auto-detect type and lightweight thumbnail.';
      hint.className = 'form-hint';
    }
  }

  async function saveItemFromForm(e) {
    if (e) e.preventDefault();
    const formErr = $('form-error');
    const formErrText = $('form-error-text');
    const title = $('field-title').value.trim();
    if (!title) {
      formErrText.textContent = 'Please enter a title.';
      formErr.classList.remove('hidden');
      $('field-title').focus();
      return;
    }

    const type = $('field-type').value;
    const status = $('field-status').value;
    const existing = state.editingId ? state.items.find((x) => x.id === state.editingId) : null;
    const now = Date.now();

    const currentVal = parseInt($('field-current').value, 10) || 0;
    const totalVal = parseInt($('field-total').value, 10) || 0;
    const seasonVal = parseInt($('field-season').value, 10) || 0;

    const payload = {
      id: existing ? existing.id : window.ReelDB.generateId(),
      title,
      type,
      status,
      genres: $('field-genres').value.split(',').map((s) => s.trim()).filter(Boolean),
      rating: parseInt($('field-rating').value, 10) || 0,
      progress: {
        current: type === 'movie' && status === 'watched' ? 1 : currentVal,
        total: type === 'movie' ? 1 : totalVal,
        season: type === 'youtube' || type === 'movie' ? 0 : seasonVal,
        timestamp: type === 'youtube' ? $('field-timestamp').value.trim() : '',
        duration: type === 'youtube' ? $('field-duration').value.trim() : (existing ? existing.progress.duration : '')
      },
      url: $('field-url').value.trim(),
      notes: $('field-notes').value.trim(),
      thumbnailUrl: $('field-thumb').value.trim(),
      dateAdded: existing ? existing.dateAdded : now,
      dateUpdated: now,
      isFavorite: $('field-favorite').checked,
      rewatchCount: parseInt($('field-rewatch').value, 10) || 0
    };

    try {
      const saved = await window.ReelDB.putItem(payload);
      const idx = state.items.findIndex((x) => x.id === saved.id);
      if (idx >= 0) state.items[idx] = saved;
      else state.items.push(saved);

      closeItemModal();
      hideInlineError();
      renderActiveView();
      showToast(existing ? 'Item updated' : `Added "${saved.title}"`, 'success');
    } catch (err) {
      formErrText.textContent = err.message || 'Could not save item.';
      formErr.classList.remove('hidden');
    }
  }

  // --- Mutations ---
  async function updateAndPersistItem(item, patch, toastMsg) {
    try {
      const next = Object.assign({}, item, patch, { dateUpdated: Date.now() });
      const saved = await window.ReelDB.putItem(next);
      const idx = state.items.findIndex((x) => x.id === saved.id);
      if (idx >= 0) state.items[idx] = saved;
      renderActiveView();
      if (toastMsg) showToast(toastMsg, 'success');
    } catch (err) {
      showInlineError(err.message || 'Failed to update item in storage.');
    }
  }

  async function handleIncrementEpisode(item) {
    const p = item.progress || {};
    const nextCurrent = (p.current || 0) + 1;
    const total = p.total || 0;
    const clampedCurrent = total > 0 ? Math.min(nextCurrent, total) : nextCurrent;
    const nextProgress = Object.assign({}, p, { current: clampedCurrent });

    await updateAndPersistItem(item, { progress: nextProgress }, `${item.title}: Ep ${clampedCurrent}`);

    if (total > 0 && clampedCurrent >= total && item.status === 'watching') {
      openDialog(
        'Finish this title?',
        `You reached Ep ${clampedCurrent}/${total} of "${item.title}". Move it to Watched?`,
        [
          { label: 'Keep Watching', className: '' },
          {
            label: 'Move to Watched',
            className: 'btn-primary',
            onClick: () => {
              const latest = state.items.find((x) => x.id === item.id) || item;
              updateAndPersistItem(latest, { status: 'watched' }, `Completed "${item.title}"!`);
            }
          }
        ]
      );
    }
  }

  async function handleDeleteCurrentItem() {
    const id = state.editingId;
    const item = state.items.find((x) => x.id === id);
    if (!item) return;

    openDialog(
      'Delete item?',
      `Permanently remove "${item.title}" from your local library?`,
      [
        { label: 'Cancel', className: '' },
        {
          label: 'Delete',
          className: 'btn-danger',
          onClick: async () => {
            try {
              await window.ReelDB.deleteItem(id);
              state.items = state.items.filter((x) => x.id !== id);
              closeItemModal();
              renderActiveView();
              showToast('Item deleted', '');
            } catch (err) {
              showInlineError(err.message || 'Could not delete item.');
            }
          }
        }
      ]
    );
  }

  async function handleLoadDemo() {
    try {
      const demos = window.ReelDB.getDemoItems();
      await window.ReelDB.bulkPutItems(demos);
      state.items = await window.ReelDB.getAllItems();
      hideInlineError();
      renderActiveView();
      showToast('Loaded 6 sample items', 'success');
    } catch (err) {
      showInlineError(err.message || 'Failed to load demo library.');
    }
  }

  // --- Export & Import ---
  async function handleExportJson() {
    try {
      const payload = await window.ReelDB.exportBackupPayload();
      const jsonText = JSON.stringify(payload, null, 2);
      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `reelnote-backup-${stamp}.json`;

      // Android WebView native bridge support (if hosted in the Android APK)
      if (window.AndroidBridge && typeof window.AndroidBridge.exportJson === 'function') {
        window.AndroidBridge.exportJson(fileName, jsonText);
        showToast('Opening save dialog...', 'success');
        return;
      }

      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Exported ${payload.items.length} items`, 'success');
    } catch (err) {
      showInlineError(err.message || 'Could not export backup.');
    }
  }

  function handleImportFileSelected(event) {
    const input = event.target;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = window.ReelDB.validateBackupPayload(String(reader.result || ''));
      if (!result.ok) {
        openDialog('Import Rejected', result.error, [{ label: 'OK', className: 'btn-primary' }]);
        return;
      }
      const d = result.data;
      const note = d.skipped > 0 ? ` (${d.skipped} malformed row(s) skipped safely.)` : '';
      openDialog(
        'Import Backup',
        `Validated ${d.items.length} item(s) and ${d.dismissedIds.length} dismissed pick(s).${note} Choose how to import:`,
        [
          { label: 'Cancel', className: '' },
          {
            label: 'Merge',
            className: 'btn-teal',
            onClick: () => runImport(d, 'merge')
          },
          {
            label: 'Replace All',
            className: 'btn-danger',
            onClick: () => runImport(d, 'replace')
          }
        ]
      );
    };
    reader.onerror = () => {
      openDialog('Read Failed', 'Could not read the selected file. Existing data is untouched.', [
        { label: 'OK', className: 'btn-primary' }
      ]);
    };
    reader.readAsText(file);
  }

  async function runImport(validatedData, mode) {
    try {
      await window.ReelDB.importBackupData(validatedData, mode);
      const [items, dismissed, settings] = await Promise.all([
        window.ReelDB.getAllItems(),
        window.ReelDB.getDismissedIds(),
        window.ReelDB.getSettings()
      ]);
      state.items = items;
      state.dismissedIds = dismissed;
      state.settings = settings;
      applyTheme(settings.theme);
      state.renderedCount = PAGE_SIZE;
      renderActiveView();
      showToast(`Import complete (${mode}) — ${items.length} items`, 'success');
    } catch (err) {
      showInlineError(err.message || 'Import failed. Check available storage.');
    }
  }

  // --- Event Binding (delegated!) ---
  function bindEvents() {
    // Capture image load errors to swap in lightweight SVG badge without inline handlers
    document.addEventListener('error', (event) => {
      const target = event.target;
      if (target && target.tagName === 'IMG' && target.hasAttribute('data-thumb-type')) {
        const type = target.getAttribute('data-thumb-type') || 'movie';
        const parent = target.parentNode;
        if (parent) {
          parent.innerHTML = `<div class="thumb-fallback thumb-${escapeHtml(type)}">${typeIconSvg(type)}<span>${escapeHtml(TYPE_LABELS[type] || 'Media')}</span></div>`;
        }
      }
    }, true);

    $('btn-open-add').addEventListener('click', () => openItemModal(null));
    $('btn-close-item-modal').addEventListener('click', closeItemModal);
    $('btn-cancel-item').addEventListener('click', closeItemModal);
    $('btn-delete-item').addEventListener('click', handleDeleteCurrentItem);
    $('item-form').addEventListener('submit', saveItemFromForm);
    $('field-type').addEventListener('change', syncFormTypeFields);
    $('field-url').addEventListener('input', handleUrlAutoDetect);
    $('field-url').addEventListener('paste', () => setTimeout(handleUrlAutoDetect, 20));
    $('field-genres').addEventListener('input', renderQuickGenreButtons);

    $('quick-genres-bar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-qgenre]');
      if (!btn) return;
      const g = btn.getAttribute('data-qgenre');
      const parts = $('field-genres').value.split(',').map((s) => s.trim()).filter(Boolean);
      const idx = parts.findIndex((p) => p.toLowerCase() === g.toLowerCase());
      if (idx >= 0) parts.splice(idx, 1);
      else parts.push(g);
      $('field-genres').value = parts.join(', ');
      renderQuickGenreButtons();
    });

    $('inline-error-close').addEventListener('click', hideInlineError);
    $('toast-close').addEventListener('click', () => $('toast').classList.remove('show'));

    // Close modals on backdrop tap
    $('item-modal').addEventListener('click', (e) => {
      if (e.target === $('item-modal')) closeItemModal();
    });
    $('dialog-modal').addEventListener('click', (e) => {
      if (e.target === $('dialog-modal')) closeDialog();
    });

    // Bottom Navigation
    document.querySelector('.bottom-nav-inner').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (!btn) return;
      const nextTab = btn.getAttribute('data-tab');
      if (nextTab === state.activeTab) {
        window.scrollTo(0, 0);
        return;
      }
      state.activeTab = nextTab;
      state.renderedCount = PAGE_SIZE;
      state.discoverRenderedCount = DISCOVER_PAGE_SIZE;
      renderActiveView();
      window.scrollTo(0, 0);
    });

    // Watched / Dropped Sub-Toggle
    $('watched-subnav').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-subtab]');
      if (!btn) return;
      state.watchedSubTab = btn.getAttribute('data-subtab');
      state.renderedCount = PAGE_SIZE;
      renderLibrary();
    });

    // Debounced Search (250ms)
    const searchInput = $('search-input');
    const searchClear = $('search-clear');
    searchInput.addEventListener('input', () => {
      const val = searchInput.value;
      searchClear.classList.toggle('hidden', !val);
      if (state.searchDebounceTimer) clearTimeout(state.searchDebounceTimer);
      state.searchDebounceTimer = setTimeout(() => {
        state.filters.search = val;
        state.renderedCount = PAGE_SIZE;
        renderLibrary();
      }, 250);
    });
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      searchClear.classList.add('hidden');
      state.filters.search = '';
      state.renderedCount = PAGE_SIZE;
      renderLibrary();
      searchInput.focus();
    });

    // Advanced Filters Toggle
    $('btn-toggle-filters').addEventListener('click', () => {
      const panel = $('advanced-filters');
      const btn = $('btn-toggle-filters');
      const hidden = panel.classList.toggle('hidden');
      btn.setAttribute('aria-expanded', String(!hidden));
      btn.classList.toggle('active', !hidden);
    });

    // Type Chips & Favorites
    $('type-chips').addEventListener('click', (e) => {
      const favBtn = e.target.closest('[data-fav-toggle]');
      if (favBtn) {
        state.filters.favoritesOnly = !state.filters.favoritesOnly;
        favBtn.classList.toggle('fav-selected', state.filters.favoritesOnly);
        state.renderedCount = PAGE_SIZE;
        renderLibrary();
        return;
      }
      const typeBtn = e.target.closest('[data-type]');
      if (!typeBtn) return;
      state.filters.type = typeBtn.getAttribute('data-type');
      $('type-chips').querySelectorAll('[data-type]').forEach((el) => {
        el.classList.toggle('selected', el === typeBtn);
      });
      state.renderedCount = PAGE_SIZE;
      renderLibrary();
    });

    $('filter-genre').addEventListener('change', (e) => {
      state.filters.genre = e.target.value;
      state.renderedCount = PAGE_SIZE;
      renderLibrary();
    });
    $('filter-rating').addEventListener('change', (e) => {
      state.filters.minRating = Number(e.target.value) || 0;
      state.renderedCount = PAGE_SIZE;
      renderLibrary();
    });
    $('filter-sort').addEventListener('change', (e) => {
      state.filters.sort = e.target.value;
      state.renderedCount = PAGE_SIZE;
      renderLibrary();
    });

    // Load more buttons
    $('btn-load-more').addEventListener('click', () => {
      state.renderedCount += PAGE_SIZE;
      renderLibrary();
    });
    $('btn-discover-more').addEventListener('click', () => {
      state.discoverRenderedCount += DISCOVER_PAGE_SIZE;
      renderDiscover();
    });

    // Delegated Library List Events
    $('content-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.tagName === 'SELECT') return;
      const action = btn.getAttribute('data-action');
      const id = btn.getAttribute('data-id');

      if (action === 'reset-filters') {
        state.filters = { search: '', type: 'all', genre: 'all', minRating: 0, favoritesOnly: false, sort: 'updated' };
        searchInput.value = '';
        searchClear.classList.add('hidden');
        $('filter-rating').value = '0';
        $('filter-sort').value = 'updated';
        $('chip-favorites').classList.remove('fav-selected');
        $('type-chips').querySelectorAll('[data-type]').forEach((el) => {
          el.classList.toggle('selected', el.getAttribute('data-type') === 'all');
        });
        refreshGenreFilterOptions();
        renderLibrary();
        return;
      }
      if (action === 'open-add') { openItemModal(null); return; }
      if (action === 'load-demo') { handleLoadDemo(); return; }
      if (action === 'go-discover') {
        state.activeTab = 'discover';
        renderActiveView();
        return;
      }

      const item = state.items.find((x) => x.id === id);
      if (!item) return;

      if (action === 'inc-progress') {
        handleIncrementEpisode(item);
      } else if (action === 'mark-watched') {
        const nextProg = Object.assign({}, item.progress, {
          current: item.type === 'movie' ? 1 : item.progress.current
        });
        updateAndPersistItem(item, { status: 'watched', progress: nextProg }, `Marked "${item.title}" watched`);
      } else if (action === 'start-watching') {
        updateAndPersistItem(item, { status: 'watching' }, `Moved "${item.title}" to Watching`);
      } else if (action === 'inc-rewatch') {
        const nextCount = (item.rewatchCount || 0) + 1;
        updateAndPersistItem(item, { rewatchCount: nextCount }, `Rewatch #${nextCount} logged!`);
      } else if (action === 'toggle-fav') {
        updateAndPersistItem(item, { isFavorite: !item.isFavorite }, item.isFavorite ? 'Removed favorite' : 'Added to favorites');
      } else if (action === 'edit') {
        openItemModal(item);
      }
    });

    $('content-list').addEventListener('change', (e) => {
      const sel = e.target.closest('select[data-action="change-status"]');
      if (!sel) return;
      const id = sel.getAttribute('data-id');
      const nextStatus = sel.value;
      const item = state.items.find((x) => x.id === id);
      if (!item || !window.ReelDB.VALID_STATUSES.includes(nextStatus)) return;
      const nextProg = Object.assign({}, item.progress);
      if (nextStatus === 'watched' && item.type === 'movie') nextProg.current = 1;
      updateAndPersistItem(item, { status: nextStatus, progress: nextProg }, `Moved to ${STATUS_LABELS[nextStatus]}`);
    });

    // Discover Type Chips & Delegated Card Actions
    $('discover-type-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dtype]');
      if (!btn) return;
      state.discoverType = btn.getAttribute('data-dtype');
      $('discover-type-chips').querySelectorAll('[data-dtype]').forEach((el) => {
        el.classList.toggle('selected', el === btn);
      });
      state.discoverRenderedCount = DISCOVER_PAGE_SIZE;
      renderDiscover();
    });

    $('discover-list').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      const catId = btn.getAttribute('data-cat-id');

      if (action === 'reset-dismissed') {
        try {
          await window.ReelDB.clearDismissedIds();
          state.dismissedIds.clear();
          renderDiscover();
          showToast('Dismissed suggestions restored', 'success');
        } catch (err) {
          showInlineError(err.message || 'Could not reset dismissed picks.');
        }
        return;
      }

      if (action === 'show-all-discover') {
        state.discoverType = 'all';
        $('discover-type-chips').querySelectorAll('[data-dtype]').forEach((el) => {
          el.classList.toggle('selected', el.getAttribute('data-dtype') === 'all');
        });
        renderDiscover();
        return;
      }

      if (action === 'add-suggestion') {
        const entry = window.ReelRecommender.CATALOG.find((c) => c.id === catId);
        if (!entry) return;
        try {
          const saved = await window.ReelDB.putItem({
            id: window.ReelDB.generateId(),
            title: entry.title,
            type: entry.type,
            status: 'watchlist',
            genres: entry.genres.slice(),
            rating: 0,
            progress: {
              current: 0,
              total: entry.total || (entry.type === 'movie' ? 1 : 0),
              season: entry.season || 0,
              timestamp: '',
              duration: ''
            },
            url: entry.url || '',
            notes: entry.pitch || '',
            thumbnailUrl: '',
            dateAdded: Date.now(),
            dateUpdated: Date.now(),
            isFavorite: false,
            rewatchCount: 0
          });
          state.items.push(saved);
          renderDiscover();
          showToast(`Added "${saved.title}" to Watchlist`, 'success');
        } catch (err) {
          showInlineError(err.message || 'Could not save suggestion.');
        }
        return;
      }

      if (action === 'dismiss-suggestion' && catId) {
        try {
          await window.ReelDB.addDismissedId(catId);
          state.dismissedIds.add(catId);
          renderDiscover();
          showToast('Hidden from Discover', '');
        } catch (err) {
          showInlineError(err.message || 'Could not dismiss suggestion.');
        }
      }
    });

    // Delegated Stats / Settings Events
    $('view-stats').addEventListener('click', async (e) => {
      const target = e.target.closest('button');
      if (!target) return;
      const id = target.id;

      if (id === 'btn-toggle-theme') {
        const nextTheme = state.settings.theme === 'dark' ? 'light' : 'dark';
        try {
          state.settings = await window.ReelDB.saveSettings({ theme: nextTheme });
          applyTheme(nextTheme);
          renderStats();
        } catch (err) {
          showInlineError(err.message || 'Could not save theme.');
        }
      } else if (id === 'btn-toggle-thumbs') {
        try {
          state.settings = await window.ReelDB.saveSettings({ loadThumbnails: !state.settings.loadThumbnails });
          renderStats();
          showToast(state.settings.loadThumbnails ? 'Lazy thumbnails enabled' : 'Data Saver mode enabled', 'success');
        } catch (err) {
          showInlineError(err.message || 'Could not update thumbnail setting.');
        }
      } else if (id === 'btn-export-json') {
        handleExportJson();
      } else if (id === 'btn-import-json') {
        $('import-file-input').click();
      } else if (id === 'btn-load-demo-settings') {
        handleLoadDemo();
      } else if (id === 'btn-reset-dismissed-settings') {
        try {
          await window.ReelDB.clearDismissedIds();
          state.dismissedIds.clear();
          renderStats();
          showToast('Dismissed suggestions reset', 'success');
        } catch (err) {
          showInlineError(err.message || 'Could not reset dismissed suggestions.');
        }
      } else if (id === 'btn-clear-all-data') {
        openDialog(
          'Clear entire library?',
          `This removes all ${state.items.length} tracked item(s) permanently. Export a JSON backup first if you want a copy.`,
          [
            { label: 'Cancel', className: '' },
            {
              label: 'Clear All',
              className: 'btn-danger',
              onClick: async () => {
                try {
                  await window.ReelDB.clearItems();
                  state.items = [];
                  renderStats();
                  showToast('Library cleared', '');
                } catch (err) {
                  showInlineError(err.message || 'Could not clear library.');
                }
              }
            }
          ]
        );
      }
    });

    $('import-file-input').addEventListener('change', handleImportFileSelected);

    // Online / Offline indicator
    const syncNetworkBadge = () => {
      const strip = $('offline-strip');
      if (strip) strip.classList.toggle('hidden', navigator.onLine !== false);
    };
    window.addEventListener('online', syncNetworkBadge);
    window.addEventListener('offline', syncNetworkBadge);
    syncNetworkBadge();

    // Keyboard Escape closes modal
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (state.dialogOpen) closeDialog();
        else if (state.itemModalOpen) closeItemModal();
      }
    });
  }

  // Lightweight IntersectionObserver for chunked infinite paging
  function setupIntersectionObserver() {
    if (!('IntersectionObserver' in window)) return;
    const sentinel = $('scroll-sentinel');
    if (!sentinel) return;
    state.intersectionObserver = new IntersectionObserver((entries) => {
      for (let i = 0; i < entries.length; i += 1) {
        if (!entries[i].isIntersecting) continue;
        if (state.activeTab === 'watching' || state.activeTab === 'watchlist' || state.activeTab === 'watched') {
          const total = getFilteredItems().length;
          if (state.renderedCount < total) {
            state.renderedCount += PAGE_SIZE;
            renderLibrary();
          }
        }
      }
    }, { rootMargin: '200px' });
    state.intersectionObserver.observe(sentinel);
  }

  // Expose back button handler for Android WebView shell
  window.handleAndroidBack = () => {
    if (state.dialogOpen) {
      closeDialog();
      return true;
    }
    if (state.itemModalOpen) {
      closeItemModal();
      return true;
    }
    if (state.activeTab !== 'watching') {
      state.activeTab = 'watching';
      renderActiveView();
      window.scrollTo(0, 0);
      return true;
    }
    return false;
  };

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Silently ignore SW errors in restricted WebViews
      });
    }
  }

  // --- Bootstrap ---
  async function bootstrap() {
    bindEvents();
    setupIntersectionObserver();
    registerServiceWorker();

    try {
      const storageInfo = await window.ReelDB.init();
      const [items, dismissed, settings] = await Promise.all([
        window.ReelDB.getAllItems(),
        window.ReelDB.getDismissedIds(),
        window.ReelDB.getSettings()
      ]);
      state.items = items;
      state.dismissedIds = dismissed;
      state.settings = settings;
      applyTheme(settings.theme);

      if (storageInfo.fallback) {
        showInlineError('IndexedDB is unavailable in this browser. Running safely on localStorage fallback.');
      }
    } catch (err) {
      showInlineError(err.message || 'Storage initialization error.');
    }

    renderActiveView();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
