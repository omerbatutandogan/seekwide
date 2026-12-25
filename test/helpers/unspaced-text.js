// Texts in writing systems that put no space between words, written for the tests, and a page record read from HTML.

import { extractPage } from '../../plugin/server/src/extract/page.js';
import { makeFetch, makeInput } from '../extract/fetch-result.js';
import { SITE } from './factories.js';

/** @import { PageRecord } from '../../plugin/server/src/types.js' */

/** A workshop for garden tools: about 300 characters. */
export const JAPANESE = '私たちは園芸用の道具を作る小さな工房です。剪定ばさみや移植ごては一本ずつ手で仕上げ、柄だけを取り替えられる形にしています。'
  + '刃が鈍くなったら工房へお送りください。研ぎ直して一週間ほどでお返しします。初めて庭仕事をする方には、土の硬さや手の大きさに合わせて道具を選ぶお手伝いをしています。'
  + '展示室は月曜日を除いて毎日開いており、実際に手に取って重さを確かめられます。駅から歩いて十分ほどの川沿いにあり、自動車でお越しの場合は裏庭に三台まで止められます。'
  + '修理の相談だけでもお気軽にお立ち寄りください。見学に予約や料金はいりません。十二月から二月までは夕方四時に閉めるので、出かける前に電話で確かめていただくと安心です。';

/** A bicycle repair shop: about 300 characters. */
export const CHINESE = '我们的自行车修理铺开在老城区的一条小巷里，已经营业二十多年。无论是更换轮胎、调整刹车还是清洗链条，大多数工作当天就能完成。'
  + '如果需要订购零件，我们会先告诉您价格和时间，得到同意以后再动手。店里还出租适合山路的自行车，租金包括头盔和车锁，押金在还车时退回。'
  + '每个星期六上午，师傅会教孩子们怎样补胎和检查刹车，不收任何费用，只需要提前一天打电话报名。冬天骑车的人少，我们会用这段时间翻新旧车，然后捐给附近的学校。'
  + '从地铁站出来向南走五分钟就能看到我们的蓝色招牌，门口有地方停车。有问题可以打电话，也可以直接到店里来，我们很乐意帮忙看看您的车哪里不对。工具也可以借用，您可以在工作台上自己动手，师傅会在旁边指点。';

/** A coffee roaster: about 400 characters. Thai puts a space between sentences and clauses, not between words. */
export const THAI = 'โรงคั่วกาแฟของเราตั้งอยู่ริมคลองเก่าและเปิดให้เข้าชมทุกวันยกเว้นวันจันทร์ เราคั่วเมล็ดกาแฟทีละน้อยเพื่อให้ได้กลิ่นหอมและรสชาติที่สดใหม่เสมอ '
  + 'ผู้ที่สนใจสามารถเรียนวิธีชงกาแฟกับพนักงานของเราได้โดยไม่เสียค่าใช้จ่าย เพียงโทรศัพท์มาจองล่วงหน้าหนึ่งวัน ถ้าซื้อเมล็ดกาแฟกลับบ้านเราจะบดให้เหมาะกับเครื่องที่คุณใช้ '
  + 'และถ้าสั่งทางไปรษณีย์พัสดุจะถึงภายในสามวัน ที่จอดรถอยู่ด้านหลังร้าน ส่วนรถเมล์จอดตรงหน้าประตูทางเข้า';

/**
 * The record of a page with this body, read as the crawler reads it.
 * @param {string} path @param {string} body @param {{lang?: string, title?: string}} [head]
 * @returns {PageRecord}
 */
export function readPage(path, body, { lang = 'ja', title = 'Page' } = {}) {
  const html = `<!doctype html><html lang="${lang}"><head><title>${title}</title></head><body>${body}</body></html>`;
  return extractPage(makeInput(makeFetch({ url: `${SITE}${path}`, html })));
}
