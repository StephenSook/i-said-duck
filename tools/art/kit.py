"""Shared paper shapes. Every shape is typed by hand as numbers here, then printed as plain SVG. The six people are in people.py."""
from html import escape
import math,re
C=dict(sun='#ffc93c',sky='#00aeef',deep='#0067b8',coral='#ff5a36',dcoral='#c2321a',night='#2b2a7c',mint='#2fc48d',ink='#0a1a33',paper='#f4f1e6',white='#fff')
# The only list of skin and hair tones. skin: (light, shade, blush).
SKIN=dict(tan=('#d08a55','#ab6638','#e0663f'),deep=('#7d4630','#5b2e1f','#a8432c'),pale=('#f6c7a0','#dd9a70','#f28a66'),brown=('#a8683f','#844a2a','#c9502f'),gold=('#e8ae72','#c78547','#ee7d50'),olive=('#c98f5e','#a56d42','#d9683f'))
HAIR=dict(black=C['ink'],grey='#d9dce3',umber='#4a2a20')
DARK='#4a1220'   # the inside of a mouth
MOSS='#1f9f71'   # mint, one step down: hood and cuffs
CAPS='stroke-linecap="round" stroke-linejoin="round"'
_id=['x',0]
def begin(file): _id[0]=file;_id[1]=0
def new_id(): _id[1]+=1; return f'{_id[0]}-{_id[1]}'
def f(v):
    if abs(v)>=6: return str(round(v))
    s=('%.1f'%v).rstrip('0').rstrip('.'); return '0' if s in('-0','') else s
def P(d,fill,extra=''): return f'<path d="{d}" fill="{fill}"{" "+extra if extra else ""}/>'
def L(d,col,w,extra=''): return f'<path d="{d}" fill="none" stroke="{col}" stroke-width="{f(w)}"{" "+extra if extra else ""}/>'
def g(*k,t=''): 
    b=''.join(k); return (f'<g transform="{t}">{b}</g>' if t else b) if b else ''
def part(name,*k,t='',o=None,caps=False):
    """A named layer. t places it, o is its pivot. The pivot sits inside the placing group, so CSS may own the named one."""
    a=f' data-part="{name}"'+(f' transform-origin="{f(o[0])} {f(o[1])}"' if o else '')+(' '+CAPS if caps else '')
    s=f'<g{a}>'+''.join(k)+'</g>'
    return f'<g transform="{t}">{s}</g>' if t else s
def shadowed(d,fill,dx=9,dy=11,op=.17):
    i=new_id(); return f'<use href="#{i}" x="{dx}" y="{dy}" fill="{C["ink"]}" opacity="{op}"/><g fill="{fill}"><path id="{i}" d="{d}"/></g>'
def scale(d,sx,sy):
    """Stretch a path that only uses M L C Z."""
    n=[0]
    def one(m): n[0]+=1; return f(float(m[0])*(sx if n[0]%2 else sy))
    return re.sub(r'-?\d+\.?\d*',lambda m:' '+one(m),d)
# ---- curves
def cat(p,t):
    n=len(p)-1;i=min(int(t*n),n-1);u=t*n-i
    a=p[i-1] if i>0 else (2*p[0][0]-p[1][0],2*p[0][1]-p[1][1]);b=p[i];c=p[i+1]
    d=p[i+2] if i+2<=n else (2*c[0]-b[0],2*c[1]-b[1])
    return tuple(.5*(2*b[k]+(c[k]-a[k])*u+(2*a[k]-5*b[k]+4*c[k]-d[k])*u*u+(3*b[k]-a[k]-3*c[k]+d[k])*u**3) for k in(0,1))
def smooth(pts):
    o=f'M{f(pts[0][0])} {f(pts[0][1])}'
    for i in range(len(pts)-1):
        a=pts[max(i-1,0)];b=pts[i];c=pts[i+1];d=pts[min(i+2,len(pts)-1)]
        o+='C'+' '.join(f(v) for v in(b[0]+(c[0]-a[0])/6,b[1]+(c[1]-a[1])/6,c[0]-(d[0]-b[0])/6,c[1]-(d[1]-b[1])/6,c[0],c[1]))
    return o.replace(' -','-')
