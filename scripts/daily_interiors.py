"""Architectural shell and room-specific fittings for the live studio, in plan coordinates."""
from math import atan2, cos, pi, sin, tau
from pathlib import Path
import subprocess
import tempfile

import bpy
from mathutils import Vector

import build_studio_delivery as studio
from daily_shell import shell
from daily_plan import WEST,SOUTH,HALL_CENTER


class Fittings:
    def __init__(self, scene):
        self.scene = scene
        self.materials = dict(studio.M)
        colors = {
            'creamware': 'f4e6c9', 'plaster': 'e0d2bb', 'panel': 'ba9c7a',
            'navy': '365968', 'mist': 'c2d2d1', 'lagoon': '53858a',
            'spruce': '426c5b', 'mint': 'c5d2af', 'cork': 'b88456',
            'graphite': '424f59', 'steel': '849aa7', 'ice': 'c1cdd0',
            'ochre': 'd8a54f', 'coral': 'ce745e', 'wine': '924f47',
            'cedar': '956749', 'linen': 'ecdbc0', 'indigo': '52647b',
        }
        for name, color in colors.items():
            material = self.materials['oat'].copy()
            material.name = '室内 · '+name
            rgb = [int(color[i:i+2],16)/255 for i in (0,2,4)]
            material.diffuse_color = (*[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in rgb],1)
            shader = next(n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
            shader.inputs['Base Color'].default_value = material.diffuse_color
            self.materials[name] = material
        self.groups = {}
        for side, normal in {'north': (0,-1), 'southWing': (0,-1), 'south': (0,1), 'west': (-1,0), 'east': (1,0)}.items():
            group = bpy.data.objects.new('活动剖面 · ' + side, None)
            group['cutNormal'] = normal
            group['wallSide'] = side
            if side=='southWing':
                group['corridorEdge'] = 8.95*studio.K
            scene.collection.objects.link(group)
            self.groups[side] = group
        self.boxes = {}
        self.rounds = {}

    def object(self, name, mesh, location, side):
        obj = bpy.data.objects.new(name, mesh)
        self.scene.collection.objects.link(obj)
        obj.location = location
        if side:
            obj.parent = self.groups[side]
        return obj

    def block(self, name, x, y, z, w, d, h, color, side=None, bevel=.018):
        size = (w*studio.K, d*studio.K, h)
        key = (tuple(round(i,5) for i in size), color)
        if key not in self.boxes:
            mesh = bpy.data.meshes.new(name)
            corners = [(a*size[0]/2,b*size[1]/2,c*h/2) for c in (-1,1)
                       for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]]
            mesh.from_pydata(corners, [], [(3,2,1,0),(4,5,6,7),(0,1,5,4),
                                           (1,2,6,5),(2,3,7,6),(3,0,4,7)])
            mesh.materials.append(self.materials[color])
            self.boxes[key] = mesh
        obj = self.object(name, self.boxes[key], studio.point(x,y,z), side)
        if bevel:
            mod = obj.modifiers.new('软边', 'BEVEL')
            mod.width = min(bevel,min(size)*.42)
            mod.segments = 2
            obj.modifiers.new('板面法线','WEIGHTED_NORMAL')
        return obj

    def rod(self, name, a, b, radius, color, side=None, vertices=16, top=None):
        # Endpoints are world coordinates; tapered rods also form lampshades and ceramic feet.
        a,b = Vector(a),Vector(b)
        vec = b-a
        key = (radius,top,color,vertices)
        if key not in self.rounds:
            mesh = bpy.data.meshes.new(name)
            pts = [(r*cos(tau*i/vertices),r*sin(tau*i/vertices),z)
                   for z,r in [(-.5,radius),(.5,top if top is not None else radius)] for i in range(vertices)]
            quads = [(i,(i+1)%vertices,(i+1)%vertices+vertices,i+vertices) for i in range(vertices)]
            mesh.from_pydata(pts,[],[*quads,tuple(reversed(range(vertices))),tuple(range(vertices,2*vertices))])
            for face in list(mesh.polygons)[:vertices]:
                face.use_smooth = radius == top or top is None
            mesh.materials.append(self.materials[color])
            self.rounds[key] = mesh
        obj = self.object(name,self.rounds[key],(a+b)/2,side)
        obj.scale.z = vec.length
        obj.rotation_euler = vec.to_track_quat('Z','Y').to_euler()
        return obj


