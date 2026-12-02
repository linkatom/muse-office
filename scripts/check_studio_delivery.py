"""Check the staged green-to-blue handoff against the room meshes in Blender."""
from pathlib import Path
from collections import defaultdict
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import sys
from math import cos,sin,degrees
sys.path.insert(0,str(Path(__file__).resolve().parent))
from build_studio_delivery import K
from muse_pose import Plush

s=bpy.context.scene
green=next(r for r in s.objects if r.type=='ARMATURE' and '绿' in r.name)
blue=next(r for r in s.objects if r.type=='ARMATURE' and '指挥' in r.name)
gray=next(r for r in s.objects if r.type=='ARMATURE' and '信号' in r.name)
paper=s.objects['工作文件 · 同一份分镜稿']
cover=next(o for o in paper.children if o.name.startswith('文件夹'))
def event(r,label):return next(m.frame for m in r.animation_data.action.pose_markers if m.name==label)
def local_bounds(o):
    m=o.matrix_world
    pts=[m@Vector(v) for v in o.bound_box]
    return [min(p[i] for p in pts) for i in range(3)],[max(p[i] for p in pts) for i in range(3)]
def overlaps(a,b):
    return all(a[1][k]>b[0][k]+.00004 and b[1][k]>a[0][k]+.00004 for k in (0,1,2))
def mesh_tree(o):
    return BVHTree.FromPolygons([o.matrix_world@v.co for v in o.data.vertices],[p.vertices[:] for p in o.data.polygons])

