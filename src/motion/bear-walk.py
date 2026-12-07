# /// script
# requires-python = ">=3.12"
# dependencies = ["cairosvg==2.9.1", "numpy==2.5.5", "pillow==13.0.0", "scipy==1.18.1", "svgpathtools==1.8.0"]
# ///
"""Render the entrance to assets/img/bear-walk.webp and build/bear-walk.kra."""
import io
import math
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from typing import NamedTuple
from xml.etree import ElementTree as ET

import cairosvg
import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, maximum_filter1d
from svgpathtools import parse_path

root=Path(__file__).resolve().parents[2]
def curve(v,k,p):return PchipInterpolator(k,p)(np.clip(v,k[0],k[-1]))

W=1120   # ширина холста
X0=555   # место, где медвежонок садится
source=(root/'src/bear.svg').read_text()
shape={p.get('id'):re.findall(r'[MCLZ][^MCLZ]*',p.get('d')) for p in ET.fromstring(source) if p.get('d')}
O=shape['silhouette']; C=shape['coat']
def end(cmd): return ' '.join(cmd.strip().split()[-2:])
def part(a,i,j): return 'M '+end(a[i-1])+' '+''.join(a[i:j+1])
def reverse(path): return parse_path(path).reversed().d()
def P(string):
    return 'M '+string
def cubic(x):return parse_path(x)
# Each pair of pencil lines connects the same two anatomical landmarks.
# Shared endpoints keep the coat continuous as a paw clears the floor.
def sample(s,n):
    if not isinstance(s,str): return np.repeat(np.array([s]),n,axis=0)
    p=cubic(s)
    if not len(p): return sample(tuple(map(float,s.strip().split()[1:])),n)
    z=[seg.point(t) for seg in p for t in np.linspace(0,1,max(3,int(seg.length()/1.4)+2))]
    a=np.array([[v.real,v.imag] for v in z]); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(a,axis=0),axis=1))]
    return np.array([np.interp(np.linspace(0,d[-1],n),d,a[:,i]) for i in [0,1]]).T
def count(s):
    if not isinstance(s,str):return 2
    return max(3,round(cubic(s).length()/1.6)+1)
def strip(s,w,kind='body'):
    n=max(count(s),count(w))
    return (sample(s,n),sample(w,n),kind)
def headpart(s):
    a=sample(s,count(s)); return a,a,'head'
def head(a,angle=31,scale=.91):
    t=np.deg2rad(angle); mat=np.array([[np.cos(t),np.sin(t)],[-np.sin(t),np.cos(t)]])
    return ((a-[215,155])@mat)*scale+[260,210]
def headxy(cmd):
    x,y=map(float,end(cmd).split()); a=head(np.array([x,y]));return f'{a[0]} {a[1]}'
# A second leg is behind the elbow. Both share the exact seated outline.
seam='331.83 249.67 C 326 267 315 295 307.73 314.27'
outerseam='344.8 228.86 Q 336 241 331.83 249.67 C 326 267 315 295 307.73 314.27'
so=strip; hp=headpart
# Draw the lower limb directly from the seated sign. The foot stays rigid.
# Only the upper leg changes angle between the two poses.
def fore_stand(a):
    y=a[:,1]
    dx=curve(y,[300,330,370,405,430],[6,13,12,4,0])
    dy=curve(y,[300,350,380,425],[42,30,17,0])
    return a+np.stack([dx,dy],axis=1)
def hind_stand(a):
    y=a[:,1]
    dx=curve(y,[320,359,375,398,420,435,484],[-72,-72,-78,-94,-111,-111,-111])
    dy=curve(y,[320,359,375,398,423],[-22,-26,-25,-17,0])
    return a+np.stack([dx,dy],axis=1)
def traced(s,fn,tag):
    a=sample(s,count(s));return (a,fn(a),tag)
def fore(s):return traced(s,fore_stand,'fore')
def forepaw(s):return traced(s,fore_stand,'fore/paw')
def hind(s):return traced(s,hind_stand,'hind/paw')
def point(a):return f'{a[0]:.4f} {a[1]:.4f}'
def endpoint(s,fn):
    return point(fn(np.array([[float(v) for v in end(s).split()]]))[0])
