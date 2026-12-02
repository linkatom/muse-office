"""Reusable Blender choreography for the three Muse outfits. Coordinates are Blender world units."""
from dataclasses import dataclass
from math import atan2, ceil, degrees, pi, sin, cos
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector, Matrix
sys.path.insert(0, str(Path(__file__).resolve().parent))
from muse_pose import Plush, Route, CurvedRoute, SCALE, SIDES, X, Z, fade, mark, rot

FPS = 30
INPUT_SETBACK = .11
V = Vector
def grip_direction(sign):
    return V((-sign*.27, -.93, -.14)).normalized()


@dataclass(frozen=True)
class Station:
    """Origin on the floor below the seated pelvis. Yaw zero looks toward -Y."""
    x: float
    y: float
    yaw: float = 0
    floor: float = 0

    def point(self, x, y, z=0):
        return V((self.x,self.y,self.floor)) + rot(Z,self.yaw) @ V((x,y,z))

    @property
    def exit(self):
        return self.point(1.03, -.06)


@dataclass(frozen=True)
class Dock(Station):
    """Origin on the floor below the document centre; yaw is the visitor's heading."""
    height: float = .738
    desktop: bool = False

    @property
    def stop(self):
        return self.point(0,.81 if self.desktop else .79)

    @property
    def surface(self):
        return self.point(0,0,self.height)


class Document:
    def __init__(self, obj, dock, frame=1):
        if obj.parent or obj.animation_data:
            raise ValueError('材料应为没有父对象、没有动画的道具根节点。')
        self.obj, self.dock, self.owner, self.last = obj, dock, None, frame
        self.rotation = None
        self.key(frame,dock.surface,rot(Z,dock.yaw))

    def key(self, frame, pos, rotation):
        if frame < self.last:
            raise ValueError('两位角色对同一份材料的操作时间重叠。')
        self.obj.rotation_mode='QUATERNION'
        self.obj.location=pos
        q=rotation.copy()
        if self.rotation is not None:q.make_compatible(self.rotation)
        self.rotation=q; self.obj.rotation_quaternion=q
        for name in ('location','rotation_quaternion'):
            self.obj.keyframe_insert(data_path=name,frame=frame)
        self.last=frame


