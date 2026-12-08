import sys, hashlib, uuid, json
from collections import defaultdict, OrderedDict
user = sys.argv[1]
lines = open('/root/import/data.txt', encoding='utf-8').read().splitlines()

def stable(key):
    h = hashlib.sha256(f"{user}|{key}".encode()).hexdigest()
    return f"{h[0:8]}-{h[8:12]}-5{h[13:16]}-a{h[17:20]}-{h[20:32]}"
def rid(key):  # deterministic but not shared with the app
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"taktziv-import|{user}|{key}"))

months = OrderedDict()
cur = None
for ln in lines:
    if not ln.strip(): continue
    t, rest = ln[0], ln[2:]
    if t == 'M':
        cur = rest + '-01'; months[cur] = defaultdict(list); continue
    months[cur][t].append(rest.split('|'))

KIND = {'I': 'income', 'F': 'fixed', 'V': 'variable', 'S': 'saving', 'N': 'investment', 'D': 'debt'}
cats = OrderedDict()  # (kind,name) -> dict
def cat(kind, name):
    k = (kind, name)
    if k not in cats:
        cats[k] = dict(id=rid(f"cat:{kind}:{name}"), kind=kind, name=name, sort=len([1 for c in cats if c[0]==kind]),
                       default_amount=0, archived=False, day_of_month=1 if kind=='fixed' else None,
                       target_amount=None, start_month=None, end_month=None)
    return cats[k]

budgets, txns, metas = [], [], []
def q(v):
    if v is None: return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return repr(round(v, 2))
    return "'" + str(v).replace("'", "''") + "'"
num = lambda s: float(s) if s not in ('', None) else 0.0

totals = {}
for m, d in months.items():
    inc = out = 0
    for name, est, act in d['I']:
        c = cat('income', name); c['default_amount'] = num(est)
        budgets.append(dict(id=stable(f"mb:{c['id']}:{m}"), category_id=c['id'], month=m, amount=num(est)))
        if num(act):
            txns.append(dict(id=rid(f"t:inc:{name}:{m}"), category_id=c['id'], date=m, month=m, amount=num(act), note='ייבוא מהגיליון', source='import', external_id=f"import:inc:{name}:{m}"))
            inc += num(act)
    for name, amt in d['F']:
        c = cat('fixed', name)
        if num(amt): c['default_amount'] = num(amt)
        if num(amt):
            ext = f"fixed:{c['id']}:{m}"
            txns.append(dict(id=stable(ext), category_id=c['id'], date=m, month=m, amount=num(amt), note=None, source='fixed', external_id=ext))
            out += num(amt)
    for name, b in d['V']:
        c = cat('variable', name); c['default_amount'] = num(b)
        budgets.append(dict(id=stable(f"mb:{c['id']}:{m}"), category_id=c['id'], month=m, amount=num(b)))
    for key, kind in (('S', 'saving'), ('N', 'investment')):
        for name, b, act in d[key]:
            c = cat(kind, name); c['default_amount'] = num(b)
            budgets.append(dict(id=stable(f"mb:{c['id']}:{m}"), category_id=c['id'], month=m, amount=num(b)))
            if num(act):
                txns.append(dict(id=rid(f"t:{kind}:{name}:{m}"), category_id=c['id'], date=m, month=m, amount=num(act), note='ייבוא מהגיליון', source='import', external_id=f"import:{kind}:{name}:{m}"))
                out += num(act)
    for name, monthly, total, paid in d['D']:
        c = cat('debt', name); c['target_amount'] = num(total)
        budgets.append(dict(id=stable(f"mb:{c['id']}:{m}"), category_id=c['id'], month=m, amount=num(monthly)))
        if num(paid):
            txns.append(dict(id=rid(f"t:debt:{name}:{m}"), category_id=c['id'], date=m, month=m, amount=num(paid), note='ייבוא מהגיליון', source='import', external_id=f"import:debt:{name}:{m}"))
            out += num(paid)
    for i, (cname, date, amt, *note) in enumerate(d['L']):
        c = cat('variable', cname)
        dd, mm, yy = date.split('/')
        if yy == '1900': yy = m[:4]
        txns.append(dict(id=rid(f"t:log:{m}:{i}"), category_id=c['id'], date=f"{yy}-{mm}-{dd}", month=m, amount=num(amt),
                         note=(note[0].strip() or None) if note else None, source='import', external_id=f"import:log:{m}:{i}"))
        out += num(amt)
    bal = d['B'][0][0] if d['B'] else None
    metas.append(dict(id=stable(f"mm:{m}"), month=m, bank_balance=num(bal) if bal else None))
    totals[m] = (round(inc, 2), round(out, 2))

