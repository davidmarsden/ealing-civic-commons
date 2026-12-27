# Ealing Civic Commons: origins and founding decisions

**Origin conversation:** 26 August 2026 (BST)  
**Retrospective summary prepared:** 27 December 2026  
**Status:** Historical project record, not a current technical audit.

## Executive summary

Ealing Civic Commons originated in a conversation about a new Micro.blog cross-posting option for RSS.chat. What began as a question about an experimental open social protocol developed into a proposal for independent civic information infrastructure: connect existing local publishers, official democratic records, structured council data and, eventually, resident conversations without requiring everyone to join a single platform.

The founding principle was **Publish anywhere. Connect locally. Keep the sources open.** Southall would be the initial test bed, with an architecture capable of serving all seven towns of Ealing borough. Southall Stories would be a founding participant rather than the permanent controller of the civic space.

## Chronology — 26 August 2026

Times below are local conversation-context times where available, not independently verified message timestamps.

### 09:08 — RSS.chat and Micro.blog

David noticed RSS.chat in Micro.blog's post cross-posting settings and asked whether it was useful beyond technically minded RSS enthusiasts.

The discussion identified RSS.chat as Dave Winer's experimental RSS-based social network, with individual feeds and threaded conversations. Micro.blog had reportedly added manual cross-posting on 6 August 2026, following earlier compatibility work in July. Ordinary publishing distribution was judged unlikely to benefit much immediately, but the open-web model suggested a more interesting local use.

### Morning — A local democracy community

David asked whether RSS.chat could support a community of local democracy enthusiasts in Southall and Ealing.

The proposal shifted towards a local civic hub that could connect journalists, councillors, residents, campaigners and community organisations. Participants could retain their own websites and publishing systems; residents without websites might eventually contribute directly. RSS would be invisible infrastructure, not an onboarding requirement.

An experimental server, possibly at `talk.southallstories.uk`, was discussed, but not commissioned or deployed in this exchange. RSS.chat's maturity, moderation capabilities and external-feed interoperability remained open questions.

### 11:29 — Architecture and local source discovery

The architecture was reframed around a civic hub rather than a social network or Southall Stories comments section. Southall Stories would remain a publisher; the hub would aggregate and contextualise material. Micro.blog, Bluesky and Mastodon could distribute links without becoming the authoritative database.

David supplied a list of local sites and potential data sources. The resulting preliminary census identified a promising mix of journalism, campaigning, residents' organisations, official records and historical archives. Ealing Council's ModernGov RSS was particularly significant because the hub could carry the democratic record itself, not merely commentary about it.

### 12:47 — Open Council Network (OCN)

David supplied OCN's API documentation. The project concept expanded from chronological aggregation to structured civic relationships: connect meetings, documents, decisions, places, reporting and community responses using stable identifiers where available.

The discussion distinguished official council evidence from OCN's independent, potentially AI-assisted interpretation. The API schema, licensing, caching, attribution, rate limits and access terms required confirmation. A public-interest pilot partnership was preferred to assuming free access or scraping OCN. The subsequent discussion reported published Starter and Partner prices of £249 and £549 per month respectively; these were historical observations, not current quotations or agreed terms.

### Later that day — Founding charter and prospectus

David asked to begin with governance, a constitution and a plan suitable for OCN, press and potential partners. The assistant drafted a 34-section **Southall & Ealing Civic Commons — Founding Charter & Project Prospectus** covering purpose, independence, evidence, open standards, inclusion, moderation, privacy, corrections, governance, development phases and partnership objectives.

David then corrected the geographical formulation to recognise the borough's seven distinct towns/areas, explicitly including Perivale and using Ealing rather than Ealing Broadway:

> A future borough-wide service should not assume that the priorities of Ealing, Southall, Greenford, Acton, Northolt, Perivale or Hanwell are interchangeable.

He requested three concrete founding assets. Markdown versions were produced in the conversation, together with a ZIP founding pack and README.