def taper(p,w,n=5):
    l=[];r=[]
    for i in range(n+1):
        t=i/n;x,y=cat(p,t);x2,y2=cat(p,min(t+.01,1));x1,y1=cat(p,max(t-.01,0));h=math.hypot(x2-x1,y2-y1) or 1
        nx,ny=-(y2-y1)/h,(x2-x1)/h;k=t*(len(w)-1);j=min(int(k),len(w)-2);q=w[j]+(w[j+1]-w[j])*(k-j)
        l.append((x+nx*q,y+ny*q));r.append((x-nx*q,y-ny*q))
    r=r[::-1];b=smooth(r)
    return smooth(l)+f'A{f(w[-1])} {f(w[-1])} 0 0 0 {f(r[0][0])} {f(r[0][1])}'+b[b.index('C'):]+f'A{f(w[0])} {f(w[0])} 0 0 0 {f(l[0][0])} {f(l[0][1])}Z'
def limb(p,w):
    """Straight bones, round joints, flat end."""
    o=''
    for i in range(len(p)-1):
        a,b=p[i],p[i+1];ra,rb=w[i],w[i+1];d=math.hypot(b[0]-a[0],b[1]-a[1]);le=math.atan2(b[1]-a[1],b[0]-a[0]);op=math.acos(max(-1,min(1,(ra-rb)/d)))
        on=lambda c,r,t:f'{f(c[0]+r*math.cos(t))} {f(c[1]+r*math.sin(t))}'
        end=f'L{on(b,rb,le-op)}' if i==len(p)-2 else f'A{f(rb)} {f(rb)} 0 0 0 {on(b,rb,le)}A{f(rb)} {f(rb)} 0 0 0 {on(b,rb,le-op)}'
        o+=f'M{on(a,ra,le+op)}L{on(b,rb,le+op)}{end}L{on(a,ra,le-op)}A{f(ra)} {f(ra)} 0 0 0 {on(a,ra,le+math.pi)}A{f(ra)} {f(ra)} 0 0 0 {on(a,ra,le+op)}Z' # two quarter turns each: one half turn jumps when its ends are rounded
    return o
ang=lambda a,b:math.degrees(math.atan2(b[1]-a[1],b[0]-a[0]))
def scallop(cx,cy,rx,ry,n,b=.56,a0=0,a1=360):
    pts=[(cx+rx*math.cos(math.radians(a0+(a1-a0)*i/n)),cy+ry*math.sin(math.radians(a0+(a1-a0)*i/n))) for i in range(n+1)]
    d=f'M{f(pts[0][0])} {f(pts[0][1])}'
    for i,(p,q) in enumerate(zip(pts,pts[1:])): r=math.dist(p,q)*(b+.05*(i%3)); d+=f'A{f(r)} {f(r)} 0 0 1 {f(q[0])} {f(q[1])}'
    return d
