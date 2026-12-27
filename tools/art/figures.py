"""The people on the pages, posed with the kit: the coach three ways and over a card, and each of the five waiting, drawing, seeing, leaning on a card, and as a head in a circle.
Every drawing here is placed in the frame its page already uses, so a page never moves when a pose changes."""
from people import *
from scenes import COL,splitter,hip
# Faces only the pages need. Everybody here can blink, so the eyes stay open, or smile.
MOODS.update(
 reads=('open',(4,9),.3,11,(4,4),(0,0),'soft'),
 writes=('open',(6,9),.3,11,(6,2),(0,-4),'smirk'),
 hears=('open',(8,3),.12,11.5,(10,6),(-2,-2),'soft'),
 peeps=('open',(5,7),.1,11.5,(8,8),(0,0),'soft'),
 wonders=('open',(-8,-7),.08,11.5,(16,4),(4,-8),'smirk'),
 fond=('open',(9,8),.22,11.5,(6,6),(2,2),'smirk'),
 oops=('open',(7,2),.04,10,(14,14),(14,14),'grimace'),
 doubts=('open',(8,2),.26,11,(2,20),(-6,2),'squiggle'))
# ---- the coach. Her frame is 620 wide and 1500 tall. (100, 261) in it is the top right corner of the card she stands beside.
CX,CY,CZ=362,334,.885
def coach_at(pose): return person(COACH,'coach',pose,t=f'translate({CX} {CY}) scale({CZ})')
def strand(d,col,end,a,shut):
    """One of the five loose ends. (0,0) is the splitter. `shut` is the turn that folds it back into one line, for the opening."""
    line=f'<g fill="none" {CAPS}>'+L(d,C['ink'],15)+L(d,col,9)+'</g>'
    tip=plug(f'translate({f(end[0]+22*math.cos(math.radians(a)))} {f(end[1]+22*math.sin(math.radians(a)))}) rotate({a}) scale(1.05)',col)
    return f'<g data-part="strand" style="--shut:{shut}deg"><g class="sway">{line}{tip}</g></g>'
def wire(node,trunk,t='',turn_=-96):
    """One wire, a splitter and five loose ends. A page may fold and sway the ends, so they never share a layer."""
    ends=[('M0 0C-6 -40 -4 -66 14 -86C28 -102 36 -112 34 -132',(34,-132),-88,0),
          ('M0 0C-2 -44 -40 -62 -46 -96C-48 -110 -42 -120 -40 -132',(-40,-132),-84,20),
          ('M0 0C-14 -46 -64 -40 -84 -76C-94 -92 -98 -96 -108 -104',(-108,-104),-140,44),
          ('M0 0C-24 -40 -76 -26 -104 -46C-120 -56 -134 -58 -148 -58',(-148,-58),182,68),
          ('M0 0C-28 -20 -66 -8 -96 -2C-114 1 -124 5 -134 10',(-134,10),154,86)]
    n=f'translate({node[0]} {node[1]})'
    return part('wire',trunk,*[g(strand(d,c,e,a,s),t=n) for (d,e,a,s),c in zip(ends,COL)],g(splitter(0,0,0),t=f'{n} rotate({turn_}) scale(.95)'),t=t)
def coach_says():
    # The first page. The same drawing as hero-wire in scenes2.py, turned to face the words. Her wire goes down behind her, never over the card.
    pose=dict(mood='sure',face='left',legs='stand',tilt=7,at=(2,-176),lean=.04,R=hip(1),L=dict(e=(-262,190),w=(-292,-52),h='fist',turn=-96,flip=True,s=1.2))
    wx,wy=CX-292*CZ,CY-52*CZ
    node=(wx-2,wy-112)
    back=cable('trunk',[(node[0]+2,node[1]+14),(wx+4,wy-20),(wx+36,wy+70),(wx+84,wy+170),(wx+68,wy+330),(wx+88,wy+620),(wx+150,wy+900)],C['ink'],15,2)
    return wire(node,back)+coach_at(pose)