class WallFace:
    """Local horizontal and depth axes, as seen from inside the room."""
    def __init__(self, fit, x, y, side, mount=None):
        self.fit,self.x,self.y,self.side = fit,x,y,mount or side
        self.u,self.v = {'north':((1,0),(0,1)), 'southWing':((1,0),(0,1)), 'west':((0,-1),(1,0)), 'east':((0,1),(-1,0))}[side]

    def pos(self,u,d,z):
        return (self.x+u*self.u[0]+d*self.v[0],self.y+u*self.u[1]+d*self.v[1],z)

    def box(self,name,u,d,z,w,depth,h,color,bevel=.012):
        obj = self.fit.block(name,*self.pos(u,d,z),w,depth,h,color,self.side,bevel)
        obj.rotation_euler.z = atan2(-self.u[1],self.u[0])
        return obj

    def line(self,name,a,b,radius,color):
        return self.fit.rod(name,studio.point(*self.pos(*a)),studio.point(*self.pos(*b)),
                            radius,color,self.side)

    def disk(self,name,u,d,z,radius,color,depth=.035):
        return self.fit.rod(name,studio.point(*self.pos(u,d,z)),studio.point(*self.pos(u,d+depth,z)),
                            radius,color,self.side,vertices=40)


def command_room(f):
    face=WallFace(f,3.84,0,'north')
    face.box('决策板橡木外框',0,.115,1.90,2.78,.11,1.43,'cedar')
    face.box('决策板蓝呢内衬',0,.177,1.90,2.66,.045,1.32,'navy')
    for i,(title,tone) in enumerate([('待审','ochre'),('审阅中','coral'),('已定稿','mint')]):
        u=(i-1)*.855
        label=studio.plaque('决策栏标题',*face.pos(u,.208,2.37),title,f.materials['creamware'],.15)
        label.parent=f.groups['north']
        if i<2:face.box('分栏铜线',u+.43,.209,1.86,.016,.01,1.12,'steel')
        for j in range(1 if i==1 else 2):
            z=2.06-j*.39
            face.box('审阅卡',u,.212,z,.66,.025,.29,'creamware')
            face.box('审阅卡色签',u-.245,.231,z,.071,.012,.19,tone)
            face.box('卡片标题线',u+.035,.232,z+.031,.30,.012,.029,'graphite')
            face.box('卡片摘要线',u-.009,.232,z-.049,.21,.012,.019,'panel')
    clock=WallFace(f,-.52,1.68,'west')
    clock.disk('挂钟胡桃木边框',0,.098,2.08,.57,'walnut',.065)
    clock.disk('象牙钟面',0,.16,2.08,.494,'creamware')
    for i in range(12):
        a=tau*i/12
        clock.line('钟面刻度',(.329*sin(a),.205,2.08+.38*cos(a)),
                   (.371*sin(a),.205,2.08+.438*cos(a)),.015,'navy')
    clock.line('时针',(0,.213,2.08),(-.16,.213,2.23),.026,'navy')
    clock.line('分针',(0,.225,2.08),(.20,.225,2.36),.018,'navy')
    clock.disk('黄铜轴帽',0,.223,2.08,.043,'ochre')