# ---- hands. The wrist is (0,0), the hand runs along +x, the thumb is on the -y side. About 170 long.
HANDS=('open','fist','point','grip','over','relaxed','thumb','cup','fingers')
def hand(kind,s):
    a,b,_=s;F=lambda p,w:P(taper(p,w,3),a);E=lambda p,w:P(taper(p,[v+1.7 for v in w],3),a,f'stroke="{b}" stroke-width="3.6"')
    line=lambda d,w=4.5:L(d,b,w)
    fold=lambda rows:''.join(E([(x,y),((x+x2)/2,y+1),(x2,y+3)],[w,w,w-1]) for x,y,x2,w in rows)
    if kind=='open':
        return P('M-16 -26C6 -30 20 -42 44 -44C74 -46 88 -30 88 -4C88 26 76 44 50 44C24 44 8 32 -16 26Z',a)+F([(70,-30),(112,-48),(150,-72)],[14,13,9.5])+F([(78,-12),(126,-20),(172,-30)],[14,13,9.5])+F([(76,10),(124,13),(166,14)],[13.5,12.5,9])+F([(66,28),(104,42),(136,58)],[12.5,11,8])+F([(18,-20),(38,-62),(66,-92)],[18,15,10.5])+line('M34 -30C52 -18 56 6 42 28M70 -14C64 -2 64 12 70 22')
    if kind=='point':
        return P('M-16 -27C10 -30 34 -44 62 -43C80 -42 92 -32 95 -18L92 30C84 52 52 56 30 48C12 40 0 30 -16 27Z',a)+F([(66,-26),(112,-31),(166,-30)],[17,14,10.5])+fold(((99,1,52,13.5),(94,24,48,12.5),(84,44,46,11)))+E([(14,-9),(46,-16),(80,-9)],[14,13,11])+line('M150 -36C158 -37 163 -35 165 -31',4)
    if kind=='fist':
        return P('M-16 -26C8 -32 26 -44 52 -44C84 -44 96 -28 96 0C96 32 82 50 52 50C24 48 8 34 -16 26Z',a)+fold(((86,-26,46,12.5),(92,-4,46,12.5),(90,18,46,12.5),(80,38,44,11)))+E([(10,-14),(40,-20),(62,8)],[14,13,11.5])
    if kind=='thumb':
        return F([(30,-22),(46,-62),(42,-98)],[19,15,12])+P('M-16 -26C10 -30 20 -40 48 -40C78 -38 92 -22 92 4C92 34 78 50 50 50C22 48 8 32 -16 26Z',a)+fold(((86,-20,50,12.5),(90,3,50,12.5),(84,25,48,11.5),(74,43,44,10)))
    if kind=='grip': # holds an edge that runs along y at x = 34. The fingers lie in front of it, the palm behind.
        o=P('M-16 -26C-2 -34 8 -44 24 -46L50 -40V42L30 48C10 46 0 34 -16 26Z',b)
        for i,y in enumerate((-34,-11,12,33)): o+=E([(18,y-1),(46,y-2),(78-abs(i-1)*6,y+2)],[12,12,10])
        return o
    if kind=='fingers': # only the fingertips that show round a corner. The edge runs along y at x = 0.
        return ''.join(E([(-8,y),(18,y-1),(40-abs(i-1)*5,y+2)],[12,12,10]) for i,y in enumerate((-34,-11,12,33)))
    if kind=='over': # the back of a hand laid over something round. One clean outline, three creases.
        return P('M-16 -27C8 -36 34 -50 66 -50C104 -50 138 -36 158 -10C166 2 158 14 146 10C158 24 148 38 134 32C142 46 128 58 114 50C116 62 100 68 88 58C54 50 14 40 -16 27Z',a)+line('M146 10C132 -6 116 -16 98 -20M134 32C120 16 104 6 86 2M114 50C102 36 88 26 72 22')+E([(8,-20),(38,-54),(76,-70)],[14,13,10])
    if kind=='relaxed':
        return P('M-16 -25C10 -30 34 -40 60 -36C92 -32 120 -14 126 6C130 18 118 24 110 17C114 32 104 40 94 33C94 46 80 52 70 44C42 46 10 36 -16 25Z',a)+line('M110 17C100 4 88 -4 74 -8M94 33C86 20 76 14 62 10')+E([(6,-14),(44,-30),(82,-20)],[14,12.5,9.5])
    if kind=='cup': # a hand held to an ear or beside a mouth: fingers together, slightly bent
        return P('M-16 -26C6 -32 26 -44 52 -44L132 -40C150 -40 152 -22 138 -19L148 -17C164 -14 162 4 146 4L140 6C154 10 150 27 134 25L120 26C130 32 124 46 110 43C84 48 60 48 44 44C22 40 6 32 -16 26Z',a)+line('M138 -19L86 -20M146 4L88 2M134 25L84 22')+E([(12,-16),(42,-56),(78,-76)],[15,13,10])
