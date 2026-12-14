# Southall & Ealing Civic Commons
## Source Register — v0.4

**Date:** 9 September 2026  
**Status:** Audited operational register plus borough civic-source census  
**Coverage:** Ealing's seven distinct towns/areas — **Acton, Ealing, Greenford, Hanwell, Northolt, Perivale and Southall**.

This version fixes an ambiguity in v0.3. The previous register used one status column for several different things: whether a source had been discovered, whether a usable feed/page had been verified, and whether Civic Commons was actually ingesting it. Those are now separated.

The implementation code and public source-health output are authoritative for **live ingestion**. This document is the human-readable register.

### Status model

- **INGESTING** — configured in the live Civic Commons aggregation path. A source may still be temporarily unhealthy upstream; operational health is reported separately.
- **VERIFIED** — a usable first-party feed or public-page integration has been checked, but the source is not currently configured for live ingestion.
- **CANDIDATE** — plausible source or endpoint discovered; still requires technical/editorial verification.
- **PARTNER** — valuable current source where a direct relationship or publishing bridge is preferable to scraping.
- **REFERENCE** — useful organisation, dataset or civic context source, but not a routine timeline publisher.
- **SOCIAL-ONLY** — primarily available through Facebook/X/Ning or similar closed/social publishing; do not depend on it as core infrastructure.
- **STALE/HISTORIC** — useful for civic memory but not dependable as a current source.
- **CHECK** — current publishing status still needs investigation.

`INGESTING` describes configuration, not a guarantee that an upstream site is healthy at every request. Source-health diagnostics exist precisely because live publishers can fail, block automation or change format.

---

# 1. Audited live source set

The following named source surfaces are configured in the current live aggregation path or in a dedicated adapter invoked by it. Some filtered or living-page sources may legitimately return zero current items; they are still operationally configured and therefore count as `INGESTING`.