def F(i):return endpoint(C[i],fore_stand)
class LimbContour:
    """A chain of cubics. Articulate its handles, then draw the curve."""
    def __init__(self, seated, points, attachment, kind='hind', fore_mix=None):
        self.points = np.asarray(points, dtype=float)
        self.attachment = np.asarray(attachment, dtype=float)
        self.kind = kind
        self.fore_mix = None if fore_mix is None else np.asarray(fore_mix, dtype=float)
        assert len(points) == len(attachment)
        t = np.linspace(0, 1, 65)[:, None]
        self.basis = np.hstack(((1-t)**3, 3*t*(1-t)**2, 3*t*t*(1-t), t**3))
        self.walk = self.draw(self.points)
        # Match the seated drawing by distance along the curve.
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(self.walk, axis=0), axis=1))]
        ref = sample(seated, max(count(seated), len(d)))
        param = d / d[-1]
        self.seated = np.column_stack([np.interp(param, np.linspace(0, 1, len(ref)), col) for col in ref.T])

    def draw(self, points):
        assert (len(points) - 1) % 3 == 0
        curves = [self.basis @ points[i:i+4] for i in range(0, len(points)-1, 3)]
        return np.concatenate([curves[0]] + [c[1:] for c in curves[1:]])

class Flank(LimbContour):
    """Connect the planted heel to the moving pelvis with a shared tangent."""
    def draw(self, points):
        heel, sole_handle, rump = points
        run = heel[0] - rump[0]
        rise = heel[1] - rump[1]
        radius = np.clip(.34*run, 7, 26)
        ankle = heel - [radius, .19*rise]
        # Match the sole at one end and the vertical back tangent at the other.
        sole = sole_handle - heel
        sole = sole / np.linalg.norm(sole)
        tangent = np.array([-.18*(ankle[0]-rump[0]), -.24*rise])
        controls = np.array([
            heel, heel + .56*radius*sole, ankle - .53*tangent, ankle,
            ankle + tangent, rump + [0, .56*rise], rump,
        ])
        return super().draw(controls)

def flank(seated, heel, rump, width, kind='hind'):
    hx, hy = heel
    return Flank(seated, [heel, (hx-width,hy), rump], [1,1,0], kind)

OUT=[
 flank(part(O,1,3),(69.12,483.82),(-33,329),36),
 so(part(O,4,9),P('-33 329 C -33 257 30 202 103 202 C 151 202 189 219.5 '+headxy(O[9])),'back'),
 hp(part(O,10,24)),
 so(P(outerseam), P(headxy(O[24])+' Q 324 345 '+F(50)), 'fore'),
 fore(reverse(part(C,48,50))),
 forepaw(reverse(part(C,47,47))),
 forepaw(P(end(C[46])+' Q 362 464 356.8 468.07')),
 forepaw(part(O,32,33)),
 so(part(O,34,34),P('273.44 473.78 C 260 471 249 435 236 407 Q 225 379 214 381 C 193 385 170 387 147 378 C 142 395 123 413 120 428 C 126 435 158 447 155.01 474.05')),
 hind(part(O,35,35))]
COAT=[
 flank(part(C,1,2),(64.36,473.56),(-20,329),24),
 so(part(C,3,6),P('-20 329 C -20 264 36 212 104 212 C 151 212 197 231 229 211 Q 243 202 '+headxy(C[6])),'back'),
 hp(part(C,7,27)),
 so(part(C,28,30),P(headxy(C[27])+' C 330 320 321 331 319 344'),'fore'),
 so(P(seam),P('319 344 Q 316 353 '+F(50)),'fore'),
 fore(part(C,51,52)),
 forepaw(part(C,53,66)),
 # The inner wrist leaves the heel on the logo's tangent, and the elbow
 # turns into the belly without lifting the whole rib cage with the toes.
 LimbContour(part(C,67,73), [
     (272.8,456.03),(270.7,440),(237,367),(225,370),
 ], [1,1,.15,.11], 'fore'),
 LimbContour(part(C,74,74), [
     (225,370),(205,375),(175,379),(150,366),
 ], [.11,.046,.24,.24], 'body', fore_mix=[1,1,0,0]),
 LimbContour(part(C,75,76), [
     (150,366),(143,343),(118,331),(98,346),
 ], [.24,.24,.24,.24]),
 LimbContour(part(C,77,78), [
     (98,346),(122,337),(148,352),(145,374),
 ], [.24,.24,.24,.24]),
 LimbContour(part(C,79,80), [
     (145,374),(143,394),(123,405),tuple(hind_stand(np.array([[229.11,426.53]]))[0]),
 ], [.24,.24,.84,1]),
 hind(part(C,81,96))]
