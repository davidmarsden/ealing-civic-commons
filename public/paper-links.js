// Links to a meeting's own council papers, for items that carry them.
const esc = value => String(value ?? '').replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));

export function paperLinks(item) {
  const papers = (Array.isArray(item?.papers) ? item.papers : []).filter(paper => /^https:\/\//.test(paper?.url || ''));
  if (!papers.length) return '';
  return `<p class="item-papers"><strong>Council papers:</strong> ${papers.map(paper => `<a href="${esc(paper.url)}" target="_blank" rel="noopener noreferrer">${esc(paper.title)} ↗</a>`).join(' · ')}</p>`;
}
