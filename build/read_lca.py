"""Turn the quarterly LCA files into small csv files, without any contact people.
pip install python-calamine; python build/read_lca.py <folder with LCA_Disclosure_Data_FY2026_Q1.xlsx and so on> <folder for the csv files>"""
import sys, csv, glob, re
from python_calamine import CalamineWorkbook
WANT = 'CASE_STATUS VISA_CLASS SOC_CODE NEW_EMPLOYMENT EMPLOYER_NAME EMPLOYER_FEIN NAICS_CODE SECONDARY_ENTITY WORKSITE_COUNTY WORKSITE_STATE WORKSITE_POSTAL_CODE WAGE_RATE_OF_PAY_FROM WAGE_UNIT_OF_PAY'.split()
for f in glob.glob(sys.argv[1] + '/LCA_Disclosure_Data_*.xlsx'):
    rows = CalamineWorkbook.from_path(f).get_sheet_by_index(0).iter_rows(); head = [str(h).strip() for h in next(rows)]; at = [head.index(w) for w in WANT]; n = 0
    with open(f"{sys.argv[2]}/{re.search(r'Q[1-4]', f)[0]}.csv", 'w', newline='') as o:
        w = csv.writer(o); w.writerow(WANT)
        for r in rows:
            if r[0] not in ('', None): w.writerow([r[i] for i in at]); n += 1
    print(f, n)
