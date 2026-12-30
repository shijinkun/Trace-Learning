// 稀有度是每件装扮的固定属性，与抽取顺序和解锁记录无关。
function collection(series, common, rare, special) {
  const rows = (items, rarity) => items.map(([id, name]) => Object.freeze({ id, name, series, rarity }));
  return [...rows(common, '常见'), ...rows(rare, '稀有'), ...rows(special, '典藏')];
}

export const OUTFITS = Object.freeze([
  ...collection('春野来信', [
    ['hat', '杏色小草帽'], ['flower', '耳边小野花'], ['sprout', '露珠小芽'],
    ['cherries', '双生樱桃'], ['kerchief', '野餐方巾'], ['mushroom', '红伞蘑菇'],
  ], [
    ['butterfly', '琉璃蝶翼'], ['bee', '采蜜小队'], ['sunflower', '向阳花环'],
  ], [['forest', '林间鹿角冠']]),

  ...collection('深海寻宝', [
    ['shell', '珍珠贝夹'], ['sailor', '蓝白水手领'], ['starfish', '粉红海星'],
    ['snorkel', '潜水镜'], ['float', '救生圈'], ['captain', '见习船长'],
  ], [
    ['jelly', '月光水母'], ['crab', '小蟹双钳'], ['whale', '喷泉蓝鲸'],
  ], [['mermaid', '人鱼潮汐冠']]),

  ...collection('星际漫游', [
    ['moon', '弯月流苏'], ['starshade', '星形墨镜'], ['antenna', '信号天线'],
    ['rocket', '升空火箭'], ['orbit', '行星光环'], ['ufo', '迷你飞碟'],
  ], [
    ['astronaut', '太空头盔'], ['wizard', '银河巫师帽'], ['comet', '流星缎带'],
  ], [['eclipse', '日蚀金轮']]),

  ...collection('糖果茶会', [
    ['bow', '薄荷小领结'], ['berry', '草莓发夹'], ['chef', '云朵厨师帽'],
    ['sugar', '莓果硬糖'], ['toast', '煎蛋吐司'], ['pudding', '焦糖布丁'],
  ], [
    ['sundae', '双球甜筒'], ['matcha', '抹茶珍奶'], ['cake', '烛光蛋糕'],
  ], [['teapot', '玫瑰瓷茶壶']]),

  ...collection('书桌奇想', [
    ['glasses', '圆圆读书镜'], ['pencil', '彩铅发卡'], ['book', '翻页小书'],
    ['paint', '画家调色盘'], ['tie', '学院领带'], ['beret', '画室贝雷帽'],
  ], [
    ['music', '随身听耳机'], ['detective', '侦探单片镜'], ['plane', '纸飞机航线'],
  ], [['graduate', '毕业纪念礼']]),
]);

const byId = new Map(OUTFITS.map((item) => [item.id, item]));
export function outfitById(id) {
  return byId.get(id);
}
