"""Build the native action library and a self-contained three-workstation transfer example."""
from pathlib import Path
from math import radians
import math
import tempfile
import subprocess
import sys

import bpy
from mathutils import Vector
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from muse_motion import Station, Dock, Document, Performer, INPUT_SETBACK, FPS, V, rot, Z

ROOT=HERE.parent
OUT=ROOT/'studies/muse-motion-kit'
OUT.mkdir(exist_ok=True)
DEMO=OUT/'工位动作示例.blend'
LIB=OUT/'Muse办公动作库.blend'
wardrobe=ROOT/'studies/muse-wardrobe'
MODELS=[ROOT/'studies/muse-chief/muse-chief.blend',wardrobe/'muse-02/muse-02.blend',wardrobe/'muse-01/muse-01.blend']
scene=None


def character(file):
    with bpy.data.libraries.load(str(file)) as (src,dst):
        dst.collections=[next(n for n in src.collections if n.startswith('Muse'))]
    col=dst.collections[0];scene.collection.children.link(col)
    return next(o for o in col.all_objects if o.type=='ARMATURE')


def new_empty(name):
    obj=bpy.data.objects.new(name,None);scene.collection.objects.link(obj);obj.empty_display_size=.12
    return obj


def library():
    rig=character(MODELS[0]);origin=Station(0,0);dock=Dock(0,-.79)
    actor=Performer(rig,origin,label='动作采样');folio=Document(new_empty('样稿'),dock)
    clips=[]
    def clip(name,do,*,pose_only=False,loop=False,limits=None):
        first=actor.frame;do();last=actor.frame
        lo,hi=limits(first,last) if limits else (first,last)
        src=actor.action
        result=bpy.data.actions.new(name)
        slot=result.slots.new('OBJECT','Muse')
        bag=result.layers.new('姿势').strips.new(type='KEYFRAME').channelbags.new(slot)
        curves=src.layers[0].strips[0].channelbag(rig.animation_data.action_slot).fcurves
        for curve in curves:
            if pose_only and not curve.data_path.startswith('pose.'):continue
            frames=sorted({lo,hi,*[int(k.co.x) for k in curve.keyframe_points if lo<k.co.x<hi]})
            target=bag.fcurves.new(curve.data_path,index=curve.array_index);target.keyframe_points.add(len(frames))
            for k,f in zip(target.keyframe_points,frames):
                k.co=(f-lo+1,curve.evaluate(f));k.interpolation='LINEAR'
            target.update()
        for f,title in actor.cues:
            if lo<f<=hi:result.pose_markers.new(title).frame=f-lo+1
        result.use_fake_user=True;result.asset_mark();result.asset_data.description=name+' · Muse 同骨架 · 30 fps'
        result['循环']=loop;result['空间']='骨骼本地' if pose_only else '以座位地面为原点'
        clips.append(result)
    clip('01 · 用电脑｜键盘与鼠标',lambda:actor.work(),pose_only=True,loop=True)
    clip('02 · 扶椅落地',actor.leave_seat)
    clip('03 · 重新上椅',actor.sit_down)
    actor=Performer(rig,origin,label='交接采样',seated=False)
    clip('04 · 双手取件',lambda:actor.take(folio,dock),pose_only=True)
    actor.clear_tray()
    clip('05 · 托稿小步走',lambda:actor.walk([(0,-3.1,0)]),pose_only=True,loop=True,
         limits=lambda a,b:(a+28,a+42))
    end_dock=Dock(0,-3.89)
    actor.change_carry_height(actor.dock_lift(end_dock))
    clip('06 · 放件收手',lambda:actor.place(end_dock),pose_only=True)
    clip('07 · 空手小步走',lambda:actor.walk([(0,-6.2,0)]),pose_only=True,loop=True,
         limits=lambda a,b:(a+28,a+42))
    actor=Performer(rig,origin,label='切网页采样')
    clip('08 · 双屏切换网页',lambda:actor.switch_site('anywhere'),pose_only=True)
    for c in clips:
        assert c.frame_range[1]>10 and c.asset_data
    bpy.data.libraries.write(str(LIB),set(clips),fake_user=True,compress=True)