## Founding principles and decisions

- **Independence:** no control by the council, political parties, developers, individual campaigns or any single publisher. Southall Stories may help establish the project but should not permanently own the civic space.
- **Democratic values:** non-party-political, but explicitly supportive of accountability, open government, access to evidence, freedom of expression and informed participation.
- **Provenance:** distinguish official records, independent structured information, journalism, organisational/campaign material, community contributions and Commons-generated enrichment. Link to originals; AI interpretation must not silently become the official record.
- **Pluralism:** inclusion does not imply endorsement; relevant perspectives should be discoverable without manufacturing false balance.
- **Open infrastructure:** prefer RSS, Atom, JSON Feed, APIs, OPML, stable URLs, portable data and open-source software where practical. Publishers retain their canonical material.
- **Geographic fairness:** Southall first, not Southall-only. Acton, Ealing, Greenford, Hanwell, Northolt, Perivale and Southall are distinct civic geographies.
- **Inclusion:** accessible, mobile-friendly, plain-language service; no knowledge of RSS required; explore translation and email delivery.
- **Privacy and moderation:** minimise personal data, avoid behavioural advertising and political targeting, protect vulnerable people, allow robust criticism while addressing abuse, and provide correction and appeal routes.
- **Governance:** a small founding group could steward the prototype, with broader community representation before substantial public launch. Legal form was deferred. These were proposed charter provisions, not evidence of formal adoption or incorporation.
- **Civic memory:** connect present issues to historic records and campaigns, rather than treating the service as a disposable news feed.

## Initial development plan

| Phase | Proposed scope |
|---|---|
| 0 | Governance, source census, partner conversations and permissions |
| 1 | Read-only Southall timeline, source attribution, original links, geography/topic filters and open feed outputs |
| 2 | Structured democracy: meetings, documents, decisions and related reporting; OCN integration subject to agreement |
| 3 | User-controlled town, topic and committee subscriptions via web, RSS and email |
| 4 | Moderated, portable conversation layer; evaluate RSS.chat or alternatives |
| 5 | Historical archives and civic memory |

The proposed technical specification favoured TypeScript, a server-rendered React interface, PostgreSQL, scheduled ingestion workers, deduplication, sanitisation, source-health monitoring and a relational relationship model. These were initial design suggestions, not binding implementation choices. Success would be measured by improved discovery, understanding, access to primary evidence and trust, rather than engagement alone.

## Source register: original discovery candidates

The following URLs were supplied or identified in the origin conversation. Feed status reflects that discussion only; endpoints have not been re-tested for this retrospective. A feed-shaped URL or XML response does not establish reliable ingestion, freshness or permission to republish.

