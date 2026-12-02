"""Blender checks for clip reuse, independent timelines and physical document contact."""
from pathlib import Path
from math import radians
import sys

import bpy
from mathutils import Vector
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from muse_motion import Station, Dock, Document, Performer
from muse_pose import Plush, rot, Z

ROOT=HERE.parent
OUT=ROOT/'studies/muse-motion-kit'
bpy.ops.wm.open_mainfile(filepath=str(OUT/'工位动作示例.blend'))
scene=bpy.context.scene
green=next(r for r in scene.objects if r.type=='ARMATURE' and '绿' in r.name)
gray=next(r for r in scene.objects if r.type=='ARMATURE' and '信号' in r.name)
sheet=next(o for o in scene.objects if o.name=='工作文件 · 同一份分镜稿')
measurements={r.name:Plush(r,clear_animation=False) for r in (green,gray)}
source=Dock(-.36,1.47,90);inbox=Dock(.60,1.02,180);desk=Dock(5.58,.66,0,height=1.14,desktop=True)

def markers(r):
    return [(m.frame,m.name) for m in r.animation_data.action.pose_markers]

def frame_of(r,event):
    return next(f for f,name in markers(r) if name.startswith(event))

def palm(r,tag):
    b=r.pose.bones['hand.'+tag]
    return r.matrix_world@b.matrix@b.bone.matrix_local.inverted()@measurements[r.name].palms[tag]

def lowest(r,tag):
    m=next(m for m in r.children if m.name.startswith('绒手.'+tag) and '绒尖' not in m.name)
    mesh=m.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return min((mesh.matrix_world@v.co).z for v in mesh.data.vertices)

for r in (green,gray):
    values=[]
    for frame,side in [(1,'L'),(7,'R'),(13,'L')]:
        scene.frame_set(frame);values.append(lowest(r,side)-.842)
    assert all(-.009<v<.009 for v in values),values
    print('键帽接触高度偏差',r.name,values)
    scene.frame_set(43);diff=lowest(r,'R')-(.826+.075/2)
    assert -.012<diff<.012,diff
    # Once planted the soles are on the plane, with the belly at its normal bind height.
    scene.frame_set(frame_of(r,'feet.planted'))
    a=measurements[r.name]
    for side in ('L','R'):
        foot=r.pose.bones['foot.'+side]
        pad=r.matrix_world@foot.matrix@foot.bone.matrix_local.inverted()@a.soles[side]
        assert abs(pad.z)<.006,(r.name,side,pad.z)

found=[]
for r,pick,drop in [(green,source,inbox),(gray,inbox,desk)]:
    first=frame_of(r,'paper.collected');last=frame_of(r,'paper.onDesk' if drop.desktop else 'paper.onTray')
    assert first<last
    for f,d in [(first,pick),(last,drop)]:
        scene.frame_set(f)
        assert (sheet.matrix_world.translation-d.surface).length<.002,(f,sheet.location,d.surface)
    # The fur geometry (checked below) sets the height of each hand. Both pads
    # remain under the near edge, even through a turn.
    for f in range(first+28,last-30,7):
        scene.frame_set(f)
        for side,sign in [('L',1),('R',-1)]:
            p=sheet.matrix_world.inverted()@palm(r,side)
            assert .29<sign*p.x<.40 and .17<p.y<.34 and -.23<p.z<-.066,(f,side,p)
    found.append((first,last))
assert found[0][1]<scene['共享走道开放帧']<frame_of(gray,'feet.planted')<found[1][0]
for f in range(found[0][1],found[1][0],10):
    scene.frame_set(f);assert (sheet.location-inbox.surface).length<.002
scene.frame_set(scene.frame_end)
assert (sheet.location-desk.surface).length<.002
scene.frame_set(1)
assert (sheet.location-source.surface).length<.002
assert not [im.name for im in bpy.data.images if im.source=='FILE' and not im.packed_file]

# Reject furniture penetration along the demonstration routes. During the chair transition
# the cushion intentionally supports the plush, so this check starts at touchdown.
from mathutils.bvhtree import BVHTree
deps=bpy.context.evaluated_depsgraph_get()
def bounds(obj):
    points=[obj.matrix_world@Vector(v) for v in obj.bound_box]
    return [[fun(p[i] for p in points) for i in range(3)] for fun in (min,max)]

def bvh(obj):
    return BVHTree.FromPolygons([obj.matrix_world@v.co for v in obj.data.vertices],
                               [poly.vertices[:] for poly in obj.data.polygons])

