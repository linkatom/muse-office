"""Stage three held storyboard poses in a copy of the window-office study."""
from pathlib import Path
from math import radians
import os
import tempfile

import bpy
import numpy as np
from mathutils import Quaternion, Vector


ROOT = Path(__file__).resolve().parents[1]
ROOM = ROOT / 'studies/window-office'
DRAFT = os.environ.get('MUSE_LAYOUT_DRAFT') == '1'
OUT = Path(tempfile.gettempdir()) / 'muse-layout' if DRAFT else ROOM / 'blocking'
OUT.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOM / 'window-office.blend'))
scene = bpy.context.scene
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'CONSTANT'
rooms = {c.name[:2]: c for c in scene.collection.children}
old = rooms['05']
for ob in list(old.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
bpy.data.collections.remove(old)


def move(obj, vector):
    obj.location += Vector(vector)


for ob in rooms['03'].objects:
    move(ob, (-.62,.12,0))
    if ob.name.startswith(('毛毡键盘垫','毡垫锁边','键盘外壳','圆角键帽')):
        move(ob,(-.28,-.16,0))
for ob in rooms['04'].objects:
    # Widen the seat but leave the aisle-side arm open for the exit.
    if ob.name.startswith(('圆木扶手','扶手支柱')) and ob.location.x > .27:
        ob.hide_render = True
        ob.hide_viewport = True
    ob.location.x = -.67 + (ob.location.x-.27)*1.32
    ob.location.y += .23
    ob.scale.x *= 1.32
for ob in rooms['06'].objects:
    if ob.name.startswith(('灯座','铜灯臂','搪瓷灯罩','灯头转接件','灯罩铜铰','灯罩内胆')):
        move(ob, (-.62,.12,0))
    if ob.name.startswith(('陶盆','培养土','叶柄','匙形叶片')):
        # The plant now stands on the left end of the cabinet.
        move(ob,(-.77,0,0))
    if ob.name.startswith(('书页','精装封皮','书脊')):
        ob.hide_render = True
        ob.hide_viewport = True

props = bpy.data.collections.new('08 交接盘与三格样稿')
scene.collection.children.link(props)


def empty(name):
    obj = bpy.data.objects.new(name,None)
    props.objects.link(obj)
    obj.empty_display_size = .12
    return obj


def swatch(name, color):
    m = bpy.data.materials.new(name)
    rgb = np.array([int(color[i:i+2],16)/255 for i in (0,2,4)])
    rgb = np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
    m.diffuse_color = (*rgb,1)
    m.use_nodes = True
    shader = next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = m.diffuse_color
    shader.inputs['Roughness'].default_value = .84
    return m


def block(name, center, dims, material, radius=.012, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob=bpy.context.object
    for c in list(ob.users_collection): c.objects.unlink(ob)
    props.objects.link(ob)
    ob.name=name
    for v in ob.data.vertices:
        for i,side in enumerate(dims): v.co[i]*=side
    ob.parent=parent
    ob.location=center
    ob.data.materials.append(material)
    bevel=ob.modifiers.new('边缘倒圆','BEVEL')
    bevel.width=radius
    bevel.segments=3
    ob.modifiers.new('面法线','WEIGHTED_NORMAL')
    return ob


wood=swatch('交接盘 · 蜂蜜色木', 'BC936C')
felt=swatch('盘底 · 海盐绿毡', '89A59C')
paper=swatch('样稿纸 · 米白', 'F5E7C8')
ink=swatch('样稿墨 · 深青', '365D62')
clay=swatch('样稿墨 · 砖红', 'B96A53')
ochre=swatch('样稿墨 · 秋黄', 'DCAF69')
tray=empty('毡底交接盘')
tray.location=(2.01,1.46,1.105)
block('浅木底',(0,0,.02),(.87,.57,.04),wood,parent=tray)
block('嵌入的毡底',(0,0,.044),(.82,.52,.012),felt,parent=tray)
for side in (-1,1):
    block('短边靠沿',(side*.424,0,.055),(.022,.57,.070),wood,.007,tray)
    block('长边靠沿',(0,side*.274,.042),(.84,.022,.045),wood,.007,tray)
sheet=empty('三格分镜样稿 · 同一交接物')
block('灰绿衬板',(0,0,0),(.79,.443,.021),ink,.009,sheet)
block('暖白画纸',(0,0,.016),(.764,.419,.010),paper,.004,sheet)
block('砖红色签',(.254,.205,.015),(.13,.061,.015),clay,.004,sheet)
for j,pigment in enumerate((felt,ochre,clay)):
    x=(j-1)*.241
    block('分镜色块',(x,0,.024),(.214,.220,.006),pigment,.006,sheet)
    bar=block('构图线',(x,-.02,.029),(.160,.020,.004),paper,.002,sheet)
    bar.rotation_euler.z=radians((14,-16,26)[j])
    block('手写提要',(x-.028,-.140,.024),(.150,.010,.005),ink,.002,sheet)


def actor(file, prefix):
    with bpy.data.libraries.load(str(file)) as (source,dest):
        dest.collections=[next(n for n in source.collections if n.startswith(prefix))]
    col=dest.collections[0]
    scene.collection.children.link(col)
    rig=next(o for o in col.objects if o.type=='ARMATURE')
    rig.animation_data_clear()
    for bone in rig.pose.bones:
        bone.matrix_basis.identity()
        bone.location=(0,0,0)
        bone.rotation_quaternion=(1,0,0,0)
        bone.scale=(1,1,1)
    rig.scale=(.82,)*3
    return rig


chief=actor(ROOT/'studies/muse-chief/muse-chief.blend','Muse 指挥')
creator=actor(ROOT/'studies/muse-wardrobe/muse-02/muse-02.blend','Muse · 绿')
identity=Quaternion()


def set_rotation(rig, name, rotation):
    bone=rig.pose.bones[name]
    rest=bone.bone.matrix_local.to_quaternion()
    bone.rotation_quaternion=rest.inverted() @ rotation @ rest


def turn(rig, name, axis, angle):
    set_rotation(rig,name,Quaternion(Vector(axis),radians(angle)))


def aim_paws(rig, targets):
    # Two-joint solution ends at the actual centroid of each stuffed mitten.
    for side,tag in ((1,'L'),(-1,'R')):
        hand=next(o for o in rig.children if o.name.startswith('绒手.'+tag) and ' · ' not in o.name)
        palm=sum((v.co for v in hand.data.vertices),Vector()) / len(hand.data.vertices)
        shoulder=rig.data.bones['upper_arm.'+tag].head_local
        elbow=rig.data.bones['forearm.'+tag].head_local
        goal_at=targets[tag] if isinstance(targets,dict) else targets
        goal=Vector((side*goal_at[0],goal_at[1],goal_at[2]))
        delta=goal-shoulder
        direction=delta.normalized()
        upper=(elbow-shoulder).length
        lower=(palm-elbow).length
        reach=min(delta.length,upper+lower-.002)
        along=(upper**2-lower**2+reach**2)/(2*reach)
        sideward=Vector((side*.75,.03,-1))
        bend=(sideward-direction*sideward.dot(direction)).normalized()
        joint=shoulder+direction*along+bend*max(0,upper**2-along**2)**.5
        rot1=(elbow-shoulder).rotation_difference(joint-shoulder)
        rot2=(rot1 @ (palm-elbow)).rotation_difference(shoulder+reach*direction-joint)
        set_rotation(rig,'upper_arm.'+tag,rot1)
        set_rotation(rig,'forearm.'+tag,rot1.inverted() @ rot2 @ rot1)


def key(rig, frame):
    for channel in ('location','rotation_euler'):
        rig.keyframe_insert(data_path=channel,frame=frame)
    for pb in rig.pose.bones:
        pb.keyframe_insert(data_path='rotation_quaternion',frame=frame)


def coords(obj):
    evaluated=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return np.array([evaluated.matrix_world @ v.co for v in evaluated.data.vertices])


chief.location=(-.67,.57,.36)
for tag in ('L','R'):
    turn(chief,'thigh.'+tag,(1,0,0),-74)
    turn(chief,'shin.'+tag,(1,0,0),53)
    turn(chief,'foot.'+tag,(1,0,0),21)
bpy.context.view_layer.update()
body=next(o for o in chief.children if o.name.startswith('圆肚连短腿') and '绒尖' not in o.name)
seat_body=coords(body)
# Match the tread to the actual posed soles and the cushion to the rump.
heel=seat_body[seat_body[:,2]<seat_body[:,2].min()+.022]
sole=heel[:,2].min()
foot_y=heel[:,1].mean()
for ob in rooms['04'].objects:
    if ob.name.startswith(('一体式圆角脚踏板','脚踏毡面','脚踏弯木托臂')):
        move(ob,(0,foot_y-(-.046+.23),sole-.3315))

# Frames 1, 25 and 49 are held poses for reviewing sightlines and handoffs.
for f,name in [(1,'访客送稿'),(25,'样稿入盘'),(49,'指挥审稿')]:
    scene.timeline_markers.new(name,frame=f)
    scene.frame_set(f)
    turn(chief,'head',(0,0,1),48 if f!=49 else 3)
    if f==49: turn(chief,'head',(1,0,0),12)
    aim_paws(chief,(.42,-.60,.83) if f==49 else (.43,-.57,.79))
    key(chief,f)
    creator.location= (1.75,-.50,.093) if f==1 else (1.38,.79,.093) if f==25 else (10,0,.093)
    creator.rotation_euler.z=radians(-28 if f==1 else 107)
    turn(creator,'head',(0,0,1),5 if f==1 else -15)
    aim_paws(creator,(.405,-.54,.85) if f==1 else {'L':(.38,-.57,1.31),'R':(.55,-.39,.82)})
    key(creator,f)
    bpy.context.view_layer.update()
    if f==1:
        sheet.location=creator.matrix_world @ Vector((0,-.55,.86))
        sheet.rotation_euler=(radians(65),0,creator.rotation_euler.z)
    elif f==25:
        sheet.location=(tray.location.x,tray.location.y,1.166)
        sheet.rotation_euler=(0,0,radians(1))
    else:
        sheet.location=(-.34,-.22,1.002)
        sheet.rotation_euler=(0,0,radians(-2))
    for channel in ('location','rotation_euler'):
        sheet.keyframe_insert(data_path=channel,frame=f)

scene.frame_start=1
scene.frame_end=72
wide=next(ob for ob in rooms['07'].objects if ob.name.startswith('全景'))
wide.data.ortho_scale=7.9
def camera(name, pos, target, width):
    ob=bpy.data.objects.new(name,bpy.data.cameras.new(name))
    rooms['07'].objects.link(ob)
    ob.location=pos
    ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler()
    ob.data.type='ORTHO'
    ob.data.ortho_scale=width
    return ob


handoff=camera('柜前 · 放稿',(4.5,-4.7,3.7),(1.56,.89,1.04),3.37)
review=camera('桌侧 · 看样',(2.1,-5.9,3.7),(-.61,.02,1.26),3.35)
for marker,cam in zip(sorted(scene.timeline_markers,key=lambda m:m.frame),(wide,handoff,review)):
    marker.camera=cam
scene.camera=wide
scene.frame_set(1)
scene.render.resolution_x=1260
scene.render.resolution_y=888
scene.render.resolution_percentage=55 if DRAFT else 100
scene.cycles.samples=8 if DRAFT else 36
scene.render.filepath='//送稿.png'
bpy.ops.object.select_all(action='DESELECT')
if not DRAFT:
    bpy.data.orphans_purge(do_recursive=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'办公室交接摆位.blend'))
for frame,name in ((1,'送稿'),(25,'入盘'),(49,'审稿')):
    scene.frame_set(frame)
    scene.render.filepath=str(OUT/(name+'.png'))
    bpy.ops.render.render(write_still=True)
