# Imported search data: the export formats

What Seekwide reads from the export files people download from Google Search Console and Bing Webmaster Tools, what the official documentation says about them, and what it does not say. The code is in `plugin/server/src/imports/`; how the data is stored and shown is in [ARCHITECTURE.md](ARCHITECTURE.md) 4.17.

Seekwide reads only files the user saved in the project folder. There is no OAuth, no API key and no scraping, and the import sends nothing anywhere.

## What the documentation says (read 2026-11-13)

| Fact | Source |
|---|---|
| Search Console exports a report's table to Google Sheets, Excel or CSV, truncated to 1,000 rows of representative examples; the totals shown in the report are actual totals. Values shown as "~" or "-" are zeros in the downloaded data. | https://support.google.com/webmasters/answer/12919797 |
| The CSV download is a zip of CSV files, one per table (queries, pages, countries, devices, search appearances, dates), with a table or file that records the filters applied. | https://developers.google.com/search/blog/2020/02/data-export (2020) |
| The Performance report's metrics are named Clicks, Impressions, CTR (click-through rate: the click count divided by the impression count) and Average position; the chart shows "total clicks, total impressions, average CTR, and average position". Data grouped by dates is aggregated by property, data grouped by pages by page. | https://support.google.com/webmasters/answer/7576553?hl=en |
| The same page in Turkish names them Tıklama sayısı, Gösterim sayısı, TO (Tıklama oranı) and Ortalama konum, and the chart "toplam tıklama sayısı, toplam gösterim sayısı, ortalama TO'su ve ortalama konumu". | https://support.google.com/webmasters/answer/7576553?hl=tr |
| Bing's Search Performance report is downloaded as CSV. Its Keywords and Pages tables have Impressions, Clicks, Avg. CTR and Avg. position (also written Average Click-Through Rate(CTR) and Average Position); position is available only for web traffic. | https://www.bing.com/webmasters/help/search-performance-c680da36 |
| Search Console's generative AI performance report has an export button; its metric is impressions, by page, country, date and device, with the usual 1,000-row limit. The formats and columns are not stated. | https://support.google.com/webmasters/answer/16984139 |
| Bing's AI Performance report exports CSV and Excel with grounding queries and citation counts, page-level citations and time series. No column is named. | https://www.bing.com/webmasters/help/ai-performance-9f8e7d6c |
| Play Console's reviews report is a monthly CSV per app (`reviews_<package>_YYYYMM.csv`), downloaded from Download reports or the developer's Cloud Storage bucket. Its columns are listed: Package Name, App Version Code, App Version Name, Reviewer Language, Device, Review Submit Date and Time, Review Submit Millis Since Epoch, Review Last Update Date and Time, Review Last Update Millis Since Epoch, Star Rating, Review Title, Review Text, Developer Reply Date and Time, Developer Reply Millis Since Epoch, Developer Reply Text, Review Link. The files are UTF-16. | https://support.google.com/googleplay/android-developer/answer/6135870 (read 2026-11-24) |
| YouTube Studio's Advanced mode can export the current view ("Export current view"); a download holds at most 500 rows. The "YouTube search" traffic source can be opened to show the searches that led to the channel. Formats and columns are not stated. | https://support.google.com/youtube/answer/9717005?hl=en (read 2026-11-24) |
| TikTok Studio's analytics can be downloaded on the desktop site (Analytics, a date range, the download button) as CSV or XLSX, for the last 60 days or less; a post's analytics shows the share of its views that came from search and, for posts with enough search traffic, the search queries. No page says the queries are in a download, and the columns are not stated. | https://www.tiktok.com/creator-academy/en/article/analytics-tool-video-performance (read 2026-12-03) |
| Pinterest Analytics exports the selected filters' data as CSV (impressions, saves, outbound clicks and the like); no search terms are named. Pinterest's trending keywords are served by its API, behind an access token. | https://help.pinterest.com/en/business/article/pinterest-analytics, https://developers.pinterest.com/docs/api/v5/trending_keywords-list/ (read 2026-12-03) |
| Meta Business Suite exports Facebook and Instagram insights as CSV or XLSX (results, content); no page names search terms among them. | Third-party guides only; no Meta help page found (2026-12-03) |
| Search Console's Links report shows external links (top linked pages, top linking sites, top linking text), internal links, and can export "latest links" and the sample tables. Google says it "isn't a comprehensive list of every link on your site". The columns of an export are not named. | https://support.google.com/webmasters/answer/9049606 |

