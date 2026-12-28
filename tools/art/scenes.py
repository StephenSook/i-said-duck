"""The joke in two shapes, the coach alone, and one player three times. Each function gives back one finished drawing."""
from people import *
COL=[C['white'],CO,C['sky'],C['mint'],C['night']]
def splitter(x,y,a): return part('splitter',P('M-30 -15H4L34 -26C42 -26 44 -20 44 -14V14C44 20 42 26 34 26L4 15H-30Z',C['ink']),L('M20 -18V18',CO,8),t=f'translate({x} {y}) rotate({a})',caps=True)
def crowd(row,Z):
    """row: (who, name, pose, (x,y)) in drawing order."""
    return [person(w,n,p,t=f'translate({x} {y}) scale({z or Z})') for w,n,p,(x,y),z in row]
hip=lambda m:dict(e=(m*246,236),w=(m*138,384),z='back')
def wide():
    begin('joke-wide');Z=.64
    boss=dict(mood='shouting',legs='hips',L=dict(e=(-262,190),w=(-236,-30),h='point',turn=-92,flip=True,s=1.2),
      R=dict(e=(216,268),w=(96,350),h='grip',turn=188,flip=True),held=clipboard('translate(-10 316) rotate(-8)'))
    cz=.92;cx,cy=310,500
    p1=dict(mood='sure',legs='hips',tilt=-5,L=hip(-1),R=dict(e=(236,190),w=(196,8),h='point',turn=-86,s=1.2))
    p2=dict(mood='brace',hem=430,shrug=34,tilt=5,at=(4,-118),L=dict(e=(-272,-50),w=(-158,-258),h='over',turn=14,s=1.05),R=dict(e=(276,-50),w=(166,-258),h='over',turn=166,flip=True,s=1.05))
    p3=dict(mood='awe',view='front',legs='hips',L=dict(e=(-276,96),w=(-312,-152),h='open',turn=-108,flip=True),R=dict(e=(262,150),w=(256,-92),h='point',turn=-122,flip=True,s=1.15))
    p4=dict(mood='puzzled',face='left',legs='hips',tilt=-7,shrug=22,L=dict(e=(-206,262),w=(-84,84),h='cup',turn=-62,s=1.05),R=dict(e=(232,262),w=(318,96),h='open',turn=-34,flip=True,s=1.2))
    p5=dict(mood='happy',legs='hips',tilt=3,L=dict(e=(-190,262),w=(-130,400),z='back'),R=dict(e=(212,226),w=(206,40),h='point',turn=-40,s=1.15))
    at={1:(676,712),2:(985,872),3:(1236,748),4:(1508,770),5:(1748,742)}
    end={i:cup_at(p,at[i],Z,'left') for i,p in((1,p1),(2,p2),(3,p3),(4,p4),(5,p5))}
    S0=(676,140);E=end
    W_=[('wire-1',[S0,(750,72),(957,35),(1096,183),(951,247),(700,214),(622,290),(600,400),(580,540),E[1]],COL[0]),
        ('wire-2',[S0,(728,261),(1142,254),(1150,134),(1098,81),(1026,36),(853,102),(730,215),(890,480),(884,620),(858,740),E[2]],COL[1]),
        ('wire-3',[S0,(877,172),(964,118),(1088,59),(1251,51),(1380,122),(1350,201),(1222,192),(1112,370),(1112,520),E[3]],COL[2]),
        ('wire-4',[S0,(748,112),(841,65),(1027,159),(1146,217),(1354,123),(1478,84),(1593,200),(1525,249),(1410,64),(1540,48),(1629,168),(1649,257),(1630,340),(1604,520),E[4]],COL[3]),
        ('wire-5',[S0,(779,82),(977,211),(1141,96),(1390,221),(1538,288),(1701,234),(1645,81),(1714,44),(1865,186),(1740,370),(1664,480),(1664,590),E[5]],COL[4])]
    wv,n=weave(W_)
    mic=(cx+cz*127,cy-cz*41)
    trunk=cable('trunk',[mic,(486,482),(508,400),(500,270),(536,170),(650,150)],C['ink'],16,3)
    row=[(SCARF,'player-5',p5,at[5],0),(GREY,'player-4',p4,at[4],0),(TALL,'player-1',p1,at[1],0),(CURLS,'player-3',p3,at[3],0),(BEARD,'player-2',p2,at[2],0)]
    return (svg('0 0 2000 1125','One wire leaves the coach and splits into five tangled wires, one for each player. One player has a duck on their head',
      person(COACH,'coach',boss,t=f'translate({cx} {cy}) scale({cz})'),part('players',*crowd(row,Z)),trunk,wv,splitter(668,142,-18),duck('translate(1240 512) rotate(-4) scale(2.1)')))
