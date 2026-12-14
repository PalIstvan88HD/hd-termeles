"""Read-only extraction of daily arm/phase aggregates from the attached NormaX collector.

Usage: python scripts/prepare-employee-history.py INPUT.xlsx OUTPUT.json
Includes employee names only for the requested private daily statistics; no order or product text.
"""
import collections
import datetime as dt
import json
import math
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zipfile

source, destination = sys.argv[1:]
NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
REL = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
ARMS = {f'Ferry-{i}' for i in range(1, 6)} | {f'Orex-{i}' for i in range(1, 4)} | {f'RisingSun-{i}' for i in 'ABC'}

def normalize(v):
    return ''.join(c for c in unicodedata.normalize('NFD', str(v).replace('õ','ő').replace('û','ű')) if unicodedata.category(c) != 'Mn').lower().strip()

def phase_kind(v):
    v = normalize(v)
    for text, kind in [('szerszam szereles','Termék'),('kemencebe kuldes','Kemencébe küldés'),('szerszamcsere','Szerszámcsere'),('keszremunkalas','Utómunka')]:
        if text in v:
            return kind
    return 'Egyéb'

with zipfile.ZipFile(source) as z:
    shared = [''.join(n.itertext()) for n in ET.fromstring(z.read('xl/sharedStrings.xml')).findall(NS+'si')]
    rels = {e.get('Id'):e.get('Target') for e in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    sheet = next(s for s in ET.fromstring(z.read('xl/workbook.xml')).find(NS+'sheets') if s.get('name') == 'Munka1')
    target = rels[sheet.get(REL+'id')]
    target = target.lstrip('/') if target.startswith('/') else 'xl/'+target
    def value(c):
        v=c.find(NS+'v')
        if c.get('t')=='inlineStr': return ''.join(c.find(NS+'is').itertext())
        if v is None: return None
        return shared[int(v.text)] if c.get('t')=='s' else v.text

    records = {}
    employee_records = {}
    employee_names = set()
    monthly = collections.defaultdict(lambda: {'arms':0,'products':0,'rows':0})
    raw_totals = collections.Counter()
    phase_totals = collections.defaultdict(lambda:{'rows':0,'quantity':0})
    dates = set()
    invalid = []
    rows = 0
    relevant_quantity_not_one = collections.Counter()
    unknown = collections.Counter()
    negative = []
    for _, row in ET.iterparse(z.open(target), events=('end',)):
        if row.tag != NS+'row': continue
        rn = int(row.get('r'))
        cells={re.sub(r'\d','',c.get('r')):value(c) for c in row if c.tag==NS+'c'}
        row.clear()
        if rn==1 or not cells.get('B'): continue
        rows += 1
        try:
            raw_date = cells.get('AF')
            try:
                d=(dt.datetime(1899,12,30)+dt.timedelta(days=float(raw_date))).date()
            except (ValueError, TypeError):
                parts=re.search(r'(20\d\d)[. /-]+(\d{1,2})[. /-]+(\d{1,2})',str(raw_date))
                d=dt.date(*map(int,parts.groups()))
            qty=float(str(cells.get('H') or '0').replace(',','.'))
            scrap=float(str(cells.get('I') or '0').replace(',','.'))
            if not all(math.isfinite(n) for n in [qty,scrap]): raise ValueError('non-finite')
        except Exception:
            invalid.append(rn)
            continue
        if d.year < 2025: continue
        if qty < 0: negative.append(rn)
        date=d.isoformat()
        dates.add(date)
        arm=str(cells.get('M') or '').strip()
        phase=str(cells.get('L') or '').strip()
        kind=phase_kind(phase)
        employee=unicodedata.normalize('NFC',' '.join(str(cells.get('D') or '').split()))
        if employee: employee_names.add(employee)
        employee_key=(date,employee,arm,kind)
        employee_records[employee_key]=employee_records.get(employee_key,0)+qty
        if arm not in ARMS and not normalize(arm).startswith('utomunka-'): unknown[arm]+=1
        if kind in ['Termék','Kemencébe küldés']:
            raw_totals[kind]+=qty
            phase_totals[phase]['rows']+=1
            phase_totals[phase]['quantity']+=qty
            if qty != 1: relevant_quantity_not_one[kind]+=1
        monthly[date[:7]]['rows']+=1
        if kind=='Termék': monthly[date[:7]]['products']+=qty
        if kind=='Kemencébe küldés': monthly[date[:7]]['arms']+=qty
        key=(date,arm,kind)
        item=records.setdefault(key,{'date':date,'arm':arm,'product':'','kind':kind,'qty':0,'scrap':0})
        item['qty']+=qty
        item['scrap']+=scrap
    if invalid or unknown or negative:
        raise SystemExit(json.dumps({'invalidRows':invalid,'unknownArms':dict(unknown),'negativeRows':negative},ensure_ascii=False))
    output={'version':'normax-employees-2025-v1','sourceRows':rows,'firstDate':min(dates),'lastDate':max(dates),'names':sorted(employee_names),'records':[[*key,qty] for key,qty in sorted(employee_records.items())]}
    employee_totals=collections.Counter()
    for date,name,arm,kind,qty in output['records']:
        if kind in ['Termék','Kemencébe küldés']:employee_totals[kind]+=qty
    assert dict(employee_totals)==dict(raw_totals)
    with open(destination,'w') as f:json.dump(output,f,ensure_ascii=False,separators=(',',':'))
    print(json.dumps({'sourceRows':rows,'firstDate':min(dates),'lastDate':max(dates),'employees':len(employee_names),'aggregatedRows':len(output['records']),'totals':dict(employee_totals)},ensure_ascii=False))
