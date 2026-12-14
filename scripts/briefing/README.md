# Weekly Briefing checklist

1. Update `public/briefing.html` with the week's stories, diary and "Week of …" line. For the diary, run `node scripts/briefing/council-diary.mjs --from=<Monday> --papers`: it reads ModernGov's meetings calendar through the relay and prints the `<li>` lines for `briefing-diary` and the `items` for the diary card, plus the last week's committee papers as story leads. Meetings marked MOVED are left out (the calendar doesn't say where they moved to); cancelled ones are listed as cancelled.
2. Copy last week's folder to `public/briefing/<Monday's date>/` and edit `cards.json`. Keep the `og-image` card: change its teaser to this week's headlines.
3. Run `node scripts/briefing/render-cards.cjs public/briefing/<date>`. This renders the social cards and the 1200 × 630 link-preview image, then points `briefing.html`'s og:image and twitter:image tags at the new image. Each week gets a new image URL, so platforms don't keep showing last week's preview.
4. Update `captions.md`, commit, and push to `main`.
5. If the link was already shared on Facebook, refresh the preview in Facebook's Sharing Debugger.
6. Southall Stories digest: save a Southall slice of the Briefing as an unpublished draft on micro.blog (blog `https://southall.micro.blog/`, i.e. southallstories.uk — not the old davidmarsden-test blog). See `southall-stories-example.md` for the format. David adds his note and photo, then publishes once the Briefing is merged.
   Photo: pick one from `southall-photos.json` (David's own photos; read its "about" rules) and put it under the note placeholder with its alt text and caption. To add photos, append entries to that file.

## Email edition
- Subscribers sign up with the form at the top of `briefing.html` (keep the `briefingSignup` form and its script when rewriting the page).
- `netlify/functions/email-dispatch.mjs` (every 15 minutes) reads the live `briefing.html`. When the "Week of …" line changes, it waits 1 hour, then emails that edition once to each Briefing subscriber. Fix slips within the hour after merging; changes made after that only reach the web page.
- The email is built from the page itself (`netlify/lib/briefing-email.mjs`), so keep the page's markup classes (`briefing-meta`, `briefing-section-title`, `briefing-story`, `briefing-sources`, `briefing-interest`, `briefing-diary`).
