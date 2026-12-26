#!/usr/bin/env python3
"""事業所ごと提供マトリクス v2。
背骨 = 公開データ facilities.json（名称・種別・カテゴリ・WAMページ有無）。
観察 = SNS探索の波ファイル全149本の事業所セクション（根拠部分を句単位で判定、否定句は提供なし）。
追加 = 市ガイド(障害児)132件の個票有無（監査・確定リストから）。
"""
import glob, re, csv, json, collections, os

BASE = os.path.expanduser('~/workspace/proactivity/shien-navi-tag-v2-2026-12-20')
OUT = os.path.expanduser('~/workspace/proactivity/shien-navi-knowledge-2026-12-26')
DATA = os.path.expanduser('~/workspace/proactivity/shien-navi-suma-pilot-2026-12-24/publish/proto/data/facilities.json')

facs = {f['resource_id']: f for f in json.load(open(DATA))['facilities']}

MEDIA = {
    '公式HP': [r'公式HP', r'法人公式HP', r'公式ページ', r'公式サイト', r'事業所HP', r'拠点ページ'],
    'WAM公表': [r'WAM公表', r'WAM掲載', r'福祉インフォ'],
    'ガイドブック個票': [r'ガイドブック個票', r'福祉事業所ガイドブック'],
    '市ガイド(障害児)': [r'障害児通所支援事業所ガイド'],
    '介護公表': [r'介護サービス情報公表', r'介護公表'],
    'その他公的資料': [r'第三者評価', r'県一覧', r'市一覧', r'神戸市公式', r'県公式', r'届出名簿', r'受け入れ状況一覧'],
}
ITEMS = {
    '作業内容': [r'作業内容', r'活動内容'],
    '工賃・賃金': [r'工賃', r'賃金'],
    '定員': [r'定員'],
    '送迎': [r'送迎'],
    '開所・活動日': [r'開所', r'活動日', r'営業時間', r'受付時間', r'提供時間'],
    '対象': [r'対象は', r'対象＝', r'対象年齢', r'主な対象', r'対象像'],
    '車いす対応': [r'車いす対応'],
    '昼食': [r'昼食', r'食事提供', r'給食'],
    '専門職配置': [r'専門職', r'職員配置', r'看護師', r'理学療法', r'作業療法', r'言語聴覚'],
    '受け入れ・空き': [r'受け入れ状況', r'新規受け入れ', r'受け入れ可能', r'空き状況', r'空きが'],
}
NEG = re.compile(r'確認できず|未確認|判読でき|取れな|取得できず|記載なし|明記なし|不明|未掲載|特定できな|確認できな|なかった|ありません|なし（|なし。')

