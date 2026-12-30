const STORAGE_KEYS = {
  favorites: "shien_navi_favorites_v1",
  customKml: "shien_navi_custom_kml_v1",
  myPlaces: "shien_navi_myplaces_v1",
  segment: "shien_navi_segment_v1",
  searchLog: "shien_navi_searchlog_v1"
};

// 検索語の蓄積（2026-12-24、ユーザー指示で設計）。
// 目的：実際に探された言葉、特に0件だった言葉を知り、対応表とタグ付けの改善に使う。
// 送るのは検索語・結果件数・区分・時刻だけ。個人を特定する情報は送らない。
// 受け口（GASウェブアプリ）のURLが設定されるまでは端末内にだけ貯める。
const SEARCH_LOG_ENDPOINT = "";
let lastSearchLogged_ = { q: "", at: 0 };
function logSearch_(query, resultCount) {
  const q = String(query || "").trim();
  if (!q) return;
  const now = Date.now();
  if (lastSearchLogged_.q === q && now - lastSearchLogged_.at < 5000) return;
  lastSearchLogged_ = { q, at: now };
  const entry = { q, n: resultCount, seg: state.segment || "self", t: new Date(now).toISOString() };
  try {
    const log = JSON.parse(localStorage.getItem(STORAGE_KEYS.searchLog) || "[]");
    log.push(entry);
    while (log.length > 300) log.shift();
    localStorage.setItem(STORAGE_KEYS.searchLog, JSON.stringify(log));
  } catch (e) { /* 保存できなくても検索は止めない */ }
  if (SEARCH_LOG_ENDPOINT) {
    try {
      const body = JSON.stringify(entry);
      if (navigator.sendBeacon) navigator.sendBeacon(SEARCH_LOG_ENDPOINT, body);
      else fetch(SEARCH_LOG_ENDPOINT, { method: "POST", mode: "no-cors", body, keepalive: true }).catch(() => {});
    } catch (e) { /* 送信できなくても検索は止めない */ }
  }
}

const SERVICE_LABEL_MAP = {
  "児": "児童発達支援",
  "放": "放課後等デイサービス",
  "保": "保育所等訪問支援",
  "居": "居宅訪問型児童発達支援",
  "医": "医療型児童発達支援",
  "児童発達支援": "児童発達支援",
  "医療型児童発達支援": "医療型児童発達支援",
  "放課後等デイ": "放課後等デイサービス",
  "放課後等デイサービス": "放課後等デイサービス",
  "居宅訪問型児童発達支援": "居宅訪問型児童発達支援",
  "保育所等訪問": "保育所等訪問支援",
  "保育所等訪問支援": "保育所等訪問支援",
  "障害児相談支援": "障害児相談支援",
  "計画相談支援": "計画相談支援",
  "地域移行支援": "地域移行支援",
  "地域定着支援": "地域定着支援",
  "共同生活援助": "障害者グループホーム",
  "居宅介護": "居宅介護",
  "重度訪問介護": "重度訪問介護",
  "行動援護": "行動援護",
  "同行援護": "同行援護",
  "短期入所": "短期入所",
  "生活介護": "生活介護",
  "施設入所支援": "施設入所支援",
  "自立訓練（生活訓練）": "自立訓練（生活訓練）",
  "就労移行支援": "就労移行支援",
  "就労継続支援Ａ型": "就労継続支援Ａ型",
  "就労継続支援Ｂ型": "就労継続支援Ｂ型",
  "就労選択支援": "就労選択支援",
  "就労定着支援": "就労定着支援",
  "自立生活援助": "自立生活援助",
  "障害児入所支援": "障害児入所支援",
  "医療型障害児入所支援": "医療型障害児入所支援",
  "保育園・幼稚園（受け入れを掲げている園）": "保育園・幼稚園（受け入れを掲げている園）",
  "申請・相談（行政）": "申請・相談（行政）",
  "相談・申請（行政）": "申請・相談（行政）",
  "判定・相談（行政）": "判定・相談（行政）",
  "相談・判定（行政）": "判定・相談（行政）",
  "あんしんすこやかセンター": "あんしんすこやかセンター",
  "地域包括支援センター・介護予防支援事業所": "地域包括支援センター・介護予防支援事業所",
  "相談（公的機関）": "相談（公的機関）",
  "教育（学校・相談）": "教育（学校・相談）",
  "居場所（地域の場）": "居場所（地域の場）",
  "福祉の店": "福祉の店",
  "地域活動支援センター": "地域活動支援センター",
  "福祉避難所": "福祉避難所",
  "緊急通報・災害情報": "緊急通報・災害情報",
  "スポーツ施設": "スポーツ施設"
};

const SPECIALIST_KEYWORDS = [
  "PT", "OT", "ST",
  "理学療法士", "作業療法士", "言語聴覚士",
  "看護師", "保健師", "保育士", "児童指導員",
  "公認心理師", "臨床心理士", "心理士", "心理担当職員",
  "社会福祉士", "精神保健福祉士", "医師", "嘱託医"
];

const state = {
  config: {},
  meta: {},
  facilities: [],
  activeTab: "list",
  keyword: "",
  selectedWards: new Set(),
  selectedServices: new Set(),
  selectedTags: new Set(),
  excludedServices: new Set(),
  excludedTags: new Set(),
  selectedCategories: new Set(),
  favorites: new Set(JSON.parse(localStorage.getItem(STORAGE_KEYS.favorites) || "[]")),
  customPlaces: JSON.parse(localStorage.getItem(STORAGE_KEYS.customKml) || "[]"),
  myPlaces: JSON.parse(localStorage.getItem(STORAGE_KEYS.myPlaces) || "[]"),
  largeFont: false,
  segment: localStorage.getItem(STORAGE_KEYS.segment) || "",
  trial: { on: false, profile: "gengo", base: "須磨区", needs: { medicalCare: false, jushin: false, wheelchair: false }, wants: { saturday: false, bathing: false, small: false } },
  started: false,
  dismissedHints: new Set(),
  // 3系統データ（索引／カテゴリ別詳細／目次）の読み込み状態。
  // dataMode: "index" = 索引＋詳細オンデマンド / "full" = 従来の完全版フォールバック。
  dataMode: "full",
  catalog: null,
  byId: new Map(),
  detailLoaded: new Set(),
  detailLoading: {}
};

// 困りごとの言葉から、関連する支援の種類・カテゴリを推定するための対応表。
// キーワード検索でこの言葉が含まれていたら、文字がそのまま一致しなくても、
// 対応する種類・カテゴリの事業所を「あたり」として表示する（2026-12-18）。
// 推定は結果の上に明示し、×で外せる。外した推定は state.dismissedHints に残る。
//
// 対応の根拠：神奈川県「支援困難事例に関する対応事例集」の事例1〜5から
// 「困りごとの言葉→実際に必要になった資源」を抽出して作り直した
// （事例集からの抽出表と対応表改訂案-2026-12-18.md）。事例6〜14は
// 手元のPDFに本文が無く未検証のため、題名由来の候補は入れていない。
//
// 候補は段階（ステージ）順に提示する（優先順位の設計案-2026-12-18.md）：
//   S0 緊急の窓口 → S1 まず相談する先 → S2 相談・計画を作る先 →
//   S3 サービス・事業所 → S4 暮らしを支える場
// 認知症の順位（あんしんすこやかセンター→居宅介護支援→訪問看護）は
// 資料と制度の手続き構造に基づく。グループ内の並びは現行維持で、
// 適合スコアの重み設定は相談支援部会に委ねる（基本計画）。
const HINT_STAGES = [
  { key: "S0", label: "緊急の窓口" },
  { key: "S1", label: "まず相談する先" },
  { key: "S2", label: "相談・計画を作る先" },
  { key: "S3", label: "サービス・事業所" },
  { key: "S4", label: "暮らしを支える場" }
];

const TROUBLE_HINTS = [
  // 高齢・介護（事例集は障害分野のみのため事例裏付けなし。段階順で提示する）
  { words: ["認知症", "物忘れ"], targets: [
    { stage: "S1", services: ["地域包括支援センター・介護予防支援事業所"] },
    { stage: "S2", services: ["居宅介護支援"] },
    { stage: "S3", services: ["訪問看護", "介護予防訪問看護"] }
  ] },
  { words: ["ケアマネ"], targets: [
    { stage: "S2", services: ["居宅介護支援"] }
  ] },
  // 地域での一人暮らし・見守り（事例2）
  { words: ["一人暮らし", "独居", "ひとり暮らし", "一人で暮ら"], targets: [
    { stage: "S1", names: ["障害福祉担当", "更生相談所"], categories: ["公的機関・窓口"] },
    { stage: "S3", services: ["地域定着支援", "自立生活援助"] }
  ] },
  { words: ["キーパーソン", "身寄り", "頼れる家族がいない"], targets: [
    { stage: "S1", names: ["障害福祉担当", "更生相談所"], categories: ["公的機関・窓口"] },
    { stage: "S2", services: ["計画相談支援"] },
    { stage: "S3", services: ["地域定着支援"] }
  ] },
  // 仕事（事例1・5。就労の段階順は豊中モデルのステップアップ図に基づく）
  { words: ["働きたい", "仕事", "就労"], targets: [
    { stage: "S1", names: ["障害福祉担当", "更生相談所"] },
    { stage: "S3", services: ["就労移行支援", "就労選択支援", "就労継続支援Ａ型", "就労継続支援Ｂ型", "就労定着支援"] }
  ] },
  // 子ども・発達（事例1・4）
  { words: ["発達", "子育て"], targets: [
    { stage: "S1", names: ["保健担当", "こども家庭センター"] },
    { stage: "S2", services: ["障害児相談支援"] },
    { stage: "S3", services: ["児童発達支援", "放課後等デイサービス", "保育所等訪問支援", "保育園・幼稚園（受け入れを掲げている園）"] }
  ] },
  { words: ["放課後"], targets: [
    { stage: "S1", names: ["保健担当", "こども家庭センター"] },
    { stage: "S3", services: ["放課後等デイサービス"] }
  ] },
  { words: ["不登校", "学校"], targets: [
    { stage: "S1", names: ["こども家庭センター"], categories: ["教育"] },
    { stage: "S2", services: ["障害児相談支援"] },
    { stage: "S3", services: ["放課後等デイサービス"] }
  ] },
  { words: ["医療的ケア"], targets: [
    { stage: "S1", names: ["障害福祉担当", "こども家庭センター"] },
    { stage: "S3", services: ["訪問看護", "障害児入所支援", "医療型障害児入所支援"] }
  ] },
  // お金・生活（事例1・5）
  { words: ["お金", "生活費", "困窮", "生活できない"], targets: [
    { stage: "S1", categories: ["公的機関・窓口"] }
  ] },
  { words: ["離婚"], targets: [
    { stage: "S1", categories: ["公的機関・窓口"] }
  ] },
  // 住まい・入所（事例3・5）
  { words: ["住まい", "引っ越し", "引越し", "住む場所", "住むところ", "空き家", "住宅", "家賃"], targets: [
    { stage: "S1", names: ["障害福祉担当", "更生相談所", "すまいるネット"], categories: ["公的機関・窓口"] },
    { stage: "S3", services: ["障害者グループホーム", "施設入所支援", "短期入所", "自立生活援助"] }
  ] },
  { words: ["グループホーム"], targets: [
    { stage: "S3", services: ["障害者グループホーム"] }
  ] },
  { words: ["入所", "空きがない"], targets: [
    { stage: "S1", names: ["障害福祉担当", "更生相談所"] },
    { stage: "S3", services: ["施設入所支援", "短期入所"] }
  ] },
  { words: ["通所先がなくなった", "退所", "利用停止"], targets: [
    { stage: "S1", names: ["障害福祉担当", "こども家庭センター"] },
    { stage: "S3", services: ["生活介護", "短期入所", "放課後等デイサービス"] }
  ] },
  // 権利擁護（事例2）
  { words: ["後見"], targets: [
    { stage: "S1", categories: ["公的機関・窓口"] }
  ] },
  // 預ける・レスパイト（事例1・4）
  { words: ["預けたい", "預かってほしい", "預かって", "預ける", "一時預かり", "見てくれる人がいない", "レスパイト", "ショートステイ"], targets: [
    { stage: "S1", names: ["こども家庭センター", "障害福祉担当"] },
    { stage: "S3", services: ["短期入所", "放課後等デイサービス"] }
  ] },
  // 外出・通院の介助（事例5）
  { words: ["外出", "買い物", "通院"], targets: [
    { stage: "S1", names: ["障害福祉担当", "更生相談所"] },
    { stage: "S3", services: ["同行援護", "居宅介護"] }
  ] },
  // 入退院・地域移行（事例2・5）
  { words: ["退院", "入院"], targets: [
    { stage: "S1", names: ["障害福祉担当", "更生相談所"] },
    { stage: "S2", services: ["地域移行支援"] },
    { stage: "S3", services: ["訪問看護"] }
  ] },
  // 療育（種別名に「療育」の語は無いため、推定で段階順に出す）
  { words: ["療育"], targets: [
    { stage: "S1", names: ["療育センター", "こども家庭センター"] },
    { stage: "S2", services: ["障害児相談支援"] },
    { stage: "S3", services: ["児童発達支援", "放課後等デイサービス", "保育所等訪問支援", "居宅訪問型児童発達支援", "医療型障害児入所支援", "障害児入所支援"] }
  ] },
  // 精神（精神障害の相談先・訪問看護・地域の場。対象を「対象」欄や紹介文に
  // 明記した事業所は、索引の対象キーワード（kw）経由で検索語でも当たる）
  { words: ["精神"], targets: [
    { stage: "S1", names: ["障害福祉担当", "保健担当"] },
    { stage: "S2", services: ["計画相談支援"] },
    { stage: "S3", services: ["訪問看護", "介護予防訪問看護", "地域活動支援センター"] }
  ] },
  // 行動障がい（事例3・4）
  { words: ["行動障がい", "問題行動"], targets: [
    { stage: "S1", names: ["障害福祉担当", "こども家庭センター"] },
    { stage: "S3", services: ["行動援護", "短期入所", "生活介護"] }
  ] },
  // 暴力・虐待（事例1・2・3・4。危機の言葉は緊急の窓口を最上位にする）
  { words: ["暴力", "他害", "殴られる", "叩かれる", "dv"], targets: [
    { stage: "S0", names: ["虐待防止センター", "こども家庭センター", "配偶者暴力", "女性家庭センター", "DV相談プラス"] },
    { stage: "S3", services: ["短期入所", "施設入所支援"] }
  ] },
  { words: ["虐待"], targets: [
    { stage: "S0", names: ["虐待防止センター", "こども家庭センター", "高齢者虐待"] },
    { stage: "S1", services: ["地域包括支援センター・介護予防支援事業所"] }
  ] },
  // 自傷・緊急（事例2・5）
  { words: ["自傷", "リストカット", "死にたい", "消えたい", "過剰摂取"], targets: [
    { stage: "S0", names: ["こころといのち", "いのちと心のサポートダイヤル", "よりそいホットライン", "いのちの電話", "いのちSOS"] },
    { stage: "S3", services: ["訪問看護"] }
  ] },
  { words: ["警察", "通報", "救急"], targets: [
    { stage: "S0", services: ["緊急通報・災害情報"], names: ["救急安心センター", "精神科救急", "警察署", "警察本部", "虐待防止センター", "こども家庭センター"] }
  ] },
  { words: ["夜間", "緊急時"], targets: [
    { stage: "S0", services: ["緊急通報・災害情報"], names: ["救急安心センター", "精神科救急"] },
    { stage: "S3", services: ["訪問看護", "地域定着支援"] }
  ] },
  // 緊急（2026-12-26新設。S0はカテゴリ丸ごとでなく名指しにする。
  // 帯のボタンもこの検索へつなぐ）
  { words: ["緊急", "急ぐ", "助けて", "倒れている", "行き倒れ", "急病", "けが", "ケガ", "意識がない"], targets: [
    { stage: "S0", services: ["緊急通報・災害情報"], names: ["救急安心センター", "精神科救急", "警察署", "警察本部", "虐待防止センター", "こども家庭センター", "お問い合わせセンター"] },
    { stage: "S3", services: ["短期入所"] }
  ] },
  // 行方不明（2026-12-26新設）
  { words: ["行方不明", "迷子", "徘徊", "いなくなった", "帰ってこない"], targets: [
    { stage: "S0", names: ["警察署", "警察本部", "行方不明者相談", "高齢者安心登録事業", "みまもりシール"] },
    { stage: "S1", services: ["地域包括支援センター・介護予防支援事業所"] }
  ] }
];

// 検索語1つに対する推定先を、段階ごとにまとめて返す。推定が無ければ null。
function hintTargetsFor(token) {
  const byStage = new Map();
  TROUBLE_HINTS.forEach((h) => {
    if (!h.words.some((w) => token.includes(w.toLowerCase()))) return;
    (h.targets || []).forEach((t) => {
      if (!byStage.has(t.stage)) byStage.set(t.stage, { services: [], names: [], categories: [] });
      const bucket = byStage.get(t.stage);
      (t.services || []).forEach((s) => { if (!bucket.services.includes(s)) bucket.services.push(s); });
      (t.names || []).forEach((n) => { if (!bucket.names.includes(n)) bucket.names.push(n); });
      (t.categories || []).forEach((c) => { if (!bucket.categories.includes(c)) bucket.categories.push(c); });
    });
  });
  if (byStage.size === 0) return null;
  return byStage;
}

// 検索入力を検索語に分ける。文章で入力されても困りごとの言葉を拾えるよう、
// 文章の中に困りごとの言葉が含まれていれば、その言葉だけを取り出す。
// 例：「子どもを 預けたい」「子どもを預けたい」→「預けたい」
// 残りの断片（助詞で終わるもの等）は、事業所名などに一致する条件にはしない。
// ただし区名・市名が含まれていれば、場所の絞り込みとして残す。
// 困りごとの言葉が無い通常の複数語検索は、従来どおり全語一致（AND）。
const SEARCH_PLACE_NAMES = ["東灘区", "灘区", "中央区", "兵庫区", "北区", "長田区", "須磨区", "垂水区", "西区", "明石市", "尼崎市", "伊丹市", "三田市", "淡路市"];
function searchTokens() {
  const raw = state.keyword.trim().toLowerCase().split(/[\s　]+/).filter(Boolean);
  const hintWords = [...new Set(TROUBLE_HINTS.flatMap((h) => h.words.map((w) => w.toLowerCase())))]
    .sort((a, b) => b.length - a.length);
  const tokens = [];
  const fragments = [];
  raw.forEach((token) => {
    const found = hintWords.filter((w) => token.includes(w));
    if (found.length === 0) {
      fragments.push(token);
      return;
    }
    // 長い言葉を優先し、短い言葉が長い言葉の一部なら重ねない
    const picked = found.filter((w) => !found.some((other) => other !== w && other.includes(w)));
    picked.forEach((w) => { if (!tokens.includes(w)) tokens.push(w); });
    SEARCH_PLACE_NAMES.forEach((place) => {
      if (token.includes(place) && !tokens.includes(place)) tokens.push(place);
    });
  });
  const hintFired = tokens.some((w) => hintTargetsFor(w));
  fragments.forEach((token) => {
    // 文章の断片（助詞・語尾で終わるもの）は、推定が効いているときだけ落とす
    if (hintFired && /(を|が|は|へ|に|の|も|て|です|ます|たい|ほしい|ください|いない|できない|怖い|困っている)$/.test(token)) return;
    if (!tokens.includes(token)) tokens.push(token);
  });
  return tokens;
}

// 推定が効いている検索語（外されていないもの）
function activeHintWords() {
  const kws = searchTokens();
  return kws.filter((w) => !state.dismissedHints.has(w) && hintTargetsFor(w));
}

// 事業所が推定先に当たる場合、その最も早い段階と、段階内の並び順
// （段階の対象リストで当たった種別の位置）を返す。当たらなければ null。
// 照合に使う種別名の集合。services 列が実態とずれるレコード
// （services の値がカテゴリと一致しないレコード）でも
// service_type 側の名前で当たるように、両方を対象にする。
function facilityServiceNames(f) {
  const names = new Set(f._normalizedServices || []);
  if (f.service_type) {
    normalizeServiceNames({ services: null, service_type: f.service_type }).forEach((s) => names.add(s));
  }
  return [...names];
}

function facilityHintMatch(f, hintedWords) {
  let best = null;
  const svcNames = facilityServiceNames(f);
  hintedWords.forEach((w) => {
    const byStage = hintTargetsFor(w);
    if (!byStage) return;
    byStage.forEach((bucket, stage) => {
      const stageIdx = HINT_STAGES.findIndex((s) => s.key === stage);
      // 段階内は「種別 → 窓口名 → カテゴリ」の順に書かれた並びで順位を付ける
      const keys = [
        ...bucket.services.map((s) => "svc:" + s),
        ...bucket.names.map((n) => "name:" + n),
        ...bucket.categories.map((c) => "cat:" + c)
      ];
      const hit = (key, rankBase) => {
        const rank = keys.indexOf(key);
        if (rank >= 0 && (!best || stageIdx < best.stageIdx || (stageIdx === best.stageIdx && rank < best.rank))) {
          best = { stage, stageIdx, rank };
        }
      };
      svcNames.forEach((svc) => hit("svc:" + svc));
      bucket.names.forEach((n) => { if ((f.name || "").includes(n)) hit("name:" + n); });
      if (f.category) hit("cat:" + f.category);
    });
  });
  return best;
}


