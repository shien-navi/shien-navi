#!/usr/bin/env python3
"""事業所ごと提供マトリクス v3（やり直し版）。
v2との違い：媒体ごとに「あり／確認したが無し／不明」を分ける。分母は状態が確定した事業所だけ。
背骨 = facilities.json。観察 = 波ファイル149本。市ガイド132件は全件確定。
"""
import glob, re, csv, json, collections, os

BASE = os.path.expanduser('~/workspace/proactivity/shien-navi-tag-v2-2026-12-20')
OUT = os.path.expanduser('~/workspace/proactivity/shien-navi-knowledge-2026-12-26')
DATA = os.path.expanduser('~/workspace/proactivity/shien-navi-suma-pilot-2026-12-24/publish/proto/data/facilities.json')
facs = {f['resource_id']: f for f in json.load(open(DATA))['facilities']}

MEDIA = {
    'WAM公表': [r'WAM公表', r'WAM掲載', r'福祉インフォ'],
    'ガイドブック個票': [r'ガイドブック個票', r'福祉事業所ガイドブック'],
    '介護公表': [r'介護サービス情報公表', r'介護公表'],
    'その他公的資料': [r'第三者評価', r'県一覧', r'市一覧', r'神戸市公式', r'県公式', r'届出名簿', r'受け入れ状況一覧'],
}
ITEMS = {
    '作業内容': [r'作業内容', r'活動内容'], '工賃・賃金': [r'工賃', r'賃金'], '定員': [r'定員'],
    '送迎': [r'送迎'], '開所・活動日': [r'開所', r'活動日', r'営業時間', r'受付時間', r'提供時間'],
    '対象': [r'対象は', r'対象＝', r'対象年齢', r'主な対象', r'対象像'], '車いす対応': [r'車いす対応'],
    '昼食': [r'昼食', r'食事提供', r'給食'],
    '専門職配置': [r'専門職', r'職員配置', r'看護師', r'理学療法', r'作業療法', r'言語聴覚'],
    '受け入れ・空き': [r'受け入れ状況', r'新規受け入れ', r'受け入れ可能', r'空き状況', r'空きが'],
}
NEG = re.compile(r'確認できず|未確認|判読でき|取れな|取得できず|記載なし|明記なし|不明|未掲載|特定できな|確認できな|なかった|ありません|なし（|なし。')

HP_YES = re.compile(r'公式HP[:：]\s*https?://|公式HP（https?://|根拠[:：]?\s*公式HP\s+https?|内容の根拠（公式HP|公式HP\s+URL|公式HP（URL|- 公式HP: URL|公式HPの取得範囲|公式HPの確認範囲|公式HP上に|公式HP（拠点ページ）|法人HP・施設ページ|公式HPにSNSリンク')
HP_NO = re.compile(r'公式HP自体がなく|公式HPなし|公式HP・公式SNSとも確認できず|公式HPを特定でき|公式HPは特定でき|公式HP・検索の範囲で特定できず|公式HP自体を特定できず|公式HPは見当たら|公式HP・SNSとも特定できず|公式HP・公式SNSとも特定できず|公式HP・公式SNSとも確認できなかった|公式HPの登録がなく|公式HP・公式SNSを特定できず|公式HP[^。\n]{0,12}特定できず')

