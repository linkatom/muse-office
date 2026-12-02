import bpy
import bmesh
import math
from pathlib import Path

OUT_DIR = Path(r"C:\work\office\public\assets\models\studio")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.45, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_beveled_box(name, size_xyz, loc_xyz, mat, bevel_width=0.018, segments=3, rot_xyz=(0, 0, 0)):
    sx, sy, sz = size_xyz
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    bmesh.ops.bevel(
        bm,
        geom=bm.edges[:] + bm.verts[:],
        offset=min(bevel_width, min(sx, sy, sz) * 0.32),
        segments=segments,
        profile=0.5,
        affect='EDGES',
    )
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()

    obj.data.materials.append(mat)
    obj.location = loc_xyz
    obj.rotation_euler = rot_xyz
    return obj


def add_smooth_cylinder(name, radius, depth, loc_xyz, mat, vertices=28, rot_xyz=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc_xyz, rotation=rot_xyz)
    obj = bpy.context.active_object
    obj.name = name
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def export_glb(filename):
    target = str(OUT_DIR / filename)
    bpy.ops.export_scene.gltf(
        filepath=target,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials='EXPORT',
    )
    print(f"Exported {target}")


def build_studio_desk_pro():
    clear_scene()
    oak = make_mat("OakWood", (0.76, 0.56, 0.36, 1.0), roughness=0.52)
    leg_mat = make_mat("CreamSteel", (0.92, 0.90, 0.87, 1.0), roughness=0.38, metallic=0.15)
    pad_mat = make_mat("FeltPad", (0.20, 0.24, 0.31, 1.0), roughness=0.88)
    brass = make_mat("BrassAccent", (0.83, 0.64, 0.32, 1.0), roughness=0.28, metallic=0.75)

    # Rounded Scandinavian beveled tabletop (1.55m x 0.78m x 0.045m at Z=0.76)
    add_beveled_box("TableTop", (1.56, 0.78, 0.048), (0, 0, 0.756), oak, bevel_width=0.022, segments=4)
    # Recessed lower drawer shelf (back side +Y -> glTF -Z)
    add_beveled_box("UnderTray", (1.28, 0.52, 0.055), (0, 0.06, 0.705), leg_mat, bevel_width=0.012, segments=2)
    # Soft felt desk mat (front user side -Y -> glTF +Z)
    add_beveled_box("DeskPad", (0.86, 0.38, 0.008), (0.04, -0.12, 0.784), pad_mat, bevel_width=0.003, segments=2)

    # 4 splayed tapered wooden/steel legs sitting cleanly at Z=0..0.735
    for lx in (-0.66, 0.66):
        for ly in (-0.28, 0.28):
            tilt_x = 0.08 if ly < 0 else -0.08
            tilt_y = -0.06 if lx < 0 else 0.06
            add_smooth_cylinder(
                f"Leg_{lx}_{ly}",
                0.026,
                0.735,
                (lx, ly, 0.367),
                oak,
                vertices=20,
                rot_xyz=(tilt_x, tilt_y, 0),
            )
            add_smooth_cylinder(f"Foot_{lx}_{ly}", 0.03, 0.03, (lx * 1.03, ly * 1.06, 0.015), brass, vertices=18)

    export_glb("studio_desk_pro.glb")


def build_studio_boss_desk():
    clear_scene()
    walnut = make_mat("WalnutWood", (0.42, 0.26, 0.16, 1.0), roughness=0.44)
    leather = make_mat("BossLeather", (0.16, 0.18, 0.24, 1.0), roughness=0.65)
    brass = make_mat("BrassTrim", (0.86, 0.67, 0.34, 1.0), roughness=0.25, metallic=0.8)

    # Executive main slab + L-return wing (front away +Y -> glTF -Z; boss sits -Y -> glTF +Z)
    add_beveled_box("MainTop", (1.85, 0.88, 0.06), (0, 0, 0.77), walnut, bevel_width=0.024, segments=4)
    add_beveled_box("WingTop", (0.72, 1.25, 0.055), (-0.72, 0.45, 0.768), walnut, bevel_width=0.02, segments=4)
    # Executive modesty front panel & brass inlay strip
    add_beveled_box("ModestyPanel", (1.68, 0.04, 0.68), (0, 0.36, 0.41), walnut, bevel_width=0.01, segments=2)
    add_beveled_box("BrassInlay", (1.70, 0.05, 0.025), (0, 0.36, 0.68), brass, bevel_width=0.005, segments=2)
    # Drawer pedestal
    add_beveled_box("DrawerPedestal", (0.56, 0.72, 0.72), (-0.72, 0.68, 0.36), walnut, bevel_width=0.016, segments=3)
    # Brass handles
    for hz in (0.22, 0.42, 0.60):
        add_beveled_box(f"Handle_{hz}", (0.14, 0.02, 0.016), (-0.72, 1.045, hz), brass, bevel_width=0.004, segments=2)
    # Right legs
    for ly in (-0.32, 0.32):
        add_beveled_box(f"RightLeg_{ly}", (0.06, 0.06, 0.74), (0.82, ly, 0.37), brass, bevel_width=0.012, segments=2)
    # Leather desk blotter
    add_beveled_box("Blotter", (0.88, 0.44, 0.008), (0.1, -0.1, 0.804), leather, bevel_width=0.003, segments=2)

    export_glb("studio_boss_desk.glb")


