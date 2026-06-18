'use strict';

/* ── Constants ─────────────────────────────────────────────── */
const TWEET_LIMIT   = 280;
const RING_CIRCUMF  = 97.4; // 2 * π * 15.5

/* ── State ─────────────────────────────────────────────────── */
const state = {
  releases:    [],
  filtered:    [],
  activeFilter:'All',
  searchQuery: '',
  loading:     false,
  updatedAt:   null,
};

/* ── DOM Refs ──────────────────────────────────────────────── */
const feed         = document.getElementById('release-feed');
const refreshBtn   = document.getElementById('refresh-btn');
const exportBtn    = document.getElementById('export-btn');
const themeSwitch  = document.getElementById('theme-switch');
const searchInput  = document.getElementById('search-input');
const lastUpdated  = document.getElementById('last-updated');
const totalCount   = document.getElementById('total-count');
const shownCount   = document.getElementById('shown-count');
const filterPills  = document.getElementById('filter-pills');
const modal        = document.getElementById('tweet-modal');
const tweetText    = document.getElementById('tweet-preview-text');
const charDisplay  = document.getElementById('char-count');
const ringFill     = document.getElementById('ring-fill');
const sendTweetBtn = document.getElementById('send-tweet-btn');
const cancelTweet  = document.getElementById('cancel-tweet');
const closeModal   = document.getElementById('close-modal');
const toastArea    = document.getElementById('toast-area');

/* ── Type → colour mapping ─────────────────────────────────── */
const TYPE_COLORS = {
  Feature:     '#10b981',
  Change:      '#f59e0b',
  Issue:       '#ef4444',
  Deprecation: '#a78bfa',
  Security:    '#06b6d4',
  General:     '#64748b',
};

function badgeClass(type) {
  const known = ['Feature','Change','Issue','Deprecation','Security','General'];
  return known.includes(type) ? `badge-${type}` : 'badge-General';
}
function typeColor(type) {
  return TYPE_COLORS[type] || TYPE_COLORS.General;
}

/* ── Toast ─────────────────────────────────────────────────── */
function showToast(message, kind = 'info', icon = 'ℹ️') {
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.innerHTML = `<span>${icon}</span><span>${message}</span>`;
  toastArea.appendChild(t);
  setTimeout(() => t.remove(), 3800);
}

/* ── Skeleton loader ───────────────────────────────────────── */
function renderSkeletons(n = 6) {
  feed.innerHTML = Array.from({length: n}, () => `
    <div class="skeleton-card">
      <div class="skeleton skeleton-line sk-badge"></div>
      <div class="skeleton skeleton-line sk-title"></div>
      <div class="skeleton skeleton-line sk-body1"></div>
      <div class="skeleton skeleton-line sk-body2"></div>
      <div class="skeleton skeleton-line sk-body3"></div>
    </div>
  `).join('');
}

/* ── Fetch releases ─────────────────────────────────────────── */
async function fetchReleases(forceRefresh = false) {
  if (state.loading) return;
  state.loading = true;
  refreshBtn.classList.add('loading');
  refreshBtn.disabled = true;
  renderSkeletons(7);

  try {
    const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
    const res  = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();

    if (json.status === 'error') throw new Error(json.message || 'Unknown error');

    state.releases  = json.data || [];
    state.updatedAt = json.updated_at;
    lastUpdated.textContent = json.updated_at ? `Updated ${json.updated_at}` : '';

    if (json.status === 'warning') {
      showToast(json.message, 'info', '⚠️');
    } else if (forceRefresh) {
      showToast('Feed refreshed successfully!', 'success', '✅');
    }

    buildFilters();
    applyFilter();
  } catch (err) {
    showToast(`Error: ${err.message}`, 'error', '❌');
    feed.innerHTML = `
      <div class="state-card">
        <div class="state-icon">⚠️</div>
        <div class="state-title">Failed to load release notes</div>
        <div class="state-subtitle">${err.message}. Check your connection or try refreshing.</div>
      </div>`;
    totalCount.textContent = '0';
    shownCount.textContent = '0';
  } finally {
    state.loading = false;
    refreshBtn.classList.remove('loading');
    refreshBtn.disabled = false;
  }
}

