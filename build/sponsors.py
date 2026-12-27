"""Who files for H-1B workers, by job and wage area.
python build/sponsors.py <folder with the quarterly LCA csv files> site/data
The files come from https://www.dol.gov/agencies/eta/foreign-labor/performance ("LCA_Disclosure_Data"). read_lca.py turns each one into a csv
with only the columns used here. Contact people in the files are never read."""
import sys, json, re, glob, collections, statistics
import pandas as pd
src, out = sys.argv[1:3]; load = lambda f: json.load(open(f'{out}/{f}.json'))
d = pd.concat([pd.read_csv(f, dtype=str, keep_default_na=False) for f in sorted(glob.glob(src + '/Q*.csv'))])
d = d[(d.CASE_STATUS == 'Certified') & (d.VISA_CLASS == 'H-1B')]
d = d[pd.to_numeric(d.NEW_EMPLOYMENT, errors='coerce').fillna(0) > 0]

# ---- place: county name first, then ZIP code ----
topo, home, zips = load('map'), load('county-area'), load('zips')
def plain(s): return re.sub(r'[^a-z]', '', re.sub(r'\b(county|parish|borough|census area|municipality|city and borough|planning region|municipio)\b', '', s.lower().replace('saint ', 'st ').replace('ste ', 'ste ')))
cty, byzip = {}, {z: f for f, v in zips.items() for z in v.split()}
for g in topo['objects']['counties']['geometries']: cty.setdefault((g['properties']['s'], plain(g['properties']['n'])), g['id'])
area = []
for s, c, z in zip(d.WORKSITE_STATE, d.WORKSITE_COUNTY, d.WORKSITE_POSTAL_CODE):
    f = cty.get((s, plain(c))) or byzip.get(z[:5].zfill(5)); area.append(home.get(f) if f else None)
d['area'] = area; print('placed', d.area.notna().mean()); print(d[d.area.isna()].groupby(['WORKSITE_STATE', 'WORKSITE_COUNTY']).size().sort_values(ascending=False).head(8)); d = d[d.area.notna()]; d['area'] = d.area.astype(int)
d['soc'] = d.SOC_CODE.str[:7]; known = {j[0] for j in load('jobs')}; d = d[d.soc.isin(known)]
per = {'Year': 1, 'Hour': 2080, 'Month': 12, 'Week': 52, 'Bi-Weekly': 26}
d['pay'] = pd.to_numeric(d.WAGE_RATE_OF_PAY_FROM.str.replace(',', ''), errors='coerce') * d.WAGE_UNIT_OF_PAY.map(per); d.loc[(d.pay < 15000) | (d.pay > 2e6), 'pay'] = None

# ---- one name for each employer number ----
KEEP = {'WGU', 'UTMB', 'FIS', 'IBM', 'SAP', 'USA', 'US', 'LLC', 'LLP', 'LP', 'PLLC', 'PC', 'PA', 'HCL', 'EY', 'KPMG', 'NYU', 'UT', 'UC', 'IT', 'AI', 'AMD', 'HP', 'TCS', 'LTI', 'UBS', 'BNP', 'BMO', 'SUNY', 'CUNY', 'HHS', 'II', 'III', 'NVIDIA', 'NEC', 'LG', 'GE', 'ASML', 'KLA', 'CVS', 'UPS', 'AT&T', 'PNC', 'TD', 'MIT', 'NTT', 'DXC', 'CGI', 'ZS', 'VMS', 'QVC', 'BCG', 'RSM', 'BDO', 'WSP', 'AECOM', 'HDR', 'HNTB', 'TIAA', 'USAA', 'MD', 'SK', 'JPMC', 'SRI', 'ADP'}
SMALL = {'of', 'the', 'and', 'for', 'at', 'in', 'on', 'to', 'by', 'a', 'an', 'd/b/a'}
def tidy(n):
    n = re.sub(r'\s+', ' ', n).strip(' ,.')
    n = re.sub(r'[, ]+(incorporated|inc|llc|l\.l\.c|llp|l\.p|lp|corporation|corp|co|ltd|limited|pllc|p\.c|pc|n\.a|na|plc)\.?$', '', n, flags=re.I); n = re.sub(r'[, ]+(incorporated|inc|corp|co)\.?$', '', n, flags=re.I)
    if n.isupper() or n.islower():
        w = n.split(' '); n = ' '.join(x.upper() if x.strip(',.()').upper() in KEEP or re.fullmatch(r"([A-Za-z]\.)+[A-Za-z]?", x) else x.lower() if i and x.lower() in SMALL else '-'.join(p[:1].upper() + p[1:].lower() if not p.startswith('(') else p[:2].upper() + p[2:].lower() for p in x.split('-')) for i, x in enumerate(w))
    return n[:70].strip()
names = {f: collections.Counter(tidy(x) for x in g).most_common(1)[0][0] for f, g in d.groupby('EMPLOYER_FEIN').EMPLOYER_NAME}
d['emp'] = d.EMPLOYER_FEIN.map(names)