def tall():
    begin('joke-tall');Z=.78;Y=.87
    boss=dict(mood='shouting',legs='hips',tilt=-3,L=dict(e=(-240,200),w=(-206,-20),h='point',turn=-88,flip=True,s=1.2),hem=640,R=dict(e=(248,232),w=(138,390),z='back'))
    cz=.92;cx,cy=276,404
    p1=dict(mood='sure',face='left',tilt=5,hem=640,L=dict(e=(-190,240),w=(-186,10),h='point',turn=-96,flip=True,s=1.15),R=None)
    p3=dict(mood='awe',view='front',hem=640,L=dict(e=(-250,150),w=(-216,-86),h='point',turn=-62,s=1.12),R=dict(e=(268,10),w=(198,-196),h='cup',turn=-112,s=1.1))
    p5=dict(mood='happy',tilt=3,hem=640,L=None,R=dict(e=(190,236),w=(170,50),h='point',turn=-80,s=1.05))
    p2=dict(mood='brace',shrug=34,tilt=5,at=(4,-118),L=dict(e=(-262,-50),w=(-158,-258),h='over',turn=14,s=1.05),R=dict(e=(270,-50),w=(166,-258),h='over',turn=166,flip=True,s=1.05))
    p4=dict(mood='puzzled',face='left',tilt=-7,R=dict(e=(200,250),w=(66,92),h='fist',turn=-122,s=1.05),L=None)
    at={1:(194,900),2:(352,1226),3:(560,905),4:(770,1210),5:(896,880)}
    z={1:Z,2:Y,3:Z,4:Y,5:Z};po={1:p1,2:p2,3:p3,4:p4,5:p5}
    E={i:cup_at(po[i],at[i],z[i],'right' if i==3 else 'left') for i in po}
    S0=(610,120)
    W_=[('wire-1',[S0,(791,67),(892,165),(892,270),(780,318),(655,290),(530,340),(422,436),(334,610),E[1]],COL[0]),
        ('wire-2',[S0,(700,152),(800,226),(889,248),(982,191),(944,64),(810,54),(738,136),(668,216),(638,314),(566,392),(488,464),(430,562),(410,640),(350,770),(236,900),(172,1010),(196,1100),E[2]],COL[1]),
        ('wire-3',[S0,(672,186),(800,206),(929,176),(986,274),(960,400),(776,500),(766,640),(762,756),(722,820),(680,800),E[3]],COL[2]),
        ('wire-4',[S0,(1004,111),(1001,257),(904,359),(710,319),(720,420),(820,500),(806,640),(800,800),(856,960),E[4]],COL[3]),
        ('wire-5',[S0,(634,200),(684,262),(742,292),(840,287),(930,368),(960,520),(846,590),(812,672),E[5]],COL[4])]
    wv,n=weave(W_)
    trunk=cable('trunk',[(cx+cz*127-3,cy-cz*47),(440,384),(484,318),(492,220),(530,150),(586,128)],C['ink'],16,3)
    who={1:TALL,2:BEARD,3:CURLS,4:GREY,5:SCARF}
    row=[(who[i],f'player-{i}',po[i],at[i],z[i]) for i in(1,5,3,4,2)]
    return (svg('0 0 1080 1350','One wire leaves the coach and splits into five tangled wires, one for each player. One player has a duck on their head',
      person(COACH,'coach',boss,t=f'translate({cx} {cy}) scale({cz})'),part('players',*crowd(row,Z)),trunk,wv,splitter(600,124,-14),duck('translate(566 634) rotate(-4) scale(1.94)')))
def solo_coach():
    begin('coach')
    pose=dict(mood='shouting',legs='hips',lean=-.09,tilt=5,at=(24,-170),L=dict(e=(-276,166),w=(-232,-56),h='grip',turn=-84,s=1.15,holds=''),R=dict(e=(250,214),w=(396,84),h='point',turn=-26,s=1.3),
      before=clipboard('translate(-262 -232) rotate(-14) scale(1.2)'),held=whistle('translate(2 238)'))
    return (svg('0 0 1200 1000','A coach in mid-sentence, pointing, with a plan on a clipboard',person(COACH,'coach',pose,t='translate(556 440) scale(1.02)')))
def solo_player():
    begin('player')
    sweat=part('sweat',P('M176 -300C190 -276 192 -262 178 -256C164 -254 160 -270 176 -300ZM222 -244C244 -232 250 -220 240 -210C226 -204 218 -216 222 -244ZM136 -350C142 -326 140 -314 128 -312C116 -314 118 -330 136 -350Z','#fff'),t='translate(10 -30)',o=(180,-260))
    a=dict(mood='listening',tilt=-9,at=(10,-174),legs='hips',L=dict(e=(-262,150),w=(-160,-84),h='cup',turn=-62,s=1.1),R=dict(e=(216,280),w=(104,392),h='grip',turn=176,flip=True,s=1.05),held=tablet('translate(-10 350) rotate(-7) scale(1.2)'))
    b=dict(mood='sure',tilt=-9,at=(-4,-178),legs='hips',L=hip(-1),R=dict(e=(262,270),w=(196,96),h='thumb',turn=-112,s=1.15))
    c=dict(mood='caught',tilt=8,at=(4,-150),shrug=30,legs='hips',L=dict(e=(-282,-90),w=(-176,-296),h='over',turn=6,s=1.05),R=dict(e=(250,224),w=(300,44),h='open',turn=-72,s=1.15),top=sweat)
    return (svg('0 0 2100 1100','One player three times: listening, caught out, and sure',*[person(CURLS,n,p,t=f'translate({x} 540)') for n,p,x in(('player-listening',a,362),('player-sure',b,1676),('player-caught',c,1030))]))
ALL={'joke-wide':wide,'joke-tall':tall,'coach':solo_coach,'player':solo_player}
