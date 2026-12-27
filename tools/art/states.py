"""Three quiet states: no connection, nobody has joined yet, and a page that is not there. print.py writes them."""
from people import *
def write(name,vb,title,*k): return svg(vb,title,*k)
def lead(name,pts,col=C['ink'],w=16):
    """A plain wire in one colour, like the coach's own lead."""
    return part(name,L(smooth(pts),col,w),caps=True)
MOODS.update( # two faces only these scenes need: eyes on something low
 eyeing=('open',(-9,9),.04,9,(16,10),(16,14),'grimace'))
def turn(cx,cy,rx,ry,a0,a1,n):
    """Points along an oval, from one angle to another."""
    return [(cx+rx*math.cos(math.radians(a0+(a1-a0)*i/n)),cy+ry*math.sin(math.radians(a0+(a1-a0)*i/n))) for i in range(n+1)]
def unplugged():
    begin('unplugged')
    cx,cy,cz=372,432,.96
    coach=dict(mood='shouting',face='left',tilt=4,legs='stand',
      L=dict(e=(-250,196),w=(-268,-40),h='open',turn=-104,flip=True,s=1.15),
      R=dict(e=(236,250),w=(92,350),h='grip',turn=186,flip=True),held=clipboard('translate(-14 324) rotate(-7)'))
    ox,oy,oz=796,470,.72
    other=dict(mood='eyeing',face='right',tilt=-5,at=(-16,-160),shrug=18,L=dict(e=(-206,226),w=(-214,392),h='point',turn=84,s=1.25),R=dict(e=(222,170),w=(112,-24),h='cup',turn=-128,flip=True,s=1.05))
    other['face']='left'
    x,y=cup_at(coach,(cx,cy),cz)
    wall=part('wall',P('M560 812H1000V1200H560Z',C['deep']),P('M548 790H1000V818H548Z','#fff'))
    pop=part('pop',L('M754 902L738 880M750 992L734 1014M744 946H730',C['sun'],10),o=(760,946),caps=True)
    return write('unplugged','0 0 1000 1200','The coach talks on, but the cable behind her is out of its socket',
      person(BEARD,'player-2',other,t=f'translate({ox} {oy}) scale({oz})'),wall,socket('translate(826 946) scale(1.6)'),
      person(COACH,'coach',coach,t=f'translate({cx} {cy}) scale({cz})'),
      lead('trunk',[(x,y),(x+84,y+78),(x+122,y+250),(x+78,y+470),(x+90,y+640),(516,1040),(560,1068),(596,1040),(606,1002)]),plug('translate(658 965) rotate(-36) scale(2)'),pop)
def clothes(w,L_,R_,hem=350,up=0):
    """What a person wears, with nobody in it. L_ and R_ are the elbow and the end of each empty sleeve."""
    B,R=torso(w.wide,up,hem);o='';cu=''
    for m,a in((-1,L_),(1,R_)):
        o+=arm('sleeve',w,m,dict(e=a[0],w=a[1]),up)
        cu+=f'<rect x="-10" y="-34" width="26" height="68" rx="7" fill="{w.cuff}" transform="translate({f(a[1][0])} {f(a[1][1])}) rotate({f(ang(*a))})"/>'
    neck=P('M-60 -8C-50 30 50 30 60 -8L56 -16H-56Z',C['ink'],'opacity=".35"') if w is CURLS else ''
    seam=''.join(L('M'+re.search(r'([-\d.]+ [-\d.]+)(C[^C]*Z)$',r).expand(r'\1\2')[:-1],C['ink'],5,'opacity=".28"') for r in R) if w.sleeve==w.body[0] else ''
    return part('clothes',neck,o,shadowed(B,w.body[0]),w.body[1](w.wide,up,hem),*[P(r,w.sleeve) for r in R],seam,w.collar(w.wide,up),cu,o=(0,0),caps=True)
def seat(name,x,F,col,on='',front='',r=0,k=1.3):
    """A chair from the front. (0,0) is the floor between its legs. `on` hangs over its back, `front` lies on the seat."""
    leg=L('M-104 -210L-122 -8M104 -210L122 -8M-112 -92H112',C['ink'],15)
    post=L('M-84 -420V-200M84 -420V-200',C['ink'],15)
    back=shadowed('M-104 -432C-60 -446 60 -446 104 -432C116 -428 118 -300 104 -294C60 -284 -60 -284 -104 -294C-118 -300 -116 -428 -104 -432Z',col,7,8)
    top=shadowed('M-118 -226H118C138 -226 140 -190 118 -188H-118C-140 -190 -138 -226 -118 -226Z',col,7,8)
    return part(name,post,back,on,leg,top,front,t=f'translate({x} {F}) rotate({r}) scale({k})',o=(0,0),caps=True)