## What no official page documents

- **The header row of any export**, in any language. Neither Google nor Microsoft publishes the column names of a downloaded file.
- **Whether and how an export is localized**: its file names, headers, number formats. A Turkish download reportedly names its files `Sorgular.csv`, `Sayfa sayısı.csv`, `Tarihler.csv`, `Filtreler.csv` and so on (a community page, https://ceaksan.com/tr/ga4-gsc-page-analysis, undated), which Seekwide does not rely on.
- **How the CTR and position cells are written**, and how dates are written in the table of dates.
- **The columns of the filters table.**
- **Bing's row limit**, and whether its export records the date range.

## What Seekwide reads, and why that way

Because the headers are not documented, nothing depends on the header of the column that names the pages or dates, on a file name, or on a sheet name.

- **A metric column** is known by the name the tool's help page gives the metric, in English or Turkish (the table above), compared without letter case or accents, with one leading "total", "average", "avg." ("toplam", "ortalama") allowed and a closing part in brackets ignored. A real Turkish download writes other names than its help page, "Tıklamalar", "Gösterimler", "TO" and "Pozisyon" (below), so those are read as well. A name that neither a help page nor a real download uses, such as "Tıklama", is not read.
- **The table of pages** is the one table with clicks and impressions columns and exactly one other column, every value of which is an address starting with `http://` or `https://`. **The table of dates** is the same with dates written `YYYY-MM-DD` (in an Excel file, also a number formatted as a date). **The table of queries** has the same columns, a key column headed `Top queries` or `En çok yapılan sorgular` as the real downloads head it (or `Queries`, `Query`, `Sorgular`, `Sorgu`); countries, devices and search appearance hold text too, so the header is what tells it apart, and it is read before the values, so a query that is itself an address or a date stays a query. A query is kept with its whitespace collapsed, hidden characters removed and at most 200 characters; one written twice is merged, and a row with no query is left out. **The filters** are a table of two columns and no metric, read as name and value after its first row. Every other table (countries, devices, search appearance) is counted and not used.
- **Counts** (clicks, impressions) are digits, optionally in groups of three with one separator (`1,234`, `1.234`, `1 234`): a count is a whole number, so a separator in it cannot be a decimal mark. **Position** is digits with at most one decimal mark, a dot or a comma, and never a group separator; 0 and an empty cell mean no position. **CTR is not read**: it is clicks divided by impressions, as both help pages define it, and Seekwide computes it.
- A row with more cells than its header names is refused, even when the extra cell is empty: a decimal comma written without quotes in a comma-separated file splits a number in two and would shift every later column. In an Excel file, empty cells at the end of a row (cells that only carry a style) do not count.
- In an Excel file a number must be written as SpreadsheetML writes one (`1.5E-2`, `-3`); `0x1F` or a padded ` 7 ` is refused, not read as a number. A date cell that is empty is refused.
- A file that does not fit is refused with a message that says what is missing. It is never read in part.

## Formats

| File | Supported | How |
|---|---|---|
| Search Console Performance, CSV download (zip) | Yes | Every `.csv` in the archive is a table; the macOS resource forks `__MACOSX/` and `._*` are skipped |
| Search Console Performance, Excel (`.xlsx`) | Yes | Every sheet is a table; shared strings, inline strings and numbers are read, and a number formatted as a date becomes a date. Formulas are never evaluated: a cell is its stored value |
| Search Console Performance, one table saved as CSV (from Google Sheets or Excel) | Yes, when it is the Pages table | Comma, semicolon or tab separated; UTF-8 or UTF-16 with a byte order mark |
| Bing Search Performance, Pages table (CSV) | Yes | The period is not in the file; the user can state it (`period_start`, `period_end`) |
| Bing Keyword Research, the table of keywords (CSV) | Yes | Read as related keywords, not search performance; the file records no dates, so the user can state them (`period_start`, `period_end`) |
| Google Trends, Related queries, top and rising (CSV) | Yes | Read as related searches with a relative interest; the list, dates and region come from the file name. The topics and interest over time downloads are refused |
| Search Console generative AI report | No | Its columns are not documented, and its pages table would differ from a Performance one only by a missing clicks column, which the import refuses |
| Bing AI Performance | No | Its columns are not documented |
| Google Sheets (online) | No | Download it as Excel or CSV first |
| A Search Console or Bing interface in another language than English or Turkish | No | The metric names of other languages have not been checked against their help pages |

## Limits

A file of at most 10 MB; a zip of at most 200 entries, 20 MB unpacked per entry and 40 MB in all, with no encryption and no ZIP64; at most 32 sheets; at most 50,000 rows and 64 columns per table, 4,096 characters per cell and 1,000,000 cells in all; a row of empty cells is not kept. XML with a document type declaration is refused, so no entity is ever defined or expanded. Every reader works in one pass over its input.

## Checking with a real export

The synthetic files in the tests (`test/helpers/exports.js`) follow the table above; the header of the page column, the file names and the number formats in them are stand-ins. A real export from a Search Console account in English and one in Turkish, and a Bing Pages export, settle what this page lists as undocumented. For each: the file as downloaded, the interface language, the report (Performance, search type), the date range and filters chosen, and whether it was the CSV, Excel or Google Sheets option.

### What a real export showed (2026-11-23)

One Search Console CSV download from a Turkish interface (Performance, web search, the last 3 months, no other filter) was read on 2026-11-23. It is not kept in the repository; `googleZipTurkishDownload` in `test/helpers/exports.js` copies its shape with made-up values.

- Seven files: `Arama görünümü.csv`, `Cihazlar.csv`, `Filtreler.csv`, `Grafik.csv` (the dates), `Sayfa sayısı.csv` (the pages), `Sorgular.csv`, `Ülkeler.csv`. The community page's `Tarihler.csv` is `Grafik.csv` here.
- Every table's metric header is `Tıklamalar,Gösterimler,TO,Pozisyon`, not the help page's "Tıklama sayısı", "Gösterim sayısı", "Ortalama konum". Seekwide 0.2.0 refused it.
- The pages column is headed `En alakalı sayfalar`, the queries column `En çok yapılan sorgular`, the filters table `Filtre uygula,Değer` with `Arama türü,Web (metin tabanlı)` and `Tarih,Son 3 ay`.
- Numbers use a decimal point, not a comma (`6.04`, `1.83%`), with no group separator in counts up to 657. Dates are `YYYY-MM-DD`. No cell is quoted.

Two Bing Webmaster Tools downloads were read the same day:

- The Pages table (the file is named `<site>_PageTrafficReport_<date>.csv`) is read. It starts with a byte order mark, quotes every cell, puts impressions before clicks, and is headed `Page,Impressions,Clicks,CTR,Avg. Position`; a position keeps all its digits (`7.333333333333333`). It records no dates, as expected, so the period comes from the user. `bingPageTrafficDownload` in `test/helpers/exports.js` copies its shape.
- The overview (`<site>_SearchPerformanceOverview_All_<date>.csv`) is a table of dates only, headed `Date,Clicks,Impressions,Avg. CTR`, with dates written `8/23/2026 12:00:00 AM`. It has no pages, so it is refused, which is right: the Pages table is the one to export.

A Search Console CSV download from an English interface (Performance, web search, the last 3 months) was read the same day, with no change needed: seven files named `Chart.csv` (the dates, not `Dates.csv`), `Countries.csv`, `Devices.csv`, `Filters.csv`, `Pages.csv`, `Queries.csv` and `Search appearance.csv`; every metric header is `Clicks,Impressions,CTR,Position`, the pages column is `Top pages`, the filters are `Filter,Value` with `Search type,Web (text-based)` and `Date,Last 3 months`. Counts above 1,000 (`7114`) are written with no group separator, decimals with a point, dates `YYYY-MM-DD`.

The Excel option of the same report (English interface) was read with no change too: seven sheets named `Chart`, `Queries`, `Pages`, `Countries`, `Devices`, `Search appearance` and `Filters`, with the same headers as the CSV files; counts and positions are stored as numbers, the CTR as a fraction (`0.0446`), and the dates as text written `YYYY-MM-DD` (shared strings), not as date-formatted serials.

Still not seen: an Excel download from a Turkish interface, and a Bing download from a Turkish interface.

### A download filtered to one page (2026-12-13)

Search Console's export has no pairs of query and page: the table of queries is the whole site's. The same Performance download filtered to one page gives that page's queries. One such CSV download from a Turkish interface (web search, the last 3 months, a page filter) was read on 2026-12-13. It is not kept in the repository; `googlePageZipTurkish` in `test/helpers/exports.js` copies its shape with a made-up site (`https://shop.test`) and values.

- The usual seven files. `Arama görünümü.csv` has its header and no row. `Grafik.csv` writes a day without impressions as `2026-09-22,0,0,,`, with the CTR and position empty, which is read as no position. `Sayfa sayısı.csv` has one row, the filtered page; `Sorgular.csv` a few.
- `Filtreler.csv` adds a row `Sayfa,+<the page's address>` after `Arama türü` and `Tarih`. The leading `+` does not say for sure whether the filter was "URLs containing" or "Exact URL", so Seekwide does not read the value.

**The rule.** An export of `google_search_console` is a page export when its filters name a page filter (the name, compared without letter case or accents, is `Sayfa` or `Page`) and its table of pages has exactly one page once normalized, with no row skipped. That page is the one the queries belong to. `Page` is an assumption: no English download filtered by page has been seen. A page filter with a table of more than one page (a "URLs containing" filter that matched several) is refused, because the queries cannot be tied to one page; the message asks for the "Exact URL" ("Tam URL") filter and names no address. Without a page filter nothing changes. Other filters (query, country, device) are kept in `filters` as for any export, so a page export filtered by query too is accepted and its filters shown.

**Where it is kept.** Page exports are not the site-wide import and never replace it: they go to `.seekwide/imports/google_search_console_pages.json`, `{schema_version: 1, pages: [...]}`, one entry per page `{url, imported_at, file, period, filters, totals, queries}`, with the site-wide record's shapes and checks, sorted by address. A new export of the same page replaces its entry. At most 200 pages are kept and the 201st is refused; to start over, delete the file. The file is checked on reading and writing as strictly as the site-wide import (exact keys, the queries as the site-wide record checks them, sorted, no address twice) and is under the same 20 MB limit.

### The AI reports (2026-11-23 and 2026-11-24)

Neither AI report has a documented column layout. These downloads were read, from English interfaces; none is kept in the repository, and `googleAiZip`, `googleAiXlsx`, `bingAiOverviewCsv` and `bingAiPagesCsv` in `test/helpers/exports.js` copy their shapes with made-up values.

- **Search Console, "Performance on Search Generative AI Features"** (the CSV zip and the Excel file of the same report, the last 3 months): five tables, `Chart` (`Date,Impressions`), `Pages` (`Top pages,Impressions`), `Countries`, `Devices` and `Filters` (`Search type,Web (text-based)`, `Date,Last 3 months`). Impressions only: no clicks, no CTR, no position. Dates `YYYY-MM-DD`. Seekwide reads the dates, the pages and the filters (`google_search_console_ai`), and refuses a file with clicks or positions, which is the Performance report.
- **Bing, AI Performance overview** (`<site>_AIPerformanceOverviewStats_<date>.csv`): a byte order mark, every cell quoted, `Date,Citations,Cited Pages`, dates written `8/23/2026 12:00:00 AM`. Read as month/day/year at midnight only (`bing_ai_performance`); any other time or order is refused, so a date is never misread.
- **Bing, AI Performance pages** (`<site>_AIPageStatsReport_<date>.csv`): the same quoting, `Page,Citations`, no dates, so the period comes from the user (`bing_ai_pages`).

What the reports count is the tools' own definition, quoted in the report as supplied, not measured: impressions in Google's AI Overviews and AI Mode, and citations of the site in Microsoft's AI answers.

### The Links report (2026-11-24)

Two exports of Search Console's Links report were read, from an English interface; neither is kept in the repository, and `googleTopLinkedCsv` and `googleLatestLinksCsv` in `test/helpers/exports.js` copy their shapes with made-up values.

- **Top linked pages, external** (`<site>-Top_target_pages-<date>.csv`): `Target page,Incoming links,Linking sites`, whole numbers, no dates (`google_search_console_links`). A row with more linking sites than incoming links is refused.
- **Latest links** (`<site>-Latest_links-<date>.csv`): `Linking page,Last crawled`, dates `YYYY-MM-DD`, newest first (`google_search_console_latest_links`). It names the pages that link to the site, not the page each one links to. A long address can be broken over lines inside its quotes, with spaces around the breaks; the URL parser drops the breaks and encodes the spaces, so such a row is kept.

Neither table states a period: each is what Google knew when it was exported, so `period_start` and `period_end` are refused. Not seen yet: the top linking sites and top linking text tables, a Turkish interface, the Excel and Google Sheets forms, and any Bing backlinks export.

### Play Console reviews (documented columns, 2026-11-24)

The reviews report is the one store export whose columns Google lists, so it is read from the help page without a real download; `playReviewsCsv` in `test/helpers/exports.js` writes it that way, in UTF-16 with a byte order mark (`google_play_reviews`). The page does not say how the date and time columns are written, so the day is taken from Review Submit Millis Since Epoch and, without it, from a leading `YYYY-MM-DD`. Only Package Name, Star Rating and Review Submit Date and Time are required; a zip of several monthly files is one import, and a review in two files (by its Review Link) is counted once.

Kept: per app and month, the reviews by stars and how many have a developer reply; for 1- and 2-star reviews without a reply, the day, stars, reviewer language, app version code and the Review Link when it is an https address on play.google.com. Review Title, Review Text, Device and the reply text are read only to tell whether a reply exists, and never stored.

Not read yet, for want of a real download: Play's statistics (ratings, installs) and store performance reports, whose columns the page does not list in full, and App Store Connect's analytics, which Apple documents only as tab-separated `.txt.gz` files of its Analytics Reports API, behind an API key.

### YouTube Studio (2026-11-24)

Three downloads of YouTube Studio's Advanced mode ("Export current view") were read, from a Turkish interface; none is kept in the repository, and `youtubeSearchTermsZip` and `youtubeTrafficSourcesZip` in `test/helpers/exports.js` copy their shapes with made-up values.

- Each is a zip of three UTF-8 CSV files named in the interface's language (`Tablo verileri.csv`, `Grafik verileri.csv`, `Toplamlar.csv`) with English headers: the table, the chart by day (`Date` first) and the totals by day (`Date,Views`). Dates are `YYYY-MM-DD`; watch time is hours with a decimal point (`4.6356`); the table starts with a `Total` row.
- **Traffic source tab** (`youtube_traffic_sources`): `Traffic source,Views,Watch time (hours),Average view duration,Thumbnail impressions,Thumbnail click-through rate (%)`, one row per source with English names (`Shorts feed`, `YouTube search`, `Browse features`).
- **YouTube search terms** (the YouTube search row opened; `youtube_search_terms`): `Traffic source,Source type,Source title,Views,…`, the source written `YT_SEARCH.<term>` and the term again in `Source title`. A table cut at the limit ends with a line `Showing top 500 results`, read as the stated limit.
- The Content tab (`Content,Video title,Video publish time,…`) is not read.

Not seen: an export with Google Sheets, an interface in another language, and the exports of other platforms.

### Social search terms (2026-12-03)

No social platform documents an export that holds the searches that led people to a post (the table above), and no real download has been read yet. TikTok shows some of them in a post's analytics, so `social_search_terms` reads a table the user fills in by hand from that screen, in a form Seekwide defines rather than one a platform writes:

- A header row `Platform,Search term,Views,Share (%)`, or in Turkish `Platform,Arama terimi,Görüntülenme,Pay (%)`; comma, semicolon or tab, or a sheet of an Excel workbook (the only sheet with Platform and Search term columns).
- Platform is one of TikTok, Instagram, Facebook, Pinterest, Threads, X (or Twitter), LinkedIn, Reddit and Snapchat, in any case. YouTube is refused: its search terms come from YouTube Studio's own export.
- Views is a whole number and Share a percentage from 0 to 100 (`12.5`, `12,5` or `12.5 %`); both are optional, because TikTok shows a share per term and other platforms show the term alone. An Excel cell formatted as a percentage holds a fraction (0.125) and is read as 0.125 %, so type the number.
- A term repeated on one platform (the same search behind several posts) is combined: the views are added up, and the share is left out, since shares of different posts do not add up. A row without a term is skipped.
- The file records no dates; the period is the one the user passes, if any.

The report labels the section "entered by the user". When a platform's own export turns out to hold the terms, it gets a reader of its own, built from a real download.

### TikTok Studio Overview and X content (2026-12-03)

One real download of each was read; none is kept in the repository, and `tiktokOverviewZip` and `xContentCsv` in `test/helpers/exports.js` copy their shapes with made-up values. Neither holds search terms: they are read as reach (`tiktok_overview`, `x_post_analytics`), not search.

- **TikTok Studio, Analytics, Overview, download** (`tiktok_overview`): a zip named `Overview_<first day>_<numbers>_<account>.zip` holding `Overview.csv`, UTF-8 with a byte order mark, every cell quoted, English headers from a Turkish interface: `"Date","Video Views","Profile Views","Likes","Comments","Shares"`. One row per day, in order, 365 for a year, the day written `4 December` without its year. A count can be negative (`-1` comments on a day, 47 negative values in a year), read as a correction and kept. The first day is taken from the file name or, for a renamed file, from `period_start` and `period_end`, and every row must be the next day.
- **X, Analytics, Content, export** (`x_post_analytics`): `account_analytics_content_<first day>_<last day>.csv`, UTF-8 without a byte order mark, headers in the interface's language (Turkish seen): `Gönderi kimliği, Tarih, Metni gönderi olarak yayınla, Gönderi Bağlantısı, Görüntülenmeler, Beğeni, Etkileşimler, Yer İşaretleri, Paylaşımlar, Yeni takip sayısı, Yanıtlar, Yeniden gönderiler, Profil ziyaretleri, Ayrıntılar Genişletiliyor, URL Tıklanma Sayısı, Hashtag Tıklanma Sayısı, Kalıcı Bağlantı Tıklanma Sayısı, Medya görüntülemeleri, Video görüntülenmeleri`. One row per post; the date is written in English (`Wed, Nov 25, 2026`) even in a Turkish interface; the post id has 19 digits, more than a JavaScript number holds exactly, so only the link is kept (an https address of a post on x.com or twitter.com). Media and video views are empty for a post without them; an empty count is read as 0. The text of the posts is read past and never stored.
- **Instagram (Meta Business Suite), summary of content formats**: the first download seen (2026-12-03), `Başlıca içerik formatları.csv`, UTF-16 with a `sep=,` line, held only the number of stories and of posts. It is not read: `instagram_content` refuses it as another Meta Business Suite export and says how to export the posts. The export that lists the posts is read since 2026-12-10, below.

Not seen: X's export from an interface in English, and TikTok's from another language.

### Bing Keyword Research (2026-12-13)

One real download of Bing Webmaster Tools' Keyword Research export was read on 2026-12-13. It is not kept in the repository; `bingKeywordResearchDownload` in `test/helpers/exports.js` copies its shape with made-up keywords and values (`bing_keyword_research`).

- **File**: `KeywordStats_<MM>_<DD>_<YYYY>.csv`, UTF-8 with a byte order mark, comma separated, every cell quoted, lines ended with LF (CRLF is read too).
- **Header**: exactly `"Keyword","Trends","Impressions"`. A table with these three columns, in any order, compared without letter case or accents, and no other column, is the export; anything else is refused for this source.
- **Rows**: 141 in the real file, no keyword twice, one with a non-ASCII letter. Keyword is text; Trends a bracketed list of whole numbers (`[69,84,83,…]`), 12 values in 139 rows and 11 in 2, presumably monthly and oldest first, but Bing does not say: Seekwide calls them the values the file gives, oldest first; Impressions plain digits without separators (from about 2 thousand to about 2.7 million in the real file).
- **Not in the file**: the country, the language, the dates and the keyword that was searched. The impressions are Bing's own estimate for Bing search, whose share of searches is small in many countries, so they compare keywords with each other and are not Google's volume.

**What is read.** A keyword is cleaned as a query is (`queryText`: hidden characters removed, whitespace collapsed, at most 200 characters); a row without one is skipped and counted. Impressions is a count; Trends a bracketed list of at most 24 whole numbers (`[]` included). A row with another form refuses the file, naming the row and the column, never the value. A keyword written twice (compared folded) keeps its first row, which is counted; Bing's figures for one keyword are one estimate, so they are not added up. The keywords are sorted by impressions, then by keyword, and at most 5,000 are kept.

**Stored** as `.seekwide/imports/bing_keyword_research.json`, `{schema_version: 1, source, imported_at, file, period, keywords: [{keyword, impressions, trend}], counts: {skipped_rows, merged_rows, beyond_limit}}`, checked on reading and writing as strictly as the other imports: exact keys, each keyword in the form `queryText` writes, none twice once folded, in order, at most 5,000, each trend at most 24 whole numbers. A newer import replaces it. `period` is null or the dates the user stated.

**Shown.** The tool result lists the top 20 keywords with a trend: `rising` or `falling` when the mean of the last three values moved by 20% or more from the mean of the first three, `flat` otherwise, null with fewer than six values. The report's "Keyword research (Bing's estimate)" part lists the same 20 with whether the site-wide Search Console import has the same search (folded) and whether an indexable crawled page's first title or first main heading holds every significant word of the keyword (`util/search-words.js`). The keywords are related searches, often not about the site: only the information check `seo.keywords.researched_without_page` reads them (the keywords no indexable crawled page names in its first title or first main heading, up to 10 in one finding), and they change no score.

