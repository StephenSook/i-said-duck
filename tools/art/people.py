"""Six adults from one set of parts. (0,0) of a person is the base of the neck. Left and right always mean the left and right of the page."""
from kit import *
JAW3=dict(
 long='M-88 -60C-90 -120 -40 -146 14 -144C74 -142 100 -108 100 -58L105 -8C107 40 102 84 88 116C74 146 52 160 26 156C-18 150 -58 118 -74 80C-86 50 -88 -10 -88 -60Z',
 round='M-94 -40C-98 -112 -50 -144 10 -144C78 -144 108 -104 107 -48L112 6C114 60 98 104 74 126C50 146 14 148 -14 138C-54 124 -82 90 -90 40Z',
 square='M-90 -60C-92 -122 -44 -146 12 -146C76 -144 102 -112 102 -58L108 10C110 60 108 96 100 122C90 148 66 156 40 156L0 150C-40 138 -70 112 -80 72Z')
SIDE3=dict(long='M-88 -60C-60 -20 -56 40 -34 84C-18 118 4 144 26 156C-18 150 -58 118 -74 80C-86 50 -88 -10 -88 -60Z',round='M-94 -40C-66 0 -66 50 -46 88C-30 116 -14 130 -14 138C-54 124 -82 90 -90 40Z',square='M-90 -60C-62 -20 -58 40 -36 88C-24 118 -10 138 0 150C-40 138 -70 112 -80 72Z')
NOSE3=dict(cut='M44 -30C52 -8 66 10 84 28C90 40 76 50 58 46C48 46 40 42 36 36C44 16 46 -8 44 -30Z',wide='M42 -22C48 -4 64 6 86 26C96 42 82 54 60 50C40 54 24 46 28 32C38 18 42 0 42 -22Z',small='M50 -12C56 4 66 14 82 26C86 36 74 44 60 40C52 40 46 36 44 32C50 18 52 4 50 -12Z',long='M42 -44C52 -10 70 14 92 36C96 50 78 58 58 52C46 52 38 48 34 42C44 18 44 -14 42 -44Z',hook='M40 -40C58 -34 66 -8 88 34C90 46 78 48 68 44C56 50 42 48 38 38C46 16 44 -10 40 -40Z')
NOSE_W=dict(cut=(1,1),wide=(1.3,1),small=(.8,.7),long=(1.05,1.15),hook=(.9,1.1))      # front view: width, length
NOSE_P=dict(cut=(124,28),wide=(120,32),small=(112,22),long=(134,38),hook=(130,40))     # profile: tip x, tip y
def front_jaw(w,j,h,c):
    a=f'M{-w} -50C{-w} -122 -50 -148 0 -148C50 -148 {w} -122 {w} -50L{w} 6C{w} 50 {j} 92 {c+14} {h-16}C{c} {h} 20 {h+2} 0 {h+2}C-20 {h+2} {-c} {h} {-c-14} {h-16}C{-j} 92 {-w} 50 {-w} 6Z'
    b=f'M{-w} -50C{f(-w*.72)} -20 {f(-w*.74)} 40 {f(-w*.5)} {h-60}C{f(-w*.3)} {h-24} -14 {h-4} 0 {h+2}C-20 {h+2} {-c} {h} {-c-14} {h-16}C{-j} 92 {-w} 50 {-w} 6Z'
    return a,b
def side_face(nx,ny,cx,cy): return f'M-96 -50C-96 -120 -40 -148 10 -146C58 -144 84 -118 88 -78C90 -62 86 -52 84 -42C92 -20 {nx-18} {ny-20} {nx} {ny-4}C{nx+6} {ny+8} {nx-6} {ny+18} 102 {ny+18}C98 52 100 56 107 64C109 72 100 76 98 80C106 86 105 96 96 101C94 108 {cx+2} {cy-36} {cx} {cy-22}C{cx-6} {cy} 66 {cy+6} 44 {cy}C8 {cy-10} -22 122 -42 94L-60 40C-90 30 -96 -10 -96 -50Z'
class Who:
    def __init__(w,**k): w.__dict__.update(dict(wide=1,lash=False,eye='round',eyes=1,brow='arch',browc=C['ink'],headset='#fff',pad=C['coral'],boom=False,mouth=1,extra={},over={},ears=True,trousers=C['ink'],shoe=C['coral'],tone=.07));w.__dict__.update(k)
