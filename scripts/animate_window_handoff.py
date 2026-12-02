"""Animate the two approved rigs and a single physical folio in the staged office.

Run with Blender in background mode. Pass -- render to render the saved scene,
or -- encode to assemble the frame cache as an H.264 preview.
"""
from math import atan2, cos, pi, radians, sin
from pathlib import Path
import os
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector


ROOM = Path(__file__).resolve().parents[1] / 'studies/window-office'
OUT = Path(os.getenv('MUSE_HANDOFF_OUT', str(ROOM / 'handoff')))
OUT.mkdir(exist_ok=True,parents=True)
BLEND = OUT / '窗边办公室·送稿与取稿.blend'
CACHE = Path(os.getenv('MUSE_HANDOFF_FRAMES', str(Path(tempfile.gettempdir()) / 'muse-handoff-desk-frames')))
CACHE.mkdir(exist_ok=True, parents=True)
POSE_FPS = 24
PLAYBACK_FPS = 33
AISLE_WAIT = 212 - 176  # The creator clears the corner at frame 212.
ENTRY_LEAD = 60
COUNT = round(POSE_FPS*25.5) + AISLE_WAIT + ENTRY_LEAD
SIZE = (864, 544)
sys.path.insert(0, str(Path(__file__).resolve().parent))
from muse_pose import I, SIDES, X, Y, Z, Plush, Route, fade, mark, mix, rot