function normalizeServiceNames(f) {
  const raw = Array.isArray(f.services) ? f.services : (f.service_type ? [f.service_type] : []);
  const expanded = [];
  raw.forEach((item) => {
    const str = String(item || "").trim();
    if (!str) return;
    if (SERVICE_LABEL_MAP[str]) {
      expanded.push(SERVICE_LABEL_MAP[str]);
      return;
    }
    // 「児・放・保」「児・放（重心）」などの複合表記を展開
    let matched = false;
    if (str.includes("医療型児童発達支援")) {
      expanded.push("医療型児童発達支援");
      matched = true;
    } else if (str.includes("児童発達支援") || /(^|[・／/])児($|[・／/（(])/.test(str)) {
      expanded.push("児童発達支援");
      matched = true;
    }
    if (str.includes("放課後等デイ") || /(^|[・／/])放($|[・／/（(])/.test(str)) {
      expanded.push("放課後等デイサービス");
      matched = true;
    }
    if (str.includes("居宅訪問型児童発達支援") || /(^|[・／/])居($|[・／/（(])/.test(str)) {
      expanded.push("居宅訪問型児童発達支援");
      matched = true;
    }
    if (str.includes("保育所等訪問") || /(^|[・／/])保($|[・／/（(])/.test(str)) {
      expanded.push("保育所等訪問支援");
      matched = true;
    }
    if (!matched) {
      expanded.push(str);
    }
  });
  return [...new Set(expanded)];
}

function getSpecialistTags(f) {
  const qi = f.quick_info || {};
  const staffRaw = Array.isArray(qi.staff_types)
    ? qi.staff_types
    : (qi.staff || f.staff
        ? String(qi.staff || f.staff).split(/[・,、／/]/).map((s) => s.trim())
        : []);
  const fromStaff = staffRaw;
  const fromTags = (f.tags || []).filter((t) =>
    SPECIALIST_KEYWORDS.some((kw) => t === kw || t.includes(kw))
  );
  return [...new Set([...fromStaff, ...fromTags].filter(Boolean))];
}

function getFeatureTags(f, specialistSet) {
  const serviceSet = new Set(Object.keys(SERVICE_LABEL_MAP));
  return [...new Set((f.tags || []).filter((t) => t && !specialistSet.has(t) && !serviceSet.has(t)))];
}

// タグの並び（ニーズ・種類別）：利用条件 → 専門職 → 特徴 の順にそろえる
function getConditionTags(f) {
  const qi = f.quick_info || {};
  const tags = new Set(f.tags || []);
  const out = [];
  if (tags.has("送迎あり") || String(qi.transport || "").includes("あり")) out.push("送迎あり");
  if (tags.has("車いす対応") || String(qi.wheelchair || "").includes("あり")) out.push("車いす対応");
  if (tags.has("土日祝開所")) out.push("土日祝開所");
  // 専門職配置：専門職が1人でも在籍していれば該当（専門職タグ全体への傘タグ）
  if (getSpecialistTags(f).length > 0) out.push("専門職配置");
  // 土曜・日曜開所：利用時間から判定（「00:00-00:00」は開所とみなさない。土曜も日曜と同じ基準に揃える）
  const realTime = (v) => { const s = String(v || "").trim(); return !!s && s !== "00:00-00:00"; };
  const satHours = realTime((f.hours || {}).saturday);
  const satOpenDay = (qi.open_days || []).some((d) => String(d).includes("土"));
  if (satHours || satOpenDay || tags.has("土日祝開所")) out.push("土曜開所");
  const sunHours = realTime((f.hours || {}).sunday);
  const sunOpenDay = (qi.open_days || []).some((d) => String(d).includes("日"));
  const allThree = realTime((f.hours || {}).saturday) && realTime((f.hours || {}).sunday) && realTime((f.hours || {}).holiday);
  if (allThree && !out.includes("土日祝開所")) out.push("土日祝開所");
  if (sunHours || sunOpenDay || tags.has("土日祝開所") || allThree) out.push("日曜開所");
  return out;
}

function orderSpecialistTags(tags) {
  const rank = (t) => {
    const r = SPECIALIST_KEYWORDS.findIndex((kw) => t === kw || t.includes(kw));
    return r < 0 ? SPECIALIST_KEYWORDS.length : r;
  };
  return [...tags].sort((a, b) => rank(a) - rank(b));
}

// ニーズが特に高い印（収載方針でも特別扱い）：タグの先頭に、目立つ色で置く
const NEED_TAGS = ["医療的ケア", "重症心身障害", "医療的ケア児等コーディネーター配置"];
function getNeedTags(f) {
  const tags = new Set(f.tags || []);
  return NEED_TAGS.filter((t) => tags.has(t));
}

// ---- 行政処分チェック ----
// 神戸市の行政処分ページ（介護保険サービス・障害福祉サービス事業者に対する
// 行政処分）の掲載分を data/dispositions.json に保持し、読み込み時に照合して
// 該当する事業所を表示から外す。元データ側（GAS）で除外済みでも、アプリ側で
// 二重にチェックする（多重防御）。
function normalizeForMatch_(s) {
  return String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

const SERVICE_PREFIXES_ = [
  "放課後等デイサービス",
  "児童発達支援",
  "保育所等訪問支援",
  "居宅訪問型児童発達支援",
  "医療型児童発達支援",
  "事業所"
];

function coreName_(s) {
  let t = normalizeForMatch_(s);
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of SERVICE_PREFIXES_) {
      const np = normalizeForMatch_(p);
      if (t.startsWith(np)) {
        t = t.slice(np.length);
        changed = true;
      }
    }
  }
  return t;
}

function matchDisposition_(facility, dispositions) {
  const fno = String(facility.facility_no || "");
  const fcore = coreName_(facility.name);
  for (const d of dispositions) {
    if (d.facility_no && fno && String(d.facility_no) === fno) return d;
    const names = [d.name, ...((d && d.aliases) || [])];
    for (const n of names) {
      const dcore = coreName_(n);
      // 事業所側の名称が処分リストの名称を含む場合のみ一致とする。
      // 逆向き（リスト側が事業所名を含む）で照合すると、処分された
      // 「ウィズ・ユー妙法寺サード」に「ウィズ・ユー妙法寺」（別事業所）が
      // 巻き込まれるため、双方向の包含は使わない。
      if (dcore && fcore && fcore.includes(dcore)) return d;
    }
  }
  return null;
}

// ===== 3系統データの読み込み（2026-12-20） =====
// 設計：全体設計方針§3-8／データ配布と読み込みの設計（全国規模版）。
// 起動時は目次（catalog.json）の版数だけ確認し、索引（index.json）を
// IndexedDBに保存して再利用する。詳細はカテゴリ別の detail-*.json を
// 必要なときに取得して統合する。索引経路が失敗したら従来の完全版
// （facilities.json）へフォールバックし、公開中の表示は壊さない。
const DETAIL_FILE_BY_CATEGORY = {
  "障害福祉サービス": "detail-shogai.json",
  "障害児対象": "detail-jido.json",
  "介護保険サービス": "detail-kaigo.json",
  "相談・支援計画作成": "detail-soudan.json",
  "公的機関・窓口": "detail-kokyokikan.json",
  "教育": "detail-kyoiku.json",
  "災害・緊急": "detail-saigai.json",
  "居場所・交流": "detail-ibasho.json"
};
const DETAIL_FILE_FALLBACK = "detail-other.json";
const IDB_NAME = "shien_navi_data_v1";
const IDB_STORE = "kv";

function idbOpen_() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("IndexedDB unavailable")); return; }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(IDB_STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbGet_(key) {
  const db = await idbOpen_();
  return new Promise((resolve, reject) => {
    const rq = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).get(key);
    rq.onsuccess = () => resolve(rq.result);
    rq.onerror = () => reject(rq.error);
  });
}
async function idbSet_(key, value) {
  const db = await idbOpen_();
  return new Promise((resolve, reject) => {
    const rq = db.transaction(IDB_STORE, "readwrite").objectStore(IDB_STORE).put(value, key);
    rq.onsuccess = () => resolve();
    rq.onerror = () => reject(rq.error);
  });
}
async function idbDel_(key) {
  const db = await idbOpen_();
  return new Promise((resolve, reject) => {
    const rq = db.transaction(IDB_STORE, "readwrite").objectStore(IDB_STORE).delete(key);
    rq.onsuccess = () => resolve();
    rq.onerror = () => reject(rq.error);
  });
}
// IndexedDBは保存できなくても致命ではない（その場の取得分で表示する）。
async function idbSetSafe_(key, value) {
  try { await idbSet_(key, value); } catch (e) { console.warn("IndexedDB保存に失敗:", key, e); }
}
async function idbGetSafe_(key) {
  try { return await idbGet_(key); } catch (e) { return undefined; }
}

// 索引の1件を、既存の描画・検索コードが扱う事業所オブジェクトの形に寄せる。
// 索引に無い項目（紹介文・住所の番地以降・関連サービス等）は持たない。
// address は町名まで（town）で代替し、詳細の統合時に完全な住所へ置き換わる。
function indexItemToFacility_(it) {
  const f = {
    resource_id: it.id,
    resource_type: "facility",
    facility_no: it.fno || "",
    category: it.cat || "",
    name: it.name || "",
    ward: it.ward || "",
    address: it.town || "",
    phone: it.phone || "",
    service_type: it.type || "",
    services: it.type ? [it.type] : [],
    tags: Array.isArray(it.tags) ? it.tags : [],
    _fromIndex: true
  };
  if (typeof it.lat === "number" && typeof it.lng === "number") {
    f.geo = { lat: it.lat, lng: it.lng, source: "index" };
  }
  if (it.cap !== undefined && it.cap !== null && it.cap !== "") f.capacity = it.cap;
  if (it.coverage) f.coverage = it.coverage;
  if (it.kw) f.search_kw = it.kw;
  // acc は「詳細側に受け入れ状況がある」印。詳細統合までは空オブジェクトで
  // 保持し、カード側は従来どおり「―」表示になる。
  if (it.acc) f.acceptance = {};
  f._normalizedServices = normalizeServiceNames(f);
  return f;
}

// 目次→索引の順に読む。成功したら state.dataMode = "index" にして
// 事業所配列を返す。失敗したら例外を投げ、呼び出し側が完全版へ落とす。
async function loadFacilitiesFromIndex_() {
  const catRes = await fetch("./data/catalog.json", { cache: "no-cache" });
  if (!catRes.ok) throw new Error("catalog.json: HTTP " + catRes.status);
  const catalog = await catRes.json();
  const version = catalog.version || JSON.stringify([catalog.total || 0, catalog.counts || {}]);
  state.catalog = catalog;
  state.meta = { generated_at: catalog.version || "" };

  let items = null;
  const savedCatalog = await idbGetSafe_("catalog");
  if (savedCatalog && savedCatalog.version === version) {
    const savedIndex = await idbGetSafe_("index");
    if (Array.isArray(savedIndex) && savedIndex.length) items = savedIndex;
  }
  if (!items) {
    const idxRes = await fetch("./data/index.json", { cache: "no-cache" });
    if (!idxRes.ok) throw new Error("index.json: HTTP " + idxRes.status);
    const idxPayload = await idxRes.json();
    items = idxPayload.items || [];
    if (!items.length) throw new Error("index.json: items が空です");
    // 版が変わったら、旧版の詳細キャッシュを捨ててから索引を保存する。
    const oldDetails = (savedCatalog && savedCatalog.detailFiles) || [];
    for (const fn of oldDetails) { try { await idbDel_("detail:" + fn); } catch (e) { /* noop */ } }
    await idbSetSafe_("catalog", { version, counts: catalog.counts || null, detailFiles: [] });
    await idbSetSafe_("index", items);
  }
  state.dataMode = "index";
  return items.map(indexItemToFacility_);
}

// 詳細ペイロードを索引由来レコードへ統合する（完全な項目で上書き）。
function mergeDetailPayload_(payload) {
  (payload.facilities || []).forEach((full) => {
    const target = state.byId.get(full.resource_id);
    if (!target) return;
    Object.keys(target).forEach((k) => {
      if (!(k in full) && !k.startsWith("_")) delete target[k];
    });
    Object.assign(target, full);
    target._normalizedServices = normalizeServiceNames(full);
    delete target._fromIndex;
  });
  _officeGroups = null; // 住所が完全になったので事業所グループを作り直す
}

// カテゴリ詳細ファイル1本を、未取得なら取得（IndexedDB→fetch）して全レコードへ統合する。
async function loadDetailFile_(file) {
  if (state.detailLoaded.has(file)) return;
  if (!state.detailLoading[file]) {
    state.detailLoading[file] = (async () => {
      let payload = await idbGetSafe_("detail:" + file);
      if (!payload) {
        const res = await fetch("./data/" + file, { cache: "no-cache" });
        if (!res.ok) throw new Error(file + ": HTTP " + res.status);
        payload = await res.json();
        await idbSetSafe_("detail:" + file, payload);
        const savedCatalog = await idbGetSafe_("catalog");
        if (savedCatalog) {
          const files = new Set(savedCatalog.detailFiles || []);
          files.add(file);
          await idbSetSafe_("catalog", { ...savedCatalog, detailFiles: [...files] });
        }
      }
      mergeDetailPayload_(payload);
      state.detailLoaded.add(file);
    })();
  }
  await state.detailLoading[file];
}

// その事業所のカテゴリ詳細を、未取得なら取得（IndexedDB→fetch）して
// 統合し、統合後のレコードを返す。失敗しても索引レコードのまま返す。
async function ensureDetailFor_(f) {
  if (!f || !f._fromIndex || state.dataMode !== "index") return f;
  const file = DETAIL_FILE_BY_CATEGORY[f.category] || DETAIL_FILE_FALLBACK;
  if (state.detailLoaded.has(file)) return state.byId.get(f.resource_id) || f;
  if (!state.detailLoading[file]) {
    state.detailLoading[file] = (async () => {
      let payload = await idbGetSafe_("detail:" + file);
      if (!payload) {
        const res = await fetch("./data/" + file, { cache: "no-cache" });
        if (!res.ok) throw new Error(file + ": HTTP " + res.status);
        payload = await res.json();
        await idbSetSafe_("detail:" + file, payload);
        const savedCatalog = await idbGetSafe_("catalog");
        if (savedCatalog) {
          const files = new Set(savedCatalog.detailFiles || []);
          files.add(file);
          await idbSetSafe_("catalog", { ...savedCatalog, detailFiles: [...files] });
        }
      }
      mergeDetailPayload_(payload);
      state.detailLoaded.add(file);
    })();
  }
  try {
    await state.detailLoading[file];
    // 統合で増えた項目（紹介文・条件タグ等）を一覧とチップにも反映する。
    buildFilterChips();
    render();
  } catch (e) {
    console.warn("詳細データの取得に失敗:", file, e);
    delete state.detailLoading[file];
  }
  return state.byId.get(f.resource_id) || f;
}

async function init() {
  const [configRes, dispRes] = await Promise.all([
    fetch("./data/config.json", { cache: "no-cache" }),
    fetch("./data/dispositions.json", { cache: "no-cache" }).catch(() => null)
  ]);
  state.config = await configRes.json();
  let facilities = null;
  try {
    facilities = await loadFacilitiesFromIndex_();
  } catch (e) {
    console.warn("索引データの読み込みに失敗したため、完全版へフォールバックします:", e);
  }
  if (!facilities) {
    const dataRes = await fetch("./data/facilities.json", { cache: "no-cache" });
    const payload = await dataRes.json();
    state.meta = payload.meta || {};
    if (payload.generated_at) state.meta.generated_at = payload.generated_at;
    facilities = (payload.facilities || []).map((f) => ({
      ...f,
      _normalizedServices: normalizeServiceNames(f)
    }));
    state.dataMode = "full";
  }

  state.dispositions = null;
  state.dispositionExcluded = [];
  if (dispRes && dispRes.ok) {
    try {
      const disp = await dispRes.json();
      state.dispositions = disp;
      const list = disp.dispositions || [];
      facilities = facilities.filter((f) => {
        const hit = matchDisposition_(f, list);
        if (hit) {
          state.dispositionExcluded.push({
            name: f.name,
            disposition: hit.name,
            notified_on: hit.notified_on
          });
        }
        return !hit;
      });
      if (state.dispositionExcluded.length) {
        console.warn("行政処分リストにより除外:", state.dispositionExcluded);
      }
    } catch (e) {
      console.warn("dispositions.json の読み込みに失敗:", e);
    }
  }
  state.facilities = facilities;
  state.byId = new Map(facilities.map((f) => [f.resource_id, f]));

  fillIntro();
  applyConfigToHeader();
  buildFilterChips();
  bindEvents();
  render();
}

// 冒頭の説明画面 (C-1) の動的部分：掲載件数を掲載データから補う。
// 新着情報はトップに静的に置く（ユーザー目線で最大2件）。データ更新・処分確認の
// 自動差し込みはしない（2026-12-17のトップ整理による）。
function fillIntro() {
  const count = state.facilities.length;
  document.querySelectorAll("[data-intro-count]").forEach((el) => {
    el.textContent = String(count);
  });
  const setCount = (attr, value) => {
    document.querySelectorAll(`[${attr}]`).forEach((el) => {
      el.textContent = String(value);
    });
  };
  // 索引モードでは内訳件数を目次（catalog.counts）から出す（索引に無い項目のため）。
  // ※目次側の wam 件数は公的機関・窓口を含む全カテゴリの集計で、完全版モードの
  // 数え方（公的機関・窓口を除く）より少し大きくなる。
  const cc = state.dataMode === "index" && state.catalog ? state.catalog.counts : null;
  setCount("data-count-wam", cc ? (cc.wam || 0) : state.facilities.filter((f) => f.category !== "公的機関・窓口" && f.official && f.official.wam_url).length);
  setCount("data-count-email", cc ? (cc.email || 0) : state.facilities.filter((f) => f.email).length);
  setCount("data-count-sns", cc ? (cc.sns || 0) : state.facilities.filter((f) => Array.isArray(f.sns) && f.sns.length).length);
  setCount("data-count-message", cc ? (cc.message || 0) : state.facilities.filter((f) => (f.message || "").trim()).length);
  document.querySelectorAll("[data-cat-count]").forEach((el) => {
    const cat = el.getAttribute("data-cat-count");
    el.textContent = String(state.facilities.filter((f) => f.category === cat).length);
  });
}

function applyConfigToHeader() {
  document.getElementById("siteTitle").textContent = state.config.siteName || "地域支援ナビ";
  document.getElementById("siteSubtitle").textContent = state.config.subtitle || "";
  const introNotice = document.getElementById("introNotice");
  if (introNotice) {
    introNotice.textContent = state.config.noticeBanner || "";
    introNotice.classList.toggle("hidden", !state.config.noticeBanner);
  }
  const mapLink = document.getElementById("myMapLink");
  if (state.config.defaultMyMapUrl) {
    mapLink.href = state.config.defaultMyMapUrl;
  } else {
    mapLink.classList.add("hidden");
  }
  if (state.meta.generated_at) {
    document.getElementById("syncMetaText").textContent = `更新: ${state.meta.generated_at.slice(0, 10)}`;
  }
}

const CATEGORY_ORDER = ["障害児対象", "障害福祉サービス", "介護保険サービス", "相談・支援計画作成", "教育", "公的機関・窓口", "居場所・交流", "その他", "災害・緊急"];

// エリアの並び：神戸市は市の区の並び、その他の市は総務省の市区町村コード順（兵庫県）
const KOBE_WARD_ORDER = ["東灘区", "灘区", "中央区", "兵庫区", "北区", "長田区", "須磨区", "垂水区", "西区"];
const CITY_ORDER = ["明石市", "伊丹市", "三田市"];

// 支援の種類の並び順（カテゴリ別の見出しの中でこの順に並べる）
// サービス種類の一言説明（制度名はそのまま表示し、詳細の「？」ボタンと
// トップ画面の詳しい説明で出す。文案は種別名言い換え表-下書き-2026-12-17の一言説明）
const SERVICE_DESCRIPTIONS = {
  "居宅介護": "障害のある人の自宅にヘルパーが来て、入浴・食事・家事などを手伝います。",
  "重度訪問介護": "重い障害で常に介護が必要な人に、長時間、見守りを含めて手伝います。入院中の付き添いや外出先でも使えます。",
  "同行援護": "視覚障害のある人の外出に付き添い、移動の手伝いや代読・代筆をします。",
  "行動援護": "知的障害・精神障害などで行動に支援が必要な人の外出に付き添い、危険を避ける手伝いをします。",
  "生活介護": "常に介護が必要な人が日中通い、入浴・食事の介護を受けながら、創作や生産の活動をします。",
  "就労継続支援Ａ型": "一般の会社で働くのが難しい人が、雇用契約を結んで働く場です。給料（賃金）が支払われます。",
  "就労継続支援Ｂ型": "雇用契約は結ばず、体調やペースに合わせて作業をする場です。作業に応じて工賃が支払われます。",
  "就労移行支援": "一般企業への就職を目指して、訓練と就職活動の支援を受けます（原則2年間）。",
  "就労定着支援": "就職した人が長く働き続けられるよう、職場や生活の困りごとを相談できます（原則3年間）。",
  "就労選択支援": "働きたい人が、自分に合う働き方や必要な支援を、働き始める前に一緒に整理します（新しくできた制度です）。",
  "自立訓練（生活訓練）": "家事やお金の管理など、地域で暮らすための生活の練習をします。",
  "自立訓練（機能訓練）": "リハビリなど、体の機能の維持・回復のための訓練をします。",
  "地域活動支援センター": "障害のある人が気軽に通って、創作活動や交流ができる地域の場です。無料のところが多くあります。",
  "障害者グループホーム": "障害のある人が、世話人の支援を受けながら一緒に暮らす住まいです。",
  "短期入所": "家族の都合や休息のために、短い期間、施設に泊まれます（ショートステイ）。",
  "施設入所支援": "施設に入って暮らし、夜間や休日の介護・支援を受けます。",
  "療養介護": "医療と常に介護の両方が必要な、重い障害のある人が、病院で療養しながら暮らします。",
  "自立生活援助": "一人暮らしを始めた障害のある人を、定期的な訪問や相談で見守り、支えます。",
  "計画相談支援": "障害福祉サービスを使うための計画を作り、定期的に見直す相談窓口です。相談にお金はかかりません。",
  "障害児相談支援": "障害のある子どもが通所サービスなどを使うための計画を作る相談窓口です。相談にお金はかかりません。",
  "地域移行支援": "入所施設や精神科病院から、地域での暮らしへ移るための相談と手伝いをします。",
  "地域定着支援": "地域で一人暮らしをする障害のある人が、困ったときや緊急時に連絡できる相談窓口です。",
  "居宅介護支援": "介護保険のサービスを使うための計画（ケアプラン）を作る、ケアマネジャーがいる事業所です。",
  "訪問看護": "看護師が自宅に来て、医療的なケアや健康の管理をします（要介護の人向け）。",
  "介護予防訪問看護": "内容は訪問看護と同じで、要支援の人が使うものです。",
  "児童発達支援": "小学校入学前の障害のある子どもが通い、発達の支援を受けます。",
  "放課後等デイサービス": "障害のある子どもが、放課後や長期休みに通います。",
  "保育所等訪問支援": "専門の職員が、子どもの通う保育園・幼稚園・学校へ出向き、集団生活に慣れる支援をします。",
  "保育園・幼稚園（受け入れを掲げている園）": "障害のある子や、発達に配慮が要る子の受け入れを、園が公に掲げている保育園・幼稚園・認定こども園です。",
  "居宅訪問型児童発達支援": "外出が難しい重い障害のある子どもの自宅に職員が来て、発達の支援をします。",
  "障害児入所支援": "障害のある子どもが入所して暮らし、支援を受ける施設です。",
  "医療型障害児入所支援": "重い障害のある子どもが、医療と介護を受けながら暮らす施設です。",
  "あんしんすこやかセンター": "高齢者の介護・健康・暮らしの相談を無料で受け付ける、地域の総合相談窓口です（正式名は地域包括支援センター）。",
  "地域包括支援センター・介護予防支援事業所": "高齢者の介護・健康・暮らしの相談を無料で受け付ける、地域の総合相談窓口です。神戸市では「あんしんすこやかセンター」の名前で各地区に置かれています。",
  "相談（公的機関）": "市や関係機関が開いている相談窓口です（相談の内容は機関ごとに異なります）。",
  "申請・相談（行政）": "手帳・手当などの申請手続きと相談ができる、行政の窓口です。",
  "判定・相談（行政）": "療育手帳などの判定を行う行政の機関です。",
  "教育（学校・相談）": "特別支援学校や、子どもの就学・教育についての相談先です。",
  "福祉避難所": "災害のとき、高齢の人や障害のある人が避難できる、福祉的な配慮のある避難所です（ふだんは福祉施設などとして使われています）。",
  "緊急通報・災害情報": "緊急通報の仕組みや、災害情報の入手先です。",
  "居場所（地域の場）": "誰でも気軽に立ち寄れる、地域の交流の場です（サロンやカフェなど）。",
  "スポーツ施設": "障害のある人がスポーツを楽しめる施設です。",
  "福祉の店": "障害のある人が作った製品などを販売する店です。"
};

const SERVICE_ORDER = ["居宅介護", "重度訪問介護", "行動援護", "同行援護", "短期入所", "生活介護", "施設入所支援", "障害者グループホーム", "居宅介護支援", "訪問看護", "介護予防訪問看護", "障害児相談支援", "計画相談支援", "地域移行支援", "地域定着支援", "自立生活援助", "地域活動支援センター", "自立訓練（生活訓練）", "就労移行支援", "就労継続支援Ａ型", "就労継続支援Ｂ型", "就労選択支援", "就労定着支援", "児童発達支援", "医療型児童発達支援", "放課後等デイサービス", "居宅訪問型児童発達支援", "保育所等訪問支援", "障害児入所支援", "医療型障害児入所支援", "保育園・幼稚園（受け入れを掲げている園）", "申請・相談（行政）", "地域包括支援センター・介護予防支援事業所", "あんしんすこやかセンター", "相談（公的機関）", "判定・相談（行政）", "教育（学校・相談）", "居場所（地域の場）", "福祉の店", "スポーツ施設", "福祉避難所", "緊急通報・災害情報"];

// こだわり・特徴タグのまとまり（同種のものを寄せる）
const TAG_GROUPS = [
  { title: "ニーズ・医療", tags: ["医療的ケア", "重症心身障害", "重度障害者支援", "強度行動障害対応", "医療的ケア児等コーディネーター配置", "認知症", "高次脳機能障害", "小児慢性特定疾病"] },
  { title: "対象・障害種別", tags: ["身体障害", "知的障害", "精神障害", "発達障害", "障害児", "難病", "聴覚障害", "視覚障害", "肢体不自由", "病弱", "情緒障害", "言語障害", "ひきこもり", "盲ろう", "失語症", "音声機能障害", "オストメイト", "難聴"] },
  { title: "利用条件", tags: ["送迎あり", "車いす対応", "土日祝開所", "日曜開所", "予約制", "15歳以上", "夜間支援あり", "参加費あり", "無料", "一時保育", "園庭開放", "事前登録", "見守り", "年中無休", "休日"] },
  { title: "情報保障・意思疎通", tags: ["手話通訳", "要約筆記", "字幕ビデオ", "点字図書館", "デイジー図書", "録音図書", "補聴器", "人工内耳", "電話リレーサービス", "文字表示電話", "意思疎通支援", "通訳・介助員派遣"] },
  { title: "専門職", tags: [] },
  { title: "療育・支援内容", tags: ["学習支援", "運動療育", "個別療育", "感覚統合", "音楽療法", "SST", "言語支援", "プログラミング", "少人数", "入浴支援", "療育支援", "療育"] },
  { title: "作業・仕事", tags: ["創作的活動", "軽作業", "食品づくり", "清掃", "ものづくり", "PC作業（IT）", "店舗・カフェ運営", "農作業", "授産製品", "自主製品", "アンテナショップ", "職業訓練", "職業紹介", "ハローワーク", "しごとサポート", "就労"] },
  { title: "相談・手続き", tags: ["発達相談", "子育て相談", "保育相談", "手帳申請", "手当申請", "受給者証", "利用相談", "就学相談", "教育相談", "療育手帳判定", "施設入所相談", "児童相談所", "すこやか保育", "電話相談", "不登校", "いじめ", "生活相談", "生活困窮", "家族支援", "健康相談", "看護相談", "こころの相談", "自殺予防", "DV", "配偶者暴力", "成年後見", "権利擁護", "法律相談", "人権相談", "苦情"] },
  { title: "公的機関・手続き", tags: ["警察署", "国民健康保険", "後期高齢者医療", "医療費助成", "くらし支援窓口", "要介護認定", "介護保険", "障害者手帳", "児童手当", "年金事務所", "障害年金", "日本年金機構", "国民年金", "駐車禁止除外指定車標章"] },
  { title: "学校・学級", tags: ["特別支援学校", "特別支援学級", "通級指導教室", "院内学級", "訪問教育", "小学校", "中学校", "高等部", "分教室", "幼・小・中・高", "保・幼・小・中・高", "小・中・高", "神戸大学"] },
  { title: "居場所・地域", tags: ["居場所", "遊び場", "保護者", "保護者向け講習", "就学前", "一時預かり", "ボランティア", "有償ボランティア", "ピアカウンセリング", "社協", "木曜開催", "認知症カフェ", "家族会", "当事者団体", "地域活動", "まちづくり", "地域福祉", "社会福祉協議会", "ボランティアセンター", "交流", "親子", "子育て", "生涯学習", "障害者スポーツ"] },
  { title: "住まい", tags: ["小規模ホーム", "複数住居", "介護サービス包括型", "日中サービス支援型", "外部サービス利用型"] },
  { title: "高齢者・地域包括", tags: ["あんしんすこやかセンター", "地域包括支援センター", "高齢者相談"] },
  { title: "災害・緊急", tags: ["福祉避難所", "災害・緊急", "緊急通報・災害情報", "緊急通報", "防災情報", "避難情報", "24時間受付", "通報", "児童虐待通報", "行方不明", "精神科救急", "救急相談", "高齢者虐待", "障害者虐待", "虐待防止", "女性相談", "性被害", "警察相談", "コールセンター", "189"] }
];

// 特徴タグの絞り込みに出さないタグ（2026-12-30、タグ整理）：種別名は種別側で扱い、汎用・運営側のタグは利用者の判断材料に対応しない。「その他（○○）」型の自由記述タグも出さない。
const TAG_HIDDEN = new Set(["居宅介護支援", "訪問看護", "介護予防訪問看護", "地域交流センター", "児童館", "こどもっとひろば", "知的障害者施設", "身体障害者施設", "身体障害者施設（視覚）", "保育所", "保育所・保育園", "幼稚園", "公民館", "診療所", "児童発達支援センター", "療養介護", "自立訓練（機能訓練）", "在宅障害者福祉センター", "地域型保育事業", "認定こども園", "相談", "啓発", "自立支援", "総合案内", "地域貢献", "全国共通", "オンライン", "地域ネットワーク", "自立支援協議会", "監査指導", "運営適正化", "福祉サービス", "障害福祉サービス"]);
// 種別ブロックの枠（2026-12-30、カード表示設計）：項目の値は詳細データの type_info（キー→文字列）から読む。値が無い項目は表示しない。dash の項目だけは未設定を「―」で出す。データ取得は、この枠の項目に合わせて行う。
const TYPE_BLOCKS = [
  { types: ["就労継続支援Ｂ型", "就労継続支援Ａ型"], items: [
    { key: "wage_calc", label: "工賃の計算の仕方" },
    { key: "work_detail", label: "作業内容" },
    { key: "home_work", label: "在宅の可否" },
    { key: "actual_cost", label: "実費" } ] },
  { types: ["就労移行支援"], items: [
    { key: "job_seekers", label: "年間の就職者数", list: true },
    { key: "retention", label: "6か月定着率" },
    { key: "program_type", label: "型の違い" },
    { key: "program", label: "プログラムの内容" } ] },
  { types: ["生活介護"], items: [
    { key: "care_scope", label: "医療的ケアの範囲" },
    { key: "bath", label: "入浴" },
    { key: "meal_form", label: "食事の形態" },
    { key: "end_time", label: "終了時刻" },
    { key: "activities", label: "日中活動の中身" },
    { key: "quiet_space", label: "静かなスペース" } ] },
  { types: ["居宅介護", "重度訪問介護", "同行援護", "行動援護"], items: [
    { key: "time_slots", label: "対応できる時間帯" },
    { key: "support_menu", label: "できる支援の内容" },
    { key: "staff_qual", label: "職員の資格" },
    { key: "service_area", label: "サービス提供地域" } ] },
  { types: ["共同生活援助"], items: [
    { key: "room_type", label: "居室の形", list: true },
    { key: "night_system", label: "夜間体制", list: true },
    { key: "fee_total", label: "費用の総額" },
    { key: "daily_support", label: "日常生活の支援の範囲" },
    { key: "trial_stay", label: "体験入居" },
    { key: "resident_types", label: "入居者の障害種別" },
    { key: "gender", label: "男女別・男女比" } ] },
  { types: ["短期入所"], items: [
    { key: "vacancy", label: "空き状況", dash: true },
    { key: "care_scope", label: "医療的ケアの範囲" } ] },
  { types: ["児童発達支援", "居宅訪問型児童発達支援"], items: [
    { key: "plan_support", label: "個別支援計画に沿った支援" },
    { key: "actual_cost", label: "実費" } ] },
  { types: ["放課後等デイサービス"], items: [
    { key: "program", label: "プログラムの中身" },
    { key: "homework", label: "宿題の時間" },
    { key: "actual_cost", label: "実費" } ] },
  { types: ["計画相談支援", "障害児相談支援", "保育所等訪問支援", "居宅介護支援", "地域移行支援", "地域定着支援"], items: [
    { key: "team", label: "担当の体制" },
    { key: "scope", label: "対応できる相談の範囲" } ] },
  { types: ["訪問看護", "介護予防訪問看護", "地域包括支援センター・介護予防支援事業所"], items: [
    { key: "fees_extra", label: "費用と追加費用" },
    { key: "medical_link", label: "医療連携・医療処置" },
    { key: "transport_range", label: "送迎の範囲" },
    { key: "jurisdiction", label: "所管地区" } ] },
  { types: ["保育園・幼稚園（受け入れを掲げている園）"], items: [
    { key: "nearest", label: "最寄り駅・バス停", list: true },
    { key: "hours_ext", label: "延長・土曜保育" },
    { key: "lunch", label: "給食" },
    { key: "allergy", label: "アレルギー対応" },
    { key: "belongings", label: "持ち物・保護者参加の負担" },
    { key: "care_scope", label: "対応できるケアの範囲" },
    { key: "nurse", label: "看護師の配置と時間帯" },
    { key: "kasei", label: "加配の可能性" } ] },
  { cats: ["居場所・交流"], items: [
    { key: "can_do", label: "どんなことができるか", list: true },
    { key: "facilitator", label: "進行役・世話役" },
    { key: "apply", label: "申込み" },
    { key: "drop_in", label: "途中入退場" } ] },
  { cats: ["公的機関・窓口"], items: [
    { key: "what", label: "何をする機関か", list: true },
    { key: "who", label: "対象", list: true },
    { key: "phone_ok", label: "電話相談" },
    { key: "apply", label: "申込み" },
    { key: "fee", label: "費用" } ] },
  { cats: ["教育"], items: [
    { key: "content", label: "内容", list: true },
    { key: "class_size", label: "学級の人数・体制" } ] }
];
function typeBlockOf_(f) {
  return TYPE_BLOCKS.find((b) => (b.types && b.types.includes(f.service_type)) || (b.cats && b.cats.includes(f.category))) || null;
}
function typeInfoRowsHtml_(f) {
  const block = typeBlockOf_(f);
  if (!block) return "";
  const ti = f.type_info || {};
  return block.items.map((it) => {
    const v = ti[it.key];
    if (v) return `<dt>${escapeHtml(it.label)}</dt><dd>${escapeHtml(String(v))}</dd>`;
    if (it.dash) return `<dt>${escapeHtml(it.label)}</dt><dd>―</dd>`;
    return "";
  }).join("");
}
function typeInfoLineHtml_(f) {
  const block = typeBlockOf_(f);
  if (!block) return "";
  const ti = f.type_info || {};
  const parts = block.items.filter((it) => it.list && ti[it.key]).map((it) => `${it.label}：${String(ti[it.key])}`);
  if (!parts.length) return "";
  return `<div class="card-service-line"><span>${escapeHtml(parts.join("／"))}</span></div>`;
}

function buildFilterChips() {
  const presentWards = [...new Set(state.facilities.map((f) => f.ward).filter(Boolean))];
  const kobeWards = KOBE_WARD_ORDER.filter((w) => presentWards.includes(w));
  const otherCities = [
    ...CITY_ORDER.filter((c) => presentWards.includes(c)),
    ...presentWards.filter((w) => !KOBE_WARD_ORDER.includes(w) && !CITY_ORDER.includes(w))
  ];
  const services = [...new Set(state.facilities.flatMap((f) => f._normalizedServices || []).filter(Boolean))];
  const serviceLabels = new Set([...Object.keys(SERVICE_LABEL_MAP), ...Object.values(SERVICE_LABEL_MAP)]);
  const specialistSet = new Set(state.facilities.flatMap((f) => getSpecialistTags(f)));
  const tags = [
    ...new Set([
      ...(state.config.quickTags || []),
      ...state.facilities.flatMap((f) => getSpecialistTags(f)),
      ...state.facilities.flatMap((f) => f.tags || [])
    ])
  ].filter((t) => !serviceLabels.has(t) && !TAG_HIDDEN.has(t) && !t.startsWith("その他（"));

  renderWardChips(kobeWards, otherCities);
  renderServiceChips(services);
  renderTagChips(tags, specialistSet);
}

function makeChip(item, targetSet) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "filter-chip" + (targetSet.has(item) ? " selected" : "");
  btn.textContent = item;
  btn.dataset.chipValue = item;
  btn.addEventListener("click", () => {
    if (targetSet.has(item)) {
      targetSet.delete(item);
    } else {
      targetSet.add(item);
    }
    btn.classList.toggle("selected");
    document.querySelectorAll("#tagChips .filter-chip, #quickTagChips .filter-chip").forEach((el) => {
      if (el.dataset.chipValue === item) {
        el.classList.toggle("selected", targetSet.has(item));
      }
    });
    render();
  });
  return btn;
}