def creative_room(f):
    face=WallFace(f,7.69,0,'north')
    face.box('创作软木板外框',0,.121,1.87,3.21,.10,1.59,'cedar')
    face.box('亚麻软木板',0,.179,1.87,3.10,.034,1.48,'cork')
    # The three approved stills are mounted below, like paper prints with white margins.
    for i,title in enumerate(('送稿','入盘','审稿')):
        u=(i-1)*.93
        face.box('分镜稿白卡',u,.221,1.85,.83,.022,.66,'creamware')
        still=studio.front_image('钉挂分镜 · '+title,*face.pos(u,.235,1.90),.75,.44,bpy.data.materials[title])
        still.parent=f.groups['north']
        face.disk('分镜图钉',u,.245,2.135,.036,'wine')
        for k,c in enumerate(('coral','ochre','mint','lagoon','indigo')):
            face.box('纸本色票',u+(k-2)*.14,.215,1.365,.13,.024,.16,c)
    # The reel and clapperboard are solid props with raised rims and separate slate sticks.
    reel=WallFace(f,5.85,1.20,'west')
    reel.disk('胶片盘深色外沿',0,.11,2.03,.545,'spruce',.065)
    reel.disk('胶片盘铝面',0,.174,2.03,.488,'creamware')
    for i in range(5):
        a=tau*i/5+.25
        reel.disk('胶片盘暗孔',.235*cos(a),.212,2.03+.28*sin(a),.105,'spruce',.014)
    reel.disk('胶片盘轴',0,.215,2.03,.07,'cedar')
    clapper=WallFace(f,5.85,2.64,'west')
    clapper.box('场记板',0,.17,2.19,1.12,.06,.52,'graphite')
    clapper.box('场记板白线',0,.21,2.18,.86,.012,.020,'creamware')
    clapper.box('场记板场次栏',-.09,.21,2.08,.66,.012,.020,'creamware')
    clapper.line('拍板上夹',(-.55,.20,2.46),(.54,.20,2.60),.066,'graphite')
    for i in range(5):
        u=-.43+i*.214
        clapper.line('拍板斜纹',(u,.25,2.45+(u+.55)*.128),(u+.072,.25,2.51+(u+.55)*.128),.026,'creamware')


def technical_room(f):
    lab=WallFace(f,4.07,8.95,'southWing')
    lab.box('仪器外壳',0,.149,1.89,1.89,.14,1.19,'graphite',.044)
    lab.box('示波器面框',-.19,.232,1.90,1.35,.045,.88,'steel')
    lab.box('示波器玻璃',-.19,.264,1.90,1.25,.028,.78,'ink')
    for i in range(7):lab.box('屏幕纵格',-.76+i*.19,.283,1.90,.008,.008,.70,'slate',0)
    for i in range(4):lab.box('屏幕横格',-.19,.284,1.62+i*.185,1.16,.008,.009,'slate',0)
    last=None
    for i in range(33):
        u=-.76+i*1.13/32
        p=(u,.296,1.91+.205*sin(i*tau/15+.3))
        if last:lab.line('示波器采样曲线',last,p,.017,'mint')
        last=p
    for z in (1.68,1.97,2.23):
        lab.disk('仪器旋钮座',.69,.231,z,.107,'steel')
        lab.disk('旋钮',.69,.26,z,.077,'creamware')
    tools=WallFace(f,2.94,11.49,'west')
    tools.box('工具板钢框',0,.105,1.82,2.58,.09,1.54,'graphite')
    tools.box('穿孔挂板',0,.162,1.82,2.46,.032,1.42,'steel')
    for col in range(11):
        for row in range(4):
            tools.disk('挂板孔',(col-5)*.212,.18,1.34+row*.31,.024,'graphite',.009)
    for i,tone in enumerate(('ochre','coral','navy')):
        u=-.84+i*.38
        tools.line('螺丝批批杆',(u,.227,1.43),(u,.227,2.11),.024,'creamware')
        tools.line('软胶手柄',(u,.235,1.35),(u,.235,1.68),.068,tone)
        tools.box('横挂钩',u,.234,1.89,.17,.045,.037,'graphite')
    for u in (.44,.87):
        tools.line('开口扳手柄',(u-.07,.225,1.39),(u,.225,1.98),.046,'creamware')
        tools.line('扳手左颚',(u,.225,1.95),(u-.09,.225,2.11),.051,'creamware')
        tools.line('扳手右颚',(u,.225,1.95),(u+.10,.225,2.08),.051,'creamware')


