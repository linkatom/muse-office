"""Build the three-office handoff on the approved floor plan. Run with Blender."""
from pathlib import Path
from math import ceil, radians, sin, cos, pi
import sys, tempfile, subprocess
import xml.etree.ElementTree as ET
import bpy
from mathutils import Vector, Quaternion
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import build_muse_motion_kit as kit
from muse_motion import Station, Dock, Document, Performer
from muse_browser import DeskBrowser
from muse_pose import fade

ROOT=HERE.parent
OUT=ROOT/'studies/studio-layout'
SCENE=OUT/'三室工作室·绿衣送稿.blend'
K=1.18  # Convert the illustrated plan to the clearance needed by the full-size plush rigs.
def point(x,y,z=0):return Vector((x*K,-y*K,z))
def seat(x,y,yaw):return Station(*point(x,y)[:2],yaw)
def dock(x,y,yaw):return Dock(*point(x,y)[:2],yaw)
def block(name,x,y,z,width,depth,height,mat,b=.025):
    return kit.box(name,None,point(x,y,z),(width*K,depth*K,height),mat,b)

def palette():
    colors={'maple':'bc946c','ash':'d8ba8d','oat':'ebdec8','cream':'f6eddd','ink':'465956',
            'denim':'6c8fa4','blue':'bacdd1','pine':'557a68','sage':'b2c7a6',
            'slate':'809198','grey':'c2c9c6','clay':'c58268','gold':'dbae63','felt':'859c86',
            'paper':'f7efdd','walnut':'826c56','rug':'d7bd9a','sand':'e4ccb1','glass':'a8cbd0'}
    return {k:kit.material(k,v) for k,v in colors.items()}

def plaque(name,x,y,z,label,color,size):
    curve=bpy.data.curves.new(name,'FONT');curve.body=label;curve.align_x='CENTER';curve.align_y='CENTER'
    curve.font=font;curve.size=size;curve.extrude=.0008;curve.materials.append(color)
    o=bpy.data.objects.new(name,curve);s.collection.objects.link(o)
    o.location=point(x,y,z);o.rotation_euler.x=radians(90)
    return o

def front_image(name,x,y,z,width,height,material):
    # UV from actual face dimensions so landscape panels read correctly from the corridor.
    mesh=bpy.data.meshes.new(name)
    w=width*K/2;h=height/2
    mesh.from_pydata([(-w,0,-h),(w,0,-h),(w,0,h),(-w,0,h)],[],[(0,1,2,3)])
    mesh.update();uv=mesh.uv_layers.new()
    for loop,xy in zip(uv.data,[(0,0),(1,0),(1,1),(0,1)]):loop.uv=xy
    o=bpy.data.objects.new(name,mesh);s.collection.objects.link(o);o.location=point(x,y,z)
    mesh.materials.append(material)
    return o

