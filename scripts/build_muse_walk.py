"""Key and verify the two-step walk on the approved standing Muse rig.

Run with Blender in background mode. The exported Action is in place. In the
Blender study the tracking camera and actor advance together over a fixed floor.
"""
import math
import os
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion, Vector


ROOT = Path(__file__).resolve().parents[1] / 'studies' / 'muse-chief'
OUT = ROOT / 'walk'
FRAMES = 64
FPS = 48
STRIDE = .28
STANCE = .625
LIFT = .045
TMP = Path(os.environ.get('MUSE_WALK_FRAMES', Path(tempfile.gettempdir()) / 'muse-walk-frames'))
OUT.mkdir(exist_ok=True)
TMP.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT / 'muse-chief.blend'))
s = bpy.context.scene
rig = next(o for o in s.objects if o.type == 'ARMATURE')
bones = rig.pose.bones
rest = {b.name: b.bone.matrix_local.to_quaternion() for b in bones}
hips = bones['pelvis'].bone.head_local
identity = Quaternion()
X, Y, Z = (Vector(axis) for axis in ((1,0,0), (0,1,0), (0,0,1)))
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
s.render.fps = FPS
s.frame_start, s.frame_end = 1, FRAMES + 1


def rotate(axis, degrees):
    return Quaternion(axis, math.radians(degrees))


def target_foot(phase, sign):
    swing = min(1., max(0., (phase - STANCE) / (1 - STANCE)))
    ease = swing**3 * (10 - 15*swing + 6*swing**2)
    rise = math.sin(math.pi*swing)**2
    # The stance foot cancels forward travel exactly. The minimum-jerk swing
    # meets it with the same velocity and acceleration at both contacts.
    offset = Vector((sign*.008*rise, STRIDE*(phase - STANCE/2 - ease), LIFT*rise))
    pitch = 4*math.sin(2*math.pi*swing)*rise
    return offset, rotate(X, pitch)


def turn_toward(name, direction, limit):
    bone = bones[name].bone
    rotation = (bone.tail_local-bone.head_local).rotation_difference(direction)
    return identity.slerp(rotation, min(1., math.radians(limit)/max(rotation.angle,1e-8)))


def key_pose(frame, phase):
    wave = math.tau*phase
    transfer = math.sin(wave - .30)
    low = math.cos(2*wave - 1.05)
    shift = Vector((.054*transfer, -.003*math.sin(2*wave), -.016-.010*low))
    pelvis = rotate(Z, -2.3*math.cos(wave)) @ rotate(Y, 2.5*transfer)
    chest = rotate(Z, 2.7*math.cos(wave-.18)) @ rotate(Y, 1.4*math.sin(wave-.43)) @ rotate(X, 1.4)
    head = rotate(Z, .9*math.cos(wave-.36)) @ rotate(Y, .85*math.sin(wave-.61)) @ rotate(X, .55+.65*math.cos(2*wave-1.55))
    world = {'root': identity, 'pelvis': pelvis, 'spine': pelvis.slerp(chest,.47), 'chest': chest,
             'neck': chest.slerp(head,.50), 'head': head}
    heads = {}
    for side, sign, offset in [('L',1,0), ('R',-1,.5)]:
        leg_phase = (phase + offset) % 1
        foot_pos, foot_rot = target_foot(leg_phase, sign)
        thigh_name = 'thigh.'+side
        hip = hips + shift + pelvis @ (bones[thigh_name].bone.head_local-hips)
        ankle = bones['foot.'+side].bone.head_local + foot_pos
        # The lower leg is wider than its skeleton is long. Allow the stuffing
        # between hip, knee and ankle to shorten when loaded. A rigid human IK
        # fold would swing the front surface of this broad calf through the pad.
        shin_name = 'shin.'+side
        upper_shift = hip - bones[thigh_name].bone.head_local
        knee = bones[shin_name].bone.head_local + .28*upper_shift + .72*foot_pos
        knee.y -= .004 + foot_pos.z*.10
        thigh = turn_toward(thigh_name,knee-hip,5)
        shin = turn_toward(shin_name,ankle-knee,2.4)
        heads[thigh_name], heads[shin_name], heads['foot.'+side] = hip, knee, ankle
        world.update({thigh_name: thigh, 'shin.'+side: shin, 'foot.'+side: foot_rot})
        arm_phase = math.tau*leg_phase
        upper = chest @ rotate(X, 8.0*math.cos(arm_phase-.20))
        forearm = upper @ rotate(X, -3.5+2.3*math.cos(arm_phase-.62))
        world.update({'clavicle.'+side: chest, 'upper_arm.'+side: upper, 'forearm.'+side: forearm,
                      'hand.'+side: forearm @ rotate(X, 1.1*math.sin(arm_phase-.7))})
    bones['pelvis'].location = rest['pelvis'].inverted() @ shift
    bones['pelvis'].keyframe_insert(data_path='location', frame=frame, group='pelvis')
    for name, delta in world.items():
        if name == 'root':
            continue
        pb = bones[name]
        local = rest[name].inverted() @ world[pb.parent.name].inverted() @ delta @ rest[name]
        local.make_compatible(pb.rotation_quaternion)
        pb.rotation_quaternion = local.normalized()
        pb.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=name)
        if name.startswith(('shin.','foot.')):
            parent = pb.parent.name
            bind_offset = pb.bone.head_local-pb.parent.bone.head_local
            joint_offset = world[parent].inverted() @ (heads[name]-heads[parent]) - bind_offset
            pb.location = rest[name].inverted() @ joint_offset
            pb.keyframe_insert(data_path='location',frame=frame,group=name)


