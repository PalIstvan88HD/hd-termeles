"""Read-only extraction of Utómunka-1 detail from the authorized NormaX collector.
Usage: python scripts/prepare-afterwork-history.py INPUT.xlsx OUTPUT.json
Keeps date, employee, work phase, product, quantity and scrap for private reports.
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

    groups = {}
    header = None
    for _, row in ET.iterparse(z.open(target), events=('end',)):
        if row.tag != NS+'row': continue
        cells={re.sub(r'\d','',c.get('r')):value(c) for c in row if c.tag==NS+'c'}
        row.clear()
        if header is None:
            if any(normalize(v)=='gep koltseghely' for v in cells.values()):
                header={normalize(v):k for k,v in cells.items()}
            continue
        get=lambda label:cells.get(header.get(normalize(label),''))
        arm=str(get('Gép költséghely') or '').strip()
        if normalize(arm)!='utomunka-1': continue
        raw=get('Dátum')
        try:
            d=(dt.datetime(1899,12,30)+dt.timedelta(days=float(raw))).date()
        except (ValueError,TypeError):
            parts=re.search(r'(20\d\d)[. /-]+(\d{1,2})[. /-]+(\d{1,2})',str(raw))
            if not parts: raise ValueError('Invalid afterwork date')
            d=dt.date(*map(int,parts.groups()))
        if d.year<2025: continue
        qty=float(str(get('Beírt darabszám') or 0).replace(',','.'))
        scrap=float(str(get('Selejt') or 0).replace(',','.'))
        if not all(math.isfinite(v) and v>=0 for v in [qty,scrap]): raise ValueError('Invalid afterwork quantity')
        phase=str(get('Munkafázis') or '').strip()
        employee=unicodedata.normalize('NFC',' '.join(str(get('Alkalmazott') or '').split()))
        product=str(get('Munkalap neve') or '').strip()
        key=(d.isoformat(),employee,product,phase)
        r=groups.setdefault(key,dict(date=d.isoformat(),arm='Utómunka-1',employee=employee,product=product,phase=phase,kind=phase_kind(phase),qty=0,scrap=0))
        r['qty']+=qty;r['scrap']+=scrap
    if header is None: raise ValueError('Missing source header')
    output={'source':'Napi beírt munkák gyűjtő.xlsx / Munka1','records':list(groups.values())}
    with open(destination,'w',encoding='utf8') as f:json.dump(output,f,ensure_ascii=False,separators=(',',':'))
    print(json.dumps({'afterworkRecords':len(groups),'quantity':sum(r['qty'] for r in groups.values())}))
