import { page } from '../page.js';

/** A page whose title and heading differ, in any language. */
const doc = ({ lang, dir = 'ltr', title, h1, path, body }) => ({
  headers: { 'content-type': 'text/html; charset=utf-8' },
  body: `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${h1}">
<link rel="canonical" href="{origin}${path}">
</head>
<body>
<main>
<h1>${h1}</h1>
${body}
</main>
</body>
</html>`,
});

export default {
  id: 'title-scripts',
  about: 'Titles in another writing system than the page, on a Japanese page without spaces between words and on a Hindi one, next to titles and pages that mix two scripts.',
  source: [
    'docs/CHECKS-SPEC.md: sxo.title.script_mismatch',
    'https://developers.google.com/search/docs/appearance/title-link',
  ],
  routes: {
    '/': page({
      title: 'Nordkai night ferry',
      path: '/',
      body: `<ul>
<li><a href="/ja/night-ferry">夜行フェリーの時刻と運賃</a></li>
<li><a href="/hi/naav">रात की नाव का समय और किराया</a></li>
<li><a href="/ja/boats">貸しボートのご案内</a></li>
<li><a href="/el/timetable">Δρομολόγια του νυχτερινού πλοίου</a></li>
<li><a href="/both">The night ferry in two languages</a></li>
<li><a href="/ru/kassa">Билетная касса у причала</a></li>
</ul>`,
    }),
    '/ja/night-ferry': doc({
      lang: 'ja',
      title: 'Night ferry timetable and fares',
      h1: '夜行フェリーの時刻と運賃',
      path: '/ja/night-ferry',
      body: `<p>夜行フェリーは毎晩二十一時に北埠頭を出港し、翌朝六時に島の港へ着きます。乗船の受付は出港の一時間前に始まり、十五分前に締め切りますので、お車でお越しの方は余裕をもってお集まりください。船内には個室のほかに横になれる広間と小さな食堂があり、朝食は五時から召し上がれます。冬のあいだは風の強い日に欠航することがあります。欠航の知らせは当日の正午までにこのページに載せ、予約された方には電話でもお伝えします。</p>
<p>運賃は大人片道四千八百円で子どもは半額です。自転車は無料で積めます。切符は窓口か電話で買えます。窓口は朝九時から夜九時まで開いています。犬や猫は専用の部屋で過ごしていただきますので、予約のときに係の者へお知らせください。港までは中央駅から路面電車で十二分かかり、終点で降りると目の前が乗り場です。駐車場は百台分あり、最初の一晩は無料です。忘れ物は窓口で三か月のあいだ保管しています。</p>`,
    }),
    '/hi/naav': doc({
      lang: 'hi',
      title: 'Raat ki naav ka samay aur kiraya',
      h1: 'रात की नाव का समय और किराया',
      path: '/hi/naav',
      body: `<p>रात की नाव हर शाम नौ बजे उत्तरी घाट से चलती है और सुबह छह बजे द्वीप के बंदरगाह पर पहुँचती है। यात्रियों का प्रवेश एक घंटा पहले शुरू होता है और पंद्रह मिनट पहले बंद हो जाता है, इसलिए गाड़ी से आने वाले लोग समय से पहले आएँ। नाव में सोने के कमरे, एक बड़ा हॉल और छोटा भोजनालय है, जहाँ सुबह पाँच बजे से नाश्ता मिलता है।</p>
<p>सर्दियों में तेज़ हवा के कारण नाव रद्द हो सकती है। ऐसी सूचना उसी दिन दोपहर तक इस पन्ने पर दी जाती है और टिकट लेने वालों को फ़ोन भी किया जाता है। बड़ों का टिकट चार सौ रुपये का है और बच्चों का आधा। साइकिल का कोई किराया नहीं लगता।</p>`,
    }),
    '/ja/boats': doc({
      lang: 'ja',
      title: 'NORDKAI BOAT HOUSE 貸しボート',
      h1: '貸しボートのご案内',
      path: '/ja/boats',
      body: `<p>北埠頭のボート小屋では、手漕ぎの舟と小さな帆の艇をお貸ししています。初めての方には係の者が岸のそばで漕ぎ方をお教えします。救命胴衣は大人用も子ども用もそろえていますので、手ぶらでお越しいただけます。貸し出しは一時間から承り、半日や一日の料金もあります。</p>
<p>風が強くなると赤い旗を上げます。旗が見えたら岸へお戻りください。迎えの舟が必要なときは、艇に積んである笛を三回鳴らしてください。</p>`,
    }),
    '/el/timetable': doc({
      lang: 'el',
      title: 'Nordkai – Δρομολόγια',
      h1: 'Δρομολόγια του νυχτερινού πλοίου',
      path: '/el/timetable',
      body: `<p>Το νυχτερινό πλοίο φεύγει κάθε βράδυ στις εννέα από τη βόρεια προβλήτα και φτάνει στο λιμάνι του νησιού στις έξι το πρωί. Η επιβίβαση αρχίζει μία ώρα πριν από την αναχώρηση και κλείνει ένα τέταρτο νωρίτερα, γι' αυτό όσοι ταξιδεύουν με αυτοκίνητο καλό είναι να έρχονται εγκαίρως.</p>
<p>Στο πλοίο υπάρχουν καμπίνες, μια μεγάλη αίθουσα με αναπαυτικά καθίσματα και ένα μικρό εστιατόριο που σερβίρει πρωινό από τις πέντε. Τον χειμώνα τα δρομολόγια μπορεί να σταματήσουν όταν φυσάει πολύ.</p>`,
    }),
    '/both': doc({
      lang: 'en',
      title: 'The night ferry in two languages',
      h1: 'The night ferry in two languages',
      path: '/both',
      body: `<p>The ferry leaves the north quay every evening at nine and reaches the island at six in the morning. Boarding starts an hour before departure, so come early if you bring a car. There are cabins, a quiet lounge and a small restaurant.</p>
<p lang="el">Το πλοίο φεύγει κάθε βράδυ στις εννέα από τη βόρεια προβλήτα και φτάνει στο νησί στις έξι το πρωί. Η επιβίβαση αρχίζει μία ώρα πριν από την αναχώρηση, γι' αυτό ελάτε εγκαίρως αν έχετε αυτοκίνητο. Υπάρχουν καμπίνες, μια ήσυχη αίθουσα και ένα μικρό εστιατόριο.</p>`,
    }),
    '/ru/kassa': doc({
      lang: 'ru',
      title: 'Nordkai ticket office',
      h1: 'Билетная касса у причала',
      path: '/ru/kassa',
      body: '<p>Касса открыта с девяти утра до девяти вечера. Билеты продаём у причала и по телефону.</p>',
    }),
  },
  expect: [
    { check: 'sxo.title.script_mismatch', path: '/ja/night-ferry', result: 'fail', why: 'The page is about four hundred characters of Japanese, more than 200 words written without spaces, and the title has no Japanese character.' },
    { check: 'sxo.title.script_mismatch', path: '/hi/naav', result: 'fail', why: 'The page is in Hindi and its title in Hindi written with Latin letters, the case Google\'s page warns of.' },
    { check: 'sxo.title.script_mismatch', path: '/ja/boats', result: 'quiet', why: 'The title mixes a Latin name with Japanese; letters of the page\'s own script are there.' },
    { check: 'sxo.title.script_mismatch', path: '/el/timetable', result: 'quiet', why: 'The title has Greek letters next to the Latin site name.' },
    { check: 'sxo.title.script_mismatch', path: '/both', result: 'quiet', why: 'Half of the letters are Latin and half Greek, so no writing system reaches 60 percent and there is none to miss.' },
    { check: 'sxo.title.script_mismatch', path: '/ru/kassa', result: 'quiet', why: 'The page has fewer than 50 words of visible text, too few to be a unit.' },
  ],
};