def personal_room(f):
    shelf_width=2.98
    lib=WallFace(f,WEST,SOUTH-.11-shelf_width/2,'west')
    # The shallow shelves stay to the left of the directory even when viewed head-on.
    lib.box('书柜内衬',0,.102,1.73,2.94,.036,1.67,'cedar')
    for u in (-1.45,0,1.45):
        lib.box('书柜立板',u,.167,1.73,.069,.164,1.78,'walnut')
    for z in (.88,1.69,2.58):
        lib.box('书柜层板',0,.168,z,shelf_width,.172,.078,'ash')
    colors=('wine','indigo','ochre','spruce','linen','lagoon')
    for left,base,n in [(-1.34,.92,6),(.13,.92,4),(-1.31,1.73,5)]:
        for i in range(n):
            u=left+i*.175
            h=(.52,.60,.46,.63,.55,.58)[i]
            lib.box('布面精装书',u,.184,base+h/2,.148,.122,h,colors[i])
            lib.box('烫印书脊',u,.246,base+h*.72,.106,.004,.028,'creamware')
    # A small framed relief landscape beside the books, in three layers.
    lib.box('风景木画框',.74,.153,2.13,1.07,.060,.71,'walnut')
    lib.box('风景纸面',.74,.189,2.13,.96,.014,.60,'mint')
    lib.disk('画中落日',.95,.198,2.23,.106,'ochre',.009)
    lib.line('远山',(.32,.207,1.98),(.63,.207,2.18),.025,'lagoon')
    lib.line('远山',(.63,.207,2.18),(1.13,.207,1.97),.025,'lagoon')
    p=lambda z: studio.point(-5.49,11.30,z)
    f.rod('阅读灯陶瓷底座',p(.93),p(1.00),.18,'wine',vertices=32)
    f.rod('阅读灯黄铜灯杆',p(.99),p(1.41),.029,'ochre')
    f.rod('阅读灯褶纸灯罩',p(1.38),p(1.66),.267,'creamware',vertices=12,top=.158)
    # A small reading corner on the far side of the desk, clear of the screen and doorway.
    x,y=-2.16,12.16
    for dx in (-.29,.29):
        for dy in (-.28,.28):
            f.block('阅读椅木脚',x+dx,y+dy,.17,.081,.09,.29,'walnut')
    f.block('阅读椅底座',x,y,.34,.91,.79,.20,'wine',bevel=.085)
    f.block('阅读椅软垫',x,y-.04,.495,.78,.68,.17,'coral',bevel=.076)
    back=f.block('阅读椅圆靠背',x,y+.33,.73,.94,.20,.72,'coral',bevel=.12)
    back.rotation_euler.x=.11
    for dx in (-.425,.425):
        f.block('阅读椅软扶手',x+dx,y,.61,.16,.72,.30,'coral',bevel=.09)
    pillow=f.block('阅读椅方枕',x+.09,y+.17,.72,.40,.14,.34,'mint',bevel=.066)
    pillow.rotation_euler.y=.16
    t=lambda z: studio.point(x-.83,y-.23,z)
    f.rod('小几圆脚',t(.025),t(.075),.19,'cedar',vertices=28)
    f.rod('小几立柱',t(.06),t(.49),.047,'cedar')
    f.rod('小几圆面',t(.48),t(.55),.30,'maple',vertices=32)
    f.rod('茶杯',t(.55),t(.69),.068,'creamware',vertices=24,top=.089)
    f.rod('茶面',t(.69),t(.694),.075,'cedar',vertices=24)
    for i in (-1,1):
        f.block('地毯织边',-4.53,11.58+i*1.12,.014,3.41,.050,.005,'linen',bevel=0)
        f.block('地毯细织边',-4.53,11.58+i*1.04,.014,3.41,.019,.005,'ochre',bevel=0)