def arrange_furniture(scene, seat):
    group=bpy.data.collections.new('09 柜前交接翻板')
    scene.collection.children.link(group)
    wood=bpy.data.materials['浅橡木']
    def prism(name,ring,travel,mat,bevel):
        vs=[tuple(p) for p in ring]+[tuple(Vector(p)+Vector(travel)) for p in ring]
        n=len(ring)
        fs=[tuple(reversed(range(n))),tuple(range(n,2*n))]
        fs += [(j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n)]
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(vs,[],fs);mesh.update()
        ob=bpy.data.objects.new(name,mesh);group.objects.link(ob);mesh.materials.append(mat)
        edge=ob.modifiers.new('木沿倒圆','BEVEL');edge.width=bevel;edge.segments=3
        ob.modifiers.new('木面法线','WEIGHTED_NORMAL')
    # A drop leaf lets both short arms reach the near edge of the original tray.
    prism('交接盘翻板',[(1.85,-.105,.737),(2.48,-.105,.737),(2.48,1.22,.737),(1.85,1.22,.737)],(0,0,.031),wood,.012)
    for x in (1.91,2.36):
        prism('翻板三角木托',[(x,.23,.737),(x,1.17,.53),(x,1.17,.737)],(.055,0,0),wood,.012)
    # An open doorway on the front cutaway, with a short strip of hallway.
    def box(name,x,y,z,width,depth,height,mat):
        ring=[(x+dx*width/2,y+dy*depth/2,z) for dx,dy in ((-1,-1),(1,-1),(1,1),(-1,1))]
        prism(name,ring,(0,0,height),mat,.01)
    maple=bpy.data.materials['枫木']; sage=bpy.data.materials['鼠尾草护墙']
    box('走廊木底座',1.22,-2.95,-.30,2.42,1.76,.33,bpy.data.materials['胡桃木'])
    box('门外走廊地面',1.22,-2.94,.03,2.40,1.74,.058,maple)
    box('齐平木门槛',1.22,-2.06,.05,2.17,.16,.035,wood)
    for x in (.15,2.29):
        box('门套立框',x,-2.06,.05,.095,.115,2.12,maple)
    box('门套横框',1.22,-2.06,2.17,2.235,.115,.095,maple)
    # The open leaf screens the end of the corridor in the cutaway view.
    box('敞开的办公室门',2.29,-3.01,.105,.082,1.86,2.015,sage)
    brass=bpy.data.materials['拉丝黄铜']
    for face in (2.24,2.34):
        box('门扇上嵌板',face,-3.01,1.02,.024,1.54,.95,sage)
        box('门扇下嵌板',face,-3.01,.24,.024,1.54,.55,sage)
        box('门把手底座',face,-3.77,.84,.044,.10,.19,brass)
        box('门把手执手',face+(.057 if face>2.29 else -.057),-3.70,.925,.084,.23,.042,brass)
    for z in (.34,1.77):
        box('门轴',2.29,-2.085,z,.105,.06,.11,brass)
    chair=next(c for c in scene.collection.children if c.name.startswith('04'))
    pivot=Vector((-.67,.63,.09))
    chair_transform=(Matrix.Translation(Vector((-.46,.93,.09))) @
                     Matrix.Rotation(radians(18),4,'Z') @ Matrix.Diagonal((.76,.92,.84,1)) @
                     Matrix.Translation(-pivot))
    for ob in list(chair.objects):
        if ob.name.startswith(('脚踏','一体式圆角脚踏板','圆木扶手','扶手支柱')):
            bpy.data.objects.remove(ob,do_unlink=True)
        else:
            ob.matrix_world=chair_transform @ ob.matrix_world
    # Keep the visiting actor's outside foot on the rug when stepping aside.
    for ob in scene.objects:
        if ob.name.startswith(('羊毛圈绒地毯','地毯双道锁边')):
            ob.scale.x*=1.14;ob.scale.y*=1.19
        if ob.users_collection[0].name.startswith('03'):
            ob.location.x-=.21
        if ob.name.startswith(('灯座','铜灯臂','搪瓷灯罩','灯头转接件','灯罩铜铰','灯罩内胆')):
            ob.location.x-=2.38
    bpy.context.view_layer.update()
    # Use the same seated position as the animation. The keycaps' space-bar
    # row and the LCD glass both face along their local negative Y axis.
    keyboard=Vector((-.80,-.29,0))
    facing=Vector((seat.x-keyboard.x,seat.y-keyboard.y,0)).normalized()
    yaw=atan2(facing.x,-facing.y)
    monitor=keyboard-.52*facing
    worktop=next(c for c in scene.collection.children if c.name.startswith('03'))
    def place_group(prefixes,anchor,dest,angle,scale=(1,1,1)):
        pivot=anchor.copy()
        pivot.z=0
        transform=(Matrix.Translation(dest) @ Matrix.Rotation(angle,4,'Z')
                   @ Matrix.Diagonal((*scale,1)) @ Matrix.Translation(-pivot))
        for part in worktop.objects:
            if part.name.startswith(prefixes):
                part.matrix_world=transform @ part.matrix_world
    keys=bpy.data.objects['键盘外壳']
    stand=bpy.data.objects['显示器脚座']
    mat=bpy.data.objects['毛毡键盘垫']
    mat_center=mat.matrix_world @ (sum((Vector(p) for p in mat.bound_box),Vector())/8)
    place_group(('毛毡键盘垫','毡垫锁边'),mat_center,keyboard,yaw,(.63,.61,1))
    place_group(('键盘外壳','圆角键帽'),keys.location,keyboard,yaw-keys.rotation_euler.z)
    place_group(('显示器','复古显示器','屏幕橡胶圈','液晶面板','屏上','电源钮'),
                stand.location,monitor,yaw-stand.rotation_euler.z)