# ---- who probably skips the lottery ----
# By law: colleges and universities, nonprofits affiliated with them, and nonprofit or government research organizations. The files do not say so,
# so this is a careful guess from the industry code and the name, and the page always calls it "likely".
SCHOOL = r'universit|college|regents|trustees|polytechnic|institute of technology|school of medicine|medical school|southwestern medical|virginia tech|georgia tech|mayo clinic|graduate center|seminary|conservatory|school of mines|mining and technology|the citadel|school of engineering|juilliard|cooper union|the new school|pratt institute|tulane|^wgu corporation|unm hospital|stanford health care|langone|school of law|law school|school of design|maritime academy|bible institute|univeristy'
PROFIT = r'phoenix|devry|strayer|capella|walden|westcliff|potomac|stratford|full sail|chamberlain|adtalem|american public university|kaplan|coursera|chegg|college board|collegedunia|college tutor|college prep|laureate|galen|west coast university|national american|herzing|rasmussen|purdue global|ameritas|arbor hills|\bllc\b|consulting|solutions|software|technologies|galen health|sciences llc|credit union|sorority|bookstore|housing'
LAB = r'dana-farber|howard hughes medical|^(the )?broad institute|scripps research|sanford burnham|wistar institute|gladstone inst|^allen institute|moffitt cancer|feinstein inst|methodist hospital research|university corporation for atmospheric|beckman research institute|sloan[- ]kettering|st\.? jude children|fred hutch|cold spring harbor|^(the )?salk institute|jackson laboratory|whitehead institute|stowers institute|van andel|roswell park|national institutes of health|argonne|fermi (national|forward|research)|brookhaven science|ut-battelle|battelle memorial|alliance for sustainable energy|jefferson science associates|triad national security|lawrence livermore|research foundation (for|of)|massachusetts general hospital|general hospital corporation|brigham and women|boston children|children.?s hospital corporation|children.?s hospital of philadelphia|cincinnati children|research institute at nationwide|oklahoma medical research|texas biomedical|southern research institute|la jolla institute|buck institute|trudeau institute|marine biological lab|woods hole|carnegie institution|institute for advanced study|national bureau of economic research|morgridge|hauptman|lieber institute|kennedy krieger|joslin diabetes|beth israel deaconess medical|city of hope'
NOT = r'settlement society|university community hospital|vhs university|choir|smiles|orthopaedic services|pathology diagnostics|anesthesiologists|shields|primary care practices|carteret|clarewood|heart foundation|university laboratories|broadcasting|loans|glasses'
def exempt(name, naics):
    n = name.lower()
    if re.search(NOT, n): return 0
    if n.startswith('board of regents of the university system'): return 1
    if re.search(LAB, n): return 2
    if re.search(PROFIT, n): return 0
    if naics[:4] in ('6113', '6112') and re.search(SCHOOL, n): return 1
    if re.search(r'universit|medical college|college of (medicine|physicians)|school of medicine', n) and (naics[:2] == '62' or naics[:4] == '5417' or naics[:3] in ('813', '611')): return 1 if naics[:3] == '611' else 2
    return 0
info = d.groupby('EMPLOYER_FEIN').agg(raw=('EMPLOYER_NAME', lambda s: s.mode()[0]), naics=('NAICS_CODE', lambda s: s.mode()[0]), n=('soc', 'size'), away=('SECONDARY_ENTITY', lambda s: (s == 'Yes').mean()))
info['skip'] = [exempt(a, b) for a, b in zip(info.raw, info.naics)]
if '--review' in sys.argv:
    for k in (1, 2): print('\nkind', k); print(info[info.skip == k].sort_values('n', ascending=False)[['raw', 'naics', 'n']].iloc[lambda x: slice(0, 400)].to_string(header=False, index=False))
    print('\nnot counted, but look like schools'); print(info[(info.skip == 0) & (info.naics.str[:4].isin(['6113', '6112']) | info.raw.str.contains('universit|college', case=False))].sort_values('n', ascending=False)[['raw', 'naics', 'n']].head(120).to_string(header=False, index=False))

# ---- write: one file for each job group, like the wages. An employer: [name number, filings, middle pay in hundreds] ----
TOP, EX = 25, 12; who, order = {}, []
def num(f):
    if f not in who: who[f] = len(order); r = info.loc[f]; order.append([names[f]] + ([int(r['skip']) + (4 if r.away > 0.5 else 0)] if r['skip'] or r.away > 0.5 else []))
    return who[f]
def rows(g):
    t = g.groupby('EMPLOYER_FEIN').agg(n=('soc', 'size'), pay=('pay', 'median')).sort_values('n', ascending=False); sk = info.skip.reindex(t.index) > 0
    keep = list(t.index[:TOP]) + [f for f in t.index[sk][:EX] if f not in set(t.index[:TOP])]
    return [int(len(g)), int(len(t)), int(t.n[sk].sum()), int(sk.sum()), [[num(f), int(t.n[f])] + ([round(t.pay[f] / 100)] if t.pay[f] == t.pay[f] else []) for f in keep]]
files = collections.defaultdict(dict)
for soc, g in d.groupby('soc'): files[soc[:2]][soc] = {'us': rows(g), 'at': {str(a): rows(x) for a, x in g.groupby('area')}}
d['skip'] = d.EMPLOYER_FEIN.map(info.skip) > 0
any_ = {str(a): [[num(f), int(n)] for f, n in x.EMPLOYER_FEIN.value_counts().head(15).items()] for a, x in d[d.skip].groupby('area')}
for k, v in files.items(): json.dump(v, open(f'{out}/s{k}.json', 'w'), separators=(',', ':'))
json.dump({'names': order, 'skip': any_}, open(f'{out}/employers.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(d), 'filings', len(order), 'employers', 'likely exempt filings', int(d.skip.sum()))
