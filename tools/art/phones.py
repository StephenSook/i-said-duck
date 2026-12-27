"""The same people for the two phone apps. A drawing goes in as SVG and comes out as a list of plain shapes with every move and turn worked out.
Android gets them as vector drawables and iPhone as SVG in the asset catalog, so both draw exactly the same numbers."""
import json,math,re
import xml.etree.ElementTree as ET
import figures as F,states
from kit import C,duck,g
ANDROID='apps/android/app/src/main/res/drawable';IPHONE='apps/ios/App/Assets.xcassets/Drawn'
NOTE='Printed by tools/art/print.py. Change the drawing there, never here.'
# ---- moves. A move is (a, b, c, d, x, y), as in SVG. The kit never stretches, so a circle stays a circle and a line keeps one width.
def after(m,n): return (m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5])
def move(t):
    m=(1,0,0,1,0,0)
    for name,v in re.findall(r'(\w+)\(([^)]*)\)',t or ''):
        v=[float(x) for x in re.split(r'[ ,]+',v.strip())]
        if name=='translate': n=(1,0,0,1,v[0],v[1] if len(v)>1 else 0)
        elif name=='rotate': a=math.radians(v[0]);co,si=math.cos(a),math.sin(a);x,y=v[1:] or (0,0);n=(co,si,-si,co,x-co*x+si*y,y-si*x-co*y)
        elif name=='scale': n=(v[0],0,0,v[-1],0,0)
        else: raise ValueError(f'The phones cannot do {name}({v})')
        m=after(m,n)
    return m
# ---- outlines
def arc(p,rx,ry,turn,large,sweep,q):
    """An arc as curves. Every phone draws a curve the same way, and a rounded half circle can not jump to its other side."""
    if p==q: return []
    if not rx or not ry: return [('L',[q])]
    t=math.radians(turn);co,si=math.cos(t),math.sin(t);dx,dy=(p[0]-q[0])/2,(p[1]-q[1])/2
    x,y=co*dx+si*dy,-si*dx+co*dy;k=math.sqrt(max(1,x*x/rx/rx+y*y/ry/ry));rx*=k;ry*=k
    s=math.sqrt(max(0,(rx*rx*ry*ry-rx*rx*y*y-ry*ry*x*x)/(rx*rx*y*y+ry*ry*x*x)))*(-1 if large==sweep else 1)
    cx,cy=s*rx*y/ry,-s*ry*x/rx;mx,my=co*cx-si*cy+(p[0]+q[0])/2,si*cx+co*cy+(p[1]+q[1])/2
    a=math.atan2((y-cy)/ry,(x-cx)/rx);d=math.atan2((-y-cy)/ry,(-x-cx)/rx)-a
    if sweep and d<0: d+=2*math.pi
    if not sweep and d>0: d-=2*math.pi
    n=max(1,math.ceil(abs(d)/(math.pi/2)-1e-6));u=d/n;h=4/3*math.tan(u/4);o=[]
    at=lambda e,z:(mx+co*rx*e-si*ry*z,my+si*rx*e+co*ry*z)
    for i in range(n):
        b=a+u*i;e=b+u
        o.append(('C',[at(math.cos(b)-h*math.sin(b),math.sin(b)+h*math.cos(b)),at(math.cos(e)+h*math.sin(e),math.sin(e)-h*math.cos(e)),q if i==n-1 else at(math.cos(e),math.sin(e))]))
    return o
NEEDS=dict(M=2,L=2,H=1,V=1,C=6,Q=4,A=7,Z=0)
def outline(d):
    """Path text as steps with full points. An arc's two flags may touch the next number, so they are read one letter at a time."""
    o=[];p=start=(0,0);i=0;c=None;num=re.compile(r'[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)');flag=re.compile(r'[\s,]*([01])')
    while (m:=re.compile(r'[\s,]*([A-Za-z])?').match(d,i)) and (m.end()<len(d) or m[1]):
        i=m.end();c=m[1] or {'M':'L','m':'l'}.get(c,c);up=c.upper()
        if up not in NEEDS: raise ValueError(f'The phones cannot read {c} in {d}')
        v=[]
        for k in range(NEEDS[up]):
            n=(flag if up=='A' and k in(3,4) else num).match(d,i)
            if not n: raise ValueError(f'A number is missing in {d}')
            v.append(float(n[1]));i=n.end()
        x,y=p if c.islower() else (0,0)
        if up=='Z': o.append(('Z',[]));p=start;continue
        if up=='H': pts=[(v[0]+x,p[1])]
        elif up=='V': pts=[(p[0],v[0]+y)]
        elif up=='A': pts=[(v[5]+x,v[6]+y)];o+=arc(p,abs(v[0]),abs(v[1]),v[2],v[3],v[4],pts[0])
        else: pts=[(v[k]+x,v[k+1]+y) for k in range(0,len(v),2)]
        if up!='A': o.append((up if up in 'MCQ' else 'L',pts))
        p=pts[-1]
        if up=='M': start=p
    return o