def build():
    bpy.ops.wm.open_mainfile(filepath=str(ROOM/'blocking/办公室交接摆位.blend'))
    s=bpy.context.scene;s.frame_set(1)
    for marker in list(s.timeline_markers):s.timeline_markers.remove(marker)
    bpy.context.preferences.edit.keyframe_new_interpolation_type='LINEAR'
    bpy.context.preferences.filepaths.save_version=0
    chief,creator=[Plush(next(o for o in s.objects if o.type=='ARMATURE' and part in o.name)) for part in ('指挥','创作者')]
    sheet=next(o for o in s.objects if o.name.startswith('三格分镜样稿'))
    sheet.animation_data_clear();sheet.rotation_mode='QUATERNION'
    sit=Vector((-.39,.66,.308))
    arrange_furniture(s,sit)
    tray=bpy.data.objects['毡底交接盘']
    tray.location=(2.14,.36,.768);tray.rotation_euler.z=radians(90);tray.scale.y=.86
    for ob in list(tray.children):
        if ob.name.startswith('长边靠沿') and ob.location.y>0:
            bpy.data.objects.remove(ob,do_unlink=True)
    dock=Vector((1.956,.36,tray.location.z+.0605))
    desk=Vector((.045,-.155,1.0005))
    approach=mark(1.27,.36,90)
    ground=mark(.30,.59,18)
    near_desk=mark(.29,.41,-23)
    # Local forward is -Y. Plant each foot in the direction of travel, and
    # use a few steps on the spot for the quarter-turns at the tray.
    arrive=Route(-2.5,.307,21,[(0,mark(1.27,-3.60,180)),
                 (17/21,mark(1.27,.36,180)),(1,approach)],creator,ease_stops=True)
    clear=Route(5.69,.32,22,[(0,approach),(2/22,mark(1.11,.36,90)),
                (6/22,mark(1.11,.36,0)),(1,mark(1.11,-3.68,0))],creator,ease_stops=True)
    collect=Route(9.68,.38,10,[(0,ground),(.40,mark(.68,.57,59)),(1,approach)],chief)
    back=Route(14.82,.35,15,[(0,approach),(.25,mark(.95,.70,73)),(.52,mark(.85,.62,13)),(1,near_desk)],chief)
    to_chair=Route(21.10,.36,4,[(0,near_desk),(1,ground)],chief)
    edge=Vector((-.02,.62,.302))
    floor=Vector((ground.center.x,ground.center.y,.09))

    def held(actor,w):
        # Hold the wide sides of a landscape sheet well below the chin.
        c=actor.world(Vector((.006*w,-.565,.855)))
        return c,actor.yaw @ rot(X,17) @ rot(Y,.6*w)

    for f in range(1,COUNT+1):
        story_frame=f-ENTRY_LEAD
        t=(story_frame-1)/POSE_FPS
        # Hold the chief's seated pose until the aisle is free in the linear take.
        # In the live scene the same hold ends on the actual clearance event.
        chief_t=max(0,story_frame-1-min(AISLE_WAIT,max(0,story_frame-176)))/POSE_FPS
        guest,steps,w,h=(arrive if t<clear.start else clear).sample(t)
        creator.begin(guest.center+Vector((0,0,.090)),guest.yaw)
        deposit=fade(t,3.98,4.85)
        guest_release=fade(t,4.96,5.39)
        creator.torso(w,h,2.4*deposit*(1-guest_release),3+4*deposit-7*guest_release,0)
        creator.legs(steps)

        creator_t=t
        t=chief_t
        route=collect if t<back.start else back if t<to_chair.start else to_chair
        pose,feet,wc,hc=route.sample(t)
        origin=pose.center+Vector((0,0,.09));yaw=pose.yaw
        brace=fade(t,7.32,7.92)*(1-fade(t,9.30,10.02))+fade(t,21.79,22.68)
        seat=0;support=(1,1);fold=(0,0);lean=0;compression=0
        if t<9.68:
            scoot=fade(t,7.55,8.59)
            lower=fade(t,8.57,9.35)
            origin=sit.lerp(edge,scoot).lerp(floor,lower)
            yaw=18-7*sin(pi*scoot)
            seat=1-fade(t,7.55,8.37)
            fold=(1-fade(t,8.37,9.18),1-fade(t,8.50,9.29))
            support=(fade(t,9.06,9.30),fade(t,9.16,9.39))
            lean=6*sin(pi*scoot)+3*sin(pi*lower)
            compression=-.008*sin(pi*fade(t,9.27,9.58))
        elif t>=22.54:
            # Push from the rug, lift the pelvis onto the edge, then shuffle
            # back until the cushion supports the hips and both feet dangle.
            push=fade(t,22.78,23.28);settle=fade(t,23.33,24.45)
            origin=floor.lerp(edge,push).lerp(sit,settle)
            origin.z+=.040*sin(pi*push)-.007*sin(pi*settle)
            yaw=18-8*sin(pi*settle)
            fold=(fade(t,22.95,23.68),fade(t,22.87,23.56))
            support=(1-fade(t,22.85,23.08),1-fade(t,22.80,23.03))
            brace=1-fade(t,24.02,24.50)
            seat=fade(t,24.08,24.65)
            lean=4.5*sin(pi*push)+3.0*sin(pi*settle)
            compression=-.012*sin(pi*fade(t,22.54,22.88))
        chief.begin(origin,yaw)
        take=fade(t,13.50,14.06)
        lift=fade(t,14.11,14.63)
        lay=fade(t,20.10,20.84)
        # Front is local -Y. Turning toward +X brings the tray into view.
        glance=fade(t,4.98,5.71)*(1-fade(t,7.70,10.3))
        chin=fade(t,5.10,5.82)*(1-fade(t,7.70,9.5))
        chief.torso(wc,hc,lean+3*take*(1-lift)+2.4*sin(pi*lay),
                    3+3*chin+5*take*(1-lift)+5*lay+2*fade(t,24.1,25),
                    17*seat*(1-fade(t,7.55,8.5))+32*glance-5*fade(t,13.48,14.2)+5*fade(t,17,20),
                    compression)
        foot_motion=(1-fade(t,4.18,4.85))+fade(t,7.55,8.30)
        chief.legs(feet,fold,support,foot_motion*sin(2*pi*t/3.8))

        gpos,gq=held(creator,w);cpos,cq=held(chief,wc)
        if t<5:
            ready=fade(t,.60,1.72)
            gpos.z=mix(gpos.z,dock.z+.093,ready)
            gq=gq.slerp(creator.yaw,ready)
            pos=gpos.lerp(dock,deposit)
            quat=gq.slerp(rot(Z,90),deposit)
        elif t<19.96:
            retreat=fade(t,14.63,16.35)
            cpos.z=dock.z+.145
            pos=(dock+Vector((0,0,.151*lift))).lerp(cpos,retreat)
            pos.z+=.065*sin(pi*retreat)
            quat=rot(Z,90).slerp(cq,fade(t,15.36,16.56))
            ready=fade(t,16.45,17.43)
            pos.z=mix(pos.z,desk.z+.145,ready)
            quat=quat.slerp(rot(Z,-7),ready)
        else:
            cpos.z=desk.z+.145
            pos=cpos.lerp(desk,lay);quat=rot(Z,-7).slerp(I,lay)
        sheet.location=pos;sheet.rotation_quaternion=quat
        for channel in ('location','rotation_quaternion'):
            sheet.keyframe_insert(data_path=channel,frame=f)

        guests={};boss={}
        for tag,sign in SIDES:
            # Paws touch the underside towards the two near corners. At the
            # tray the paper overhangs its open lip, leaving room for the paws.
            lip=deposit*(1-fade(t,14.63,16.35))
            inset=.140+.125*max(lip,lay)
            offset=Vector((sign*.340,inset+(sign*.009),-.073))
            grip=pos+quat @ offset
            tip=Vector((-sign*.27,-.93,-.14)).normalized()
            let_go=fade(creator_t,4.90+(sign+1)*.035,5.59+(sign+1)*.035)
            guests[tag]=(grip,1-let_go,tip)
            detach=fade(t,20.86+(1-sign)*.045,21.53+(1-sign)*.045)
            hold=take*(1-detach)
            lap=chief.world(Vector((sign*.53,-.29,.57)))
            if t<4.85:
                cycle_desk=2*pi*t/3
                lap+=Vector((.035*sin(cycle_desk),0,.042*(1-cos(cycle_desk))))*(1-fade(t,4.18,4.85))
            if hold>0:
                boss[tag]=(grip,hold,tip)
            elif tag=='R' and brace>0:
                base=Vector((min(-.125,origin.x-.33),.68,.579))
                strength=mix(.88*seat,1,brace)
                ratio=brace/strength
                aim=Vector((.23,-.62,-.75)).lerp(Vector((.12,-.48,-.85)),ratio).normalized()
                boss[tag]=(lap.lerp(base,ratio),strength,aim)
            else:
                boss[tag]=(lap,.88*seat,Vector((-sign*.23,-.62,-.75)).normalized())
        creator.arms(guests,w);chief.arms(boss,wc)
        creator.key(f);chief.key(f)
    for actor in (creator,chief):
        actor.rig.animation_data.action.name='创作者 · 托稿、交稿、让位' if actor==creator else '指挥 · 下椅取稿与归座'
    # Beyond the open door the visitor belongs to the adjoining office.
    exit_frame=1+ENTRY_LEAD+round((clear.start+clear.count*clear.dt)*POSE_FPS)
    for part in creator.rig.children:
        for channel in ('hide_render','hide_viewport'):
            setattr(part,channel,False);part.keyframe_insert(data_path=channel,frame=1)
            setattr(part,channel,True);part.keyframe_insert(data_path=channel,frame=exit_frame)
    sheet.animation_data.action.name='样稿 · 托盘到桌面'
    for t,title in ((-2.5,'从走廊捧稿进门'),(4.0,'放稿'),(4.98,'指挥转头看稿'),(5.69,'转身出门'),(7.55,'移到椅边'),(8.57,'扶住坐垫下椅'),
                    (9.35,'双脚着地'),(13.50,'从纸边取稿'),(14.82,'持稿回桌'),(20.10,'放上桌面'),
                    (22.78,'撑住椅边上椅'),(24.45,'坐稳读稿')):
        s.timeline_markers.new(title,frame=ENTRY_LEAD+round(t*POSE_FPS)+1+(AISLE_WAIT if t>=7.55 else 0))
    cam=next(o for o in s.objects if o.type=='CAMERA' and o.name.startswith('全景'))
    s.camera=cam;cam.location=(8.1,-4.15,4.35)
    cam.rotation_euler=(Vector((.55,-.68,1.02))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=6.76
    s.frame_start=1;s.frame_end=COUNT;s.render.fps=PLAYBACK_FPS;s.render.resolution_x,s.render.resolution_y=SIZE
    s.render.resolution_percentage=100;s.cycles.samples=14;s.render.filepath='//交接-'
    s.frame_set(1);bpy.data.orphans_purge(do_recursive=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))