| Source | Geography | Type | Integration | Status |
|---|---|---|---|---|
| Southall Stories | Southall | Independent journalism | Native RSS / Micro.blog | **INGESTING** |
| Community Powered Reporting | Southall | Community journalism | Native RSS | **INGESTING** |
| The Neighbours’ Paper | Borough-wide | Local publication | Native RSS: `https://neighbourspaper.org/feed/` | **INGESTING** |
| Southall Residents Alliance | Southall | Residents / campaign | Native RSS | **INGESTING** |
| Southall Transition | Southall | Community / sustainability | Native RSS | **INGESTING** |
| Ealing Matters | Borough-wide | Civic alliance | Native RSS | **INGESTING** |
| Ealing Civic Society | Borough-wide | Civic / conservation / planning | Native WordPress RSS | **INGESTING** |
| West Ealing Neighbours | Ealing | Community publisher | Native RSS | **INGESTING** |
| Ealing Transition | Ealing | Sustainability / community | Native RSS | **INGESTING** |
| East Acton Golf Links Residents’ Association | Acton | Residents / planning | WordPress RSS | **INGESTING** |
| EALING.NEWS | Borough-wide | Local journalism | Main WordPress RSS filtered conservatively for civic/public-interest material; routine sport, food/drink, reviews, event listings and commercial promotion excluded; Opinion retained with an explicit content label | **INGESTING** |
| Ealing Council — ModernGov | Borough-wide | Official democratic record | Official RSS transported through a public feed-reader bridge because direct server-to-server access is blocked | **INGESTING** |
| Ealing Council — News | Borough-wide | Official publishing | Official council RSS, with category feeds used for topic enrichment | **INGESTING** |
| Ealing Culture | Borough-wide plus publisher town/cross-boundary metadata | Official cultural publishing / civic context | Public WordPress REST API. News is surfaced as official-source material; events require explicit civic/community relevance. Venue and Creative Directory collections are retained as reference data only, not public Commons directories or automatic civic profiles. `Boroughwide` remains source metadata; `Park Royal` remains cross-boundary rather than an eighth Ealing town. | **INGESTING** |
| Ealing Council — YouTube | Borough-wide | Official publishing / video | YouTube Atom | **INGESTING** |
| Southall Black Sisters — YouTube | Southall | Organisation / campaign / video | YouTube Atom | **INGESTING** |
| London Assembly — YouTube | Borough-wide relevance | Official publishing / video | YouTube Atom | **INGESTING** |
| ExposureBox — YouTube | Borough-wide | Independent local journalism / video | YouTube Atom from the ExposureBox channel; videos retain publisher attribution and are surfaced as video items | **INGESTING** |
| ECI Southall — YouTube | Southall | Political organisation / campaign / video | YouTube Atom from the ECI Southall channel; political claims remain attributable to the publisher | **INGESTING** |
| ECI Ealing — YouTube | Borough-wide | Political organisation / campaign / video | YouTube Atom from the ECI Ealing channel; political claims remain attributable to the publisher | **INGESTING** |
| Clean Air for Southall and Hayes — YouTube | Southall / Hayes | Environment / community campaign / video | YouTube Atom using verified channel ID; campaign claims remain attributable to the publisher | **INGESTING** |
| Southall — YouTube | Southall | Community / local video | YouTube Atom from the Southall channel; retained as a local civic-memory/community-video source | **INGESTING** |
| Young Ealing Foundation — YouTube | Borough-wide | Voluntary sector / youth / video | YouTube Atom from Young Ealing Foundation; charity and youth-sector material retains publisher attribution | **INGESTING** |
| Cap The Towers — YouTube | Borough-wide | Planning / housing campaign / video | YouTube Atom from Cap The Towers; campaign claims remain attributable to the publisher | **INGESTING** |
| Open Council Network — Ealing | Borough-wide | Independent civic data / analysis | Conservative public-page bridge; richer API/partnership remains desirable | **INGESTING** |
| The View from W5 | Ealing | Independent newsletter | Substack RSS | **INGESTING** |
| MySouthall | Southall | Newsletter / campaigning | Substack RSS | **INGESTING** |
| Southall Speaks | Southall | Independent local publication / community voice | Substack RSS via additional-source module | **INGESTING** |
| Vicious Ealing Council | Borough-wide | Independent civic commentary / campaign | WordPress RSS with public-page fallback; publisher claims remain attributable to the publisher | **INGESTING** |
| Visit Southall — News | Southall | Local news / information publication | Source-specific adapter over dated first-party news pages | **INGESTING** |
| Positive Greenford | Greenford | Hyperlocal publishing | Native RSS | **INGESTING** |
| Ealing Wildlife Group | Borough-wide | Environment / community | RSS with dated-blog fallback | **INGESTING** |
| This Is Ealing | Borough-wide | Independent local publication (events, businesses, civic stories) | Substack RSS (added Dec 2026) | **INGESTING** |
| Ealing Today (Neighbour Net) | Borough-wide | Local news, events and local democracy reporting | RSS; `#pages/…` article links kept as the item address (single-page app) (added Dec 2026) | **INGESTING** |
| Around Ealing | Borough-wide | Official council publication | RSS; publisher town categories retained as place metadata | **INGESTING** |
| Visions for Northolt | Northolt | Official regeneration/project publishing | Source-specific dated-page adapter | **RETIRED** (14 Dec 2026): site returning HTTP 503 "temporarily disabled" since 23 Nov 2026; archived entries kept |
| Stop The Towers — Campaign News | Ealing | Planning / development campaign | Source-specific adapter; older material retained for civic memory | **INGESTING** |
| Friends of the Victoria Hall — Chronology | Ealing | Civic / heritage campaign | Source-specific chronology adapter | **INGESTING** |
| Metropolitan Police — Ealing | Borough-wide | Official public-safety publishing | Official newsroom / neighbourhood material filtered for Ealing relevance | **INGESTING** |
| Ealing Citizens / Citizens UK | Borough-wide | Community organising | West London archive filtered for explicit Ealing relevance | **INGESTING** |
| London Assembly — Press releases | London-wide, filtered for Ealing relevance | Official record | London Assembly RSS filtered for named Ealing places, representatives and locally significant institutions | **INGESTING** |
| London Assembly — Current investigations | London-wide, filtered for Ealing relevance | Official record | London Assembly RSS filtered for explicit Ealing relevance | **INGESTING** |
| London Assembly — Publications | London-wide, filtered for Ealing relevance | Official record | London Assembly RSS filtered for explicit Ealing relevance | **INGESTING** |
| City Hall — Housing and land publications | London-wide, filtered for Ealing relevance | Official record | City Hall RSS filtered for explicit Ealing relevance | **INGESTING** |
| City Hall — Planning publications | London-wide, filtered for Ealing relevance | Official record | City Hall RSS filtered for explicit Ealing relevance | **INGESTING** |
| City Hall — Environment and climate publications | London-wide, filtered for Ealing relevance | Official record | City Hall RSS filtered for explicit Ealing relevance | **INGESTING** |
| Warren Farm Nature Reserve — Blog | Southall / Hanwell | Organisation / campaign | Dated first-party blog adapter | **INGESTING** |
| Southall Black Sisters — News | Southall | Organisation / campaign | First-party news-page adapter with archive support | **INGESTING** |
| Southall Black Sisters — Submissions & campaigns | Southall | Organisation / campaign | First-party campaigns/submissions adapter with archive support | **INGESTING** |
| Ealing and Hounslow CVS — Ealing news | Borough-wide | Organisation / voluntary sector | Dated first-party community-page adapter | **INGESTING** |
| Ealing Friends of the Earth — Current news | Borough-wide | Organisation / campaign | Content-hashed living-publication section | **INGESTING** |
| The Monitoring Group — The Drum | Borough / west London relevance | Organisation / campaign | Content-hashed living-publication section | **INGESTING** |
| Ealing Community Independents — Current publication | Borough-wide | Political organisation / campaign | Content-hashed living-publication section | **INGESTING** |
| LAGER Can — Blog | Borough-wide | Environmental community organisation | Dated first-party blog adapter; only the blog is ingested because the current homepage contains unrelated spam text | **INGESTING** |
| Ealing Labour — News | Borough-wide | Political organisation / campaign | First-party publication page; political claims remain attributable to Ealing Labour | **INGESTING** |
| Ealing Conservatives — News | Borough-wide | Political organisation / campaign | First-party local news/publication page; same political-source treatment as other parties | **INGESTING** |
| Ealing Green Party — News | Borough-wide | Political organisation / campaign | First-party news page; same political-source treatment as other parties | **INGESTING** |
| Ealing Liberal Democrats — News | Borough-wide | Political organisation / campaign | First-party local news page; same political-source treatment as other parties | **INGESTING** |
| Rupa Huq MP — News | Ealing / Acton | Elected representative / political publishing | Dated first-party article links from the MP’s website; political claims remain attributable to the publisher and current office metadata remains anchored to Parliament | **INGESTING** |
| Southall Community Alliance | Southall | Community alliance / charity | First-party WordPress RSS feed (article pages carry no dates of their own) | **INGESTING** |
| Bedford Park Society | Acton | Conservation / residents | First-party Society news/publication section; article metadata used for dates and scoped content | **INGESTING** |
| Sri Guru Singh Sabha Southall — civic/community video | Southall | Community / faith / video | YouTube Atom filtered for civic/community material and excluding routine worship livestreams | **INGESTING** |
| Metropolitan Police — Ealing-relevant video | Borough-wide | Official record / video | Metropolitan Police YouTube Atom filtered for explicit Ealing-area terms | **INGESTING** |
| Ealing Synagogue — civic/community updates | Ealing | Community / faith | First-party page filtered for civic/community material | **INGESTING** |
| St Anselm’s Catholic Church Southall — civic/community updates | Southall | Community / faith | First-party page filtered for civic/community material | **INGESTING** |
| St John’s Southall Green — community outreach | Southall | Community / faith | Living first-party events/outreach section | **INGESTING** |
| West London College — Ealing/Southall civic news | Ealing / Southall | Community / education | College news filtered for explicit civic/local relevance | **INGESTING** |
| Villiers High School — civic/community bulletin | Southall | Community / education | School bulletin filtered for explicit civic/community relevance | **INGESTING** |