Not seen: an export from an interface in another language, the Excel form, and Bing's other keyword tables.

### Google Trends related queries (2026-12-13)

One real Google Trends download (the new interface, region TR) was read on 2026-12-13: the top and the rising list of the Related queries box. They are not kept in the repository; `googleTrendsRelatedDownload` in `test/helpers/exports.js` copies their shape with made-up queries and values (`google_trends_related`).

- **Files**: `searched_with_top-searches_queries_<GEO>_<YYYYMMDD>-<HHMM>_<YYYYMMDD>-<HHMM>.csv` and the same with `rising-searches`. UTF-8 without a byte order mark, comma separated, text quoted and numbers not, LF line ends, no final line end.
- **Header**: exactly `"query","search interest","increase percent"`, in that order and letter case; anything else is refused for this source.
- **Rows**: 49 to 50 per list; the two lists share some queries. Queries are lowercase Turkish text (ç ğ ı ö ş ü and â), some not about the site: Google Trends relates them to the searched term. `search interest` is a whole number from 0 to 100, 0 included. `increase percent` is always quoted: `"Breakout"` or a whole percentage such as `"-50%"`, `"0%"`, `"130%"` or `"2,650%"`, with a comma between thousands even in region TR.
- **Not in the file**: the searched term. Whether a list is top or rising, its dates and its region are only in the file name.
- **Other downloads of the same page**: the topics files of the box (`searched_with_{top,rising}-searches_topics_….csv`, headed `"topic","search interest","increase percent"`) and the interest over time file of the chart (`time_series_<GEO>_<start>_<end>.csv`, headed `"Time"` and one column per term, rows `"YYYY-MM-DD",<0-100>`). Both are refused with a message that says which file to download instead: topics are names of things, not searches, and the time series holds no searches.

