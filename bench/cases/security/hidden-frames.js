import { page } from '../page.js';

const pages = {
  '/timetable': ['Timetable', '<iframe src="https://click-count.test/in.php?s=8" title="" width="640" height="360" style="width:0;height:0;border:0"></iframe>'],
  '/webcam': ['Webcam', '<iframe src="https://quay-cam.test/live" title="Live picture of the quay" width="0" height="0" style="width:100%;height:360px;border:0"></iframe>'],
  '/booking': ['Booking', '<iframe src="https://seat-form.test/f/harbour" title="Booking form" scrolling="no" style="width:1px;min-width:100%;height:640px;border:0"></iframe>'],
  '/film': ['The film', '<p><a href="#film-box" class="open-film">Watch the film</a></p><div id="film-box" class="lightbox" style="display:none"><iframe src="https://player.film-host.test/v/20417" title="The harbour in six minutes" width="800" height="450" allowfullscreen></iframe></div>'],
  '/film-archive': ['Film archive', '<p>The old films are being copied.</p><iframe src="https://film-host.test/embed/99120" title="" width="560" height="315" style="display:none"></iframe>'],
  '/map': ['Map', '<div style="position:relative;height:0;overflow:hidden;padding-bottom:56.25%"><iframe src="https://town-map.test/view?p=quay" title="Map of the quay" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0"></iframe></div>'],
  '/guest-book': ['Guest book', '<div style="position:absolute;top:-5000px;left:0"><iframe src="https://free-traffic.test/b" title="" width="300" height="250"></iframe></div>'],
  '/about': ['About us', '<noscript><iframe src="https://tag-box.test/ns.html?id=TB-114" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript><iframe data-src="https://radio-player.test/live" title="Harbour radio" style="display:none"></iframe><iframe src="about:blank" name="print-frame" title="" hidden></iframe>'],
};

export default {
  id: 'hidden-frames',
  about: 'Frames from other sites whose size and place inline CSS decides against their attributes: injected ones, and a webcam, a form, a map and a lightbox that visitors see.',
  source: [
    'docs/CHECKS-SPEC.md: security.embeds.hidden_frame, "Embed" and the note "Embeds"',
    'https://web.dev/articles/hacked-with-malware',
    'https://www.w3.org/TR/CSS22/visudet.html#min-max-widths',
  ],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'security.embeds.hidden_frame', path: '/timetable', result: 'fail', why: 'The inline style wins over the width and height attributes, so the frame is 0 by 0 px.' },
    { check: 'security.embeds.hidden_frame', path: '/webcam', result: 'quiet', why: 'The inline style wins over the attributes of 0, so the frame is 360 px high and as wide as the page.' },
    { check: 'security.embeds.hidden_frame', path: '/booking', result: 'quiet', why: 'min-width: 100% wins over width: 1px (CSS 2.2, 10.4), the usual way to keep a form frame responsive, so the frame is as wide as the page.' },
    { check: 'security.embeds.hidden_frame', path: '/film', result: 'quiet', why: 'A player on a host that starts with player. and hidden only by the box around it is a lightbox waiting to be opened.' },
    { check: 'security.embeds.hidden_frame', path: '/film-archive', result: 'fail', why: 'The player\'s own markup hides it, and only a player hidden by an element around it is excused.' },
    { check: 'security.embeds.hidden_frame', path: '/map', result: 'quiet', why: 'A box of height 0 whose padding gives it its height is a responsive wrapper; the map is visible.' },
    { check: 'security.embeds.hidden_frame', path: '/guest-book', result: 'fail', why: 'The box around the frame stands 5000 px above the page, and the frame is no media player.' },
    { check: 'security.embeds.hidden_frame', path: '/about', result: 'quiet', why: 'The frame in noscript is text for a parser that runs scripts, and the other two load nothing from another host.' },
  ],
};