/* ── Filters ───────────────────────────────────────────────── */
function buildFilters() {
  const types = ['All', ...new Set(state.releases.map(r => r.type).filter(Boolean))];
  filterPills.innerHTML = types.map(t => `
    <button class="pill ${t === state.activeFilter ? 'active' : ''}"
            data-type="${t}">${t}</button>
  `).join('');
  filterPills.querySelectorAll('.pill').forEach(p => {
    p.addEventListener('click', () => {
      state.activeFilter = p.dataset.type;
      filterPills.querySelectorAll('.pill').forEach(x => x.classList.remove('active'));
      p.classList.add('active');
      applyFilter();
    });
  });
}

function applyFilter() {
  const q = state.searchQuery.toLowerCase();
  state.filtered = state.releases.filter(r => {
    const matchType = state.activeFilter === 'All' || r.type === state.activeFilter;
    const matchQ = !q
      || r.date?.toLowerCase().includes(q)
      || r.type?.toLowerCase().includes(q)
      || r.plain_text?.toLowerCase().includes(q);
    return matchType && matchQ;
  });
  totalCount.textContent = state.releases.length;
  shownCount.textContent = state.filtered.length;
  renderFeed();
}

/* ── Render feed ────────────────────────────────────────────── */
function renderFeed() {
  if (!state.filtered.length) {
    feed.innerHTML = `
      <div class="state-card">
        <div class="state-icon">🔍</div>
        <div class="state-title">No results found</div>
        <div class="state-subtitle">Try adjusting your search or filter criteria.</div>
      </div>`;
    return;
  }

  // Group by date
  const grouped = {};
  state.filtered.forEach(r => {
    if (!grouped[r.date]) grouped[r.date] = [];
    grouped[r.date].push(r);
  });

  feed.innerHTML = Object.entries(grouped).map(([date, items], gi) => `
    <div class="date-group" style="animation-delay:${gi * 0.045}s">
      <div class="date-heading">
        <span class="date-label">📅 ${date}</span>
        <span class="date-count">${items.length} update${items.length !== 1 ? 's' : ''}</span>
      </div>
      ${items.map(r => renderCard(r)).join('')}
    </div>
  `).join('');

  // Card click → select/deselect
  feed.querySelectorAll('.release-card').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.btn-tweet') || e.target.closest('.btn-copy') || e.target.closest('.card-link')) return;
      card.classList.toggle('selected');
    });
  });

  // Copy button
  feed.querySelectorAll('.btn-copy').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      copyToClipboard(btn.dataset.plain, btn);
    });
  });

  // Tweet button
  feed.querySelectorAll('.btn-tweet').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openTweetModal(btn.dataset.tweet);
    });
  });
}