def corridor(f):
    face=WallFace(f,-4.23,6.25,'north',mount='south')
    for u,texture,tone in [(-1.25,'muse指挥.webp','navy'),(0,'muse1.webp','graphite'),(1.25,'muse2.webp','spruce')]:
        face.box('成员照木框',u,.142,1.79,.94,.090,1.18,'cedar')
        face.box('成员照衬纸',u,.196,1.79,.87,.035,1.10,'creamware')
        material=bpy.data.materials['审稿'].copy()
        material.name='成员照 · '+texture
        node=next(n for n in material.node_tree.nodes if n.type=='TEX_IMAGE')
        node.image=bpy.data.images.load(str(studio.ROOT/texture),check_existing=True)
        node.image.pack()
        portrait=studio.front_image('工作室成员照',*face.pos(u,.216,1.82),.77,.77*studio.K,material)
        portrait.parent=f.groups[face.side]
        face.box('相框布签',u,.222,1.31,.36,.020,.060,tone)
    for u in (-2.15,2.15):
        face.disk('阅读壁灯底盘',u,.129,2.1,.104,'cedar')
        face.box('壁灯黄铜臂',u,.226,2.12,.045,.16,.065,'ochre')
        p=lambda z:studio.point(*face.pos(u,.288,z))
        f.rod('廊灯陶瓷罩',p(2.12),p(2.34),.135,'creamware',face.side,vertices=16,top=.076)

    west=WallFace(f,WEST,HALL_CENTER,'west')
    west.box('西墙胡桃木衬板',0,.115,1.57,2.62,.09,2.83,'cedar',.034)
    west.box('架构图深色木框',0,.174,1.58,2.49,.08,2.59,'navy',.027)
    west.box('架构图压边',0,.221,1.58,2.43,.035,2.51,'ochre')
    # Keep the high-resolution print in the physical model, also in the offline standalone page.
    material=bpy.data.materials['审稿'].copy()
    material.name='西墙架构丝印'
    tex=next(n for n in material.node_tree.nodes if n.type=='TEX_IMAGE')
    with tempfile.TemporaryDirectory(prefix='muse-mural-') as tmp:
        png=Path(tmp)/'studio-architecture.png'
        subprocess.run(['node','--input-type=module','-e',
                        "import sharp from 'sharp'; await sharp(process.argv[1]).png().toFile(process.argv[2]);",
                        str(studio.OUT/'西墙·多智能体协作架构.svg'),str(png)],cwd=studio.ROOT,check=True)
        tex.image=bpy.data.images.load(str(png))
        tex.image.pack()
    print_face=studio.front_image('西墙架构印面',*west.pos(0,.243,1.58),2.38,2.38*studio.K*840/960,material)
    print_face.rotation_euler.z=pi/2
    print_face.parent=f.groups['west']
    for u in (-1.21,1.21):
        for z in (.33,2.83):west.disk('画框铜钉',u,.24,z,.020,'ochre',.012)


def guest_lounge(f):
    # Face the two seats across the table. The east side remains a clear route from the door.
    studio.rug('会客厅编织地毯',-3.93,3.13,4.73,4.19,f.materials['mint'])
    for dx in (-2.14,2.14):
        f.block('地毯包边',-3.93+dx,3.13,.014,.042,3.90,.007,'linen',bevel=0)
    def sofa(x,y,width,front,tone,cushion,count):
        for dx in (-width/2+.17,width/2-.17):
            for dy in (-.34,.34):f.block('会客椅胡桃木脚',x+dx,y+dy,.18,.13,.14,.32,'walnut')
        f.block('会客椅木底座',x,y,.38,width,.96,.21,'cedar',bevel=.065)
        f.block('包布靠背',x,y-front*.41,.86,width,.27,.83,tone,bevel=.12)
        for side in (-1,1):
            f.block('包布扶手',x+side*(width/2-.085),y,.69,.20,.93,.43,tone,bevel=.085)
        seat_width=(width-.39)/count
        for i in range(count):
            cx=x+(i-(count-1)/2)*seat_width
            f.block('活动坐垫',cx,y+front*.055,.565,seat_width-.018,.76,.22,tone,bevel=.085)
        pillow=f.block('麻布抱枕',x-width*.23,y-front*.23,.84,.43,.16,.42,cushion,bevel=.085)
        pillow.rotation_euler.y=.15*front
    sofa(-4.00,1.82,2.88,1,'spruce','ochre',3)
    for x,tone,cushion in [(-4.86,'coral','linen'),(-3.14,'linen','spruce')]:
        sofa(x,4.40,1.13,-1,tone,cushion,1)
    for x in (-4.52,-3.49):
        f.block('茶几腿',x,3.09,.235,.13,.49,.43,'cedar',bevel=.04)
    f.block('圆角矮茶几',-4.00,3.09,.495,1.77,.82,.13,'maple',bevel=.06)
    f.block('茶盘',-4.23,3.09,.585,.75,.47,.04,'walnut',bevel=.019)
    for x,y in [(-4.41,3.12),(-4.10,3.02)]:
        at=lambda z:studio.point(x,y,z)
        f.rod('白瓷杯',at(.60),at(.74),.073,'creamware',vertices=24,top=.091)
        f.rod('杯中茶',at(.74),at(.744),.077,'cedar',vertices=24)
    f.block('茶几画册',-3.49,3.10,.585,.41,.44,.046,'indigo')
    lamp=lambda z:studio.point(-5.96,1.39,z)
    f.rod('落地灯底座',lamp(.015),lamp(.09),.245,'cedar',vertices=28)
    f.rod('黄铜灯杆',lamp(.09),lamp(1.76),.039,'ochre')
    f.rod('褶纸灯罩',lamp(1.69),lamp(2.12),.39,'creamware',vertices=16,top=.25)
    # A listening corner beside the sofa, away from the hall doorway.
    x,y=-1.72,1.70
    for dx in (-.34,.34):
        f.block('收音机边桌脚',x+dx,y,.33,.085,.40,.61,'walnut')
    f.block('收音机边桌',x,y,.65,.94,.56,.084,'maple',bevel=.04)
    f.block('桌面收音机木壳',x,y,.92,.72,.34,.45,'cedar',bevel=.06)
    f.block('收音机布面网罩',x-.105,y+.178,.92,.41,.018,.32,'linen',bevel=.026)
    for dz in (-.085,0,.085):
        f.block('扬声器织纹',x-.105,y+.190,.92+dz,.35,.008,.012,'panel',bevel=0)
    for dz in (-.082,.082):
        f.rod('收音机旋钮',studio.point(x+.225,y+.17,.92+dz),
              studio.point(x+.225,y+.21,.92+dz),.045,'ochre',vertices=24)
    art=WallFace(f,-.99,0,'north')
    art.box('会客厅版画木框',0,.13,1.89,.64,.08,.89,'walnut')
    art.box('版画暖白画纸',0,.18,1.89,.56,.02,.79,'creamware')
    art.disk('版画落日',.082,.20,2.01,.13,'ochre',.012)
    art.line('版画远山',(-.21,.21,1.75),(-.04,.21,1.92),.018,'lagoon')
    art.line('版画近山',(-.04,.21,1.92),(.21,.21,1.66),.020,'spruce')
    studio.pot(-6.36,.77,0,1.38)
    studio.pot(-6.29,5.49,0,1.06)