def image_mat(name,path):
    m=kit.material(name,'fff8e8');nodes=m.node_tree.nodes
    n=nodes.new('ShaderNodeTexImage');n.image=bpy.data.images.load(str(path),check_existing=True);n.image.pack()
    m.node_tree.links.new(n.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
    nodes.active=n
    return m

def floor_room(name,x1,y1,x2,y2,color):
    x=(x1+x2)/2;y=(y1+y2)/2
    block(name+' · 地台',x,y,-.212,x2-x1+.07,y2-y1+.07,.38,M['walnut'],.085)
    block(name+' · 楼板',x,y,-.056,x2-x1,y2-y1,.105,color,.035)

def wall(name,x1,y1,x2,y2,height,color):
    w=abs(x2-x1) or .13;d=abs(y2-y1) or .13
    x=(x1+x2)/2;y=(y1+y2)/2
    block('墙 · '+name,x,y,height/2,w,d,height,color,.025)
    block('墙帽 · '+name,x,y,height+.016,w+.027,d+.027,.055,M['ash'],.018)
    block('踢脚线 · '+name,x,y,.058,w+.021,d+.021,.116,M['walnut'],.01)

def doorway(label,x1,x2,y,tone):
    for x in (x1,x2):
        block('门柱 · '+label,x,y,1.07,.105,.18,2.14,M['maple'],.021)
        block('门柱色签 · '+label,x,y,1.66,.13,.20,.15,tone,.012)
    # Sections keep the overhead sightline open, without a door leaf across the route.
    block('门槛 · '+label,(x1+x2)/2,y,.001,x2-x1-.08,.16,.006,M['ash'],.002)

def shelf_badge(name,x,y,z,w,mat):
    block(name+'牌',x,y,z,w,.035,.33,mat,.025)
    plaque(name,x,y+.022,z,name,M['cream'],.205)

def window(name,x,y,w):
    block('窗框 · '+name,x,y,1.25,w,.11,.78,M['maple'])
    block('窗景 · '+name,x,y+.062,1.25,w-.09,.018,.69,M['glass'],.006)
    for dx in (-w/2+.04,0,w/2-.04):block('窗棂',x+dx,y+.077,1.25,.03,.034,.70,M['cream'],.004)
    block('窗台',x,y+.06,.868,w+.10,.24,.085,M['ash'])

def rug(name,x,y,w,d,mat):
    block(name+'包边',x,y,.002,w,d,.008,M['ash'],.04)
    block(name,x,y,.006,w-.095,d-.095,.008,mat,.035)

def pot(x,y,z,scale):
    def oval(n,p,sz,m):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=10,location=p)
        ob=bpy.context.object;ob.name=n;ob.scale=sz;ob.data.materials.append(m)
        for face in ob.data.polygons:face.use_smooth=True
        return ob
    p=point(x,y,z);bpy.ops.mesh.primitive_cone_add(vertices=24,radius1=scale*.23,radius2=scale*.30,
        depth=scale*.45,location=p+Vector((0,0,scale*.225)))
    bpy.context.object.name='陶盆';bpy.context.object.data.materials.append(M['clay'])
    for i in range(7):
        a=i*2.40;off=Vector((cos(a)*.16,sin(a)*.16,.60+i%3*.09))*scale
        ob=oval('厚叶',p+off,(.12*scale,.095*scale,.23*scale),M['pine'] if i%2 else M['felt'])
        ob.rotation_euler=(.45*cos(a),.45*sin(a),a)

def server_room():
    for x in (-.54,.23):
        block('机柜 · 柜体',x,10.15,.69,.62,.62,1.36,M['ink'])
        for i in range(6):
            block('机柜 · 抽屉',x,10.476,.20+i*.19,.48,.035,.135,M['slate'],.007)
            block('机柜 · 指示',x+.14,10.500,.20+i*.19,.044,.010,.033,M['gold'],.003)
    block('远程节点台',1.80,10.18,.37,1.45,.61,.71,M['maple'])
    block('节点终端',1.80,10.18,.91,.63,.13,.39,M['ink'])
    front_image('节点控制页',1.8,10.25,.91,.57,.32,textures[('github','page')])
    # Each bin is labelled with the same site artwork as the launch screen.
    names=['chatgpt','claude','gemini','grok','bilibili','douyin','github','wechat','anywhere']
    svg=ET.parse(OUT/'工作室俯视布局·双屏与资料柜.svg')
    symbols={n.get('id'):n for n in svg.getroot().iter() if n.get('id')}
    block('网络资料柜',.86,12.05,.72,3.61,.57,1.42,M['maple'])
    with tempfile.TemporaryDirectory(prefix='muse-archive-') as tmp:
        folder=Path(tmp)
        for name in names:
            logo=ET.tostring(symbols['logo-'+name],encoding='unicode')
            (folder/(name+'.svg')).write_text('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="-2 -2 28 28"><rect x="-2" y="-2" width="28" height="28" fill="#faf5e6"/>'+logo+'</svg>',encoding='utf-8')
        subprocess.run(['node','--input-type=module','-e',"import sharp from 'sharp';import fs from 'node:fs/promises';import path from 'node:path';const dir=process.argv[1];for(const f of await fs.readdir(dir)){await sharp(path.join(dir,f)).png().toFile(path.join(dir,f.replace('.svg','.png')))}",str(folder)],cwd=ROOT,check=True)
        for i,name in enumerate(names):
            x=-.27+i%3*1.13;z=1.15-i//3*.38
            block('资料格 · '+name,x,12.35,z,1.04,.03,.31,M['oat'],.015)
            front_image(name,x-.31,12.371,z,.21,.24,image_mat(name,folder/(name+'.png')))
            block('文件标签',x+.15,12.376,z,.30,.014,.06,M['ash'],.004)