# ---- eyes, brows, mouths
def eye(x,y,rx,ry,look,lid,s,shape='round',lash=0,r=11.5):
    """shape: round, almond or heavy. lash: 0 none, -1 on the left corner, 1 on the right corner."""
    X,Y=rx+2.5,ry+2.5;lx,ly=look
    pup=f'<circle cx="{f(lx)}" cy="{f(ly)}" r="{f(r)}" fill="{C["ink"]}"/><circle cx="{f(lx+r*.35)}" cy="{f(ly-r*.35)}" r="{f(r*.32)}" fill="#fff"/>'
    if shape=='almond':
        h=ry*.92;q=-h*(1-1.5*lid)
        top=f'{f(-rx)} 5C{f(-rx*.5)} {f(q)} {f(rx*.4)} {f(q-3)} {f(rx+2)}-5'
        o=P(f'M{top}C{f(rx*.6)} {f(h)} {f(-rx*.5)} {f(h+2)} {f(-rx)} 5Z','#fff')+pup
        o+=P(f'M{top}C{f(rx*.5)} {f(-h-15)} {f(-rx*.6)} {f(-h-12)} {f(-rx)} 5Z',s[1])
        o+=L(f'M{top}'+(f'l9-8' if lash>0 else '')+(f'M{f(-rx)} 5l-9-7' if lash<0 else ''),C['ink'],7)
        return part('eye',o,t=f'translate({f(x)} {f(y)})')
    if shape=='heavy': lid=max(lid,.22)
    yy=-ry+2*ry*lid;xx=X*math.sqrt(max(0,1-(yy/Y)**2))
    o=f'<ellipse rx="{f(rx)}" ry="{f(ry)}" fill="#fff"/>'+pup
    o+=P(f'M{f(-xx)} {f(yy)}A{f(X)} {f(Y)} 0 {int(yy>0)} 1 {f(xx)} {f(yy)}Q0 {f(yy-4)} {f(-xx)} {f(yy)}Z',s[1])
    o+=L((f'M{f(-xx-8)} {f(yy-7)}L' if lash<0 else 'M')+f'{f(-xx)} {f(yy)}Q0 {f(yy-5)} {f(xx)} {f(yy)}'+(f'l8-8' if lash>0 else ''),C['ink'],6.5)
    if shape=='heavy': o+=L(f'M{f(-rx*.7)} {f(ry+9)}Q0 {f(ry+17)} {f(rx*.8)} {f(ry+7)}',s[1],5)
    return part('eye',o,t=f'translate({f(x)} {f(y)})')
def brow(x,y,w,lift,tilt,col,kind='arch'):
    d=dict(arch=f'M{-w}-1C{f(-w*.5)}-20 {f(w*.4)}-22 {w} 0C{w+2} 6 {w-4} 9 {w-9} 7C{f(w*.3)}-9 {f(-w*.4)}-7 {9-w} 8C{-w} 10 {-w-4} 4 {-w}-1Z',
      flat=f'M{-w}-7L{w}-10C{w+5}-6 {w+3} 6 {w-3} 6L{4-w} 9C{-w-4} 7 {-w-4}-4 {-w}-7Z',
      bushy=f'M{-w}-2C{f(-w*.5)}-22 {f(w*.5)}-22 {w+2}-6L{w-2} 0L{w+1} 7C{f(w*.4)} 3 {f(-w*.3)} 2 {6-w} 11L{2-w} 4L{-w-6} 6Z')[kind]
    return g(P(d.replace('--','-'),col),t=f'translate({f(x)} {f(y-lift)}) rotate({f(tilt)})')
GRIT='M4 92C20 74 40 84 54 78C70 72 90 72 98 88C104 104 94 118 80 114C64 110 50 122 32 122C12 124-4 108 4 92Z'
MOUTHS=dict( # three-quarter and front. The middle is (54, 94).
 soft=lambda s:L('M26 90C42 104 70 103 86 86',DARK,8.5)+L('M89 79C94 81 97 85 98 90',s[1],5.5),
 smirk=lambda s:L('M16 92C40 108 78 104 96 72',DARK,9)+L('M44 124C52 128 62 127 68 123',s[1],6),
 squiggle=lambda s:L('M18 98C30 84 44 86 54 96C64 106 80 102 92 86',DARK,9),
 shout=lambda s:P('M2 58C32 76 72 74 102 48C108 94 94 144 58 148C26 150 4 108 2 58Z',DARK)+P('M2 58C32 76 72 74 102 48C104 58 103 66 102 72C76 92 36 96 6 82C4 74 2 66 2 58Z','#fff')+P('M28 126C40 108 70 104 88 118C80 136 70 146 58 148C46 148 36 138 28 126Z',C['coral']),
 grin=lambda s:P('M6 70C34 84 72 82 100 58C102 94 88 128 56 130C26 130 8 104 6 70Z',DARK)+P('M6 70C34 84 72 82 100 58C101 66 100 74 98 80C70 100 36 102 10 90C8 84 6 78 6 70Z','#fff')+P('M30 116C44 104 68 102 80 112C74 124 66 130 56 130C46 130 36 126 30 116Z',C['coral']),
 sigh=lambda s:P('M24 84C42 92 68 90 84 78C88 98 76 114 58 114C38 116 24 102 24 84Z',DARK)+P('M38 106C48 98 64 98 72 104C66 112 62 114 56 114C48 115 42 112 38 106Z',C['coral'])+L('M14 78C18 80 20 84 20 88M90 70C93 72 96 75 97 79',s[1],5.5),
 grimace=lambda s:P(GRIT,'#fff')+L('M2 104C30 96 66 98 100 98M30 82V121M55 79V114M78 74V113',DARK,5)+L(GRIT,DARK,8),
 brace=lambda s:P('M8 78C36 70 70 70 98 74C102 92 98 108 92 114C64 120 36 120 14 116C8 104 6 92 8 78Z','#fff')+L('M10 97C40 93 70 93 98 95M34 74V117M56 72V118M78 73V116M8 78C36 70 70 70 98 74C102 92 98 108 92 114C64 120 36 120 14 116C8 104 6 92 8 78Z',DARK,6))
