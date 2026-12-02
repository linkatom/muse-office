"""Check desk transfers and both outgoing routes for each document handler."""
from collections import defaultdict
from pathlib import Path
import sys,bpy
sys.path.insert(0,str(Path(__file__).resolve().parent))
from export_daily_studio import setup,actor_take
from daily_offices import west_office
from daily_interiors import dress_studio

s,rigs,rooms,desks=setup()
original_names={o.name for o in s.objects}
west_office(s)
dress_studio(s)
from check_studio_delivery import mesh_tree,local_bounds,overlaps
role=sys.argv[-1];rig=rigs[role];prop=s.objects['工作文件 · 同一份分镜稿']
a,clips,extra=actor_take(role,rig,rooms,desks,prop)
s.frame_set(1);deps=bpy.context.evaluated_depsgraph_get()
prefix=('墙 ·','墙帽','门柱','圆角桌面','毡底文件盘','托稿层板','内衬','后挡边','盘侧边',
        '托盘中柱','交接台脚','桌脚','指挥室矮柜','显示器','屏架','屏脚','陶盆','厚叶','键盘','软椅')
fixed=[]
for o in s.objects:
    if o.type=='MESH' and (o.name.startswith(prefix) or o.name not in original_names):
        ev=o.evaluated_get(deps);fixed.append((o.name,local_bounds(ev),mesh_tree(ev)))
body=[o for o in rig.children if o.type=='MESH' and '绒尖' not in o.name]
cover=next(o for o in prop.children if o.name.startswith('文件夹'))
issues=defaultdict(list)
chair=[(f-50,f) for f,label in a.cues if label in ('chair.seated','feet.planted')]
frames=set(range(clips['collect'][0],a.frame+1,5))
markers=[*extra['events'].items(),*(item for route in extra['routes'].values() for item in route.items())]
for name,f in markers:
    if name!='clear':frames.update(range(f-19,f+27))
for f in sorted(frames):
    s.frame_set(f);p=rig.location
    near=[item for item in fixed if item[1][0][0]-1.8<p.x<item[1][1][0]+1.8
          and item[1][0][1]-1.8<p.y<item[1][1][1]+1.8]
    at_chair=any(lo<=f<=hi for lo,hi in chair)
    for o in [cover,*body]:
        ev=o.evaluated_get(deps);box=local_bounds(ev);tree=None
        for name,bb,t in near:
            if at_chair and name.startswith('软椅'):continue
            if not overlaps(bb,box):continue
            if tree is None:tree=mesh_tree(ev)
            if tree.overlap(t):issues[o.name,name].append(f)
for key,frames in issues.items():print('穿模',key,min(frames),max(frames),len(frames),flush=True)
assert not issues,role
print('通过桌边、走廊、工位和交接盘检查',role)
