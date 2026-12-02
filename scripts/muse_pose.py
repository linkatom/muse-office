"""Shared short-step foot planting and mitten IK for the approved Muse skeleton."""
from dataclasses import dataclass
from bisect import bisect_left
from math import atan2, ceil, cos, degrees, pi, radians, sin

import numpy as np
from mathutils import Quaternion, Vector

X, Y, Z = [Vector(v) for v in ((1,0,0),(0,1,0),(0,0,1))]
I = Quaternion()
SCALE = .82
SIDES = (('L',1),('R',-1))


def smooth(x):
    a=min(1,max(0,x))
    return a*a*(3-2*a)


def fade(t,a,b):
    return smooth((t-a)/(b-a))


def mix(a,b,u):
    return a*(1-u)+b*u


def rot(axis,degrees):
    return Quaternion(axis,radians(degrees))


@dataclass
class Mark:
    center: Vector
    yaw: float


def mark(x,y,yaw):
    return Mark(Vector((x,y,0)),yaw)


class Route:
    """Alternating footprints. A foot remains in world space until its next lift."""
    def __init__(self,start,step_time,count,waypoints,rig,ease_stops=False):
        self.start=start;self.dt=step_time;self.count=count
        self.points=waypoints;self.rig=rig;self.ease_stops=ease_stops
        self.marks={tag:[(-2,self.step(tag,0))] for tag,_ in SIDES}
        for k in range(count):
            tag=SIDES[k%2][0]
            self.marks[tag].append((k,self.step(tag,min((k+1.40)/count,1) if k<count-2 else 1)))

    def at(self,u):
        for (a,src),(b,dst) in zip(self.points,self.points[1:]):
            if u<=b:
                v=min(1,max(0,(u-a)/(b-a)))
                distance=v
                if self.ease_stops:
                    # Ease into/out of the walking segment over one footfall.
                    ramp=min(.22,1/((b-a)*self.count))
                    if v<ramp: distance=v*v/(2*ramp)
                    elif v>1-ramp: distance=1-ramp-(1-v)**2/(2*ramp)
                    else: distance=v-ramp/2
                    distance/=1-ramp
                return Mark(src.center.lerp(dst.center,distance),mix(src.yaw,dst.yaw,smooth(v)))
        return self.points[-1][1]

    def step(self,tag,u):
        m=self.at(u);yaw=rot(Z,m.yaw);sole=self.rig.soles[tag]
        pad=m.center + yaw @ (SCALE*sole)
        pad.z=.090
        orientation=yaw
        ankle=pad+yaw @ (SCALE*(self.rig.bind['foot.'+tag]-sole))
        return ankle,orientation

    def sample(self,t):
        clock=min(self.count,max(0,(t-self.start)/self.dt))
        pose=self.at(clock/self.count)
        feet={};weight=0
        for tag,sign in SIDES:
            previous=self.marks[tag][0][1]
            for index,current in self.marks[tag][1:]:
                if clock<=index: break
                if clock<index+1:
                    f=min(1,max(0,(clock-index-.10)/.80))
                    u=f**3*(10+f*(-15+6*f))
                    lift=sin(pi*f)**2
                    position=previous[0].lerp(current[0],u)
                    position.z+=.026*lift
                    feet[tag]=(position,previous[1].slerp(current[1],u) @ rot(X,2.3*lift*sin(2*pi*f)))
                    weight=-sign*lift
                    break
                previous=current
            if tag not in feet: feet[tag]=previous
        wave=sin(pi*clock)**2 if 0<clock<self.count else 0
        return pose,feet,weight,wave


