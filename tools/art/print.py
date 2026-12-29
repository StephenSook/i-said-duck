"""Prints every drawing the site and the two phone apps use.
python3 -B tools/art/print.py          writes the files
python3 -B tools/art/print.py --check  fails when a file in the repo is not what the sources print
python3 -B tools/art/print.py hero-wire > hero-wire.svg  prints one big scene no page uses yet"""
import re,sys
import xml.etree.ElementTree as xml
from collections import Counter
from pathlib import Path
import figures as F,phones,scenes,scenes2,states
from kit import DUCK,tight,L
ROOT=Path(__file__).resolve().parents[2];ART='web/src/art'
NOTE='// Printed by tools/art/print.py. Change the drawing there, never here.\n'
def plain(s):
    """One drawing with no ids, so the same one can stand on a page twice: a shape that is used again is written out again."""
    d=dict(re.findall(r'<path id="([^"]+)" d="([^"]+)"',s))
    def again(m):
        a=m[2];x=re.search(r' x="([^"]+)" y="([^"]+)"',a)
        if x: a=a.replace(x[0],f' transform="translate({x[1]} {x[2]})"')
        return f'<path d="{d[m[1]]}"{a}/>'
    s=re.sub(r'<use href="#([^"]+)"([^>]*)/>',again,s)
    return tight(re.sub(r'<path id="[^"]+"','<path',s))
def module(drawings):
    """TypeScript with each drawing as text. A run of shapes that comes back is written once."""
    D={k:re.findall(r'<[^>]+>',plain(v)) for k,v in drawings.items()}
    n=Counter(t for ts in D.values() for t in ts);often=lambda t:n[t]>1 and len(t)>60
    name={};out=[]
    body=[]
    for k,ts in D.items():
        o=[];text=''
        for t in ts:
            if often(t):
                if t not in name: name[t]=f'p{len(name)}';out.append(f"const {name[t]} = '{t}'")
                if text: o.append(f"'{text}'");text=''
                o.append(name[t])
            else: text+=t
        if text: o.append(f"'{text}'")
        body.append(f'export const {k} = '+' + '.join(o))
    return NOTE+'\n'.join(out+body)+'\n'
def record(name,entries): return f'export const {name} = {{ '+', '.join(f'{k}: {v}' for k,v in entries)+' } as const\n'
def files():
    who=list(F.WHO)
    coach=module(dict(says=F.coach_says(),peek=F.peek(F.COACH,'peeps'),peekWire=F.peek_wire(),peekHand=F.peek_hand()))
    more=module(dict(listens=F.coach_listens(),rewrites=F.coach_rewrites()))
    one=dict(waits=lambda w:F.standing(w,F.poses(w)['waits']),draws=lambda w:F.standing(w,F.poses(w)['draws']),sees=lambda w:F.standing(w,F.poses(w)['sees']),head=F.round_head,leans=F.leaning,over=F.over_edge)
    five=re.sub(r'^export const (\w+_)',r'const \1',module({f'{w}_{q}':make(w) for w in who for q,make in one.items()}),flags=re.M)
    five+=''.join(record(q.upper(),[(w,f'{w}_{q}') for w in who]) for q in one)
    out={f'{ART}/drawn/coach.ts':coach,f'{ART}/drawn/coach-more.ts':more,f'{ART}/drawn/five.ts':five}
    for n,make in states.ALL.items(): out[f'{ART}/scenes/{n}.svg']=make()
    return {**out,**phones.files()}
SCENES={**scenes.ALL,**scenes2.ALL,**states.ALL}
def main():
    if len(sys.argv)>1 and sys.argv[1]!='--check':
        if sys.argv[1] not in SCENES: sys.exit(f'No scene {sys.argv[1]}. There are: '+', '.join(SCENES))
        sys.stdout.reconfigure(newline="\n")  # Windows would end each line with \r\n
        return print(SCENES[sys.argv[1]](),end='')
    bad=[];F_=files()
    for n,text in F_.items():
        if n.endswith('.svg'): xml.fromstring(text)  # stops here when a browser could not draw it
    # The header draws the duck itself, small and first of all. It must stay the same duck.
    header=(ROOT/ART/'Duck.tsx').read_text()
    if any(f'd="{d}"' not in header for d in DUCK): bad.append(f'{ART}/Duck.tsx is not the duck in tools/art/kit.py')
    for n,text in F_.items():
        p=ROOT/n
        if '--check' in sys.argv:
            if not p.exists() or p.read_text()!=text: bad.append(n)
        else: p.parent.mkdir(parents=True,exist_ok=True);p.write_text(text)
    have={p.relative_to(ROOT).as_posix() for q in('drawn','scenes') for p in (ROOT/ART/q).glob('*') if p.is_file()}|phones.there(ROOT)
    # The big scenes are printed here too, then tidied by scripts/scenes.ts, which checks them itself.
    bad+=[f'{n} is not printed by anything' for n in sorted(have-set(F_)-{f'{ART}/scenes/{k}.svg' for k in SCENES})]
    print('\n'.join(bad) if bad else f'{len(F_)} files match their sources' if '--check' in sys.argv else f'{len(F_)} files written')
    if bad: print('Run python3 -B tools/art/print.py and commit what it writes.');sys.exit(1)
main()
