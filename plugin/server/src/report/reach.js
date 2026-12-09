// The report's section on reach on social platforms, from analytics exports of
// TikTok Studio, X and Meta Business Suite (Instagram) the user downloaded:
// views, reach, visits and clicks, not
// search. Supplied by the user, not measured; it changes no check, finding or
// score.

/** @import { InstagramImport, ReachImport, TiktokImport, XImport } from '../imports/reach-record.js' */

/** Posts listed from an X or Instagram export. */
export const POSTS_LISTED = 10;

export const REACH_SUPPLIED =
  'Imported from analytics exports the user downloaded. The figures are what each platform reports for the account; Seekwide did not measure them and sent no request to the platforms. They show reach, not search.';

/**
 * @typedef {{file: string, imported: string, period: string, figures: {label: string, value: string}[], notes: string[]}} ReachPart
 * @typedef {Object} ReachView
 * @property {string} supplied
 * @property {(ReachPart & {months: {month: string, days: string, video_views: string, profile_views: string}[]})|null} tiktok
 * @property {(ReachPart & {posts: {date: string, impressions: string, engagements: string, url_clicks: string, profile_visits: string, url: string|null}[]})|null} x
 * @property {(ReachPart & {posts: {date: string, type: string, views: string, reach: string, likes: string, comments: string, saves: string, url: string|null}[]})|null} instagram
 */

const count = (/** @type {number} */ value) => value.toLocaleString('en-US');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * The section on reach on social platforms, or null without an import.
 * @param {ReachImport[]} imports
 * @returns {ReachView|null}
 */
export function viewReach(imports) {
  if (imports.length === 0) return null;
  const tiktok = /** @type {TiktokImport|undefined} */ (imports.find((data) => data.source === 'tiktok_overview'));
  const x = /** @type {XImport|undefined} */ (imports.find((data) => data.source === 'x_post_analytics'));
  const instagram = /** @type {InstagramImport|undefined} */ (imports.find((data) => data.source === 'instagram_content'));
  return { supplied: REACH_SUPPLIED, tiktok: tiktok === undefined ? null : viewTiktok(tiktok), x: x === undefined ? null : viewX(x), instagram: instagram === undefined ? null : viewInstagram(instagram) };
}

/** @param {TiktokImport} data */
function viewTiktok(data) {
  /** @type {Map<string, {days: number, video_views: number, profile_views: number}>} */
  const byMonth = new Map();
  for (const day of data.days) {
    const key = day.date.slice(0, 7);
    const month = byMonth.get(key) ?? { days: 0, video_views: 0, profile_views: 0 };
    month.days += 1;
    month.video_views += day.video_views;
    month.profile_views += day.profile_views;
    byMonth.set(key, month);
  }
  const t = data.totals;
  return {
    file: data.file.path,
    imported: data.imported_at.slice(0, 10),
    period: `${data.period.start} to ${data.period.end}`,
    figures: [
      { label: 'Video views', value: count(t.video_views) },
      { label: 'Profile views', value: count(t.profile_views) },
      { label: 'Likes', value: count(t.likes) },
      { label: 'Comments', value: count(t.comments) },
      { label: 'Shares', value: count(t.shares) },
    ],
    months: [...byMonth.entries()].map(([key, month]) => ({
      month: `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`, days: count(month.days), video_views: count(month.video_views), profile_views: count(month.profile_views),
    })),
    notes: [
      ...(data.period.from === 'user' ? ['The period is the one the user gave: TikTok writes the days without their year.'] : []),
      ...(data.counts.negative_values > 0 ? [`TikTok wrote ${count(data.counts.negative_values)} negative daily count${data.counts.negative_values === 1 ? '' : 's'}, kept as written.`] : []),
    ],
  };
}

/** @param {XImport} data */
function viewX(data) {
  const t = data.totals;
  return {
    file: data.file.path,
    imported: data.imported_at.slice(0, 10),
    period: `${data.period.start} to ${data.period.end}`,
    figures: [
      { label: 'Posts', value: count(t.posts) },
      { label: 'Impressions', value: count(t.impressions) },
      { label: 'Engagements', value: count(t.engagements) },
      { label: 'Profile visits', value: count(t.profile_visits) },
      { label: 'URL clicks', value: count(t.url_clicks) },
      { label: 'New follows', value: count(t.new_follows) },
    ],
    posts: data.top.slice(0, POSTS_LISTED).map((post) => ({
      date: post.date, impressions: count(post.impressions), engagements: count(post.engagements), url_clicks: count(post.url_clicks), profile_visits: count(post.profile_visits), url: post.url,
    })),
    notes: [
      `The ${Math.min(POSTS_LISTED, data.top.length)} posts with the most URL clicks, then the most impressions, are listed.`,
      'URL clicks are clicks on links in the posts, to any address, not only to the site. The text of the posts is not stored.',
    ],
  };
}

/** How the report names each type of Instagram post: in the table, then counted one and more. */
const IG_TYPE_NAMES = /** @type {const} */ ({ reel: ['Reel', 'reel', 'reels'], loop: ['Loop', 'loop', 'loops'], image: ['Image', 'image', 'images'], other: ['Other', 'post of another type', 'posts of another type'] });

/** @param {InstagramImport} data */
function viewInstagram(data) {
  const t = data.totals;
  const types = /** @type {(keyof typeof IG_TYPE_NAMES)[]} */ (Object.keys(IG_TYPE_NAMES)).filter((key) => data.by_type[key].posts > 0);
  return {
    file: data.file.path,
    imported: data.imported_at.slice(0, 10),
    period: `${data.period.start} to ${data.period.end}`,
    figures: [
      { label: 'Posts', value: count(t.posts) },
      { label: 'Views', value: count(t.views) },
      { label: 'Reach (sum of posts)', value: count(t.reach) },
      { label: 'Likes', value: count(t.likes) },
      { label: 'Comments', value: count(t.comments) },
      { label: 'Shares', value: count(t.shares) },
      { label: 'Saves', value: count(t.saves) },
      { label: 'Follows', value: count(t.follows) },
    ],
    posts: data.top.slice(0, POSTS_LISTED).map((post) => ({
      date: post.date, type: IG_TYPE_NAMES[post.type][0], views: count(post.views), reach: count(post.reach), likes: count(post.likes), comments: count(post.comments), saves: count(post.saves), url: post.url,
    })),
    notes: [
      `By type: ${types.map((key) => `${count(data.by_type[key].posts)} ${IG_TYPE_NAMES[key][data.by_type[key].posts === 1 ? 1 : 2]} (${count(data.by_type[key].views)} views)`).join(', ')}.`,
      `The ${Math.min(POSTS_LISTED, data.top.length)} posts with the most views, then the most reach, are listed.`,
      'Each figure is the post\'s lifetime total up to the day of the export. Reach is the sum of each post\'s reach, so an account reached by two posts counts twice. The captions and the account\'s name are not stored.',
    ],
  };
}