# 2027 setup decisions
cats[('income', 'צבא')]['end_month'] = '2027-08-01'
cats[('income', 'מתנה בנק הפועלים')]['archived'] = True
cats[('debt', 'דוח חניה')]['archived'] = True
cats[('variable', 'דלק')]['archived'] = True
fuel = cat('fixed', 'דלק'); fuel['default_amount'] = 150; fuel['start_month'] = '2027-01-01'
for kind in ('saving', 'investment'):
    for k, c in cats.items():
        if k[0] == kind: c['default_amount'] = 0

if len(sys.argv) > 2 and sys.argv[2] == 'check':
    for m, (i, o) in totals.items(): print(m, i, o)
    print(len(cats), 'cats', len(budgets), 'budgets', len(txns), 'txns')
    sys.exit()

if len(sys.argv) > 2 and sys.argv[2] == 'json':
    ts='2026-12-08T12:00:00+00:00'
    base=lambda x: dict(x, user_id=user, updated_at=ts, server_updated_at=ts, deleted=False)
    data=dict(
      categories=[base(dict(c, color=None, budget_mode='amount', budget_percent=None, target_date=None)) for c in cats.values()],
      month_budgets=[base(dict(b, budget_mode='amount', budget_percent=None)) for b in budgets],
      month_meta=[base(dict(x, opened=True, bank_actual_end=None, note=None)) for x in metas],
      transactions=[base(dict(t, merchant=None, status='confirmed')) for t in txns])
    json.dump(data, open('/root/import/mock.json','w'), ensure_ascii=False); print('json'); sys.exit()
now = "now()"
out = ["begin;"]
cols = "id,user_id,kind,name,sort,archived,default_amount,budget_mode,day_of_month,target_amount,start_month,end_month,updated_at"
out.append(f"insert into public.categories ({cols}) values")
out.append(",\n".join(f"({q(c['id'])},{q(user)},{q(c['kind'])},{q(c['name'])},{c['sort']},{q(c['archived'])},{q(c['default_amount'])},'amount',{q(c['day_of_month'])},{q(c['target_amount'])},{q(c['start_month'])},{q(c['end_month'])},{now})" for c in cats.values()) + "\non conflict (id) do nothing;")
out.append("insert into public.month_budgets (id,user_id,category_id,month,amount,updated_at) values")
out.append(",\n".join(f"({q(b['id'])},{q(user)},{q(b['category_id'])},{q(b['month'])},{q(b['amount'])},{now})" for b in budgets) + "\non conflict do nothing;")
out.append("insert into public.month_meta (id,user_id,month,bank_balance,updated_at) values")
out.append(",\n".join(f"({q(x['id'])},{q(user)},{q(x['month'])},{q(x['bank_balance'])},{now})" for x in metas) + "\non conflict do nothing;")
out.append("insert into public.transactions (id,user_id,category_id,date,month,amount,note,source,status,external_id,updated_at) values")
out.append(",\n".join(f"({q(t['id'])},{q(user)},{q(t['category_id'])},{q(t['date'])},{q(t['month'])},{q(t['amount'])},{q(t['note'])},{q(t['source'])},'confirmed',{q(t['external_id'])},{now})" for t in txns) + "\non conflict do nothing;")
out.append("commit;")
open('/root/import/import.sql', 'w', encoding='utf-8').write("\n".join(out))
print('written', len(txns), 'txns')