def check():
    s.frame_set(1);deps=bpy.context.evaluated_depsgraph_get()
    for tone in ('denim','pine'):
        station=s.objects['工位 · '+tone]
        assert abs(station.matrix_world.to_euler().z)<.0001
    starts=event(green,'paper.collected'),event(green,'paper.onTray'),event(blue,'paper.collected')
    a,b,c=starts
    assert a<b<event(green,'handoff.clear')<event(blue,'feet.planted')-49<c<s.frame_end
    src=s.objects['创作室 · 交接盘'];dst=s.objects['指挥室 · 交接盘']
    for frame,tray in [(1,src),(a,src),(b,dst),(c,dst)]:
        s.frame_set(frame);tf=tray.matrix_world.inverted()@paper.matrix_world
        assert (tf.translation-Vector((0,0,.738))).length<.0005 and abs(tf.to_quaternion().w)>.9999
    def position_curves(obj):
        anim=obj.animation_data
        curves=anim.action.layers[0].strips[0].channelbag(anim.action_slot).fcurves
        return [curves.find('location',index=k) for k in range(3)]
    folio_curves=position_curves(paper);root_curves=position_curves(green);tech_curves=position_curves(gray)
    desk_origin=Vector([v.evaluate(1) for v in tech_curves])
    start=s['技术室切网页起始帧']
    click=event(gray,'site.clicked.anywhere');opened=event(gray,'site.opened.anywhere')
    assert a<start<click==start+45 and opened==click+4<b
    for f in [start,click-1,click,opened-1,opened,opened+100]:
        s.frame_set(f)
        for kind,frame in [('launch',click),('page',opened)]:
            panel=bpy.data.materials['工位 · slate · '+kind]
            switches={node.label:node.inputs[0].default_value for node in panel.node_tree.nodes if node.type=='MIX_RGB'}
            assert switches['anywhere']==float(f>=frame) and switches['bilibili']==0,(kind,f,switches)
    s.frame_set(click)
    pointer=s.objects['公共网站 · 鼠标指针']
    assert abs(.5-pointer.location.x/.90-271/320)<.001 and abs(.5-pointer.location.z/.512-142/166)<.001
    print('灰衣独立切网页，左屏选中与右屏打开帧',click,opened,flush=True)
    cross=[];last={}
    for frame in range(1,s.frame_end+1):
        if b<=frame<=c:
            pos=Vector([v.evaluate(frame) for v in folio_curves])
            assert (pos-Vector((*dst.location[:2],.738))).length<.0005
        if frame<b and frame>a:
            for name,y,x1,x2 in [('创作',6.25,6.99,9.06),('指挥',4.25,3.08,5.24)]:
                x=root_curves[0].evaluate(frame)/K;ypos=-root_curves[1].evaluate(frame)/K
                if name in last and (last[name]-y)*(ypos-y)<0 and x1<x<x2:
                    assert x1+.48<x<x2-.48,(frame,name,x);cross.append((name,frame))
                last[name]=ypos
        assert (Vector([v.evaluate(frame) for v in tech_curves])-desk_origin).length<.0001
    assert [name for name,f in cross]==['创作','指挥'],cross
    curves=green.animation_data.action.layers[0].strips[0].channelbag(green.animation_data.action_slot).fcurves
    yaw=curves.find('rotation_euler',index=2)
    speeds=[];turns=[]
    for f in range(cross[0][1],cross[1][1]):
        step=Vector([curve.evaluate(f+1)-curve.evaluate(f) for curve in root_curves[:2]])
        heading=yaw.evaluate(f+.5)
        speeds.append(step.length);turns.append(abs(degrees(yaw.evaluate(f+1)-yaw.evaluate(f))))
        assert step.normalized().dot(Vector((sin(heading),-cos(heading))))>.98,(f,'侧滑',step,heading)
    assert min(speeds)>.006 and max(turns)<4.5,(min(speeds),max(turns))
    print('走廊逐帧速度范围 BU/帧',round(min(speeds),4),round(max(speeds),4),
          '最大转角 度/帧',round(max(turns),2),flush=True)
    plush=Plush(green,clear_animation=False)
    planted_steps=[]
    for cue in ('corridor.enter','corridor.turn'):
        prev=None
        for frame in range(event(green,cue)-25,event(green,cue)+26):
            s.frame_set(frame)
            soles=[]
            for side in ('L','R'):
                bone=green.pose.bones['foot.'+side]
                sole=green.matrix_world@bone.matrix@bone.bone.matrix_local.inverted()@plush.soles[side]
                soles.append(sole)
            if prev:
                planted_steps.append(min((a-b).length for a,b in zip(soles,prev)))
            assert abs(min(p.z for p in soles))<.009,(frame,'脚掌离地',soles)
            prev=soles
    assert max(planted_steps)<.009,('弯道支撑脚位移',max(planted_steps))
    print('两处弯道支撑脚的单帧最大位移 BU',round(max(planted_steps),5),flush=True)
    print('两扇门依次通过',cross,'同一份文件的取、放、取',starts,flush=True)
    s.frame_set(1)
    geo_names=('墙 ·','墙帽','门柱','圆角桌面','软椅','毡底文件盘','托稿层板','内衬','后挡边','盘侧边','托盘中柱','交接台脚',
               '桌脚','指挥室矮柜','分镜画框','软木留言板','显示器','屏架','屏脚','陶盆','厚叶','方案卷宗')
    stat=[]
    for ob in s.objects:
        if ob.type=='MESH' and ob.name.startswith(geo_names):
            ob=ob.evaluated_get(deps);stat.append((ob.name,local_bounds(ob),mesh_tree(ob)))
    rigs=[green,blue];body={r.name:[m for m in r.children if m.type=='MESH' and '绒尖' not in m.name] for r in rigs}
    errors=defaultdict(list)
    chair={r.name:event(r,'feet.planted') for r in rigs}
    end_chair=event(green,'chair.seated')
    hand_frames={f for frame in starts for f in range(frame-41,frame+48)}
    for frame in sorted(set(range(1,max(s.frame_end,end_chair)+1,4))|hand_frames):
        s.frame_set(frame)
        fg=cover.evaluated_get(deps);fb=local_bounds(fg);ft=mesh_tree(fg)
        for name,bo,tr in stat:
            if overlaps(fb,bo) and ft.overlap(tr):errors['分镜稿',name].append(frame)
        both=[];near_each_other=(green.location-blue.location).length<2.1
        for r in rigs:
            rp=r.location
            seated=frame<chair[r.name]-50 or (r==green and frame>end_chair)
            if seated and frame>1 and not near_each_other:
                both.append([]);continue
            near=[it for it in stat if it[1][0][0]<rp.x+1.8 and it[1][1][0]>rp.x-1.8
                  and it[1][0][1]<rp.y+1.8 and it[1][1][1]>rp.y-1.8]
            if seated and frame>1:near=[]
            elif frame<=chair[r.name] or (r==green and frame>=end_chair-49):
                near=[f for f in near if not f[0].startswith('软椅')]
            rmeshes=[]
            for ob in body[r.name]:
                ev=ob.evaluated_get(deps);box=local_bounds(ev);tree=None
                for name,bb,fixed in [*near,('分镜稿',fb,ft)]:
                    if not overlaps(box,bb):continue
                    if tree is None:tree=mesh_tree(ev)
                    if tree.overlap(fixed):errors[r.name[:7]+' '+ob.name,name].append(frame)
                rmeshes.append((ev,box,tree))
            both.append(rmeshes)
        if near_each_other:
            for left,lb,lt in both[0]:
                for right,rb,rt in both[1]:
                    if not overlaps(lb,rb):continue
                    if lt is None:lt=mesh_tree(left)
                    if lt.overlap(rt if rt else mesh_tree(right)):errors[left.name,right.name].append(frame)
    for key,frames in errors.items():print('碰撞',key,min(frames),max(frames),len(frames),flush=True)
    assert not errors,'见上面的物体和帧号'
    assert not [im.name for im in bpy.data.images if im.source=='FILE' and not im.packed_file]
    print('完成动作、门洞、家具、角色间隙和文件接触检查。',flush=True)
if __name__=='__main__':check()

