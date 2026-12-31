/* 地域支援ナビ 事業所向け更新入口
 * 事業所番号から公開データを引き、系別フォームを事前入力で開く。
 * 設計：docs/フォーム文案-系別7本と共通セクション-2026-12-31.md（第8版）
 * フォーム定義：./forms.json（gas/フォーム定義.json から生成）
 */

// 種別 → [系フォームのキー, フォームの選択肢名]。選択肢名が null の種別は
// 系の振り分けだけ行い、種別のチェックは事業所に委ねる。
const TYPE_ROUTE = {
  '就労移行支援': ['shuro', '就労移行支援'],
  '就労継続支援Ａ型': ['shuro', '就労継続支援A型'],
  '就労継続支援Ｂ型': ['shuro', '就労継続支援B型'],
  '就労定着支援': ['shuro', '就労定着支援'],
  '就労選択支援': ['shuro', null],
  '生活介護': ['nicchu', '生活介護'],
  '自立訓練（生活訓練）': ['nicchu', '自立訓練'],
  '自立訓練（機能訓練）': ['nicchu', '自立訓練'],
  '地域活動支援センター': ['nicchu', '地域活動支援センター'],
  '居宅介護': ['houmon', '居宅介護'],
  '重度訪問介護': ['houmon', '重度訪問介護'],
  '同行援護': ['houmon', '同行援護'],
  '行動援護': ['houmon', '行動援護'],
  '共同生活援助': ['kyoju', '共同生活援助'],
  '短期入所': ['kyoju', '短期入所'],
  '施設入所支援': ['kyoju', '施設入所支援'],
  '児童発達支援': ['jido', '児童発達支援'],
  '放課後等デイサービス': ['jido', '放課後等デイサービス'],
  '保育所等訪問支援': ['soudan', '保育所等訪問支援'],
  '計画相談支援': ['soudan', '計画相談支援'],
  '障害児相談支援': ['soudan', '障害児相談支援'],
  '居宅介護支援': ['soudan', '居宅介護支援'],
  '地域包括支援センター・介護予防支援事業所': ['soudan', '地域包括支援センター'],
  '地域移行支援': ['soudan', '地域相談支援'],
  '地域定着支援': ['soudan', '地域相談支援'],
  '訪問看護': ['kaigo', '訪問看護'],
  '介護予防訪問看護': ['kaigo', '訪問看護']
};

const DETAIL_FILES = {
  '障害福祉サービス': 'detail-shogai.json',
  '障害児対象': 'detail-jido.json',
  '介護保険サービス': 'detail-kaigo.json',
  '相談・支援計画作成': 'detail-soudan.json',
  '公的機関・窓口': 'detail-kokyokikan.json',
  '教育': 'detail-kyoiku.json',
  '災害・緊急': 'detail-saigai.json',
  '居場所・交流': 'detail-ibasho.json'
};

const FORM_ORDER = ['shuro', 'nicchu', 'houmon', 'kyoju', 'jido', 'soudan', 'kaigo', 'ibasho'];

// 公開データの facility_no は「区分の接頭辞1桁＋正式な事業所番号10桁」の11桁。
// 事業所が知っている番号は10桁の方なので、照合と事前入力は10桁にそろえる。
function officialNo(fno) {
  const s = String(fno || '');
  return s.length === 11 ? s.slice(1) : s;
}

function buildPrefillUrl(formDef, values) {
  const params = new URLSearchParams();
  Object.keys(values).forEach((title) => {
    const entry = formDef.entries[title];
    if (!entry) return;
    const v = values[title];
    if (v == null || v === '') return;
    if (Array.isArray(v)) {
      v.forEach((x) => { if (x) params.append('entry.' + entry, x); });
    } else {
      params.append('entry.' + entry, v);
    }
  });
  const qs = params.toString();
  return qs ? formDef.url + '?' + qs : formDef.url;
}

// 公開レコード群（同じ事業所・同じ系）から事前入力値を組み立てる
function assembleValues(records) {
  const values = {};
  values['申請の種類'] = '掲載内容の変更';
  values['事業所番号（10桁）'] = officialNo(records[0].facility_no);
  values['事業所名'] = records[0].name || '';
  const types = [];
  records.forEach((r) => {
    const route = TYPE_ROUTE[r.service_type];
    if (route && route[1] && types.indexOf(route[1]) === -1) types.push(route[1]);
  });
  if (types.length) values['サービス種類'] = types;
  for (const r of records) {
    if (r.hours) {
      if (r.hours.weekday) values['開いている時間（平日）'] = r.hours.weekday;
      if (r.hours.saturday) values['開いている時間（土曜）'] = r.hours.saturday;
      const hol = r.hours.holiday || r.hours.sunday;
      if (hol) values['開いている時間（日曜・祝日）'] = hol;
      break;
    }
  }
  if (records.some((r) => (r.tags || []).indexOf('送迎あり') !== -1)) {
    values['送迎'] = 'あり';
  }
  const messages = [];
  records.forEach((r) => {
    if (r.message && messages.indexOf(r.message) === -1) messages.push(r.message);
  });
  if (messages.length === 1) {
    values['紹介文'] = messages[0];
  } else if (messages.length > 1) {
    values['紹介文'] = records
      .filter((r) => r.message)
      .map((r) => '【' + r.service_type + '】\n' + r.message)
      .join('\n\n');
  }
  return values;
}

async function loadJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(url + ': HTTP ' + res.status);
  return res.json();
}

async function findRecords(fno) {
  const target = officialNo(fno);
  const idx = await loadJson('./data/index.json');
  const items = (idx.items || idx).filter((it) => it.fno && officialNo(it.fno) === target);
  const byCat = {};
  items.forEach((it) => {
    if (!byCat[it.cat]) byCat[it.cat] = [];
    byCat[it.cat].push(it.id);
  });
  const records = [];
  for (const cat of Object.keys(byCat)) {
    const file = DETAIL_FILES[cat];
    if (!file) continue;
    const det = await loadJson('./data/' + file);
    const facs = det.facilities || [];
    byCat[cat].forEach((id) => {
      const rec = facs.find((f) => f.resource_id === id);
      if (rec) records.push(rec);
    });
  }
  return records;
}

function groupByForm(records) {
  const groups = {}; // formKey -> records
  const unmapped = [];
  records.forEach((r) => {
    const route = TYPE_ROUTE[r.service_type];
    if (route) {
      if (!groups[route[0]]) groups[route[0]] = [];
      groups[route[0]].push(r);
    } else {
      unmapped.push(r);
    }
  });
  return { groups, unmapped };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TYPE_ROUTE, buildPrefillUrl, assembleValues, groupByForm, officialNo };
}