SIDE_MOUTHS=dict( # profile. The front edge of the lips is near x = 104.
 soft=lambda s:L('M62 80C74 90 88 86 100 78',DARK,8),smirk=lambda s:L('M58 72C68 88 86 88 100 80',DARK,8.5),squiggle=lambda s:L('M62 88C70 78 80 80 86 84C92 86 96 82 100 78',DARK,8),
 shout=lambda s:P('M44 62C66 68 90 64 112 54L110 128C84 142 50 116 44 62Z',DARK)+P('M44 62C66 68 90 64 112 54L111 74C90 84 64 84 48 78Z','#fff')+P('M66 118C78 104 98 104 110 110V128C94 136 78 130 66 118Z',C['coral']),
 grin=lambda s:P('M50 68C70 72 90 68 106 62L104 106C82 114 56 100 50 68Z',DARK)+P('M50 68C70 72 90 68 106 62L105 76C88 84 68 86 54 82Z','#fff'),
 sigh=lambda s:P('M68 76C80 78 92 76 102 72L100 98C84 102 70 94 68 76Z',DARK),
 grimace=lambda s:P('M54 74C70 66 90 66 106 66L102 100C86 104 68 106 56 100C50 92 50 80 54 74Z','#fff')+L('M54 86L104 82M72 70V103M90 67V102M106 66C90 66 70 66 54 74C50 80 50 92 56 100C68 106 86 104 102 100',DARK,6))
SIDE_MOUTHS['brace']=SIDE_MOUTHS['grimace']
# name: eyes, look, lid, pupil size, brow lift left/right, brow worry left/right, mouth
MOODS=dict(
 listening=('open',(8,-6),0,12,(22,6),(-5,-2),'soft'),
 sure=('smile',(0,0),0,0,(8,10),(-2,-2),'smirk'),
 puzzled=('open',(-10,1),.1,11,(18,-6),(6,-12),'squiggle'),
 shouting=('open',(6,2),.06,11.5,(12,12),(2,2),'shout'),
 relieved=('rest',(0,0),0,0,(12,12),(12,12),'sigh'),
 caught=('open',(2,-1),0,7.5,(14,12),(16,16),'grimace'),
 happy=('open',(7,2),.08,11.5,(8,8),(2,2),'grin'),
 awe=('open',(3,-10),.03,12,(14,14),(6,6),'grin'),
 brace=('squeeze',(0,0),0,0,(-6,-6),(-12,-12),'brace'))
# ---- props. Each one is placed with t='translate(x y) rotate(a) scale(k)'.
DUCK=('M-46 -34C-50 -44 -40 -50 -28 -47C-14 -44 -8 -52 -12 -62C-22 -88 0 -106 20 -100C42 -94 46 -70 34 -54C48 -46 52 -28 44 -14C36 -2 20 0 0 0C-26 0 -42 -14 -46 -34Z','M-10 -34C2 -42 24 -40 30 -26C22 -12 0 -10 -10 -20C-15 -25 -15 -30 -10 -34Z','M38 -82C50 -86 62 -80 62 -74C62 -68 48 -64 37 -68Z')
def duck(t='',edge=4):
    """Stands on (0,0), 100 wide, looks right. edge is the white cut-paper rim. Keep it on a yellow page."""
    a,w,b=DUCK
    return part('duck',L(a+b,'#fff',edge*2) if edge else '',part('beak',P(b,C['coral']),o=(38,-74)),P(a,C['sun']),part('wing',P(w,'#fff'),o=(28,-28)),f'<circle cx="18" cy="-80" r="5.5" fill="{C["ink"]}"/>',t=t,o=(0,0),caps=True)