class Performer:
    """Author a new editable take. An existing take stays in the file; old NLA tracks are preserved."""
    def __init__(self, rig, station, *, label='Muse 办公动作', frame=1, seated=True,
                 seat_height=.38, keyboard_height=.842, mouse_height=.8635, input_setback=INPUT_SETBACK):
        if rig.type!='ARMATURE' or rig.parent:
            raise ValueError('请使用独立的 Muse 骨架，角色服装继续挂在骨架上。')
        if bpy.context.scene.render.fps / bpy.context.scene.render.fps_base != FPS:
            raise ValueError('动作包使用 30 fps，请先设置场景帧率。')
        self.actor=Plush(rig,clear_animation=False)
        anim=rig.animation_data_create()
        if anim.action:anim.action.use_fake_user=True
        anim.use_nla=False
        self.action=bpy.data.actions.new(label); anim.action=self.action
        self.action.use_fake_user=True
        for bone in rig.pose.bones:
            bone.matrix_basis = Matrix.Identity(4)
            bone.rotation_mode='QUATERNION'
        rig.scale=(SCALE,)*3; rig.rotation_mode='XYZ';rig.rotation_euler=(0,0,0)
        self.seat_height=seat_height;self.keyboard_height=keyboard_height;self.mouse_height=mouse_height
        self.input_setback=input_setback
        self.station=station; self.pos=station.point(0,0)
        self.yaw=station.yaw;self.frame=frame;self.seated=seated;self.doc=None
        self.cues=[]
        self.carry_rise=0.0
        bpy.context.preferences.edit.keyframe_new_interpolation_type='LINEAR'

    def event(self, name, frame=None):
        frame=self.frame if frame is None else frame
        self.action.pose_markers.new(name).frame=frame
        self.cues.append((frame,name))

    def frames(self, length, extra=()):
        return sorted({0,length,*range(0,length,2),*extra})

    def fixed_feet(self, ground, yaw):
        a=self.actor;q=rot(Z,yaw);feet={}
        for side,_ in SIDES:
            sole=a.soles[side];ankle=a.bind['foot.'+side]
            feet[side]=(ground+q@(SCALE*V((ankle.x,ankle.y,ankle.z-sole.z))),q)
        return feet

    def carry_pose(self):
        a=self.actor
        pos=a.world(V((0,-.92,1.02)))
        pos.z+=self.carry_rise
        return pos,a.yaw @ rot(X,8)

    def grips(self,pos,q,strength=1,inset=.242):
        return {side:(pos+q@V((sign*.34,inset+sign*.009,-.132)),strength,grip_direction(sign))
                for side,sign in SIDES}

    def rest_arms(self):
        return {side:(self.actor.origin,0,grip_direction(sign)) for side,sign in SIDES}

    def support_folio(self,pos,q,hands,walk=0,contact=1):
        """Fit the actual upper surface of each plush mitten to the folio underside."""
        a=self.actor
        inverse=q.inverted()
        normal=q @ Z
        for _ in range(4):
            a.arms(hands,walk)
            corrected={}
            for side,(target,strength,tip) in hands.items():
                if strength<.99:continue
                name='hand.'+side
                basis=(inverse @ a.yaw @ a.turns[name]).to_matrix()
                origin=inverse @ (a.world(a.heads[name])-pos)
                pts=a.mitten_vertices[side] @ np.asarray(basis).T*SCALE + np.asarray(origin)
                edge=pts[(abs(pts[:,0])<=.399)&(abs(pts[:,1])<=.225)]
                if not len(edge):continue
                delta=-.011-edge[:,2].max()
                if delta>0:delta*=contact
                if abs(delta)>.0006:
                    corrected[side]=(target+normal*float(delta),strength,tip)
            if not corrected:return
            hands={**hands,**corrected}
        a.arms(hands,walk)

    def keyboard(self, phase):
        """Palms alternate taps; the right mitten also reaches the mouse while the head follows."""
        s=self.station
        mouse=fade(phase,.47,.60)*(1-fade(phase,.78,.94))
        hands={}
        for side,sign in SIDES:
            tap=(1-cos(2*pi*(6*phase+(0 if sign==1 else .5))))*.5
            x=sign*(.275+.039*sin(4*pi*phase))
            y=-.412-.018*cos(2*pi*phase)
            z=self.keyboard_height+.116+.032*tap
            if side=='R':
                x+=(-.56-x)*mouse;y+=(-.345-y)*mouse;z+=(self.mouse_height+.1155-z)*mouse
            hands[side]=(s.point(x,y-self.input_setback,z),1,V((-sign*.24,-.56,-.79)).normalized())
        return hands, -12*mouse

    def work(self, cycles=1):
        if not self.seated or self.doc or not isinstance(cycles,int) or cycles<1:
            raise ValueError('电脑循环需要空手坐在工位上。')
        start=self.frame;period=72;s=self.station; a=self.actor
        feet=self.fixed_feet(s.exit,s.yaw)
        for i in self.frames(period*cycles):
            phase=(i%period)/period
            a.begin(s.point(0,0,self.seat_height-.162),self.yaw)
            hands,look=self.keyboard(phase)
            a.torso(0,0,1.8,3.0+.9*(1-cos(2*pi*phase)),look)
            a.legs(feet,(1,1),(0,0),.12*sin(2*pi*phase))
            a.arms(hands,0);a.key(start+i)
        self.frame+=period*cycles

    def switch_site(self,site):
        """Look at the launcher, press the mouse, read the other screen, then type."""
        if not self.seated or self.doc:
            raise ValueError('切网页需要空手坐在工位上。')
        start=self.frame;s=self.station;a=self.actor
        feet=self.fixed_feet(s.exit,s.yaw)
        for i in self.frames(102,(43,45,49)):
            a.begin(s.point(0,0,self.seat_height-.162),self.yaw)
            hands,_=self.keyboard(i/102)
            mouse=fade(i,6,29)*(1-fade(i,74,94))
            press=fade(i,40,45)*(1-fade(i,45,49))
            palm,strength,tip=hands['R']
            palm=palm.lerp(s.point(-.56,-.345-self.input_setback,self.mouse_height+.1155-.014*press),mouse)
            hands['R']=(palm,strength,tip)
            # Positive local yaw turns toward the launcher; the page is on the right.
            look=6*fade(i,4,24)*(1-fade(i,45,58))-19*fade(i,46,64)*(1-fade(i,83,102))
            a.torso(0,0,1.8,3+2*fade(i,40,55)*(1-fade(i,84,100)),look)
            a.legs(feet,(1,1),(0,0));a.arms(hands,0);a.key(start+i)
        self.frame+=102
        self.event('site.clicked.'+site,start+45)
        self.event('site.opened.'+site,start+49)
        return start

    def _chair(self, entering):
        s=self.station; a=self.actor;n=49;start=self.frame
        if self.doc or self.seated==entering:
            raise ValueError('上下椅需要空手，且站坐状态必须吻合。')
        if entering and ((self.pos-s.exit).length>.015 or abs((self.yaw-s.yaw+180)%360-180)>.1):
            raise ValueError('归座前请先走到 station.exit 并对准工位朝向。')
        base_yaw=self.yaw+(s.yaw-self.yaw+180)%360-180
        feet=self.fixed_feet(s.exit,base_yaw)
        for i in self.frames(n):
            u=(n-i if entering else i)/n
            slide=fade(u,.14,.59);lower=fade(u,.58,.92)
            edge=s.point(.44,-.05,self.seat_height-.163)
            root=s.point(0,0,self.seat_height-.162).lerp(edge,slide).lerp(s.exit,lower)
            root.z-=.005*sin(pi*fade(u,.89,1))
            a.begin(root,base_yaw-5*sin(pi*slide))
            brace=fade(u,.04,.23)*(1-fade(u,.87,1))
            a.torso(0,0,1.8*(1-fade(u,0,.25))+6*sin(pi*slide),3*(1-u)+4*sin(pi*lower),0)
            support=(fade(u,.77,.91),fade(u,.81,.96))
            a.legs(feet,(1-fade(u,.55,.85),1-fade(u,.58,.88)),support)
            hands,_=self.keyboard(0)
            for side,sign in SIDES:
                pad=s.point(.24+sign*.31,-.035,self.seat_height+.109)
                target=hands[side][0].lerp(pad,fade(u,.02,.31))
                target.z+=.14*sin(pi*fade(u,.02,.31))
                strength=max(1-fade(u,.04,.42),brace) if side=="R" else 1-fade(u,.04,.42)
                hands[side]=(target,strength,V((-sign*.24,-.56,-.79)).normalized())
            a.arms(hands,0);a.key(start+i)
        self.frame+=n;self.seated=entering;self.pos=s.point(0,0) if entering else s.exit.copy()
        self.yaw=base_yaw
        self.event('chair.seated' if entering else 'feet.planted')

    def leave_seat(self):self._chair(False)
    def sit_down(self):self._chair(True)

    def _walk_segment(self, end, yaw):
        a=self.actor
        angle=(yaw-self.yaw+180)%360-180
        distance=(end-self.pos).length
        if distance<.0001 and abs(angle)<.001:return
        # End both feet on their marks even on a short leg or a pivot.
        count=max(3,ceil(distance/.205)+1,ceil(abs(angle)/21)+1)
        n=count*7
        way=[(0,mark(self.pos.x,self.pos.y,self.yaw)),(1,mark(end.x,end.y,self.yaw+angle))]
        gait=Route(0,7/FPS,count,way,a,ease_stops=True)
        self._bake_walk(gait,n)
        self.pos=end.copy();self.yaw+=angle

    def _bake_walk(self,gait,n,arrival_lift=None):
        a=self.actor
        start_lift=self.carry_rise
        height_offset=V((0,0,self.pos.z-.09))
        for i in self.frames(n):
            p,feet,w,h=gait.sample(i/FPS)
            # A planted ankle may reference the same footprint for several frames.
            feet={side:(ankle+height_offset,q) for side,(ankle,q) in feet.items()}
            a.begin(V((p.center.x,p.center.y,self.pos.z)),p.yaw)
            a.torso(w,h,0,0,0);a.legs(feet)
            if self.doc:
                if arrival_lift is not None:
                    self.carry_rise=start_lift+(arrival_lift-start_lift)*fade(i,max(0,n-58),max(1,n-25))
                pos,q=self.carry_pose();self.doc.key(self.frame+i,pos,q)
                self.support_folio(pos,q,self.grips(pos,q),w)
            else:a.arms(self.rest_arms(),w)
            a.key(self.frame+i)
        self.frame+=n

    def follow_path(self,points,*,corner=.79,dock=None,face=None):
        """Carry a continuous footfall phase through the guide points of a free aisle."""
        if self.seated:raise ValueError('先下椅再走路。')
        path=[self.pos.copy()]
        for item in points:
            p=V(item)
            if len(p)!=3 or abs(p.z-self.pos.z)>.001:raise ValueError('路线点须在同一水平地面上。')
            if (p-path[-1]).length>.0001:path.append(p)
        if len(path)>1:
            direction=path[1]-path[0]
            heading=degrees(atan2(direction.x,-direction.y))
            delta=(heading-self.yaw+180)%360-180
            if abs(delta)>40:
                self._walk_segment(self.pos,self.yaw+delta-(20 if delta>0 else -20))
            gait=CurvedRoute(path,self.yaw,self.actor,7/FPS,corner)
            lift=self.dock_lift(dock) if dock and self.doc else None
            self._bake_walk(gait,gait.count*7,lift)
            self.pos=path[-1].copy();self.yaw=gait.poses[-1].yaw
        if face is not None:self._walk_segment(self.pos,face)

    def walk(self, points, *, face=None):
        if self.seated:raise ValueError('先下椅再走路。')
        for point in points:
            p=V(point)
            if len(p)!=3 or abs(p.z-self.pos.z)>.001:raise ValueError('路线点须在同一水平地面上。')
            d=p-self.pos
            if d.length>.0001:
                heading=degrees(atan2(d.x,-d.y))
                self._walk_segment(self.pos,heading)
                self._walk_segment(p,heading)
        if face is not None:self._walk_segment(self.pos,face)

    def _transfer(self,doc,dock,picking):
        if self.seated or (self.pos-dock.stop).length>.015 or abs((self.yaw-dock.yaw+180)%360-180)>.1:
            raise ValueError('请先走到 dock.stop，并朝向 dock.yaw。')
        if picking and (self.doc or doc.owner or doc.dock!=dock or self.frame<doc.last):
            raise ValueError('当前盘内没有可领取的这份材料。')
        if not picking and (doc is None or doc.owner is not self):raise ValueError('角色没有持有材料。')
        a=self.actor;start=self.frame;n=38
        # Both directions use the same path. First align over the support, then
        # lower vertically. While the mittens withdraw the folder stays still.
        self.carry_rise=self.dock_lift(dock)
        for i in range(n+1):
            t=n-i if picking else i
            align=fade(t,0,13);land=fade(t,13,23);withdraw=fade(t,24,32);release=fade(t,31,n)
            a.begin(self.pos,self.yaw);a.torso(0,0,3.5*align*(1-release),5*align*(1-release),0)
            a.legs(self.fixed_feet(self.pos,self.yaw))
            handpos,q=self.carry_pose()
            pos=handpos.lerp(dock.surface+V((0,0,.135)),align)
            pos.z-=.135*land
            q=q.slerp(rot(Z,dock.yaw),align)
            doc.key(start+i,pos,q)
            hands=self.grips(pos,q,1-release,.242+.024*align)
            offset=a.yaw @ V((0,.23*withdraw,-.012*withdraw))
            hands={side:(target+offset,strength,tip) for side,(target,strength,tip) in hands.items()}
            self.support_folio(pos,q,hands,contact=1-withdraw);a.key(start+i)
        self.frame+=n
        event='paper.collected' if picking else ('paper.onDesk' if dock.desktop else 'paper.onTray')
        self.event(event,start+(n-23 if picking else 23))
        self.doc=doc if picking else None
        if not picking:self.carry_rise=0.0
        doc.owner=self if picking else None;doc.dock=None if picking else dock

    def take(self,doc,dock):self._transfer(doc,dock,True)
    def place(self,dock):self._transfer(self.doc,dock,False)

    def wait(self,count):
        if count<1:raise ValueError('等待帧数必须为正数。')
        if self.seated:raise ValueError('坐着等待请使用 work 循环。')
        a=self.actor;a.begin(self.pos,self.yaw);a.torso(0,0,0,0,0)
        a.legs(self.fixed_feet(self.pos,self.yaw))
        for frame in (self.frame,self.frame+count):
            if self.doc:
                pos,q=self.carry_pose();self.doc.key(frame,pos,q)
                self.support_folio(pos,q,self.grips(pos,q))
            else:a.arms(self.rest_arms(),0)
            a.key(frame)
        self.frame+=count

    def clear_tray(self,distance=.72,*,lower=True):
        """Back out of the open lip before turning with the broad folio."""
        if self.seated:raise ValueError('让开交接盘需要站立。')
        if distance<=0:raise ValueError('后退距离须大于零。')
        self._walk_segment(self.pos + rot(Z,self.yaw) @ V((0,distance,0)),self.yaw)
        if self.doc and lower:self.change_carry_height(0)
        self.event('aisle.clear')

    def dock_lift(self,dock):
        self.actor.begin(self.pos,self.yaw)
        base=self.carry_pose()[0].z-self.carry_rise
        return max(0,dock.surface.z+.155-base)

    def change_carry_height(self,height):
        a=self.actor;a.begin(self.pos,self.yaw)
        previous=self.carry_rise
        for i in self.frames(16):
            self.carry_rise=previous+(height-previous)*fade(i,0,16)
            a.torso(0,0,0,0,0);a.legs(self.fixed_feet(self.pos,self.yaw))
            pos,q=self.carry_pose()
            self.doc.key(self.frame+i,pos,q)
            self.support_folio(pos,q,self.grips(pos,q));a.key(self.frame+i)
        self.frame+=16

    def go_to_dock(self,dock,via=()):
        self.walk([*via,dock.point(0,1.54)],face=dock.yaw)
        if self.doc:self.change_carry_height(self.dock_lift(dock))
        self._walk_segment(dock.stop,self.yaw)

    def return_to_seat(self,via=()):
        self.walk([*via,self.station.exit],face=self.station.yaw)
        self.sit_down()

    def deliver(self,doc,source,destination,*,to_source=(),via=()):
        if self.seated:self.leave_seat()
        self.go_to_dock(source,to_source);self.take(doc,source);self.clear_tray()
        self.go_to_dock(destination,via);self.place(destination);self.clear_tray()

    def receive(self,doc,inbox,desk,*,to_inbox=(),to_desk=(),to_seat=()):
        if self.seated:self.leave_seat()
        self.go_to_dock(inbox,to_inbox);self.take(doc,inbox);self.clear_tray()
        self.go_to_dock(desk,to_desk);self.place(desk);self.clear_tray()
        self.return_to_seat(to_seat)




