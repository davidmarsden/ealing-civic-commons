const $ = sel => document.querySelector(sel);
const state = { data: null, filters: { topic: 'All', category: 'All', thisWeek: false } };
const timeline = $('#watchTimeline');
const status = $('#watchStatus');
const count = $('#watchCount');

const esc = value => String(value ?? '').replace(/[&<>'\"]/g, ch => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','\"':'&quot;' }[ch]));
const fmtDate = iso => {
  if (!iso) return 'Date unavailable';
  const d = new Date(iso);
  return new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short', year:d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }).format(d);
};
const stableItemKey = id => {
  const bytes = new TextEncoder().encode(String(id ?? ''));
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
};

// The council's download pages give no dates, so say what the Commons does know.
const documentDate = item => {
  if (item.publishedAt) return fmtDate(item.publishedAt);
  if (item.firstSeenAt) return `First seen by the Commons ${fmtDate(item.firstSeenAt)}`;
  if (item.addedAfter) return `Added between ${fmtDate(item.addedAfter)} and ${fmtDate(item.seenAt)}`;
  return fmtDate(null);
};

function populateCategories(items) {
  const select = $('#watchCategory');
  const current = select.value;
  const itemCategories = items.map(item => item.documentCategory).filter(Boolean);
  const diagnosticCategories = (state.data?.diagnostics?.feeds || []).map(feed => feed.label).filter(Boolean);
  const categories = [...new Set([...itemCategories, ...diagnosticCategories])].sort((a,b) => a.localeCompare(b));
  select.innerHTML = '<option value="All">All collections</option>' + categories.map(category => `<option>${esc(category)}</option>`).join('');
  select.value = categories.includes(current) ? current : 'All';
}