# The far side uses a complete forepaw of the same volume; its overlap is
# decided by the foreground silhouette, not by narrowing the visible stroke.
def copied(points, transform):
    return transform(points)*.985+[40,-3]
def mapcurve(s,t,fn,tag):
    n=max(count(s),count(t))
    return sample(s,n),fn(sample(t,n)),tag
def farpoint(i):
    return point(copied(np.array([list(map(float,end(C[i]).split()))]),fore_stand)[0])
FF='farfore'
start=farpoint(50);finish=farpoint(71)
FC=[so(part(C,31,33),P(headxy(C[30])+' C 332 323 341 330 '+start),FF),
    mapcurve(part(C,34,45),part(C,51,65),lambda a:copied(a,fore_stand),FF),
    mapcurve(part(C,46,50),part(C,66,71),lambda a:copied(a,fore_stand),FF),
    so(P('307.73 314.27 C 315 295 326 267 331.83 249.67'),P(finish+' Q 265 308 '+headxy(C[30])),FF)]
FO=[so(part(O,25,30),P(headxy(O[24])+' C 354 346 353 398 372 412 Q 404 435 393 458 Q 384 472 337 470'),FF),
    so(P(end(O[30])+' L 290 464 L 275 335 Q 279 270 344.8 228.86'),P('337 470 C 305 468 306 422 282 388 L 239 327 Q 283 304 '+headxy(O[24])),FF)]
# First sample below the jaw and the knuckle where the toe arc begins.
COAT_EDGE = (3, 6, 0)
INK_EDGE = (3, 5, 0)
far_knuckle = round((len(FC[1][1])-1) * cubic(part(C,51,52)).length() / cubic(part(C,51,65)).length())
FAR_EDGE = (0, 1, far_knuckle)

# The far hind paw mirrors the rounded toe and its two short creases.
def hindfar(a):return hind_stand(a)*[.985,.985]+[40,-4]
HC=[LimbContour(P('131 336 Q 176 326 188 375 L 197 421'),[
    (78,318),(110,297),(153,308),(171,341),
    (187,369),(173,390),hindfar(np.array([[229.11,426.53]]))[0],
 ],[0,0,.2,.26,.34,.72,1],'farhind'),
    mapcurve(P('197 421 Q 198 436 213 438 Q 234 443 226 456 Q 217 466 169 458'),part(C,81,96),hindfar,'farhind/paw'),
    flank(P('169 458 C 154 452 160 426 153 400 Q 136 372 131 336'),hindfar(np.array([[175.36,473.56]]))[0],(78,318),25,'farhind')]
HO=[so(P('125 332 Q 177 317 196 368 L 204 416 Q 205 427 218 430 Q 244 440 234 459 Q 228 474 162 467 Q 149 452 151 420 Q 150 377 125 332'),P('73 310 Q 147 289 174 326 C 204 351 196 390 163 419 Q 153 434 174 439 Q 206 451 187 467 Q 167 479 110 469 Q 74 468 77 449 Q 89 409 70 385 Q 42 345 73 310'),'farhind')]
def clamp(x): return np.clip(x,0,1)
def smooth(x):
 x=clamp(x);return x*x*(3-2*x)