def outline_of(e):
    n=lambda k:float(e.get(k,0))
    if e.tag=='path': return outline(e.get('d'))
    if e.tag in('circle','ellipse'): x,y=n('cx'),n('cy');rx,ry=(n('r'),)*2 if e.tag=='circle' else (n('rx'),n('ry'));return outline(f'M{x-rx} {y}A{rx} {ry} 0 0 1 {x+rx} {y}A{rx} {ry} 0 0 1 {x-rx} {y}Z')
    x,y,w,h=n('x'),n('y'),n('width'),n('height');r=min(n('rx'),w/2,h/2);a=f'A{r} {r} 0 0 1 '
    return outline(f'M{x+r} {y}H{x+w-r}{a}{x+w} {y+r}V{y+h-r}{a}{x+w-r} {y+h}H{x+r}{a}{x} {y+h-r}V{y+r}{a}{x+r} {y}Z')
# ---- a drawing as shapes: (steps, look)
KEEPS=('fill','stroke','stroke-width','stroke-linecap','stroke-linejoin','fill-rule')
KNOWN={*KEEPS,'opacity','transform','transform-origin','data-part','class','style','d','id','cx','cy','r','rx','ry','x','y','width','height','href'}
def shapes(svg,box):
    root=ET.fromstring(f'<g>{svg}</g>');byid={e.get('id'):e for e in root.iter() if e.get('id')};o=[]
    def walk(e,m,look):
        if odd:=set(e.attrib)-KNOWN: raise ValueError(f'The phones do not know {odd}')
        look={**look,**{k:e.get(k) for k in KEEPS if e.get(k)}};m=after(m,move(e.get('transform')))
        if e.tag=='g':
            if e.get('opacity'): raise ValueError('A see-through group looks different on a phone. Make its shapes see-through.')
            for k in e: walk(k,m,look)
            return
        see=float(e.get('opacity',1))
        if e.tag=='use': m=after(m,(1,0,0,1,float(e.get('x',0)),float(e.get('y',0))));e=byid[e.get('href')[1:]]
        elif e.tag not in('path','circle','ellipse','rect'): raise ValueError(f'The phones cannot draw {e.tag}')
        size=math.hypot(m[0],m[1])
        if abs(size-math.hypot(m[2],m[3]))>1e-6*size or abs(m[0]*m[2]+m[1]*m[3])>1e-6*size*size: raise ValueError('A stretched drawing gets uneven lines')
        steps=[(c,[(m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]) for x,y in p]) for c,p in outline_of(e)]
        fill,line=look.get('fill','#000'),look.get('stroke','none');wide=float(look.get('stroke-width',1))*size if line!='none' else 0
        pts=[q for _,p in steps for q in p];xs,ys=zip(*pts);x,y,w,h=box
        if max(xs)+wide/2<=x or min(xs)-wide/2>=x+w or max(ys)+wide/2<=y or min(ys)-wide/2>=y+h: return # nobody would see it
        caps=(look.get('stroke-linecap','butt'),look.get('stroke-linejoin','miter')) if line!='none' else ()
        new=dict(fill=fill,line=line,wide=wide,caps=caps,see=see,even=look.get('fill-rule')=='evenodd')
        if fill=='none' and see==1 and o and o[-1][1]==new: o[-1][0].extend(steps) # the next line in the same pen
        else: o.append((steps,new))
    walk(root,(1,0,0,1,0,0),{})
    return o
def num(v):
    s=f'{round(round(v,6),1):.1f}'.removesuffix('.0');return '0' if s=='-0' else s # twice, so two computers never round a half in two ways
def text(steps,x,y):
    """Path text that starts at the corner of the frame."""
    o='';last=''
    for c,p in steps:
        n=' '.join(num(v) for a,b in p for v in(a-x,b-y))
        o+=(' ' if c==last and c!='M' else c)+n;last=c
    return o.replace(' -','-')