class CurvedRoute(Route):
    """One footfall clock for a whole walk, with tangent-aligned quadratic bends."""
    def __init__(self,points,start_yaw,rig,step_time,corner):
        def heading(direction):
            return degrees(atan2(direction.x,-direction.y))
        samples=[]
        cost=0.0
        def append(p,direction):
            nonlocal cost
            yaw=heading(direction)
            prior=samples[-1][1].yaw if samples else start_yaw
            yaw=prior+(yaw-prior+180)%360-180
            if samples:
                distance=(p-samples[-1][1].center).length
                if distance<1e-5:return
                # Inside a tight bend, shorten the stride while the feet turn.
                cost+=max(distance/.185,abs(yaw-prior)/17)
            samples.append((cost,Mark(p.copy(),yaw)))
        append(points[0],points[1]-points[0])
        for a,b,c in zip(points,points[1:],points[2:]):
            incoming=b-a;outgoing=c-b
            trim=min(corner,.45*incoming.length,.45*outgoing.length)
            left=b-incoming.normalized()*trim;right=b+outgoing.normalized()*trim
            append(left,incoming)
            for j in range(1,17):
                t=j/16
                near=left.lerp(b,t);far=b.lerp(right,t)
                append(near.lerp(far,t),far-near)
        append(points[-1],points[-1]-points[-2])
        self.distances=[v/cost for v,_ in samples]
        self.poses=[p for _,p in samples]
        self.start_offset=(start_yaw-self.poses[0].yaw+180)%360-180
        count=max(3,ceil(cost)+1)
        super().__init__(0,step_time,count,[],rig)

    def at(self,u):
        u=max(0,min(1,u))
        ramp=min(.20,1/self.count)
        if u<ramp:progress=u*u/(2*ramp)
        elif u>1-ramp:progress=1-ramp-(1-u)**2/(2*ramp)
        else:progress=u-ramp/2
        progress/=1-ramp
        i=min(len(self.poses)-1,max(1,bisect_left(self.distances,progress)))
        t=(progress-self.distances[i-1])/(self.distances[i]-self.distances[i-1])
        a,b=self.poses[i-1:i+1]
        yaw=mix(a.yaw,b.yaw,t)+self.start_offset*(1-fade(u*self.count,0,2))
        return Mark(a.center.lerp(b.center,t),yaw)