**What is read.** A query is cleaned as a search query is (`queryText`); a row without one is skipped and counted. The interest is a whole number from 0 to 100; the change is `breakout` or a whole percent (`"2,650%"` is 2650, `"-50%"` is -50). A row with another form refuses the file, naming the row and the column, never the value. A query written twice (compared folded) keeps its first row, which is counted. A rising list is sorted by its change, breakouts first, then by interest; the others by interest; ties by query. At most 500 are kept per list. The kind is `top` or `rising` when the file name says `top-searches` or `rising-searches`, else `unknown`; the dates (without the times of day) come from the name when it has the form above, else they are null, and the region when it is a country code, optionally with a subdivision or a metro area (`US-CA`, `US-NY-501`), else it is null and the dates are kept all the same.

**Stored** as `.seekwide/imports/google_trends_related.json`, `{schema_version: 1, source, lists: [{kind, imported_at, file, period, geo, rows: [{query, interest, change}], counts: {skipped_rows, merged_rows, beyond_limit}}]}`, at most one list per kind, rising first, then top, then unknown. A new file replaces only the list of its kind; two imports at once in the same project run one after the other, so both lists are kept. `file.path` is the base name, never a folder. Checked on reading and writing as strictly as the other imports: exact keys, each query in the form `queryText` writes, none twice once folded, in the order of its kind, at most 500, an interest from 0 to 100, a change that is `breakout` or a whole number, a region code or null.