obs = {}  # rid -> {media:set, items_by_media:dict, sns:str}
nsec = 0
for path in sorted(glob.glob(os.path.join(BASE, '*SNS探索-*.md'))):
    text = open(path, encoding='utf-8').read()
    parts = re.split(r'\n#{2,3}\s+', text)
    for sec in parts[1:]:
        m = re.search(r'(org2-\d+|\d{11}_[A-Z0-9]{2,3})', sec)
        if not m:
            continue
        rid = m.group(1)
        nsec += 1
        rec = obs.setdefault(rid, {'media': set(), 'items_by_media': collections.defaultdict(set), 'sns': '不明'})
        sm = re.search(r'(?:SNS有無・URL|-\s*SNS)[：:]\s*(.+)', sec)
        if sm:
            line = sm.group(1)
            if re.search(r'法人.{0,12}共通.{0,20}(ある|あり)', line):
                rec['sns'] = 'あり(法人共通)'
            elif re.search(r'instagram\.com|facebook\.com|youtube\.com|twitter\.com|x\.com/|line\.me', line) or re.search(r'公式(Instagram|Facebook|SNS|アカウント).{0,10}(あり|を確認)', line):
                if rec['sns'] not in ('あり', 'あり(法人共通)'):
                    rec['sns'] = 'あり'
            elif re.search(r'確認できず|特定でき|表示なし|確認できな', line):
                if rec['sns'] == '不明':
                    rec['sns'] = 'なし・未確認'
        # 西区 dialect: 公式HP行
        hm = re.search(r'-\s*公式HP[：:]\s*(https?://\S+)', sec)
        if hm:
            rec['media'].add('公式HP')
        # 西区 dialect: 内容の根拠（媒体）ブロックは媒体が明示され、配下の箇条書きが項目ラベル形式
        for bm in re.finditer(r'内容の根拠（(.+?)）[：:]\s*\n((?:\s*-\s*.+\n?)+)', sec):
            med_raw = bm.group(1)
            med_hit = [med for med, pats in MEDIA.items() if any(re.search(p, med_raw) for p in pats)]
            for med in med_hit:
                rec['media'].add(med)
            for bullet in re.findall(r'-\s*(.+)', bm.group(2)):
                lab = bullet.split('：')[0].split(':')[0]
                item_hit = [it for it, pats in ITEMS.items() if any(re.search(p, lab) for p in pats)]
                if not item_hit:
                    continue
                if re.search(r'確認できず|記載なし|明記なし|金額の明記なし|未確認|なし。|なし（', bullet):
                    continue
                for it in item_hit:
                    for med in med_hit:
                        rec['items_by_media'][med].add(it)
        gi = sec.find('内容の根拠')
        body = sec[gi:] if gi >= 0 else sec
        for bullet in re.split(r'\n\s*-\s*', body):
            hit_media = [med for med, pats in MEDIA.items() if any(re.search(p, bullet) for p in pats)]
            if '介護公表' not in hit_media and 'WAM公表' not in hit_media and re.search(r'公表（|公表の|公表掲載|公表概要', bullet):
                hit_media.append('介護公表')
            if not hit_media:
                continue
            # 媒体の提供: その媒体に否定（未掲載・確認できず等）が結びつく箇条書きは数えない
            for med in hit_media:
                pats = MEDIA[med]
                denied = False
                for cl in re.split(r'[。；;]', bullet):
                    if any(re.search(p, cl) for p in pats) and NEG.search(cl):
                        denied = True
                if not denied:
                    rec['media'].add(med)
            for cl in re.split(r'[。；;]', bullet):
                if NEG.search(cl):
                    continue
                for item, pats in ITEMS.items():
                    if any(re.search(p, cl) for p in pats):
                        for med in hit_media:
                            if med in rec['media']:
                                rec['items_by_media'][med].add(item)

print('sections parsed:', nsec, 'facilities observed:', len(obs))

# 市ガイド(障害児) 132件
ids132 = set(json.load(open(os.path.expanduser('~/workspace/proactivity/shien-navi-tag-audit-suma-nagata-2026-12-25/対象注記なし-132.json'))))
ids47 = set()
with open(os.path.expanduser('~/workspace/proactivity/shien-navi-target-notes-2026-12-26/確定リスト-対象注記.csv'), encoding='utf-8-sig') as fp:
    for row in csv.reader(fp):
        if row and re.match(r'\d{11}_\d{2}', row[0]):
            ids47.add(row[0])
print('guide scope:', len(ids132), 'with kobyo:', len(ids47))

WAM_SYS_CATS = {'障害福祉サービス', '障害児対象'}
WAM_SYS_TYPES = {'計画相談支援', '障害児相談支援', '地域移行支援', '地域定着支援'}

def wam_system(f):
    return f.get('category') in WAM_SYS_CATS or f.get('service_type') in WAM_SYS_TYPES

