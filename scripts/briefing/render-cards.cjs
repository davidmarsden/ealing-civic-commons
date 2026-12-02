// Render social cards for a Briefing edition.
// Usage: node scripts/briefing/render-cards.cjs public/briefing/2026-11-30
// Reads <dir>/cards.json and writes 1080x1350 PNGs to <dir>/cards/ (type "og": a 1200x630 link-preview image).
// If there is an "og" card, also points public/briefing.html's og:image/twitter:image at it.
// Uses the Playwright + Chromium available in the dev environment (not a site dependency).
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const dir = path.resolve(process.argv[2] || '.');
const spec = JSON.parse(fs.readFileSync(path.join(dir, 'cards.json'), 'utf8'));
const outDir = path.join(dir, 'cards');
fs.mkdirSync(outDir, { recursive: true });
// The site's rooted-oak badge (same as the header lockup).
const logoUri = 'data:image/webp;base64,' + fs.readFileSync(path.resolve(__dirname, '../../public/brand/ealing-oak-approved.webp')).toString('base64');

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const css = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1080px; height: 1350px; }
  body { font-family: "Inter", "Helvetica Neue", Arial, sans-serif; color: #18221d; background: #f6f4ee; }
  .card { position: relative; width: 1080px; height: 1350px; padding: 84px 84px 190px; display: flex; flex-direction: column; }
  .main { flex: 1; display: flex; flex-direction: column; justify-content: center; }
  .dark { background: #173f30; color: #f6f4ee; }
  .top { display: flex; align-items: center; justify-content: space-between; font-size: 26px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #1f5b42; }
  .dark .top { color: #c6dfd2; }
  .tag { display: inline-block; margin-top: 0; font-size: 28px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #68726c; border: 2px solid #d9d8cf; border-radius: 8px; padding: 8px 16px; align-self: flex-start; }
  .stat { margin-top: 44px; font-family: Georgia, serif; font-weight: 700; font-size: 150px; line-height: 1; color: #b25a26; letter-spacing: -.02em; }
  .stat.long { font-size: 104px; }
  h1 { font-family: Georgia, serif; font-size: 84px; line-height: 1.06; letter-spacing: -.01em; margin-top: 40px; }
  .body { font-size: 46px; line-height: 1.38; margin-top: 34px; color: #2c3630; }
  .dark .body { color: #d7dfda; }
  .foot { position: absolute; left: 84px; right: 84px; bottom: 56px; display: flex; align-items: center; justify-content: space-between; border-top: 3px solid currentColor; padding-top: 24px; font-size: 26px; }
  .lockup { display: flex; align-items: center; gap: 18px; white-space: nowrap; }
  .lockup img { width: 72px; height: 72px; border-radius: 50%; object-fit: cover; display: block; }
  .lockup .div { width: 2px; height: 54px; background: currentColor; opacity: .45; }
  .lockup .words { display: grid; line-height: 1; }
  .lockup .name { font-family: Georgia, 'Times New Roman', serif; font-size: 30px; font-weight: 500; letter-spacing: .085em; }
  .lockup .strap { margin-top: 8px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; column-gap: 10px; font-size: 16px; font-weight: 700; letter-spacing: .2em; text-transform: uppercase; color: #1f5b42; }
  .dark .lockup .strap { color: #c6dfd2; }
  .lockup .strap i { height: 2px; background: currentColor; opacity: .75; }
  .foot .src { color: #68726c; text-align: right; max-width: 470px; font-size: 23px; line-height: 1.3; }
  .dark .foot .src { color: #c6dfd2; }
  .cover h1 { font-size: 120px; margin-top: 0; }
  .cover .edition { font-size: 32px; margin-top: 18px; color: #c6dfd2; }
  .list { margin-top: 56px; list-style: none; }
  .list li { font-size: 42px; line-height: 1.3; padding: 18px 0 18px 44px; border-top: 1px solid rgba(246,244,238,.25); position: relative; }
  .list li::before { content: "→"; position: absolute; left: 0; color: #e5a676; }
  .diary li { display: grid; grid-template-columns: 360px 1fr; gap: 20px; padding: 28px 0; border-top: 2px solid #d9d8cf; font-size: 40px; line-height: 1.3; list-style: none; }
  .diary li b { color: #1f5b42; }
  .note { margin-top: 36px; font-size: 34px; color: #68726c; }
  .url { margin-top: 60px; font-size: 44px; font-weight: 800; color: #e5a676; word-break: break-all; }
  .cta { margin-top: 40px; font-size: 36px; color: #c6dfd2; }
  .og { width: 1200px; height: 630px; padding: 56px 64px 130px; }
  .og h1 { font-size: 92px; margin-top: 0; }
  .og .edition { font-size: 30px; margin-top: 14px; color: #c6dfd2; }
  .og .teaser { margin-top: 30px; font-size: 32px; line-height: 1.35; color: #e5a676; }
  .og .foot { left: 64px; right: 64px; bottom: 40px; padding-top: 20px; }
`;

const lockup = `<div class="lockup"><img src="${logoUri}" alt=""><span class="div"></span><span class="words"><span class="name">CIVIC COMMONS</span><span class="strap"><i></i>Ealing<i></i></span></span></div>`;

function foot(src) {
  return `<div class="foot">${lockup}${src ? `<div class="src">Source: ${esc(src)}</div>` : ''}</div>`;
}

function render(card) {
  const top = `<div class="top"><span>The Briefing</span><span>${esc(spec.edition)}</span></div>`;
  if (card.type === 'cover') {
    return `<div class="card dark cover">${top}<div class="main"><h1>${esc(card.title)}</h1><div class="edition">What’s happening in the borough’s seven towns</div><ul class="list">${card.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>${foot('')}</div>`;
  }
  if (card.type === 'og') {
    return `<div class="card dark og"><div class="top"><span>Ealing · Weekly</span><span>${esc(spec.edition)}</span></div><div class="main"><h1>${esc(card.title)}</h1><div class="edition">${esc(card.subtitle)}</div><p class="teaser">${esc(card.teaser)}</p></div><div class="foot">${lockup}<div class="src">${esc(spec.url)}</div></div></div>`;
  }
  if (card.type === 'diary') {
    return `<div class="card">${top}<div class="main"><h1 style="margin-top:0">${esc(card.title)}</h1><ul class="diary" style="margin-top:56px">${card.items.map(([when, what]) => `<li><b>${esc(when)}</b><span>${esc(what)}</span></li>`).join('')}</ul><p class="note">${esc(card.note)}</p></div>${foot('Ealing Council (ModernGov)')}</div>`;
  }
  if (card.type === 'end') {
    return `<div class="card dark">${top}<div class="main"><h1 style="font-size:104px;margin-top:0">${esc(card.title)}</h1><p class="body">${esc(card.body)}</p><p class="url">${esc(spec.url)}</p><p class="cta">${esc(card.cta)}</p></div>${foot('')}</div>`;
  }
  const long = String(card.stat).length > 10 ? ' long' : '';
  return `<div class="card">${top}<div class="main"><span class="tag">${esc(card.tag)}</span><div class="stat${long}">${esc(card.stat)}</div><h1>${esc(card.headline)}</h1><p class="body">${esc(card.body)}</p></div>${foot(card.source)}</div>`;
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  for (const card of spec.cards) {
    const [w, h] = card.type === 'og' ? [1200, 630] : [1080, 1350];
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css} html, body { width: ${w}px; height: ${h}px; }</style></head><body>${render(card)}</body></html>`);
    const overflow = await page.evaluate(() => {
      const c = document.querySelector('.card'); const f = document.querySelector('.foot');
      const last = document.querySelector('.main') ? [...document.querySelector('.main').children].pop() : null;
      return last && f ? last.getBoundingClientRect().bottom > f.getBoundingClientRect().top - 10 : false;
    });
    if (overflow) console.warn(`WARNING: ${card.id} text runs into the footer`);
    await page.screenshot({ path: path.join(outDir, `${card.id}.png`) });
    console.log('wrote', card.id);
  }
  await browser.close();

  // Point the Briefing page's link-preview tags at this edition's image, so each week gets a fresh URL.
  const og = spec.cards.find(c => c.type === 'og');
  if (og) {
    const pagePath = path.resolve(__dirname, '../../public/briefing.html');
    const rel = path.relative(path.resolve(__dirname, '../../public'), path.join(outDir, `${og.id}.png`)).split(path.sep).join('/');
    const img = `https://${spec.url.split('/')[0]}/${rel}`;
    const alt = `The Briefing, ${spec.edition.replace(/^W/, 'w')}: what's happening in Ealing's seven towns, in plain English.`;
    let html = fs.readFileSync(pagePath, 'utf8');
    html = html
      .replace(/(<meta property="og:image" content=")[^"]*/, `$1${img}`)
      .replace(/(<meta name="twitter:image" content=")[^"]*/, `$1${img}`)
      .replace(/(<meta property="og:image:alt" content=")[^"]*/, `$1${alt}`);
    fs.writeFileSync(pagePath, html);
    console.log('updated briefing.html preview image ->', img);
  }
})();
