import { page } from '../page.js';

const home = '<p><a href="/">Nordkai film room</a></p>';
const ld = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
const captioned = (name) => `<video controls width="960" height="540" poster="/img/${name}.jpg"><source src="/video/${name}.mp4" type="video/mp4"><track kind="captions" src="/vtt/${name}.vtt" srclang="en" label="English"></video>`;

export default {
  id: 'videos',
  about: 'Videos whose text tracks are no captions, videos that play without sound, and VideoObject markup with and without its three required properties.',
  source: [
    'docs/CHECKS-SPEC.md: media.video.captions_missing, media.video.structured_data_incomplete',
    'https://www.w3.org/WAI/WCAG22/Techniques/html/H95',
    'https://html.spec.whatwg.org/multipage/media.html#attr-track-kind',
    'https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#boolean-attributes',
    'https://developers.google.com/search/docs/appearance/structured-data/video',
  ],
  routes: {
    '/': page({
      title: 'Nordkai film room',
      path: '/',
      body: `<ul>
<li><a href="/briefing">Safety briefing</a></li>
<li><a href="/lecture">Lecture on tides</a></li>
<li><a href="/webcam">View from the crane</a></li>
<li><a href="/bowline">Tying a bowline</a></li>
<li><a href="/crane">The crane moves</a></li>
<li><a href="/archive">Films from the archive</a></li>
<li><a href="/splice">Splicing an eye</a></li>
<li><a href="/morning">A morning at the quay</a></li>
</ul>`,
    }),
    '/briefing': page({
      title: 'Safety briefing',
      path: '/briefing',
      body: `<video controls width="960" height="540" poster="/img/briefing.jpg">
<source src="/video/briefing.mp4" type="video/mp4">
<track kind="subtitles" src="/vtt/briefing-de.vtt" srclang="de" label="Deutsch" default>
<track src="/vtt/briefing-en.vtt" srclang="en" label="English">
</video>
${home}`,
    }),
    '/lecture': page({
      title: 'Lecture on tides',
      path: '/lecture',
      body: `<video controls width="960" height="540" poster="/img/lecture.jpg">
<source src="/video/lecture.mp4" type="video/mp4">
<track kind="Captions" src="/vtt/lecture.vtt" srclang="en" label="English">
</video>
${home}`,
    }),
    '/webcam': page({
      title: 'View from the crane',
      path: '/webcam',
      body: `<video controls loop playsinline muted="muted" width="960" height="540" poster="/img/webcam.jpg"><source src="/video/webcam.mp4" type="video/mp4"></video>
${home}`,
    }),
    '/splice': page({
      title: 'Splicing an eye',
      path: '/splice',
      body: `<video controls preload="metadata" width="960" height="540" poster="/img/splice.jpg">
<source src="/video/splice.mp4" type="video/mp4">
<track kind="caption" src="/vtt/splice.vtt" srclang="en" label="English">
</video>
${home}`,
    }),
    '/morning': page({
      title: 'A morning at the quay',
      path: '/morning',
      body: `<div class="video-background"><video autoplay loop playsinline preload="auto" width="1600" height="900" poster="/img/morning.jpg"><source src="/video/morning.mp4" type="video/mp4"></video></div>
${home}`,
    }),
    '/bowline': page({
      title: 'Tying a bowline',
      path: '/bowline',
      head: ld({
        '@context': 'https://schema.org',
        '@type': 'VideoObject',
        name: 'Tying a bowline',
        description: 'A knot that does not slip, in four slow steps.',
        uploadDate: '2026-03-02T08:00:00+01:00',
        thumbnail: { '@type': 'ImageObject', url: 'https://media.nordkai.example/bowline.jpg' },
        contentUrl: 'https://media.nordkai.example/bowline.mp4',
      }),
      body: `${captioned('bowline')}\n${home}`,
    }),
    '/crane': page({
      title: 'The crane moves',
      path: '/crane',
      head: ld({
        '@context': 'https://schema.org',
        '@type': 'NewsArticle',
        headline: 'The crane moves to the south quay',
        datePublished: '2026-04-11T06:30:00+02:00',
        video: [{
          '@type': ['VideoObject', 'LearningResource'],
          headline: 'The crane on its way',
          thumbnailUrl: ['https://media.nordkai.example/crane.jpg'],
          uploadDate: '2026-04-11T06:30:00+02:00',
          contentUrl: 'https://media.nordkai.example/crane.mp4',
        }],
      }),
      body: `${captioned('crane')}\n${home}`,
    }),
    '/archive': page({
      title: 'Films from the archive',
      path: '/archive',
      head: ld({
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebPage', '@id': '{origin}/archive', name: 'Films from the archive', video: [{ '@id': '{origin}/archive#film' }] },
          {
            '@type': 'VideoObject',
            '@id': '{origin}/archive#film',
            name: 'The harbour in winter',
            thumbnailUrl: 'https://media.nordkai.example/winter.jpg',
            uploadDate: '2025-12-01T10:00:00+01:00',
          },
        ],
      }),
      body: `${captioned('winter')}\n${home}`,
    }),
  },
  expect: [
    { check: 'media.video.captions_missing', path: '/briefing', result: 'fail', why: 'Both tracks are subtitles (the kind when none is given), and only a track of kind captions passes technique H95.' },
    { check: 'media.video.captions_missing', path: '/lecture', result: 'quiet', why: 'kind="Captions" is the keyword captions, which HTML compares without regard to case.' },
    { check: 'media.video.captions_missing', path: '/webcam', result: 'quiet', why: 'The video is muted, so it has no sound to caption; it is not a spoken video.' },
    { check: 'media.video.captions_missing', path: '/splice', result: 'fail', why: 'caption is no keyword of the kind attribute; HTML reads an unknown kind as metadata, so the video has no captions track.' },
    { check: 'media.video.captions_missing', path: '/morning', result: 'quiet', why: 'A video that starts by itself and has no controls is a background; browsers block its sound, so it is not a spoken video.' },
    { check: 'media.video.structured_data_incomplete', path: '/bowline', result: 'fail', why: 'Google requires thumbnailUrl; the markup has a thumbnail object instead.' },
    { check: 'media.video.structured_data_incomplete', path: '/crane', result: 'fail', why: 'The VideoObject inside the article has a headline and no name, which Google requires.' },
    { check: 'media.video.structured_data_incomplete', path: '/archive', result: 'quiet', why: 'The VideoObject has all three required properties; the page only refers to it by @id, and a description is not required.' },
  ],
};