CUP=dict(three=(-77,8),front=(108,0),profile=(-16,2))
def head(w,mood='happy',view='three',headset=True):
    s=SKIN[w.skin];kind,look,lid,r,lift,worry,mo=MOODS[mood];q=w.eyes
    back,front=w.hair[view]
    # the face
    if view=='three': a,b=JAW3[w.jaw],SIDE3[w.jaw];E=[(4,-26,25,24),(77,-28,18,23)];bl=(-18,44)
    elif view=='front': a,b=front_jaw(*w.jaw_front);E=[(-46,-26,23,24),(46,-26,23,24)];bl=(-58,46)
    else: a=side_face(*NOSE_P[w.nose],*w.chin);b='M-60 40L-42 94C-22 122 8 144 44 156C14 130 -8 96 -16 50Z';E=[(54,-30,14,22)];bl=(20,46)
    face=P(a,s[0])+P(b,s[1])
    ear=lambda x,y,m:g(P('M10 -30C-14 -44 -30 -26 -26 2C-24 26 -8 38 8 30Z',s[0]),L('M-2 -14C-14 -20 -18 -6 -12 6',s[1],5),t=f'translate({x} {y}) scale({m} 1)')
    ears=''
    if not headset and w.ears: ears=dict(three=ear(-84,4,1),front=ear(-w.jaw_front[0],2,1)+ear(w.jaw_front[0],2,-1),profile=ear(-14,4,1))[view]
    face+=f'<ellipse cx="{bl[0]}" cy="{bl[1]}" rx="20" ry="14" fill="{s[2]}" opacity=".7"/>'+(f'<ellipse cx="58" cy="46" rx="20" ry="14" fill="{s[2]}" opacity=".7"/>' if view=='front' else '')
    # the mouth
    if view=='profile': m=SIDE_MOUTHS[mo](s)
    else: m=g(MOUTHS[mo](s),t=f'translate({f((54 if view=="three" else 0)-54*w.mouth)} {f(94-94*w.mouth)}) scale({w.mouth})')
    mouth=part('mouth',m,o=(54,90) if view=='three' else (0,90) if view=='front' else (90,84))
    # the eyes
    ex='';ry=1.12 if r==7.5 else 1
    for i,(x,y,rx,h) in enumerate(E):
        x=x if view!='front' else x*w.gap; big=22 if view!='three' or i==0 else 16
        if view=='profile': big=13
        if kind=='smile': ex+=part('eye',L(f'M{x-big} {y+6}Q{x} {y-14} {x+big} {y+6}',C['ink'],7.5))
        elif kind=='rest': ex+=L(f'M{x-big} {y-2}Q{x} {y+16} {x+big} {y-2}',C['ink'],7.5)
        elif kind=='squeeze':
            m=1 if (i==0 and view!='profile') else -1; ex+=L(f'M{x-m*20} {y-14}L{x+m*18} {y+1}L{x-m*18} {y+16}',C['ink'],8.5)
        else:
            lx=look[0]*(.7 if view=='three' and i else 1)*(.5 if view=='profile' else 1)
            lash=0 if not w.lash else (1 if i==len(E)-1 else -1)
            ex+=eye(x,y,rx*q*ry,h*q*ry,(lx,look[1]),lid,s,w.eye,lash,min(r*q,rx*.62))
    eyes=part('eyes',ex,o=((40 if view=='three' else 0 if view=='front' else 54),-26))
    # the brows
    B=[]
    for i,(x,y,rx,h) in enumerate(E):
        x=x if view!='front' else x*w.gap;j=1 if view=='profile' else i
        B.append(brow(x,y-h*q-17,26 if view=='front' else (30,22)[i] if view=='three' else 18,lift[j],(-worry[j] if j==0 else worry[j]),w.browc,w.brow))
    br=part('brow',*B,o=((40 if view=='three' else 0 if view=='front' else 54),-66))
    # the nose
    if view=='three': no=P(NOSE3[w.nose],s[1])
    elif view=='front':
        nw,nl=NOSE_W[w.nose];no=P(scale('M5 -34C7 -4 28 12 32 30C34 44 16 44 0 48C-16 44 -34 46 -32 32C-30 22 -18 18 -8 22C4 18 5 0 5 -34Z',nw,nl),s[1])
    else: no=L('M96 38C90 34 86 38 86 44',s[1],6)
    # the headset
    T=w.band[view];H=w.headset;hb=hs=''
    if headset:
        cup=lambda x,n=1:g(P('M-32 -30C-32 -50 26 -52 28 -30L30 32C28 54 -24 56 -26 34Z',H),P('M-19 -18C-19 -29 11 -30 12 -19L15 21C14 31 -14 33 -16 23Z',w.pad),t=f'translate({x} 0) scale({n} 1)')
        mic=lambda x,y,t:f'<rect x="{x-21}" y="{y-15}" width="42" height="30" rx="15" fill="{C["ink"]}" transform="rotate({t} {x} {y})"/>'
        if view=='three':
            hb=L(f'M20 {T}C{84} {T+2} 124 {f(T*.7)} 116 -40',H,16)+P('M104 -66C136 -66 138 22 104 24Z',H)
            hs=L(f'M-82 -16C-112 {f(T*.74)} -56 {T-3} 20 {T}',H,16)+cup(-76)
            if w.boom: hs+=L('M-74 50C-66 130 20 200 116 142',H,9)+mic(121,131,-28)
        elif view=='front':
            x=w.jaw_front[0]+16;hs=L(f'M{-x} -20C{-x-12} {f(T*.74)} -58 {T} 0 {T}C58 {T} {x+12} {f(T*.74)} {x} -20',H,16)
            for m in(-1,1): hs+=g(P('M-16 -34C-16 -50 16 -50 16 -30V34C16 52 -16 52 -16 36Z',H),P('M2 -26C2 -34 16 -34 16 -24V26C16 36 2 36 2 28Z',w.pad),t=f'translate({m*x} 2) scale({m} 1)')
            if w.boom: hs+=L(f'M{-x} 48C{-x+4} 130 -80 156 -44 132',H,9)+mic(-36,128,-24)
        else:
            hs=L(f'M-16 -30C-26 -100 -20 -160 -8 {T+7}',H,16)+cup(-16)
            if w.boom: hs+=L('M-14 48C0 118 60 156 122 116',H,9)+mic(130,106,-34)
    if getattr(w,'flat',False) and view=='three': hb,hs='',hb+hs # tall hair: the whole band goes over it
    x=w.extra.get(view,'')
    return part('head',back,hb,ears,part('face',face,mouth,eyes,part('nose',no),x,br),front,w.over.get(view,''),part('headset',hs) if hs else '',o=(0,150))