// 三状態チップ（2026-12-26、ユーザー決定）：タップで「含む→外す→解除」と切り替わる。
// サービスと特徴タグに使う。「外す」は、その条件が付いていると分かっている事業所を外す指定。
function makeTriChip(item, includeSet, excludeSet, family) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.dataset.chipValue = item;
  btn.dataset.chipFamily = family;
  const paint = (el) => {
    el.className = "filter-chip" + (includeSet.has(item) ? " selected" : "") + (excludeSet.has(item) ? " excluded" : "");
    el.textContent = excludeSet.has(item) ? `− ${item}（外す）` : item;
  };
  paint(btn);
  btn.addEventListener("click", () => {
    if (includeSet.has(item)) {
      includeSet.delete(item);
      excludeSet.add(item);
    } else if (excludeSet.has(item)) {
      excludeSet.delete(item);
    } else {
      includeSet.add(item);
    }
    document.querySelectorAll("#serviceChips .filter-chip, #tagChips .filter-chip, #quickTagChips .filter-chip").forEach((el) => {
      if (el.dataset.chipValue === item && el.dataset.chipFamily === family) paint(el);
    });
    render();
  });
  return btn;
}

function makeSubhead(text) {
  const el = document.createElement("div");
  el.className = "filter-subhead";
  el.textContent = text;
  return el;
}

function renderWardChips(kobeWards, otherCities) {
  const el = document.getElementById("wardChips");
  el.innerHTML = "";
  if (kobeWards.length) {
    // 「神戸市全体」タグ：神戸市の全区をまとめて選ぶ／外す
    const allWrap = document.createElement("div");
    allWrap.className = "chip-wrap";
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    const allSelected = kobeWards.every((w) => state.selectedWards.has(w));
    allBtn.className = "filter-chip" + (allSelected ? " selected" : "");
    allBtn.textContent = "神戸市全体";
    allBtn.addEventListener("click", () => {
      if (kobeWards.every((w) => state.selectedWards.has(w))) {
        kobeWards.forEach((w) => state.selectedWards.delete(w));
      } else {
        kobeWards.forEach((w) => state.selectedWards.add(w));
      }
      buildFilterChips();
      render();
    });
    allWrap.appendChild(allBtn);
    el.appendChild(allWrap);
    const wrap = document.createElement("div");
    wrap.className = "chip-wrap";
    kobeWards.forEach((w) => wrap.appendChild(makeChip(w, state.selectedWards)));
    el.appendChild(wrap);
  }
  if (otherCities.length) {
    const wrap = document.createElement("div");
    wrap.className = "chip-wrap";
    otherCities.forEach((c) => wrap.appendChild(makeChip(c, state.selectedWards)));
    el.appendChild(wrap);
  }
}

function renderServiceChips(services) {
  const el = document.getElementById("serviceChips");
  el.innerHTML = "";
  // 各サービスを、そのサービスを主サービスとするレコードのカテゴリへ振り分ける
  const homeCategory = new Map();
  state.facilities.forEach((f) => {
    const primary = (f._normalizedServices || [])[0];
    if (primary && !homeCategory.has(primary)) homeCategory.set(primary, f.category);
  });
  services.forEach((svc) => {
    if (homeCategory.has(svc)) return;
    const f = state.facilities.find((x) => (x._normalizedServices || []).includes(svc));
    if (f) homeCategory.set(svc, f.category);
  });
  const GROUP_ORDER = [...CATEGORY_ORDER];
  const orderIdx = new Map(SERVICE_ORDER.map((s, i) => [s, i]));
  const used = new Set();
  GROUP_ORDER.forEach((cat, idx) => {
    const items = services
      .filter((s) => homeCategory.get(s) === cat)
      .sort((a, b) => (orderIdx.get(a) ?? 999) - (orderIdx.get(b) ?? 999));
    if (!items.length) return;
    items.forEach((s) => used.add(s));
    const head = document.createElement("button");
    head.type = "button";
    head.className = "filter-accordion-head";
    head.textContent = cat;
    head.setAttribute("aria-expanded", idx === 0 ? "true" : "false");
    const wrap = document.createElement("div");
    wrap.className = "chip-wrap" + (idx === 0 ? "" : " hidden");
    items.forEach((s) => wrap.appendChild(makeTriChip(s, state.selectedServices, state.excludedServices, "service")));
    head.addEventListener("click", () => {
      const nowHidden = wrap.classList.toggle("hidden");
      head.setAttribute("aria-expanded", nowHidden ? "false" : "true");
    });
    el.appendChild(head);
    el.appendChild(wrap);
  });
  const rest = services.filter((s) => !used.has(s));
  if (rest.length) {
    const wrap = document.createElement("div");
    wrap.className = "chip-wrap";
    rest.forEach((s) => wrap.appendChild(makeTriChip(s, state.selectedServices, state.excludedServices, "service")));
    el.appendChild(wrap);
  }
}
function renderTagChips(tags, specialistSet) {
  const quickEl = document.getElementById("quickTagChips");
  if (quickEl) {
    quickEl.innerHTML = "";
    (state.config.quickTags || [])
      .filter((t) => tags.includes(t))
      .forEach((t) => quickEl.appendChild(makeTriChip(t, state.selectedTags, state.excludedTags, "tag")));
  }
  const el = document.getElementById("tagChips");
  el.innerHTML = "";
  const used = new Set();
  const groups = TAG_GROUPS.map((group) => ({
    title: group.title,
    items: group.title === "専門職"
      ? tags.filter((t) => specialistSet.has(t))
      : group.tags.filter((t) => tags.includes(t))
  })).filter((g) => g.items.length);
  const rest = tags.filter((t) => !groups.some((g) => g.items.includes(t)));
  if (rest.length) groups.push({ title: "その他", items: rest });
  groups.forEach((group, idx) => {
    group.items.forEach((t) => used.add(t));
    const head = document.createElement("button");
    head.type = "button";
    head.className = "filter-accordion-head";
    head.textContent = group.title;
    head.setAttribute("aria-expanded", idx === 0 ? "true" : "false");
    const wrap = document.createElement("div");
    wrap.className = "chip-wrap" + (idx === 0 ? "" : " hidden");
    group.items.forEach((t) => wrap.appendChild(makeTriChip(t, state.selectedTags, state.excludedTags, "tag")));
    head.addEventListener("click", () => {
      const nowHidden = wrap.classList.toggle("hidden");
      head.setAttribute("aria-expanded", nowHidden ? "false" : "true");
    });
    el.appendChild(head);
    el.appendChild(wrap);
  });
}

function renderChipGroup(containerId, items, targetSet) {
  const el = document.getElementById(containerId);
  el.innerHTML = "";
  items.forEach((item) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "filter-chip" + (targetSet.has(item) ? " selected" : "");
    btn.textContent = item;
    btn.addEventListener("click", () => {
      if (targetSet.has(item)) {
        targetSet.delete(item);
      } else {
        targetSet.add(item);
      }
      btn.classList.toggle("selected");
      render();
    });
    el.appendChild(btn);
  });
}


// ===== 合い具合の試算（Phase 1・専門職区分）2026-12-25 =====
// 必須条件フィルタ → 適合度100点（基本適合40／支援内容40／利用者希望20、特性プロファイル別）。
// 重みは基本計画書（汎用版Ver.1.0）§11の試案の仮置き v0.1。本決めは相談支援部会の合議。
// 根拠のない項目・領域は点数を付けず分母から外し、根拠カバー率を併せて出す。
// 計算の正は phase0/matching.js（単体テスト済み）と同一ロジック。
const TRIAL_WEIGHTS_ = {
  mandatory: [
    { key: "medicalCare", label: "医療的ケアに対応", tag: "医療的ケア" },
    { key: "jushin", label: "重症心身障害に対応", tag: "重症心身障害" },
    { key: "wheelchair", label: "車いす対応", tag: "車いす対応" }
  ],
  basePoints: 40, contentPoints: 40, hopePoints: 20,
  pickup: { label: "送迎あり", points: 15, tag: "送迎あり" },
  distance: { label: "距離", points: 10, bands: [[1, 10], [2, 8], [3, 6], [5, 4], [8, 2], [999, 1]] },
  staffPoints: 15,
  staffTags: ["ST", "OT", "PT", "看護師", "保育士", "児童指導員", "心理士", "精神保健福祉士"],
  hopeItems: [
    { key: "saturday", label: "土日利用", points: 10, tags: ["土日祝開所", "土曜開所", "日曜開所"] },
    { key: "bathing", label: "入浴", points: 5, tags: ["入浴支援", "入浴"] },
    { key: "small", label: "小集団・個別", points: 5, tags: ["少人数", "個別療育"] }
  ],
  profiles: {
    gengo: { label: "言語課題", staff: { ST: 8, OT: 3, "心理士": 2, "保育士": 2 }, content: { "言語支援": 20, "学習支援": 12, "個別療育": 8 } },
    undo: { label: "運動課題", staff: { PT: 8, OT: 4, "保育士": 2, ST: 1 }, content: { "運動療育": 20, "感覚統合": 12, "個別療育": 8 } },
    asd: { label: "ASD・社会性の課題", staff: { "心理士": 6, "保育士": 4, "児童指導員": 3, ST: 2 }, content: { SST: 16, "学習支援": 10, "集団療育": 8, "音楽療法": 6 } },
    jushin: { label: "重症心身・医療的ケア", staff: { "看護師": 8, PT: 4, "保育士": 3 }, content: { "入浴支援": 14, "運動療育": 10, "個別療育": 8, "音楽療法": 8 } }
  }
};
const TRIAL_BASES_ = {
  "東灘区": [34.7206, 135.2679], "灘区": [34.7119, 135.2388], "中央区": [34.6948, 135.1980],
  "兵庫区": [34.6686, 135.1682], "北区": [34.7247, 135.1964], "長田区": [34.6643, 135.1490],
  "須磨区": [34.6597, 135.1296], "垂水区": [34.6289, 135.0566], "西区": [34.7218, 135.0813]
};
function trialHaversineKm_(aLat, aLng, bLat, bLng) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad, dLng = (bLng - aLng) * rad;
  const s = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(s));
}
function trialDomain_(items, domainPoints) {
  let denom = 0, earned = 0;
  const total = items.reduce((x, it) => x + it.points, 0);
  const detail = items.map((it) => {
    if (it.earned === null || typeof it.earned === "undefined") return { label: it.label, points: it.points, earned: null, note: "根拠なし（計算から外す）" };
    denom += it.points; earned += Math.min(it.earned, it.points);
    return { label: it.label, points: it.points, earned: Math.min(it.earned, it.points), note: it.note || "" };
  });
  if (denom === 0) return { score: null, availablePoints: 0, detail };
  return { score: domainPoints * (earned / denom), availablePoints: domainPoints * (denom / total), detail };
}
function trialScore_(f) {
  const t = state.trial;
  const W = TRIAL_WEIGHTS_;
  const profile = W.profiles[t.profile];
  const tags = f.tags || [];
  const has = (tag) => tags.indexOf(tag) >= 0;
  const qi = f.quick_info || {};
  const qiAri = (v) => typeof v === "string" && v.indexOf("あり") === 0;
  const needsCheck = [];
  const excluded = [];
  W.mandatory.forEach((m) => {
    if (!t.needs[m.key] || has(m.tag)) return;
    if (m.key === "wheelchair") {
      if (qiAri(qi.wheelchair)) return;
      if (qi.wheelchair === "なし") { excluded.push(m.label); return; }
    }
    needsCheck.push(m.label);
  });
  const baseItems = [];
  const pickupHit = has(W.pickup.tag) || qiAri(qi.transport);
  baseItems.push({ label: W.pickup.label, points: W.pickup.points, earned: pickupHit ? W.pickup.points : null, note: has(W.pickup.tag) ? "タグ「送迎あり」" : (pickupHit ? "送迎の記録あり" : "") });
  const baseCoord = TRIAL_BASES_[t.base];
  const km = (baseCoord && f.geo && typeof f.geo.lat === "number") ? trialHaversineKm_(baseCoord[0], baseCoord[1], f.geo.lat, f.geo.lng) : null;
  let distEarned = null;
  if (km !== null) { for (const b of W.distance.bands) { if (km <= b[0]) { distEarned = b[1]; break; } } }
  baseItems.push({ label: W.distance.label, points: W.distance.points, earned: distEarned, note: km !== null ? km.toFixed(1) + "km（" + t.base + "役所付近から）" : "" });
  const staffText = typeof qi.staff === "string" ? qi.staff : "";
  const staffWords = { "ST": ["ST", "言語聴覚士"], "OT": ["OT", "作業療法士"], "PT": ["PT", "理学療法士"], "看護師": ["看護師"], "保育士": ["保育士"], "児童指導員": ["児童指導員"], "心理士": ["心理士"], "精神保健福祉士": ["精神保健福祉士"] };
  const staffHas = (x) => tags.indexOf(x) >= 0 || (staffWords[x] || []).some((w) => staffText.indexOf(w) >= 0);
  const staffPresent = W.staffTags.filter((x) => staffHas(x));
  let staffEarned = null;
  if (staffPresent.length) { staffEarned = 0; Object.keys(profile.staff).forEach((x) => { if (staffHas(x)) staffEarned += profile.staff[x]; }); }
  baseItems.push({ label: "専門職", points: W.staffPoints, earned: staffEarned, note: staffPresent.length ? "在籍: " + staffPresent.join("・") : "" });
  const base = trialDomain_(baseItems, W.basePoints);
  const contentKeys = Object.keys(profile.content);
  const anyContent = contentKeys.some((x) => tags.indexOf(x) >= 0);
  const content = trialDomain_(contentKeys.map((x) => ({ label: x, points: profile.content[x], earned: anyContent ? (tags.indexOf(x) >= 0 ? profile.content[x] : 0) : null, note: tags.indexOf(x) >= 0 ? "タグあり" : "" })), W.contentPoints);
  const hopeItemsAll = W.hopeItems.filter((it) => t.wants[it.key]);
  const hope = trialDomain_(hopeItemsAll.map((it) => { const hit = it.tags.some((x) => tags.indexOf(x) >= 0); return { label: it.label, points: it.points, earned: hit ? it.points : 0, note: hit ? "タグあり" : "タグなし（0点）" }; }), W.hopePoints);
  const parts = [
    { label: "基本適合", points: W.basePoints, result: base },
    { label: "支援内容", points: W.contentPoints, result: content },
    { label: "利用者希望", points: W.hopePoints, result: hope }
  ];
  let total = 0, covered = 0;
  parts.forEach((p) => { p.score = p.result.score; p.detail = p.result.detail; if (p.score !== null) { total += p.score; covered += p.result.availablePoints; } });
  return { total: Math.round(total * 10) / 10, coverage: Math.round((covered / 100) * 100) / 100, parts, needsCheck, excluded, distanceKm: km, profileLabel: profile.label };
}
function trialActive_() { return state.trial && state.trial.on && state.segment === "pro"; }
// 試算チップはカードの末尾（アクション行の直前）に置く（2026-12-26、ユーザー指摘：
// カードトップではなく下の方が見やすい）。候補・確認が必要・対象外の3区分共通。
function placeTrialChip_(card, chipEl) {
  const actions = card.querySelector(".card-actions");
  if (actions) card.insertBefore(chipEl, actions);
  else card.appendChild(chipEl);
}

function trialChipHtml_(r) {
  const bar = (p) => p.score === null ? `<span class="trial-mini"><i>${escapeHtml(p.label)}</i>根拠なし</span>` : `<span class="trial-mini"><i>${escapeHtml(p.label)}</i><span class="trial-bar"><span style="width:${p.points ? Math.min(100, p.score / p.points * 100) : 0}%"></span></span>${p.score.toFixed(0)}/${p.points}</span>`;
  return `<div class="trial-chip"><div class="trial-chip-head"><span>合い具合 <b>${r.total.toFixed(0)}点</b>（仮置き）</span><span class="trial-cov${r.coverage < 0.6 ? " low" : ""}">根拠カバー率 ${Math.round(r.coverage * 100)}%</span></div><div class="trial-minis">${r.parts.map(bar).join("")}</div></div>`;
}
function trialDetailHtml_(f) {
  if (!trialActive_()) return "";
  const r = trialScore_(f);
  const rows = r.parts.map((p) => `<dt>${escapeHtml(p.label)}</dt><dd>${p.score === null ? "根拠なし（計算から外す）" : p.score.toFixed(1) + "／" + p.points + "点"}<br>` + p.detail.map((d) => `・${escapeHtml(d.label)}：${d.earned === null ? "根拠なし" : d.earned + "／" + d.points + "点"}${d.note ? "（" + escapeHtml(d.note) + "）" : ""}`).join("<br>") + "</dd>").join("");
  const check = r.needsCheck.length ? `<p class="message-source-note">確認が必要な必須条件：${r.needsCheck.map(escapeHtml).join("、")}（根拠のタグがまだありません。対応していないということではありません）</p>` : "";
  const excl = (r.excluded && r.excluded.length) ? `<p class="message-source-note">対象外の必須条件：${r.excluded.map(escapeHtml).join("、")}（公表情報に「なし」と記録されています）</p>` : "";
  return `<span class="comment-heading">合い具合の試算（重みは仮置き・特性：${escapeHtml(r.profileLabel)}）</span><dl class="detail-dl"><dt>合計</dt><dd>${r.total.toFixed(0)}点／100点（根拠カバー率 ${Math.round(r.coverage * 100)}%）</dd>${rows}</dl>${check}${excl}`;
}


