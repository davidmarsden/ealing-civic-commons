# Weekly Briefing checklist

1. Update `public/briefing.html` with the week's stories, diary and "Week of …" line.
2. Copy last week's folder to `public/briefing/<Monday's date>/` and edit `cards.json`. Keep the `og-image` card: change its teaser to this week's headlines.
3. Run `node scripts/briefing/render-cards.cjs public/briefing/<date>`. This renders the social cards and the 1200 × 630 link-preview image, then points `briefing.html`'s og:image and twitter:image tags at the new image. Each week gets a new image URL, so platforms don't keep showing last week's preview.
4. Update `captions.md`, commit, and push to `main`.
5. If the link was already shared on Facebook, refresh the preview in Facebook's Sharing Debugger.
6. Southall Stories digest: save a Southall slice of the Briefing as an unpublished draft on micro.blog (blog `https://southall.micro.blog/`, i.e. southallstories.uk — not the old davidmarsden-test blog). See `southall-stories-example.md` for the format. David adds his note and photo, then publishes once the Briefing is merged.
   Photo: pick one from `southall-photos.json` (David's own photos; read its "about" rules) and put it under the note placeholder with its alt text and caption. To add photos, append entries to that file.
