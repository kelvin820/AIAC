// Build public/exercises.json from a pinned release of the MoveKit exercise database.
//   node scripts/import-exercises.mjs            download the pinned release
//   node scripts/import-exercises.mjs <folder>   read an existing checkout
//
// Exercise data by MoveKit (https://movekit.com), CC BY 4.0. Modified for AIAC: reduced to the fields
// below, names converted from Simplified to Traditional Chinese with Taiwan gym terms, and names added
// where the source has none. MoveKit videos, posters and coaching text are NOT covered by that licence,
// so the media addresses are dropped here and must never be added back.
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import * as OpenCC from 'opencc-js/cn2t';

export const RELEASE = 'v1.0.20261222';
const files = {data:'data/exercises.json', zh:'data/i18n/zh-CN.json'};

// Applied after OpenCC: Taiwan gym vocabulary.
const TERMS = [
  ['硬拉', '硬舉'], ['繩索', '滑輪'], ['腿舉', '腿推'], ['俯臥撐', '伏地挺身'], ['平板支撐', '棒式'], ['固定器械', '固定式機械'],
  ['器械', '機械'], ['凳', '椅'], ['弓步蹲', '弓箭步'], ['弓步', '弓箭步'], ['孤立訓練', '單關節'], ['靈活性', '活動度'], ['卷腹', '捲腹'],
  ['肱二頭肌', '二頭肌'], ['肱三頭肌', '三頭肌'], ['膕繩肌', '大腿後側'], ['股四頭肌', '大腿前側'], ['內收肌', '大腿內側'],
  ['自重', '徒手'], ['懸掛帶', '懸吊帶'], ['初級', '新手'], ['中級', '中階'], ['高級', '進階'],
  ['增強式訓練', '爆發力'], ['健身球', '抗力球'], ['泡沫軸', '滾筒'], ['槓鈴片', '槓片'],
];

// Names the source has not translated yet.
export const MISSING = {
  'ankle-eversion':'踝關節外翻', 'assisted-dip-machine':'機械輔助雙槓撐體', 'band-d2-flexion':'彈力帶對角上舉（D2）',
  'cable-standing-rear-delt-fly':'站姿滑輪後三角飛鳥', 'cable-straight-bar-reverse-curl':'滑輪直桿反握彎舉',
  'horizontal-calf-extension-machine':'水平機械提踵', 'machine-seated-lateral-raise':'坐姿機械側平舉（上臂外側墊）',
  'medicine-ball-slam':'藥球砸地', 'seated-machine-lateral-raise-elbow-pads':'坐姿機械側平舉（手肘墊）',
  'shoulder-width-neutral-grip-bar-lat-pulldown':'肩寬對握滑輪下拉', 'single-arm-reverse-pec-deck':'單臂反向蝴蝶機',
  'smith-machine-lunge':'史密斯弓箭步', teaser:'皮拉提斯 V 字平衡', 'thread-the-needle':'穿針引線式',
};

export function toTaiwan(convert, text) {
  let out = convert(text);
  for (const [from, to] of TERMS) out = out.replaceAll(from, to);
  return out;
}

export function reduce(data, zh, convert) {
  const tw = text => toTaiwan(convert, text);
  const map = table => Object.fromEntries(Object.entries(table).map(([key, value]) => [key, tw(value)]));
  return {
    source:'MoveKit Exercise Database', sourceUrl:'https://github.com/movekit-dev/exercise-database', release:RELEASE,
    license:'CC BY 4.0', licenseUrl:'https://creativecommons.org/licenses/by/4.0/', modified:true,
    labels:{muscles:map(zh.muscles), equipment:map(zh.equipment), patterns:map(zh.movementPatterns), difficulty:map(zh.difficulties)},
    exercises:data.exercises.map(e => {
      const local = zh.exercises[e.slug];
      const name = local ? tw(local.name) : MISSING[e.slug];
      if (!name) throw Error(`缺少中文名稱：${e.slug}（${e.name}）`);
      return {id:e.slug, name, en:e.name, primary:e.primaryMuscles, secondary:e.secondaryMuscles, equipment:e.equipment,
        pattern:e.movementPattern, level:e.difficulty, unilateral:Boolean(e.isUnilateral), url:e.url};
    }),
  };
}

async function load(folder) {
  const read = folder ? path => readFile(join(folder, path), 'utf8')
    : async path => {
      const response = await fetch(`https://cdn.jsdelivr.net/gh/movekit-dev/exercise-database@${RELEASE}/${path}`);
      if (!response.ok) throw Error(`下載失敗 ${response.status}：${path}`);
      return response.text();
    };
  return {data:JSON.parse(await read(files.data)), zh:JSON.parse(await read(files.zh))};
}

if (import.meta.main) {
  const {data, zh} = await load(process.argv[2]);
  const result = reduce(data, zh, OpenCC.Converter({from:'cn', to:'twp'}));
  const text = `{\n${Object.entries(result).filter(([key]) => key !== 'exercises').map(([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`).join(',\n')},\n"exercises":[\n${result.exercises.map(e => JSON.stringify(e)).join(',\n')}\n]}\n`;
  if (/previews\.movekit\.com|\.mp4|\.webp/.test(text)) throw Error('輸出含有 MoveKit 影音網址，已停止。');
  await writeFile('public/exercises.json', text);
  console.log(`${result.exercises.length} 個動作已寫入 public/exercises.json`);
}