FPS=24
CYCLE=1.38          # секунды между двумя постановками одной лапы
STRIDE=211.         # путь корпуса за полный цикл, в координатах знака
FORE_STANCE=.53     # короткая опора удерживает запястье под плечом
HIND_STANCE=.625
HIND_LAST_PLANT=-69. # положение задней опорной лапы, когда таз начинает садиться
FORE_REACH=0.
HIND_REACH=-15.
STOP=3.08
BRAKE=.72
SIT0=STOP-.11      # таз начинает опускаться
SITDUR=.90
FRONTLAG=.20       # грудь и передние лапы отстают от таза
LOOK0=STOP+.20     # голова поднимается последней
LOOKDUR=1.02
FINAL=math.ceil((LOOK0+LOOKDUR)*FPS)+1
PEN=10.4           # толщина контура, как у знака
def clock(f):
 t=f/FPS
 cruise=STOP-BRAKE
 if t<cruise: c=t/CYCLE
 else:
    q=clamp((t-cruise)/BRAKE);c=cruise/CYCLE+BRAKE/CYCLE*(q-.5*q*q)
 return t,c
class Paw(NamedTuple):
    x: float
    lift: float
    roll: float
    toe_contact: float


def foot(c, phase, front, last_fore=False):
    stance = FORE_STANCE if front else HIND_STANCE
    reach = FORE_REACH if front else HIND_REACH
    heel_strike = -4. if front else -7.
    toe_off = 15. if front else 24.
    u = (c + phase) % 1
    x = reach + STRIDE * (.5 * stance - u)

    # In stance x cancels the travel of the body: the footprint stays put.
    # At contact the heel lands first. The whole paw bears weight before push-off.
    if u < stance:
        contact = u / stance
        roll = heel_strike * (1 - smooth(contact / .19)) + toe_off * smooth((contact - .60) / .40)
        return Paw(x, 0., roll, 1.)

    swing = (u - stance) / (1 - stance)
    step = STRIDE
    clearance = 23. if front else 28.
    if last_fore:
        stop_cycle = clock(FINAL)[1]
        takeoff = stop_cycle - ((stop_cycle + phase) % 1 - stance)
        if c >= takeoff:
            # A short last step puts the far paw beside the planted near one.
            # Both endpoints are footprints in page coordinates.
            landing = stop_cycle - .018
            start_x = STRIDE * (takeoff - stop_cycle - stance / 2) + reach
            target_x = 15.
            travel = STRIDE * (c - stop_cycle)
            if c >= landing:
                flat = smooth((c - landing) / (stop_cycle - landing))
                return Paw(target_x - travel, 0., heel_strike * (1 - flat), 1.)
            swing = (c - takeoff) / (landing - takeoff)
            x = start_x - travel
            step = target_x - start_x
            clearance *= .74

    # Ease the world-space paw from one footprint to the next. The toes
    # release last, hang briefly below the wrist, then reach for the ground.
    x += step * smooth(swing)
    lift = -clearance * math.sin(math.pi * swing)**1.5 * (1 + .14 * math.cos(math.pi * swing))
    roll = (toe_off + 6 * smooth(swing / .23)
            - (toe_off + 9 - heel_strike) * smooth((swing - .23) / .57)
            + 3 * smooth((swing - .80) / .20))
    return Paw(x, lift, roll, 1 - smooth(swing / .22))


