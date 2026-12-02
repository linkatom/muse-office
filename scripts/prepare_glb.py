"""
Blender 5.3+ batch model normalization & cleanup helper:
Centers X/Z footprint, snaps min Y (Z-up in Blender -> Y-up in GLB) to 0,
applies smooth shading, optional decimation if >24k triangles, and exports GLB.

Usage:
  blender --background --python scripts/prepare_glb.py -- input.glb output.glb
"""
import sys
import bpy
from mathutils import Vector

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
if len(args) < 2:
    print("Usage: blender --background --python prepare_glb.py -- <input> <output>")
    sys.exit(1)

src_path, dst_path = args[0], args[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
ext = src_path.lower()
if ext.endswith(".glb") or ext.endswith(".gltf"):
    bpy.ops.import_scene.gltf(filepath=src_path)
elif ext.endswith(".fbx"):
    bpy.ops.import_scene.fbx(filepath=src_path)
elif ext.endswith(".obj"):
    bpy.ops.wm.obj_import(filepath=src_path)
else:
    print(f"Unsupported format: {src_path}")
    sys.exit(1)

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    print("No meshes found")
    sys.exit(1)

min_c = Vector((1e9, 1e9, 1e9))
max_c = Vector((-1e9, -1e9, -1e9))

for obj in meshes:
    for p in obj.data.polygons:
        p.use_smooth = True
    tri_count = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
    if tri_count > 24000:
        mod = obj.modifiers.new(name="AutoDecimate", type="DECIMATE")
        mod.ratio = 20000.0 / tri_count
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)

    for corner in obj.bound_box:
        wc = obj.matrix_world @ Vector(corner)
        min_c.x = min(min_c.x, wc.x)
        min_c.y = min(min_c.y, wc.y)
        min_c.z = min(min_c.z, wc.z)
        max_c.x = max(max_c.x, wc.x)
        max_c.y = max(max_c.y, wc.y)
        max_c.z = max(max_c.z, wc.z)

cx = (min_c.x + max_c.x) * 0.5
cy = (min_c.y + max_c.y) * 0.5
height = max(max_c.z - min_c.z, 1e-4)
scale = 1.2 / height

for obj in bpy.context.scene.objects:
    if obj.parent is None:
        obj.location.x = (obj.location.x - cx) * scale
        obj.location.y = (obj.location.y - cy) * scale
        obj.location.z = (obj.location.z - min_c.z) * scale
        obj.scale *= scale

bpy.ops.export_scene.gltf(
    filepath=dst_path,
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_normals=True,
    export_materials="EXPORT",
)
print(f"Prepared GLB saved to {dst_path}")