obs = {}
for path in sorted(glob.glob(os.path.join(BASE, '*SNS探索-*.md'))):
    text = open(path, encoding='utf-8').read()
    for sec in re.split(r'\n#{2,3}\s+', text)[1:]:
        m = re.search(r'(org2-\d+|\d{11}_[A-Z0-9]{2,3})', sec)
        if not m:
            continue
        rid = m.group(1)
        rec = obs.setdefault(rid, {'media': set(), 'items_by_media': collections.defaultdict(set),
                                   'sns': '不明', 'hp': '不明'})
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
                    rec['sns'] = '特定できず'
        # 根拠の句単位で媒体×項目
        zone = sec
        zm = re.search(r'(内容の根拠|根拠|内容（|内容:).*$', sec, re.S)
        if zm:
            zone = sec[zm.start():]
        for clause in re.split(r'[。\n]', zone):
            if NEG.search(clause):
                continue
            for media, pats in MEDIA.items():
                if any(re.search(p, clause) for p in pats):
                    rec['media'].add(media)
                    for item, ipats in ITEMS.items():
                        if any(re.search(p, clause) for p in ipats):
                            rec['items_by_media'][media].add(item)
        if HP_YES.search(sec) or '公式HP' in rec['media']:
            rec['hp'] = 'あり'
        elif HP_NO.search(sec) and rec['hp'] != 'あり':
            rec['hp'] = 'なし(確認済み)'
        for clause in re.split(r'[。\n]', sec):
            if '公式HP' in clause and not NEG.search(clause):
                rec['media'].add('公式HP')
                for item, ipats in ITEMS.items():
                    if any(re.search(p, clause) for p in ipats):
                        rec['items_by_media']['公式HP'].add(item)

guide = {}
for path, has in [('監査表-須磨長田-児童系.csv', None)]:
    pass
audit = os.path.expanduser('~/workspace/proactivity/shien-navi-tag-audit-suma-nagata-2026-12-25/監査表-須磨長田-児童系.csv')
conf = os.path.expanduser('~/workspace/proactivity/shien-navi-target-notes-2026-12-26/確定リスト-対象注記.csv')
have = set()
for row in csv.DictReader(open(conf, encoding='utf-8-sig')):
    have.add(list(row.values())[0])
for row in csv.DictReader(open(audit, encoding='utf-8-sig')):
    rid = row['resource_id']
    if '対象注記なし' in row['表示の欠け']:
        guide[rid] = '○' if rid in have else '×'

def wam_system(f):
    st, cat = f.get('service_type', ''), f.get('category', '')
    if cat == '介護保険サービス' or st in ('居宅介護支援', '地域包括支援センター・介護予防支援事業所'):
        return '系統外(介護)'
    if cat in ('障害福祉サービス', '障害児対象'):
        return 'WAM系'
    if cat == '相談・支援計画作成':
        return 'WAM系' if st in ('計画相談支援', '障害児相談支援', '地域移行支援', '地域定着支援') else '系統外'
    return '系統外'


def hp_state(f, o):
    u = f.get('url')
    if isinstance(u, list):
        u = u[0] if u else None
    if u or (o and o['hp'] == 'あり'):
        return 'あり'
    if o and o['hp'] == 'なし(確認済み)':
        return 'なし(確認済み)'
    if o:
        return '不明'
    return '未調査'

rows = []
for rid, f in facs.items():
    o = obs.get(rid)
    items = set()
    if o:
        for s in o['items_by_media'].values():
            items |= s
    rows.append({
        'resource_id': rid, 'name': f.get('name', ''), 'service_type': f.get('service_type', ''),
        'category': f.get('category', ''), 'ward': f.get('ward', ''),
        'wam_page': ('○' if f.get('official', {}).get('wam_url') else '×') if wam_system(f) == 'WAM系' else '系統外',
        'hp': hp_state(f, o),
        'sns': o['sns'] if o else '未調査',
        'guide': guide.get(rid, ''),
        'media': sorted(o['media']) if o else [],
        'items': sorted(items),
        'items_by_media': {k: sorted(v) for k, v in o['items_by_media'].items()} if o else {},
        'observed': bool(o),
    })
json.dump(rows, open(os.path.join(OUT, '事業所ごと提供マトリクスv3.json'), 'w'), ensure_ascii=False, indent=1)
hp = collections.Counter(r['hp'] for r in rows)
sns = collections.Counter(r['sns'] for r in rows)
print('HP状態:', dict(hp))
print('SNS状態:', dict(sns))
print('総行数:', len(rows))