# ---- bodies
def torso(k,up,hem):
    """The body, and the two sleeve tops. The sleeve starts at the collar, like a raglan, and its edge is a
    tangent to the round top of the arm, so the shoulder is one clean slope at any arm angle."""
    n=-4-up*.5;R=46*min(k,1.08);nx=64*k;sx,sy=146*k,76-up
    D=math.hypot(sx-nx,sy-n);a=math.atan2(sy-n,sx-nx)-math.asin(R/D);l=math.sqrt(D*D-R*R)
    tx,ty=nx+l*math.cos(a),n+l*math.sin(a);q=lambda v:f(v*k)
    d=f'M{f(-nx)} {f(n)}L{f(-tx)} {f(ty+4)}C{q(-166)} 160 {q(-146)} 240 {q(-144)} 330L{q(-154)} {hem}H{q(154)}L{q(144)} 330C{q(146)} 240 {q(166)} 160 {f(tx)} {f(ty+4)}L{f(nx)} {f(n)}C40 34 -40 34 {f(-nx)} {f(n)}Z'
    r=[f'M{f(m*nx)} {f(n)}L{f(m*tx)} {f(ty)}L{f(m*(sx+R))} {f(sy)}C{f(m*(sx+R-2))} {f(sy+50)} {q(m*166)} {f(sy+84)} {q(m*152)} {f(sy+110)}C{q(m*104)} {f(sy+40)} {q(m*82)} {f(sy-24)} {f(m*nx)} {f(n)}Z' for m in(-1,1)]
    return d,r
def shoe(x,y,m,col,a=0): return g(P('M-34 -30C-38 -10 -40 4 -38 14H86C86 -6 62 -10 40 -18C28 -24 22 -34 18 -40H-34Z',col),P('M-40 10H88C90 24 84 28 78 28H-34C-42 28 -42 18 -40 10Z','#fff'),L('M22 -22L38 -30',C['white'],5),t=f'translate({f(x)} {f(y)}) rotate({a}) scale({m} 1)')
# hip, knee, ankle for each leg, which way each shoe points, and which leg is in front of the body
LEGS=dict(
 stand=(((-62,520),(-78,780),(-92,1050)),((62,520),(86,780),(104,1050)),(-1,1),''),
 stride=(((-62,520),(-130,770),(-190,1040)),((62,520),(130,760),(150,1050)),(1,1),''),
 sit=(((-40,500),(210,520),(196,800)),((30,490),(236,500),(262,790)),(1,1),'left'),
 crouch=(((-70,440),(-232,352),(-150,610)),((70,440),(232,352),(150,610)),(-1,1),'both'))