def studio():
    for name,rr,col in [('管理决策',(-.52,0,5.85,4.25),'blue'),('媒体创作',(5.85,2,12.72,6.25),'sage'),
                          ('专业技术',(2.94,8.95,8.79,13.8),'grey'),('机房',(-1.15,8.95,2.94,13.2),'grey'),
                          ('公共走廊',(-1.15,6.25,11.70,8.95),'sand'),('指挥室门廊',(2.94,4.25,5.36,6.25),'sand')]:
        floor_room(name,*rr,M[col])
    for y in [6.53,6.94,7.35,7.76,8.17,8.58]:
        block('走廊木板缝',5.275,y,-.004,12.82,.012,.004,M['rug'],.001)
        for x in [1.16,4.12,7.34,10.22]:
            block('木板短缝',x+(.57 if int(y*10)%2 else 0),y+.192,-.004,.011,.37,.004,M['rug'],.001)
    walls=[
        ('指挥外墙',-.52,0,5.85,0,1.91,'blue'),('指挥西墙',-.52,0,-.52,4.25,.98,'blue'),
        ('指挥东墙',5.85,0,5.85,4.25,.79,'blue'),('指挥门左',-.52,4.25,3.08,4.25,.54,'blue'),
        ('指挥门右',5.24,4.25,5.85,4.25,.54,'blue'),('门廊西',2.94,4.25,2.94,6.25,.47,'sand'),
        ('门廊东',5.36,4.25,5.36,6.25,.47,'sand'),('创作西墙',5.85,4.25,5.85,6.25,.72,'sage'),
        ('创作北墙',5.85,2,12.72,2,1.91,'sage'),('创作东墙',12.72,2,12.72,6.25,.98,'sage'),
        ('创作门左',5.36,6.25,6.99,6.25,.60,'sage'),('创作门右',9.06,6.25,12.72,6.25,1.08,'sage'),
        ('画廊北墙',-1.15,6.25,2.94,6.25,1.21,'cream'),('走廊西墙',-1.15,6.25,-1.15,13.2,.60,'grey'),
        ('入口北',11.7,6.25,11.7,6.64,.55,'sand'),('入口南',11.7,8.61,11.7,8.95,.55,'sand'),
        ('机房门左',-1.15,8.95,-.01,8.95,1.09,'grey'),('技术门左',1.95,8.95,5.28,8.95,1.09,'grey'),
        ('技术门右',7.36,8.95,11.70,8.95,.5,'grey'),('技术西墙',2.94,8.95,2.94,13.80,.64,'grey'),
        ('技术东墙',8.79,8.95,8.79,13.80,.82,'grey'),('技术外墙',2.94,13.8,8.79,13.8,.44,'grey'),
        ('机房外墙',-1.15,13.2,2.94,13.2,.47,'grey')]
    for name,x,y,xx,yy,h,c in walls:wall(name,x,y,xx,yy,h,M[c])
    block('门廊与创作室之间的墙芯',5.61,5.25,.20,.43,1.98,.40,M['sand'])
    for title,x1,x2,y,c in [('指挥',3.08,5.24,4.25,'denim'),('创作',6.99,9.06,6.25,'pine'),('技术',5.28,7.36,8.95,'slate'),('机房',-.01,1.95,8.95,'walnut')]:
        doorway(title,x1,x2,y,M[c])
    rug('指挥室羊毛毡',2.32,2.00,5.18,3.17,M['oat'])
    rug('创作室羊毛毡',10.16,4.21,4.55,3.08,M['felt'])
    rug('技术室羊毛毡',6.42,12.07,3.96,2.96,M['slate'])
    rug('入口地垫',10.94,7.65,.97,1.29,M['felt'])
    for dy in (-.32,-.20,.20,.32):block('地毯织纹',10.94,7.65+dy,.013,.70,.025,.005,M['sage'],.002)
    window('指挥',1.05,0,1.86);window('创作',10.08,2,2.14)
    shelf_badge('管理决策室',3.80,.093,1.41,1.50,M['denim'])
    shelf_badge('媒体创作室',7.42,2.095,1.41,1.50,M['pine'])
    shelf_badge('专业技术室',4.16,9.04,.80,1.62,M['slate'])
    shelf_badge('机房',-.62,9.04,.80,.76,M['ink'])
    for i,name in enumerate(('送稿','入盘','审稿')):
        x=-.49+i*1.03
        block('分镜画框',x,6.349,.77,.85,.09,.63,M['maple'])
        front_image('分镜 · '+name,x,6.398,.77,.75,.51,image_mat(name,ROOT/'studies/window-office/blocking'/(name+'.png')))
        x=6.58+i*.51
        block('创作室样片板',x,2.107,.81,.49,.06,.39,M['cream'])
        front_image('创作样片 · '+name,x,2.142,.81,.44,.31,bpy.data.materials[name])
    block('软木留言板',10.27,6.35,.70,1.52,.085,.61,M['maple'])
    for i in range(5):
        block('便笺',9.76+i*.25,6.40,.70+(.06 if i%2 else -.03),.17,.015,.22,M[['cream','oat','blue','sage','paper'][i]],.008)
    pot(2.47,6.43,0,.77);pot(12.27,2.42,0,1.0);pot(8.35,12.65,0,.77)
    block('指挥室矮柜',4.81,.50,.36,1.40,.50,.70,M['maple']);pot(5.17,.49,.71,.55)
    for i in range(4):block('方案卷宗',4.35+i*.13,.48,.90,.10,.27,.34,M[['denim','blue','oat','clay'][i]],.01)
    server_room()