def round_fore_edge(points, start, knuckle, strength):
    """Fair the posed outline from shoulder to toes, keeping its outer envelope."""
    distance = np.r_[0., np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    # A uniform arc-length grid makes the rounding independent of the SVG's
    # sampling density. The toe creases begin beyond the end of the fade.
    begin, end = max(0., distance[start]-9), distance[knuckle]
    along = np.arange(max(0., begin-55), min(distance[-1], end+60), 1.)
    guide = np.column_stack([np.interp(along, distance, axis) for axis in points.T])
    rounded = gaussian_filter1d(guide, 16., axis=0, mode='nearest')
    tangent = np.gradient(rounded, axis=0)
    normal = np.column_stack((tangent[:, 1], -tangent[:, 0]))
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    # Carry enough volume through each bend to clear the original edge.
    inset = np.maximum(0., np.sum((guide-rounded)*normal, axis=1))
    clearance = gaussian_filter1d(maximum_filter1d(inset, 41), 5.)
    shift = rounded + clearance[:, None]*normal - guide
    weight = strength * smooth((distance-begin)/18) * smooth((end+25-distance)/25)
    return points + weight[:, None] * np.column_stack([np.interp(distance, along, d) for d in shift.T])


def fit_back_to_neck(back, neck):
    """Rotate and scale the back about the rump to meet the posed neck."""
    rump = back[-1]
    chord = back[0] - rump
    target = neck - rump
    length_sq = chord @ chord
    along = (chord @ target) / length_sq
    across = (chord[0]*target[1] - chord[1]*target[0]) / length_sq
    transform = np.array([[along, across], [-across, along]])
    return (back - rump) @ transform + rump


def frame(f):
 t,c=clock(f)
 sit=smooth((t-SIT0)/SITDUR)                 # таз
 sitFront=smooth((t-SIT0-FRONTLAG)/SITDUR)   # грудь, передние лапы, шея
 q=clamp((t-LOOK0)/LOOKDUR)
 look=1+2.6*(q-1)**3+1.6*(q-1)**2            # с небольшим перелётом и возвратом
 settle=math.sin(math.pi*clamp((t-SIT0-.62)/.62))**2  # осадка после касания
 walking=1-sit
 offset=(c-clock(FINAL)[1])*STRIDE
 stop_cycle=clock(FINAL)[1]
 nearphase=(FORE_STANCE/2+FORE_REACH/STRIDE-stop_cycle)%1
 hind_phase=(HIND_STANCE/2+(HIND_REACH-HIND_LAST_PLANT)/STRIDE-stop_cycle)%1
 loc={
    'fore':foot(c,nearphase,True),
    'farfore':foot(c,nearphase+.5,True,last_fore=True),
    'hind':foot(c,hind_phase,False),
    'farhind':foot(c,hind_phase+.5,False),
 }
 # Pitch from the transfer of load between forequarters and hindquarters.
 # The head follows the shoulder with a small delay.
 load=2*math.pi*(c+nearphase)
 # Плечи и таз поднимаются над каждой опорной лапой: два равных подъёма за цикл.
 # Одна волна за цикл давала хромоту на ближнюю заднюю лапу.
 mid=math.pi*FORE_STANCE
 shoulder=-6.1*math.cos(2*(load-mid))+1.2*math.cos(load-.72)
 hind_load=2*math.pi*(c+hind_phase)
 hip=-5.1*math.cos(2*(hind_load-math.pi*HIND_STANCE))+.9*math.cos(hind_load+.59)
 stretch=2.1*math.sin(2*(load-mid)+.6)
 # Transfer from the walking neck movement to the full back as the chest starts to rise.
 back_fit=smooth((t-SIT0)/FRONTLAG)
 edge_strength=1-smooth(sitFront/.8)  # Return to the logo curves as the chest settles.
 def path(sections, front_edge=None):
    coords=[]
    tags=[]
    for section in sections:
      shaped=isinstance(section,LimbContour)
      if shaped:
        b=section.points; a=b; tag=section.kind
      else:
        a,b,tag=section
      tag, _, part_name = tag.partition('/')
      tags.append(tag)
      if tag=='head':
        center=np.array([215.,155.])+(np.array([260.,210.])-[215.,155.])*(1-sitFront)
        scale=1-.09*(1-sitFront)
        ang=np.deg2rad((30+2.8*math.sin(2*(load-mid)-1.1)+.9*math.sin(load-.9))*(1-look))
        m=np.array([[math.cos(ang),math.sin(ang)],[-math.sin(ang),math.cos(ang)]])
        v=(a-[215,155])@m*scale+center
        v[:,1]+=walking*(-4.6*math.cos(2*(load-mid)-.5)+.8*math.cos(load-.94))
      else:
        bx=b[:,0];by=b[:,1]; front=smooth((bx-155)/100)
        frontMix=front if tag in ('body','back') else float('fore' in tag)
        if shaped and section.fore_mix is not None:
            frontMix=section.fore_mix
        z=clamp((by-(296+4*frontMix))/(132-7*frontMix))
        e=.30
        legw=np.where(z<e,z*z/(2*e),z-e/2)/(1-e/2)
        if tag=='back':
            legw=np.zeros_like(by)
        elif part_name=='paw':
            legw=np.ones_like(by)
        if shaped:
            legw=np.where(np.isnan(section.attachment),legw,section.attachment)
        fore=loc['farfore' if tag=='farfore' else 'fore'];hind=loc['farhind' if tag=='farhind' else 'hind']
        dx=(hind.x*(1-frontMix)+fore.x*frontMix)*legw
        lift=hind.lift*(1-frontMix)+fore.lift*frontMix
        dy=lift*legw+(1-legw)*(shoulder*front+hip*(1-front))
        # Both ends of the dorsal curve share the pelvis timing. The neck
        # joint below carries the whole curve as the head rises.
        if tag=='body':
            local=(sit*(1-front)+sitFront*front)[:,None]
        else:
            local=sitFront if 'fore' in tag else sit
        v=b*(1-local)+a*local
        # The shoulder blade follows the reaching forelimb. The paws remain
        # anchored because this motion is confined to the upper leg and chest.
        shoulder_slide=.07*fore.x*frontMix*smooth((by-280)/66)
        v[:,0]+=walking*(dx+(1-legw)*((2*front-1)*stretch+shoulder_slide))
        v[:,1]+=dy*walking
        # A paw rolls as one volume; digits and heel do not stretch apart.
        pad=(129+(38 if tag=='farhind' else 0))*(1-frontMix)+(332+(35 if tag=='farfore' else 0))*frontMix
        heel=pad-(73*(1-frontMix)+52*frontMix)
        ground=470 if tag in ('farhind','farfore') else 479
        # Пятка поднимается вокруг носка, носок — вокруг пятки: стопа не уходит под землю.
        # Наклоняется только сама стопа. Голень над ней лишь подтягивается вверх: если поворачивать
        # её вместе со стопой, середина лапы уезжает вперёд и сзади получается ступенька.
        angle=np.radians(hind.roll*(1-frontMix)+fore.roll*frontMix)*walking
        paw=angle*smooth((by-388)/36)
        # The forepaw rolls at the wrist; its elbow stays with the chest.
        joint_height=301+57*frontMix
        shank=angle*smooth((by-joint_height)/(424-joint_height))**1.55
        if part_name=='paw':
            paw=shank=angle
        elif shaped or tag=='back':
            joint_weight = np.where(np.isnan(section.attachment), 1., legw) if shaped else legw
            paw *= joint_weight
            shank *= joint_weight
            if shaped:
                rigid=section.attachment==1
                paw=np.where(rigid,angle,paw)
                shank=np.where(rigid,angle,shank)
        # The ball of the foot is the pivot at push-off. Keep the distal
        # toes against the floor until the pad releases into the swing.
        contact=hind.toe_contact*(1-frontMix)+fore.toe_contact*frontMix
        toe_flex=(angle>0)*contact*smooth((bx-pad+3)/18)*smooth((by-ground+42)/25)
        paw=paw*(1-toe_flex)
        shank=shank*(1-toe_flex)
        rx=bx-np.where(angle>=0,pad,heel);ry=by-ground
        v[:,0]+=rx*(np.cos(paw)-1)-ry*np.sin(paw)
        v[:,1]+=rx*np.sin(shank)+ry*(np.cos(paw)-1)
        # Rear hock folds forward and front elbow folds back at toe-off.
        v[:,0]+=lift*(.24*frontMix-.38*(1-frontMix))*np.sin(np.pi*legw)*walking
        # The haunch folds and takes the rear toes off the ground during the tuck.
        v[:,1]-=(9 if tag=='farhind' else 27)*np.sin(np.pi*sit)*(1-frontMix)*legw
        if shaped:
            v=section.draw(v)
            blend=sitFront if 'fore' in tag else sit
            if section.fore_mix is not None:
                blend=sit+(sitFront-sit)*section.draw(section.fore_mix[:,None])
            v+=blend*(section.seated-section.walk)
      v[:,1]=484+(v[:,1]-484)*(1-.022*settle)
      v[:,0]+=offset+X0
      coords.append(v)
    # Bring the neck and cheek to the rotating head before outlining them.
    for i,tag in enumerate(tags):
       if tag!='head' or len(sections)<2:continue
       for j,anchor,reverse_side in [(i+1,coords[i][-1],False),(i-1,coords[i][0],True)]:
          if not 0<=j<len(coords):continue
          border=coords[j][::-1] if reverse_side else coords[j]
          distance=np.r_[0,np.cumsum(np.linalg.norm(np.diff(border,axis=0),axis=1))]
          shift=(1-smooth(distance/48))[:,None]*(anchor-border[0])
          if tags[j]=='back' and back_fit>0:
              shift=(1-back_fit)*shift + back_fit*(fit_back_to_neck(border,anchor)-border)
          border+=shift
    xy=np.concatenate(coords)
    if front_edge is not None and edge_strength > 0:
       shoulder_section, wrist_section, wrist_sample = front_edge
       starts = np.r_[0, np.cumsum([len(p) for p in coords])]
       xy = round_fore_edge(xy, starts[shoulder_section], starts[wrist_section]+wrist_sample, edge_strength)
    return 'M'+' '.join(f'{x:.2f},{y:.2f}' for x,y in xy)+'Z'
 def ink(sections, col, front_edge=None):
    return f'<path d="{path(sections, front_edge)}" fill="{col}"/>'
 navy='#061839';cream='#FAF2EB'
 outer=ink(OUT,navy,INK_EDGE)
 coat=ink(COAT,cream,COAT_EDGE)
 far_hind=ink(HC,cream)
 far_fore=ink(FC,cream,FAR_EDGE)
 far=ink(HO,navy)+far_hind+ink(FO,navy)+far_fore
 near=outer+coat
 for key,col in [('eye',navy),('eye-glint',cream)]:
    seg=shape[key];near+=ink([hp(''.join(seg))],col)
 def svg(body):return f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="512" viewBox="0 0 {W} 512">{body}</svg>'
 if f>=FINAL: # preserve original Béziers at rest
    near=f'<g transform="translate({X0} 0)">'+''.join(ET.tostring(p,encoding='unicode') for p in ET.fromstring(source) if p.get('d'))+'</g>'
    far=''
 return svg(far),svg(near),svg(coat),svg(outer),svg(far_hind+far_fore)
def render(s):
 return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=s.encode()))).convert('RGBA')