PLAN=L('M-44 62C-46 0-10 12-4-20C0-48 20-52 44-50M26-72L48-50L28-28',C['deep'],12)+f'<circle cx="-44" cy="62" r="15" fill="{C["coral"]}"/>'
def clipboard(t='',plan=PLAN): return part('clipboard',shadowed('M-74 -112H78L74 104H-78Z','#fff'),f'<rect x="-36" y="-128" width="70" height="30" rx="8" fill="{C["ink"]}"/>',plan,t=t,o=(0,100),caps=True)
def tablet(t='',plan=''): return part('tablet',shadowed('M-70 -92H70C78 -92 82 -88 82 -80V80C82 88 78 92 70 92H-70C-78 92 -82 88 -82 80V-80C-82 -88 -78 -92 -70 -92Z',C['ink']),P('M-68 -78H68V78H-68Z','#fff'),plan,t=t,o=(0,0),caps=True)
def whistle(t=''): return part('whistle',L('M-66 -250C-52 -140 -34 -60 0 0C28 -60 54 -140 64 -250',C['coral'],9),P('M-20 0H42V16H22C28 44 4 60 -14 46C-30 34 -28 12 -20 0Z',C['sun']),f'<circle cx="0" cy="26" r="8" fill="{C["ink"]}"/>',t=t,o=(0,-250),caps=True)
def plug(t='',col=C['coral']): return part('plug',P('M-4 -5H30C36 -5 38 -2 38 0C38 2 36 5 30 5H-4Z',C['ink']),f'<rect x="-34" y="-13" width="36" height="26" rx="8" fill="{col}"/>',P('M14 -5H19V5H14Z','#fff'),t=t,o=(0,0),caps=True)
def socket(t='',col=C['night']): return part('socket',shadowed('M-34 -34H34V34H-34Z',col,6,7),f'<circle r="17" fill="#fff"/><circle r="8" fill="{C["ink"]}"/>',t=t,o=(0,0),caps=True)
def chair(t='',col=C['coral'],leg=C['ink']):
    """Side view for somebody who sits facing right. The seat top is y = 0."""
    return part('chair',L('M-96 30L-128 330M96 30L124 330M-120 250L114 250',leg,16),L('M-112 0L-150 -300',leg,18),shadowed('M-176 -330C-150 -346 -126 -340 -122 -322L-94 -110C-94 -92 -140 -86 -148 -104Z',col),shadowed('M-124 0H122C140 0 142 34 122 36H-118C-140 36 -142 2 -124 0Z',col),t=t,o=(0,330),caps=True)
def doorway(t='',wall=C['deep'],frame='#fff',w=360,h=1300,open_w=420):
    """A wall edge with its frame. The wall fills x < 0, the open side is x > 0. The floor is y = 0. Draw it over a person."""
    return part('doorway',P(f'M{-w} {-h}H0V0H{-w}Z',wall),shadowed(f'M-46 {-h}H0V0H-46Z',frame),L(f'M{-w} -40H-46',frame,14),t=t,caps=True)
def headset_prop(t='',col='#fff',pad=C['coral']):
    return part('headset',L('M-96 0C-110 -130 -50 -170 0 -170C50 -170 110 -130 96 0',col,17),*[g(P('M-30 -44C-30 -58 26 -58 26 -44V40C26 56 -30 56 -30 40Z',col),P('M-18 -30C-18 -38 14 -38 14 -30V28C14 38 -18 38 -18 28Z',pad),t=f'translate({x} 24)') for x in(-96,100)],L('M-96 66C-90 130 -40 150 14 132',col,9),f'<rect x="6" y="112" width="44" height="30" rx="15" fill="{C["ink"]}" transform="rotate(-14 28 127)"/>',t=t,o=(0,-170),caps=True)
def cable(name,pts,col,w=13,edge=4.5):
    """One wire through points. The first point is where it starts."""
    i=new_id()
    return part(name,f'<g stroke="{C["ink"]}" stroke-width="{f(w+2*edge)}"><path id="{i}" d="{smooth(pts)}"/></g><use href="#{i}" stroke="{col}" stroke-width="{f(w)}"/>').replace('<g data','<g fill="none" '+CAPS+' data',1)