**Shown.** The tool result names the kind, the dates, the region, the number of queries, the first 25 and what they are used for. The report's "Related searches (Google Trends)" part, after the keyword research part, has one table per list (rising first) with query, interest and change, and says that the interest is relative, from 0 to 100, for the searched term, not a count of searches, and not comparable with Search Console or Bing numbers. `/seekwide:plan` offers rising queries as candidates for what to write next, which the user picks from. They feed no check and change no score; `seo.keywords.researched_without_page` does not read them.

Not seen: a download from another region or interface language, a worldwide download (whose file name may lack a region; it is then null), and the old interface's files.

### Instagram content, from Meta Business Suite (2026-12-10)

One real download was read (2026-12-10); none is kept in the repository, and `instagramContentCsv` in `test/helpers/exports.js` copies its shape with a made-up account (`example_account`), ids, captions and values. It holds no search terms: it is read as reach (`instagram_content`), not search.

- **Where**: Meta Business Suite, Insights, Content, Export data; Instagram, the account, a date range, Data view "Lifetime", Content level "Post", Generate, then Download export. A third-party guide reports that Meta limits a range to about 92 days; the real file covered nearly a year, so Seekwide states no limit.
- **File**: `<Mon>-<DD>-<YYYY>_<Mon>-<DD>-<YYYY>_<16 digits>.csv`, the first and last day of the range with English month abbreviations (`Oct-01-2026_Nov-30-2026_…`). UTF-8 with a byte order mark, comma separated; a header cell is quoted when it holds a space or a special character.
- **Columns** (18, from a Turkish interface, in this order): `Gönderi Kodu, Hesap No, Hesap kullanıcı adı, Hesap adı, Açıklama, Süre (sn), Yayınlanma zamanı, Sabit bağlantı, Gönderi türü, Veri yorumu, Tarih, Görüntülemeler, Erişim, Beğenmeler, Paylaşımlar, Takipler, Yorumlar, Kaydedilenler`.
- **Rows**: one per post (540 in the real file). The caption (`Açıklama`) is quoted and most span several lines (531 of 540), which the CSV reader handles. `Gönderi Kodu` and `Hesap No` are 17-digit ids, more than a JavaScript number holds exactly; `Hesap kullanıcı adı` and `Hesap adı` are the account's handle and display name. `Süre (sn)` is whole seconds, 0 for an image. `Yayınlanma zamanı` is `MM/DD/YYYY HH:MM` (US order, 24-hour), every row inside the range of the file name. `Sabit bağlantı` is `https://www.instagram.com/reel/<code>/` for reels and loops and `https://www.instagram.com/p/<code>/` for images. `Gönderi türü` was `IG Reels` (473), `IG döngü` (47) or `IG görseli` (20). `Veri yorumu` was always empty and `Tarih` always `Toplam`: each row holds the post's lifetime totals. The counts are plain non-negative whole numbers (views ran to six figures in the real file), without thousands separators.
- **What is read**: the publishing day (the time is dropped; Meta does not say which time zone it uses), the link (kept only when it is an https address of a post on instagram.com), the type (kept as `reel`, `loop` or `image`; any other value as `other`, which does not fail the import), and views, reach, likes, shares, follows, comments and saves. An empty count is read as 0, a count with thousands separators (`1,200`) as the number, and a negative or fractional count refuses the file.
- **What is stored**: the totals (posts, views, reach, likes, comments, shares, saves, follows), posts, views and reach by type, and the 20 posts with the most views (then the most reach, the date and the link), each with its day, link, type and counts. Reach is the sum of each post's reach, so an account reached by two posts counts twice; the report says so. The ids, the handle, the display name, the caption and the duration are read past and never stored.
- **Period**: the file name's range when every post falls inside it, else (a renamed file) the first and last publishing day, as for X. `period_start` and `period_end` are refused.
- **Refused**: a row whose `Tarih` is not `Toplam` (figures by day): the message asks for Data view "Lifetime" and Content level "Post", since daily rows beside the totals would count a post twice. A file without the `Sabit bağlantı` and `Görüntülemeler` columns, with a word for one that starts with `sep=` like Meta's other exports. A row with fewer cells than reach `Tarih` (a cut row). A file in which no post's `Yayınlanma zamanı` reads as `MM/DD/YYYY HH:MM` (a day-first date, `9:15 AM` or seconds): the message names the form read; if only some rows fail, they are skipped and counted. A caption longer than 4,096 UTF-16 code units (the cell limit every import shares) refuses the whole file; Instagram allows 2,200 characters, but a caption heavy with emoji, each two code units or more, can pass it.
- **Not seen**: an export from an interface in English, so English headers are not read. No Meta help page naming this export's columns was consulted, and no English names are guessed.