def legs(kind,w,side):
    if kind=='hips': return '' if side=='front' else P(f'M{f(-140*w.wide)} 480H{f(140*w.wide)}L{f(152*w.wide)} 720H10L0 610L-10 720H{f(-152*w.wide)}Z',w.trousers) # cheap, for a person cut off by the frame
    a,b,(ma,mb),front=LEGS[kind];k=w.wide;o=[]
    for name,p,m in(('leg-right',b,mb),('leg-left',a,ma)):
        infront=front=='both' or name.endswith(front or 'none')
        if infront!=(side=='front'): continue
        p=[(x*k,y) for x,y in p];e=p[-1];q=[72,58,44]
        o.append(part(name,shoe(e[0],e[1]+22,m,w.shoe),P(limb(p,q),w.trousers),o=p[0]))
    pel='' if side=='front' else P(f'M{f(-134*k)} 470H{f(134*k)}L{f(134*k)} 560C{f(60*k)} 590 {f(-60*k)} 590 {f(-134*k)} 560Z',w.trousers) if kind in('stand','stride') else ''
    return pel+''.join(o)
def arm(name,w,side,a,up):
    k=w.wide;s=SKIN[w.skin];S=(side*146*k,76-up);e,r=a['e'],a['w'];m=min(k,1.08);wd=[46*m,41*m,30]
    p=[S,e,r];t=a.get('turn',ang(e,r));z=a.get('s',1.12)
    mid=(S[0]*.45+e[0]*.55,S[1]*.45+e[1]*.55)
    sh=L(f'M{f(mid[0]+9)} {f(mid[1]+11)}L{f(e[0]+9)} {f(e[1]+11)} {f(r[0]+9)} {f(r[1]+11)}',C['ink'],72*m,'opacity=".17"') if a.get('shadow',True) else ''
    aa=ang(e,r)
    cu=f'<rect x="-14" y="-35" width="26" height="70" rx="7" fill="{w.cuff}" transform="translate({f(r[0])} {f(r[1])}) rotate({f(aa)})"/>'
    h=part('hand',a.get('under',''),g(hand(a['h'],s),t=f'translate({f(r[0])} {f(r[1])}) rotate({f(t)}) scale({z} {-z if a.get("flip") else z})'),a.get('holds',''),o=r) if a.get('h') else ''
    return part(name,sh,P(limb(p,wd),w.sleeve),h,cu if h else '',o=S)
def person(w,name,pose,t='',mirror=False):
    """pose keys: mood, view, face ('left'/'right'), tilt, at, L, R, legs, hem, shrug, lean, held, top, headset, before.
    An arm is dict(e=elbow, w=wrist, h=hand, turn, flip, s, z='back'|'mid'|'front')."""
    x=pose;k=w.wide;up=x.get('shrug',0);m=x.get('lean',0);kind=x.get('legs');hem=x.get('hem',430 if kind=='crouch' else 520)
    hx,hy=x.get('at',(6 if x.get('view','three')=='three' else 0,-172));fl=x.get('face','right')=='left'
    if fl: hx=-hx if 'at' not in x else hx
    s=SKIN[w.skin];B,R=torso(k,up,hem)
    nk=P(f'M{f(hx-46)} {f(hy+70)}L{f(-60*k)} {f(-2-up*.5)}C-50 44 50 44 {f(60*k)} {f(-2-up*.5)}L{f(hx+46)} {f(hy+70)}Z',s[1])
    n={'L':'arm-left','R':'arm-right'} if not mirror else {'L':'arm-right','R':'arm-left'}
    A={q:arm(n[q],w,-1 if q=='L' else 1,x[q],up) if x.get(q) else '' for q in 'LR'}
    z=lambda lv:''.join(A[q] for q in 'RL' if x.get(q) and x[q].get('z','front')==lv)
    seam=''.join(L('M'+re.search(r'([-\d.]+ [-\d.]+)(C[^C]*Z)$',r).expand(r'\1\2')[:-1],C['ink'],5,'opacity=".28"') for r in R) if w.sleeve==w.body[0] else ''
    body=part('body',shadowed(B,w.body[0]),w.body[1](k,up,hem),*[P(r,w.sleeve) for r in R],seam,w.collar(k,up),o=(0,hem))
    if m: body=g(body,t=f'matrix(1 0 {m} 1 {f(-m*60)} 0)')
    hd=g(head(w,x.get('mood','happy'),x.get('view','three'),x.get('headset',True)),t=f'translate({f(hx)} {f(hy)}) rotate({f(x.get("tilt",0))})'+(' scale(-1 1)' if fl else ''))
    lg=lambda q:(lambda o:g(o,t=f'translate({f(m*(hem-60))} 0)') if m and o else o)(legs(kind,w,q)) if kind else '' # the hips follow the lean
    out=part(name,x.get('before',''),lg('back'),z('back'),nk,body,lg('front'),x.get('held',''),z('mid'),hd,z('front'),x.get('top',''),o=(0,hem),caps=True)
    tt=(t+' scale(-1 1)') if mirror else t
    return g(out,t=tt)
