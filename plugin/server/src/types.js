// Shared data shapes. This file has no runtime code; it exists so every module
// documents and type-checks against the same contracts. The shapes are defined
// in types/, one file per area, and named here so that every module imports
// them from one place.
//
// Naming: persisted data (crawl results, findings, runs) uses snake_case keys,
// because those objects are written to JSON files and read by people. Function
// arguments and return values that never leave the process use camelCase.

export {};

// Network: types/net.js
/** @typedef {import('./types/net.js').RedirectHop} RedirectHop */
/** @typedef {import('./types/net.js').FetchError} FetchError */
/** @typedef {import('./types/net.js').FetchResult} FetchResult */

// Extraction: types/page.js
/** @typedef {import('./types/page.js').LinkRecord} LinkRecord */
/** @typedef {import('./types/page.js').ImageRecord} ImageRecord */
/** @typedef {import('./types/page.js').VideoRecord} VideoRecord */
/** @typedef {import('./types/page.js').VideoEmbedRecord} VideoEmbedRecord */
/** @typedef {import('./types/page.js').VideoObjectSummary} VideoObjectSummary */
/** @typedef {import('./types/page.js').CanonicalRef} CanonicalRef */
/** @typedef {import('./types/page.js').HreflangRef} HreflangRef */
/** @typedef {import('./types/page.js').Heading} Heading */
/** @typedef {import('./types/page.js').JsonLdBlock} JsonLdBlock */
/** @typedef {import('./types/page.js').ProfileEntity} ProfileEntity */
/** @typedef {import('./types/page.js').LocalBusinessFields} LocalBusinessFields */
/** @typedef {import('./types/page.js').ArticleSummary} ArticleSummary */
/** @typedef {import('./types/page.js').ProductSummary} ProductSummary */
/** @typedef {import('./types/page.js').OfferSummary} OfferSummary */
/** @typedef {import('./types/page.js').MicrodataProduct} MicrodataProduct */
/** @typedef {import('./types/page.js').RdfaProduct} RdfaProduct */
/** @typedef {import('./types/page.js').SocialRecord} SocialRecord */
/** @typedef {import('./types/page.js').AppBannerRecord} AppBannerRecord */
/** @typedef {import('./types/page.js').Indexability} Indexability */
/** @typedef {import('./types/page.js').PageRecord} PageRecord */

// The ai module: types/ai.js
/** @typedef {import('./types/ai.js').AiPreferenceLine} AiPreferenceLine */
/** @typedef {import('./types/ai.js').AiRobots} AiRobots */
/** @typedef {import('./types/ai.js').AiPageRecord} AiPageRecord */
/** @typedef {import('./types/ai.js').AiPolicy} AiPolicy */
/** @typedef {import('./types/ai.js').LlmsTxtResult} LlmsTxtResult */
/** @typedef {import('./types/ai.js').AiSummary} AiSummary */

// The cro module and the observations of a run: types/forms.js
/** @typedef {import('./types/forms.js').FormRecord} FormRecord */
/** @typedef {import('./types/forms.js').NameSource} NameSource */
/** @typedef {import('./types/forms.js').ControlRecord} ControlRecord */
/** @typedef {import('./types/forms.js').FirstAction} FirstAction */
/** @typedef {import('./types/forms.js').ButtonExample} ButtonExample */
/** @typedef {import('./types/forms.js').ButtonsRecord} ButtonsRecord */
/** @typedef {import('./types/forms.js').FormsRecord} FormsRecord */
/** @typedef {import('./types/forms.js').Observation} Observation */

