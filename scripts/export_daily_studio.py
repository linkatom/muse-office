"""Export the three approved rooms and local actor takes for the browser scheduler."""
from pathlib import Path
import json,sys,tempfile
import bmesh,bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
import build_muse_motion_kit as kit
from build_studio_return import RESULT,RIG_KEYS
from muse_motion import Dock,Document,Performer
from muse_pose import Z,rot
from muse_delivery import studio_rooms
from daily_offices import enlarge_monitors,west_office
from daily_interiors import dress_studio
from daily_plan import HALL_NORTH,HALL_CENTER,WEST,EAST

CACHE=Path(tempfile.gettempdir())/'muse-daily-studio'
CACHE.mkdir(exist_ok=True)

def export(name,objects,animated=False):
    s=bpy.context.scene;s.frame_set(1)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:o.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.export_scene.gltf(filepath=str(CACHE/(name+'.glb')),export_format='GLB',use_selection=True,
        export_apply=not animated,export_extras=name=='room',export_animations=animated,export_animation_mode='SCENE',export_frame_range=True,
        export_anim_slide_to_zero=True,export_frame_step=2,export_skins=True,export_lights=False,export_cameras=False)

def setup():
    bpy.ops.wm.open_mainfile(filepath=str(RESULT));s=bpy.context.scene;kit.scene=s;s.frame_set(1)
    for field,mat in [('wood','maple'),('teal','felt'),('dark','ink'),('ivory','paper')]:
        setattr(kit,field,bpy.data.materials[mat])
    rigs={k:next(o for o in s.objects if o.type=='ARMATURE' and tag in o.name) for k,tag in RIG_KEYS.items()}
    s.objects['工位 · denim'].location.y+=.67
    # The technical inbox sits next to the door, clear of the desk's reading aisle.
    s.objects['技术室 · 交接盘'].location.x=9.85*s['平面换算']
    bpy.context.view_layer.update()
    rooms=studio_rooms(s);desks={}
    scale=s['平面换算']
    def floor_point(x,y):return Vector((x*scale,-y*scale,0))
    rooms['gray'].entry=[floor_point(6.25,10.04),floor_point(6.25,8.96)]
    rooms['gray'].home=[floor_point(6.25,9.92)]
    rooms['blue'].door_y=-HALL_NORTH*s['平面换算']
    for k in rooms:
        seat=rooms[k].seat
        p=seat.point(-2.08,-1.77)
        desk=Dock(p.x,p.y,seat.yaw+180,height=1.14,desktop=True);desks[k]=desk
        rack=kit.tray(desk,'阅稿架 · '+k,False)
        if k=='gray':
            bottom=kit.TOP+.016
            leg_height=desk.height-.330-bottom
            for x in (-.31,.31):
                kit.box('技术阅稿架支脚',rack,(x,0,bottom+leg_height/2),(.074,.23,leg_height),kit.wood,.002)
    for ob in list(s.objects):
        if ob.name.startswith('备用卷宗'):bpy.data.objects.remove(ob,do_unlink=True)
    for mat in bpy.data.materials:
        shader=mat.node_tree.nodes.get('Principled BSDF') if mat.node_tree else None
        if shader:
            tint=shader.inputs['Sheen Tint'];weight=shader.inputs['Sheen Weight'].default_value
            tint.default_value=(*[v*weight for v in tint.default_value[:3]],1)
    for kind in ('launch','page'):
        mat=bpy.data.materials['工位 · slate · '+kind]
        for ob in s.objects:
            if ob.type=='MESH' and ob.active_material==mat:ob.data.materials[0]=bpy.data.materials['screen-'+kind+'-github']
    displays=enlarge_monitors(s)
    if sys.argv[-1]=='room':
        displays.append(west_office(s))
        dress_studio(s)
        (CACHE/'displays.json').write_text(json.dumps(displays))
        k=s['平面换算']
        (CACHE/'gallery.json').write_text(json.dumps(dict(
            mural=[(WEST+.243)*k,1.58,HALL_CENTER*k],entrance=[(EAST-.35)*k,1.65,HALL_CENTER*k])))
    return s,rigs,rooms,desks

