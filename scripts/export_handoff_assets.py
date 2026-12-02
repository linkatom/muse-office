"""Export the corrected office, its two performers and the manuscript for live playback.

blender -b --python-exit-code 1 --python scripts/export_handoff_assets.py
node scripts/build_handoff_live.mjs
"""
from pathlib import Path
import tempfile

import bmesh
import bpy


root = Path(__file__).resolve().parents[1]
out = Path(tempfile.gettempdir()) / 'muse-handoff-live'
out.mkdir(exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(root / 'studies/window-office/handoff/窗边办公室·送稿与取稿.blend'))
scene = bpy.context.scene
scene.frame_end = int(next(o for o in scene.objects if o.type=='ARMATURE' and '创作者' in o.name)
                      .animation_data.action.frame_range[1])
# Blender's glTF sheen extension encodes the tint without the Principled weight.
for mat in bpy.data.materials:
    shader = mat.node_tree.nodes.get('Principled BSDF') if mat.node_tree else None
    if shader:
        tint = shader.inputs['Sheen Tint']
        weight = shader.inputs['Sheen Weight'].default_value
        tint.default_value = (*[v*weight for v in tint.default_value[:3]], 1)


def export(name, objects, animated=False):
    scene.frame_set(1)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=str(out / (name + '.glb')), export_format='GLB', use_selection=True,
        export_apply=not animated or name=='paper', export_animations=animated,
        export_animation_mode='SCENE', export_frame_range=True, export_frame_step=2,
        export_anim_slide_to_zero=True, export_skins=True, export_extras=False,
        export_cameras=False, export_lights=False)


paper = next(o for o in scene.objects if o.name.startswith('三格分镜样稿'))
folio = [paper, *paper.children_recursive]
room = [o for c in scene.collection.children if c.name[:2] in ('01','02','03','04','06','08','09')
        for o in c.objects if o not in folio and not o.hide_render]
export('room',room)
export('paper',folio,True)
for role, title in [('creator','创作者'),('chief','指挥')]:
    rig = next(o for o in scene.objects if o.type=='ARMATURE' and title in o.name)
    for obj in rig.children:
        if '定向绒尖' not in obj.name:
            continue
        # The master has four vertices per tuft. Keep whole tufts and their skin weights.
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index//4 % 9], context='VERTS')
        bm.to_mesh(obj.data)
        bm.free()
    export(role,[rig,*rig.children_recursive],True)
(out/'fps.txt').write_text(str(scene.render.fps / scene.render.fps_base))