BOARD='translate(4 318) rotate(7)'
def coach_listens():
    return coach_at(dict(mood='hears',face='left',legs='stand',tilt=-8,at=(-8,-174),R=dict(e=(262,150),w=(164,-88),h='cup',turn=-118,flip=True,s=1.1),
      L=dict(e=(-228,264),w=(-104,352),h='grip',turn=-8,s=1.12),held=clipboard(BOARD)))
def pen(tip,back): return P(taper([tip,((tip[0]*3+back[0])/4,(tip[1]*3+back[1])/4)],[2,6],2),C['ink'])+P(taper([((tip[0]*3+back[0])/4,(tip[1]*3+back[1])/4),back],[7,8],2),C['sun'])
def coach_rewrites():
    return coach_at(dict(mood='writes',face='left',legs='stand',tilt=-5,at=(-6,-172),R=dict(e=(250,262),w=(166,250),h='fist',turn=172,flip=True,s=1.08,under=pen((-34,318),(132,132))),
      L=dict(e=(-230,264),w=(-118,362),h='grip',turn=-8,s=1.12),held=clipboard('translate(-18 322) rotate(-5) scale(1.14)')))
# On a phone: her head over the top edge of the card, down to the nose. The frame is 650 by 250 and starts at (-130, -36). The edge is y = 214.
def peek(w,m,view='three',flip=True,x=345,y=164,z=.95): return g(head(w,m,view),t=f'translate({x} {y}) rotate(3) scale({-z if flip else z} {z})')
def peek_hand(): return part('hand',g(hand('fingers',SKIN['tan']),t='translate(470 208) rotate(90) scale(.86)'))
def peek_wire():
    """Her arm comes up behind the card and holds the same wire."""
    tr=cable('trunk',[(95,88),(112,128),(146,166),(182,204),(178,262)],C['ink'],11,1.5)
    a=P(limb([(150,310),(118,216)],[34,24]),C['sky'])
    h=part('hand',g(hand('fist',SKIN['tan']),t='translate(118 208) rotate(-102) scale(.74 -.74)'))+f'<rect x="-10" y="-27" width="20" height="54" rx="6" fill="{C["night"]}" transform="translate(119 212) rotate(-107)"/>'
    return part('arm-left',g(wire((0,0),''),t='translate(94 98) scale(.64)'),tr,a,h,caps=True)
# ---- the five. Their frame is 500 by 780 and starts at (-20, -130). The middle is x = 230.
WHO=dict(scarf=(SCARF,312,.86,4),beard=(BEARD,330,.84,1),tall=(TALL,306,.86,0),curls=(CURLS,318,.84,2),grey=(GREY,318,.86,3))
def loose_end(col,x,y):
    """A wire comes down from the coach and ends in a plug in a hand. It stays close to its own person, so in a tight row it never crosses the next face."""
    d=f'M{x+34} {y-500}C{x+58} {y-430} {x+4} {y-340} {x+24} {y-250}C{x+40} {y-180} {x-6} {y-140} {x-34} {y-70}C{x-58} {y-14} {x-56} {y} {x-30} {y}'
    return part('wire',f'<g fill="none">{L(d,C["ink"],20)}{L(d,col,12)}</g>',plug(f'translate({x+42} {y}) scale(1.3)',col),caps=True)
def phone(t): return part('phone',P('M-58 -132H58C72 -132 80 -124 80 -108V108C80 124 72 132 58 132H-58C-72 132 -80 124 -80 108V-108C-80 -124 -72 -132 -58 -132Z',C['ink']),P('M-53 -116H53C61 -116 64 -112 64 -104V104C64 112 61 116 53 116H-53C-61 116 -64 112 -64 104V-104C-64 -112 -61 -116 -53 -116Z','#fff'),f'<circle cx="34" cy="-62" r="22" fill="none" stroke="{C["ink"]}" stroke-width="8"/>',L('M-44 64C-48 20 -4 34 -10 -6',C['deep'],14),t=t,caps=True)
REST=lambda m:dict(e=(m*200,250),w=(m*176,440),h='relaxed',turn=90-m*4,flip=m<0,z='back')
def waits(who,face='left',tilt=0,mood='hears'):
    w,_,_,n=WHO[who];k=w.wide
    return dict(mood=mood,face=face,tilt=tilt,L=dict(e=(-196*k,258),w=(-198,66),h='fist',turn=-88,flip=True,s=1.05,under=loose_end(COL[n],-198,8)),R=REST(1))
