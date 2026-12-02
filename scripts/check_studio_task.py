"""Validate the same delivery contract and clearance for any two studio roles."""
from collections import defaultdict
import bpy
from mathutils import Vector
from check_studio_delivery import local_bounds,overlaps,mesh_tree


def check(task,actors,rooms):
    s=bpy.context.scene;deps=bpy.context.evaluated_depsgraph_get()
    e=task.events;src,dst=rooms[task.sender],rooms[task.receiver]
    assert e[task.trigger]<=e['sender.depart']<e[task.trigger]+72
    assert not task.dispatch(task.trigger,e[task.trigger],actors,rooms)
    other=type(task)(task.sender,task.receiver,task.document,task.trigger)
    assert not other.dispatch('unrelated',1,actors,rooms) and not other.events
    giver=actors[task.sender];taker=actors[task.receiver]
    at,placed,got=[e[k] for k in ('sender.took','paper.onTray','receiver.took')]
    assert at<e['sender.leftRoom']<e['sender.enteredRoom']<placed<e['handoff.clear']<=e['receiver.depart']<got
    assert task.document.owner is taker and giver.seated and not giver.doc
    root=task.document.obj;cover=next(o for o in root.children if o.name.startswith('文件夹'))
    for frame,tray in [(1,src.tray),(at,src.tray),(placed,dst.tray),(e['handoff.clear'],dst.tray),(got,dst.tray)]:
        s.frame_set(frame)
        assert (root.matrix_world.translation-tray.surface).length<.001
    def curves(ob):
        anim=ob.animation_data
        return anim.action.layers[0].strips[0].channelbag(anim.action_slot).fcurves
    sheet=[curves(root).find('location',index=i) for i in range(3)]
    fixed=dst.tray.surface
    for f in range(placed,got+1):
        assert (Vector([c.evaluate(f) for c in sheet])-fixed).length<.001
    idle=next(a for a in actors.values() if a not in (giver,taker))
    for actor,end in [(taker,e['receiver.depart']),(idle,s.frame_end)]:
        xyz=[curves(actor.actor.rig).find('location',index=i) for i in range(3)]
        assert all(abs(c.evaluate(f)-c.evaluate(1))<.001 for c in xyz for f in range(1,end+1))
        finger=curves(actor.actor.rig).find('pose.bones["hand.R"].rotation_quaternion',index=1)
        vals=[finger.evaluate(f) for f in range(placed,e['handoff.clear']+1,3)]
        assert max(vals)-min(vals)>.015,'等待收件时须仍在用电脑'
    geo=('墙 ·','墙帽','门柱','圆角桌面','软椅','毡底文件盘','托稿层板','内衬','后挡边','盘侧边',
         '托盘中柱','交接台脚','桌脚','指挥室矮柜','分镜画框','软木留言板','显示器','屏架','屏脚','陶盆','厚叶','方案卷宗')
    s.frame_set(1)
    fixed=[]
    for ob in s.objects:
        if ob.type=='MESH' and ob.name.startswith(geo):
            ev=ob.evaluated_get(deps);fixed.append((ob.name,local_bounds(ev),mesh_tree(ev)))
    errors=defaultdict(list)
    body={a:[o for o in a.actor.rig.children if o.type=='MESH' and '绒尖' not in o.name] for a in (giver,taker)}
    chair_end=next(f for f,k in giver.cues if k=='chair.seated')
    on_floor={a:next(f for f,k in a.cues if k=='feet.planted') for a in body}
    frames=set(range(1,max(s.frame_end,chair_end)+1,4))
    for touch in (at,placed,got):frames.update(range(touch-38,touch+39))
    for f in sorted(frames):
        s.frame_set(f)
        paper=cover.evaluated_get(deps);pb=local_bounds(paper);pt=mesh_tree(paper)
        for name,bb,tree in fixed:
            if overlaps(pb,bb) and pt.overlap(tree):errors['稿件',name].append(f)
        close=(giver.actor.rig.location-taker.actor.rig.location).length<2.1
        bodies=[]
        for actor in body:
            pos=actor.actor.rig.location
            seated=f<on_floor[actor]-49 or (actor==giver and f>chair_end)
            candidates=[] if seated else [(n,b,t) for n,b,t in fixed if
                b[0][0]<pos.x+1.8 and b[1][0]>pos.x-1.8 and b[0][1]<pos.y+1.8 and b[1][1]>pos.y-1.8 and
                not(n.startswith('软椅') and (f<=on_floor[actor] or (actor==giver and f>=chair_end-49)))]
            meshes=[]
            if not seated or close:
                for ob in body[actor]:
                    ev=ob.evaluated_get(deps);box=local_bounds(ev);tree=None
                    for name,bb,bt in [*candidates,('稿件',pb,pt)]:
                        if not overlaps(box,bb):continue
                        if tree is None:tree=mesh_tree(ev)
                        if tree.overlap(bt):errors[ob.name,name].append(f)
                    if close:meshes.append((ev,box,tree))
            bodies.append(meshes)
        if close:
            for l,lb,lt in bodies[0]:
                for r,rb,rt in bodies[1]:
                    if overlaps(lb,rb):
                        if lt is None:lt=mesh_tree(l)
                        if lt.overlap(rt if rt else mesh_tree(r)):errors[l.name,r.name].append(f)
    for pair,frames in errors.items():print('碰撞',pair,min(frames),max(frames),len(frames),flush=True)
    assert not errors,'路线或操作区有穿模'
    print('通过',task.sender,task.receiver,'两扇门、家具、人物、文件、接件条件和独立工作均已检查。',flush=True)
