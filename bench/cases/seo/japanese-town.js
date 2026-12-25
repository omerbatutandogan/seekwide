import { page } from '../page.js';

const html = ({ path, title, description, body }) => ({
  body: `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="{origin}${path}">
</head>
<body>
${body}
<p><a href="/">トップへ</a></p>
</body>
</html>`,
});

const TOWN = `<h1>霧浜町の歩き方</h1>
<p>霧浜町は山と海にはさまれた小さな港町です。朝五時になると漁船が次々に戻り、市場では水揚げされたばかりの魚がその場で競りにかけられます。見学は無料で長靴は受付で借りられます。市場の二階には食堂があり、漁師と同じ朝ごはんを六百円で食べられます。</p>
<p>町の中心から灯台までは歩いて二十分ほどです。道はゆるやかな上り坂で、途中に古い石垣と小さな神社があります。春には山桜が咲き、秋には港から上がる霧が坂の途中まで届きます。灯台の中は土曜日と日曜日だけ開いていて、係の人が昔の灯りの仕組みを説明してくれます。</p>
<p>雨の日には資料館をおすすめします。かつて使われていた木の船や網や嵐の記録をつけた日誌が展示され、子ども向けに結び方を教える教室も毎月開かれています。入館料は大人三百円で中学生以下は無料です。館内の喫茶室では町で焼いた器でお茶を出しています。</p>
<p>駅からはバスが一時間に二本出ています。最終のバスは午後七時十分なので夕日を見てから帰る方は時刻表を先に確かめてください。車で来る方は港の入口にある広い駐車場を使えます。宿は十二軒あり、どの宿も家族で営まれています。予約は電話でも窓口でも受け付けています。</p>
<p>夏の終わりには灯籠を海に流す祭りがあり、町の人も旅の人も一緒に桟橋に並びます。冬は風が強いので帽子と手袋を忘れずに持ってきてください。港の事務所では傘と双眼鏡を無料で貸していて、返す場所は駅の売店でもかまいません。道に迷ったときは白い柱の立つ角まで戻ると案内の地図があります。町の人は話し好きなので、気軽に声をかけてみてください。</p>`;

const MUSEUM = `<h1>資料館のご案内</h1>
<p>資料館は港の古い倉庫を直した建物で、町の漁と暮らしの道具を集めて展示しています。一階には木造の船が三そう置かれ、二階には網を編む仕事場がそのまま残っています。展示の説明は日本語と英語で書かれています。</p>
<p>開館時間は午前九時半から午後五時までで、入館は閉館の三十分前までです。月曜日は休みですが祝日と重なるときは次の日に休みます。団体で来られる場合は前の週までに電話でお知らせください。車いすの方は東側の入口から段差なしで入れます。</p>
<p>館内での写真は自由に撮れますが、三脚とフラッシュは使えません。荷物は受付の横のロッカーに預けられます。帰りには売店で町の職人が作った針と糸の小さな箱をぜひ手に取ってみてください。</p>`;

export default {
  id: 'japanese-town',
  about: 'Japanese is written without spaces between words: long pages whose text has few spaces, one page that really is short, and titles in full-width characters.',
  source: [
    'docs/CHECKS-SPEC.md: seo.content.thin (fewer than 100 words), seo.content.duplicate_body (50 or more words), seo.title.too_long (full-width characters count as 20 px)',
    'https://www.unicode.org/reports/tr29/#Word_Boundaries',
  ],
  routes: {
    '/': page({
      title: 'Kirihama, a port town between hills and sea',
      path: '/',
      body: '<ul lang="ja"><li><a href="/ja/machi">霧浜町の歩き方</a></li><li><a href="/ja/annai">資料館</a></li><li><a href="/ja/annai-insatsu">資料館（印刷用）</a></li><li><a href="/ja/oshirase">お知らせ</a></li><li><a href="/ja/koutsuu">アクセス</a></li></ul>',
    }),
    '/ja/machi': html({
      path: '/ja/machi',
      title: '霧浜町の歩き方｜市場と灯台と資料館',
      description: '朝の市場から灯台の坂道まで、霧浜町を一日で歩くための案内です。',
      body: TOWN,
    }),
    '/ja/annai': html({ path: '/ja/annai', title: '霧浜町資料館のご案内', description: '港の古い倉庫を直した資料館の展示と開館時間をご案内します。', body: MUSEUM }),
    '/ja/annai-insatsu': html({ path: '/ja/annai-insatsu', title: '霧浜町資料館のご案内（印刷用）', description: '資料館のご案内を紙に印刷するためのページです。', body: MUSEUM }),
    '/ja/oshirase': html({
      path: '/ja/oshirase',
      title: '資料館からのお知らせ：臨時休館',
      description: '台風のため八月三日は資料館を休みます。',
      body: '<h1>臨時休館のお知らせ</h1>\n<p>台風のため、八月三日は資料館を休みます。</p>',
    }),
    '/ja/koutsuu': html({
      path: '/ja/koutsuu',
      title: '霧浜町へのアクセスと駐車場のご案内、バスの時刻表と最終便、船で来る方への注意',
      description: '電車、バス、車、船で霧浜町へ来る方のための案内です。',
      body: `<h1>霧浜町へのアクセス</h1>
<p>電車の駅は町の北側にあり、港までは歩いて十五分です。バスは駅前から一時間に二本出ていて、市場と灯台と資料館の前に停まります。車で来る方は港の入口の駐車場に停めてください。船で来る方は前の日までに港の事務所へ連絡し、係の人に場所を聞いてください。</p>
<p>最終のバスは午後七時十分に市場の前を出ます。それより遅くなる方は駅前の会社にタクシーを頼めますが、台数が少ないので早めに電話をしてください。大きな荷物は駅の窓口で夕方まで預かってもらえます。</p>`,
    }),
  },
  expect: [
    { check: 'seo.content.thin', path: '/ja/machi', result: 'quiet', why: 'The page has several hundred words; Japanese puts no spaces between them, so counting by spaces finds only a few.' },
    { check: 'seo.content.thin', path: '/ja/oshirase', result: 'fail', why: 'One heading and one sentence: far fewer than 100 words, however they are counted.' },
    { check: 'seo.content.duplicate_body', path: '/ja/annai-insatsu', result: 'fail', why: '/ja/annai shows the same text of well over 50 words, and each page names itself as canonical.' },
    { check: 'seo.title.too_long', path: '/ja/koutsuu', result: 'fail', why: 'The title has 38 full-width characters of 20 px each: 760 px, over 580.' },
    { check: 'seo.title.too_long', path: '/ja/machi', result: 'quiet', why: 'The title has 17 full-width characters of 20 px each: 340 px.' },
  ],
};