def check_desks():
    tops=[o for o in scene.objects if o.name.startswith('圆角桌面')]
    assert len(tops)==3
    for top in tops:
        surface=top.evaluated_get(deps)
        assert abs(top.dimensions.x-3.60)<.001 and abs(top.dimensions.y-1.76)<.001
        inverse=surface.matrix_world.inverted()
        def on_surface(obj):
            transform=inverse @ obj.matrix_world
            for vertex in obj.data.vertices:
                point=transform @ vertex.co
                hit,pos,_,_=surface.ray_cast(Vector((point.x,point.y,3)),Vector((0,0,-1)))
                assert hit and pos.z>.754,(top.name,obj.name,tuple(point))
        def items(name):
            return [o for o in top.parent.children if o.name.split('.')[0]==name]
        for name,count in [('屏脚',2),('显示器',2),('键盘',1),('鼠标',1),('键鼠桌垫',1),
                           ('展开的文件夹',1),('阅稿桌垫',1),('铅笔',1)]:
            objects=items(name)
            assert len(objects)==count,(top.name,name)
            for ob in objects:on_surface(ob)
        keys,mouse,folder=[items(name)[0] for name in ('键盘','鼠标','展开的文件夹')]
        right=lambda ob: ob.location.x+ob.dimensions.x/2
        left=lambda ob: ob.location.x-ob.dimensions.x/2
        assert right(folder)<left(mouse)<right(mouse)<left(keys)
        if top.parent.name.endswith('雾蓝灰'):
            scene.frame_set(scene.frame_end)
            on_surface(next(o for o in sheet.children if o.name.startswith('文件夹')))
            scene.frame_set(1)
    print('通过：三张完整大桌，各自容纳双屏、键鼠和摊开的文件夹。')

check_desks()

def check_tray_contact():
    folder=next(obj for obj in sheet.children if obj.name.startswith('文件夹'))
    for rig,cue,tray_name in [
        (green,'paper.collected','创作室 · 出件盘'),(green,'paper.onTray','技术室 · 交接盘'),
        (gray,'paper.collected','技术室 · 交接盘'),(gray,'paper.onDesk','验证桌 · 阅读盘')]:
        frame=frame_of(rig,cue)
        scene.frame_set(frame)
        holder=scene.objects[tray_name]
        local=holder.matrix_world.inverted() @ sheet.matrix_world
        assert local.translation.xy.length<.001 and local.to_quaternion().angle<.001
        base=next(o for o in holder.children if o.name.startswith('毡底文件盘'))
        margins=(base.dimensions-folder.dimensions)*.5
        assert margins.x>=.11 and margins.y>=.079
        pad=next(o for o in holder.children if o.name.startswith('内衬'))
        rest=folder.evaluated_get(deps)
        assert abs(bounds(rest)[0][2]-bounds(pad.evaluated_get(deps))[1][2])<.0002
        fixed=[(ob.name,*bounds(ob.evaluated_get(deps)),bvh(ob.evaluated_get(deps))) for ob in holder.children]
        if cue=='paper.onDesk':
            table=next(o for o in scene.objects if o.name.startswith('圆角桌面') and '雾蓝灰' in o.parent.name)
            fixed.append((table.name,*bounds(table.evaluated_get(deps)),bvh(table.evaluated_get(deps))))
        # Both takes and both puts, including the last approach and first step away.
        meshes=[o for o in rig.children if o.type=='MESH' and '绒尖' not in o.name]
        for f in range(frame-48,frame+55):
            scene.frame_set(f)
            folio=folder.evaluated_get(deps);fl,fh=bounds(folio);ft=bvh(folio)
            for name,lo,hi,target in fixed:
                if any(fh[i]<=lo[i]+.00005 or fl[i]>=hi[i]-.00005 for i in range(3)):continue
                assert not ft.overlap(target),(f,'文件夹',name)
            for mesh in meshes:
                ob=mesh.evaluated_get(deps);low,high=bounds(ob);tree=None
                for name,lo,hi,target in [*fixed,('文件夹',fl,fh,ft)]:
                    if any(high[i]<=lo[i] or low[i]>=hi[i] for i in range(3)):continue
                    if tree is None:tree=bvh(ob)
                    assert not tree.overlap(target),(f,mesh.name,name)
            if f==frame:
                inv=sheet.matrix_world.inverted()
                for side in ('L','R'):
                    hand=next(o for o in meshes if o.name.startswith('绒手.'+side)).evaluated_get(deps)
                    transform=inv @ hand.matrix_world
                    pts=[p.z for v in hand.data.vertices if abs((p:=transform @ v.co).x)<.395 and abs(p.y)<.22]
                    gap=-.008-max(pts)
                    assert -.0005<gap<.015,(f,side,gap)
        print('文件与台面居中，取放全过程逐帧网格检查通过',tray_name,cue,frame)
    scene.frame_set(1)

check_tray_contact()

fixtures=[]
for ob in scene.objects:
    if ob.type=='MESH' and ob.name.startswith(('圆角桌面','软椅坐垫','软椅靠背','毡底文件盘','阅读盘支脚','交接台脚','键盘','鼠标','显示器','键鼠桌垫','展开的文件夹')):
        ob=ob.evaluated_get(deps)
        fixtures.append((ob.name,*bounds(ob),bvh(ob)))