def cup_at(pose,t=(0,0),Z=1,side=None):
    """Where a wire meets the ear cup, on the page."""
    v=pose.get('view','three');fl=pose.get('face','right')=='left';hx,hy=pose.get('at',(6 if v=='three' else 0,-172))
    if fl and 'at' not in pose: hx=-hx
    x,y=CUP[v]
    if v=='front' and side=='left': x=-x
    elif fl: x=-x
    a=math.radians(pose.get('tilt',0))
    return t[0]+Z*(hx+x*math.cos(a)-y*math.sin(a)),t[1]+Z*(hy+x*math.sin(a)+y*math.cos(a))
# ---- clothes
none=lambda *a:''
def neckline(col,w=15): return lambda k,up:L(f'M{f(-62*k)} {f(-3-up*.5)}C-40 36 40 36 {f(62*k)} {f(-3-up*.5)}',col,w)
def stripes(col,w=30):
    def go(k,up,hem):
        o=''
        for y in range(74,hem-20,74):
            hw=(144+13*max(0,min(1,(300-y)/150))**1.4+(9*(y-330)/190 if y>330 else 0))*k
            o+=f'M{f(-hw)} {y}C{f(-hw/3)} {y+12} {f(hw/3)} {y+12} {f(hw)} {y}V{y+w}C{f(hw/3)} {y+w+12} {f(-hw/3)} {y+w+12} {f(-hw)} {y+w}Z'
        return P(o,col)
    return go
def jacket(k,up,hem):
    B=C['sky'];y=hem-36
    return L(f'M8 190L0 {hem-20}',B,8)+P(f'M{f(-151*k)} {y}C-60 {y+12} 60 {y+12} {f(151*k)} {y}L{f(154*k)} {hem}H{f(-154*k)}Z',B)+P('M52 340L118 328L114 344L52 356Z',B)
def jacket_collar(k,up):
    B=C['sky'];n=f(-up*.5)
    return g(P('M-62 -8L4 176L62 -8C40 26 -40 26 -62 -8Z','#fff')+P('M-58 -14C-86 -6 -98 14 -96 34L4 206L14 150L-44 8Z',B)+P('M58 -14C86 -6 98 14 96 34L4 206L-4 150L44 8Z',B),t=f'translate(0 {n})' if up else '')