| Source | Original URL / candidate feed | Proposed role |
|---|---|---|
| Southall Stories | https://southallstories.uk/ | Independent journalism; founding participant |
| Southall Residents Alliance | https://southallresidentsalliance.co.uk/feed/ | Residents/campaign publishing; RSS reported |
| MySouthall newsletter | https://southall.substack.com/feed | Local commentary; candidate Substack feed |
| Atter Kalsi | https://atterkalsi.substack.com/feed | Local newsletter; XML reported |
| EALING.NEWS | https://ealing.news/tag/southall/ | Local journalism; `/feed/` tag endpoint proposed, verification pending |
| Asian Standard | https://www.asianstandard.co.uk/category/regional-news/southall/feed/ | Southall news; RSS reported |
| Ealing Matters | https://ealingmatters.org.uk/feed/ | Borough civic network; RSS reported |
| Ealing Matters area news | https://ealingmatters.org.uk/area-news/ | Local source discovery |
| The View from W5 | https://theviewfromw5.substack.com/feed | Independent reporting; XML reported |
| West Ealing Neighbours | https://www.westealingneighbours.org.uk/feed/ | Neighbourhood publishing; RSS reported |
| Ealing Rotten Borough | https://ealingrottenborough.wordpress.com/feed/ | Watchdog/commentary; activity and feed to check |
| Ealing ModernGov | https://ealing.moderngov.co.uk/mgRss.aspx?XXR=0 | Official democratic record; RSS reported |
| Ealing councillors | https://ealing.moderngov.co.uk/mgMemberIndex.aspx | Reference data |
| Open Council Network | https://opencouncil.network/councils/ealing | Structured civic information; partnership candidate |
| Nomis | https://www.nomisweb.co.uk/ | Contextual official statistics |
| MySouthall directory | https://mysouthall.uk/ | Static directory, distinct from newsletter |
| Ealing Civic Society | https://ealingcivicsociety.org/links/residents-organisations/ | Borough-wide source discovery |
| VisitSouthall | https://www.visitsouthall.co.uk/ | Directory/events; investigate feed |
| Vicious Ealing Council | https://vicious-ealing-council.co.uk/ | Investigate activity and feed |
| Do Something Good | https://dosomethinggood.ealing.gov.uk/your-voice-your-town/southall | Community engagement; investigate integration |
| Ealing Matters Facebook group | https://www.facebook.com/groups/EalingMatters/ | Outreach; not core ingestion infrastructure |
| The Southall Story | https://web.archive.org/web/20160302054643/http://www.thesouthallstory.com/ | Historical archive |
| Southall Pride | https://web.archive.org/web/20120618210928/http://southallpride.wordpress.com/posts/ | Historical archive |
| Southall & Hayes Clean Air | https://web.archive.org/web/20220518005343/https://southallandhayescleanair.org.uk/ | Historical environmental campaign archive |

## Founding assets produced

- `01-source-register.md` — preliminary source census, integration status and Phase 1 shortlist.
- `02-technical-architecture-spec.md` — data model, ingestion, provenance, classification, security, accessibility, open outputs, MVP criteria and OCN questions.
- `03-partner-prospectus.md` — condensed outward-facing case for the project. It was Markdown, not a verified two-page typeset document.
- `README.md` and `southall-ealing-civic-commons-founding-pack.zip` — accompanying pack and geographical correction note.

The proposed next step was an OCN approach pack: introductory email and a one-page pilot annex. No outreach or agreement is established by this origin conversation.

## External sources cited in the original discussion

These links preserve the research trail as cited on 26 August 2026; they have not been independently reopened for this summary.

- RSS.chat introduction and protocol: https://this.how/rsschat/
- Dave Winer, introducing RSS.chat (10 July 2026, as cited): https://daveverse.org/2026/07/10/introducing-rss-chat/
- RSS.chat source repository: https://github.com/scripting/rss.chat
- Server development notes: https://github.com/scripting/rss.chat/blob/main/server/code/worknotes.md
- Server API documentation: https://github.com/scripting/rss.chat/blob/main/server/docs/api.md
- Micro.blog release news and archive: https://news.micro.blog/ and https://news.micro.blog/archive/
- Ealing ModernGov official records: https://ealing.moderngov.co.uk/
- OCN API documentation: https://opencouncil.network/api/docs
- OCN API pricing: https://opencouncil.network/api/pricing
- OCN mission: https://opencouncil.network/about
- OCN AI accuracy statement: https://opencouncil.network/ai-accuracy
- OCN research data export: https://opencouncil.network/about/researchers/data-export
- OCN example meeting record: https://opencouncil.network/meetings/94998
- OCN meetings index: https://opencouncil.network/meetings

## Historical scope and later context

The origin conversation used the working title **Southall & Ealing Civic Commons**. Later project context records the launch of **Ealing Civic Commons** on 20 September 2026 at https://ealing.civiccommons.co.uk/ and identifies the repository as https://github.com/davidmarsden/ealing-civic-commons. These later milestones are contextual notes, not part of the 26 August exchange or independently verified in this retrospective.

This summary preserves the founding rationale and proposed decisions. It does not claim that every proposed feature, partnership, governance arrangement or technical choice was subsequently implemented.