// Security signals: types/security.js
/** @typedef {import('./types/security.js').HiddenLinkRecord} HiddenLinkRecord */
/** @typedef {import('./types/security.js').EmbedRecord} EmbedRecord */
/** @typedef {import('./types/security.js').TermHits} TermHits */
/** @typedef {import('./types/security.js').SecurityHeaders} SecurityHeaders */
/** @typedef {import('./types/security.js').PageSecurity} PageSecurity */
/** @typedef {import('./types/security.js').WordPressPageRecord} WordPressPageRecord */
/** @typedef {import('./types/security.js').VersionRange} VersionRange */
/** @typedef {import('./types/security.js').WordfenceSoftware} WordfenceSoftware */
/** @typedef {import('./types/security.js').WordfenceRecord} WordfenceRecord */
/** @typedef {import('./types/security.js').WordfenceCopyright} WordfenceCopyright */
/** @typedef {import('./types/security.js').WordfenceFeed} WordfenceFeed */
/** @typedef {import('./types/security.js').ComponentVersion} ComponentVersion */
/** @typedef {import('./types/security.js').WordPressData} WordPressData */

// Image files: types/media.js
/** @typedef {import('./types/media.js').ImageFileResult} ImageFileResult */
/** @typedef {import('./types/media.js').ImageFilesSummary} ImageFilesSummary */

// Sharing previews and app links: types/sharing.js
/** @typedef {import('./types/sharing.js').SocialImagesSummary} SocialImagesSummary */
/** @typedef {import('./types/sharing.js').AppFileResult} AppFileResult */
/** @typedef {import('./types/sharing.js').AppFiles} AppFiles */
/** @typedef {import('./types/sharing.js').AppFilesSummary} AppFilesSummary */
/** @typedef {import('./types/sharing.js').AppsProfile} AppsProfile */
/** @typedef {import('./types/sharing.js').NotRequestedSummary} NotRequestedSummary */

// Crawl: types/crawl.js
/** @typedef {import('./types/crawl.js').RobotsSummary} RobotsSummary */
/** @typedef {import('./types/crawl.js').SitemapFile} SitemapFile */
/** @typedef {import('./types/crawl.js').SitemapSummary} SitemapSummary */
/** @typedef {import('./types/crawl.js').CrawlBlock} CrawlBlock */
/** @typedef {import('./types/crawl.js').HttpProbe} HttpProbe */
/** @typedef {import('./types/crawl.js').CrawlResult} CrawlResult */
/** @typedef {import('./types/crawl.js').CrawlJob} CrawlJob */
/** @typedef {import('./types/crawl.js').OutboundResult} OutboundResult */

// Core Web Vitals: types/vitals.js
/** @typedef {import('./types/vitals.js').LabMetrics} LabMetrics */
/** @typedef {import('./types/vitals.js').LabAudit} LabAudit */
/** @typedef {import('./types/vitals.js').FieldMetric} FieldMetric */
/** @typedef {import('./types/vitals.js').FieldRecord} FieldRecord */
/** @typedef {import('./types/vitals.js').VitalsPage} VitalsPage */
/** @typedef {import('./types/vitals.js').VitalsData} VitalsData */

// Checks: types/checks.js
/** @typedef {import('./types/checks.js').InlinkRef} InlinkRef */
/** @typedef {import('./types/checks.js').CheckContext} CheckContext */
/** @typedef {import('./types/checks.js').PageTarget} PageTarget */
/** @typedef {import('./types/checks.js').PageQueries} PageQueries */
/** @typedef {import('./types/checks.js').SearchQueryRow} SearchQueryRow */
/** @typedef {import('./types/checks.js').KeywordRow} KeywordRow */
/** @typedef {import('./types/checks.js').CheckResult} CheckResult */
/** @typedef {import('./types/checks.js').CheckDef} CheckDef */
/** @typedef {import('./types/checks.js').Finding} Finding */
/** @typedef {import('./types/checks.js').FindingSource} FindingSource */
/** @typedef {import('./types/checks.js').CheckStat} CheckStat */
/** @typedef {import('./types/checks.js').ModuleScore} ModuleScore */
/** @typedef {import('./types/checks.js').AuditResult} AuditResult */

// Storage: types/run.js
/** @typedef {import('./types/run.js').RepoSummary} RepoSummary */
/** @typedef {import('./types/run.js').FixResult} FixResult */
/** @typedef {import('./types/run.js').FixVerification} FixVerification */
/** @typedef {import('./types/run.js').Run} Run */
/** @typedef {import('./types/run.js').RunIndexEntry} RunIndexEntry */
/** @typedef {import('./types/run.js').Profile} Profile */