all_ids = sorted(set(obs.keys()) | ids132)
rows_out = []
for rid in all_ids:
    f = facs.get(rid, {})
    o = obs.get(rid, {'media': set(), 'items_by_media': {}, 'sns': '不明'})
    items_all = set()
    for v in o['items_by_media'].values():
        items_all |= v
    guide = '○個票あり' if rid in ids47 else ('×個票なし' if rid in ids132 else '')
    wampage = ''
    if f:
        wampage = ('○' if (f.get('official') or {}).get('wam_url') else 'なし') if wam_system(f) else '対象外'
    rows_out.append({
        'resource_id': rid, 'name': f.get('name', ''), 'service_type': f.get('service_type', ''),
        'category': f.get('category', ''), 'ward': f.get('ward', ''),
        'wam_page': wampage, 'guide': guide, 'sns': o['sns'],
        'media': o['media'], 'items_by_media': {k: sorted(v) for k, v in o['items_by_media'].items()},
        'items': sorted(items_all),
    })

with open(os.path.join(OUT, '事業所ごと提供マトリクス.csv'), 'w', encoding='utf-8-sig', newline='') as fp:
    w = csv.writer(fp)
    w.writerow(['resource_id', '事業所名', 'サービス種類', 'カテゴリ', '区', 'WAMページ', '市ガイド個票', '公式SNS']
               + list(MEDIA.keys()) + ['取得項目数', '取得項目', '媒体別の取得項目'])
    for r in rows_out:
        w.writerow([r['resource_id'], r['name'], r['service_type'], r['category'], r['ward'], r['wam_page'], r['guide'], r['sns']]
                   + ['○' if m in r['media'] else '' for m in MEDIA]
                   + [len(r['items']), '・'.join(r['items']),
                      ' / '.join(f"{m}:{'・'.join(v)}" for m, v in r['items_by_media'].items() if v)])
json.dump(rows_out, open(os.path.join(OUT, '事業所ごと提供マトリクス.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=list)
print('matrix rows:', len(rows_out))

# --- 事業所レベルの分析 ---
def media_count(r):
    n = len(r['media'])
    if r['sns'].startswith('あり'):
        n += 1
    if r['guide'].startswith('○'):
        n += 1
    if r['wam_page'] == '○':
        n += 1
    return n

dist = collections.Counter(media_count(r) for r in rows_out)
print('提供の厚さ（媒体数）の分布:', dict(sorted(dist.items())))
# ガイドブック提供 × 他媒体
gb = [r for r in rows_out if 'ガイドブック個票' in r['media']]
nogb = [r for r in rows_out if r['media'] and 'ガイドブック個票' not in r['media']]
def rate(rs, key):
    return f"{sum(1 for r in rs if key(r))}/{len(rs)}" if rs else '-'
print('ガイドブック個票あり事業所:', len(gb), 'うちHPもあり:', rate(gb, lambda r: '公式HP' in r['media']), 'WAMページあり:', rate(gb, lambda r: r['wam_page'] == '○'), '平均項目数:', round(sum(len(r['items']) for r in gb) / max(len(gb), 1), 1))
print('ガイドブックなし（他媒体あり）:', len(nogb), '平均項目数:', round(sum(len(r['items']) for r in nogb) / max(len(nogb), 1), 1))
# 項目×媒体
im = collections.Counter()
for r in rows_out:
    for m, items in r['items_by_media'].items():
        for it in items:
            im[(m, it)] += 1
print('項目×媒体（事業所数）:')
for m in MEDIA:
    print(f"  {m}: " + ' '.join(f"{it}:{im.get((m, it), 0)}" for it in ITEMS))
# 厚い事業所の例
thick = sorted(rows_out, key=lambda r: -media_count(r))[:12]
print('最も厚い事業所:')
for r in thick:
    print(f"  {r['name']}（{r['service_type']}・{r['ward']}）媒体{media_count(r)} 項目{len(r['items'])}: {sorted(r['media'])} SNS={r['sns']} WAM={r['wam_page']}")
silent = [r for r in rows_out if media_count(r) == 0]
print('どの媒体でも提供が確認できなかった事業所:', len(silent))