for rig in (green,gray):
    meshes=[m for m in rig.children if m.type=='MESH' and '绒尖' not in m.name]
    walking=range(frame_of(rig,'feet.planted'),frame_of(rig,'chair.seated')-49,3)
    chair_frames={f for cue in ('feet.planted','chair.seated') for f in range(frame_of(rig,cue)-51,frame_of(rig,cue)+1)}
    for frame in sorted(set(walking)|chair_frames):
        scene.frame_set(frame)
        for mesh in meshes:
            ob=mesh.evaluated_get(deps);lo,hi=bounds(ob);tree=None
            for label,low,high,fixed in fixtures:
                if frame in chair_frames and not label.startswith(('圆角桌面','显示器','阅读盘支脚')):continue
                if any(lo[i]>=high[i] or hi[i]<=low[i] for i in range(3)):continue
                if tree is None:tree=bvh(ob)
                assert not tree.overlap(fixed),(frame,ob.name,label)
print('每三帧抽检两条步行路径，角色身体、服装和手部均避开桌椅与交接台。')
print('上下椅过渡逐帧检查通过，身体和衣服均能让开桌沿。')

# Import the native clips into the unmodified blue model and bind each slot on its actual rig.
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'studies/muse-chief/muse-chief.blend'))
scene=bpy.context.scene;scene.render.fps=30
rig=next(r for r in scene.objects if r.type=='ARMATURE')
with bpy.data.libraries.load(str(OUT/'Muse办公动作库.blend')) as (src,dst):
    dst.actions=list(src.actions)
assert len(dst.actions)==8
rig.animation_data_clear();anim=rig.animation_data_create()
for clip in dst.actions:
    assert clip.asset_data and len(clip.slots)==1
    anim.action=clip;anim.action_slot=clip.slots[0]
    bag=clip.layers[0].strips[0].channelbag(clip.slots[0])
    assert len(bag.fcurves)>60
    for c in bag.fcurves:
        rig.path_resolve(c.data_path)
        if clip['循环']:
            assert abs(c.evaluate(clip.frame_range[0])-c.evaluate(clip.frame_range[1]))<.002,(clip.name,c.data_path)
    scene.frame_set(int(clip.frame_range[1])//2)
    assert all(all(abs(v)<1e5 for v in b.matrix.translation) for b in rig.pose.bones)
# Third assignment with both translation, rotation and elevated floor.
station=Station(4.15,3.30,37,.48)
def dock_at(x,y,yaw,height):
    p=station.point(x,y)
    return Dock(p.x,p.y,station.yaw+yaw,station.floor,height)
src=dock_at(2,-.2,90,.71);target=dock_at(2,-2.6,0,.80)
obj=bpy.data.objects.new('迁移验证稿',None);scene.collection.objects.link(obj)
doc=Document(obj,src)
blue=Performer(rig,station,seat_height=.40,keyboard_height=.86);blue.work();blue.deliver(doc,src,target,via=[station.point(1.15,-1.75)])
assert doc.owner is None and doc.dock==target
scene.frame_set(blue.frame)
assert (obj.matrix_world.translation-target.surface).length<.002
print('通过：八段资产绑定蓝衣；三套服装、异向工位、两次文件交接及抬高地面的迁移。')




# The distributed Text Editor entry point must also work in an unrelated scene.
import runpy
sample=runpy.run_path(str(OUT/'套用到工位.py'))
for mode in ('送件','领件'):
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/'studies/muse-chief/muse-chief.blend'))
    scene=bpy.context.scene;scene.render.fps=30
    rig=next(o for o in scene.objects if o.type=='ARMATURE')
    bpy.context.view_layer.objects.active=rig
    for name,local,yaw in [('Muse.Seat',(0,0,0),0),('Muse.Source',(2,-.06,.738),90),
                           ('Muse.Target',(1.50,-2.30,.79),0),('Muse.B.01',(1.10,-1.70,0),0),
                           ('Muse.C.01',(1.10,-.65,0),0),('Muse.Paper',(0,0,0),0)]:
        obj=bpy.data.objects.new(name,None);scene.collection.objects.link(obj)
        obj.location=local;obj.rotation_euler.z=radians(yaw)
    bpy.context.view_layer.update();scene.frame_set(1)
    trial=sample['bake'](mode)
    scene.frame_set(trial.frame)
    distance=(scene.objects['Muse.Paper'].matrix_world.translation-scene.objects['Muse.Target'].matrix_world.translation).length
    assert trial.seated and distance<.002 and not trial.doc
    assert any(n==('paper.onDesk' if mode=='领件' else 'paper.onTray') for _,n in trial.cues)
    print('通过模板',mode,'结束帧',trial.frame)