def draws(who,tilt=-5):
    return dict(mood='reads',face='left',tilt=tilt,at=(-10,-168),held=phone('translate(48 252) rotate(5)'),R=dict(e=(236,250),w=(172,344),h='grip',turn=186,flip=True,s=1.02),
      L=dict(e=(-222,250),w=(-120,300),h='fist',turn=-14,s=1,under=pen((37,247),(-84,196))))
def poses(who):
    k=WHO[who][0].wide
    sees=dict(
     scarf=dict(mood='wonders',face='left',tilt=-6,L=dict(e=(-214,262),w=(-96,92),h='fist',turn=-58,s=1.05),R=REST(1)),
     beard=dict(mood='fond',face='left',tilt=-3,top=duck('translate(-112 246) scale(1.7)'),L=dict(e=(-250,330),w=(-206,268),h='relaxed',turn=6,s=1.15,z='mid'),R=REST(1)),
     tall=dict(mood='doubts',face='left',tilt=4,L=dict(e=(-250,176),w=(-186,-62),h='point',turn=-54,s=1.05),R=REST(1)),
     curls=dict(mood='oops',face='left',tilt=-5,shrug=26,L=dict(e=(-228,262),w=(-248,84),h='open',turn=-108,flip=True,s=1.02),R=dict(e=(228,262),w=(248,84),h='open',turn=-72,s=1.02)),
     grey=dict(mood='doubts',face='left',tilt=-7,at=(-8,-176),R=dict(e=(196,268),w=(-60,318),h='relaxed',turn=176,flip=True,z='mid'),L=dict(e=(-170,312),w=(-66,92),h='fist',turn=-68,flip=True,s=1.05)))[who]
    return dict(waits=waits(who,*dict(scarf=('left',-4),beard=('left',-5,'happy'),tall=('left',-3),curls=('left',-7,'happy'),grey=('left',-3))[who]),draws=draws(who,-6 if who!='tall' else 4),sees=sees)
def standing(who,pose):
    w,y,z,_=WHO[who];return person(w,who,dict(hem=640,**pose),t=f'translate(230 {y}) scale({z})')
def round_head(who):
    """For the little circle beside a seat number. The frame is 300 by 300."""
    w,_,_,_=WHO[who];top=dict(tall=26).get(who,0)
    return person(w,who,dict(mood='hears',face='left',hem=200),t=f'translate(150 {274+top}) scale(.67)')
# Leaning on the top edge of the answer. The frame is 460 by 430 and its bottom is the edge.
def leaning(who):
    w,_,_,_=WHO[who];d=lambda m,out=176:dict(e=(m*out,210),w=(m*(out-8),420))
    pose,y=dict(
     scarf=(dict(mood='hears',face='right',tilt=6,L=d(-1),R=d(1)),330),
     beard=(dict(mood='fond',face='right',tilt=4,L=d(-1,196),R=d(1,196)),346),
     tall=(dict(mood='doubts',face='left',tilt=-3,L=dict(e=(-236,150),w=(-178,-62),h='point',turn=-56,s=1.05),R=d(1)),378),
     curls=(dict(mood='happy',face='right',tilt=9,at=(4,-168),L=dict(e=(-226,170),w=(-118,62),h='fist',turn=-52,s=1.05),R=d(1)),340),
     grey=(dict(mood='doubts',face='left',tilt=-4,L=d(-1),R=d(1)),420))[who]
    return person(w,who,dict(hem=300,**pose),t=f'translate(230 {y}) scale(.86)')
def over_edge(who):
    w=WHO[who][0];s=SKIN[w.skin];hook=lambda x:part('hand',g(hand('fingers',s),t=f'translate({x} 428) rotate(90) scale(.92)'))
    return dict(scarf=hook(92)+hook(368),beard=hook(72)+duck('translate(336 432) scale(1.2)'),tall=hook(366),curls=hook(366),grey=hook(92)+hook(368))[who]