def render_frame(f):
    far,near,fur,outer,farCoat=map(render,frame(f))
    if f<FINAL:
       # In the folded haunch the cream paths change their order. Trace the
       # outside of the fur through those frames to retain the logo's pen width.
       furmask=np.asarray(fur)[:,:,3].copy()
       omask=np.asarray(outer)[:,:,3].copy()
       def dist(m):
          a=(m>127).astype(np.uint8)
          return distance_transform_edt(a)-distance_transform_edt(1-a)
       fx,fy=np.meshgrid(np.arange(fur.width),np.arange(fur.height))
       t,c=clock(f);sit=smooth((t-SIT0-FRONTLAG)/SITDUR)
       bx=fx-X0-(c-clock(FINAL)[1])*STRIDE
       # Contour width tapers toward the ground. Keep the original nose and eye.
       region=np.maximum(1-smooth((bx-175)/40),smooth((fy-348)/38)*(1-smooth((bx-344)/30)))
       # Follow the outer pen edge around the chest, including the neck join.
       region=np.maximum(region,smooth((fy-310)/26)*(1-smooth((bx-379)/23)))
       region=np.maximum(region,smooth((fy-348)/36))
       w=region*(1-smooth((sit-.84)/.16))
       # У знака линия на крупе и внизу спины толще: повторяем это, чтобы в конце контур не менялся скачком.
       width=PEN-1.2*smooth((fy-400)/70)+3.0*(1-smooth((bx-110)/130))*smooth((fy-215)/90)*(1-smooth((fy-300)/170))
       d=dist(omask)*(1-w)+(dist(furmask)+width)*w
       mask=Image.fromarray(np.uint8(clamp(gaussian_filter(d,.95)+.5)*255))
       # Preserve the exact antialias when the contour is outside the correction.
       mask=Image.composite(mask,outer.getchannel('A'),Image.fromarray(np.uint8(clamp(w*8)*255)))
       corrected=Image.new('RGBA',near.size,(6,24,57));corrected.putalpha(mask)
       corrected=Image.alpha_composite(corrected,fur)
       # Eye and catchlight are included in near. Replace only the drawing area.
       near=Image.composite(corrected,near,Image.fromarray(np.uint8(clamp(w*12)*255)))
       behindInk=Image.new('RGBA',near.size,(6,24,57))
       farEdge=gaussian_filter(dist(np.asarray(farCoat)[:,:,3].copy()),.9)+PEN-1.6
       behindInk.putalpha(Image.fromarray(np.uint8(clamp(farEdge+.5)*255)))
       traced=Image.alpha_composite(behindInk,farCoat)
       far=Image.blend(traced,far,float(smooth((sit-.94)/.06)))
    return far, near