def actor_take(k,rig,rooms,desks,prop):
    s=bpy.context.scene;r=rooms[k];seat=r.seat
    rig.animation_data_clear();a=Performer(rig,seat,label=k+' · 日常工作')
    clips={};a.work();clips['idle']=[1,a.frame]
    if k=='gray':
        start=a.frame
        a.switch_site('技术核验')
        clips['inspect']=[start,a.frame]
    desk=desks[k]
    prop.animation_data_clear();doc=Document(prop,r.tray)
    outer=1.56 if k=='green' else 1.75
    desk_lane=seat.point(min(1.65,outer),-3.0);desk_side=seat.point(outer,-1.32)
    chair_side=seat.point(1.49,-.53)
    def around_tray():
        return [*r.side,*r.approach,r.front,r.tray.stop]
    def mark(label):return next(f for f,n in reversed(a.cues) if n==label)
    start=a.frame;a.leave_seat();a.follow_path(around_tray(),corner=.61)
    a.take(doc,r.tray);picked=mark('paper.collected');a.clear_tray(.39,lower=False)
    if k=='green':
        via=[r.front+Vector((.28,-.55,0))]
    elif k=='blue':via=[seat.point(1.83,-2.93)]
    else:via=[]
    a.follow_path([*via,desk.point(0,1.04),desk.stop],corner=.43,dock=desk)
    a.place(desk);desked=mark('paper.onDesk');a.clear_tray(.20)
    a.follow_path([desk_lane,desk_side,chair_side,seat.exit],corner=.40,face=seat.yaw);a.sit_down()
    clips['collect']=[start,a.frame]
    events={'picked':picked,'desked':desked}
    routes={}
    for to,other in rooms.items():
        if to==k:continue
        # Each alternative begins seated with the same document waiting on this desk.
        if doc.dock is not desk:
            doc.key(a.frame-1,doc.dock.surface,doc.rotation)
            doc.key(a.frame,desk.surface,rot(Z,desk.yaw))
            doc.dock=desk
        start=a.frame;a.leave_seat()
        a.follow_path([chair_side,desk_side,desk_lane,desk.point(0,1.04),desk.stop],corner=.40)
        a.take(doc,desk);lifted=mark('paper.collected');a.clear_tray(.20,lower=False)
        via=[seat.point(1.85,-2.94)] if k=='blue' else []
        a.follow_path([*via,*r.entry,r.hall,other.hall,*reversed(other.entry),other.front,other.tray.stop],
                      corner=.74,dock=other.tray)
        a.place(other.tray);placed=mark('paper.onTray');clips['deliver.'+to]=[start,a.frame]
        start=a.frame;a.clear_tray(.53)
        a.follow_path([*other.entry,other.hall,r.hall,*r.home,*reversed(r.side),seat.exit],corner=.60,face=seat.yaw)
        bag=a.action.layers[0].strips[0].channelbag(rig.animation_data.action_slot)
        y=bag.fcurves.find('location',index=1);inside=1 if other.seat.y>other.door_y else -1
        clear=next(f for f in range(start,a.frame+1) if (y.evaluate(f)-other.door_y)*inside<-.64)
        a.sit_down();clips['home.'+to]=[start,a.frame]
        routes[to]={'lifted':lifted,'placed':placed,'clear':clear}
    # Only this role's clock drives the one visible folder during its two movements.
    anim=prop.animation_data
    curves=anim.action.layers[0].strips[0].channelbag(anim.action_slot).fcurves
    frames=sorted({1,*range(1,a.frame+1,2),*events.values(),*[f for markers in routes.values() for f in markers.values()],*[f for pair in clips.values() for f in pair]})
    track=[]
    for f in frames:
        x,y,z=[curves.find('location',index=i).evaluate(f) for i in range(3)]
        w,i,j,l=[curves.find('rotation_quaternion',index=n).evaluate(f) for n in range(4)]
        track.extend([f,*[round(v,5) for v in (x,z,-y,i,l,-j,w)]])
    extra={'events':events,'routes':routes,'paper':track}
    if k=='gray':extra['screenOpened']=mark('site.opened.技术核验')
    return a,clips,extra

def main():
    mode=sys.argv[-1]
    s,rigs,rooms,desks=setup()
    prop=s.objects['工作文件 · 同一份分镜稿']
    if mode=='room':
        excluded={o for root in [*rigs.values(),prop] for o in [root,*root.children_recursive]}
        objects=[o for o in s.objects if o not in excluded and o.type in ('MESH','EMPTY','FONT')
                 and not o.hide_render and not o.name.startswith('屏面') and o.name not in ('摄影底色','公共网站 · 鼠标指针')]
        export('room',objects)
        prop.animation_data_clear();prop.location=(0,0,0);prop.rotation_mode='QUATERNION';prop.rotation_quaternion=(1,0,0,0)
        export('paper',[prop,*prop.children_recursive]);return
    k=mode;rig=rigs[k]
    a,clips,extra=actor_take(k,rig,rooms,desks,prop);s.frame_end=a.frame
    (CACHE/(k+'.json')).write_text(json.dumps({'clips':clips,**extra},separators=(',',':')))
    print(k,clips,extra.get('events'),flush=True)
    for o in rig.children:
        if '绒尖' not in o.name:continue
        bm=bmesh.new();bm.from_mesh(o.data)
        bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index//4%11],context='VERTS')
        bm.to_mesh(o.data);bm.free()
    export(k,[rig,*rig.children_recursive],True)

if __name__=='__main__':main()