def hoodie(k,up,hem): return P(f'M-84 {hem-150}H84L110 {hem-56}V{hem-24}H-110V{hem-56}Z',MOSS)
def hood(k,up): return g(P('M-122 8C-112 -44 112 -44 122 8C124 92 -124 92 -122 8Z',MOSS)+P('M-70 -8C-50 40 50 40 70 -8L60 -18H-60Z',SKIN['pale'][1])+L('M-34 62V150M34 62V134','#fff',10),t=f'translate(0 {f(-up*.5)})' if up else '')
def cardigan(k,up,hem): return P(f'M-64 -8L-34 {hem}H34L64 -8C40 30 -40 30 -64 -8Z','#fff')+''.join(f'<circle cx="0" cy="{y}" r="6" fill="{C["ink"]}"/>' for y in range(150,hem-20,90))
def cardigan_collar(k,up): return P(f'M-70 -14L-104 16L-52 150L-4 44ZM70 -14L104 16L52 150L4 44Z',C['night'])
def roll(k,up): return P('M-72 -24C-40 -8 40 -8 72 -24L80 26C40 54 -40 54 -80 26Z','#fff')
def band(col): return lambda k,up,hem:P(f'M{f(-160*k)} 176C-60 190 60 190 {f(160*k)} 176L{f(150*k)} 232C60 246 -60 246 {f(-150*k)} 232Z',col)
def strap(k,up,hem): return P(f'M{f(-120*k)} 6L{f(-84*k)} -4L{f(146*k)} 380L{f(148*k)} 440Z',C['night'])
# ---- the six
W='#fff';G_=HAIR['grey'];K=C['ink'];CO=C['coral']
A32='A32 32 0 0 1 '
sc3='M8 -180C-92 -182 -134 -110 -130 -10C-126 70 -134 120 -168 172C-90 236 100 236 150 170C122 120 130 60 132 -10C134 -110 90 -178 8 -180Z'
scf='M0 -182C-96 -182 -134 -110 -130 -10C-126 70 -134 120 -164 172C-90 236 90 236 164 172C134 120 126 70 130 -10C134 -110 96 -182 0 -182Z'
EO='fill-rule="evenodd"'
COACH=Who(skin='tan',jaw='long',jaw_front=(90,78,158,34),chin=(98,158),gap=1,nose='cut',lash=True,headset=W,pad=CO,boom=True,band=dict(three=-194,front=-196,profile=-194),mouth=1,
 hair=dict(three=(P('M8 -186C-74 -192 -130 -136 -130 -62C-130 0 -146 40 -196 72L-166 78L-184 108C-140 118 -100 112 -70 84L70 60L118 10L120 -70C116 -136 74 -184 8 -186Z',K),P('M36 -184C-30 -192 -90 -164 -110 -100C-116 -60 -110 -10 -94 34C-80 6 -70 -20 -70 -72C-30 -84 18 -104 46 -138C60 -114 86 -96 112 -84L114 -44C128 -120 98 -178 36 -184Z',K)+P('M44 -164C-4 -162 -62 -132 -88 -82C-50 -90 -4 -110 22 -140C2 -136 -14 -128 -28 -120C0 -142 24 -152 44 -164Z',G_)),
  front=(P('M0 -190C-96 -192 -134 -130 -134 -50C-132 20 -140 70 -172 104L-150 110L-154 134C-116 136 -88 120 -72 90H72C90 120 118 134 152 128L148 108L168 100C142 68 132 20 134 -50C134 -130 96 -192 0 -190Z',K),P('M28 -188C-50 -194 -104 -160 -110 -90C-114 -50 -110 0 -98 30C-88 0 -82 -30 -80 -72C-36 -82 10 -104 34 -140C48 -114 66 -92 84 -80C86 -44 90 0 100 30C114 0 116 -50 112 -90C108 -156 82 -184 28 -188Z',K)+P('M30 -172C-20 -168 -66 -138 -86 -92C-50 -100 -8 -122 14 -152C-6 -146 -20 -138 -34 -128C-10 -148 10 -160 30 -172Z',G_)),
  profile=(P('M20 -188C-70 -196 -132 -140 -134 -50C-134 20 -150 70 -190 104L-166 108L-176 134C-130 138 -80 124 -56 84L-20 20L70 -90L92 -120C84 -160 60 -184 20 -188Z',K),P('M30 -186C-20 -190 -90 -176 -120 -130C-134 -60 -104 40 -56 90C-30 60 -14 10 -16 -40C20 -50 62 -74 84 -112C98 -106 100 -122 94 -138C84 -166 60 -184 30 -186Z',K)+P('M40 -172C-10 -170 -50 -140 -64 -96C-20 -104 24 -126 50 -152C30 -148 14 -140 2 -132C14 -150 28 -162 40 -172Z',G_))),
 body=(C['night'],jacket),collar=jacket_collar,sleeve=C['sky'],cuff=C['night'],trousers=K,shoe=C['coral'])