def build(work, stage):
    # Krita imports a TVPaint exposure sheet from <name>.csv and <name>.frames/.
    layers = work / 'bear-walk.frames'
    layers.mkdir(parents=True, exist_ok=True)
    film = []
    web_size = (round(W * 300 / 512), 300)  # 2× at the largest size on the site.
    for i in range(FINAL + 1):
        far, near = render_frame(i)
        far.save(layers / f'far{i:03}.png')
        near.save(layers / f'near{i:03}.png')
        pose = Image.alpha_composite(far, near)
        left, top, right, bottom = pose.getbbox()
        assert 0 < left < right < W and 0 < top < bottom < 512, (i, pose.getbbox())
        film.append(pose.resize(web_size, Image.Resampling.LANCZOS))

    # The website plays the entrance once, then shows the inline SVG and blinks.
    times = [round(i * 1000 / FPS) for i in range(len(film) + 1)]
    durations = [stop - start for start, stop in zip(times, times[1:])]
    webp = stage / 'bear-walk.webp'
    film[0].save(
        webp, save_all=True, append_images=film[1:], duration=durations, loop=1,
        quality=90, method=6, background=(0, 0, 0, 0),
    )

    total = len(film) + FPS  # Hold the last drawing for one second in the editor.
    sheet = work / 'bear-walk.csv'
    with sheet.open('w', encoding='utf-8') as output:
        output.write(
            'UTF-8, TVPaint, "CSV 1.0"\n'
            'Project Name, Width, Height, Frame Count, Layer Count, Frame Rate, Pixel Aspect Ratio, Field Mode\n'
            f'"Ummka", {W}, 512, {total}, 2, {FPS}, 1, Progressive\n'
            '#Layers, "Ummka", "Far paws"\n#Density, 1, 1\n'
            '#Blending, "Color", "Color"\n#Visible, 1, 1\n'
        )
        for i in range(total):
            drawing = min(i, FINAL)
            output.write(f'#{i:05}, "near{drawing:03}.png", "far{drawing:03}.png"\n')

    resources = stage / 'krita-resources'
    resources.mkdir()
    kra = stage / 'bear-walk.kra'
    subprocess.run([
        'krita', '--resource-location', str(resources), '--export',
        '--export-filename', str(kra), str(sheet),
    ], check=True)
    if not kra.is_file() or kra.stat().st_size == 0:
        raise RuntimeError('Krita did not export the animation')

    kra.replace(stage.parent / kra.name)
    webp.replace(root / 'assets' / 'img' / webp.name)
    print(f'{len(film)} drawings at {FPS} fps, {times[-1]} ms, {web_size[0]} × {web_size[1]}')


if __name__ == '__main__':
    build_dir = Path(__file__).resolve().parent / 'build'
    build_dir.mkdir(exist_ok=True)
    with TemporaryDirectory(prefix='render-', dir=build_dir) as staging:
        stage = Path(staging)
        work = Path(os.environ.get('UMMKA_MOTION_TMP', staging)).resolve()
        build(work, stage)