function wireTrialPanel_() {
  const panel = document.getElementById("proTrialPanel");
  if (!panel || panel.dataset.bound) return;
  panel.dataset.bound = "1";
  const t = state.trial;
  try { const saved = JSON.parse(localStorage.getItem("shien_navi_trial_v1") || "null"); if (saved) { Object.assign(t.needs, saved.needs || {}); Object.assign(t.wants, saved.wants || {}); if (saved.profile) t.profile = saved.profile; if (saved.base) t.base = saved.base; } } catch (e) { /* noop */ }
  const baseSel = document.getElementById("trialBase");
  if (baseSel) { baseSel.innerHTML = Object.keys(TRIAL_BASES_).map((w) => `<option value="${w}">${w}役所付近</option>`).join(""); baseSel.value = t.base; }
  const profSel = document.getElementById("trialProfile");
  if (profSel) profSel.value = t.profile;
  const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = !!v; };
  setChk("trialNeedMedical", t.needs.medicalCare); setChk("trialNeedJushin", t.needs.jushin); setChk("trialNeedWheel", t.needs.wheelchair);
  setChk("trialWantSat", t.wants.saturday); setChk("trialWantBath", t.wants.bathing); setChk("trialWantSmall", t.wants.small);
  const save = () => { try { localStorage.setItem("shien_navi_trial_v1", JSON.stringify({ profile: t.profile, base: t.base, needs: t.needs, wants: t.wants })); } catch (e) { /* noop */ } };
  const upd = () => { save(); if (t.on) render(); };
  if (profSel) profSel.addEventListener("change", () => { t.profile = profSel.value; upd(); });
  if (baseSel) baseSel.addEventListener("change", () => { t.base = baseSel.value; upd(); });
  const bind = (id, obj, key) => { const el = document.getElementById(id); if (el) el.addEventListener("change", () => { obj[key] = el.checked; upd(); }); };
  bind("trialNeedMedical", t.needs, "medicalCare"); bind("trialNeedJushin", t.needs, "jushin"); bind("trialNeedWheel", t.needs, "wheelchair");
  bind("trialWantSat", t.wants, "saturday"); bind("trialWantBath", t.wants, "bathing"); bind("trialWantSmall", t.wants, "small");
  const btn = document.getElementById("trialToggleBtn");
  if (btn) { btn.textContent = t.on ? "試算をやめる" : "試算を始める"; btn.addEventListener("click", async () => {
    t.on = !t.on;
    state.started = true;
    if (t.on && state.dataMode === "index") {
      // 試算の根拠（送迎・車いす・在籍職種の記録）は詳細データ側にあるため、開始時に全カテゴリの詳細を読み込んで統合する
      btn.textContent = "詳細データを読み込んでいます…";
      btn.disabled = true;
      const files = [...new Set([...Object.values(DETAIL_FILE_BY_CATEGORY), DETAIL_FILE_FALLBACK])];
      for (const file of files) {
        try { await loadDetailFile_(file); } catch (e) { console.warn("試算用の詳細取得に失敗:", file, e); }
      }
      btn.disabled = false;
    }
    btn.textContent = t.on ? "試算をやめる" : "試算を始める";
    render();
  }); }
}