def android(box,dp,S):
    x,y,w,h=box;o=[]
    for steps,s in S:
        a=[f'android:pathData="{text(steps,x,y)}"']
        if s['fill']!='none': a+=[f'android:fillColor="{s["fill"]}"']+[f'android:fillAlpha="{s["see"]:g}"']*(s['see']<1)+['android:fillType="evenOdd"']*s['even']
        if s['line']!='none':
            a+=[f'android:strokeColor="{s["line"]}"',f'android:strokeWidth="{num(s["wide"])}"']+[f'android:strokeAlpha="{s["see"]:g}"']*(s['see']<1)
            if s['caps'][0]!='butt': a.append(f'android:strokeLineCap="{s["caps"][0]}"')
            if s['caps'][1]!='miter': a.append(f'android:strokeLineJoin="{s["caps"][1]}"')
        o.append(f'    <path {" ".join(a)} />\n')
    return (f'<?xml version="1.0" encoding="utf-8"?>\n<!-- {NOTE} -->\n<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="{dp}dp" android:height="{num(dp*h/w)}dp" android:viewportWidth="{w}" android:viewportHeight="{h}">\n'+''.join(o)+'</vector>\n')
def iphone(box,dp,S):
    x,y,w,h=box;o=[]
    for steps,s in S:
        a=[f'd="{text(steps,x,y)}"',f'fill="{s["fill"]}"']+[f'opacity="{s["see"]:g}"']*(s['see']<1)+['fill-rule="evenodd"']*s['even']
        if s['line']!='none': a+=[f'stroke="{s["line"]}"',f'stroke-width="{num(s["wide"])}"']+[f'stroke-linecap="{s["caps"][0]}"']*(s['caps'][0]!='butt')+[f'stroke-linejoin="{s["caps"][1]}"']*(s['caps'][1]!='miter')
        o.append(f'<path {" ".join(a)}/>\n')
    return f'<!-- {NOTE} -->\n<svg xmlns="http://www.w3.org/2000/svg" width="{dp}" height="{num(dp*h/w)}" viewBox="0 0 {w} {h}">\n'+''.join(o)+'</svg>\n'
# ---- what the apps show. Each one is: frame (x, y, wide, tall), width in points, drawing, who takes it.
def five():
    """Everybody who has just locked an arrow, in one row. Their jumpers go on far below the frame of the website, behind the button.
    A phone is 1316 wide and cuts the outer arms off. A larger screen shows them."""
    o=''
    for i,w in enumerate(F.WHO):
        who,y,z,_=F.WHO[w];o+=g(F.person(who,w,dict(F.poses(w)['draws'],hem=860),t=f'translate(230 {y}) scale({z})'),t=f'translate({round(263.2*(i+.5)-230)} 0)')
    return o
badge=lambda:f'<circle cx="6" cy="-52" r="70" fill="{C["ink"]}"/>'+duck(edge=0)
def drawings():
    both=('android','iphone');edge=(-130,-36,650,250);over=(-130,-36,650,294);lean=(-60,-8,580,438);hold=(-60,-8,580,508)
    d=dict(duck=((-64,-122,140,140),40,badge(),both),five=((-112,-50,1540,1080),200,five(),both),
      coach_peek=(edge,200,F.peek(F.COACH,'peeps'),both),coach_wire=(edge,200,F.peek_wire(),both),coach_hand=(over,200,F.peek_hand(),both),
      loose_plug=((40,90,950,410),200,re.sub(r'^<svg[^>]*>|</svg>\s*$','',states.loose()),('iphone',)))
    for n,w in enumerate(F.WHO,1): d|={f'head_{n}':((0,0,300,300),48,F.round_head(w),both),f'lean_{n}':(lean,100,F.leaning(w),both),f'hold_{n}':(hold,100,F.over_edge(w),both)}
    # Seat 3 wears a jumper in the colour of the last page, so there it is blue, as on the website.
    d['lean_3_night']=(lean,100,F.leaning('tall').replace(C['night'],C['deep']),both)
    return d
def files():
    out={f'{IPHONE}/Contents.json':json.dumps({'info':{'author':'xcode','version':1}})+'\n'}
    for name,(box,dp,svg,who) in drawings().items():
        S=shapes(svg,box)
        if 'android' in who: out[f'{ANDROID}/drawn_{name}.xml']=android(box,dp,S)
        if 'iphone' in who:
            out[f'{IPHONE}/{name}.imageset/{name}.svg']=iphone(box,dp,S)
            out[f'{IPHONE}/{name}.imageset/Contents.json']=json.dumps({'images':[{'filename':f'{name}.svg','idiom':'universal'}],'info':{'author':'xcode','version':1},'properties':{'preserves-vector-representation':True}},indent=2)+'\n'
    return out
def there(root):
    """Every file that says it is one of ours, so one that nothing prints any more is found too."""
    return {p.relative_to(root).as_posix() for p in [*(root/ANDROID).glob('drawn_*'),*(root/IPHONE).rglob('*')] if p.is_file() and p.name!='.DS_Store'}