This table is intended to enumerate the named configured source surfaces, not merely the modules that contain them. The public source-health panel remains the quickest way to see whether each source is healthy, empty, blocked or failing at a particular moment.

---

# 2. Sources that were previously easy to misread

This is the part of the register most affected by the v0.3 status ambiguity.

| Source | v0.3 wording | Audited v0.4 status | Note |
|---|---|---|---|
| **EALING.NEWS — Southall** | `LIKELY` with candidate tag feed | **INGESTING** | The original Southall tag-feed idea was superseded by a borough-wide filtered integration using `https://www.ealing.news/feed/`. Civic-interest filtering and town tagging happen inside Civic Commons rather than trusting a single publisher tag. |
| **Ealing Council — News** | Not clearly distinguished from EALING.NEWS in the census narrative | **INGESTING** | Separate official source: `https://www.ealing.gov.uk/rss/news`, plus council category RSS enrichment. |
| **Ealing Civic Society** | `LIKELY` | **INGESTING** | Current code uses `https://ealingcivicsociety.org/feed/`. |
| **The Neighbours’ Paper** | `CHECK` | **INGESTING** | Current code uses `https://neighbourspaper.org/feed/`. |
| **Open Council Network — Ealing** | `PARTNER` | **INGESTING** | Public-page bridge is live now; an API/public-interest partnership would be an enhancement rather than the first integration. |
| **Southall Speaks** | `READY` | **INGESTING** | Live through the additional Southall-source module. |
| **Visit Southall — News** | `READY` | **INGESTING** | Live through its source-specific adapter. |
| **Vicious Ealing Council** | `READY` | **INGESTING** | Live through RSS/fallback handling. |
| **Stop The Towers** | `READY` | **INGESTING** | Live through a dedicated campaign-news adapter. |
| **Friends of the Victoria Hall** | `READY` | **INGESTING** | Live through a dedicated chronology adapter. |
| **Bedford Park Society** | `READY` / later `VERIFIED` | **INGESTING** | Current first-party Society publishing surface is now wired into live source health and aggregation. |
| **Southall Community Alliance** | `PARTNER` | **INGESTING** | Current 2026 first-party news is now extracted directly; a partnership could still improve the publishing bridge. |
| **Norwood Green Residents’ Association** | `PARTNER` | **RETIRED** (14 Oct 2026) | The homepage no longer links any news and the feed's only post is from 2021; removed from ingestion (#167). |
| **Hanwell Community Forum** | `PARTNER` | **RETIRED** (15 Oct 2026) | The forum is defunct and its site unreachable; removed from ingestion. |

