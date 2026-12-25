/** A clean page in Turkish. `graph`: the JSON-LD as text, because the digits of a number are the point. */
const sayfa = ({ title, path, graph, body = '' }) => ({
  body: `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${title}: adres, telefon ve muayene saatleri.">
<link rel="canonical" href="{origin}${path}">
<script type="application/ld+json">
{ "@context": "https://schema.org", "@graph": ${graph} }
</script>
</head>
<body>
<h1>${title}</h1>
<p>${title} sayfasında muayene saatlerini, yol tarifini ve randevu telefonunu bulursunuz. Randevular hafta içi sabah dokuzda başlar, son hastayı akşam altıda alırız. Diş ağrısı beklemez: acil durumda randevusuz gelin, sizi araya alırız.</p>
<p>İlk muayenede yanınızda kimliğinizi ve varsa eski röntgenlerinizi getirin. Çocuklar için ayrı bir bekleme odamız, tekerlekli sandalye için basamaksız bir girişimiz var. Otopark binanın arkasında, ilk saat ücretsiz.</p>
<p>Tedaviden önce ne yapacağımızı ve ne kadar tutacağını yazılı olarak veririz. Ödemeyi taksitle yapabilirsiniz. ${title} için sorularınızı telefonla da yanıtlıyoruz. Kontrol zamanınız yaklaşınca size kısa bir mesaj göndeririz; gelemeyecekseniz bir gün önceden haber vermeniz yeterli, yeni bir gün buluruz.</p>
${body}
</body>
</html>`,
});

const HOURS = '{ "@type": "OpeningHoursSpecification", "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], "opens": "09:00", "closes": "18:00" }';
const LONG_RANGE = 'Muayene ücretsiz, dolgu ve kanal tedavisi fiyatları muayeneden sonra size özel olarak yazılı biçimde bildirilir';

export default {
  id: 'clinic-branches',
  about: 'A dental clinic with four branches: one address in small and in capital letters, one branch with two phone numbers, coordinates with and without enough digits, an address given by reference.',
  source: [
    'docs/CHECKS-SPEC.md: seo.local.inconsistent, .geo_imprecise, .required_missing, .telephone_no_country_code, .price_range_long',
    'https://developers.google.com/search/docs/appearance/structured-data/local-business',
    'https://www.unicode.org/Public/UCD/latest/ucd/SpecialCasing.txt (Turkish: I to ı, İ to i)',
    'https://www.w3.org/TR/json-ld11/#flattened-document-form (objects with the same @id are one node)',
  ],
  routes: {
    '/': sayfa({
      title: 'Yelkovan Diş Kliniği',
      path: '/',
      graph: `[
  { "@type": "Dentist", "name": "Yelkovan Diş İzmir", "url": "{origin}/izmir/", "telephone": "+90 232 555 01 10",
    "address": { "@type": "PostalAddress", "streetAddress": "Kayıkçı Işık Sokağı No: 12", "addressLocality": "İzmir", "addressCountry": "TR" } },
  { "@type": "Dentist", "name": "Yelkovan Diş Ankara", "url": "{origin}/ankara/", "telephone": "+90 312 555 01 20",
    "address": { "@type": "PostalAddress", "streetAddress": "Gemici Sokağı No: 4", "addressLocality": "Ankara", "addressCountry": "TR" } }
]`,
      body: '<ul><li><a href="/izmir/">İzmir</a></li><li><a href="/ankara/">Ankara</a></li><li><a href="/bursa/">Bursa</a></li><li><a href="/samsun/">Samsun</a></li></ul>',
    }),
    '/izmir/': sayfa({
      title: 'İzmir şubemiz',
      path: '/izmir/',
      graph: `[
  { "@type": "Dentist", "name": "Yelkovan Diş İzmir", "url": "{origin}/izmir/", "telephone": "+90 232 555 01 10",
    "address": { "@type": "PostalAddress", "streetAddress": "KAYIKÇI IŞIK SOKAĞI NO: 12", "addressLocality": "İZMİR", "addressCountry": "TR" },
    "geo": { "@type": "GeoCoordinates", "latitude": 38.43920, "longitude": 27.14100 },
    "openingHoursSpecification": ${HOURS} }
]`,
    }),
    '/ankara/': sayfa({
      title: 'Ankara şubemiz',
      path: '/ankara/',
      graph: `[
  { "@type": "Dentist", "name": "Yelkovan Diş Ankara", "url": "{origin}/ankara/", "telephone": "+90 312 555 01 99",
    "address": { "@type": "PostalAddress", "streetAddress": "Gemici Sokağı No: 4", "addressLocality": "Ankara", "addressCountry": "TR" },
    "geo": { "@type": "GeoCoordinates", "latitude": "39.9208", "longitude": "32.85411" },
    "openingHoursSpecification": ${HOURS} }
]`,
    }),
    '/bursa/': sayfa({
      title: 'Bursa şubemiz',
      path: '/bursa/',
      graph: `[
  { "@type": ["Dentist", "Organization"], "@id": "{origin}/bursa/#klinik", "name": "Yelkovan Diş Bursa", "url": "{origin}/bursa/", "telephone": "(0224) 555 01 30",
    "address": { "@id": "{origin}/bursa/#adres" } },
  { "@type": "PostalAddress", "@id": "{origin}/bursa/#adres", "streetAddress": "Yağmur Sokağı No: 9", "addressLocality": "Bursa", "addressCountry": "TR" }
]`,
    }),
    '/samsun/': sayfa({
      title: 'Samsun şubemiz yakında açılıyor',
      path: '/samsun/',
      graph: `[
  { "@type": "http://schema.org/Dentist", "name": "Yelkovan Diş Samsun", "url": "{origin}/samsun/", "telephone": "+90 362 555 01 40", "priceRange": "${LONG_RANGE}",
    "address": { "@type": "PostalAddress" } }
]`,
    }),
  },
  expect: [
    { check: 'seo.local.inconsistent', path: '/', match: '/izmir/', result: 'quiet', why: 'Both pages give the same address, once in capitals (KAYIKÇI IŞIK is Kayıkçı Işık in Turkish), and addresses are compared without letter case.' },
    { check: 'seo.local.inconsistent', path: '/', match: '/ankara/', result: 'fail', why: 'The start page and /ankara/ describe the same location, by its url, with two phone numbers.' },
    { check: 'seo.local.geo_imprecise', path: '/izmir/', result: 'quiet', why: '38.43920 and 27.14100 are written with five decimal places; the zeros at the end count.' },
    { check: 'seo.local.geo_imprecise', path: '/ankara/', result: 'fail', why: 'The latitude 39.9208 has four decimal places: "The precision must be at least 5 decimal places."' },
    { check: 'seo.local.required_missing', path: '/bursa/', result: 'quiet', why: 'The address names a PostalAddress of the same graph by its @id, and that one has a street and a city.' },
    { check: 'seo.local.telephone_no_country_code', path: '/bursa/', result: 'fail', why: '(0224) 555 01 30 begins with neither + nor 00.' },
    { check: 'seo.local.required_missing', path: '/samsun/', result: 'fail', why: 'http://schema.org/Dentist is a LocalBusiness type, and its PostalAddress has none of the parts of an address.' },
    { check: 'seo.local.price_range_long', path: '/samsun/', result: 'fail', why: 'The text has more than 100 characters: "This field must be shorter than 100 characters."' },
  ],
};
