"""Four scenes from the kit: hero-wire, five-heads, doorway (wide, tall), straight-wires (wide, tall)."""
from people import *
import copy
# the mint page would swallow a mint hoodie, so his is the darker green there
BEARD_ON_MINT=copy.copy(BEARD);BEARD_ON_MINT.body=(MOSS,)+BEARD.body[1:];BEARD_ON_MINT.sleeve=MOSS
# one leg steps through the door, the other stays close, behind the wall
LEGS['lean']=(((-20,440),(-40,500),(-30,610)),((70,440),(232,352),(150,610)),(-1,1),'both')
from scenes import COL,splitter,crowd,hip
def wire(name,d,col,w=13,edge=4.5):
    """A wire from a ready path, built like kit.cable, for straight runs."""
    i=new_id()
    return part(name,f'<g stroke="{C["ink"]}" stroke-width="{f(w+2*edge)}"><path id="{i}" d="{d}"/></g><use href="#{i}" stroke="{col}" stroke-width="{f(w)}"/>').replace('<g data','<g fill="none" '+CAPS+' data',1)
def save(name,vb,title,*k): return svg(vb,title,*k)
def hero():
    begin('hero-wire')
    pose=dict(mood='sure',legs='hips',tilt=-7,at=(-2,-176),lean=-.04,L=hip(-1),R=dict(e=(286,190),w=(300,-20),h='fist',turn=-84,s=1.25))
    cx,cy,z=430,600,1.02
    hx,hy=cx+z*304,cy-z*96
    S0=(hx+14,hy-96)
    W_=[('wire-1',[S0,(hx-30,hy-190),(hx-90,hy-250),(hx-60,hy-330)],COL[0],-70),
        ('wire-2',[S0,(hx+0,hy-200),(hx+60,hy-270),(hx+30,hy-350)],COL[1],-100),
        ('wire-3',[S0,(hx+60,hy-190),(hx+40,hy-280),(hx+130,hy-330)],COL[2],-40),
        ('wire-4',[S0,(hx+90,hy-150),(hx+150,hy-220),(hx+230,hy-230)],COL[3],-10),
        ('wire-5',[S0,(hx+90,hy-112),(hx+176,hy-120),(hx+236,hy-62)],COL[4],30)]
    wv,n=weave([w[:3] for w in W_],w=17,edge=5)
    pl=''.join(plug(f'translate({f(p[-1][0]+32*math.cos(math.radians(a)))} {f(p[-1][1]+32*math.sin(math.radians(a)))}) rotate({a}) scale(1.55)',c) for _,p,c,a in W_)
    trunk=cable('trunk',[(hx+10,hy-80),(hx+14,hy+30),(hx+84,hy+130),(hx+96,hy+250),(hx+40,hy+370),(hx+70,hy+500),(hx+60,hy+660)],C['ink'],21,3)
    return save('hero-wire','0 0 1200 1080','A coach, very sure of herself, holds up one wire that is already splitting into five plugs',
      trunk,wv,pl,part('split',splitter(0,0,0),t=f'translate({f(hx+12)} {f(hy-92)}) rotate(-84) scale(1.2)'),person(COACH,'coach',pose,t=f'translate({cx} {cy}) scale({z})'))
    print('hero crossings',n)
def heads():
    begin('five-heads')
    P5=[(TALL,'player-1',dict(mood='sure',tilt=-6)),
        (BEARD_ON_MINT,'player-2',dict(mood='brace',view='front',shrug=30,at=(0,-110),L=dict(e=(-262,-10),w=(-160,-240),h='over',turn=14),R=dict(e=(262,-10),w=(160,-240),h='over',turn=166,flip=True))),
        (CURLS,'player-3',dict(mood='awe',tilt=6)),
        (GREY,'player-4',dict(mood='puzzled',view='profile',face='left',tilt=-7)),
        (SCARF,'player-5',dict(mood='listening',view='three',face='left',tilt=-8,R=dict(e=(262,150),w=(196,-70),h='cup',turn=-118,flip=True)))]
    return save('five-heads','0 0 1600 400','Five players hear the same words. Each face shows a different thought',
      part('players',*[person(w,n,p,t=f'translate({x} {y}) scale(.8)') for (w,n,p),x,y in zip(P5,(150,482,806,1090,1366),(352,356,348,352,346))]))
