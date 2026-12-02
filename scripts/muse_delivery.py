"""Bake one event-triggered delivery into the approved three-room studio."""
from dataclasses import dataclass, field
from math import ceil, degrees
from mathutils import Vector
from muse_motion import Station, Dock


@dataclass
class Room:
    seat: Station
    tray: Dock
    side: list                 # chair-side aisle, from chair towards the room
    approach: list             # chair to tray, after the side aisle
    entry: list                # tray approach to door, excluding the approach itself
    home: list                 # hallway to open aisle at the chair
    hall: Vector
    door_y: float
    approach_distance: float

    @property
    def front(self):
        return self.tray.point(0,self.approach_distance)


ROOM_NAMES={'blue':('指挥','denim'),'green':('创作','pine'),'gray':('技术','slate')}


def studio_rooms(scene):
    k=scene['平面换算']
    def p(x,y):return Vector((x*k,-y*k,0))
    def room(key,side,approach,entry,home,hall,door,distance):
        title,tone=ROOM_NAMES[key]
        desk=scene.objects['工位 · '+tone];tray=scene.objects[title+'室 · 交接盘']
        def anchor(o,cls):
            m=o.matrix_world
            return cls(m.translation.x,m.translation.y,degrees(m.to_euler().z),m.translation.z)
        return Room(anchor(desk,Station),anchor(tray,Dock),[p(*v) for v in side],
                    [p(*v) for v in approach],[p(*v) for v in entry],[p(*v) for v in home],
                    p(*hall),-door*k,distance)
    return {
        'blue':room('blue',[],[],[(4.195,3.18)],[(4.195,3.18)],(4.195,7.58),4.25,1.37),
        'green':room('green',[(11.92,3.66),(11.92,5.49)],[(8.15,5.49)],
                     [(8.03,6.25)],[(8.03,5.49)],(8.03,7.58),6.25,1.10),
        'gray':room('gray',[(5.05,12.25),(5.05,10.60)],[(5.50,9.98)],
                    [(6.20,9.02)],[(6.20,9.36)],(6.20,7.58),8.95,1.55),
    }


@dataclass
class DeliveryTask:
    sender: str
    receiver: str
    document: object
    trigger: str='document.ready'
    events: dict=field(default_factory=dict,init=False)

    def dispatch(self,signal,frame,actors,rooms):
        """Consume the ready event once. Each Muse keeps its own working clock."""
        if signal!=self.trigger or self.events:return False
        if frame<1 or self.sender==self.receiver or {self.sender,self.receiver}-actors.keys():
            raise ValueError('请指定两个不同的已注册角色和有效的触发帧。')
        out,inc=rooms[self.sender],rooms[self.receiver]
        send,receive=actors[self.sender],actors[self.receiver]
        if self.document.dock!=out.tray or any(not a.seated or a.doc for a in (send,receive)):
            raise ValueError('稿件须在发件室交接盘，两名角色须空手在工位上。')
        def work_until(actor,time):
            if time>actor.frame:actor.work(ceil((time-actor.frame)/72))
        def walk_to_tray(actor,room):
            actor.follow_path([*room.side,*room.approach,room.front,room.tray.stop],corner=.61)
        def event(actor,name):
            return next(f for f,label in reversed(actor.cues) if label==name)
        def root_y(actor):
            anim=actor.actor.rig.animation_data
            bag=anim.action.layers[0].strips[0].channelbag(anim.action_slot)
            return bag.fcurves.find('location',index=1)
        def door_crossing(actor,room,first,last,entering):
            curve=root_y(actor)
            inside=1 if room.seat.y>room.door_y else -1
            for f in range(first+1,last+1):
                a=(curve.evaluate(f-1)-room.door_y)*inside
                b=(curve.evaluate(f)-room.door_y)*inside
                crossed=(a<=0<b) if entering else (a>=0>b)
                if crossed:return f
            raise ValueError('角色没有穿过相应门洞。')
        work_until(send,frame)
        self.events[signal]=frame
        self.events['sender.depart']=send.frame
        send.leave_seat();walk_to_tray(send,out);send.take(self.document,out.tray)
        self.events['sender.took']=event(send,'paper.collected')
        send.clear_tray(.39,lower=False)
        first=send.frame
        send.follow_path([*out.entry,out.hall,inc.hall,*reversed(inc.entry),inc.front,inc.tray.stop],
                         corner=.78,dock=inc.tray)
        self.events['sender.leftRoom']=door_crossing(send,out,first,send.frame,False)
        self.events['sender.enteredRoom']=door_crossing(send,inc,first,send.frame,True)
        send.place(inc.tray);self.events['paper.onTray']=event(send,'paper.onTray')
        send.clear_tray(.53)
        first=send.frame
        # On the way home bypass the sender's own tray; approach the chair from its open side.
        send.follow_path([*inc.entry,inc.hall,out.hall,*out.home,*reversed(out.side),out.seat.exit],
                         corner=.60,face=out.seat.yaw)
        # Wait for the whole plush body to pass the destination doorway, including its sleeves.
        leave=door_crossing(send,inc,first,send.frame,False)
        y=root_y(send)
        clear=next(f for f in range(leave,send.frame+1) if abs(y.evaluate(f)-inc.door_y)>.64)
        send.event('handoff.clear',clear);self.events['handoff.clear']=clear
        send.sit_down();send.work()
        work_until(receive,max(self.events['paper.onTray'],clear))
        self.events['receiver.depart']=receive.frame
        receive.leave_seat();walk_to_tray(receive,inc)
        receive.take(self.document,inc.tray);self.events['receiver.took']=event(receive,'paper.collected')
        receive.clear_tray(.36);receive.wait(21)
        return True