class Plush:
    def __init__(self,rig,clear_animation=True):
        self.rig=rig
        self.bind={b.name:b.head_local.copy() for b in rig.data.bones}
        self.rest={b.name:b.matrix_local.to_quaternion() for b in rig.data.bones}
        self.palms={};self.soles={};self.mitten_vertices={}
        lower=next(o for o in rig.children if o.name.startswith('圆肚连短腿') and '绒尖' not in o.name)
        pts=np.array([v.co[:] for v in lower.data.vertices])
        for tag,sign in SIDES:
            hand=next(o for o in rig.children if o.name.startswith('绒手.'+tag) and ' · ' not in o.name)
            vertices=np.array([v.co[:] for v in hand.data.vertices])
            self.palms[tag]=Vector(vertices.mean(0))
            self.mitten_vertices[tag]=vertices-np.array(self.bind['hand.'+tag])
            sole=pts[(pts[:,0]*sign>.10)&(pts[:,2]<.0015)].mean(0)
            self.soles[tag]=Vector((sole[0],sole[1],0))
        if clear_animation:
            rig.animation_data_clear()
        self.last={}

    def begin(self,origin,yaw):
        self.origin=origin;self.yaw=rot(Z,yaw)
        self.rig.location=origin;self.rig.rotation_euler.z=radians(yaw)
        self.turns={'root':I};self.heads={'root':self.bind['root']}

    def local(self,world):
        return (self.yaw.inverted() @ (world-self.origin))/SCALE

    def world(self,local):
        return self.origin + self.yaw @ (local*SCALE)

    def bone(self,name,q,head=None):
        pb=self.rig.pose.bones[name];parent=pb.parent.name
        offset=self.bind[name]-self.bind[parent]
        neutral=self.heads[parent]+self.turns[parent] @ offset
        self.heads[name]=head if head is not None else neutral
        rest=self.rest[name]
        local=rest.inverted() @ self.turns[parent].inverted() @ q @ rest
        if name in self.last: local.make_compatible(self.last[name])
        pb.rotation_quaternion=local.normalized();self.last[name]=local.copy()
        pb.location=rest.inverted() @ (self.turns[parent].inverted() @ (self.heads[name]-neutral))
        self.turns[name]=q

    def torso(self,weight,wave,lean,head_tilt,look,drop=0):
        # Keep the stuffed belly at bind height. The walk has a small rise on
        # the passing foot, and only a slight lateral transfer.
        hips=rot(Y,.60*weight) @ rot(Z,-.50*weight)
        shift=Vector((.010*weight,0,drop+.004*wave))
        self.bone('pelvis',hips,self.bind['pelvis']+shift)
        chest=rot(X,lean) @ rot(Y,-.45*weight)
        self.bone('spine',hips.slerp(chest,.50))
        self.bone('chest',chest)
        head=rot(Z,look) @ rot(X,head_tilt) @ rot(Y,-.2*weight)
        self.bone('neck',chest.slerp(head,.40));self.bone('head',head)

    def legs(self,feet,sitting=(0,0),land=(1,1),swing=0):
        for j,(tag,sign) in enumerate(SIDES):
            thigh,shin,foot=(n+'.'+tag for n in ('thigh','shin','foot'))
            hip=self.heads['pelvis']+self.turns['pelvis'] @ (self.bind[thigh]-self.bind['pelvis'])
            ankle_world,sole_q=feet[tag]
            ankle=self.local(ankle_world)
            # The pad sets the footprint. Limit rotation of the broad upper leg
            # so that the walk cannot pull the crotch and belly into the foot.
            knee=self.bind[shin]+.30*(hip-self.bind[thigh])+.70*(ankle-self.bind[foot])
            thigh_q=(self.bind[shin]-self.bind[thigh]).rotation_difference(knee-hip)
            shin_q=(self.bind[foot]-self.bind[shin]).rotation_difference(ankle-knee)
            thigh_q=I.slerp(thigh_q,min(1,radians(5)/max(thigh_q.angle,1e-7)))
            shin_q=I.slerp(shin_q,min(1,radians(3)/max(shin_q.angle,1e-7)))
            foot_q=self.yaw.inverted() @ sole_q
            if land[j]<1:
                # FK while suspended. Pelvis, knees and ankles travel together;
                # the planted foot takes over only once the pad reaches the rug.
                bend=sitting[j]
                upper=rot(X,-64*bend+sign*.7*swing*bend)
                lower=rot(X,-8*bend+sign*2.2*swing*bend)
                pad=rot(X,9*bend+sign*1.2*swing*bend)
                k=hip+upper @ (self.bind[shin]-self.bind[thigh])
                a=k+lower @ (self.bind[foot]-self.bind[shin])
                knee=k.lerp(knee,land[j]);ankle=a.lerp(ankle,land[j])
                thigh_q=upper.slerp(thigh_q,land[j]);shin_q=lower.slerp(shin_q,land[j])
                foot_q=pad.slerp(foot_q,land[j])
            self.bone(thigh,thigh_q);self.bone(shin,shin_q,knee);self.bone(foot,foot_q,ankle)

    def arms(self,commands,walk):
        for tag,sign in SIDES:
            clav,upper,fore,hand=(n+'.'+tag for n in ('clavicle','upper_arm','forearm','hand'))
            self.bone(clav,self.turns['chest'])
            shoulder=self.heads[clav]+self.turns[clav] @ (self.bind[upper]-self.bind[clav])
            a=self.bind[fore]-self.bind[upper];b=self.bind[hand]-self.bind[fore]
            mitten=self.palms[tag]-self.bind[hand]
            neutral=self.turns['chest'] @ rot(X,4.6*sign*walk)
            qa=neutral;qb=neutral @ rot(X,-2.5);qh=qb
            goal,strength,tip=commands[tag]
            if strength>0:
                pole=Vector((sign*.27,.18,-1))
                resting=shoulder+qa @ a+qb @ (b+mitten)
                palm=resting.lerp(self.local(goal),strength)
                # Iterate the wrist position and the contact pad together so
                # an edge can be supported without folding the mitten back.
                hand_aim=mitten.rotation_difference(tip)
                for _ in range(7):
                    delta=palm-hand_aim @ mitten-shoulder;d=delta.normalized()
                    reach=min(a.length+b.length-.0001,max(abs(a.length-b.length)+.001,delta.length))
                    along=(a.length**2-b.length**2+reach**2)/(2*reach)
                    side=(pole-d*pole.dot(d)).normalized()
                    elbow=shoulder+d*along+side*max(0,a.length**2-along**2)**.5
                    q1=a.rotation_difference(elbow-shoulder)
                    q2=(q1 @ b).rotation_difference(shoulder+d*reach-elbow) @ q1
                    wrist_bend=(q2 @ mitten).rotation_difference(tip)
                    limit=min(1,radians(23)/max(wrist_bend.angle,1e-8))
                    hand_aim=I.slerp(wrist_bend,limit) @ q2
                blend=smooth(strength/.22)
                qa=qa.slerp(q1,blend);qb=qb.slerp(q2,blend);qh=qh.slerp(hand_aim,blend)
            self.bone(upper,qa);self.bone(fore,qb);self.bone(hand,qh)

    def key(self,f):
        r=self.rig
        for channel in ('location','rotation_euler'):r.keyframe_insert(data_path=channel,frame=f)
        for pb in r.pose.bones:
            if pb.name=='root':continue
            pb.keyframe_insert(data_path='rotation_quaternion',frame=f,group=pb.name)
            if pb.name.startswith(('pelvis','shin.','foot.')):
                pb.keyframe_insert(data_path='location',frame=f,group=pb.name)