TALL=Who(flat=True,skin='brown',jaw='long',jaw_front=(82,70,162,32),chin=(96,162),gap=.96,nose='hook',eye='almond',eyes=.94,brow='flat',pad=C['mint'],band=dict(three=-226,front=-228,profile=-222),wide=.9,mouth=.9,
 hair=dict(three=('',P('M-92 14C-104 -40 -104 -90 -100 -120L-118 -206C-60 -232 70 -236 130 -208L118 -56L104 -58C104 -80 102 -96 98 -108C60 -96 -30 -96 -66 -88C-74 -60 -76 -20 -92 14Z',K)),
  front=('',P('M-84 6C-98 -50 -98 -90 -96 -116L-114 -204C-56 -230 56 -230 114 -204L96 -116C98 -90 98 -50 84 6C76 -30 74 -60 68 -96C30 -106 -30 -106 -68 -96C-74 -60 -76 -30 -84 6Z',K)),
  profile=('',P('M-92 34C-112 -30 -108 -90 -100 -120L-118 -196C-56 -226 60 -234 124 -212L96 -110C92 -104 88 -104 84 -104C50 -100 10 -96 -22 -90C-30 -50 -32 -20 -42 12C-52 28 -72 38 -92 34Z',K))),
 extra={v:f'<g fill="none" stroke="#fff" stroke-width="9">{c}</g>' for v,c in dict(three='<circle cx="4" cy="-24" r="36"/><circle cx="80" cy="-26" r="28"/><path d="M40 -30Q46 -36 53 -32M-32 -28L-70 -34"/>',front='<circle cx="-44" cy="-24" r="34"/><circle cx="44" cy="-24" r="34"/><path d="M-10 -30Q0 -38 10 -30M-78 -28L-88 -32M78 -28L88 -32"/>',profile='<ellipse cx="62" cy="-26" rx="24" ry="33"/><path d="M38 -30L-20 -34"/>').items()},
 body=(C['night'],band(CO)),collar=roll,sleeve=C['night'],cuff=W,trousers=C['deep'],shoe=C['sun'])
BEARD=Who(skin='pale',jaw='square',jaw_front=(92,90,152,58),chin=(104,150),gap=1.02,nose='wide',eye='round',eyes=.86,brow='bushy',browc=HAIR['umber'],pad=CO,band=dict(three=-154,front=-156,profile=-148),wide=1.12,mouth=.94,
 hair=dict(three=('',''),front=('',''),profile=('','')),
 extra=dict(three=P('M-90 0C-84 40 -62 58 -36 52C-10 46 10 52 34 56C60 50 84 48 108 36L106 60C108 110 96 160 62 178C20 190 -40 166 -66 120C-82 90 -92 50 -90 0ZM0 74C30 62 72 62 104 66C110 96 102 118 96 122C64 128 36 128 10 124C0 108 -2 92 0 74Z',HAIR['umber'],EO),
  front=P('M-92 -4C-90 36 -70 56 -44 54C-24 48 -12 50 0 56C12 50 24 48 44 54C70 56 90 36 92 -4L94 50C92 110 70 160 30 178C10 186 -10 186 -30 178C-70 160 -92 110 -94 50ZM-54 72C-20 62 20 62 54 72C56 96 50 116 44 122C14 128 -14 128 -44 122C-50 116 -56 96 -54 72Z',HAIR['umber'],EO),
  profile=P('M-34 -10C-36 40 -10 60 20 56C50 50 80 46 106 50C100 56 104 60 108 66L52 68C48 88 54 104 104 104C114 130 112 160 88 174C50 190 0 160 -24 120C-44 84 -50 30 -34 -10Z',HAIR['umber'])),
 body=(C['mint'],hoodie),collar=hood,sleeve=C['mint'],cuff=MOSS,trousers=C['night'],shoe=CO)
CURLS=Who(skin='deep',jaw='round',jaw_front=(98,86,142,48),chin=(94,142),gap=1.04,nose='wide',lash=True,eyes=1.04,pad=C['sun'],band=dict(three=-210,front=-212,profile=-208),
 hair=dict(three=(P(scallop(0,-62,158,154,13)+'Z',CO),P(scallop(4,-104,114,84,8,.6,176,364)+'C108 -86 96 -106 72 -112A34 34 0 0 1 28 -122A34 34 0 0 1 -18 -118A34 34 0 0 1 -58 -98C-74 -80 -74 -40 -78 -6C-96 -20 -108 -60 -110 -98Z',CO)),
  front=(P(scallop(0,-60,164,156,13)+'Z',CO),P(scallop(0,-106,116,84,8,.6,180,360)+f'C112 -60 106 -30 98 -4C90 -40 88 -76 72 -102{A32}26 -112{A32}-22 -112{A32}-70 -102C-88 -76 -90 -40 -98 -4C-106 -30 -112 -60 -116 -106Z',CO)),
  profile=(P(scallop(-26,-60,156,152,13)+'Z',CO),P(scallop(6,-106,102,84,8,.6,180,358)+f'C106 -96 98 -102 86 -106{A32}44 -106{A32}4 -96C-12 -80 -16 -40 -22 -10C-40 20 -60 30 -76 20C-94 -20 -98 -60 -96 -106Z',CO))),
 body=(W,stripes(C['deep'])),collar=neckline(CO),sleeve=C['deep'],cuff=CO,trousers=C['night'],shoe=C['sun'])