def render():
    bpy.ops.wm.open_mainfile(filepath=str(BLEND))
    s=bpy.context.scene
    prefs=bpy.context.preferences.addons['cycles'].preferences
    prefs.refresh_devices()
    gpu=next((d for d in prefs.devices if d.type in ('OPTIX','ONEAPI','METAL','HIP','CUDA')),None)
    if gpu and os.getenv('MUSE_HANDOFF_DEVICE')!='CPU':
        prefs.compute_device_type=gpu.type
        for d in prefs.devices:d.use=d.type==gpu.type
        s.cycles.device='GPU'
    s.cycles.samples=8;s.cycles.max_bounces=3;s.render.use_persistent_data=True
    s.cycles.denoising_use_gpu=(s.cycles.device=='GPU')
    s.cycles.denoising_prefilter='FAST';s.cycles.denoising_quality='BALANCED'
    s.render.image_settings.file_format='JPEG';s.render.image_settings.quality=94
    selected=os.getenv('MUSE_HANDOFF_SHOTS','')
    if selected:
        for f in map(int,selected.split(',')):
            s.frame_set(f);s.render.filepath=str(CACHE/f'pose-{f:04d}.jpg')
            bpy.ops.render.render(write_still=True)
    else:
        s.frame_start=int(os.getenv('MUSE_HANDOFF_FIRST','1'))
        s.frame_end=int(os.getenv('MUSE_HANDOFF_LAST',str(COUNT)))
        s.render.use_overwrite=os.getenv('MUSE_HANDOFF_RESUME')!='1'
        s.render.use_placeholder=False
        s.render.filepath=str(CACHE/'frame-')
        bpy.ops.render.render(animation=True)


def encode():
    bpy.ops.wm.read_factory_settings(use_empty=True);s=bpy.context.scene
    frames=[CACHE/f'frame-{f:04d}.jpg' for f in range(1,COUNT+1)]
    assert all(p.stat().st_size>1000 for p in frames)
    s.render.resolution_x,s.render.resolution_y=SIZE;s.render.resolution_percentage=100
    s.view_settings.view_transform='Standard';s.view_settings.look='None'
    strip=s.sequence_editor_create().strips.new_image('连续交接',str(frames[0]),1,1)
    for p in frames[1:]:strip.elements.append(p.name)
    s.frame_end=COUNT;s.render.fps=PLAYBACK_FPS
    s.render.image_settings.media_type='VIDEO';s.render.image_settings.file_format='FFMPEG'
    s.render.ffmpeg.format='MPEG4';s.render.ffmpeg.codec='H264';s.render.ffmpeg.constant_rate_factor='HIGH'
    s.render.ffmpeg.audio_codec='NONE';s.render.filepath=str(OUT/'窗边办公室·送稿与取稿.mp4')
    bpy.ops.render.render(animation=True)


if __name__=='__main__':
    command=sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else 'build'
    {'build':build,'render':render,'encode':encode}[command]()