def technical_bench(f):
    f.block('实验台面',10.53,12.95,.90,2.74,.77,.13,'maple',bevel=.045)
    for x in (9.45,11.61):
        f.block('实验台架',x,12.95,.42,.13,.63,.83,'graphite')
    f.block('检修毡',10.35,12.91,.98,1.20,.51,.024,'felt')
    for i in range(3):
        f.block('仪器零件盒',11.04+i*.22,12.91,1.04,.19,.34,.14,('steel','navy','creamware')[i])


def dress_studio(scene):
    f=Fittings(scene)
    shell(f)
    # Mount old fixtures on their real supporting wall, so reverse views expose a clean section.
    for obj in list(scene.objects):
        if obj.parent:continue
        n=obj.name
        if n.startswith(('创作室样片板','创作样片 ·','管理决策室','媒体创作室','专业技术室',
                         '机房牌','我的办公室牌')) or n in ('机房','我的办公室'):
            bpy.data.objects.remove(obj,do_unlink=True)
        elif n.startswith(('大屏木框','大屏面板')):
            obj.parent=f.groups['southWing']
        elif n.startswith(('分镜画框','分镜 ·')):
            obj.location.z+=.88
            obj.location.x+=.70*studio.K
            obj.parent=f.groups['south']
        elif n.startswith(('软木留言板','便笺')):
            obj.parent=f.groups['south']
    command_room(f)
    creative_room(f)
    technical_room(f)
    personal_room(f)
    corridor(f)
    guest_lounge(f)
    technical_bench(f)
    # A visible ladder of paired data conduits comes down above the racks.
    net=WallFace(f,2.44,8.95,'southWing')
    for i,color in enumerate(('lagoon','ochre','navy')):
        x=.07+i*.12
        net.line('机房线槽 · 竖',(x,.14,1.02),(x,.14,2.34+i*.13),.037,color)
        net.line('机房线槽 · 横',(x,.14,2.34+i*.13),(-.38,.14,2.34+i*.13),.037,color)
    return f