The key rule from now on is simple: **READY/VERIFIED must never be used as a synonym for INGESTING.**

---

# 3. Verified or candidate publishing sources not currently in the audited live set

| Source | Geography | Type | Status | Integration / notes |
|---|---|---|---|---|
| Asian Standard — Southall | Southall | Regional/local journalism | **VERIFIED** | Category RSS was previously verified, but it is not present in the current audited live source configuration. Re-test before enabling. |
| Central Acton Neighbourhood Forum | Acton | Neighbourhood planning | **PARTNER** | Active news pages; feed/integration still needs a deliberate choice. |
| Churchfield Community Association | Acton | Community / planning | **PARTNER** | Active source; feed requires technical/manual check. |
| Church Avenue Residents’ Association | Ealing | Residents | **CANDIDATE** | Blogger site; Atom/RSS likely, endpoint still to verify. |
| Hanger Hill (East) Residents’ Association | Ealing | Residents / planning | **PARTNER** | Active site; native feed unclear. |
| Hanger Hill Garden Estate Residents’ Association | Ealing | Residents / conservation | **PARTNER** | Site/news present; RSS not yet verified. |
| Grand Union Alliance | Multi-area canal corridor | Environment / planning / community | **PARTNER** | Potentially relevant across Greenford, Southall and Old Oak. |
| Deirdre Costigan MP — personal site | Ealing Southall | Elected representative / political publishing | **REFERENCE** | First-party site confirmed, but it still contains stale 2024 candidate/“next MP” copy. Parliament is authoritative for her current MP status; verify a safely dated current publication surface before live ingestion. |
| James Murray MP — personal site | Ealing North | Elected representative / political publishing | **REFERENCE** | First-party site confirmed and useful for biography/contact/campaign context; no dependable fresh dated publication listing has yet been verified. |
| Peter Mason — personal site | Borough-wide / Southall Green | Elected representative / political publishing | **REFERENCE** | First-party personal site confirmed. Current council leadership is verified against Ealing Council/ModernGov; no dependable dated publication stream has yet been verified from the personal site. |
| Planning-Records.uk — Ealing | Borough-wide | Independent planning data / archive comparator | **REFERENCE** | Searchable Ealing planning records with downloadable CSV/Parquet and UPRN-linked histories. Useful for backfill and cross-checking, but may lag PAM and is not authoritative. |
| Planning Atlas — Ealing | Borough-wide | Independent planning analysis / reference | **REFERENCE** | Rich application, officer, committee, appeal and site-history context. Useful as an analysis/reference layer; some features are subscription-gated and PAM remains canonical. |