def build_studio_monitor_curved():
    clear_scene()
    alu = make_mat("BrushedAlu", (0.82, 0.84, 0.87, 1.0), roughness=0.28, metallic=0.82)
    bezel = make_mat("MatteBezel", (0.11, 0.13, 0.17, 1.0), roughness=0.38, metallic=0.15)
    screen = make_mat("ScreenGlow", (0.06, 0.09, 0.14, 1.0), roughness=0.18)

    # Rounded base & sleek angled neck (neck behind +Y -> glTF -Z; screen faces -Y -> glTF +Z)
    add_beveled_box("Base", (0.24, 0.16, 0.014), (0, 0, 0.007), alu, bevel_width=0.005, segments=3)
    add_beveled_box("Neck", (0.055, 0.022, 0.24), (0, 0.04, 0.12), alu, bevel_width=0.006, segments=2, rot_xyz=(-0.15, 0, 0))
    # Main wide screen body
    add_beveled_box("Body", (0.72, 0.032, 0.42), (0, -0.02, 0.30), bezel, bevel_width=0.012, segments=3)
    # Recessed display face facing +Z toward user
    add_beveled_box("GlassFace", (0.68, 0.01, 0.38), (0, -0.036, 0.305), screen, bevel_width=0.002, segments=2)

    export_glb("studio_monitor_curved.glb")


def build_studio_peripherals():
    clear_scene()
    body = make_mat("AluSilver", (0.88, 0.88, 0.90, 1.0), roughness=0.34, metallic=0.45)
    key = make_mat("CreamKeycap", (0.96, 0.94, 0.90, 1.0), roughness=0.55)
    accent = make_mat("CoralKey", (0.88, 0.45, 0.26, 1.0), roughness=0.48)

    add_beveled_box("KBBase", (0.36, 0.13, 0.018), (0, 0, 0.009), body, bevel_width=0.006, segments=3)
    for r in range(4):
        for c in range(11):
            kx = -0.15 + c * 0.03
            ky = -0.04 + r * 0.026
            m = accent if (r == 0 and c == 0) or (r == 3 and c == 10) else key
            add_beveled_box(f"K_{r}_{c}", (0.024, 0.020, 0.010), (kx, ky, 0.021), m, bevel_width=0.002, segments=2)
    export_glb("studio_keyboard.glb")

    clear_scene()
    ceramic = make_mat("CeramicCream", (0.98, 0.96, 0.92, 1.0), roughness=0.22)
    espresso = make_mat("Espresso", (0.16, 0.09, 0.05, 1.0), roughness=0.18)
    add_smooth_cylinder("MugBody", 0.048, 0.105, (0, 0, 0.052), ceramic, vertices=28)
    add_smooth_cylinder("Coffee", 0.042, 0.01, (0, 0, 0.098), espresso, vertices=24)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.03, minor_radius=0.009, location=(0.048, 0, 0.054), rotation=(math.pi / 2, 0, 0))
    h = bpy.context.active_object
    for p in h.data.polygons:
        p.use_smooth = True
    h.data.materials.append(ceramic)
    export_glb("studio_coffee_mug.glb")


def build_studio_planter_pot():
    clear_scene()
    pot_mat = make_mat("CreamCeramic", (0.95, 0.92, 0.86, 1.0), roughness=0.38)
    soil_mat = make_mat("DarkSoil", (0.20, 0.14, 0.09, 1.0), roughness=0.92)
    wood_stand = make_mat("StandOak", (0.68, 0.48, 0.30, 1.0), roughness=0.52)

    # Raised minimalist wood plant stand legs
    for ang in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
        lx = math.cos(ang) * 0.18
        ly = math.sin(ang) * 0.18
        add_smooth_cylinder(f"StandLeg_{ang:.1f}", 0.02, 0.24, (lx, ly, 0.12), wood_stand, vertices=16)

    # Smooth tapered ceramic pot
    bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=0.26, depth=0.36, location=(0, 0, 0.34))
    pot = bpy.context.active_object
    for p in pot.data.polygons:
        p.use_smooth = True
    pot.data.materials.append(pot_mat)

    add_smooth_cylinder("SoilDisc", 0.23, 0.04, (0, 0, 0.50), soil_mat, vertices=28)
    export_glb("studio_planter_pot.glb")


if __name__ == "__main__":
    build_studio_desk_pro()
    build_studio_boss_desk()
    build_studio_monitor_curved()
    build_studio_peripherals()
    build_studio_planter_pot()