def specs(t): return part('glasses','<g fill="none" stroke="#fff" stroke-width="9"><circle cx="-37" cy="0" r="30"/><circle cx="37" cy="0" r="30"/><path d="M-7 -4Q0 -10 7 -4M-66 -6L-60 34M66 -6L60 34"/></g>',t=t,caps=True)
def bag(t): return part('bag',L('M-54 0C-40 -150 -10 -220 6 -250C20 -190 44 -90 54 0',C['night'],13),shadowed('M-66 -8H66L58 84C56 96 48 100 38 100H-38C-48 100 -56 96 -58 84Z',C['night'],7,8),P('M-66 -8H66L62 34C30 48 -30 48 -62 34Z',C['deep']),f'<circle cx="0" cy="42" r="8" fill="{C["sun"]}"/>',t=t,o=(0,-250),caps=True)
def mug(t): return part('mug',L('M28 -44C56 -48 56 -10 26 -14',W,11),P('M-32 -62H32L26 0H-26Z',W),P('M-32 -62H32L31 -50H-31Z',HAIR['umber']),t=t,caps=True)
def headset(t,c,p):
    """The kit's headset with the same flat shadow the clothes have, so a white one shows on white."""
    return g(L('M-96 0C-110 -130 -50 -170 0 -170C50 -170 110 -130 96 0',C['ink'],17,'opacity=".2" transform="translate(12 14)"')+f'<path d="M-126 -20H-70V64H-126ZM70 -20H126V64H70Z" fill="{C["ink"]}" opacity=".2" transform="translate(12 14)"/>'+headset_prop('',c,p),t=t)
def shawl(): # a long scarf, thrown over one side
    return part('scarf',shadowed('M-128 -20C-90 -66 90 -66 128 -20C140 40 96 74 40 80L66 300C40 316 -14 318 -44 302L-54 84C-104 72 -140 36 -128 -20Z',W,8,10),L('M-104 6C-60 46 50 50 110 4M-4 96L6 250M-30 108L-22 220',G_,8),t='',caps=True)
def chairs():
    begin('empty-chairs');F=640
    wear=lambda w,l,r,t='translate(0 -432) scale(.66)',more='',**k:g(clothes(w,l,r,**k),more,t=t)
    deep_hood=P('M-70 -8C-50 40 50 40 70 -8L60 -26H-60Z','#167a56')
    k=dict(k=1.14)
    return write('empty-chairs','0 90 1830 580','Five empty chairs in a row, each with a headset',
      seat('chair-1',184,F,C['sky'],wear(SCARF,((-196,206),(-192,350)),((196,206),(192,350)),more=shawl()),headset('translate(-58 -250) scale(.4)',K,CO)+bag('translate(110 -210) scale(.8)'),r=0,**k),
      seat('chair-2',550,F,C['sun'],wear(BEARD,((-206,190),(-196,330)),((226,180),(270,310)),more=deep_hood),headset('translate(22 -240) rotate(-90) scale(.4)',W,CO),r=-3,**k),
      seat('chair-3',906,F,C['mint'],wear(TALL,((-190,200),(-184,356)),((190,200),(184,356)))+specs('translate(0 -352) scale(.7)'),headset('translate(46 -244) rotate(-8) scale(.34)',W,C['mint']),**k),
      seat('chair-4',1264,F,C['coral'],wear(CURLS,((-216,160),(-276,270)),((168,214),(150,370)),'translate(8 -426) rotate(9) scale(.66)')+headset('translate(84 -376) rotate(14) scale(.38)',W,C['sun']),'',r=7,**k),
      seat('chair-5',1628,F,C['deep'],wear(GREY,((-188,210),(-180,364)),((188,210),(180,364))),headset('translate(-40 -252) scale(.4)',K,C['sun'])+mug('translate(72 -228) scale(.86)'),**k))
def loose():
    begin('loose-plug')
    return write('loose-plug','40 90 950 410','A loose plug, and a duck that looks the other way',
      part('trunk',L('M250 474H350A116 116 0 1 0 234 358A116 116 0 0 0 350 474M438 474A116 116 0 1 0 322 358A116 116 0 0 0 438 474',C['ink'],22),caps=True),plug('translate(178 474) rotate(180) scale(2.6)'),duck('translate(756 486) scale(3.5)'))
ALL={'unplugged':unplugged,'empty-chairs':chairs,'loose-plug':loose}