def door(name,vb,z,px,top,floor,x0,x1,wl,wr,hooks,hs):
    begin(name);W=C['deep'];who=copy.copy(CURLS);who.shoe=C['coral'];py=floor-664*z
    pose=dict(mood='caught',legs='lean',hem=430,shrug=14,tilt=12,at=(44,-158),lean=-.22,L=dict(e=(-160,240),w=(-180,60),z='back'),R=dict(e=(236,214),w=(300,70),h='point',turn=-24,s=1.2))
    hall=part('hall',P(f'M{x0} {top}H{x1}V{floor}H{x0}Z',C['sun']))
    light=part('light',P(f'M{x0} {floor}H{x1}L{x1+90} {floor+60}H{x0-90}Z',C['sun'],'opacity=".55"'))
    left=part('wall-left',P(f'M{wl} {top-90}H{x0}V{floor}H{wl}Z',W));right=part('wall-right',P(f'M{x0-4} {top-90}H{wr}V{floor}H{x1}V{top}H{x0-4}Z',W))
    fr=part('frame',shadowed(f'M{x0-34} {top-34}H{x1+34}V{floor}H{x1}V{top}H{x0}V{floor}H{x0-34}Z','#fff',7,9))
    xs=[h[0] for h in hooks];ys=[h[1] for h in hooks]
    box=[(min(xs),max(xs),ys[0])] if ys[0]==ys[-1] else [(x,x,y) for x,y in hooks]
    hk=''.join(shadowed(f'M{a-36} {y-28}H{b+36}V{y+28}H{a-36}Z',C['paper'],6,8) for a,b,y in box)
    for i,(x,y) in enumerate(hooks): # her own hook is the empty one, the other four headsets are the ones the crew wears
        w=(None,TALL,BEARD,GREY,SCARF)[i]
        hk+=(headset_prop(f'translate({x} {y+hs*152}) scale({hs})',w.headset,w.pad).replace('data-part="headset"',f'data-part="spare-{i}"',1) if i else '')+part('hook',L(f'M{x} {y-9}V{y+9}',C['coral'],15),caps=True)
    return save(name,vb,'One player leans round a doorway and points a teammate to the other side. Nobody is there. Four headsets still hang on their hooks',
      light,hall,person(who,'player-3',pose,t=f'translate({px} {f(py)}) scale({z})'),left,right,fr,part('hooks',hk),part('grip',g(hand('fingers',SKIN['deep']),t=f'translate({x0-32} {f(py+z*130)}) scale({-z*1.3} {z*1.3})')))