def piece_of(s,i,j,step=5):
    """A stretch of a sampled wire, redrawn with the wire's own slope at every joint, so a patch sits exactly on it."""
    T=lambda q:[(s[min(q+1,len(s)-1)][z]-s[max(q-1,0)][z])/(min(q+1,len(s)-1)-max(q-1,0)) for z in(0,1)]
    ks=list(range(i,j,step))+[j]
    if len(ks)>2 and ks[-1]-ks[-2]<3: ks.pop(-2)
    o=f'M{f(s[i][0])} {f(s[i][1])}'
    for a,b in zip(ks,ks[1:]):
        h=(b-a)/3;u,v=T(a),T(b);p,q=s[a],s[b]
        o+='C'+' '.join(f(z) for z in(p[0]+u[0]*h,p[1]+u[1]*h,q[0]-v[0]*h,q[1]-v[1]*h,q[0],q[1]))
    return o
def weave(wires,w=13,edge=4.5,half=25):
    """wires: [(name, points, colour)]. Draws them all, finds every crossing, and lifts one wire at each, so each wire goes over, under, over.
    Crossings within 70 units of the start are left alone: the splitter covers them."""
    S=[]
    for _,p,_ in wires:
        n=len(p)*26; S.append([cat(p,i/n) for i in range(n+1)])
    X=[]
    for a in range(len(S)):
        for b in range(a,len(S)):
            for i in range(len(S[a])-1):
                p,q=S[a][i],S[a][i+1]
                for j in range((i+9) if a==b else 0,len(S[b])-1):
                    r,s=S[b][j],S[b][j+1]
                    if max(p[0],q[0])<min(r[0],s[0]) or max(r[0],s[0])<min(p[0],q[0]) or max(p[1],q[1])<min(r[1],s[1]) or max(r[1],s[1])<min(p[1],q[1]): continue
                    d=(q[0]-p[0])*(s[1]-r[1])-(q[1]-p[1])*(s[0]-r[0])
                    if abs(d)<1e-9: continue
                    t=((r[0]-p[0])*(s[1]-r[1])-(r[1]-p[1])*(s[0]-r[0]))/d;u=((r[0]-p[0])*(q[1]-p[1])-(r[1]-p[1])*(q[0]-p[0]))/d
                    if 0<=t<1 and 0<=u<1 and math.dist(p,S[a][0])>70: X.append([(a,i),(b,j),None,abs(d)/(math.dist(p,q)*math.dist(r,s) or 1)])
    ends={}
    for k,x in enumerate(X):
        for side in(0,1): ends.setdefault(x[side][0],[]).append((x[side][1],k,side))
    for v in ends.values(): v.sort()
    # alternate along each wire, starting with the wire that has most crossings
    for a in sorted(ends,key=lambda q:-len(ends[q])):
        last=None
        for _,k,side in ends[a]:
            if X[k][2] is None: X[k][2]=side if last in(None,False) else 1-side
            last=(X[k][2]==side)
    body=''.join(cable(n,p,c,w,edge) for n,p,c in wires);over={}
    for A_,B_,top,sn in X:
        t=(A_,B_)[top];u=(A_,B_)[1-top]
        if t[0]>u[0] or (t[0]==u[0] and t[1]>u[1]): continue   # already on top
        s=S[t[0]];i=j=t[1]
        # long enough to clear a slanted crossing, never so long that it reaches the next one
        near=min([math.dist(s[t[1]],s[h]) for h,_,_ in ends[t[0]] if h!=t[1] and abs(h-t[1])<60] or [999])
        half=min((w/2+edge)/max(sn,.35)+3,max(8,near-w-edge-1.5))
        while i>0 and math.dist(s[i],s[t[1]])<half: i-=1
        while j<len(s)-1 and math.dist(s[j],s[t[1]])<half: j+=1
        over.setdefault(t[0],[]).append(piece_of(s,i,j))
    top=''
    for a,ds in sorted(over.items()):
        i=new_id();top+=part(wires[a][0]+'-over',f'<path id="{i}" d="{"".join(ds)}" stroke="{C["ink"]}" stroke-width="{f(w+2*edge)}"/><use href="#{i}" style="stroke:{wires[a][2]};stroke-width:{f(w)}"/>')
    # a use cannot restyle its target, so the stroke sits on the parents
    top=re.sub(r'<path id="([^"]+)" d="([^"]+)" stroke="([^"]+)" stroke-width="([^"]+)"/><use href="#[^"]+" style="stroke:([^;]+);stroke-width:([^"]+)"/>',r'<g stroke="\3" stroke-width="\4"><path id="\1" d="\2"/></g><use href="#\1" stroke="\5" stroke-width="\6" stroke-linecap="round"/>',top)
    return part('wires',body,f'<g data-part="wires-over" fill="none" stroke-linejoin="round">{top}</g>'),len(X)