mus='M54 52C30 48 2 62 -10 90C18 100 44 90 58 78C74 90 94 90 110 82C104 60 80 48 54 52Z'
wr=lambda d:L(d,SKIN['olive'][1],5)
GREY=Who(skin='olive',jaw='square',jaw_front=(88,82,156,50),chin=(100,154),gap=.94,nose='long',eye='heavy',eyes=.92,brow='bushy',browc=W,headset=K,pad=C['sun'],band=dict(three=-188,front=-188,profile=-184),mouth=.86,
 hair=dict(three=(P('M10 -178C-70 -184 -122 -130 -116 -50C-118 0 -112 40 -92 62L-40 0L100 -90Z',W),P('M-90 14C-112 -40 -108 -110 -60 -148C-20 -184 60 -190 106 -154C130 -130 128 -90 118 -46L104 -52C104 -70 102 -84 98 -94C80 -106 50 -106 24 -118C-10 -100 -50 -98 -68 -70C-72 -40 -74 -10 -90 14Z',W)),
  front=(P('M-96 46C-112 0 -112 -60 -104 -100H104C112 -60 112 0 96 46L80 20H-80Z',W),P('M-90 6C-110 -50 -106 -114 -60 -148C-20 -184 60 -188 96 -150C118 -124 112 -60 90 6C84 -20 82 -50 78 -84C50 -102 20 -106 0 -118C-20 -104 -50 -98 -74 -84C-80 -50 -82 -20 -90 6Z',W)),
  profile=('',P('M-84 44C-116 0 -112 -80 -92 -120C-60 -176 50 -196 104 -158C124 -140 112 -112 88 -100C60 -108 20 -108 -8 -88C-16 -50 -18 -20 -28 6C-44 36 -60 48 -84 44Z',W))),
 extra=dict(three=P(mus,W)+wr('M-40 -14L-54 -20M-40 0L-54 2'),front=g(P(mus,W),t='translate(-51 0)')+wr('M-74 -8L-84 -12M74 -8L84 -12'),profile=P('M106 50C84 46 58 58 48 84C70 92 94 86 114 74C118 62 114 52 106 50Z',W)+wr('M24 -20L12 -26M24 -8L10 -6')),
 body=(C['sky'],cardigan),collar=cardigan_collar,sleeve=C['sky'],cuff=C['night'],trousers='#4a2a20',shoe=C['night'])
hole3='M20 -110C78 -110 102 -80 102 -40L104 10C106 60 96 100 80 122C66 142 46 146 22 142C-14 136 -52 108 -64 70C-74 30 -76 -30 -66 -64C-54 -98 -20 -110 20 -110Z'
SCARF=Who(skin='gold',jaw='round',jaw_front=(92,80,138,42),chin=(94,140),gap=.98,nose='small',eye='almond',eyes=1.1,lash=True,headset=K,pad=CO,ears=False,band=dict(three=-202,front=-204,profile=-204),mouth=.92,
 hair=dict(three=(P(sc3,W),P(sc3+hole3,W,EO)),front=(P(scf,W),P(scf+'M0 -112C-62 -112 -86 -80 -86 -36L-86 10C-84 60 -60 100 -34 128C-16 142 16 142 34 128C60 100 84 60 86 10L86 -36C86 -80 62 -112 0 -112Z',W,EO)),
  profile=(P('M10 -160C-80 -160 -120 -100 -120 -10L-140 170H100L60 100L0 -60Z',W),P('M100 -130C80 -170 50 -184 10 -184C-90 -186 -142 -110 -138 -10C-134 70 -140 120 -168 168C-100 236 80 232 132 176C124 160 110 150 84 152C50 160 20 130 2 96C-14 60 -16 -10 0 -50C16 -86 50 -108 88 -108Z',W))),
 over=dict(three=L('M-128 120C-70 176 60 190 136 136M-120 40C-112 80 -96 110 -72 132',G_,8),front=L('M-130 126C-70 178 70 178 130 126M-116 40C-108 84 -92 112 -66 134',G_,8),profile=L('M-138 120C-90 180 40 194 112 160M-126 40C-116 84 -96 120 -62 140',G_,8)),
 body=(CO,strap),collar=none,sleeve=CO,cuff=W,trousers=C['night'],shoe=W)
CREW=dict(coach=COACH,tall=TALL,beard=BEARD,curls=CURLS,grey=GREY,scarf=SCARF)