def door_wide(): return door('doorway','0 0 1600 1000',.74,490,120,930,460,960,60,1550,[(1068+i*103,300) for i in range(5)],.37)
def door_tall(): return door('doorway-tall','0 0 1080 1350',1,300,140,1270,240,800,30,1050,[(944,270+i*190) for i in range(5)],.54)
UP=lambda s=1.1:dict(e=(236,96),w=(166,-120),h='point',turn=-62,s=s)
def straight():
    begin('straight-wires');Z=.64
    boss=dict(mood='relieved',legs='hips',tilt=-6,at=(0,-176),L=dict(e=(-262,190),w=(-284,-20),h='point',turn=-62,flip=True,s=1.2),
      R=dict(e=(216,268),w=(96,350),h='grip',turn=188,flip=True),held=clipboard('translate(-10 316) rotate(-8)'))
    cz=.92;cx,cy=310,500
    p1=dict(mood='sure',legs='hips',tilt=-5,L=hip(-1),R=UP())
    p2=dict(mood='relieved',legs='hips',tilt=4,L=dict(e=(-226,250),w=(-24,176),h='relaxed',turn=-14),R=UP())
    p3=dict(mood='happy',view='front',legs='hips',held=duck('translate(-20 372) rotate(-4) scale(2.9)'),L=dict(e=(-240,270),w=(-40,360),h='relaxed',turn=4),R=UP())
    p4=dict(mood='relieved',legs='hips',tilt=-8,at=(0,-178),L=hip(-1),R=UP())
    p5=dict(mood='happy',legs='hips',tilt=3,L=dict(e=(-190,262),w=(-130,400),z='back'),R=UP())
    at={1:(676,712),2:(960,760),3:(1236,748),4:(1498,770),5:(1748,742)};po={1:p1,2:p2,3:p3,4:p4,5:p5}
    S0=(500,140);W_=[]
    for i in range(1,6):
        x,y=cup_at(po[i],at[i],Z,'left');ly=200-(i-1)*30
        W_.append(wire(f'wire-{i}',f'M{S0[0]} {S0[1]}C{S0[0]+40} {S0[1]} {S0[0]+30} {ly} {S0[0]+70} {ly}H{f(x-34)}Q{f(x)} {ly} {f(x)} {ly+34}V{f(y)}',COL[i-1]))
    trunk=cable('trunk',[(cx+cz*127,cy-cz*41),(462,474),(478,390),(446,260),(446,170),(490,140)],C['ink'],16,3)
    who={1:TALL,2:BEARD,3:CURLS,4:GREY,5:SCARF}
    return save('straight-wires','0 0 2000 1125','The same coach and five players. Five straight wires, and everybody points the same way',
      person(COACH,'coach',boss,t=f'translate({cx} {cy}) scale({cz})'),part('players',*crowd([(who[i],f'player-{i}',po[i],at[i],0) for i in(5,4,3,2,1)],Z)),trunk,part('wires',*W_),splitter(500,140,0))
def straight_tall():
    begin('straight-wires-tall');Z=.78;Y=.87
    boss=dict(mood='relieved',legs='hips',tilt=-3,L=dict(e=(-240,200),w=(-250,0),h='point',turn=-62,flip=True,s=1.2),hem=640,R=dict(e=(248,232),w=(138,390),z='back'))
    cz=.92;cx,cy=276,404
    U=lambda **k:dict(dict(e=(230,150),w=(172,-60),h='point',turn=-62,s=1.1),**k)
    p1=dict(mood='sure',view='front',tilt=2,hem=640,R=None,L=dict(e=(-190,240),w=(-232,26),h='point',turn=-62,flip=True,s=1.1))
    p3=dict(mood='happy',view='front',hem=640,L=None,R=U())
    p5=dict(mood='happy',tilt=3,hem=640,L=None,R=U(w=(150,-6),s=.98))
    p2=dict(mood='relieved',tilt=4,L=None,R=U())
    p4=dict(mood='relieved',view='front',tilt=-3,L=None,R=U())
    at={1:(208,900),2:(352,1226),3:(560,905),4:(770,1210),5:(892,880)};z={1:Z,2:Y,3:Z,4:Y,5:Z};po={1:p1,2:p2,3:p3,4:p4,5:p5}
    S0=(616,140);W_=[]
    for i in range(1,6):
        x,y=cup_at(po[i],at[i],z[i],'right' if i in(1,3,4) else 'left');W_.append(wire(f'wire-{i}',f'M{S0[0]+(i-3)*8} {S0[1]-(i-3)*2}L{f(x)} {f(y)}',COL[i-1]))
    trunk=cable('trunk',[(cx+cz*127-3,cy-cz*47),(456,392),(500,330),(498,190),(530,90),(600,76)],C['ink'],16,3)
    who={1:TALL,2:BEARD,3:CURLS,4:GREY,5:SCARF}
    return save('straight-wires-tall','0 0 1080 1350','The same coach and five players. Five straight wires, and everybody points the same way',
      person(COACH,'coach',boss,t=f'translate({cx} {cy}) scale({cz})'),part('players',*crowd([(who[i],f'player-{i}',po[i],at[i],z[i]) for i in(1,5,3,4,2)],Z)),trunk,part('wires',*W_),splitter(612,116,82),duck('translate(590 1346) rotate(-3) scale(2)'))
ALL={'hero-wire':hero,'five-heads':heads,'doorway':door_wide,'doorway-tall':door_tall,'straight-wires':straight,'straight-wires-tall':straight_tall}