function getFilteredFacilities() {
  const kws = searchTokens();
  return state.facilities.filter((f) => {
    if (state.activeTab === "favorites" && !state.favorites.has(f.resource_id)) {
      return false;
    }
    if (state.selectedCategories.size > 0 && !state.selectedCategories.has(f.category || "その他")) {
      return false;
    }
    if (state.selectedWards.size > 0 && f.ward && !f.coverage && !state.selectedWards.has(f.ward)) {
      return false;
    }
    if (state.selectedServices.size > 0) {
      const hasSvc = (f._normalizedServices || []).some((s) => state.selectedServices.has(s));
      if (!hasSvc) return false;
    }
    if (state.selectedTags.size > 0) {
      const fTags = new Set([...(f.tags || []), ...getSpecialistTags(f), ...getConditionTags(f)]);
      const matchesAll = [...state.selectedTags].every((t) => fTags.has(t));
      if (!matchesAll) return false;
    }
    if (state.excludedServices.size > 0) {
      const hasEx = (f._normalizedServices || []).some((s) => state.excludedServices.has(s));
      if (hasEx) return false;
    }
    if (state.excludedTags.size > 0) {
      const fTags = new Set([...(f.tags || []), ...getSpecialistTags(f), ...getConditionTags(f)]);
      const hasEx = [...state.excludedTags].some((t) => fTags.has(t));
      if (hasEx) return false;
    }
    if (kws.length > 0) {
      const hay = hayOf(f);
      // 通常の語はすべて一致（AND）。困りごとの推定が効く語は、いずれか1つに
      // 当たれば表示し（OR）、両方に当たるものを先に並べる。推定だけの語を
      // ANDにすると「認知症 住まい」のように組み合わせた途端に0件になるため。
      const hinted = kws.filter((w) => !state.dismissedHints.has(w) && hintTargetsFor(w));
      const plain = kws.filter((w) => !hinted.includes(w));
      if (!plain.every((w) => hay.includes(w))) return false;
      if (hinted.length > 0 && hintScoreOf(f, hinted) === 0 && !hinted.some((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

function hayOf(f) {
  return [
    f.name,
    f.kana,
    f.ward,
    f.address,
    f.message,
    f.target_note,
    f.search_kw,
    ...(f._normalizedServices || []),
    ...(f.tags || []),
    ...getSpecialistTags(f)
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function hintScoreOf(f, hintedWords) {
  let score = 0;
  hintedWords.forEach((w) => {
    if (facilityHintMatch(f, [w])) score += 1;
  });
  return score;
}

function sortByHintScore(list) {
  const kws = searchTokens();
  const hinted = kws.filter((w) => !state.dismissedHints.has(w) && hintTargetsFor(w));
  if (hinted.length === 0) return list;
  return list
    .map((f, i) => ({ f, i, s: hintScoreOf(f, hinted) + (hinted.some((w) => hayOf(f).includes(w)) ? 0.5 : 0) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.f);
}

// 情報源リンクのラベルは、URLの向き先で出し分ける（自治体／WAM／事業所）。
function sourceLinkLabel_(url) {
  if (!url) return "情報源のページを開く";
  if (url.includes(".lg.jp")) return "自治体ホームページを開く";
  if (url.includes("wam.go.jp")) return "WAM公表ページを開く";
  return "事業所ホームページを開く";
}
function buildMapUrl(f) {
  // 事業所名＋住所で検索し、Googleマップの事業所ページ（クチコミを含む）を開く。座標だけではピンの位置になるため、名前と住所を優先する（2026-12-30、ユーザー決定）。
  const q = [f.name, f.address].filter(Boolean).join(" ");
  if (q) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  }
  if (f.geo && typeof f.geo.lat === "number" && typeof f.geo.lng === "number") {
    return `https://www.google.com/maps/search/?api=1&query=${f.geo.lat},${f.geo.lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(f.name || "")}`;
}

function buildStreetViewUrl(f) {
  if (f.geo && typeof f.geo.lat === "number" && typeof f.geo.lng === "number") {
    return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${f.geo.lat},${f.geo.lng}`;
  }
  return buildMapUrl(f);
}

function buildLineShareUrl(f) {
  const serviceText = (f._normalizedServices || []).join("・");
  const text = `${f.name}（${f.ward}）\nサービス: ${serviceText}\n住所: ${f.address || ""}\n電話: ${f.phone || ""}\n地図: ${buildMapUrl(f)}`;
  return `https://line.me/R/msg/text/?${encodeURIComponent(text)}`;
}

// お気に入り（★）の書き出し。個人の候補リストを自分のマイマップで見るための逆向き経路。
// 書き出しは本人の操作でのみ行い、端末外へ自動送信しない（ローカルファースト維持）。
function favoriteFacilities() {
  return state.facilities.filter((f) => state.favorites.has(f.resource_id));
}

function buildFavoritesKml(facilities) {
  const byCategory = new Map();
  facilities.forEach((f) => {
    if (!f.geo || typeof f.geo.lat !== "number" || typeof f.geo.lng !== "number") return;
    const cat = f.category || "その他";
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat).push(f);
  });
  const folders = [...byCategory.entries()]
    .map(([cat, items]) => {
      const placemarks = items
        .map((f) => {
          const urls = f.url ? (Array.isArray(f.url) ? f.url : [f.url]) : [];
          const desc = [
            (f._normalizedServices || []).join(" ／ "),
            f.address || "",
            f.phone ? `電話: ${f.phone}` : "",
            ...urls
          ]
            .filter(Boolean)
            .join("\n");
          return `    <Placemark>\n      <name>${escapeHtml(f.name)}</name>\n      <description>${escapeHtml(desc)}</description>\n      <Point><coordinates>${f.geo.lng},${f.geo.lat},0</coordinates></Point>\n    </Placemark>`;
        })
        .join("\n");
      return `  <Folder>\n    <name>${escapeHtml(cat)}</name>\n${placemarks}\n  </Folder>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n  <name>支援ナビ お気に入り</name>\n${folders}\n</Document>\n</kml>\n`;
}

function buildFavoritesCsv(facilities) {
  const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = facilities.map((f) => {
    const urls = f.url ? (Array.isArray(f.url) ? f.url : [f.url]) : [];
    return [
      f.name,
      f.address || "",
      f.geo && typeof f.geo.lat === "number" ? f.geo.lat : "",
      f.geo && typeof f.geo.lng === "number" ? f.geo.lng : "",
      f.phone || "",
      (f._normalizedServices || []).join(" ／ "),
      f.ward || "",
      urls.join(" ")
    ]
      .map(cell)
      .join(",");
  });
  return "名前,住所,緯度,経度,電話,サービス種類,区,ホームページ\n" + rows.join("\n") + "\n";
}

function downloadTextFile(filename, text, mimeType) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildFavoritesExportPanel() {
  const favs = favoriteFacilities();
  const withGeo = favs.filter(
    (f) => f.geo && typeof f.geo.lat === "number" && typeof f.geo.lng === "number"
  ).length;
  const panel = document.createElement("div");
  panel.className = "panel-card";
  panel.innerHTML = `
    <strong>★お気に入りを自分の地図へ</strong>
    <p class="card-message" style="-webkit-line-clamp:none;min-height:0;">
      お気に入り全${favs.length}件（座標あり${withGeo}件）を書き出して、自分のグーグルマイマップに取り込めます。
      自宅や学校との位置関係や、見学まわりの順路を1枚で確認できます。絞り込み中でも★全件を書き出します。
      ${favs.length > withGeo ? `座標のない${favs.length - withGeo}件（電話・オンライン窓口など）はKMLに入らないため、CSVで全件を書き出してください。` : ""}
    </p>
    <div style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap;">
      <button type="button" class="action-btn" data-export="map" ${withGeo === 0 && state.myPlaces.length === 0 ? "disabled" : ""}>アプリの地図で見る</button>
      <button type="button" class="action-btn" data-export="bigmap">大きな地図（別枠）で見る・自宅や学校を登録</button>
      <button type="button" class="action-btn" data-export="kml" ${withGeo === 0 ? "disabled" : ""}>KMLを書き出す（マイマップ用）</button>
      <button type="button" class="action-btn" data-export="csv" ${favs.length === 0 ? "disabled" : ""}>CSVを書き出す（全件）</button>
    </div>
    <div class="fav-map-wrap hidden" data-map-wrap>
      <div id="favMap" role="application" aria-label="お気に入り事業所の地図"></div>
      <p class="fav-map-note">ピンを押すと事業所名と電話番号が出ます。座標のない事業所（電話・オンライン窓口など）は地図に表示されません。地図：© OpenStreetMap contributors</p>
    </div>`;
  panel.querySelector('[data-export="kml"]').addEventListener("click", () => {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    downloadTextFile(
      `shien-navi-favorites-${stamp}.kml`,
      buildFavoritesKml(favoriteFacilities()),
      "application/vnd.google-earth.kml+xml;charset=utf-8"
    );
  });
  panel.querySelector('[data-export="csv"]').addEventListener("click", () => {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    downloadTextFile(
      `shien-navi-favorites-${stamp}.csv`,
      "\ufeff" + buildFavoritesCsv(favoriteFacilities()),
      "text/csv;charset=utf-8"
    );
  });
  const mapWrap = panel.querySelector("[data-map-wrap]");
  panel.querySelector('[data-export="map"]').addEventListener("click", () => {
    const willShow = mapWrap.classList.contains("hidden");
    mapWrap.classList.toggle("hidden", !willShow);
    if (willShow) renderFavMap();
  });
  panel.querySelector('[data-export="bigmap"]').addEventListener("click", () => {
    openMapModal();
  });
  panel.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fav-detail]");
    if (!btn) return;
    const f = state.facilities.find((x) => x.resource_id === btn.dataset.favDetail);
    if (f) openDetailModal(f);
  });
  return panel;
}

let favMap = null;
let favMapLayer = null;
function renderFavMap() {
  const container = document.getElementById("favMap");
  if (!container) return;
  if (typeof L === "undefined") {
    container.innerHTML = "<p style=\"padding:12px;\">地図を読み込めませんでした。各事業所のカードにある地図リンクをご利用ください。</p>";
    return;
  }
  const favs = favoriteFacilities().filter(
    (f) => f.geo && typeof f.geo.lat === "number" && typeof f.geo.lng === "number"
  );
  if (favMap && favMap.getContainer() !== container) {
    favMap.remove();
    favMap = null;
    favMapLayer = null;
  }
  if (!favMap) {
    favMap = L.map("favMap");
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      maxZoom: 18,
    }).addTo(favMap);
  }
  if (favMapLayer) favMapLayer.remove();
  favMapLayer = L.layerGroup().addTo(favMap);
  const favPinIcon = L.divIcon({
    className: "fav-pin",
    html: "<span>★</span>",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
  const pts = [];
  favs.forEach((f) => {
    const phone = f.phone
      ? `<br>電話：<a href="tel:${String(f.phone).replace(/[^0-9+]/g, "")}">${escapeHtml(f.phone)}</a>`
      : "";
    L.marker([f.geo.lat, f.geo.lng], { icon: favPinIcon })
      .addTo(favMapLayer)
      .bindPopup(
        `<div class="fav-map-popup"><span class="popup-name">${escapeHtml(f.name)}</span><br>${escapeHtml(f.service_type || "")}${phone}<br><button type="button" data-fav-detail="${escapeHtml(f.resource_id)}">詳細を見る</button></div>`
      );
    pts.push([f.geo.lat, f.geo.lng]);
  });
  addPlaceMarkers(favMapLayer, pts);
  setTimeout(() => {
    favMap.invalidateSize();
    if (pts.length === 1) favMap.setView(pts[0], 15);
    else if (pts.length > 1) favMap.fitBounds(pts, { padding: [24, 24] });
    else favMap.setView([34.69, 135.19], 11);
  }, 50);
}

// ---- 自宅・学校などの登録地点（この端末の中だけに保存） ----
const PLACE_KINDS = {
  home: { label: "自宅", mark: "自" },
  school: { label: "学校", mark: "学" },
  other: { label: "その他", mark: "他" },
};
function saveMyPlaces() {
  localStorage.setItem(STORAGE_KEYS.myPlaces, JSON.stringify(state.myPlaces));
}
function placeIcon(p) {
  const kind = PLACE_KINDS[p.kind] ? p.kind : "other";
  return L.divIcon({
    className: `place-pin place-${kind}`,
    html: `<span>${PLACE_KINDS[kind].mark}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}
function addPlaceMarkers(layer, pts) {
  state.myPlaces.forEach((p) => {
    if (typeof p.lat !== "number" || typeof p.lng !== "number") return;
    L.marker([p.lat, p.lng], { icon: placeIcon(p) })
      .addTo(layer)
      .bindPopup(
        `<div class="fav-map-popup"><span class="popup-name">${escapeHtml(p.name || PLACE_KINDS[p.kind]?.label || "登録地点")}</span><br>${escapeHtml(p.address || "")}</div>`
      );
    if (pts) pts.push([p.lat, p.lng]);
  });
}
async function geocodeAddress(query) {
  const res = await fetch(
    `https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(query)}`
  );
  if (!res.ok) return null;
  const data = await res.json();
  if (!Array.isArray(data) || data.length === 0) return null;
  const [lng, lat] = data[0].geometry.coordinates;
  return { lat, lng, title: data[0].properties.title || query };
}
function addMyPlace(place) {
  state.myPlaces.push({ id: String(Date.now()), ...place });
  saveMyPlaces();
  renderMyPlacesList();
}
function renderMyPlacesList() {
  const box = document.getElementById("myPlacesList");
  if (!box) return;
  if (state.myPlaces.length === 0) {
    box.innerHTML = "<p class=\"meta-muted\">登録地点はまだありません。</p>";
    return;
  }
  box.innerHTML = state.myPlaces
    .map(
      (p) => `<div class="kml-item"><strong>${escapeHtml(PLACE_KINDS[p.kind]?.label || "その他")}：${escapeHtml(p.name || "")}</strong>
        <p class="card-message" style="-webkit-line-clamp:none;min-height:0;">${escapeHtml(p.address || "")}</p>
        <div style="margin-top:6px;"><button type="button" class="action-btn" data-place-del="${escapeHtml(p.id)}">削除</button></div></div>`
    )
    .join("");
}

// ---- 大きな地図（別枠モーダル） ----
let bigMap = null;
let bigMapLayer = null;
let placeTapMode = false;
function openMapModal() {
  const modal = document.getElementById("mapModal");
  if (!modal) return;
  modal.classList.remove("hidden");
  renderMyPlacesList();
  renderBigMap();
}
function closeMapModal() {
  const modal = document.getElementById("mapModal");
  if (modal) modal.classList.add("hidden");
  placeTapMode = false;
  // パネル側の小さい地図が開いたままなら、登録地点の追加・削除を反映する
  const fm = document.getElementById("favMap");
  const wrap = fm ? fm.closest("[data-map-wrap]") : null;
  if (wrap && !wrap.classList.contains("hidden")) renderFavMap();
}
function renderBigMap() {
  const container = document.getElementById("bigFavMap");
  if (!container) return;
  if (typeof L === "undefined") {
    container.innerHTML = "<p style=\"padding:12px;\">地図を読み込めませんでした。</p>";
    return;
  }
  if (bigMap && bigMap.getContainer() !== container) {
    bigMap.remove();
    bigMap = null;
    bigMapLayer = null;
  }
  if (!bigMap) {
    bigMap = L.map("bigFavMap");
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      maxZoom: 18,
    }).addTo(bigMap);
    bigMap.on("click", (e) => {
      if (!placeTapMode) return;
      placeTapMode = false;
      document.getElementById("placeTapBtn").textContent = "地図を押して登録";
      const kind = document.getElementById("placeKind").value;
      const name =
        document.getElementById("placeName").value.trim() || PLACE_KINDS[kind].label;
      addMyPlace({
        kind,
        name,
        address: "地図で指定した場所",
        lat: e.latlng.lat,
        lng: e.latlng.lng,
      });
      document.getElementById("placeMsg").textContent = "登録しました。";
      renderBigMap();
    });
  }
  if (bigMapLayer) bigMapLayer.remove();
  bigMapLayer = L.layerGroup().addTo(bigMap);
  const favPinIcon = L.divIcon({
    className: "fav-pin",
    html: "<span>★</span>",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
  const pts = [];
  favoriteFacilities()
    .filter((f) => f.geo && typeof f.geo.lat === "number" && typeof f.geo.lng === "number")
    .forEach((f) => {
      const phone = f.phone
        ? `<br>電話：<a href="tel:${String(f.phone).replace(/[^0-9+]/g, "")}">${escapeHtml(f.phone)}</a>`
        : "";
      L.marker([f.geo.lat, f.geo.lng], { icon: favPinIcon })
        .addTo(bigMapLayer)
        .bindPopup(
          `<div class="fav-map-popup"><span class="popup-name">${escapeHtml(f.name)}</span><br>${escapeHtml(f.service_type || "")}${phone}<br><button type="button" data-fav-detail="${escapeHtml(f.resource_id)}">詳細を見る</button></div>`
        );
      pts.push([f.geo.lat, f.geo.lng]);
    });
  addPlaceMarkers(bigMapLayer, pts);
  setTimeout(() => {
    bigMap.invalidateSize();
    if (pts.length === 1) bigMap.setView(pts[0], 15);
    else if (pts.length > 1) bigMap.fitBounds(pts, { padding: [24, 24] });
    else bigMap.setView([34.69, 135.19], 11);
  }, 50);
}

// 困りごと推定が効いているときの、段階グループへの振り分け。
// 窓口・相談（S0・S1）を最優先にし、次に言葉がそのまま合ったもの、
// 残りの段階順、紹介文など文章だけで合ったものを最後に置く。
function groupByHintStage(list, hinted) {
  const kws = searchTokens();
  const strongHay = (f) => [f.name, f.kana, f.ward, f.address, ...facilityServiceNames(f)]
    .filter(Boolean).join(" ").toLowerCase();
  const buckets = new Map();
  const push = (key, item) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  };
  list.forEach((f, idx) => {
    const m = facilityHintMatch(f, hinted);
    // 窓口・相談（S0・S1）は、名前が検索語とそのまま合っても直接ヒットより前に置く
    // （例：「療育」で療育センターがS1ではなく直接ヒット側に落ちないように）
    if (m && (m.stage === "S0" || m.stage === "S1")) {
      push(m.stage, { f, idx, rank: m.rank });
      return;
    }
    if (kws.some((w) => strongHay(f).includes(w))) {
      push("direct", { f, idx, rank: 0 });
      return;
    }
    if (m) push(m.stage, { f, idx, rank: m.rank });
    else push("text", { f, idx, rank: 0 });
  });
  const labelOf = (key) => {
    if (key === "direct") return "言葉がそのまま合ったもの";
    if (key === "text") return "紹介文などで言葉が合ったもの";
    const s = HINT_STAGES.find((x) => x.key === key);
    return s ? s.label : key;
  };
  // 並びは「緊急の窓口 → まず相談する先 → 言葉がそのまま合ったもの →
  // 計画 → サービス → 暮らしの場 → 文章で合ったもの」。
  // 窓口・相談を直接ヒットより前に置く（2026-12-18 ユーザー決定：ケアパスの考え方）
  const order = ["S0", "S1", "direct", "S2", "S3", "S4", "text"];
  return order
    .filter((k) => buckets.has(k))
    .map((k) => ({
      key: k,
      label: labelOf(k),
      items: buckets.get(k).sort((a, b) => a.rank - b.rank || a.idx - b.idx).map((x) => x.f)
    }));
}

// 段階グループの描画（設計案B）：見出しと件数は常時表示し、
// 最初のグループは先行表示、後ろのグループは見出しから開く。
function renderHintGroups(cardsView, groups) {
  const CAP = 10;
  groups.forEach((g, gi) => {
    const section = document.createElement("section");
    section.className = "hint-group";
    const head = document.createElement(gi === 0 ? "div" : "button");
    head.className = "hint-group-head";
    if (gi > 0) head.type = "button";
    head.innerHTML = `<span class="hint-group-title">${escapeHtml(g.label)}</span><span class="hint-group-count">${g.items.length}件</span>${gi > 0 ? '<span class="hint-group-toggle">開く</span>' : ""}`;
    section.appendChild(head);
    const body = document.createElement("div");
    body.className = "hint-group-cards";
    if (gi > 0) body.classList.add("hidden");
    g.items.forEach((f, i) => {
      const card = buildFacilityCard(f);
      if (i >= CAP) card.classList.add("hidden", "group-extra");
      body.appendChild(card);
    });
    section.appendChild(body);
    if (g.items.length > CAP) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "btn-secondary hint-group-more";
      more.textContent = `このグループをすべて見る（残り${g.items.length - CAP}件）`;
      more.addEventListener("click", () => {
        body.querySelectorAll(".group-extra").forEach((c) => c.classList.remove("hidden"));
        more.remove();
      });
      section.appendChild(more);
    }
    if (gi > 0) {
      head.addEventListener("click", () => {
        const nowHidden = body.classList.toggle("hidden");
        head.querySelector(".hint-group-toggle").textContent = nowHidden ? "開く" : "閉じる";
      });
    }
    cardsView.appendChild(section);
  });
}

  function buildFacilityCard(f) {
    const isFav = state.favorites.has(f.resource_id);
    const serviceNames = f._normalizedServices || [];
    const serviceDisplayText = serviceNames.length > 0 ? serviceNames.join(" ／ ") : "サービス種別未設定";
    const needTags = getNeedTags(f);
    const conditionTags = getConditionTags(f);
    const specialistTags = orderSpecialistTags(getSpecialistTags(f));
    const featureTags = getFeatureTags(f, new Set(getSpecialistTags(f)))
      .filter((t) => !conditionTags.includes(t) && !needTags.includes(t));
    const telHref = f.phone ? `tel:${f.phone.replace(/[^0-9+]/g, "")}` : "";

    const card = document.createElement("article");
    card.className = "facility-card";
    card.dataset.resourceId = f.resource_id;
    card.innerHTML = `
      <div>
        <div class="card-top-badges">
          ${(f.coverage || f.ward) ? `<span class="badge">${escapeHtml(f.coverage || f.ward)}</span>` : ""}
        </div>
        <div class="card-address-line">${f.address ? escapeHtml(f.address) : ""}</div>
        <h3 class="card-title">${escapeHtml(f.name)}</h3>
        <div class="card-service-line">
          <span class="service-label">サービス種類</span>
          <span class="service-names">${escapeHtml(serviceDisplayText)}</span>
        </div>
        ${renderRelatedLines(f)}
        ${
          ["障害児相談支援", "計画相談支援"].includes(f.service_type) || (SHURO_TYPES.includes(f.service_type) && f.acceptance)
            ? (f.acceptance && f.acceptance.status)
              ? `<div class="card-service-line acceptance-line">
                <span class="service-label">${acceptanceLabel(f)}</span>
                <span class="acceptance-pill ${acceptancePillClass(f)}">${escapeHtml(f.acceptance.status)}</span>
                <span class="acceptance-asof">（${escapeHtml(f.acceptance.as_of || "2026-12")}時点${acceptanceStale(f) ? "・要確認" : ""}）</span>
              </div>`
              : `<div class="card-service-line acceptance-line">
                <span class="service-label">${acceptanceLabel(f)}</span>
                <span class="acceptance-pill ${acceptancePillClass(f)}">―</span>
              </div>`
            : ""
        }
        ${typeInfoLineHtml_(f)}
        <span class="comment-heading">特徴</span>
        <div class="card-tags-row">
          ${needTags.map((t) => `<span class="tag-pill tag-need">${escapeHtml(t)}</span>`).join("")}
          ${conditionTags.map((t) => `<span class="tag-pill tag-condition">${escapeHtml(t)}</span>`).join("")}
          ${specialistTags.map((t) => `<span class="tag-pill tag-specialist">${escapeHtml(t)}</span>`).join("")}
          ${featureTags.map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`).join("")}
        </div>
        ${f.message ? `
        <div class="card-comment">
          <span class="comment-heading">事業所紹介</span>
          <p class="card-message">${escapeHtml(f.message || "")}</p>
        </div>` : ""}
      </div>
      <div class="card-actions">
        ${
          telHref
            ? `<a href="${telHref}" class="action-btn action-call"><svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24 11.4 11.4 0 0 0 3.57.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2z"/></svg>電話</a>`
            : `<button type="button" class="action-btn" disabled>電話なし</button>`
        }
        <button type="button" class="action-btn detail-trigger">詳細・地図</button>
        <button type="button" class="action-btn action-fav ${isFav ? "active" : ""}" aria-label="お気に入り">${isFav ? "★" : "☆"}</button>
      </div>
    `;

    card.querySelectorAll(".related-btn").forEach((btn) => {
      btn.addEventListener("click", () => goToRelated(btn.dataset.targetId));
    });

    card.querySelector(".card-title").addEventListener("click", () => openDetailModal(f));
    const cardMessageEl = card.querySelector(".card-message");
    if (cardMessageEl) cardMessageEl.addEventListener("click", () => openDetailModal(f));
    card.querySelector(".detail-trigger").addEventListener("click", () => openDetailModal(f));
    card.querySelector(".action-fav").addEventListener("click", () => {
      if (state.favorites.has(f.resource_id)) {
        state.favorites.delete(f.resource_id);
      } else {
        state.favorites.add(f.resource_id);
      }
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify([...state.favorites]));
      render();
    });

    return card;  }

function render() {
  document.getElementById("favCount").textContent = state.favorites.size;
  document.getElementById("customCount").textContent = state.customPlaces.length;

  const cardsView = document.getElementById("cardsView");
  const myMapView = document.getElementById("myMapView");

  if (state.activeTab === "mymap") {
    cardsView.classList.add("hidden");
    const sp = document.getElementById("startPanel");
    if (sp) sp.classList.add("hidden");
    myMapView.classList.remove("hidden");
    document.getElementById("resultCountText").textContent = `独自取り込み地点: ${state.customPlaces.length}件`;
    document.getElementById("bottomCountBadge").textContent = `${state.customPlaces.length}件`;
    renderCustomKmlList();
    return;
  }

  myMapView.classList.add("hidden");
  cardsView.classList.remove("hidden");

  // 初期表示：条件が選ばれるまでは全件カードを出さず、開始パネル（エリア選択）を出す。
  // 位置情報ベース初期表示＋区空欄（全域対象）の常時表示は2026-12-13の表示設計の決定。

  // カテゴリの表示名：本人・家族区分では「障害児対象」を入口の言葉にそろえて
  // 「子どもの発達・子育て」と出す（2026-12-26、ユーザー決定）。データ側の値は変えない。
  function catLabel_(cat) {
    if (state.segment === "self" && cat === "障害児対象") return "子どもの発達・子育て";
    return cat;
  }

  // 使う人の区分（全体設計方針§2-1）：端末内にだけ保存し、画面の出し方を変える。
  // 文字の大きさは区分を選んだ瞬間だけ合わせる（renderのたびに強制すると、
  // 本人が「文字：標準」に戻しても次の描画で大きめに戻ってしまうため）。
  function applySegment(justChosen) {
    const seg = state.segment;
    document.body.classList.toggle("segment-self", seg === "self");
    document.body.classList.toggle("segment-pro", seg === "pro");
    document.body.classList.toggle("segment-provider", seg === "provider");
    document.body.classList.toggle("segment-policy", seg === "policy");
    document.body.classList.toggle("segment-ops", seg === "ops");
    // 区分ごとの追加表示（開始パネル内と冒頭画面）
    const extras = document.getElementById("segmentExtras");
    const provPanel = document.getElementById("providerSelfPanel");
    const polPanel = document.getElementById("policyPanel");
    const proPanel = document.getElementById("proTrialPanel");
    const showProv = seg === "provider";
    const showPol = seg === "policy" || seg === "ops";
    const showPro = seg === "pro";
    if (extras) extras.classList.toggle("hidden", !(showProv || showPol || showPro));
    if (provPanel) provPanel.classList.toggle("hidden", !showProv);
    if (polPanel) polPanel.classList.toggle("hidden", !showPol);
    if (proPanel) proPanel.classList.toggle("hidden", !showPro);
    wireTrialPanel_();
    const introPanels = { self: "introSegSelf", pro: "introSegPro", provider: "introSegProvider", policy: "introSegPolicy", ops: "introSegOps" };
    Object.entries(introPanels).forEach(([k, id]) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle("hidden", seg !== k);
    });
    document.querySelectorAll(".intro-segment-btn").forEach((b) => {
      const on = b.dataset.segment === seg;
      b.classList.toggle("segment-active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("[data-cat-label]").forEach((el) => {
      el.textContent = catLabel_(el.getAttribute("data-cat-label"));
    });
    if (justChosen || !document.body.dataset.segmentInit) {
      document.body.dataset.segmentInit = "1";
      state.largeFont = false;
      document.body.classList.toggle("font-large", state.largeFont);
      const fontBtn = document.getElementById("fontSizeBtn");
      if (fontBtn) {
        fontBtn.textContent = state.largeFont ? "文字：大きめ" : "文字：標準";
        fontBtn.setAttribute("aria-pressed", String(state.largeFont));
      }
    }
    document.querySelectorAll(".segment-btn").forEach((b) => {
      const on = b.dataset.segment === seg;
      b.classList.toggle("segment-active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    const note = document.getElementById("segmentNote");
    if (note) {
      const labels = { self: "本人・家族", pro: "専門職", provider: "事業所", policy: "地域づくり・政策", ops: "運営" };
      note.textContent = seg ? `いまの選択：${labels[seg] || seg}向けの画面です。変えるときは、上のボタンを押してください。` : "";
    }
  }
  // render()は何度も呼ばれるため、リスナーは一度だけ付ける。
  document.querySelectorAll(".segment-btn").forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = "1";
    b.addEventListener("click", () => {
      state.segment = b.dataset.segment;
      localStorage.setItem(STORAGE_KEYS.segment, state.segment);
      applySegment(true);
    });
  });
  applySegment();
  // 本人・家族を先に大きく置き、他の区分は開いて選ぶ形にする（§12：選択肢は少なく）。
  const othersBtn = document.getElementById("segmentOthersBtn");
  const othersBox = document.getElementById("segmentOthers");
  if (othersBtn && othersBox) {
    if (state.segment && state.segment !== "self") {
      othersBox.classList.remove("hidden");
      othersBtn.setAttribute("aria-expanded", "true");
    }
    if (!othersBtn.dataset.bound) {
      othersBtn.dataset.bound = "1";
      othersBtn.addEventListener("click", () => {
        const open = othersBox.classList.toggle("hidden") === false;
        othersBtn.setAttribute("aria-expanded", String(open));
      });
    }
  }

  // 区分別表示まわりの1回だけの結線（冒頭の区分ボタン／カテゴリ入口／集計／事業所自己検索）
  if (!document.body.dataset.segmentWire) {
    document.body.dataset.segmentWire = "1";
    document.querySelectorAll(".intro-segment-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.segment = b.dataset.segment;
        localStorage.setItem(STORAGE_KEYS.segment, state.segment);
        applySegment(true);
        render();
      });
    });
    document.querySelectorAll("[data-goto-category]").forEach((b) => {
      b.addEventListener("click", () => {
        state.selectedCategories = new Set([b.dataset.gotoCategory]);
        state.started = true;
        render();
        const app = document.getElementById("appView");
        if (app) app.scrollIntoView({ behavior: "smooth" });
      });
    });
    const emBtn = document.getElementById("emergencyStripBtn");
    if (emBtn) emBtn.addEventListener("click", () => {
      const ki = document.getElementById("keywordInput");
      if (ki) { ki.value = "緊急"; ki.dispatchEvent(new Event("input", { bubbles: true })); }
      state.started = true;
      render();
      const app = document.getElementById("appView");
      if (app) app.scrollIntoView({ behavior: "smooth" });
    });
    const clearCat = document.getElementById("clearCategoryBtn");
    if (clearCat) clearCat.addEventListener("click", () => {
      state.selectedCategories = new Set();
      render();
    });
    const clearEx = document.getElementById("clearExcludeBtn");
    if (clearEx) clearEx.addEventListener("click", () => {
      state.excludedServices.clear();
      state.excludedTags.clear();
      buildFilterChips();
      render();
    });
    document.querySelectorAll("[data-open-stats]").forEach((b) => {
      b.addEventListener("click", () => openStatsView());
    });
    const closeStats = document.getElementById("closeStatsBtn");
    if (closeStats) closeStats.addEventListener("click", () => closeStatsView());
    const esl = document.getElementById("exportSearchLogBtn");
    if (esl) esl.addEventListener("click", () => {
      let log = [];
      try { log = JSON.parse(localStorage.getItem(STORAGE_KEYS.searchLog) || "[]"); } catch (e) { log = []; }
      const csv = "時刻,検索語,結果件数,区分\n" + log.map((e) => [e.t, '"' + String(e.q).replace(/"/g, '""') + '"', e.n, e.seg].join(",")).join("\n") + "\n";
      downloadTextFile("search-log.csv", csv, "text/csv");
    });
    const provBtn = document.getElementById("providerSelfBtn");
    if (provBtn) provBtn.addEventListener("click", () => {
      const q = (document.getElementById("providerSelfInput").value || "").trim();
      const box = document.getElementById("providerSelfResult");
      if (!q) { box.textContent = "事業所名の一部を入力してください。"; return; }
      const hits = state.facilities.filter((f) => (f.name || "").includes(q)).slice(0, 8);
      if (!hits.length) { box.textContent = "見つかりませんでした。名称の表記が登録と異なる場合は、区とサービス種類からも探せます。"; return; }
      box.innerHTML = hits.map((f) => `<button type="button" class="related-btn" data-self-id="${escapeHtml(f.resource_id)}">${escapeHtml(f.name)}（${escapeHtml(f.service_type || "")}・${escapeHtml(f.ward || "")}）</button>`).join(" ");
      box.querySelectorAll("[data-self-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const target = state.facilities.find((x) => x.resource_id === btn.dataset.selfId);
          if (target) openDetailModal(target);
        });
      });
    });
  }
  const catBar = document.getElementById("activeCategoryBar");
  if (catBar) {
    const on = state.selectedCategories.size > 0;
    catBar.classList.toggle("hidden", !on);
    if (on) document.getElementById("activeCategoryText").textContent = `カテゴリで絞り込み中：${[...state.selectedCategories].map(catLabel_).join("、")}`;
  }
  const exBar = document.getElementById("activeExcludeBar");
  if (exBar) {
    const ex = [...state.excludedServices, ...state.excludedTags];
    exBar.classList.toggle("hidden", ex.length === 0);
    if (ex.length) document.getElementById("activeExcludeText").textContent = `外している条件：${ex.join("、")}（この条件が付いていると分かっている事業所を外します）`;
  }
  const careBar = document.getElementById("careLinkBar");
  if (careBar) careBar.classList.toggle("hidden", !state.selectedCategories.has("介護保険"));

  const startPanel = document.getElementById("startPanel");
  if (state.activeTab === "list") {
    const hasFilter = Boolean(state.keyword.trim()) || state.selectedWards.size > 0 || state.selectedServices.size > 0 || state.selectedTags.size > 0 || state.selectedCategories.size > 0 || state.excludedServices.size > 0 || state.excludedTags.size > 0;
    if (hasFilter) state.started = true;
    if (!state.started) {
      if (startPanel) startPanel.classList.remove("hidden");
      cardsView.innerHTML = "";
      document.getElementById("resultCountText").textContent = "エリアや条件を選ぶと表示されます";
      document.getElementById("bottomCountBadge").textContent = "未選択";
      return;
    }
  }
  if (startPanel) startPanel.classList.add("hidden");

  const list = sortByHintScore(getFilteredFacilities());
  if (state.activeTab === "list") logSearch_(state.keyword, list.length);
  document.getElementById("resultCountText").textContent = `該当: ${list.length}件`;
  document.getElementById("bottomCountBadge").textContent = `${list.length}件`;

  if (list.length === 0) {
    cardsView.innerHTML = `<div class="panel-card">条件に一致する事業所が見つかりませんでした。条件をリセットしてお試しください。</div>`;
    if (state.activeTab === "favorites" && state.favorites.size > 0) {
      cardsView.appendChild(buildFavoritesExportPanel());
    }
    return;
  }

  cardsView.innerHTML = "";
  if (state.activeTab === "favorites") {
    cardsView.appendChild(buildFavoritesExportPanel());
  }
  const hinted = state.activeTab === "list" ? activeHintWords() : [];
  if (trialActive_() && state.activeTab === "list") {
    const scored = [], checks = [], excludedList = [];
    getFilteredFacilities().forEach((f) => {
      const r = trialScore_(f);
      if (r.excluded && r.excluded.length) excludedList.push({ f, r });
      else (r.needsCheck.length ? checks : scored).push({ f, r });
    });
    scored.sort((x, y) => y.r.total - x.r.total);
    scored.forEach(({ f, r }) => {
      const card = buildFacilityCard(f);
      const chip = document.createElement("div");
      chip.innerHTML = trialChipHtml_(r);
      placeTrialChip_(card, chip.firstChild);
      cardsView.appendChild(card);
    });
    if (checks.length) {
      const head = document.createElement("div");
      head.className = "panel-card";
      head.innerHTML = `<b>確認が必要（必須条件の根拠がまだ無い ${checks.length}件）</b><br>根拠のタグが無いだけで、対応していないということではありません。確認のうえ候補に入れてください。`;
      cardsView.appendChild(head);
      checks.forEach(({ f, r }) => {
        const card = buildFacilityCard(f);
        const chip = document.createElement("div");
        chip.className = "trial-chip check";
        chip.textContent = "確認が必要：" + r.needsCheck.join("、");
        placeTrialChip_(card, chip);
        cardsView.appendChild(card);
      });
    }
    if (excludedList.length) {
      const head = document.createElement("div");
      head.className = "panel-card";
      head.innerHTML = `<b>対象外（必須条件の記録が「なし」の ${excludedList.length}件）</b><br>必須条件について、公表情報に「なし」と記録されている事業所です。`;
      cardsView.appendChild(head);
      excludedList.forEach(({ f, r }) => {
        const card = buildFacilityCard(f);
        const chip = document.createElement("div");
        chip.className = "trial-chip check";
        chip.textContent = "対象外：" + r.excluded.join("、") + "（記録では「なし」）";
        placeTrialChip_(card, chip);
        cardsView.appendChild(card);
      });
    }
    document.getElementById("resultCountText").textContent = `該当: ${scored.length + checks.length + excludedList.length}件（試算つき）`;
    document.getElementById("bottomCountBadge").textContent = `${scored.length + checks.length + excludedList.length}件`;
  } else if (hinted.length > 0) {
    renderHintGroups(cardsView, groupByHintStage(list, hinted));
  } else {
    list.forEach((f) => {
      cardsView.appendChild(buildFacilityCard(f));
    });
  }
}


// 同じ場所（約100m以内）のサービスは「併設サービス」、離れた場所の同じ事業所・法人は「同一法人のサービス」として分けて出す
function geoDistanceM(a, b) {
  if (!a || !b || !a.lat || !b.lat) return Infinity;
  const dy = (a.lat - b.lat) * 111000;
  const dx = (a.lng - b.lng) * 92000;
  return Math.hypot(dx, dy);
}

function renderRelatedLines(f) {
  const rels = Array.isArray(f.related_services) ? f.related_services : [];
  if (!rels.length) return "";
  const samePlace = [];
  const sameCorp = [];
  rels.forEach((rel) => {
    const target = state.facilities.find((x) => x.resource_id === rel.resource_id);
    if (target && geoDistanceM(f.geo, target.geo) < 100) samePlace.push(rel);
    else sameCorp.push(rel);
  });
  const line = (label, items) =>
    items.length
      ? `<div class="card-service-line related-line">
                <span class="service-label">${label}</span>
                <span class="related-buttons">
                  ${items.map((rel) => `<button type="button" class="related-btn" data-target-id="${escapeHtml(rel.resource_id)}" title="${escapeHtml(rel.name || "")}">${escapeHtml(relatedBtnLabel(f, rel))}</button>`).join("")}
                </span>
              </div>`
      : "";
  return line("併設サービス", samePlace) + line("同一法人のサービス", sameCorp);
}

function relatedBtnLabel(current, rel) {
  // 同一サービス種別のリンクが複数あるときだけ、遷移先の住所の要点を添えて判別できるようにする
  const sameType = (current.related_services || []).filter((r) => r.service_type === rel.service_type);
  const displayType = SERVICE_LABEL_MAP[rel.service_type] || rel.service_type;
  if (sameType.length <= 1) return displayType;
  const target = state.facilities.find((x) => x.resource_id === rel.resource_id);
  const addr = String((target && target.address) || "");
  const m = addr.match(/(須磨区|長田区|兵庫区)(.*)/);
  const place = m ? m[1] + m[2].slice(0, 12).replace(/[^0-9]*$/, "") : "";
  return place ? `${displayType}（${place}）` : displayType;
}

function goToRelated(targetId) {
  const target = state.facilities.find((x) => x.resource_id === targetId);
  if (!target) return;

  const visibleNow =
    state.activeTab === "list" &&
    getFilteredFacilities().some((x) => x.resource_id === targetId);

  if (!visibleNow) {
    // 絞り込みで非表示の場合はフィルタを解除して一覧に戻す
    state.keyword = "";
    state.selectedWards.clear();
    state.selectedServices.clear();
    state.selectedTags.clear();
    state.excludedServices.clear();
    state.excludedTags.clear();
    state.dismissedHints.clear();
    state.started = true; // 関連先カードを見せるため一覧表示にする
    document.getElementById("keywordInput").value = "";
    state.activeTab = "list";
    document.querySelectorAll(".tab-btn").forEach((b) =>
      b.classList.toggle("active", b.dataset.tab === "list")
    );
    buildFilterChips();
    render();
  }

  requestAnimationFrame(() => {
    setTimeout(() => {
      const el = document.querySelector(`[data-resource-id="${targetId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        el.classList.add("card-highlight");
        setTimeout(() => el.classList.remove("card-highlight"), 2200);
      } else {
        openDetailModal(target);
      }
    }, 60);
  });
}


// ===== 同じ事業所のサービス・多機能型表示（2026-12-19） =====
// 事業所の同定は「住所の表記ゆれ（丁目・番・号）を統一した住所＋電話番号」。
// 指定番号は成人系と障害児系で別なので使わない（タグ共有と同じキー）。
function officeKeyOf(f) {
  const addr = String(f.address || "").normalize("NFKC").replace(/[\s　]+/g, "").replace(/丁目/g, "-").replace(/番地/g, "-").replace(/番/g, "-").replace(/号$/, "").replace(/-+/g, "-");
  const phone = String(f.phone || "").replace(/[^0-9]/g, "");
  if (!addr || !phone) return null;
  return addr + "|" + phone;
}
let _officeGroups = null;
function officeGroupOf(f) {
  if (!_officeGroups) {
    _officeGroups = new Map();
    (state.facilities || []).forEach((x) => {
      const k = officeKeyOf(x);
      if (!k) return;
      if (!_officeGroups.has(k)) _officeGroups.set(k, []);
      _officeGroups.get(k).push(x);
    });
  }
  const k = officeKeyOf(f);
  return k ? (_officeGroups.get(k) || [f]) : [f];
}
// 「多機能型」の表示は、法人HP等で多機能型と確認できた事業所だけに付ける（出典明記）。
const MULTIFUNCTION_OFFICES = [
  {
    facility_nos: ["2810701827", "2850700358"],
    note: "重症心身障害児者・医療的ケア児者を対象とする多機能型事業所です。児童発達支援・放課後等デイサービス・生活介護・保育所等訪問支援を同じ場所で行っており、18歳以降も同じ事業所で支援が続きます。",
    source: "出典：株式会社PLASTホームページ",
  },
  {
    facility_nos: ["2810602306", "2850600269"],
    note: "重症心身障害児者・医療的ケア児者を対象とする多機能型事業所です。児童発達支援・放課後等デイサービス・生活介護を同じ場所で行っており、18歳以降も同じ事業所で支援が続きます。",
    source: "出典：株式会社PLASTの事業所紹介",
  },
];

// 政策・集計ビュー（区×カテゴリの掲載件数と空白の候補）
function buildStatsHtml() {
  const cats = ["障害児対象", "障害福祉サービス", "介護保険", "相談・支援計画作成", "教育", "公的機関・窓口", "災害・緊急", "居場所・交流", "その他"];
  const wards = ["東灘区", "灘区", "中央区", "兵庫区", "北区", "長田区", "須磨区", "垂水区", "西区"];
  const cell = new Map();
  const typeCount = new Map();
  state.facilities.forEach((f) => {
    const c = f.category || "その他";
    const w = f.ward || "";
    const key = `${w}|${c}`;
    cell.set(key, (cell.get(key) || 0) + 1);
    const t = f.service_type || c;
    typeCount.set(t, (typeCount.get(t) || 0) + 1);
  });
  const head = `<tr><th>区</th>${cats.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}<th>計</th></tr>`;
  const rows = wards.map((w) => {
    let sum = 0;
    const tds = cats.map((c) => {
      const n = cell.get(`${w}|${c}`) || 0;
      sum += n;
      return `<td class="${n === 0 ? "stats-zero" : n < 10 ? "stats-thin" : ""}">${n}</td>`;
    }).join("");
    return `<tr><th>${escapeHtml(w)}</th>${tds}<td>${sum}</td></tr>`;
  }).join("");
  const noWard = state.facilities.filter((f) => !f.ward).length;
  const types = [...typeCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)
    .map(([t, n]) => `<li>${escapeHtml(t)}：${n}件</li>`).join("");
  return `<p>全${state.facilities.length}件（区の無い掲載 ${noWard}件）</p>
    <div class="stats-scroll"><table class="stats-table">${head}${rows}</table></div>
    <h3>サービス種類の上位</h3><ul class="stats-types">${types}</ul>`;
}
function openStatsView() {
  const v = document.getElementById("statsView");
  if (!v) return;
  document.getElementById("statsBody").innerHTML = buildStatsHtml();
  v.classList.remove("hidden");
  document.getElementById("cardsView").classList.add("hidden");
  const sp = document.getElementById("startPanel");
  if (sp) sp.classList.add("hidden");
  v.scrollIntoView({ behavior: "smooth" });
}
function closeStatsView() {
  const v = document.getElementById("statsView");
  if (!v) return;
  v.classList.add("hidden");
  document.getElementById("cardsView").classList.remove("hidden");
  render();
}

async function openDetailModal(f) {
  // 索引モードでは、そのカテゴリの詳細を取得・統合してから描く。
  f = (await ensureDetailFor_(f)) || f;
  const qi = f.quick_info || {};
  const official = f.official || {};
  const WAM_TARGET_TYPES = ["計画相談支援", "障害児相談支援", "地域移行支援", "地域定着支援"];
  const isWamTarget =
    f.category === "障害福祉サービス" ||
    f.category === "障害児対象" ||
    (f.category === "相談・支援計画作成" && WAM_TARGET_TYPES.includes(f.service_type));
  const serviceNames = f._normalizedServices || [];
  const specialistTags = getSpecialistTags(f);
  const officeGroup = officeGroupOf(f);
  const siblingMap = new Map();
  officeGroup.forEach((x) => {
    if (x.resource_id === f.resource_id) return;
    const key = `${x.service_type || ""}|${x.name || ""}`;
    if (!siblingMap.has(key)) siblingMap.set(key, x);
  });
  const distinctServices = new Set(officeGroup.map((x) => x.service_type));
  const siblings = distinctServices.size >= 2 ? [...siblingMap.values()] : [];
  const mfOffice = MULTIFUNCTION_OFFICES.find((o) => officeGroup.some((x) => o.facility_nos.includes(String(x.facility_no || "").slice(-10))));
  const officeNote = mfOffice ? { note: mfOffice.note, source: mfOffice.source } : null;
  document.getElementById("modalFacilityNo").textContent = f.facility_no ? `事業所番号: ${String(f.facility_no).slice(-10)}` : `ID: ${f.resource_id}`;
  document.getElementById("modalTitle").textContent = f.name;

  const telHref = f.phone ? `tel:${f.phone.replace(/[^0-9+]/g, "")}` : "";
  const hours = f.hours || {};
  const hoursText = [
    ["平日", hours.weekday], ["土曜", hours.saturday], ["日曜", hours.sunday], ["祝日", hours.holiday],
  ].filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(" / ");
  const sourceParts = [];
  if (f.message_source_note) sourceParts.push(`<p class="message-source-note">${escapeHtml(f.message_source_note)}</p>`);
  if (f.category === "公的機関・窓口" || f.service_type === "保育園・幼稚園（受け入れを掲げている園）") {
    if (official.wam_url) sourceParts.push(`<p><a href="${escapeHtml(official.wam_url)}" target="_blank" rel="noopener noreferrer">自治体ホームページを開く</a></p>`);
  } else if (isWamTarget) {
    sourceParts.push(official.wam_url
      ? `<p><a href="${escapeHtml(official.wam_url)}" target="_blank" rel="noopener noreferrer">WAM公表ページを開く</a>（更新: ${escapeHtml(official.wam_updated_at || "—")}）</p>`
      : `<p>WAM情報：掲載なし</p>`);
  } else if (official.wam_url) {
    sourceParts.push(`<p><a href="${escapeHtml(official.wam_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(sourceLinkLabel_(official.wam_url))}</a></p>`);
  }
  const sourceHtml = sourceParts.join("");
  document.getElementById("modalBody").innerHTML = `
    <div class="card-service-line">
      <span class="service-label">サービス種類</span>
      <span class="service-names">${serviceNames.length ? serviceNames.map((s) => `${escapeHtml(s)}${SERVICE_DESCRIPTIONS[s] ? ` <button type="button" class="svc-help-btn" data-svc="${escapeHtml(s)}" aria-label="${escapeHtml(s)}の説明">?</button>` : ""}`).join("、") : "—"}</span>
    </div>
    <p class="svc-help-text hidden" id="svcHelpText"></p>
    <div class="modal-actions-row">
      ${telHref ? `<a href="${telHref}" class="action-btn action-call"><svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24 11.4 11.4 0 0 0 3.57.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2z"/></svg>電話をかける（${escapeHtml(f.phone)}）</a>` : ""}
      <a href="${buildMapUrl(f)}" target="_blank" rel="noopener noreferrer" class="action-btn">📍 Googleマップ</a>
      <a href="${buildStreetViewUrl(f)}" target="_blank" rel="noopener noreferrer" class="action-btn">👁 ストリートビュー</a>
      <a href="${buildLineShareUrl(f)}" target="_blank" rel="noopener noreferrer" class="action-btn">💬 LINE共有</a>
    </div>
    ${f.message ? `<span class="comment-heading">事業所紹介</span>` : ""}
    <p>${escapeHtml(f.message || "")}</p>
    
    ${f.service_type === "保育園・幼稚園（受け入れを掲げている園）" ? `<p class="message-source-note">受け入れは、お子さんの状況と園の空きで決まります。まずは園に電話で相談してください。ここに載っていない園が、受け入れていないということではありません。掲げている園だけを集めています。</p>` : ""}
    ${officeNote ? `<span class="comment-heading">多機能型事業所</span><p>${escapeHtml(officeNote.note)}</p><p class="message-source-note">${escapeHtml(officeNote.source)}</p>` : ""}
    <dl class="detail-dl">
      <dt>所在地</dt><dd>${escapeHtml(f.address || "—")}</dd>
      ${["施設入所支援", "障害児入所支援", "医療型障害児入所支援", "療養介護", "共同生活援助"].includes(f.service_type) ? (hoursText ? `<dt>利用時間</dt><dd>${escapeHtml(hoursText)}</dd>` : "") : `<dt>利用時間</dt><dd>${escapeHtml(hoursText || "―")}</dd>`}
      ${f.closed_days ? `<dt>定休日</dt><dd>${escapeHtml(f.closed_days)}</dd>` : ""}
      ${f.capacity ? `<dt>定員</dt><dd>${escapeHtml(String(f.capacity))}名</dd>` : ""}
      ${f.wage && f.wage.amount != null ? `<dt>${f.service_type === "就労継続支援Ａ型" ? "平均賃金" : "平均工賃"}</dt><dd>${escapeHtml(Number(f.wage.amount).toLocaleString("ja-JP"))}円（${escapeHtml(String(f.wage.source || "").replace("（", "・").replace("）", ""))}）${f.wage.note ? `／${escapeHtml(f.wage.note)}の実績` : ""}</dd>` : ""}
      ${
        !["児童発達支援", "放課後等デイサービス", "保育所等訪問支援", "障害児相談支援", "計画相談支援"].includes(f.service_type)
          ? ""
          : ["障害児相談支援", "計画相談支援"].includes(f.service_type)
          ? (f.acceptance && f.acceptance.status)
            ? `<dt>${acceptanceLabel(f)}</dt><dd>${escapeHtml(f.acceptance.status)}（${escapeHtml(f.acceptance.as_of || "2026-12")}時点${acceptanceStale(f) ? "・要確認" : ""}・${escapeHtml(f.acceptance.source || "神戸市公表一覧")}）${f.acceptance.reason ? `<br>${escapeHtml(f.acceptance.reason)}` : ""}</dd>`
            : `<dt>${acceptanceLabel(f)}</dt><dd>―</dd>
      <dt>対象エリア</dt><dd>${escapeHtml(((f.soudan_detail || {}).service_areas || []).join("、") || "—")}</dd>
      <dt>相談支援専門員</dt><dd>${escapeHtml((f.soudan_detail || {}).staff_count != null ? String((f.soudan_detail || {}).staff_count) + "人" : "—")}</dd>
      ${(f.soudan_detail || {}).business_hours_text ? `<dt>営業時間</dt><dd>${escapeHtml((f.soudan_detail || {}).business_hours_text)}</dd>` : ""}`
          : `${SHURO_TYPES.includes(f.service_type) && f.acceptance ? (f.acceptance.status ? `<dt>募集状況</dt><dd>${escapeHtml(f.acceptance.status)}（${escapeHtml(f.acceptance.as_of || "2026-12")}時点${acceptanceStale(f) ? "・要確認" : ""}・${escapeHtml(f.acceptance.source || "事業所入力フォーム")}）${f.acceptance.reason ? `<br>${escapeHtml(f.acceptance.reason)}` : ""}${f.acceptance.visit ? `<br>見学・体験：${escapeHtml(f.acceptance.visit)}` : ""}</dd>` : `<dt>募集状況</dt><dd>―</dd>`) : ""}<dt>送迎</dt><dd>${escapeHtml(qi.transport || "—")}${qi.transport_detail ? `（${escapeHtml(qi.transport_detail)}）` : ""}</dd>
      <dt>車いす対応</dt><dd>${escapeHtml(qi.wheelchair || "—")}</dd>`
      }
      <dt>在籍専門職</dt><dd>${escapeHtml(specialistTags.join("、") || "—")}</dd>
      ${!["児童発達支援", "放課後等デイサービス", "保育所等訪問支援"].includes(f.service_type) ? "" : `<dt>開所曜日</dt><dd>${escapeHtml((qi.open_days || []).join("・") || "—")}</dd>
      <dt>空き目安</dt><dd>${escapeHtml(qi.vacancy_status || "—")}</dd>`}
      ${typeInfoRowsHtml_(f)}
      <dt>特徴タグ</dt><dd>${escapeHtml((f.tags || []).join(" / ") || "—")}</dd>
      ${
        Array.isArray(f.related_services) && f.related_services.length > 0
          ? `<dt>他サービス</dt><dd><div class="related-buttons">${f.related_services.map((rel) => `<button type="button" class="related-btn" data-target-id="${escapeHtml(rel.resource_id)}">${escapeHtml(rel.service_type)}</button>`).join("")}</div></dd>`
          : ""
      }
      ${
        siblings.length > 0
          ? `<dt>同じ事業所のサービス</dt><dd><div class="related-buttons">${siblings.map((s) => `<button type="button" class="related-btn" data-target-id="${escapeHtml(s.resource_id)}">${escapeHtml(s.name !== f.name ? `${s.service_type}（${s.name}）` : s.service_type)}</button>`).join("")}</div></dd>`
          : ""
      }
      ${f.corporation_name ? `<dt>運営法人</dt><dd>${escapeHtml(f.corporation_name)}</dd>` : ""}
      <dt>電話番号</dt><dd>${escapeHtml(f.phone || "—")}</dd>
      ${f.email ? `<dt>メール</dt><dd><a href="mailto:${escapeHtml(f.email)}">${escapeHtml(f.email)}</a></dd>` : ""}
      ${f.fax ? `<dt>FAX</dt><dd>${escapeHtml(f.fax)}</dd>` : ""}
      ${f.url ? `<dt>ホームページ</dt><dd>${(Array.isArray(f.url) ? f.url : [f.url]).map((u) => `<a href="${escapeHtml(u)}" target="_blank" rel="noopener noreferrer">${escapeHtml(u)}</a>`).join("<br>")}</dd>` : ""}
      ${Array.isArray(f.sns) && f.sns.length > 0 ? `<dt>SNS</dt><dd>${f.sns.map((s) => s.url ? `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.type)}</a>` : `${escapeHtml(s.type)}（${escapeHtml(s.label || "")}）`).join(" / ")}</dd>` : ""}
    </dl>
    ${sourceHtml ? `<div class="source-toggle-wrap"><button type="button" class="source-toggle-btn" id="sourceToggleBtn" aria-expanded="false">出典・情報源を見る</button><div class="source-block hidden" id="sourceBlock">${sourceHtml}</div></div>` : ""}
    ${trialDetailHtml_(f)}
  `;

  document.querySelectorAll("#modalBody .svc-help-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const box = document.getElementById("svcHelpText");
      if (!box) return;
      const text = SERVICE_DESCRIPTIONS[btn.dataset.svc] || "";
      if (!box.classList.contains("hidden") && box.dataset.svc === btn.dataset.svc) {
        box.classList.add("hidden");
      } else {
        box.textContent = text;
        box.dataset.svc = btn.dataset.svc;
        box.classList.remove("hidden");
      }
    });
  });

  const srcBtn = document.getElementById("sourceToggleBtn");
  if (srcBtn) {
    srcBtn.addEventListener("click", () => {
      const block = document.getElementById("sourceBlock");
      const nowHidden = block.classList.toggle("hidden");
      srcBtn.setAttribute("aria-expanded", nowHidden ? "false" : "true");
      srcBtn.textContent = nowHidden ? "出典・情報源を見る" : "出典・情報源を閉じる";
    });
  }
  document.querySelectorAll("#modalBody .related-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("detailModal").classList.add("hidden");
      goToRelated(btn.dataset.targetId);
    });
  });

  document.getElementById("detailModal").classList.remove("hidden");
}

function parseKmlText(kmlText) {
  const parser = new DOMParser();
  const xml = parser.parseFromString(kmlText, "text/xml");
  const placemarks = [...xml.getElementsByTagName("Placemark")];
  return placemarks.map((pm, idx) => {
    const name = pm.getElementsByTagName("name")[0]?.textContent?.trim() || `地点 ${idx + 1}`;
    const desc = pm.getElementsByTagName("description")[0]?.textContent?.trim() || "";
    const coordsRaw = pm.getElementsByTagName("coordinates")[0]?.textContent?.trim() || "";
    const parts = coordsRaw.split(",").map((v) => parseFloat(v.trim()));
    const lng = Number.isFinite(parts[0]) ? parts[0] : null;
    const lat = Number.isFinite(parts[1]) ? parts[1] : null;
    return {
      id: `kml_${Date.now()}_${idx}`,
      name,
      description: desc,
      lat,
      lng
    };
  });
}

function renderCustomKmlList() {
  const container = document.getElementById("kmlList");
  if (state.customPlaces.length === 0) {
    container.innerHTML = `<p class="meta-muted">取り込まれた独自地点はありません。</p>`;
    return;
  }
  container.innerHTML = state.customPlaces
    .map((p) => {
      const hasGeo = typeof p.lat === "number" && typeof p.lng === "number";
      const mapUrl = hasGeo
        ? `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name)}`;
      const svUrl = hasGeo
        ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lng}`
        : mapUrl;
      return `
        <div class="kml-item">
          <strong>${escapeHtml(p.name)}</strong>
          ${p.description ? `<p class="card-message" style="-webkit-line-clamp:none;min-height:0;">${escapeHtml(p.description)}</p>` : ""}
          <div style="display:flex;gap:8px;margin-top:6px;">
            <a href="${mapUrl}" target="_blank" rel="noopener noreferrer" class="action-btn">📍 地図</a>
            <a href="${svUrl}" target="_blank" rel="noopener noreferrer" class="action-btn">👁 ストリートビュー</a>
          </div>
        </div>
      `;
    })
    .join("");
}

function bindEvents() {
  const newsMoreBtn = document.getElementById("newsMoreBtn");
  if (newsMoreBtn) {
    newsMoreBtn.addEventListener("click", () => {
      const wrap = document.getElementById("newsListWrap");
      const collapsed = wrap.classList.toggle("collapsed");
      newsMoreBtn.textContent = collapsed ? "さらに表示" : "閉じる";
    });
  }
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.activeTab = btn.dataset.tab;
      render();
    });
  });

  document.getElementById("keywordInput").addEventListener("input", (e) => {
    state.keyword = e.target.value;
    render();
  });

  // 新着情報：過去のお知らせの開閉（トップは最新2件のみ、過去分はボタンで辿る）
  const newsArchiveBtn = document.getElementById("newsArchiveBtn");
  if (newsArchiveBtn) {
    newsArchiveBtn.addEventListener("click", () => {
      const wrap = document.getElementById("newsArchiveWrap");
      if (!wrap) return;
      const nowHidden = wrap.classList.toggle("hidden");
      newsArchiveBtn.textContent = nowHidden ? "過去のお知らせを見る" : "過去のお知らせを閉じる";
    });
  }

  document.getElementById("openFilterBtn").addEventListener("click", () => {
    document.getElementById("filterDrawer").classList.add("open");
  });

  document.getElementById("closeDrawerBtn").addEventListener("click", () => {
    document.getElementById("filterDrawer").classList.remove("open");
  });

  document.getElementById("applyFilterBtn").addEventListener("click", () => {
    document.getElementById("filterDrawer").classList.remove("open");
  });

  document.getElementById("resetFilterBtn").addEventListener("click", () => {
    state.keyword = "";
    state.selectedWards.clear();
    state.selectedServices.clear();
    state.selectedTags.clear();
    state.excludedServices.clear();
    state.excludedTags.clear();
    state.dismissedHints.clear();
    state.started = false; // リセット後は全件表示せず、開始パネルに戻す
    document.getElementById("keywordInput").value = "";
    buildFilterChips();
    render();
  });

  document.getElementById("fontSizeBtn").addEventListener("click", (e) => {
    state.largeFont = !state.largeFont;
    document.body.classList.toggle("font-large", state.largeFont);
    e.target.textContent = state.largeFont ? "文字：大きめ" : "文字：標準";
    e.target.setAttribute("aria-pressed", String(state.largeFont));
  });

  document.getElementById("closeModalBtn").addEventListener("click", () => {
    document.getElementById("detailModal").classList.add("hidden");
  });

  // フォーム3（就労系自己登録）の事前入力：事業所番号→掲載データ検索→基本情報入りフォームを開く。
  // entry ID は2026-12-17にApps Scriptの createResponse().toPrefilledUrl() で取得した実ID
  // （item.getId() の値とは別物なので注意）。
  const FORM3 = {
    base: "https://docs.google.com/forms/d/e/1FAIpQLSfQToIbWO9n1AEEMQhQI5SKBE1eg0SnEDcYlt2MdeoY_RfPpg/viewform",
    entries: { kind: "entry.971996080", name: "entry.1500992571", number: "entry.238346372", type: "entry.145835260" },
    kindExisting: "掲載済み（募集状況・紹介文などの追加や変更）",
    kindNew: "新規登録（まだ掲載されていない）",
  };
  const form3Url = (pairs) => {
    const qs = pairs
      .filter(([k, v]) => k && v)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("&");
    return FORM3.base + "?usp=pp_url" + (qs ? "&" + qs : "");
  };
  // 「事業所の皆さまへ」アコーディオン（初期状態は閉じる）
  const providerInfoToggle = document.getElementById("providerInfoToggle");
  const providerInfoBody = document.getElementById("providerInfoBody");
  if (providerInfoToggle && providerInfoBody) {
    providerInfoToggle.addEventListener("click", () => {
      const expanded = providerInfoToggle.getAttribute("aria-expanded") === "true";
      providerInfoToggle.setAttribute("aria-expanded", String(!expanded));
      providerInfoBody.hidden = expanded;
    });
  }
  const form3SearchBtn = document.getElementById("form3SearchBtn");
  if (form3SearchBtn) {
    form3SearchBtn.addEventListener("click", () => {
      const result = document.getElementById("form3Result");
      const raw = document.getElementById("form3NumberInput").value.replace(/[^0-9]/g, "");
      if (raw.length !== 10) {
        result.innerHTML = "<p>事業所番号は10桁で入力してください。</p>";
        return;
      }
      const hits = state.facilities.filter(
        (f) => String(f.facility_no || "").slice(-10) === raw
      );
      if (hits.length === 0) {
        result.innerHTML = `<p>事業所番号 ${raw} の掲載は見つかりませんでした。まだ掲載されていない事業所は、新規登録のフォームからご入力ください。</p>
          <p><a class="action-btn" href="${form3Url([[FORM3.entries.kind, FORM3.kindNew], [FORM3.entries.number, raw]])}" target="_blank" rel="noopener">新規登録のフォームを開く</a></p>`;
        return;
      }
      const office = hits[0];
      const KIDS_TSUUSHO = ["児童発達支援", "医療型児童発達支援", "放課後等デイサービス", "居宅訪問型児童発達支援", "保育所等訪問支援"];
      const guidanceFor = (types) => {
        const kids = types.filter((t) => KIDS_TSUUSHO.includes(t));
        const rest = types.filter((t) => !KIDS_TSUUSHO.includes(t));
        const notes = [];
        if (kids.length) notes.push(`障害児通所支援（${kids.map(escapeHtml).join("、")}）の登録・更新は、ページ上部の「事業所情報 登録・更新フォーム」からお願いします。`);
        if (rest.length) notes.push(`${rest.map(escapeHtml).join("、")}の登録・更新フォームは準備中です。`);
        return notes.join("");
      };
      const shuroHits = hits.filter((f) => SHURO_TYPES.includes(f.service_type));
      if (shuroHits.length === 0) {
        const otherTypesAll = [...new Set(hits.map((f) => f.service_type))];
        result.innerHTML = `<p><strong>${escapeHtml(office.name)}</strong>（${escapeHtml(office.address || "")}）が掲載されています。このフォームは就労系サービス専用です。${guidanceFor(otherTypesAll)}</p>`;
        return;
      }
      const links = shuroHits
        .map(
          (f) =>
            `<a class="action-btn" href="${form3Url([[FORM3.entries.kind, FORM3.kindExisting], [FORM3.entries.name, f.name], [FORM3.entries.number, raw], [FORM3.entries.type, f.service_type]])}" target="_blank" rel="noopener">${escapeHtml(f.service_type)}の更新フォームを開く</a>`
        )
        .join(" ");
      const otherTypes = [...new Set(hits.filter((f) => !SHURO_TYPES.includes(f.service_type)).map((f) => f.service_type))];
      const otherNote = otherTypes.length
        ? `<p>この事業所の就労系以外のサービスについて：${guidanceFor(otherTypes)}</p>`
        : "";
      result.innerHTML = `<p><strong>${escapeHtml(office.name)}</strong>（${escapeHtml(office.address || "")}）が掲載されています。更新するサービスのフォームを開いてください。基本情報は入力済みです。</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">${links}</div>${otherNote}`;
    });
  }

  // 検索の開始パネル：区を選ぶ／現在地から区を判定する（位置情報は端末内のみで使い、送信・保存しない）／全域から始める
  // 区判定は区ごとの複数アンカーへの最寄りで決める（2026-12-18 複数アンカー方式。
  // 1区1点では北区の有馬温泉→東灘区、箕谷→中央区のような誤判定があった。
  // 区内34地点で検証し全点正解。区境付近は近似のまま）
  const WARD_POINTS = {
    "東灘区": [[34.7205, 135.2620], [34.68, 135.27]],
    "灘区": [[34.7100, 135.2370], [34.705, 135.22]],
    "中央区": [[34.6900, 135.1950], [34.66, 135.21]],
    "兵庫区": [[34.6680, 135.1680]],
    "北区": [[34.7800, 135.1550], [34.797, 135.248], [34.76, 135.19], [34.735, 135.15],
            [34.83, 135.07], [34.87, 135.20], [34.755, 135.13], [34.725, 135.16]],
    "長田区": [[34.6650, 135.1450]],
    "須磨区": [[34.6600, 135.1250], [34.68, 135.09], [34.695, 135.12]],
    "垂水区": [[34.6300, 135.0570], [34.635, 135.085]],
    "西区": [[34.7200, 135.0200], [34.685, 135.06], [34.75, 135.04], [34.76, 134.98], [34.70, 135.01]]
  };
  const nearestWard = (lat, lng) => {
    let best = null, bestD = Infinity;
    Object.entries(WARD_POINTS).forEach(([w, pts]) => {
      pts.forEach((pt) => {
        const d = (pt[0] - lat) ** 2 + (pt[1] - lng) ** 2;
        if (d < bestD) { bestD = d; best = w; }
      });
    });
    return best;
  };
  const startWithWard = (ward) => {
    state.selectedWards.clear();
    if (ward) state.selectedWards.add(ward);
    state.started = true;
    buildFilterChips();
    render();
  };
  document.querySelectorAll("[data-start-ward]").forEach((btn) => {
    btn.addEventListener("click", () => startWithWard(btn.dataset.startWard));
  });
  const startAllBtn = document.getElementById("startAllBtn");
  if (startAllBtn) startAllBtn.addEventListener("click", () => startWithWard(null));
  const startGeoBtn = document.getElementById("startGeoBtn");
  if (startGeoBtn) startGeoBtn.addEventListener("click", () => {
    const note = document.getElementById("startNote");
    if (!navigator.geolocation) {
      if (note) note.textContent = "この端末では位置情報を取得できません。区を選んでください。";
      return;
    }
    if (note) note.textContent = "位置情報を取得しています…";
    navigator.geolocation.getCurrentPosition((pos) => {
      const { latitude, longitude } = pos.coords;
      startWithWard(nearestWard(latitude, longitude));
    }, () => {
      if (note) note.textContent = "位置情報を取得できませんでした。区を選んでください。";
    }, { timeout: 10000 });
  });

  // 詳しい説明モーダル：サービス種類の説明一覧を流し込む
  const aboutSvc = document.getElementById("aboutServiceDesc");
  if (aboutSvc) {
    aboutSvc.innerHTML = Object.entries(SERVICE_DESCRIPTIONS)
      .map(([name, text]) => `<p><strong>${escapeHtml(name)}</strong>：${escapeHtml(text)}</p>`)
      .join("");
  }

  // 開始パネルの地図：タップした地点にいちばん近い区で開始する（wagmapの位置選択への改善版として、
  // 地図かボタンかの併置にし、位置の送信・保存はしない）
  const startMapEl = document.getElementById("startMap");
  if (startMapEl && typeof L !== "undefined") {
    try {
      const sm = L.map("startMap").setView([34.69, 135.19], 11);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors", maxZoom: 18
      }).addTo(sm);
      sm.on("click", (e) => {
        const best = nearestWard(e.latlng.lat, e.latlng.lng);
        if (best) startWithWard(best);
      });
      setTimeout(() => sm.invalidateSize(), 400);
    } catch (e) {
      startMapEl.classList.add("hidden");
    }
  } else if (startMapEl) {
    startMapEl.classList.add("hidden");
  }

  // 大きな地図モーダル（自宅・学校の登録）
  const openPlacesBtn = document.getElementById("openPlacesBtn");
  if (openPlacesBtn) openPlacesBtn.addEventListener("click", openMapModal);
  const mapModalClose = document.getElementById("mapModalClose");
  if (mapModalClose) mapModalClose.addEventListener("click", closeMapModal);
  const mapModal = document.getElementById("mapModal");
  if (mapModal) {
    mapModal.addEventListener("click", (e) => {
      if (e.target === mapModal) closeMapModal();
      const detailBtn = e.target.closest("[data-fav-detail]");
      if (detailBtn) {
        const f = state.facilities.find((x) => x.resource_id === detailBtn.dataset.favDetail);
        if (f) {
          closeMapModal();
          openDetailModal(f);
        }
        return;
      }
      const delBtn = e.target.closest("[data-place-del]");
      if (delBtn) {
        state.myPlaces = state.myPlaces.filter((p) => p.id !== delBtn.dataset.placeDel);
        saveMyPlaces();
        renderMyPlacesList();
        renderBigMap();
        const msg = document.getElementById("placeMsg");
        if (msg) msg.textContent = "削除しました。";
      }
    });
  }
  const placeAddressBtn = document.getElementById("placeAddressBtn");
  if (placeAddressBtn) {
    placeAddressBtn.addEventListener("click", async () => {
      const msg = document.getElementById("placeMsg");
      const kind = document.getElementById("placeKind").value;
      const name =
        document.getElementById("placeName").value.trim() || PLACE_KINDS[kind].label;
      const address = document.getElementById("placeAddress").value.trim();
      if (!address) {
        msg.textContent = "住所を入力してください。";
        return;
      }
      msg.textContent = "場所を探しています…";
      try {
        const hit = await geocodeAddress(address);
        if (!hit) {
          msg.textContent = "その住所では場所が見つかりませんでした。番地まで入れて試してください。";
          return;
        }
        addMyPlace({ kind, name, address: hit.title, lat: hit.lat, lng: hit.lng });
        msg.textContent = `登録しました（${hit.title}）。`;
        renderBigMap();
      } catch (err) {
        msg.textContent = "検索できませんでした。通信状態を確認してください。";
      }
    });
  }
  const placeTapBtn = document.getElementById("placeTapBtn");
  if (placeTapBtn) {
    placeTapBtn.addEventListener("click", () => {
      placeTapMode = !placeTapMode;
      placeTapBtn.textContent = placeTapMode ? "地図を押してください（中止）" : "地図を押して登録";
      document.getElementById("placeMsg").textContent = placeTapMode
        ? "地図の上で、登録したい場所を押してください。"
        : "";
    });
  }

  const openAboutBtn = document.getElementById("openAboutBtn");
  if (openAboutBtn) {
    openAboutBtn.addEventListener("click", () => {
      document.getElementById("aboutModal").classList.remove("hidden");
    });
  }
  document.getElementById("closeAboutBtn").addEventListener("click", () => {
    document.getElementById("aboutModal").classList.add("hidden");
  });
  document.getElementById("aboutModal").addEventListener("click", (e) => {
    if (e.target.id === "aboutModal") {
      e.target.classList.add("hidden");
    }
  });

  document.getElementById("detailModal").addEventListener("click", (e) => {
    if (e.target.id === "detailModal") {
      e.target.classList.add("hidden");
    }
  });

  document.getElementById("kmlFileInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseKmlText(text);
    state.customPlaces = parsed;
    localStorage.setItem(STORAGE_KEYS.customKml, JSON.stringify(state.customPlaces));
    render();
  });

  document.getElementById("clearKmlBtn").addEventListener("click", () => {
    state.customPlaces = [];
    localStorage.removeItem(STORAGE_KEYS.customKml);
    document.getElementById("kmlFileInput").value = "";
    render();
  });
}

