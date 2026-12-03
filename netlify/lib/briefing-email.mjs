// Turn the published Briefing page into an email. The page is the single source of truth:
// whatever is live on /briefing.html is what subscribers receive.
const htmlEscape = (value = '') => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const decode = s => String(s)
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const stripTags = s => decode(String(s).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

// Keep only links, bold and italics, with absolute hrefs and inline styles.
function safeInline(html, origin) {
  return String(html)
    .replace(/<(?!\/?(a|strong|em|b|i)\b)[^>]*>/gi, '')
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>/gi, (_, href) => {
      let abs = decode(href);
      try { abs = new URL(abs, origin).href; } catch { /* keep as is */ }
      return `<a href="${htmlEscape(abs)}" style="color:#1f5b42">`;
    })
    .replace(/<(strong|em|b|i)\b[^>]*>/gi, '<$1>')
    .replace(/\s+/g, ' ')
    .trim();
}

function linksAsText(html) {
  return String(html).replace(/<a\b[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gi, (_, href, label) => `${stripTags(label)} (${decode(href)})`);
}

export function parseBriefing(html, origin) {
  const meta = html.match(/<p class="briefing-meta">([\s\S]*?)<\/p>/);
  const edition = meta ? stripTags(meta[1]).split('·')[0].trim() : null; // e.g. "Week of 30 November 2026"
  const body = (html.match(/<section class="briefing-body">([\s\S]*?)<div class="briefing-about">/) || [])[1] || '';

  const sections = [];
  const diary = [];
  const tokens = body.split(/(?=<h2 class="briefing-section-title">)/);
  for (const chunk of tokens) {
    const title = chunk.match(/<h2 class="briefing-section-title">([\s\S]*?)<\/h2>/);
    if (!title) continue;
    const section = { title: stripTags(title[1]), stories: [] };
    for (const [, art] of chunk.matchAll(/<article class="briefing-story"[^>]*>([\s\S]*?)<\/article>/g)) {
      const h = art.match(/<h2>([\s\S]*?)<\/h2>/);
      const story = { title: h ? stripTags(h[1]) : '', tags: [...art.matchAll(/<div class="briefing-tags">([\s\S]*?)<\/div>/g)].flatMap(([, t]) => [...t.matchAll(/<span>([\s\S]*?)<\/span>/g)].map(m => stripTags(m[1]))), paras: [], interest: null, sources: null };
      for (const [, attrs, inner] of art.matchAll(/<p([^>]*)>([\s\S]*?)<\/p>/g)) {
        if (/briefing-sources/.test(attrs)) story.sources = inner;
        else if (/briefing-interest/.test(attrs)) story.interest = inner;
        else story.paras.push(inner);
      }
      section.stories.push(story);
    }
    const ul = chunk.match(/<ul class="briefing-diary"[^>]*>([\s\S]*?)<\/ul>/);
    if (ul) for (const [, li] of ul[1].matchAll(/<li>([\s\S]*?)<\/li>/g)) diary.push({ section: section.title, html: li });
    sections.push(section);
  }
  return { edition, sections, diary, origin };
}

export function briefingEmail(parsed, unsubscribeUrl) {
  const { edition, sections, diary, origin } = parsed;
  const pageUrl = `${origin}/briefing.html`;
  const subject = `The Briefing: ${edition ? edition.replace(/^Week of /, 'week of ') : 'this week in Ealing'}`;

  const html = [];
  const text = [];
  html.push(`<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#18221d;line-height:1.55;max-width:640px;margin:0 auto;padding:8px">`);
  html.push(`<p style="font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#1f5b42;margin:0">The Briefing · Ealing Civic Commons</p>`);
  html.push(`<h1 style="font-family:Georgia,serif;font-size:32px;line-height:1.1;margin:8px 0 4px">This week in Ealing</h1>`);
  html.push(`<p style="color:#68726c;margin:0 0 4px">${htmlEscape(edition || '')}</p>`);
  html.push(`<p style="margin:0 0 20px"><a href="${htmlEscape(pageUrl)}" style="color:#1f5b42">Read it on the web and choose your town</a></p>`);
  text.push('THE BRIEFING · EALING CIVIC COMMONS', 'This week in Ealing', edition || '', `Read it on the web: ${pageUrl}`, '');

  for (const section of sections) {
    const sectionDiary = diary.filter(d => d.section === section.title);
    if (!section.stories.length && !sectionDiary.length) continue;
    html.push(`<h2 style="font-size:13px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#1f5b42;border-top:2px solid #18221d;padding-top:12px;margin:28px 0 4px">${htmlEscape(section.title)}</h2>`);
    text.push(section.title.toUpperCase(), '');
    for (const s of section.stories) {
      html.push(`<div style="padding:12px 0 16px;border-bottom:1px solid #d9d8cf">`);
      if (s.tags.length) html.push(`<p style="font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#68726c;margin:0">${htmlEscape(s.tags.join(' · '))}</p>`);
      html.push(`<h3 style="font-family:Georgia,serif;font-size:21px;line-height:1.25;margin:4px 0 8px">${htmlEscape(s.title)}</h3>`);
      text.push(s.title);
      for (const p of s.paras) {
        html.push(`<p style="margin:0 0 8px">${safeInline(p, origin)}</p>`);
        text.push(stripTags(linksAsText(p)));
      }
      if (s.interest) {
        html.push(`<p style="font-size:14px;color:#68726c;border-left:3px solid #b25a26;padding:2px 10px;margin:0 0 8px">${safeInline(s.interest, origin)}</p>`);
        text.push(stripTags(linksAsText(s.interest)));
      }
      if (s.sources) {
        html.push(`<p style="font-size:14px;color:#68726c;margin:0">${safeInline(s.sources, origin)}</p>`);
        text.push(stripTags(linksAsText(s.sources)));
      }
      html.push('</div>');
      text.push('');
    }
    if (sectionDiary.length) {
      html.push('<ul style="padding-left:18px;margin:8px 0">');
      for (const d of sectionDiary) {
        html.push(`<li style="margin:0 0 8px">${safeInline(d.html, origin)}</li>`);
        text.push(`- ${stripTags(linksAsText(d.html))}`);
      }
      html.push('</ul>');
      text.push('');
    }
  }

  html.push(`<hr style="border:0;border-top:1px solid #d9d8cf;margin:28px 0 12px">`);
  html.push(`<p style="font-size:14px;color:#68726c">Spotted something we missed, or got wrong? <a href="${htmlEscape(origin)}/#submit-source" style="color:#1f5b42">Tell us</a>. The original publishers remain the source for every story.</p>`);
  html.push(`<p style="font-size:13px;color:#68726c">You're getting this because you signed up for The Briefing at ealing.civiccommons.co.uk. No open or click tracking. <a href="${htmlEscape(unsubscribeUrl)}" style="color:#1f5b42">Unsubscribe</a>.</p>`);
  html.push('</div>');
  text.push('---', `Spotted something we missed? ${origin}/#submit-source`, 'No open or click tracking.', `Unsubscribe: ${unsubscribeUrl}`);

  return { subject, html: html.join(''), text: text.join('\n') };
}