function renderCard(r) {
  const color     = typeColor(r.type);
  const safeTweet = (r.tweet_text  || '').replace(/"/g, '&quot;');
  const safePlain = (r.plain_text  || '').replace(/"/g, '&quot;');
  return `
    <div class="release-card" style="--type-color:${color}" data-id="${r.id}">
      <div class="card-header">
        <span class="card-badge ${badgeClass(r.type)}">${r.type || 'Update'}</span>
        <div class="card-body">
          <div class="card-content">${r.content || ''}</div>
        </div>
      </div>
      <div class="card-footer">
        <a class="card-link" href="${r.link || '#'}" target="_blank" rel="noopener">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
            <polyline points="15 3 21 3 21 9"/>
            <line x1="10" y1="14" x2="21" y2="3"/>
          </svg>
          View on docs
        </a>
        <div class="card-actions">
          <button class="btn-copy" data-plain="${safePlain}" aria-label="Copy plain text to clipboard">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="9" y="2" width="6" height="4" rx="1"/>
              <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>
            </svg>
            Copy
          </button>
          <button class="btn-tweet" data-tweet="${safeTweet}" aria-label="Post this update to X">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.253 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
            </svg>
            Post to X
          </button>
        </div>
      </div>
    </div>
  `;
}

/* ── Tweet Modal ────────────────────────────────────────────── */
function openTweetModal(text) {
  tweetText.value = text || '';
  updateCharRing();
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  tweetText.focus();
}

function closeTweetModal() {
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
}

function updateCharRing() {
  const len       = tweetText.value.length;
  const remaining = TWEET_LIMIT - len;

  // Update text
  charDisplay.textContent = remaining;
  charDisplay.classList.toggle('over', remaining < 0);

  // Update SVG ring (stroke-dashoffset: 0 = full, RING_CIRCUMF = empty)
  const progress = Math.min(len / TWEET_LIMIT, 1);
  const offset   = RING_CIRCUMF - progress * RING_CIRCUMF;
  ringFill.style.strokeDashoffset = offset;
  ringFill.classList.toggle('over', remaining < 0);
}

function postTweet() {
  const text = tweetText.value.trim();
  if (!text) return;
  const encoded = encodeURIComponent(text);
  window.open(
    `https://twitter.com/intent/tweet?text=${encoded}`,
    '_blank',
    'noopener,width=600,height=520'
  );
  closeTweetModal();
  showToast('X composer opened!', 'success', '🐦');
}

/* ── Copy to Clipboard ─────────────────────────────── */
async function copyToClipboard(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    const originalHTML = btn.innerHTML;
    btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Copied!`;
    btn.classList.add('copied');
    setTimeout(() => { btn.innerHTML = originalHTML; btn.classList.remove('copied'); }, 2000);
    showToast('Copied to clipboard!', 'success', '📋');
  } catch {
    showToast('Copy failed — try selecting manually.', 'error', '❌');
  }
}

/* ── Export to CSV ───────────────────────────────── */
function exportToCSV() {
  if (!state.filtered.length) {
    showToast('No entries to export.', 'info', 'ℹ️');
    return;
  }
  const esc  = v => `"${(v || '').replace(/"/g, '""')}"`;
  const headers = ['Date', 'Type', 'Plain Text', 'Link'];
  const rows    = state.filtered.map(r =>
    [esc(r.date), esc(r.type), esc(r.plain_text), esc(r.link)].join(',')
  );
  const csv  = [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement('a'), {
    href: url,
    download: `bq-release-notes-${new Date().toISOString().slice(0, 10)}.csv`,
  });
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  const n = state.filtered.length;
  showToast(`Exported ${n} entr${n === 1 ? 'y' : 'ies'} to CSV.`, 'success', '📥');
}

/* ── Event Listeners ─────────────────────────────────── */
refreshBtn.addEventListener('click', () => fetchReleases(true));
exportBtn.addEventListener('click', exportToCSV);

themeSwitch.addEventListener('change', () => {
  document.body.classList.toggle('light-mode', themeSwitch.checked);
  localStorage.setItem('bq-theme', themeSwitch.checked ? 'light' : 'dark');
});

searchInput.addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  applyFilter();
});

tweetText.addEventListener('input', updateCharRing);
sendTweetBtn.addEventListener('click', postTweet);
cancelTweet.addEventListener('click', closeTweetModal);
closeModal.addEventListener('click', closeTweetModal);

modal.addEventListener('click', (e) => {
  if (e.target === modal) closeTweetModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modal.classList.contains('open')) closeTweetModal();
});

/* ── Boot ──────────────────────────────────────────── */
// Restore saved colour theme
if (localStorage.getItem('bq-theme') === 'light') {
  themeSwitch.checked = true;
  document.body.classList.add('light-mode');
}

fetchReleases(false);
