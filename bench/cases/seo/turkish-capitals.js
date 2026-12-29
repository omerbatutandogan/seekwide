/** A clean page in Turkish with about 100 words of its own. */
const sayfa = ({ title, path, h1, description, body = '' }) => ({
  body: `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="{origin}${path}">
</head>
<body>
<h1>${h1}</h1>
<p>Bu sayfada ${h1} hakkında en çok sorulan soruları yanıtlıyoruz. Dükkânımız iskelenin karşısında, eski buz deposunun alt katında. Hafta içi sabah dokuzdan akşam yediye, cumartesi günleri öğlene kadar açığız.</p>
<p>${h1} için gelmeden önce aramanız yeterli, randevu gerekmiyor. Ürünlere dokunabilir, deneyebilir, ustaya danışabilirsiniz. Beğenmediğiniz ürünü on dört gün içinde fişiyle birlikte geri getirirseniz ödemeniz aynı gün iade edilir.</p>
<p>Uzakta oturuyorsanız ${h1} için telefonla da sipariş alıyoruz. Paketler ertesi sabah yola çıkar ve çoğunlukla iki günde elinize ulaşır. Kargo ücreti ağırlığa göre değişir; tutarı ödemeden önce size söyleriz. Sorunuz varsa yazın, aynı gün içinde yanıt veririz; acelesi olanlar dükkânın telefonunu arasın.</p>
${body}
<p><a href="/">Ana sayfa</a></p>
</body>
</html>`,
});

export default {
  id: 'turkish-capitals',
  about: 'A Turkish shop writes some titles and descriptions in capitals. In Turkish I is the capital of ı and İ the capital of i, and ı and i are two letters.',
  source: [
    'docs/CHECKS-SPEC.md: seo.title.duplicate, seo.meta_description.duplicate (compared lower-cased)',
    'https://www.unicode.org/Public/UCD/latest/ucd/SpecialCasing.txt (Turkish and Azeri: I to ı, İ to i)',
  ],
  routes: {
    '/': sayfa({
      title: 'Yelkovan Dükkân: iskelenin karşısında',
      path: '/',
      h1: 'Yelkovan Dükkân',
      description: 'Denizciler ve denizi sevenler için küçük bir dükkân.',
      body: `<ul>
<li><a href="/kis-indirimi">Kış indirimi</a></li>
<li><a href="/kampanya">Kampanya</a></li>
<li><a href="/iade">İade</a></li>
<li><a href="/iade-formu">İade formu</a></li>
<li><a href="/dis-bakim">Diş bakımı</a></li>
<li><a href="/dis-yuzey">Dış yüzeyler</a></li>
</ul>`,
    }),
    '/kis-indirimi': sayfa({
      title: 'Kış indirimi: balıkçı kazakları ve atkılar',
      path: '/kis-indirimi',
      h1: 'Kış indirimi',
      description: 'Balıkçı kazaklarında ve atkılarda şubat sonuna kadar indirim.',
    }),
    '/kampanya': sayfa({
      title: 'KIŞ İNDİRİMİ: BALIKÇI KAZAKLARI VE ATKILAR',
      path: '/kampanya',
      h1: 'Bu ayın kampanyası',
      description: 'Bu ay kazak alana atkı yarı fiyatına.',
    }),
    '/iade': sayfa({
      title: 'İade koşulları',
      path: '/iade',
      h1: 'İade koşulları',
      description: 'Kullanılmamış ürünler on dört gün içinde, fişiyle birlikte iade alınır.',
    }),
    '/iade-formu': sayfa({
      title: 'İade formu ve adresimiz',
      path: '/iade-formu',
      h1: 'İade formu',
      description: 'KULLANILMAMIŞ ÜRÜNLER ON DÖRT GÜN İÇİNDE, FİŞİYLE BİRLİKTE İADE ALINIR.',
    }),
    '/dis-bakim': sayfa({
      title: 'Diş bakım ürünleri ve fırçalar',
      path: '/dis-bakim',
      h1: 'Diş bakım ürünleri',
      description: 'Teknede az su harcayan diş macunları ve bambu fırçalar.',
    }),
    '/dis-yuzey': sayfa({
      title: 'Dış bakım ürünleri ve fırçalar',
      path: '/dis-yuzey',
      h1: 'Dış bakım ürünleri',
      description: 'Teknenin dışını temizlemek için sabunlar ve saplı fırçalar.',
    }),
  },
  expect: [
    { check: 'seo.title.duplicate', path: '/kampanya', result: 'fail', why: '/kis-indirimi has the same title in lower case: on a Turkish page KIŞ İNDİRİMİ in lower case is kış indirimi.' },
    { check: 'seo.meta_description.duplicate', path: '/iade-formu', result: 'fail', why: '/iade has the same description in lower case: in Turkish I is the capital of ı and İ of i.' },
    { check: 'seo.title.duplicate', path: '/dis-bakim', result: 'quiet', why: 'Diş (tooth) and dış (outside) are two words; lower-casing does not make ı and i one letter.' },
  ],
};