def slim(d):
    """The same path in relative steps, which is about a third shorter. It follows the rounded point, so nothing drifts."""
    T=re.findall(r'[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)',d);i=0;c='';x=y=sx=sy=0.;o='';last=''
    N={'M':2,'L':2,'H':1,'V':1,'C':6,'Q':4,'A':7,'Z':0}
    def out(cmd,v):
        nonlocal o,last
        s='' if cmd==last and cmd not in 'mz' else cmd
        for j,n in enumerate(v):
            q=n if isinstance(n,str) else f(n)
            q=re.sub(r'^(-?)0\.',r'\1.',q)
            s+=q if (j==0 and s) or q[0]=='-' else ' '+q
        o+=s;last=cmd
    R=lambda v:float(f(v))
    while i<len(T):
        if T[i].isalpha(): c=T[i];i+=1
        u=c.upper();rel=c.islower();v=[float(q) for q in T[i:i+N[u]]];i+=N[u]
        if u=='Z': o+='z';last='z';x,y=sx,sy;continue
        bx,by=(x,y) if rel else (0,0)
        if u=='H': v=[R(v[0]+bx-x)];x+=v[0]
        elif u=='V': v=[R(v[0]+by-y)];y+=v[0]
        elif u=='A':
            e=[R(v[5]+bx-x),R(v[6]+by-y)];v=[v[0],v[1],str(int(v[2])),str(int(v[3])),str(int(v[4]))]+e;x+=e[0];y+=e[1]
        else:
            v=[R(q+(bx-x if j%2==0 else by-y)) for j,q in enumerate(v)];x+=v[-2];y+=v[-1]
        if u=='M': o+=f'M{f(x)} {f(y)}';sx,sy=x,y;last='';c='l' if rel else 'L';continue
        out(u.lower(),v)
    return o
def tight(s):
    """The same drawing in fewer letters."""
    s=re.sub(r' d="([^"]+)"',lambda m:' d="'+slim(m[1])+'"',s)
    for a,b in((r' rotate\(-?0\)',''),(r' scale\(1 1\)',''),(r'="(-?)0\.',r'="\1.'),(r'(\d) -',r'\1-'),(r'([ (])(-?)0\.(\d)',r'\1\2.\3')): s=re.sub(a,b,s)
    # neighbours that share one look go in one group
    def run(m):
        ps=re.findall(r'<path d="([^"]+)" ([^>]*)/>',m[0]);o='';i=0
        while i<len(ps):
            j=i
            while j<len(ps) and ps[j][1]==ps[i][1]: j+=1
            o+=(f'<g {ps[i][1]}>'+''.join(f'<path d="{q[0]}"/>' for q in ps[i:j])+'</g>') if j-i>1 and 'opacity' not in ps[i][1] else ''.join(f'<path d="{q[0]}" {q[1]}/>' for q in ps[i:j])
            i=j
        return o
    return re.sub(r'(<path d="[^"]+" [^>]*/>){2,}',run,s)
def svg(vb,title,*k):
    s=tight(_svg(vb,title,*k))
    # a shape drawn twice is written once and used again
    seen={}
    for m in re.findall(r'<path d="[^"]{40,}"[^>]*/>',s): seen[m]=seen.get(m,0)+1
    for m,n in seen.items():
        if n<2: continue
        i=new_id();first,rest=s.split(m,1);s=first+m.replace('<path ',f'<path id="{i}" ',1)+rest.replace(m,f'<use href="#{i}"/>')
    return s
def _svg(vb,title,*k): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="{escape(title)}">\n'+'\n'.join(x for x in k if x)+'\n</svg>\n'