for i in range(FRAMES+1):
    key_pose(i+1, (i % FRAMES)/FRAMES)
action = rig.animation_data.action
action.name = 'Walk_SmallSteps'
action.use_fake_user = True
rig['walk_stride_m'] = STRIDE
rig['walk_cycle_seconds'] = FRAMES/FPS
rig['walk_forward_speed_m_s'] = STRIDE*FPS/FRAMES
for f, name in [(1,'左脚落地'),(4,'左侧承重'),(11,'右脚经过'),(17,'右脚落地'),(20,'右侧承重'),(27,'左脚经过')]:
    s.timeline_markers.new(name,frame=2*f-1)


def points(obj):
    data = np.empty(3*len(obj.data.vertices), np.float32)
    obj.data.vertices.foreach_get('co',data)
    return data.reshape(-1,3)


def linear_keys(animated):
    data = animated.animation_data
    for layer in data.action.layers:
        for strip in layer.strips:
            bag = strip.channelbag(data.action_slot)
            for curve in bag.fcurves:
                for key in curve.keyframe_points:
                    key.interpolation = 'LINEAR'
                curve.update()


def verify():
    lower = bpy.data.objects['圆肚连短腿 · 整体绒壳']
    neutral = points(lower)
    pads = [(neutral[:,0]*sign>.10) & (neutral[:,2]<.0015) for sign in (1,-1)]
    lifts = [[],[]]
    drift = 0.
    first = None
    for i in range(2*FRAMES+1):
        t = i/(2*FRAMES)
        s.frame_set(1+i//2,subframe=(i%2)/2)
        result = points(lower.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        if first is None: first = result.copy()
        assert result[:,2].min()>-.001, (i,result[:,2].min())
        active = 0
        for j, (sign,offset) in enumerate(((1,0),(-1,.5))):
            phase = (t+offset) % 1
            samples = result[pads[j]]
            lifts[j].append(float(samples[:,2].min()))
            if phase<=STANCE:
                active += 1
                expected = np.array(target_foot(phase,sign)[0])
                error = np.linalg.norm(samples-neutral[pads[j]]-expected,axis=1).max()
                drift = max(drift,error)
        assert active>=1
    assert np.abs(first-result).max()<.0001
    assert drift<.001 and all(.038<max(l)<.052 for l in lifts), (drift,[max(l) for l in lifts])
    print('WALK_CHECK max planted drift',round(float(drift),6),'peak sole heights',
          [round(max(l),4) for l in lifts],flush=True)
    s.frame_set(1)


linear_keys(rig)
verify()
if os.environ.get('MUSE_WALK_CHECK') == '1':
    raise SystemExit(0)

# Export just the skinned actor, with a duplicate closing pose. The viewport
# and rendered previews omit that last pose to keep the loop cadence even.
bpy.ops.object.select_all(action='DESELECT')
for obj in [rig, *rig.children_recursive]:
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=str(OUT/'muse-walk.glb'), export_format='GLB', use_selection=True,
                          export_animations=True, export_animation_mode='ACTIONS',
                          export_frame_range=True, export_force_sampling=True, export_anim_slide_to_zero=True,
                          export_extras=True, export_skins=True, export_cameras=False, export_lights=False)
bpy.ops.object.select_all(action='DESELECT')
bpy.context.preferences.filepaths.save_version = 0
track = bpy.data.objects.new('跟拍 · 每循环前进 0.28 米',None)
s.collection.objects.link(track)
for obj in [rig, *(o for o in s.objects if o.type in ('CAMERA','LIGHT'))]:
    obj.parent = track
for f in (1,FRAMES+1):
    track.location.y = -STRIDE*(f-1)/FRAMES
    track.keyframe_insert(data_path='location',index=1,frame=f)
track.animation_data.action.name = '跟拍前移'
linear_keys(track)

# Two fine rows of stitches give each planted pad a fixed visual reference.
verts, faces = [], []
for x in (-.68,.68):
    for j in range(-30,31):
        start = len(verts)
        for k in range(16):
            a = math.tau*k/16
            verts.append((x+.0055*math.cos(a),j*STRIDE/2+.026*math.sin(a),.001))
        faces.append(tuple(range(start,start+16)))
mesh = bpy.data.meshes.new('地布针脚')
mesh.from_pydata(verts,[],faces)
marks = bpy.data.objects.new('地面 · 跟步针脚',mesh)
s.collection.objects.link(marks)
mat = bpy.data.materials.new('暖灰绣线')
mat.diffuse_color = (.47,.42,.33,1)
mat.use_nodes = True
bsdf = next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
bsdf.inputs['Base Color'].default_value = mat.diffuse_color
bsdf.inputs['Roughness'].default_value = .91
mesh.materials.append(mat)
quarter = bpy.data.objects['四分之三 · 站姿']
side = bpy.data.objects['正侧面 · 站姿']
s.camera = quarter
s.frame_end = FRAMES
s.frame_set(1)
s.render.fps = FPS
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'muse-walk.blend'))

# The previews share lighting, focal length and frame numbers.
s.render.resolution_x = s.render.resolution_y = 580
s.render.resolution_percentage = 100
s.frame_step = 2
s.cycles.samples = 16
s.cycles.use_denoising = True
for name, cam in (('quarter',quarter),('side',side)):
    s.camera = cam
    s.render.filepath = str(TMP / (name+'-'))
    bpy.ops.render.render(animation=True)