def shoot(name,target,offset,scale):
    return kit.camera(name,point(*target),offset,scale)

def notice_delivery(rig,frame):
    """While still seated, look from the monitor towards the arriving folder."""
    anim=rig.animation_data
    bag=anim.action.layers[0].strips[0].channelbag(anim.action_slot)
    for name,degrees in [('neck',7),('head',15)]:
        pb=rig.pose.bones[name]
        path=pb.path_from_id('rotation_quaternion')
        curves=[bag.fcurves.find(path,index=k) for k in range(4)]
        axis=pb.bone.matrix_local.to_quaternion().inverted()@Vector((0,0,1))
        for keys in zip(*(curve.keyframe_points for curve in curves)):
            t=keys[0].co.x-frame
            if -20<t<52:
                angle=fade(t,-20,2)*(1-fade(t,25,52))*radians(degrees)
                q=Quaternion(axis,angle)@Quaternion([key.co.y for key in keys])
                for key,value in zip(keys,q):key.co.y=value
        for curve in curves:curve.update()

def build():
    global s,M,font,textures
    kit.reset();s=kit.scene;M=palette()
    kit.wood=M['maple'];kit.teal=M['felt'];kit.dark=M['ink'];kit.ivory=M['paper'];kit.rose=M['clay']
    font=bpy.data.fonts.load('C:/Windows/Fonts/msyhbd.ttc');font.pack()
    textures=kit.screen_textures();studio()
    blue,green,gray=[kit.character(f) for f in kit.MODELS]
    bs=seat(2.38,1.48,0);gs=seat(10.70,2.98,0);ts=seat(6.32,13.00,180)
    for st,tone,site in [(bs,'denim','anywhere'),(gs,'pine','bilibili'),(ts,'slate','github')]:
        desk=kit.workstation(st,M[tone],site,textures)
        if st==bs:
            for leg in desk.children:
                if leg.name.startswith('桌脚') and leg.location.x>0:leg.location.x-=.18
    src=dock(6.90,5.00,-90);dst=dock(5.035,1.79,90)
    kit.tray(src,'创作室 · 交接盘');kit.tray(dst,'指挥室 · 交接盘')
    kit.tray(dock(7.50,9.98,90),'技术室 · 交接盘')
    folio=Document(kit.manuscript(),src)
    g=Performer(green,gs,label='绿衣 · 创作室与指挥室送稿')
    b=Performer(blue,bs,label='蓝衣 · 收到分镜稿')
    t=Performer(gray,ts,label='灰衣 · 技术工位')
    g.work();g.leave_seat()
    around=[point(11.92,3.66),point(11.92,5.49)]
    g.follow_path([*around,point(8.15,5.49),src.point(0,1.10),src.stop],corner=.61)
    g.take(folio,src)
    # Back away from the two finger wells before turning into the doorway.
    g.clear_tray(.33,lower=False)
    hall_g=point(8.03,7.58);hall_b=point(4.195,7.58)
    start=g.frame
    g.follow_path([point(8.03,6.25),hall_g,hall_b,point(4.195,3.18),dst.point(0,1.47),dst.stop],
                  corner=.87,dock=dst)
    curves=g.action.layers[0].strips[0].channelbag(green.animation_data.action_slot).fcurves
    x,y=[curves.find('location',index=k) for k in (0,1)]
    for target,label in [(hall_g,'corridor.enter'),(hall_b,'corridor.turn')]:
        nearest=min(range(start,g.frame+1),key=lambda f:(x.evaluate(f)-target.x)**2+(y.evaluate(f)-target.y)**2)
        g.event(label,nearest)
    g.event('door.blue.enter',next(f for f in range(nearest,g.frame+1) if y.evaluate(f)>=-4.25*K))
    g.place(dst);g.clear_tray()
    clearing=g.frame
    g.follow_path([point(4.195,3.18),hall_b,hall_g,point(8.03,5.49),*reversed(around),gs.exit],
                  corner=.60,face=gs.yaw)
    free=next(f for f in range(clearing,g.frame+1) if y.evaluate(f)<-3.34*K)
    g.event('handoff.clear',free)
    g.sit_down();g.work()
    b.work(ceil(free/72))
    notice_delivery(blue,next(f for f,evt in g.cues if evt=='paper.onTray'))
    b.leave_seat()
    b.follow_path([dst.point(0,1.37),dst.stop],corner=.35)
    b.take(folio,dst);b.clear_tray();b.wait(25)
    s.frame_end=b.frame
    t.work(9)
    browser=DeskBrowser(s.objects['工位 · slate'],'github',textures)
    switch_start=browser.switch(t,'anywhere')
    t.work(ceil((s.frame_end-t.frame)/72))
    for performer,name in [(g,'绿衣'),(b,'蓝衣'),(t,'灰衣')]:
        for f,evt in performer.cues:kit.cue(name+' · '+evt,f)
    s['技术室切网页起始帧']=switch_start
    s['绿衣让出交接盘及椅侧过道']=free
    s['角色队列']='绿衣送稿 → 指挥室接收 → 蓝衣取稿'
    s['平面换算']=K
    overview=shoot('全景 · 三间办公室',(5.37,6.62,.55),(.80,-10.,17.7),25.50)
    green_cam=shoot('创作室 · 起身取稿',(9.30,4.26,.86),(2.10,-5.45,5.1),8.20)
    blue_cam=shoot('指挥室 · 交接',(3.66,2.11,.76),(2.8,-5.50,4.1),7.15)
    close=shoot('指挥室 · 取稿近景',(4.60,1.79,.96),(-1.2,-4.5,2.1),3.05)
    corridor=shoot('走廊 · 两扇门',(6.40,5.45,.54),(.15,-6.7,10.6),13.2)
    local_pick=shoot('创作室 · 取稿近景',(7.36,5.00,.85),(1.60,-3.4,1.9),3.15)
    target=ts.point(-.46,-.97,1.34)
    kit.camera('技术室 · 双屏近景',target,ts.point(-1.72,.79,2.64)-target,2.84)
    def stage(f,cam):kit.cue(cam.name,f,cam)
    stage(1,overview);stage(41,green_cam)
    marks={e:f for f,e in g.cues}
    stage(marks['paper.collected']-35,local_pick)
    stage(next(f for f,e in g.cues if e=='aisle.clear'),corridor)
    stage(marks['door.blue.enter'],blue_cam)
    stage(marks['paper.onTray']+35,blue_cam)
    stage(b.cues[0][0]-57,blue_cam);stage(b.cues[1][0]-43,close)
    s.camera=overview
    s.world=bpy.data.worlds.new('柔光棚');s.world.use_nodes=True
    bg=s.world.node_tree.nodes.get('Background');bg.inputs[0].default_value=(.76,.77,.74,1);bg.inputs[1].default_value=.55
    for origin,power,size in [((1,2,15),2100,9),((14,-13,12),1800,8),((0,-15,7),750,8)]:
        bpy.ops.object.light_add(type='AREA',location=origin);ob=bpy.context.object;ob.data.energy=power;ob.data.shape='DISK';ob.data.size=size
        ob.rotation_euler=(point(5.3,6.4,.2)-ob.location).to_track_quat('-Z','Y').to_euler()
    block('摄影底色',5.5,7,-.51,160,160,.12,M['oat'],.01)
    s.render.engine='CYCLES';s.cycles.samples=16;s.cycles.use_denoising=True
    s.view_settings.look='AgX - Medium High Contrast'
    s.render.resolution_x=1040;s.render.resolution_y=720;s.render.resolution_percentage=100
    s.frame_set(1)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active;space.region_3d.view_perspective='CAMERA';space.overlay.show_overlays=False;space.shading.color_type='TEXTURE'
    bpy.ops.object.select_all(action='DESELECT');bpy.context.view_layer.objects.active=None
    bpy.ops.file.pack_all();bpy.ops.wm.save_as_mainfile(filepath=str(SCENE),compress=True)
    print('动作',g.cues,b.cues,'结束',s.frame_end,flush=True)
if __name__=='__main__':build()