function setCategoryFilter(category) {
  state.filters.category = category || 'All';
  $('#watchCategory').value = state.filters.category;
  render();
  document.querySelector('.watch-filters')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function filteredItems() {
  const items = state.data?.items || [];
  const weekAgo = Date.now() - 7 * 86400000;
  return items.filter(item => {
    const topicOk = state.filters.topic === 'All' || (item.topics || []).includes(state.filters.topic);
    const categoryOk = state.filters.category === 'All' || item.documentCategory === state.filters.category;
    const weekOk = !state.filters.thisWeek || Date.parse(item.publishedAt || item.firstSeenAt || '') >= weekAgo;
    return topicOk && categoryOk && weekOk;
  });
}

function bindCategoryButtons(root = document) {
  root.querySelectorAll('[data-watch-category]').forEach(button => button.addEventListener('click', () => setCategoryFilter(button.dataset.watchCategory)));
}

function renderHealth() {
  const papers = state.data?.committeePapers;
  const pages = state.data?.downloadPages;
  $('#watchPages').textContent = pages?.checkedAt ? `Council download pages last read ${fmtDate(pages.checkedAt)}: ${pages.pagesRead} of ${pages.pagesTotal}.` : '';
  const feeds = [...(papers ? [{ label: 'Committee papers', freshness: papers.count ? 'active' : 'unavailable' }] : []), ...(state.data?.diagnostics?.feeds || [])];
  $('#watchHealth').innerHTML = feeds.map(feed => `<div class="watch-health-row"><span class="watch-health-dot ${esc(feed.freshness)}"></span><button class="watch-health-category" type="button" data-watch-category="${esc(feed.label)}">${esc(feed.label)}</button><span class="watch-health-state">${esc(feed.freshness)}</span></div>`).join('');
  bindCategoryButtons($('#watchHealth'));
}

// Committee papers are links to the council's site, not archived Commons items.
function committeePaper(item, places) {
  const upcoming = Date.parse(item.meetingAt) > Date.now();
  return `<article class="item"><div class="item-meta"><span class="source-pill official">Official record</span><div class="item-source">Ealing Council</div><div>${upcoming ? 'For meeting on' : 'Meeting of'} ${esc(fmtDate(item.meetingAt))}</div></div><div><button class="document-category" type="button" data-watch-category="${esc(item.documentCategory)}" title="Show only ${esc(item.documentCategory)}">${esc(item.documentCategory)}</button>${upcoming ? ' <span class="tag">Coming up</span>' : ''}<h3><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a></h3><div class="item-actions"><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Open council document ↗</a><a href="${esc(item.meetingUrl)}" target="_blank" rel="noopener noreferrer">Meeting page ↗</a></div><div class="tags">${places}${(item.topics || []).map(topic => `<span class="tag">${esc(topic)}</span>`).join('')}</div><div class="document-note">Listed through Open Council Network’s index. The paper is on the council’s website.</div></div></article>`;
}

function render() {
  const items = filteredItems();
  count.textContent = `${items.length} document${items.length === 1 ? '' : 's'}`;
  $('#watchThisWeek').textContent = state.filters.thisWeek ? '✓ New this week' : 'New this week';
  if (!items.length) {
    timeline.innerHTML = '<div class="empty">No council documents match these filters.</div>';
    return;
  }
  timeline.innerHTML = items.map(item => {
    const places = item.boroughWide === true
      ? '<span class="tag">Borough-wide</span>'
      : (item.towns || []).map(town => `<span class="tag">${esc(town)}</span>`).join('');
    if (item.meetingAt) return committeePaper(item, places);
    const itemPath = `/items/${stableItemKey(item.id)}`;
    const category = item.documentCategory || 'Council document';
    return `<article class="item"><div class="item-meta"><span class="source-pill official">Official record</span><div class="item-source">Ealing Council</div><div>${esc(documentDate(item))}</div>${item.stale && item.archivedAt ? `<div class="document-note">Archived by the Commons ${esc(fmtDate(item.archivedAt))}</div>` : ''}</div><div><button class="document-category" type="button" data-watch-category="${esc(category)}" title="Show only ${esc(category)} documents">${esc(category)}</button><h3><a href="${esc(itemPath)}">${esc(item.title)}</a></h3>${item.summary ? `<p class="item-summary">${esc(item.summary)}</p>` : ''}<div class="item-actions"><a href="${esc(itemPath)}">Add context →</a><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Open council document ↗</a></div><div class="tags">${places}${(item.topics || []).map(topic => `<span class="tag">${esc(topic)}</span>`).join('')}</div>${item.metadataEnriched ? '<div class="document-note">Description recovered from the linked Ealing Council download page.</div>' : ''}</div></article>`;
  }).join('');
  bindCategoryButtons(timeline);
}

async function load() {
  status.textContent = 'Loading council document feeds…';
  try {
    const response = await fetch('/.netlify/functions/document-watch', { cache:'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.data = await response.json();
    populateCategories(state.data.items || []);
    renderHealth();
    const responding = state.data?.diagnostics?.respondingFeeds ?? 0;
    const enabled = state.data?.diagnostics?.enabledFeeds ?? 0;
    status.textContent = `Updated ${new Intl.DateTimeFormat('en-GB', { hour:'2-digit', minute:'2-digit' }).format(new Date(state.data.generatedAt))} · ${responding}/${enabled} document feeds responding`;
    const fallback = state.data?.archiveFallback;
    const pages = state.data?.downloadPages;
    const pagesCurrent = pages?.checkedAt && Date.now() - Date.parse(pages.checkedAt) < 36 * 3600000;
    if (fallback && !fallback.used && !(state.data.items || []).length) {
      status.textContent = `Ealing Council's document feeds are not working (${responding}/${enabled} responding), and there are no archived documents to show yet.`;
    }
    if (fallback?.used) {
      status.textContent = `Ealing Council's document feeds are not working (${responding}/${enabled} responding). Showing the ${fallback.shown} most recent documents the Commons archived from them earlier, with the date each was archived.`;
      if (pages?.count) status.textContent += pagesCurrent ? ' Newer documents come from the council’s download pages, which give no dates.' : ` Newer documents come from the council’s download pages, last read ${fmtDate(pages.checkedAt)}.`;
    }
    if (fallback && state.data?.committeePapers?.count) status.textContent += ' Committee papers come from a separate source and are up to date.';
    render();
  } catch {
    status.textContent = 'Document Watch is temporarily unavailable.';
    timeline.innerHTML = '<div class="empty">The council document feeds could not be loaded just now.</div>';
  }
}

$('#watchTopic').addEventListener('change', event => { state.filters.topic = event.target.value; render(); });
$('#watchCategory').addEventListener('change', event => { state.filters.category = event.target.value; render(); });
$('#watchThisWeek').addEventListener('click', () => { state.filters.thisWeek = !state.filters.thisWeek; render(); });
$('#watchReset').addEventListener('click', () => {
  state.filters = { topic:'All', category:'All', thisWeek:false };
  $('#watchTopic').value = 'All';
  $('#watchCategory').value = 'All';
  render();
});

load();