const SHURO_TYPES = ["就労継続支援Ａ型", "就労継続支援Ｂ型", "就労移行支援", "就労選択支援", "就労定着支援"];
function acceptanceLabel(f) {
  return SHURO_TYPES.includes(f.service_type) ? "募集状況" : "受け入れ状況";
}
function acceptancePillClass(f) {
  const s = f.acceptance && f.acceptance.status;
  if (s === "可能" || s === "募集中") return "acc-ok";
  if (s === "要相談" || s === "残りわずか") return "acc-consult";
  if (s === "困難" || s === "満席・受付停止中") return "acc-hard";
  return "acc-unknown";
}
function acceptanceStale(f) {
  const a = f.acceptance && f.acceptance.as_of;
  if (!a) return false;
  const m = /^(\d{4})-(\d{2})/.exec(a);
  if (!m) return false;
  const now = new Date();
  return (now.getFullYear() - +m[1]) * 12 + (now.getMonth() + 1 - +m[2]) >= 2;
}
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

init().catch((err) => {
  document.getElementById("resultCountText").textContent = "データの読み込みに失敗しました";
  console.error(err);
});
  // ページトップへ戻るボタン
  // 2026-12-18：常時表示だと内容やボタンに被さるため、スクロール中だけ表示し、
  // スクロールが止まって少し経つと消す（ユーザー指示）。
  const toTopBtn = document.getElementById("toTopBtn");
  if (toTopBtn) {
    let hideTimer = null;
    const onScroll = () => {
      const show = window.scrollY > 300;
      toTopBtn.classList.toggle("show", show);
      if (hideTimer) clearTimeout(hideTimer);
      if (show) {
        hideTimer = setTimeout(() => toTopBtn.classList.remove("show"), 1200);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    toTopBtn.addEventListener("click", () => {
      // 検索のトップ（「支援ナビ」見出しの下、一覧の先頭）へ戻る。
      // 見出しは sticky で常に表示されるため、対象は通常フローにある一覧側の先頭にする。
      const anchor = document.querySelector(".layout-shell");
      const header = document.querySelector(".app-header");
      if (anchor) {
        const headerH = header ? header.offsetHeight : 0;
        const y = anchor.getBoundingClientRect().top + window.scrollY - headerH - 8;
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  }

// ===== セルフプラン（計画づくり）モジュール（2026-12-21） =====
// 設計の順序（外部調査 2026-12-21）：作成支援の前に「計画相談の説明 → 希望か仕方なしかの
// 切り分け → 計画相談へのつなぎ直し」を第一機能にする。国の成果目標は
// 「令和11年度末までに望まないセルフプランをゼロ」。
// 下書きと見直し時期は端末内（localStorage）だけに保存し、外部へ送らない。
const SP_BANK = {"preschool": {"コミュニケーション": {"本人の生活に対する意向": ["おうちの人や先生に自分の気持ちを伝えながら生活したい。", "お友達とお話をしながら楽しく遊んで生活したい。"], "家族等の生活に対する意向": ["自分の気持ちや考えを言葉で伝えられるようになってほしい。", "周囲の人とのやり取りを楽しめるようになってほしい。"], "長期目標": ["自分の気持ちを言葉で伝えられるようになる。"], "短期目標": ["簡単な言葉で自分の要求を伝えられるようになる。"]}, "集団生活": {"本人の生活に対する意向": ["お友達と一緒に遊んだり活動したりしながら生活したい。", "保育所や幼稚園で楽しく過ごしたい。"], "家族等の生活に対する意向": ["集団活動に安心して参加できるようになってほしい。", "お友達と関わりながら過ごせるようになってほしい。"], "長期目標": ["集団活動に参加できるようになる。"], "短期目標": ["順番を待てるようになる。"]}, "身辺自立・生活習慣": {"本人の生活に対する意向": ["自分でできることを増やしながら生活したい。", "身の回りのことを自分でできるようになりたい。"], "家族等の生活に対する意向": ["身の回りのことを自分で行えるようになってほしい。", "基本的な生活習慣を身につけられるようになってほしい。"], "長期目標": ["身の回りのことを自分でできるようになる。"], "短期目標": ["着替えを自分でできるようになる。"]}, "行動面・情緒面": {"本人の生活に対する意向": ["落ち着いて生活したい。", "楽しい気持ちで生活したい。"], "家族等の生活に対する意向": ["気持ちを落ち着けて過ごせるようになってほしい。", "気持ちの切り替えができるようになってほしい。"], "長期目標": ["気持ちをコントロールできるようになる。"], "短期目標": ["気持ちを切り替えられるようになる。"]}, "遊び・社会性": {"本人の生活に対する意向": ["お友達と仲良く遊びながら生活したい。", "いろいろな遊びを楽しみながら生活したい。"], "家族等の生活に対する意向": ["お友達と一緒に遊べるようになってほしい。", "人との関わりを楽しめるようになってほしい。"], "長期目標": ["お友達と一緒に遊べるようになる。"], "短期目標": ["お友達にあいさつできるようになる。"]}, "就学準備": {"本人の生活に対する意向": ["学校で楽しく生活したい。", "先生やお友達と一緒に過ごしたい。"], "家族等の生活に対する意向": ["安心して就学できるようになってほしい。", "学校生活に必要な力を身につけられるようになってほしい。"], "長期目標": ["学校生活に適応できるようになる。"], "短期目標": ["話を聞いて行動できるようになる。"]}}, "school": {"コミュニケーション": {"本人の生活に対する意向": ["お友達や先生と楽しく話しながら生活したい。", "自分の気持ちをうまく伝えながら生活したい。", "学校で困ったことを自分で伝えられるようになりたい。"], "家族等の生活に対する意向": ["自分の気持ちや考えを相手に伝えられるようになってほしい。", "相手の話を理解してやり取りができるようになってほしい。", "学校生活で必要なコミュニケーションがとれるようになってほしい。"], "長期目標": ["自分の気持ちや考えを適切に伝えられるようになる。"], "短期目標": ["困ったことを自分で伝えられるようになる。"]}, "集団生活・対人関係": {"本人の生活に対する意向": ["お友達と仲良く生活したい。", "学校行事や活動に参加しながら生活したい。", "みんなと一緒に楽しく過ごしたい。"], "家族等の生活に対する意向": ["お友達と良好な関係を築けるようになってほしい。", "集団のルールを守って活動できるようになってほしい。", "学校生活を安心して送れるようになってほしい。"], "長期目標": ["集団の中で適切に行動できるようになる。"], "短期目標": ["ルールを守って活動できるようになる。"]}, "学習": {"本人の生活に対する意向": ["勉強を頑張りながら生活したい。", "学校の授業に参加できるようになりたい。", "できることを増やしたい。"], "家族等の生活に対する意向": ["学校の授業に落ち着いて参加できるようになってほしい。", "自信をもって学習に取り組めるようになってほしい。", "学習習慣を身につけられるようになってほしい。"], "長期目標": ["学習に意欲的に取り組めるようになる。"], "短期目標": ["授業に集中して参加できるようになる。"]}, "身辺自立・生活習慣": {"本人の生活に対する意向": ["自分でできることを増やしながら生活したい。", "身の回りのことを自分でしたい。", "規則正しく生活したい。"], "家族等の生活に対する意向": ["身の回りのことを自分で行えるようになってほしい。", "自立した生活に向けて力をつけてほしい。", "生活習慣を整えられるようになってほしい。"], "長期目標": ["身の回りのことを自分でできるようになる。"], "短期目標": ["持ち物の準備や片付けができるようになる。"]}, "行動面・情緒面": {"本人の生活に対する意向": ["落ち着いて学校生活を送りたい。", "楽しい気持ちで毎日過ごしたい。", "イライラしたときも上手に過ごしたい。"], "家族等の生活に対する意向": ["気持ちをコントロールできるようになってほしい。", "困ったときに適切に対応できるようになってほしい。", "安定した気持ちで生活できるようになってほしい。"], "長期目標": ["気持ちをコントロールできるようになる。"], "短期目標": ["気持ちを切り替えられるようになる。"]}, "将来・自立": {"本人の生活に対する意向": ["自分でできることを増やしながら生活したい。", "将来は自信をもって生活したい。", "いろいろなことに挑戦したい。"], "家族等の生活に対する意向": ["将来に向けて自立する力を身につけてほしい。", "社会の中で安心して生活できるようになってほしい。", "自分らしく生活できるようになってほしい。"], "長期目標": ["自立した生活ができるようになる。"], "短期目標": ["自分でできることを増やせるようになる。"]}}};
const SP_KEY = "shien_navi_selfplan_v1";
const SP_FIELDS = [
  { key: "selfWish", label: "本人の生活に対する意向" },
  { key: "familyWish", label: "家族等の生活に対する意向" },
  { key: "longGoal", label: "長期目標（おおむね1年後）" },
  { key: "shortGoal", label: "短期目標（おおむね3か月から半年）" }
];
const SP_BANK_FIELD = {
  selfWish: "本人の生活に対する意向",
  familyWish: "家族等の生活に対する意向",
  longGoal: "長期目標",
  shortGoal: "短期目標"
};
const SP_BASICS_DEFAULT = { name: "", guardian: "", guardianRel: "", author: "", authorRel: "", address: "", phone: "", fax: "", phoneFax: "", birth: "", sex: "", handbook: "", disease: "", kubun: "", kubunPeriod: "", careKubun: "", medical: "", medDisease: "", medOrg: "", medPhone: "", medDoctor: "", medFreq: "", family: "", lifeNow: "", createdDate: "" };
const SP_AMOUNT_PATTERNS = ["週1回", "週2回", "週3回", "週4回", "週5回", "月1回", "月2回", "月4回", "月6回", "月8回", "月10回", "月12回", "月20回", "平日のみ", "土曜のみ"];
const SP_CONTENT_WORDS = ["個別療育", "集団活動", "学習支援", "運動・遊び", "音楽", "言語支援", "送迎あり", "食事提供", "おやつ", "宿題支援", "創作活動", "外出活動", "生活習慣の練習", "気持ちの切り替えの練習"];
function spTypeOptions() {
  return [...new Set((state.facilities || []).map((f) => f.service_type).filter(Boolean))].sort();
}
function spNeedOptions() {
  const d = spLoad();
  const bank = SP_BANK[d.ageGroup] || {};
  const out = [];
  Object.values(bank).forEach((dom) => { (dom["本人の生活に対する意向"] || []).forEach((s) => { if (!out.includes(s)) out.push(s); }); });
  return out.slice(0, 9);
}
let spDraft = null;
function spLoad() {
  if (!spDraft) {
    try { spDraft = JSON.parse(localStorage.getItem(SP_KEY) || "null"); } catch (e) { spDraft = null; }
  }
  if (!spDraft) spDraft = { ageGroup: "", fields: { selfWish: "", familyWish: "", longGoal: "", shortGoal: "" }, basics: {}, services: [], currentServices: [], monitorMonth: "" };
  spDraft.basics = Object.assign({}, SP_BASICS_DEFAULT, spDraft.basics || {});
  // 旧形式からの移行：電話・FAXの一括欄→分離、医療の状況の一括欄→様式の5項目（行順）
  if (spDraft.basics.phoneFax && !spDraft.basics.phone) { spDraft.basics.phone = spDraft.basics.phoneFax; }
  if (spDraft.basics.medical && !spDraft.basics.medDisease && !spDraft.basics.medOrg && !spDraft.basics.medFreq) {
    const lines = spDraft.basics.medical.split("\n").map((s) => s.trim()).filter(Boolean);
    const keys = ["medDisease", "medOrg", "medPhone", "medDoctor", "medFreq"];
    lines.forEach((line, idx) => {
      if (idx < 4) spDraft.basics[keys[idx]] = line;
      else spDraft.basics.medFreq = spDraft.basics.medFreq ? spDraft.basics.medFreq + "\n" + line : line;
    });
  }
  if (!Array.isArray(spDraft.services)) spDraft.services = [];
  if (!Array.isArray(spDraft.currentServices)) spDraft.currentServices = [];
  spDraft.services.forEach((s) => { if (s.need == null) s.need = ""; if (s.note == null) s.note = ""; });
  return spDraft;
}
function spSave() { try { localStorage.setItem(SP_KEY, JSON.stringify(spDraft)); } catch (e) {} spRefreshNote(); }
function spEsc(s) { return (typeof escapeHtml === "function") ? escapeHtml(s == null ? "" : String(s)) : String(s == null ? "" : s).replace(/[&<>"]/g, ""); }
function spRefreshNote() {
  const el = document.getElementById("selfPlanNote");
  if (!el) return;
  const d = spLoad();
  const parts = [];
  if (d.fields && (d.fields.selfWish || d.fields.longGoal || d.services.length)) parts.push("下書きを保存しています（この端末の中だけ）。");
  if (d.monitorMonth) parts.push("見直しの目安：受給者証の更新は" + d.monitorMonth + "月です。近づいたら計画を見直しましょう。");
  el.textContent = parts.join(" ");
}
function openSelfPlan() {
  spLoad();
  document.getElementById("selfPlanModal").classList.remove("hidden");
  spRenderTop();
}
function closeSelfPlan() { document.getElementById("selfPlanModal").classList.add("hidden"); }
function spGoSoudanSearch() {
  closeSelfPlan();
  state.selectedWards.clear();
  state.selectedServices.clear();
  state.selectedServices.add("計画相談支援");
  state.selectedServices.add("障害児相談支援");
  state.keyword = "";
  const ki = document.getElementById("keywordInput"); if (ki) ki.value = "";
  state.started = true;
  buildFilterChips();
  render();
  const v = document.getElementById("cardsView"); if (v) v.scrollIntoView({ behavior: "smooth" });
}
function spRenderTop() {
  const body = document.getElementById("selfPlanBody");
  const d = spLoad();
  body.innerHTML = `
    <section class="sp-block">
      <h3>計画相談支援とは</h3>
      <p>障害福祉サービスやお子さんのサービスを使うには、サービス等利用計画が要ります。作り方は2つあります。</p>
      <ul class="sp-list">
        <li><strong>計画相談</strong>：相談支援事業所の専門員（相談支援専門員）が、本人・家族の話を聞いて計画を作ります。費用はかかりません。困ったときの相談相手にもなります。</li>
        <li><strong>セルフプラン</strong>：本人や家族が自分で計画を作ります。自分で決めたい人に向いています。</li>
      </ul>
      <p>セルフプランで始めても、あとから計画相談に切り替えることができます。まず、どちらが合うか選んでください。</p>
    </section>
    <div class="sp-choices">
      <button type="button" class="btn-primary sp-choice" id="spGoSoudan">計画相談を使いたい（相談支援事業所を探す）</button>
      <button type="button" class="btn-secondary sp-choice" id="spGoBuild">自分で作りたい（セルフプランの下書きを作る）</button>
      <button type="button" class="btn-secondary sp-choice" id="spGoWindow">相談できる窓口を知りたい</button>
    </div>
    <section class="sp-block">
      <h3>見直しの目安</h3>
      <p>計画は、受給者証の更新のときに見直します。使っている事業所の個別支援計画は、6か月ごとの見直しがあります。</p>
      <label class="sp-label">受給者証の更新月
        <select id="spMonitorMonth" class="sp-select">
          <option value="">選ばない</option>
          ${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${String(d.monitorMonth) === String(i + 1) ? "selected" : ""}>${i + 1}月</option>`).join("")}
        </select>
      </label>
      <p class="meta-muted">更新月はこの端末の中だけに保存します。</p>
    </section>`;
  document.getElementById("spGoSoudan").addEventListener("click", spGoSoudanSearch);
  document.getElementById("spGoBuild").addEventListener("click", spRenderBuild);
  document.getElementById("spGoWindow").addEventListener("click", spRenderWindows);
  document.getElementById("spMonitorMonth").addEventListener("change", (e) => { spDraft.monitorMonth = e.target.value; spSave(); });
}
function spRenderWindows() {
  const body = document.getElementById("selfPlanBody");
  body.innerHTML = `
    <section class="sp-block">
      <h3>相談できる窓口</h3>
      <p>セルフプランの人でも、相談はできます。困ったときは、ひとりで抱えずに相談してください。</p>
      <ul class="sp-list">
        <li><strong>障害者相談支援センター</strong>：神戸市の各区にある相談の窓口です。計画のことも相談できます。</li>
        <li><strong>区役所の障害福祉の窓口</strong>：受給者証や手続きの相談ができます。</li>
        <li><strong>相談支援事業所</strong>：計画相談への切り替えも相談できます。</li>
      </ul>
      <div class="sp-choices">
        <button type="button" class="btn-primary sp-choice" id="spWinSoudan">相談支援事業所を探す</button>
        <button type="button" class="btn-secondary sp-choice" id="spWinBack">もどる</button>
      </div>
      <p class="meta-muted">窓口の電話番号は、このナビの「相談・支援計画作成」と「公的機関・窓口」のカードに載っています。</p>
    </section>`;
  document.getElementById("spWinSoudan").addEventListener("click", spGoSoudanSearch);
  document.getElementById("spWinBack").addEventListener("click", spRenderTop);
}
function spRenderBuild() {
  const body = document.getElementById("selfPlanBody");
  const d = spLoad();
  const groups = [["preschool", "未就学（就学前）"], ["school", "就学中（小・中・高）"], ["adult", "18歳以上"]];
  body.innerHTML = `
    <section class="sp-block">
      <h3>セルフプランの下書き</h3>
      <p>神戸市の様式（計画様式4）の「2．今後の計画」に沿って作ります。文の例から選んで入れることも、自分で書くこともできます。下書きはこの端末の中だけに保存します。</p>
      <div class="sp-choices">
        ${groups.map(([k, label]) => `<button type="button" class="btn-secondary sp-choice sp-age" data-age="${k}">${label}</button>`).join("")}
      </div>
      <div id="spBuildMain"></div>
      <div class="sp-choices">
        <button type="button" class="btn-secondary sp-choice" id="spBuildBack">もどる</button>
      </div>
    </section>`;
  document.getElementById("spBuildBack").addEventListener("click", spRenderTop);
  body.querySelectorAll(".sp-age").forEach((b) => b.addEventListener("click", () => { spDraft.ageGroup = b.dataset.age; spSave(); spRenderBuildMain(); }));
  if (d.ageGroup) spRenderBuildMain();
}
function spRenderBuildMain() {
  const main = document.getElementById("spBuildMain");
  if (!main) return;
  const d = spLoad();
  const bank = SP_BANK[d.ageGroup] || null;
  let html = "";
  if (bank) {
    html += `<p class="meta-muted">分野を押すと、文の例が出ます。例は「入れる」を押すと下の欄に入ります。あとから直せます。</p><div class="chip-wrap">`;
    Object.keys(bank).forEach((dom) => { html += `<button type="button" class="filter-chip sp-domain" data-domain="${spEsc(dom)}">${spEsc(dom)}</button>`; });
    html += `</div><div id="spExamples"></div>`;
  } else {
    html += `<p class="meta-muted">18歳以上の文の例は、まだ用意できていません。神戸市の記入例を見ながら、下の欄に書いてください。</p>`;
  }
  SP_FIELDS.forEach((f) => {
    html += `<label class="sp-label">${f.label}<textarea id="spField_${f.key}" class="sp-text" rows="3">${spEsc(d.fields[f.key] || "")}</textarea></label>`;
  });
  html += `<div class="sp-choices"><button type="button" class="btn-primary sp-choice" id="spToServices">次へ（使いたいサービス）</button></div>`;
  main.innerHTML = html;
  SP_FIELDS.forEach((f) => {
    document.getElementById("spField_" + f.key).addEventListener("change", (e) => { spDraft.fields[f.key] = e.target.value; spSave(); });
  });
  if (bank) {
    main.querySelectorAll(".sp-domain").forEach((b) => b.addEventListener("click", () => spRenderExamples(b.dataset.domain)));
  }
  document.getElementById("spToServices").addEventListener("click", spRenderServices);
}
function spRenderExamples(domain) {
  const box = document.getElementById("spExamples");
  if (!box) return;
  const d = spLoad();
  const bank = SP_BANK[d.ageGroup] || {};
  const entry = bank[domain] || {};
  let html = `<div class="sp-examples"><h4>${spEsc(domain)}</h4>`;
  SP_FIELDS.forEach((f) => {
    const sentences = entry[SP_BANK_FIELD[f.key]] || [];
    if (!sentences.length) return;
    html += `<p class="sp-ex-label">${f.label}</p>`;
    sentences.forEach((s) => {
      html += `<div class="sp-ex-row"><span>${spEsc(s)}</span><button type="button" class="btn-secondary sp-ex-add" data-field="${f.key}" data-text="${spEsc(s)}">入れる</button></div>`;
    });
  });
  html += `</div>`;
  box.innerHTML = html;
  box.querySelectorAll(".sp-ex-add").forEach((b) => b.addEventListener("click", () => {
    const ta = document.getElementById("spField_" + b.dataset.field);
    if (!ta) return;
    ta.value = ta.value ? ta.value + "\n" + b.dataset.text : b.dataset.text;
    spDraft.fields[b.dataset.field] = ta.value; spSave();
  }));
}
function spRenderServices() {
  const body = document.getElementById("selfPlanBody");
  const d = spLoad();
  const wards = [...new Set((state.facilities || []).map((f) => f.ward).filter(Boolean))].sort();
  const types = [...new Set((state.facilities || []).map((f) => f.service_type).filter(Boolean))].sort();
  body.innerHTML = `
    <section class="sp-block">
      <h3>使いたいサービス</h3>
      <p>計画に入れたい事業所を、このナビの収載から探して追加できます。名前が分からなくても、区とサービスの種類で絞れます。支給量（頻度・時間）は、決まっている範囲で書いてください。</p>
      <div class="sp-search-row">
        <select id="spWardSelect" class="sp-select" aria-label="区"><option value="">区（すべて）</option>${wards.map((w) => `<option value="${spEsc(w)}">${spEsc(w)}</option>`).join("")}</select>
        <select id="spTypeSelect" class="sp-select" aria-label="サービスの種類"><option value="">種類（すべて）</option>${types.map((t) => `<option value="${spEsc(t)}">${spEsc(t)}</option>`).join("")}</select>
      </div>
      <div class="sp-search-row">
        <input id="spSearchInput" type="search" class="sp-search" placeholder="事業所名（分かる場合）" />
        <button type="button" class="btn-secondary" id="spSearchBtn">探す</button>
      </div>
      <div id="spSearchResults"></div>
      <h4>計画に入れる事業所</h4>
      <p><button type="button" class="btn-secondary" id="spFreeAdd">事業所を決めずに、選んで書く（空の行を追加）</button></p>
      <div id="spServiceList"></div>
      <div class="sp-choices">
        <button type="button" class="btn-secondary sp-choice" id="spSvcBack">もどる</button>
        <button type="button" class="btn-primary sp-choice" id="spToDraft">次へ（現在の状況）</button>
      </div>
    </section>`;
  document.getElementById("spSvcBack").addEventListener("click", spRenderBuild);
  document.getElementById("spToDraft").addEventListener("click", spRenderBasics);
  document.getElementById("spSearchBtn").addEventListener("click", spDoSearch);
  document.getElementById("spFreeAdd").addEventListener("click", () => {
    spDraft.services.push({ name: "", type: "", content: "", amount: "", need: "", note: "", hoursText: "", hasHours: false, phone: "", capacity: "", fromList: false });
    spSave(); spRenderServiceList();
  });
  spRenderServiceList();
}
function spDoSearch() {
  const q = (document.getElementById("spSearchInput").value || "").trim();
  const ward = document.getElementById("spWardSelect").value;
  const type = document.getElementById("spTypeSelect").value;
  const box = document.getElementById("spSearchResults");
  if (!q && !ward && !type) { box.innerHTML = `<p class="meta-muted">区か種類を選ぶか、名前を入れてください。</p>`; return; }
  const all = (state.facilities || []).filter((f) =>
    (!q || (f.name || "").includes(q)) && (!ward || f.ward === ward) && (!type || f.service_type === type));
  const hits = all.slice(0, 50);
  if (!hits.length) { box.innerHTML = `<p class="meta-muted">見つかりませんでした。条件をゆるめてみてください。</p>`; return; }
  box.innerHTML = `<p class="meta-muted">${all.length}件${all.length > hits.length ? "のうち先頭" + hits.length + "件" : ""}。開所時間と内容は、追加するときに詳細を取り込んで表示します。</p>` +
    hits.map((f) => `<div class="sp-ex-row"><span>${spEsc(f.name)}（${spEsc(f.service_type || "")}・${spEsc(f.ward || "")}${f.capacity ? "・定員" + spEsc(f.capacity) : ""}）</span><button type="button" class="btn-secondary sp-hit-add" data-id="${spEsc(f.resource_id)}">追加</button></div>`).join("");
  box.querySelectorAll(".sp-hit-add").forEach((b) => b.addEventListener("click", async () => {
    let f = (state.facilities || []).find((x) => x.resource_id === b.dataset.id);
    if (!f) return;
    // 索引レコードには開所時間が無い。詳細を取り込んでから拾う
    // （取り込まないと「未収載」と誤表示する。2026-12-21シミュレーションで判明）。
    if (typeof ensureDetailFor_ === "function") f = await ensureDetailFor_(f);
    const featureTags = (f.tags || []).filter((t) => t !== f.service_type);
    const h = f.hours || {};
    const hoursText = [["平日", h.weekday], ["土曜", h.saturday], ["日曜", h.sunday], ["祝日", h.holiday]]
      .filter(([, v]) => v).map(([k, v]) => k + " " + v).join("／") || h.text || "";
    spDraft.services.push({ name: f.name, type: f.service_type || "", content: featureTags.join("・"), amount: "", need: "", note: "", hoursText: hoursText, hasHours: !!hoursText, phone: f.phone || "", capacity: f.capacity || "", fromList: true });
    spSave(); spRenderServiceList();
  }));
}
function spRenderServiceList() {
  const box = document.getElementById("spServiceList");
  if (!box) return;
  const d = spLoad();
  if (!d.services.length) { box.innerHTML = `<p class="meta-muted">まだ追加されていません。</p>`; return; }
  box.innerHTML = d.services.map((s, i) => `
    <div class="sp-svc-row">
      ${s.fromList ? `<p><strong>${spEsc(s.name)}</strong>（${spEsc(s.type)}）${s.capacity ? "・定員" + spEsc(s.capacity) : ""}</p>
      <p class="meta-muted">${s.hasHours ? "開所時間（ナビ収載）：" + spEsc(s.hoursText) : "開所時間はナビに未収載です。支給量は事業所に確認して書いてください。"}</p>
      <p class="meta-muted">電話で確認：空きがあるか／送迎の範囲（自宅・学校が入るか）／1日の人数と過ごし方${s.phone ? "（" + spEsc(s.phone) + "）" : ""}</p>`
      : `<label class="sp-label">事業所名（未定なら空欄でよい）<input type="text" class="sp-input" data-i="${i}" data-k="name" value="${spEsc(s.name)}" /></label>
      <label class="sp-label">種類（押すと入ります）
        <span class="chip-wrap sp-pick" data-i="${i}" data-k="type" data-mode="single">${spTypeOptions().map((t) => `<button type="button" class="filter-chip sp-pick-chip" data-v="${spEsc(t)}">${spEsc(t)}</button>`).join("")}</span>
        <input type="text" class="sp-input" data-i="${i}" data-k="type" value="${spEsc(s.type)}" /></label>`}
      <label class="sp-label">本人の希望・ニーズ（押すと入ります）
        <span class="chip-wrap sp-pick" data-i="${i}" data-k="need" data-mode="single">${spNeedOptions().map((t) => `<button type="button" class="filter-chip sp-pick-chip" data-v="${spEsc(t)}">${spEsc(t)}</button>`).join("")}</span>
        <input type="text" class="sp-input" data-i="${i}" data-k="need" value="${spEsc(s.need)}" /></label>
      <label class="sp-label">内容（押すと入ります。複数選べます）
        <span class="chip-wrap sp-pick" data-i="${i}" data-k="content" data-mode="multi">${SP_CONTENT_WORDS.map((t) => `<button type="button" class="filter-chip sp-pick-chip" data-v="${spEsc(t)}">${spEsc(t)}</button>`).join("")}</span>
        <input type="text" class="sp-input" data-i="${i}" data-k="content" value="${spEsc(s.content)}" /></label>
      <label class="sp-label">支給量（頻度・時間）（押すと入ります）
        <span class="chip-wrap sp-pick" data-i="${i}" data-k="amount" data-mode="single">${SP_AMOUNT_PATTERNS.map((t) => `<button type="button" class="filter-chip sp-pick-chip" data-v="${spEsc(t)}">${spEsc(t)}</button>`).join("")}</span>
        <input type="text" class="sp-input" data-i="${i}" data-k="amount" value="${spEsc(s.amount)}" /></label>
      <label class="sp-label">備考<input type="text" class="sp-input" data-i="${i}" data-k="note" value="${spEsc(s.note)}" /></label>
      <button type="button" class="btn-secondary sp-svc-del" data-i="${i}">外す</button>
    </div>`).join("");
  box.querySelectorAll(".sp-input").forEach((inp) => inp.addEventListener("change", (e) => {
    spDraft.services[Number(e.target.dataset.i)][e.target.dataset.k] = e.target.value; spSave();
  }));
  box.querySelectorAll(".sp-pick").forEach((pick) => {
    const i = Number(pick.dataset.i), k = pick.dataset.k, mode = pick.dataset.mode;
    pick.querySelectorAll(".sp-pick-chip").forEach((chip) => chip.addEventListener("click", () => {
      const v = chip.dataset.v;
      const cur = spDraft.services[i][k] || "";
      let next;
      if (mode === "multi") {
        const parts = cur ? cur.split("・") : [];
        next = parts.includes(v) ? parts.filter((p) => p !== v).join("・") : [...parts, v].join("・");
      } else { next = (cur === v) ? "" : v; }
      spDraft.services[i][k] = next; spSave();
      const inp = box.querySelector(`.sp-input[data-i="${i}"][data-k="${k}"]`);
      if (inp) inp.value = next;
    }));
  });
  box.querySelectorAll(".sp-svc-del").forEach((b) => b.addEventListener("click", () => {
    spDraft.services.splice(Number(b.dataset.i), 1); spSave(); spRenderServiceList();
  }));
}
const SP_REL_OPTIONS = ["父", "母", "祖父", "祖母", "兄", "姉", "弟", "妹", "配偶者", "子", "本人", "親族", "その他"];
const SP_BASIC_FIELDS = [
  { key: "name", label: "氏名（児童氏名）" },
  { key: "guardian", label: "保護者氏名（児童の場合）" },
  { key: "guardianRel", label: "保護者の続柄", options: SP_REL_OPTIONS },
  { key: "author", label: "セルフプラン作成者" },
  { key: "authorRel", label: "作成者の続柄", options: SP_REL_OPTIONS },
  { key: "address", label: "住所" },
  { key: "phone", label: "電話番号" },
  { key: "fax", label: "FAX番号" },
  { key: "birth", label: "生年月日" },
  { key: "sex", label: "性別", options: ["男", "女"] },
  { key: "handbook", label: "手帳の状況", options: ["身体障害者手帳", "療育手帳", "精神障害者保健福祉手帳", "手帳なし"] },
  { key: "disease", label: "障害又は疾患名" },
  { key: "kubun", label: "障害支援区分・障害程度区分", options: ["区分1", "区分2", "区分3", "区分4", "区分5", "区分6", "非該当"] },
  { key: "kubunPeriod", label: "認定有効期間" },
  { key: "careKubun", label: "介護保険の区分", options: ["要支援1", "要支援2", "要介護1", "要介護2", "要介護3", "要介護4", "要介護5", "非該当"] },
  { key: "createdDate", label: "作成日", type: "date" }
];
const SP_MEDICAL_FIELDS = [
  { key: "medDisease", label: "症病名" },
  { key: "medOrg", label: "医療機関名" },
  { key: "medPhone", label: "医療機関電話番号" },
  { key: "medDoctor", label: "主治医" },
  { key: "medFreq", label: "通院頻度・服薬状況等" }
];
function spSelectHtml(cls, dataAttrs, options, cur) {
  const all = cur && !options.includes(cur) ? [cur, ...options] : options;
  return `<select class="${cls}" ${dataAttrs}><option value=""></option>${all.map((o) => `<option value="${spEsc(o)}" ${o === cur ? "selected" : ""}>${spEsc(o)}</option>`).join("")}</select>`;
}
const SP_BASIC_AREAS = [
  { key: "family", label: "家族の状況" },
  { key: "lifeNow", label: "現在の生活状況等" }
];
function spRenderBasics() {
  const body = document.getElementById("selfPlanBody");
  const d = spLoad();
  body.innerHTML = `
    <section class="sp-block">
      <h3>現在の状況（様式の「1．現在の状況」）</h3>
      <p>神戸市の様式の項目どおりに入力します。名前・住所なども、この端末の中だけに保存し、送信はしません。</p>
      ${SP_BASIC_FIELDS.map((f) => f.options
        ? `<label class="sp-label">${f.label}${spSelectHtml("sp-input sp-basic", `data-k="${f.key}"`, f.options, d.basics[f.key])}</label>`
        : `<label class="sp-label">${f.label}<input type="${f.type || "text"}" class="sp-input sp-basic" data-k="${f.key}" value="${spEsc(d.basics[f.key])}" /></label>`).join("")}
      <h4>医療の状況</h4>
      ${SP_MEDICAL_FIELDS.map((f) => `<label class="sp-label">${f.label}<input type="text" class="sp-input sp-basic" data-k="${f.key}" value="${spEsc(d.basics[f.key])}" /></label>`).join("")}
      <h4>利用中のサービス</h4>
      <div id="spCurrentList"></div>
      <button type="button" class="btn-secondary" id="spCurrentAdd">利用中のサービスを追加</button>
      ${SP_BASIC_AREAS.map((f) => `<label class="sp-label">${f.label}<textarea class="sp-text sp-basic" data-k="${f.key}" rows="3">${spEsc(d.basics[f.key])}</textarea></label>`).join("")}
      <div class="sp-choices">
        <button type="button" class="btn-secondary sp-choice" id="spBasicsBack">もどる</button>
        <button type="button" class="btn-primary sp-choice" id="spBasicsToDraft">下書きを見る（市の様式）</button>
      </div>
    </section>`;
  body.querySelectorAll(".sp-basic").forEach((el) => el.addEventListener("change", (e) => { spDraft.basics[e.target.dataset.k] = e.target.value; spSave(); }));
  document.getElementById("spCurrentAdd").addEventListener("click", () => { spDraft.currentServices.push({ type: "", content: "", amount: "" }); spSave(); spRenderCurrentList(); });
  document.getElementById("spBasicsBack").addEventListener("click", spRenderServices);
  document.getElementById("spBasicsToDraft").addEventListener("click", spRenderDraft);
  spRenderCurrentList();
}
function spRenderCurrentList() {
  const box = document.getElementById("spCurrentList");
  if (!box) return;
  const d = spLoad();
  while (d.currentServices.length < 2) d.currentServices.push({ type: "", content: "", amount: "" });
  const typeOpts = spTypeOptions();
  const selOpts = (opts, cur) => {
    const all = cur && !opts.includes(cur) ? [cur, ...opts] : opts;
    return `<option value=""></option>` + all.map((o) => `<option value="${spEsc(o)}" ${o === cur ? "selected" : ""}>${spEsc(o)}</option>`).join("");
  };
  box.innerHTML = d.currentServices.map((s, i) => `
    <div class="sp-svc-row">
      <div class="sp-cur-grid">
        <label class="sp-label">種類<select class="sp-input sp-cur" data-i="${i}" data-k="type">${selOpts(typeOpts, s.type)}</select></label>
        <label class="sp-label">内容<input type="text" class="sp-input sp-cur" data-i="${i}" data-k="content" value="${spEsc(s.content)}" /></label>
        <label class="sp-label">支給量<select class="sp-input sp-cur" data-i="${i}" data-k="amount">${selOpts(SP_AMOUNT_PATTERNS, s.amount)}</select></label>
        <button type="button" class="btn-secondary sp-cur-del" data-i="${i}">外す</button>
      </div>
      <span class="chip-wrap sp-pick-cur" data-i="${i}">${SP_CONTENT_WORDS.map((t) => `<button type="button" class="filter-chip sp-pick-chip" data-v="${spEsc(t)}">${spEsc(t)}</button>`).join("")}</span>
    </div>`).join("");
  box.querySelectorAll(".sp-pick-cur").forEach((pick) => {
    const i = Number(pick.dataset.i);
    pick.querySelectorAll(".sp-pick-chip").forEach((chip) => chip.addEventListener("click", () => {
      const v = chip.dataset.v;
      const cur = spDraft.currentServices[i].content || "";
      const parts = cur ? cur.split("・") : [];
      const next = parts.includes(v) ? parts.filter((p) => p !== v).join("・") : [...parts, v].join("・");
      spDraft.currentServices[i].content = next; spSave();
      const inp = box.querySelector(`.sp-cur[data-i="${i}"][data-k="content"]`);
      if (inp) inp.value = next;
    }));
  });
  box.querySelectorAll(".sp-cur").forEach((inp) => inp.addEventListener("change", (e) => { spDraft.currentServices[Number(e.target.dataset.i)][e.target.dataset.k] = e.target.value; spSave(); }));
  box.querySelectorAll(".sp-cur-del").forEach((b) => b.addEventListener("click", () => { spDraft.currentServices.splice(Number(b.dataset.i), 1); spSave(); spRenderCurrentList(); }));
}
function spRenderDraft() {
  const body = document.getElementById("selfPlanBody");
  const d = spLoad();
  body.innerHTML = `
    <section class="sp-block">
      <h3>下書き（神戸市の様式）</h3>
      <div class="sp-draft" id="spDraftView">${spDraftHtml(d)}</div>
      <div class="sp-choices">
        <button type="button" class="btn-secondary sp-choice" id="spDraftBack">もどる</button>
        <button type="button" class="btn-secondary sp-choice" id="spCopy">テキストでコピー</button>
        <button type="button" class="btn-primary sp-choice" id="spPrint">印刷する</button>
      </div>
      <p class="meta-muted">市の様式の形で印刷できます。提出前に、区役所の窓口で様式が最新のものか確認してください。<a href="https://www.city.kobe.lg.jp/a95295/kenko/handicap/sougoushienhou/keikakusoudansien.html" target="_blank" rel="noopener">神戸市「計画相談支援」のページ（様式例・記入例）</a>。この下書きは端末の中だけにあり、送信はされません。</p>
      <h4>提出のしかた</h4>
      <ol class="sp-list">
        <li>この下書きを印刷します。</li>
        <li>「障害児相談支援事業者依頼（変更）届出書／セルフプラン届出書」（様式第3号）に、「セルフプランを作成します」へのチェックと、作成者名を書きます。届出書は区役所の窓口でもらえます。記入のときは受給者証を用意してください。</li>
        <li>下書きと届出書を一緒に、お住まいの区の区役所（保健福祉課の障害担当）へ出します。</li>
      </ol>
    </section>`;
  document.getElementById("spDraftBack").addEventListener("click", spRenderBasics);
  document.getElementById("spCopy").addEventListener("click", () => {
    const text = document.getElementById("spDraftView").innerText;
    if (navigator.clipboard) navigator.clipboard.writeText(text);
  });
  document.getElementById("spPrint").addEventListener("click", () => {
    const area = document.getElementById("spPrintArea");
    area.innerHTML = spDraftHtml(d);
    document.body.classList.add("sp-printing");
    window.print();
    setTimeout(() => document.body.classList.remove("sp-printing"), 500);
  });
}
function spPickMark(text, picked) {
  return text === picked ? `<span class="sp-picked">${spEsc(text)}</span>` : spEsc(text);
}
function spFormDate(iso) {
  if (!iso) return "　　　年　　月　　日";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return spEsc(iso);
  const reiwa = Number(m[1]) - 2018;
  return `令和 ${reiwa} 年 ${Number(m[2])} 月 ${Number(m[3])} 日`;
}
function spDraftHtml(d) {
  const b = d.basics || {};
  const br = (s) => spEsc(s || "").replace(/\n/g, "<br>");
  const hbTypes = ["身体障害者手帳", "療育手帳", "精神障害者保健福祉手帳", "手帳なし"];
  const hbHit = hbTypes.find((t) => (b.handbook || "").includes(t)) || ((b.handbook || "").includes("未取得") ? "手帳なし" : "");
  const hbExtra = hbHit && b.handbook !== hbHit ? `（${spEsc(b.handbook)}）` : "";
  const kubunNum = (b.kubun || "").replace("区分", "");
  const kubunOpts = ["非該当", "1", "2", "3", "4", "5", "6"].map((n) => spPickMark(n, (b.kubun || "") === "非該当" ? "非該当" : kubunNum)).join("　");
  let careLine = "（区分）　要支援　1　2　　要介護　1　2　3　4　5";
  const cm = (b.careKubun || "").match(/^(要支援|要介護)(\d)$/);
  if (cm) {
    careLine = `（区分）　${spPickMark("要支援", cm[1])}　${spPickMark("1", cm[1] === "要支援" ? cm[2] : "")}　${spPickMark("2", cm[1] === "要支援" ? cm[2] : "")}　　${spPickMark("要介護", cm[1])}　${["1", "2", "3", "4", "5"].map((n) => spPickMark(n, cm[1] === "要介護" ? cm[2] : "")).join("　")}`;
  } else if ((b.careKubun || "") === "非該当") {
    careLine = "（区分）　" + spPickMark("非該当", "非該当");
  }
  const curFilled = (d.currentServices || []).filter((s) => s.type || s.content || s.amount);
  const medRows = [["症病名", b.medDisease], ["医療機関名", b.medOrg], ["医療機関<br>電話番号", b.medPhone], ["主治医", b.medDoctor], ["通院頻度・<br>服薬状況等", b.medFreq]];
  const dataRows = Math.max(curFilled.length, medRows.length - 1, 1);
  const span = dataRows + 1;
  let combined = `<tr><th rowspan="${span}" class="sp-vlabel">利用中のサービス</th><th>種類</th><th>内容</th><th>支給量<br>（頻度・時間）</th><th rowspan="${span}" class="sp-vlabel">医療の状況</th><th>${medRows[0][0]}</th><td>${br(medRows[0][1])}</td></tr>`;
  for (let i = 0; i < dataRows; i++) {
    const s = curFilled[i] || { type: "", content: "", amount: "" };
    combined += `<tr><td>${spEsc(s.type)}</td><td>${spEsc(s.content)}</td><td>${spEsc(s.amount)}</td>`;
    const mi = i + 1;
    if (mi < medRows.length) combined += `<th>${medRows[mi][0]}</th><td>${br(medRows[mi][1])}</td>`; else combined += "<th></th><td></td>";
    combined += "</tr>";
  }
  const planRows = [];
  const planCount = Math.max(4, d.services.length);
  for (let i = 0; i < planCount; i++) {
    const s = d.services[i];
    if (s) {
      const noteParts = [];
      if (s.name) noteParts.push("事業所：" + s.name);
      if (s.note) noteParts.push(s.note);
      planRows.push(`<tr class="sp-plan-row"><th>${i + 1}</th><td>${br(s.need)}</td><td>${spEsc(s.type)}</td><td>${br(s.content)}</td><td>${spEsc(s.amount)}</td><td>${br(noteParts.join("\n"))}</td></tr>`);
    } else {
      planRows.push(`<tr class="sp-plan-row"><th>${i + 1}</th><td></td><td></td><td></td><td></td><td></td></tr>`);
    }
  }
  return `
  <div class="sp-form">
  <p class="sp-form-code">（計画様式4）</p>
  <div class="sp-form-head"><h4 class="sp-form-title">セルフプラン</h4><p class="sp-form-date">作成日　${spFormDate(b.createdDate)}</p></div>
  <table class="sp-table sp-head">
    <colgroup><col style="width:9.5%"><col style="width:21.2%"><col style="width:12.5%"><col style="width:15.9%"><col style="width:7.2%"><col style="width:9.4%"><col style="width:17.1%"><col style="width:7.2%"></colgroup>
    <tr><th>氏名<br>（児童氏名）</th><td>${spEsc(b.name)}</td><th>保護者氏名<br>（児童の場合）</th><td>${spEsc(b.guardian)}</td><th class="sp-rel">続柄<br>${spEsc(b.guardianRel)}</th><th>セルフプラン<br>作成者</th><td>${spEsc(b.author)}</td><th class="sp-rel">続柄<br>${spEsc(b.authorRel)}</th></tr>
  </table>
  <table class="sp-table sp-join">
    <colgroup><col style="width:9.5%"><col style="width:57.3%"><col style="width:9.4%"><col style="width:23.8%"></colgroup>
    <tr><th>住所</th><td>${spEsc(b.address)}</td><th>電話番号</th><td>${spEsc(b.phone)}</td></tr>
  </table>
  <table class="sp-table sp-join">
    <colgroup><col style="width:9.5%"><col style="width:23.7%"><col style="width:9.5%"><col style="width:24.1%"><col style="width:9.4%"><col style="width:23.8%"></colgroup>
    <tr><th>生年月日</th><td>${spEsc(b.birth)}</td><th>性別</th><td>${spPickMark("男", b.sex)}　${spPickMark("女", b.sex)}</td><th>FAX番号</th><td>${spEsc(b.fax)}</td></tr>
  </table>
  <h4 class="sp-sec">1．現在の状況</h4>
  <table class="sp-table">
    <colgroup><col style="width:12.5%"><col style="width:87.5%"></colgroup>
    <tr><th>手帳の状況</th><td>${hbTypes.map((t) => `${hbHit === t ? "■" : "□"} ${t}`).join("　　")}${hbExtra}</td></tr>
    <tr><th>障害又は疾患名</th><td>${br(b.disease)}</td></tr>
    <tr><th>障害支援区分</th><td>（区分）　${kubunOpts}　　（認定有効期間）　${spEsc(b.kubunPeriod || "")}</td></tr>
    <tr><th>介護保険区分</th><td>${careLine}</td></tr>
  </table>
  <table class="sp-table sp-combined">
    <colgroup><col style="width:12.5%"><col style="width:12.5%"><col style="width:12.5%"><col style="width:12.5%"><col style="width:12.1%"><col style="width:10.6%"><col style="width:27.3%"></colgroup>
    ${combined}
    <tr class="sp-family-row"><th>家族の状況</th><td colspan="3">${br(b.family)}</td><th colspan="2">現在の<br>生活状況等</th><td>${br(b.lifeNow)}</td></tr>
  </table>
  <h4 class="sp-sec">2．今後の計画</h4>
  <table class="sp-table sp-sec2">
    <colgroup><col style="width:4%"><col style="width:7.3%"><col style="width:88.7%"></colgroup>
    <tr><th colspan="2">本人の生活に<br>対する意向</th><td>${br(d.fields.selfWish)}</td></tr>
    <tr><th colspan="2">家族等の生活に<br>対する意向</th><td>${br(d.fields.familyWish)}</td></tr>
    <tr><th colspan="2">具体的な目標</th><td>　</td></tr>
    <tr><td class="sp-goal-blank"></td><th>長期目標</th><td>${br(d.fields.longGoal)}</td></tr>
    <tr><td class="sp-goal-blank"></td><th>短期目標</th><td>${br(d.fields.shortGoal)}</td></tr>
  </table>
  <table class="sp-table sp-plan">
    <colgroup><col style="width:4%"><col style="width:34.8%"><col style="width:16.5%"><col style="width:16.4%"><col style="width:13.3%"><col style="width:15%"></colgroup>
    <tr><th rowspan="2">優先<br>順位</th><th rowspan="2">本人の希望・ニーズ</th><th colspan="3">福祉サービス・その他社会資源等</th><th rowspan="2">備考</th></tr>
    <tr><th>種類</th><th>内容</th><th>支給量<br>（頻度・時間）</th></tr>
    ${planRows.join("")}
  </table>
  <p class="sp-form-note">※障害福祉サービス（短期入所等）をご利用の場合は「※」のように該当サービスについても併せてご記入をお願いします</p>
  <table class="sp-table sp-uketori"><tr><th>市受理日</th><td>　</td></tr></table>
  </div>
  <p class="sp-form-note">提出には、この計画と一緒に「セルフプラン届出書」（様式第3号）が必要です。「セルフプランを作成します」を選んで、作成者名を書いてください。届出書は区役所の窓口でもらえます。</p>
  ${d.services.some((s) => s.fromList) ? `<h4>提出前の電話確認（様式には書きません）</h4><ul class="sp-list">${d.services.filter((s) => s.fromList).map((s) => `<li>${spEsc(s.name)}${s.phone ? "（" + spEsc(s.phone) + "）" : ""}：空き／送迎の範囲／1日の人数と過ごし方${s.hasHours ? "" : "／開所時間"}</li>`).join("")}</ul>` : ""}`;
}
document.addEventListener("DOMContentLoaded", () => {
  const openBtn = document.getElementById("openSelfPlanBtn");
  if (openBtn) openBtn.addEventListener("click", openSelfPlan);
  const closeBtn = document.getElementById("closeSelfPlanBtn");
  if (closeBtn) closeBtn.addEventListener("click", closeSelfPlan);
  const modal = document.getElementById("selfPlanModal");
  if (modal) modal.addEventListener("click", (e) => { if (e.target === modal) closeSelfPlan(); });
  spRefreshNote();
});
