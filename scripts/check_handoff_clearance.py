"""Check the forward gait, carried paper and outfit from entrance to exit."""
from pathlib import Path
import bpy
from mathutils.bvhtree import BVHTree
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.open_mainfile(filepath=str(root / 'studies/window-office/handoff/窗边办公室·送稿与取稿.blend'))
scene = bpy.context.scene
graph = bpy.context.evaluated_depsgraph_get()
creator = next(o for o in scene.objects if o.type=='ARMATURE' and '创作者' in o.name)
paper = next(o for o in scene.objects if o.name.startswith('三格分镜样稿'))


def bounds(obj):
    points = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    return [min(p[i] for p in points) for i in range(3)], [max(p[i] for p in points) for i in range(3)]


def bvh(obj):
    mesh = obj.data
    return BVHTree.FromPolygons([obj.matrix_world @ v.co for v in mesh.vertices],
                                [p.vertices[:] for p in mesh.polygons])


furniture = []
for obj in scene.objects:
    if obj.type!='MESH' or obj.parent==paper or obj.users_collection[0].name[:2] not in ('03','06','08','09'):
        continue
    ob = obj.evaluated_get(graph)
    furniture.append((obj.name, *bounds(ob), bvh(ob)))

pieces = [o for o in creator.children if o.type=='MESH' and '绒尖' not in o.name]
previous = None
# The architectural prisms store vertices in world coordinates.
threshold = bpy.data.objects['齐平木门槛']
door_y = sum((threshold.matrix_world @ v.co).y for v in threshold.data.vertices) / len(threshold.data.vertices)
crossings = []
for frame in range(1,368):
    scene.frame_set(frame)
    here = creator.matrix_world.translation.copy()
    forward = creator.matrix_world.to_quaternion() @ Vector((0,-1,0))
    head = creator.pose.bones['head']
    gaze = (head.matrix.to_quaternion() @ head.bone.matrix_local.to_quaternion().inverted()) @ Vector((0,-1,0))
    if abs(gaze.x) > .01:
        raise RuntimeError(f'第 {frame} 帧头部单独侧转')
    if previous is not None and (here.y>=door_y)!=(previous.y>=door_y):
        crossings.append(here.y>door_y)
    if previous is not None and (here-previous).length > .0001:
        # Immediately after release the actor takes one short step straight
        # back to clear the lip, then turns in place and walks forward again.
        backing_away = 198<=frame<=213
        expected = -forward if backing_away else forward
        if (here-previous).normalized().dot(expected) < .98:
            raise RuntimeError(f'第 {frame} 帧移动方向偏离身体正面')
    previous = here
    carried = [o for o in paper.children_recursive if o.type=='MESH'] if frame<155 else []
    for piece in pieces+carried:
        ob = piece.evaluated_get(graph)
        lo, hi = bounds(ob)
        tree = None
        for name, low, high, surface in furniture:
            if any(hi[i]<low[i] or lo[i]>high[i] for i in range(3)):
                continue
            if tree is None:
                tree = bvh(ob)
            if tree.overlap(surface):
                raise RuntimeError(f'第 {frame} 帧，{piece.name} 与 {name} 相交')
assert crossings == [True,False], '来访者应穿过同一门槛进入并离开'
print('通过：连续 367 帧，正向进出同一扇门，无独立侧头，角色及途中稿件避开门框和家具')
