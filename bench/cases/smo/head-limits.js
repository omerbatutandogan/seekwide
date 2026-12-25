import { page, prose } from '../page.js';

const og = (path, title) => `<meta property="og:title" content="${title}">
<meta property="og:type" content="website">
<meta property="og:url" content="{origin}${path}">
<meta property="og:description" content="${title}, with times, prices and the people who run it.">
<meta property="og:image" content="https://img.nordkai.example/share/tide.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The tide gauge at the north quay">`;
const home = '<p><a href="/">Nordkai tide gauge</a></p>';

// 115,000 characters of three bytes each in UTF-8: 345,000 bytes, under 300,000 characters.
const STATIONS = '潮位観測所'.repeat(23000);
// 250,000 bytes of ASCII: inside WhatsApp's 300 KB with room to spare.
const STYLE = '.gauge{color:#123456;padding:4px}\n'.repeat(7400).slice(0, 250000);

export default {
  id: 'head-limits',
  about: 'Where the head of a page ends: closed early by an element that does not belong there, streamed into the body, too long in bytes, or long only in the body.',
  source: [
    'docs/CHECKS-SPEC.md: smo.og.outside_head, smo.og.head_too_late',
    'https://developers.facebook.com/documentation/business-messaging/whatsapp/link-previews/',
    'https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-inhead',
  ],
  routes: {
    '/': page({
      title: 'Nordkai tide gauge',
      path: '/',
      head: og('/', 'Nordkai tide gauge'),
      body: `<ul>
<li><a href="/visit">Visit the gauge</a></li>
<li><a href="/today">Water level today</a></li>
<li><a href="/history">History of the gauge</a></li>
<li><a href="/stations">Stations along the coast</a></li>
<li><a href="/records">Every record since the start</a></li>
<li><a href="/print">Tables to print</a></li>
<li><a href="/colours">Colours of the chart</a></li>
</ul>`,
    }),
    '/visit': page({
      title: 'Visit the gauge',
      path: '/visit',
      head: `<cookie-notice policy="/privacy" lang="en"></cookie-notice>
<script>window.noticeShown = false;</script>
${og('/visit', 'Visit the gauge')}`,
      body: home,
    }),
    '/today': {
      headers: { 'content-type': 'text/html; charset=utf-8' },
      body: `<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><script src="/_next/static/chunks/main-app.js" async=""></script></head><body><main><h1>Water level today</h1>${prose('The water level')}${home}</main><!--$?--><template id="B:0"></template><!--/$--><script>(self.__next_f=self.__next_f||[]).push([0])</script><script>self.__next_f.push([1,"0:[\\"$\\",\\"main\\",null,{}]\\n"])</script><div hidden id="S:0"><title>Water level today</title><meta name="description" content="The height of the water at the north quay, measured every five minutes."/><link rel="canonical" href="{origin}/today"/>${og('/today', 'Water level today').replaceAll('">', '"/>').replaceAll('\n', '')}</div><script>$RC=function(b,c){};$RC("B:0","S:0")</script></body></html>`,
    },
    '/history': page({
      title: 'History of the gauge',
      path: '/history',
      head: og('/history', 'History of the gauge'),
      body: `<template id="share-card">${og('/history', 'History of the gauge')}</template>
<div class="share">${og('/history', 'History of the gauge')}</div>
${home}`,
    }),
    '/stations': page({
      title: 'Stations along the coast',
      path: '/stations',
      head: `<script type="application/json" id="stations">{"names":"${STATIONS}"}</script>
${og('/stations', 'Stations along the coast')}`,
      body: home,
    }),
    '/records': page({
      title: 'Every record since the start',
      path: '/records',
      head: og('/records', 'Every record since the start'),
      body: `<script type="application/json" id="records">{"levels":"${'512,498,503,'.repeat(35000)}"}</script>
${home}`,
    }),
    '/print': page({
      title: 'Tables to print',
      path: '/print',
      head: `<style>${'.row{break-inside:avoid;margin:0}\n'.repeat(12000)}</style>`,
      body: home,
    }),
    '/colours': page({
      title: 'Colours of the chart',
      path: '/colours',
      head: `<style>${STYLE}</style>
${og('/colours', 'Colours of the chart')}`,
      body: home,
    }),
  },
  expect: [
    { check: 'smo.og.outside_head', path: '/visit', result: 'fail', why: 'An element that is not allowed in the head ends it, so the parser puts every tag after the cookie notice into the body.' },
    { check: 'smo.og.outside_head', path: '/today', result: 'fail', why: 'The page streams its metadata: title and og: tags arrive in the body, and WhatsApp asks for them inside the head.' },
    { check: 'smo.og.outside_head', path: '/history', result: 'quiet', why: 'The tags stand in the head; their copies in the body take nothing away.' },
    { check: 'smo.og.head_too_late', path: '/stations', result: 'fail', why: 'The head ends after 345,000 bytes, though it has only 115,000 characters; the limit is 300 KB of the response.' },
    { check: 'smo.og.head_too_late', path: '/records', result: 'quiet', why: 'The head ends in the first two kilobytes; the 420 KB of data stand in the body.' },
    { check: 'smo.og.head_too_late', path: '/print', result: 'quiet', why: 'The head is longer than 300 KB, but the page gives no Open Graph tag, so where it ends changes no preview.' },
    { check: 'smo.og.head_too_late', path: '/colours', result: 'quiet', why: 'The head ends after about 251,000 bytes, inside the first 300 KB.' },
  ],
};