def material(name,hexcode):
    m=bpy.data.materials.new(name)
    def lin(s):
        v=int(s,16)/255
        return v/12.92 if v<.04045 else ((v+.055)/1.055)**2.4
    m.diffuse_color=(*(lin(hexcode[i:i+2]) for i in (0,2,4)),1)
    m.use_nodes=True;p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=m.diffuse_color;p.inputs['Roughness'].default_value=.83
    return m


def box(name,parent,pos,size,mat,bevel=.035):
    bpy.ops.mesh.primitive_cube_add(size=1);ob=bpy.context.object;ob.name=name
    for v in ob.data.vertices:
        for i,n in enumerate(size):v.co[i]*=n
    ob.parent=parent;ob.location=pos;ob.data.materials.append(mat)
    if bevel:
        mod=ob.modifiers.new('倒角','BEVEL');mod.width=bevel;mod.segments=3
        ob.modifiers.new('面法线','WEIGHTED_NORMAL')
    return ob


def base(name,s):
    ob=new_empty(name);ob.location=(s.x,s.y,s.floor);ob.rotation_euler.z=radians(s.yaw);return ob


def screen_textures():
    """Rasterize the four previously approved web views and pack them in the demonstration."""
    import xml.etree.ElementTree as ET
    ET.register_namespace('', 'http://www.w3.org/2000/svg')
    ET.register_namespace('xlink','http://www.w3.org/1999/xlink')
    board=ET.parse(ROOT/'studies/studio-layout/工作室俯视布局·双屏与资料柜.svg')
    defs=ET.tostring(board.getroot().find('{http://www.w3.org/2000/svg}defs'),encoding='unicode')
    textures={}
    with tempfile.TemporaryDirectory(prefix='muse-screen-') as folder:
        for role in ('anywhere','bilibili','github'):
            for kind in ('launch','page'):
                name='screen-'+kind+'-'+role
                svg=Path(folder)/(name+'.svg');png=svg.with_suffix('.png')
                svg.write_text('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="320" height="166">'+defs+
                    '<g font-family="Microsoft YaHei, sans-serif"><use xlink:href="#'+name+'"/></g></svg>',encoding='utf-8')
                subprocess.run(['node','--input-type=module','-e',
                    "import sharp from 'sharp'; await sharp(process.argv[1],{density:120}).png().toFile(process.argv[2]);",str(svg),str(png)],cwd=ROOT,check=True)
                m=material(name,'fff9e8');node=m.node_tree.nodes.new('ShaderNodeTexImage')
                node.image=bpy.data.images.load(str(png));node.image.pack();m.node_tree.nodes.active=node
                m.node_tree.links.new(node.outputs['Color'],m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
                textures[(role,kind)]=m
    return textures


# All three desks share a surface. Its open end holds a full folder, while the
# front edge follows the keyboard and leaves space for the chair-side exit.
WIDTH, DEPTH = 3.60, 1.76
LEFT, BACK = -2.93, -2.00
TOP = .79

def shaped_panel(name,parent,outline,bottom,top,mat,radius):
    verts=[(x,y,z) for z in (bottom,top) for x,y in outline]
    n=len(outline)
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces.extend((j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n))
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
    ob=bpy.data.objects.new(name,mesh);scene.collection.objects.link(ob);ob.parent=parent
    mesh.materials.append(mat)
    bevel=ob.modifiers.new('边缘倒圆','BEVEL');bevel.width=radius;bevel.segments=5
    ob.modifiers.new('面法线','WEIGHTED_NORMAL')
    return ob


def large_top(parent):
    right=LEFT+WIDTH
    outline=[(LEFT,BACK),(right,BACK),(right,-.84),(.40,-.65),(.31,-.46),
             (-.34,-.46),(-.62,BACK+DEPTH),(LEFT,BACK+DEPTH)]
    ob=shaped_panel('圆角桌面',parent,outline,TOP-.095,TOP,wood,.044)
    ob['台面总宽']=WIDTH;ob['台面总深']=DEPTH
    return ob


def reading_area(world,tone,role):
    # The rear half remains free for the delivered document on the technical desk.
    def part(n,p,d,m,b=.012):return box(n,world,p,d,m,b)
    part('阅稿桌垫',(-2.10,-1.14,TOP+.008),(1.42,1.45,.016),tone,.03)
    part('展开的文件夹',(-2.11,-.83,.821),(1.20,.62,.034),dark,.016)
    for j,x in enumerate((-2.40,-1.82)):
        part('摊开的纸页',(x,-.83,.845),(.55,.58,.016),ivory,.009)
        part('文件色签',(x,-1.018,.855),(.35,.045,.005),tone,.002)
        for k,width in enumerate((.34,.42,.30,.39)):
            part('稿件批注',(x,-.923+k*.070,.856),(width,.012,.003),wood,.001)
    if role!='github':
        part('备用卷宗',(-2.55,-1.69,.832),(.45,.35,.05),ivory)
        part('备用卷宗封面',(-2.55,-1.69,.862),(.46,.36,.017),tone)
    part('铅笔',(-1.50,-.85,.834),(.036,.54,.038),wood)


def workstation(s,tone,role,textures):
    world=base('工位 · '+tone.name,s)
    def part(n,p,d,m,b=.035):return box(n,world,p,d,m,b)
    large_top(world)
    reading_area(world,tone,role)
    for x in (LEFT+.19,LEFT+WIDTH-.19):
        for y in (BACK+.18,-.81):part('桌脚',(x,y,.352),(.12,.12,.704),wood,.021)
    part('软椅坐垫',(-.135,.065,.295),(.77,.65,.17),tone,.08)
    part('软椅靠背',(-.13,.40,.655),(.79,.13,.66),tone,.067)
    for x in (-.40,.14):
        for y in (-.14,.22):part('椅脚',(x,y,.12),(.09,.09,.25),wood,.014)
    mat=shaped_panel('键鼠桌垫',world,[(-.82,-.98),(.39,-.98),(.39,-.62),(.265,-.372),
                     (-.35,-.372),(-.55,-.28),(-.82,-.28)],TOP,TOP+.010,tone,.004)
    mat.location.y=-INPUT_SETBACK
    part('键盘',(-.071,-.507-INPUT_SETBACK,.805),(.77,.224,.035),dark,.016)
    for j in range(3):
        for i in range(9):
            part('键帽',(-.408+i*.085,-.426-j*.067-INPUT_SETBACK,.831),(.072,.054,.022),ivory,.008)
    part('鼠标',(-.56,-.40-INPUT_SETBACK,.826),(.145,.218,.075),ivory,.034)
    for x,kind in [(.10,'launch'),(-.91,'page')]:
        part('屏脚',(x,-1.42,.82),(.33,.26,.06),dark)
        part('屏架',(x,-1.44,.982),(.074,.084,.31),dark)
        part('显示器',(x,-1.46,1.35),(.96,.085,.57),dark)
        screen=part('屏面', (x,-1.413,1.35), (.90,.013,.512), textures[(role,kind)],0)
        uv=screen.data.uv_layers.active.data
        for loop in screen.data.loops:
            point=screen.data.vertices[loop.vertex_index].co
            uv[loop.index].uv=(.5-point.x/.90,.5+point.z/.512)
    return world


def tray(d,name,with_legs=True):
    b=base(name,d);h=d.height
    # A full-width base and a shaped upper shelf leave two open finger wells.
    # The folder sits on the felt at its centre, square to the rear rail.
    base_top=h-.286
    box('毡底文件盘',b,(0,0,base_top-.022),(1.02,.60,.044),wood,.017)
    outline=[(-.48,-.28),(.48,-.28),(.48,-.101),(.20,-.101),(.134,-.042),
             (.134,.27),(-.134,.27),(-.134,-.042),(-.20,-.101),(-.48,-.101)]
    shaped_panel('托稿层板',b,outline,h-.067,h-.020,wood,.014)
    shaped_panel('内衬',b,[(x*.985,y*.985) for x,y in outline],h-.020,h-.008,teal,.005)
    box('后挡边',b,(0,-.259,h+.008),(.95,.031,.052),wood,.009)
    for x in (-.463,.463):box('盘侧边',b,(x,-.193,h+.004),(.026,.14,.044),wood,.008)
    box('托盘中柱',b,(0,-.038,(h-.067+base_top)/2),(.22,.36,h-.067-base_top),wood,.017)
    if with_legs:
        for x in (-.34,.34):
            for y in (-.197,.197):box('交接台脚',b,(x,y,(base_top-.044)/2),(.08,.08,base_top-.044),wood,.014)
    return b


def manuscript():
    f=new_empty('工作文件 · 同一份分镜稿')
    box('文件夹',f,(0,0,0),(.79,.44,.016),teal,.008)
    box('稿纸',f,(0,0,.013),(.756,.424,.012),ivory,.004)
    for i,col in enumerate([teal,wood,rose]):
        box('分镜',f,((i-1)*.235,0,.023),(.20,.22,.005),col,.002)
    return f


def camera(name,target,offset,scale):
    bpy.ops.object.camera_add(location=V(target)+V(offset));o=bpy.context.object;o.name=name
    o.rotation_euler=(V(target)-o.location).to_track_quat('-Z','Y').to_euler()
    o.data.type='ORTHO';o.data.ortho_scale=scale;return o


def cue(name,frame,camera=None):
    m=scene.timeline_markers.new(name,frame=frame)
    if camera:m.camera=camera


def stage():
    global wood,teal,dark,ivory,rose
    wood=material('浅枫木','c39970');teal=material('青灰毛毡','91aa98')
    dark=material('石墨','414c4d');ivory=material('奶油白','f1e7d0');rose=material('陶土','be8068')
    gray=material('雾蓝灰','a4afb3'); floor=material('燕麦色地毯','e2d3b8')
    chief=character(MODELS[0]);green=character(MODELS[1]);tech=character(MODELS[2])
    sg=Station(-3.20,1.60);st=Station(3.48,-1.00,180);sb=Station(1.25,5.75,-12)
    src=Dock(-.36,1.47,90);inbox=Dock(.60,1.02,180);desk=Dock(5.58,.66,0,height=1.14,desktop=True)
    textures=screen_textures()
    chief_tone=material('蓝灰桌毡','8299ae')
    workstation(sb,chief_tone,'anywhere',textures)
    workstation(sg,teal,'bilibili',textures);workstation(st,gray,'github',textures)
    tray(src,'创作室 · 出件盘');tray(inbox,'技术室 · 交接盘');tray(desk,'验证桌 · 阅读盘',False)
    # The reading tray sits on the same writing mat as the open folder.
    reading=bpy.data.objects['验证桌 · 阅读盘']
    bottom=TOP+.016;leg_height=desk.height-.330-bottom
    for x in (-.31,.31):box('阅读盘支脚',reading,(x,0,bottom+leg_height/2),(.074,.23,leg_height),wood,.002)
    tray(Dock(2.96,4.05,90),'指挥室 · 交接盘')
    box('试演台',None,(.13,2.35,-.13),(14.25,8.35,.26),floor,.12)
    for s,mat in [(sg,teal),(st,gray),(sb,chief_tone)]:
        basepad=base('工位毡垫',s);box('地毯',basepad,(-.98,-.68,-.007),(4.22,3.18,.018),mat,.075)
    paper=Document(manuscript(),src)
    delivery=Performer(green,sg,label='绿衣 · 办公与送件')
    delivery.work();delivery.deliver(paper,src,inbox,via=[(-1.74,-.42,0),(.60,-.42,0)])
    cleared=delivery.frame
    delivery.return_to_seat([(-1.74,-.36,0),(-1.74,1.47,0)]);delivery.work()
    receiver=Performer(tech,st,label='灰衣 · 独立办公与领取')
    receiver.work(math.ceil((cleared+20)/72))
    receiver.receive(paper,inbox,desk,to_inbox=[(2.03,-.76,0),(.60,-.76,0)],
                     to_desk=[(1.97,-.36,0),(1.82,2.14,0),(5.58,2.14,0)],to_seat=[(1.82,2.14,0),(1.82,-.94,0)])
    receiver.work()
    scene.frame_end=max(delivery.frame,receiver.frame)
    manager=Performer(chief,sb,label="蓝衣 · 决策工位")
    manager.work(math.ceil(scene.frame_end/72))
    for actor,label in ((delivery,'绿'),(receiver,'灰')):
        for frame,title in actor.cues:cue(label+' · '+title,frame)
    live=camera('全景 · 三张工作桌',(.15,2.22,.71),(1.8,-13.4,10.0),15.35)
    close=camera('创作室 · 键盘与下椅',(-4.13,.91,.85),(-3.5,5.9,4.45),5.42)
    back=camera('技术室 · 取件与回座',(3.51,.0,.87),(-5.1,3.3,4.85),7.04)
    collect=receiver.cues[0][0]-49
    cue('01 键盘、鼠标与下椅',1,close)
    pickup=camera('创作室 · 领稿',(-1.36,1.31,.89),(3.0,-4.3,2.15),3.38)
    deposit=camera('技术室 · 送达',(.42,.26,.91),(-4.7,1.7,2.45),3.80)
    cue('源盘取件',delivery.cues[0][0]+12,pickup)
    cue('02 小步捧稿到另一工位',delivery.cues[2][0],live)
    cue('交接盘前放件',delivery.cues[3][0]-40,deposit)
    cue('03 下椅、取件、回桌',max(cleared+3,collect-8),back)
    overview=camera('桌面总览',(.0,2.12,.71),(.85,-5.1,14.8),15.18)
    blue_view=camera('指挥室 · 大桌',(sb.point(-1.0,-.63,.83)),(-3.6,5.3,4.9),5.55)
    scene.camera=close
    scene['演示角色']='绿衣送件、灰衣领件、蓝衣办公；三张等规格工作桌'
    scene['共享走道开放帧']=cleared
    for offset,energy,size in [((0,-4,7),850,5),((3,5,6),650,4)]:
        bpy.ops.object.light_add(type='AREA',location=offset);o=bpy.context.object
        o.data.energy=energy;o.data.shape='DISK';o.data.size=size;o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
    scene.world=bpy.data.worlds.new('米灰环境');scene.world.use_nodes=True;bg=scene.world.node_tree.nodes.get('Background');bg.inputs[0].default_value=(.60,.61,.55,1);bg.inputs[1].default_value=.72
    scene.render.engine='CYCLES';scene.cycles.samples=12
    scene.render.resolution_x=800;scene.render.resolution_y=512;scene.render.resolution_percentage=100
    for scr in bpy.data.screens:
        for area in scr.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active;space.region_3d.view_perspective='CAMERA'
                space.overlay.show_overlays=False;space.shading.color_type='TEXTURE'
    scene.frame_set(1)
    for name in ('muse_motion.py','muse_pose.py'):
        bpy.data.texts.load(str(HERE/name),internal=True)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(DEMO),compress=True)
    print('DEMO',scene.frame_end,delivery.cues,receiver.cues,flush=True)


def reset():
    global scene
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene;scene.render.fps=FPS
    bpy.context.preferences.filepaths.save_version=0


def package():
    from zipfile import ZipFile, ZIP_DEFLATED
    members=[LIB,DEMO,OUT/'使用说明.md',OUT/'套用到工位.py',HERE/'muse_motion.py',HERE/'muse_pose.py',HERE/'muse_browser.py',HERE/'muse_delivery.py']
    target=OUT/'Muse办公动作包.zip'
    # Both Blender files already use internal compression. Replace the published ZIP atomically.
    with tempfile.NamedTemporaryFile(dir=OUT,suffix='.zip',delete=False) as tmp:
        staging=Path(tmp.name)
    try:
        with ZipFile(staging,'w',ZIP_DEFLATED,compresslevel=2) as archive:
            for member in members:archive.write(member,member.name)
        with ZipFile(staging) as archive:
            assert archive.testzip() is None
        staging.replace(target)
    finally:
        staging.unlink(missing_ok=True)


if __name__=='__main__':
    if '--' in sys.argv and sys.argv[sys.argv.index('--')+1:]==['package']:
        package()
    else:
        reset();library();reset();stage();package()

