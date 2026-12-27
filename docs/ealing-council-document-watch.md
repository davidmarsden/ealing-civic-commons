# Ealing Council Document Watch

**Status:** first working model  
**Date:** 29 August 2026

Ealing Council publishes a large number of RSS feeds for document-download collections. These feeds are separate from council news RSS and from the formal ModernGov democratic record.

## Why this matters

A document feed can expose primary material — budgets, policies, contracts, housing performance, air-quality reports, Local Plan documents and other records — even when the material is difficult to discover through the council website navigation.

Civic Commons treats these as **official primary-source publishing signals**, not as editorial news.

## Registry

`public/data/ealing-council-downloads.json` records every document-download RSS feed discovered from the council sitemap on 29 August 2026.

The registry deliberately keeps feeds that appear dormant or historical. A stale feed is still useful evidence about the council's information architecture; it should not silently disappear simply because it no longer publishes regularly.

Known historical examples are marked with `statusHint` rather than presented as current.

## Live Document Watch

The first live subset favours document streams with high civic-accountability value:

- council and local decisions;
- budgets and spending;
- strategies, plans and policies;
- climate action;
- tenders and contracts;
- Local Government Pension Scheme;
- housing, housing performance and housing regeneration;
- pollution and air quality;
- planning policy and Local Plan;
- Our neighbourhoods;
- rubbish and recycling;
- transport strategies and plans.

These feeds are fetched in parallel and normalized as one timeline source: **Ealing Council — Document Watch**.

Each item retains the originating council category, canonical document URL, publication date, Civic Commons topics and provenance marker `Ealing Council document RSS`.

## Download pages

Most of the council's document feeds have returned errors since October 2026. `netlify/lib/ealing-download-pages.mjs` reads the council's download category pages instead, twice a day in the background ingest, three at a time. It stops if the site refuses a request and never uses the paid fetcher.

- The pages use the same file numbers and addresses as RSS, so a document keeps one Commons identity whichever way it was found. If both list it, the RSS copy wins because it has a date.
- Only files numbered above 21628, the last one RSS delivered (13 October 2026), count as new.
- The pages give no publication dates. A document is shown as "First seen by the Commons" on a date only if its category page had been read before. Otherwise it is shown as added between 13 October 2026 and the day it was found.
- A document the council takes off its page is dropped from this list. If it was already archived, the archive copy remains.
- The feeds are still tried, and feed alerts still report them as failing.
- These documents are not promoted to the main timeline, because they have no dates.

## Committee papers

The council download feeds do not cover committee papers, so these come from Open Council Network's index of Ealing meetings (`netlify/lib/ocn-meetings.mjs`): up to 8 recent and 10 coming meetings. Only the council's file names and links are used, never OCN's AI text. Dates are meeting dates. The papers are not archived as Commons items. Case hearings (licensing, sub-committees, appeals) list only the council's packs, because their individual papers can be named after residents.

The relay's `/papers` feed is the official alternative; it was empty on 27 December 2026. If it carries papers in January it should replace this source.

## Freshness

For enabled feeds the ingestion diagnostics calculate a simple freshness state from the newest dated item returned:

- `active` — activity within roughly six months;
- `quiet` — last activity between six months and two years;
- `historical` — last activity more than two years ago;
- `empty` — feed fetched successfully but returned no dated items;
- `unavailable` — the feed could not be fetched on that request.

Freshness is descriptive, not a judgement of importance or legal status.

## Deduplication and persistence

Items are deduplicated by canonical URL across enabled document feeds before entering the Civic Commons timeline. Once normalized, they use the same persistent civic-item storage added in PR #25, so an item can remain available after it drops out of the council RSS window.

The original Ealing Council document remains canonical. Civic Commons stores normalized metadata and excerpts, not full copies of publisher documents.

## Next steps

Later iterations can:

- enable additional feeds after reviewing their real activity;
- expose per-feed health/freshness in the public source-health UI;
- connect documents to reporting, places, organisations and democratic events;
- add archive queries by topic/place/source without changing stable item identities;
- preserve historically important but dormant council feeds as part of the civic information record.