This table is intentionally conservative. A source is not promoted to `INGESTING` merely because a feed exists.

---

# 4. Wider civic-organisations census

The detailed borough census assembled in v0.3 remains useful for discovery and coverage analysis. It includes residents' associations, neighbourhood forums, conservation panels, tenant/resident bodies, environmental and allotment groups, arts/cultural campaigns, development campaigns, accessibility groups and community alliances.

See the historical census in [Source Register v0.3](/documents/source-register-v0.3.html). Its organisation list remains useful; **its old READY/LIKELY/PARTNER status column should no longer be read as operational ingestion state**.

Future additions from that census should pass through four separate decisions:

1. **Discovery** — is the organisation/source current and relevant?
2. **Verification** — is there a dependable first-party feed/page/API/bridge?
3. **Editorial fit** — should this material enter the main timeline, Document Watch, civic memory, or remain reference-only?
4. **Integration** — has it actually been added to the production aggregation path and source-health output?

Only step 4 earns `INGESTING`.

---

# 5. Geographic coverage

Coverage remains uneven. Acton and Ealing have dense civic-source networks. Southall now has a much healthier mixed source set spanning independent reporting, community publishing, residents/campaign groups and official records. Greenford has improved with Positive Greenford; Northolt lost its project source when Visions for Northolt was retired (site disabled since November 2026). Hanwell now has a dedicated Community Forum source as well as Warren Farm coverage.

**Perivale remains the clearest geographic publishing gap.** Hanwell is improved but still deserves further routine first-party source discovery, particularly if the Community Forum's upstream publishing becomes intermittent.

A thin register must not be interpreted as thin civic life. Gaps should trigger deliberate discovery and partnership work.

---

# 6. Source-governance rules

- The Commons must preserve publisher identity and canonical links.
- Publisher allegations or claims remain attributable to the publisher; ingestion does not turn them into Civic Commons assertions.
- Native RSS/Atom is preferred where available, but safe source-specific adapters and structured first-party APIs are legitimate when they preserve first-party provenance and stable identities.
- A rich source should not automatically become a parallel product inside the Commons: material can be filtered into the civic timeline, retained as reference data, or left on the canonical publisher according to editorial fit.
- `All Ealing` is a viewer-level no-filter state, not publisher geography; source metadata such as `Boroughwide` and cross-boundary `Park Royal` must remain distinct.
- Reference datasets do not automatically create civic entities or people profiles.
- Closed social networks should not become foundational dependencies.
- High-volume official feeds must not crowd quieter civic publishers out of the live view.
- High-volume general-news feeds should be filtered for civic relevance so they do not crowd quieter civic publishers out of the live view.
- Local party-political publishing is a legitimate civic source class, but all significant local parties should be integrated on equivalent terms and clearly distinguished from official council records.
- Political claims and campaign language remain attributable to the publishing party or representative; ingestion is not endorsement or verification by Civic Commons.
- Current elected-office metadata must be anchored to official democratic records (for example Parliament or Ealing Council/ModernGov), not inferred from personal or campaign websites that may contain stale role copy.
- Routine document publishing belongs in Document Watch/civic memory rather than automatically dominating the attention timeline.
- Source failures should be visible through health diagnostics rather than silently disappearing.
- The register should be updated in the same PR whenever a source is added, removed, materially reworked or reclassified.

---

# 7. Keeping this register honest

The long-term fix is to reduce manual drift. The production source definitions already contain stable IDs, publisher names, homepages and integration methods. A future maintenance improvement should generate the `INGESTING` portion of this register from those definitions (or validate the Markdown against them) during CI.

Until then, code + public source health are authoritative for live state, and this document must be reconciled against them whenever source work lands.
