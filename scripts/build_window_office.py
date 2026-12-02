"""Blender background script for the standalone Muse window office study."""
import math
import json
import os
import random
import struct
import tempfile
import zlib
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "studies" / "window-office"
OUT.mkdir(exist_ok=True, parents=True)
cache_dir = tempfile.TemporaryDirectory(prefix="muse-office-materials-")
CACHE = Path(cache_dir.name)
PREVIEW = os.environ.get("OFFICE_DRAFT") == "1"
random.seed(812)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.render.engine = 'CYCLES'
scene.cycles.samples = 10 if PREVIEW else 44
scene.cycles.use_denoising = True
scene.cycles.adaptive_threshold = .075 if PREVIEW else .035
scene.cycles.max_bounces = 5
scene.cycles.transparent_max_bounces = 3
scene.render.threads_mode = 'FIXED'
scene.render.threads = max(2, (os.cpu_count() or 8) - 2)
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = bpy.data.worlds.new("柔和天光")
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.83,.88,1,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = .32


def section(name):
    global group
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)


def place(obj, name):
    obj.name = name
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    group.objects.link(obj)
    return obj


def rgb(code):
    v = np.array([int(code[i:i+2], 16)/255 for i in (0,2,4)])
    return np.where(v <= .04045, v/12.92, ((v+.055)/1.055)**2.4)


def png(file, data):
    a = np.ascontiguousarray(np.clip(data,0,255),dtype=np.uint8)
    h,w,_ = a.shape
    def chunk(k,v):
        return struct.pack(">I",len(v)) + k+v + struct.pack(">I",zlib.crc32(k+v))
    rows = b"".join(b"\x00" + row.tobytes() for row in a)
    file.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b'IHDR',struct.pack(">IIBBBBB",w,h,8,2,0,0,0)) + chunk(b'IDAT',zlib.compress(rows,8)) + chunk(b'IEND',b''))


def surfaces():
    n=384
    y,x=np.mgrid[0:n,0:n]*2*math.pi/n
    rng=np.random.default_rng(82)
    def noise(kx,ky,count):
        out=np.zeros((n,n))
        for _ in range(count):
            out+=np.sin(rng.integers(1,kx+1)*x+rng.integers(-ky,ky+1)*y+rng.uniform(0,6.28))
        return out/math.sqrt(count)
    wood=.42*np.sin(9*y+1.8*np.sin(2*x)+.7*np.sin(3*y-x))+.22*np.sin(23*y+2.7*np.sin(x+2*y))+.19*noise(4,48,22)+.09*noise(14,93,18)
    weave=.39*np.sin(65*x+.15*np.sin(5*y))*(.57+.43*np.cos(62*y))+.36*np.sin(62*y)+.25*noise(50,50,15)
    felt=.35*noise(53,70,30)+.23*noise(88,91,32)+.17*noise(12,13,21)
    fur=.40*np.sin(57*x+4*np.sin(2*y)+1.2*np.sin(5*y+x))+.36*noise(70,11,30)+.10*noise(22,50,18)
    return {'wood':wood,'weave':weave,'felt':felt,'fur':fur}


fields=surfaces()
normals={}


def tex(mat, file, target, normal=False):
    nt=mat.node_tree
    im=bpy.data.images.get(file.name) or bpy.data.images.load(str(file))
    if normal:
        im.colorspace_settings.name='Non-Color'
    im.pack()
    node=nt.nodes.new('ShaderNodeTexImage')
    node.image=im
    node.label='可导出实物纹理'
    if normal:
        bump=nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(node.outputs['Color'],bump.inputs['Color'])
        nt.links.new(bump.outputs['Normal'],target)
    else:
        nt.links.new(node.outputs['Color'],target)


def material(name,code,rough=.6,metal=0,fabric=0,grain=None,contrast=.06):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*rgb(code),1)
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=m.diffuse_color
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Sheen Weight'].default_value=fabric
    if grain:
        f=fields[grain]
        col=np.array([int(code[i:i+2],16) for i in (0,2,4)])
        file=CACHE/(m.name+".png")
        png(file,col[None,None,:]*(1+contrast*f[:,:,None]))
        tex(m,file,bs.inputs['Base Color'])
        if grain not in normals:
            dx=(np.roll(f,1,1)-np.roll(f,-1,1))*.29
            dy=(np.roll(f,1,0)-np.roll(f,-1,0))*.29
            v=np.stack([dx,dy,np.ones_like(dx)],axis=-1)
            v=v/np.linalg.norm(v,axis=2,keepdims=True)
            normals[grain]=CACHE/(grain+"-normal.png")
            png(normals[grain],(v+1)*127.5)
        tex(m,normals[grain],bs.inputs['Normal'],True)
    return m


oak=material('浅橡木','BC8759',.49,grain='wood',contrast=.095)
edge=material('枫木','DDB68B',.50,grain='wood',contrast=.065)
walnut=material('胡桃木','805337',.54,grain='wood',contrast=.105)
floorwood=[material('地板'+str(i),c,.61,grain='wood',contrast=.068) for i,c in enumerate(('CFAB84','C4A17E','D3B18D'))]
wall=material('暖灰泥','E9DEC8',.88)
wains=material('鼠尾草护墙','9CAC94',.67)
trim=material('奶油烤漆','ECE1C6',.48)
blue=material('雾蓝椅布','658E98',.87,fabric=.34,grain='weave',contrast=.13)
cord=material('椅子滚边','B4C8BB',.77)
rug=material('燕麦色圈绒','CEC0A0',.94,fabric=.36,grain='felt',contrast=.17)
teal=material('青绿毛毡','568781',.92,fabric=.39,grain='felt',contrast=.15)
gold=material('拉丝黄铜','BE9253',.34,.74)
sepia=material('深褐墨色','4E463C',.67)
pottery=material('暖白陶釉','F4E6CE',.27)
rust=material('赭红陶土','B66E4F',.72)
ochre=material('杏黄布面','D8A55D',.68)
paper=material('自然白纸','F0E6CF',.87)
navy=material('靛蓝棉布','344755',.88,fabric=.23,grain='weave',contrast=.11)
fur=material('奶油短绒','E8D6AD',.90,fabric=.45,grain='fur',contrast=.075)
filaments=[material('毛尖'+str(i),c,.94,fabric=.30) for i,c in enumerate(('EFDEBB','DECAA3','E7D5B0'))]
leafm=[material('绿植'+str(i),c,.67) for i,c in enumerate(('547F63','78946A','98A378'))]
sky=material('窗外晴空','C1D9D7',.9)
hill=material('远景青丘','93B4A2',.88)
salmon=material('鲑杏色','D89772',.7)
screen=material('屏幕玻璃','334D4F',.30)
screenInk=material('屏幕文字','B4CBB6',.58)


def assign(o,m):
    o.data.materials.append(m)
    return o


def cube(name,xyz,size,m,b=.025):
    bpy.ops.mesh.primitive_cube_add(size=1,location=xyz)
    o=place(bpy.context.object,name)
    for v in o.data.vertices:
        v.co.x*=size[0]; v.co.y*=size[1]; v.co.z*=size[2]
    uv=o.data.uv_layers.active.data
    for p in o.data.polygons:
        axis=max(range(3),key=lambda i:abs(p.normal[i]))
        for li in p.loop_indices:
            v=o.data.vertices[o.data.loops[li].vertex_index].co
            uv[li].uv=((v.y if axis==0 else v.x)*.85,(v.y if axis==2 else v.z)*.85)
    if b:
        mod=o.modifiers.new('柔和倒角','BEVEL')
        mod.width=min(b,min(size)*.47);mod.segments=4
        mod=o.modifiers.new('平整面法线','WEIGHTED_NORMAL')
        mod.keep_sharp=True
    return assign(o,m)


def mesh(name,points,faces,m):
    data=bpy.data.meshes.new(name);data.from_pydata(points,[],faces);data.update()
    o=bpy.data.objects.new(name,data);group.objects.link(o)
    return assign(o,m)


def smooth(o):
    for p in o.data.polygons:p.use_smooth=True
    return o


def oval(name,xyz,scale,m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=20,location=xyz)
    o=place(bpy.context.object,name);o.scale=scale
    return assign(smooth(o),m)


def line(name,points,r,m,closed=False):
    d=bpy.data.curves.new(name,'CURVE');d.dimensions='3D';d.resolution_u=1
    d.bevel_depth=r;d.bevel_resolution=2;d.use_fill_caps=True
    s=d.splines.new('POLY');s.points.add(len(points)-1)
    for p,co in zip(s.points,points):p.co=(*co,1)
    s.use_cyclic_u=closed
    o=bpy.data.objects.new(name,d);group.objects.link(o)
    return assign(o,m)


def rod(name,a,b,r,m,r2=None):
    d=Vector(b)-Vector(a)
    bpy.ops.mesh.primitive_cone_add(vertices=24,radius1=r,radius2=r if r2 is None else r2,depth=d.length,location=(Vector(a)+Vector(b))*.5)
    o=place(bpy.context.object,name);o.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    return assign(smooth(o),m)


def lathe(name,xyz,profile,m,count=54):
    vs=[];fs=[]
    for r,z in profile:
        vs.extend([(r*math.cos(i*math.tau/count),r*math.sin(i*math.tau/count),z) for i in range(count)])
    for j in range(len(profile)-1):
        for i in range(count):
            a=j*count+i;b=j*count+(i+1)%count;fs.append((a,b,b+count,a+count))
    o=mesh(name,vs,fs,m);o.location=xyz;return smooth(o)


def loop(name,cx,cy,z,rx,ry,r,m,power=2):
    pts=[]
    for i in range(112):
        t=i*math.tau/112;c=math.cos(t);s=math.sin(t)
        pts.append((cx+rx*math.copysign(abs(c)**(2/power),c),cy+ry*math.copysign(abs(s)**(2/power),s),z))
    return line(name,pts,r,m,True)


def flat(name,x,y,z,rx,ry,thickness,m,power=2):
    pts=[]
    for h in (z,z+thickness):
        for i in range(96):
            t=i*math.tau/96;c=math.cos(t);s=math.sin(t)
            pts.append((x+rx*math.copysign(abs(c)**(2/power),c),y+ry*math.copysign(abs(s)**(2/power),s),h))
    faces=[tuple(reversed(range(96))),tuple(range(96,192))]+[(i,(i+1)%96,96+(i+1)%96,96+i) for i in range(96)]
    o=mesh(name,pts,faces,m);uv=o.data.uv_layers.new()
    for poly in o.data.polygons:
        for li in poly.loop_indices:
            v=o.data.vertices[o.data.loops[li].vertex_index].co;uv.data[li].uv=(v.x*1.8,v.y*1.8)
    return o


def plant(x,y,z,s):
    lathe('陶盆',(x,y,z),[(.01,0),(.12*s,0),(.16*s,.24*s),(.166*s,.25*s),(.16*s,.27*s),(.135*s,.27*s),(.125*s,.22*s)],rust)
    oval('培养土',(x,y,z+.23*s),(.14*s,.14*s,.02*s),sepia)
    for j in range(11):
        a=j*2.399;r=(.16+.105*(j%3))*s
        h=(.28+.11*(j%4))*s
        p0=Vector((x,y,z+.24*s));tip=p0+Vector((math.cos(a)*r,math.sin(a)*r,h))
        mid=p0+(tip-p0)*.42+Vector((0,0,.075*s))
        line('叶柄',[p0,mid],.008*s,leafm[0])
        side=Vector((-math.sin(a),math.cos(a),.28*math.cos(a)))*.074*s
        verts=[];faces=[]
        for k in range(9):
            t=k/8; arc=math.sin(t*math.pi)
            center=mid.lerp(tip,t)+Vector((0,0,.070*s*arc))
            width=max(.015,arc**.80)
            verts.extend([center-side*width,center+Vector((0,0,.015*s*width)),center+side*width])
            if k:
                n=3*k
                faces.extend([(n-3,n-2,n+1,n),(n-2,n-1,n+2,n+1)])
        o=smooth(mesh('匙形叶片',verts,faces,leafm[j%3]))
        solid=o.modifiers.new('叶厚','SOLIDIFY');solid.thickness=.004*s


def book(x,y,z,w,d,h,m,angle=0):
    def layer(n,offset,sz,mat):
        o=cube(n,(x,y,z+offset),sz,mat,.012);o.rotation_euler.z=angle
    layer('书页',h/2,(w-.018,d-.018,h*.77),paper)
    for v in (.08,.92):layer('精装封皮',h*v,(w,d,h*.15),m)
    spine=cube('书脊',(x+math.sin(angle)*d*.48,y-math.cos(angle)*d*.48,z+h*.5),(w,.024,h),m,.01)
    spine.rotation_euler.z=angle


section('01 建筑 · 开敞剖面')
cube('胡桃木模型底座',(0,0,-.18),(5.85,4.25,.34),walnut,.17)
cube('细枫木收边',(0,0,-.052),(5.81,4.21,.11),edge,.052)
for row in range(12):
    y=-1.89+row*.342
    bounds=[-2.84,-1.03+(row%3)*.42,1.0-(row%2)*.54,2.84]
    for k in range(3):
        a,b=bounds[k:k+2];cube('错缝橡木地板',((a+b)/2,y,.018),(b-a-.009,.335,.065),floorwood[(row+k)%3],.009)
cube('后墙',(0,2.02,1.5),(5.81,.18,3.02),wall,.068)
cube('后墙腰板',(0,1.91,.41),(5.7,.07,.73),wains,.018)
cube('木质压顶',(0,1.855,.79),(5.72,.1,.063),edge,.026)
cube('后墙底脚',(0,1.845,.14),(5.72,.11,.15),trim,.023)
cube('后墙顶帽',(0,2.015,3.02),(5.84,.207,.074),edge,.034)
for i in range(20):
    cube('腰板企口',(-2.72+i*.284,1.866,.43),(.012,.014,.60),wains,.005)
wx=-2.815
for cy,cz,dy,dz in [(0,.57,4.14,1.14),(0,2.84,4.14,.36),(-1.78,1.89,.56,1.56),(1.69,1.89,.77,1.56)]:
    cube('左窗墙',(wx,cy,cz),(.18,dy,dz),wall,.032)
cube('左墙腰板',(-2.698,-.03,.41),(.07,4.06,.73),wains,.018)
cube('左墙护墙木线',(-2.655,-.03,.79),(.10,4.07,.06),edge,.025)
cube('左墙底脚',(-2.648,-.03,.14),(.10,4.07,.15),trim,.023)
cube('窗墙顶帽',(wx,-.095,3.02),(.22,4.02,.074),edge,.028)
cube('开口端面',(-2.81,-2.08,1.52),(.192,.06,2.99),edge,.023)
cube('右端面',(2.884,2.02,1.50),(.06,.19,2.99),edge,.018)

section('02 窗景与软装')
cube('窗外天色',(-2.942,-.09,1.90),(.028,2.87,1.59),sky,.008)
for yy,zz,wide in [(-1.15,1.42,.72),(-.13,1.40,1.05),(.93,1.48,.52)]:
    oval('远山剪影',(-2.916,yy,zz),(.019,wide,.21),hill)
oval('远日',(-2.912,.68,2.30),(.017,.19,.19),paper)
for yy in [-1.53,1.32,-.10]:
    cube('窗框立梃',(-2.70,yy,1.9),(.14,.062,1.62),trim,.018)
for zz in [1.12,2.05,2.67]:
    cube('窗框横梃',(-2.70,-.10,zz),(.14,2.91,.065),trim,.018)
cube('厚实窗台',(-2.62,-.10,1.115),(.38,3.04,.095),edge,.04)
for i in range(4):
    cube('亚麻罗马帘褶',(-2.66+i*.014,-.10,2.74-i*.060),(.12,2.92,.135),rug,.055)
plant(-2.54,.77,1.164,.86)
flat('羊毛圈绒地毯',.12,-.32,.052,2.16,1.38,.038,rug,3.0)
for rx,ry,r,mat in [(2.095,1.315,.013,teal),(2.045,1.265,.009,ochre)]:
    loop('地毯双道锁边',.12,-.32,.092,rx,ry,r,mat,3.0)

# A framed two-colour linocut above the desk.
art_before=set(group.objects)
cube('版画框',(-.44,1.865,2.05),(1.34,.115,1.36),walnut,.055)
cube('版画卡纸',(-.44,1.797,2.05),(1.25,.033,1.27),paper,.022)
cube('套色版画纸',(-.44,1.77,2.07),(1.04,.018,1.045),teal,.014)
oval('画中落日',(-.66,1.749,2.30),(.195,.013,.195),ochre)
for i in range(14):
    pts=[]
    for j in range(58):
        t=j/57;x=-.925+t*.968
        z=1.63+i*.028 + .14*math.sin(4.0*t+.32+i*.045)+.046*math.sin(8*t)
        pts.append((x,1.739,z))
    line('木刻水纹',pts,.0065,paper)
for obj in set(group.objects)-art_before:
    obj.location.x-=1.10
for i in range(2):
    x=.61+i*.37;z=1.94+i*.22
    card=cube('夹挂色样',(x,1.825,z),(.34,.038,.43),paper,.012)
    oval('色样圆片',(x,1.80,z+.04),(.084,.008,.088),[salmon,hill][i])
    cube('色样装订夹',(x,1.79,z+.21),(.085,.04,.046),gold,.008)

section('03 窗边工作台')
deskx=-.10;desky=-.62;top=.99
cube('浅橡木桌面',(deskx,desky,top-.058),(2.78,1.08,.116),edge,.058)
cube('桌下侧梁',(deskx,desky-.34,.841),(2.43,.072,.15),oak,.028)
for x in (-1.27,1.06):
    for y in (-.99,-.26):
        rod('桌腿',(x*1.035,y-.015,.094),(x,y,.908),.069,oak,.092)
flat('毛毡键盘垫',.16,-.69,.992,.67,.296,.017,teal,4)
loop('毡垫锁边',.16,-.69,1.010,.65,.279,.006,cord,4)
# Desk items use a local transform so monitor and keyboard point toward Muse.
def local_part(o,x,y,angle):
    a,b=o.location.x,o.location.y
    o.location.x=x+math.cos(angle)*a-math.sin(angle)*b
    o.location.y=y+math.sin(angle)*a+math.cos(angle)*b
    o.rotation_euler.z+=angle
    return o


def monitor():
    x,y=-1.02,-.47;a=math.radians(65)
    def part(n,co,sz,mat,b):
        return local_part(cube(n,co,sz,mat,b),x,y,a)
    part('显示器脚座',(0,0,1.02),(.51,.36,.061),trim,.028)
    part('显示器支柱',(0,.04,1.18),(.13,.09,.32),gold,.035)
    part('复古显示器外壳',(0,.04,1.51),(.86,.20,.61),trim,.09)
    part('屏幕橡胶圈',(0,-.068,1.53),(.752,.035,.464),sepia,.025)
    part('液晶面板',(0,-.090,1.53),(.716,.018,.433),screen,.016)
    for i,w in enumerate((.19,.33,.25,.29)):
        part('屏上工作笔记',(-.285+w*.5,-.102,1.65-i*.058),(w,.009,.012),screenInk,.004)
    for i,h in enumerate((.067,.099,.13,.096,.16)):
        part('屏上小图',(.087+i*.043,-.104,1.39+h/2),(.027,.009,h),[wains,ochre][i%2],.004)
    part('电源钮',(.30,-.076,1.27),(.043,.018,.017),gold,.006)
monitor()
keyx=.20;keyy=-.62;a=-.08
local_part(cube('键盘外壳',(0,0,1.041),(.72,.315,.061),pottery,.028),keyx,keyy,a)
for row in range(4):
    for col in range(10 if row<3 else 4):
        w=.054 if row<3 else [.07,.32,.082,.08][col]
        xx=-.29+col*.065 if row<3 else [-.29,-.075,.154,.259][col]
        local_part(cube('圆角键帽',(xx,.105-row*.067,1.083),(w,.049,.034),[trim,edge,blue][2 if row==0 and col==0 else 1 if col==9 else 0],.011),keyx,keyy,a)


def mug(x,y,z):
    lathe('厚釉咖啡杯',(x,y,z),[(.004,0),(.081,0),(.104,.026),(.119,.166),(.119,.181),(.111,.188),(.101,.181),(.099,.145)],pottery)
    oval('咖啡液面',(x,y,z+.163),(.104,.104,.005),sepia)
    pts=[]
    for j in range(27):
        t=j*math.pi/26;pts.append((x+.097+.087*math.sin(t),y,z+.104+.065*math.cos(t)))
    line('杯把',pts,.017,pottery)
mug(.95,-.75,.99)
book(-.89,-1.006,.991,.48,.255,.047,navy,.058)
line('铜夹铅笔',[(-1.05,-1.019,1.047),(-.74,-.97,1.047)],.009,ochre)

section('04 雾蓝软椅')
chair_collection=group
cx=.27;cy=.40
for dx in (-.35,.35):
    for dy in (-.17,.245):
        rod('椅子木脚',(cx+dx*1.10,cy+dy*1.14,.093),(cx+dx,cy+dy,.42),.047,walnut,.058)
cube('浅座木框',(cx,cy,.38),(.98,.66,.12),oak,.055)
loop('坐垫滚边',cx,cy,.477,.516,.348,.009,cord,5.2)
for x in (cx-.356,cx+.356):
    rod('脚踏弯木托臂',(x,.28,.320),(x,-.116,.248),.030,oak)
cube('一体式圆角脚踏板',(cx,-.046,.297),(.88,.365,.059),edge,.029)
flat('脚踏毡面',cx,-.046,.3265,.415,.161,.010,teal,4)
for x in (cx-.52,cx+.52):
    rod('扶手支柱',(x,cy+.17,.40),(x,cy+.21,.875),.036,oak)
    cube('圆木扶手',(x,cy+.095,.866),(.092,.45,.085),edge,.039)


def surface_dir(d,r,p):
    d=Vector(d);v=d/(sum(abs(t)**p for t in d)**(1/p))
    xyz=Vector([v[i]*r[i] for i in range(3)])
    norm=Vector([math.copysign(abs(v[i])**(p-1),v[i])/r[i] for i in range(3)]).normalized()
    return xyz,norm


def blob(name,c,r,p,mat):
    n=64;k=44;vs=[];fs=[]
    for j in range(k+1):
        a=math.pi*(j+.0001)/(k+.0002);sa=math.sin(a)
        for i in range(n):
            t=math.tau*i/n
            pos,_=surface_dir((sa*math.cos(t),sa*math.sin(t),math.cos(a)),r,p)
            vs.append(tuple(pos))
    for j in range(k):
        for i in range(n):
            a=j*n+i;b=j*n+(i+1)%n;fs.append((a,a+n,b+n,b))
    o=mesh(name,vs,fs,mat);o.location=c;smooth(o)
    uv=o.data.uv_layers.new()
    for poly in o.data.polygons:
        ids=[o.data.loops[li].vertex_index%n for li in poly.loop_indices]
        seam=max(ids)-min(ids)>n/2
        for li in poly.loop_indices:
            idx=o.data.loops[li].vertex_index
            u=(idx%n)/n;uv.data[li].uv=(u+int(seam and u<.5),1-(idx//n)/k)
    return o


cushion=blob('落座压痕的布坐垫',(cx,cy,.477),(.515,.347,.100),5.2,blue)
for vertex in cushion.data.vertices:
    x,y,z=vertex.co
    if z>0:
        pressure=math.exp(-((x/.34)**2+((y+.035)/.23)**2)**1.6)
        vertex.co.z-=.045*pressure*(z/.100)**2
cushion.data.update()
backrest=blob('半包围布靠背',(cx,cy+.345,.971),(.544,.097,.472),4.3,blue)
for vertex in backrest.data.vertices:
    vertex.co.y-=.082*(abs(vertex.co.x)/.544)**3
backrest.rotation_euler.x=math.radians(-6)
backrest.data.update()
for upholstery in (cushion,backrest):
    for loop_uv in upholstery.data.uv_layers.active.data:
        loop_uv.uv=(loop_uv.uv.x*3,loop_uv.uv.y*2)


def nap(name,c,r,p,count,length,exclude=None):
    vs=[];fs=[];mats=[]
    for _ in range(count):
        z=random.uniform(-1,1);a=random.random()*math.tau;rr=math.sqrt(1-z*z)
        pos,n=surface_dir((rr*math.cos(a),rr*math.sin(a),z),r,p)
        if exclude and exclude(pos):continue
        root=pos+n*.0008
        down=Vector((.18*math.sin(a*3),.13*math.cos(2*a),-1))
        tangent=down-n*down.dot(n)
        if tangent.length<.05:tangent=Vector((1,0,0))
        tangent.normalize()
        sideways=n.cross(tangent).normalized()
        h=length*random.uniform(.60,1.4);w=h*.078
        tip=root+h*(n*.52+tangent*.88+sideways*random.uniform(-.32,.32))
        mid=root+(tip-root)*.55+n*h*.12
        i=len(vs)
        vs.extend([root-sideways*w,root+sideways*w,mid+sideways*w*.48,mid-sideways*w*.48,tip])
        fs.extend([(i,i+1,i+2,i+3),(i+3,i+2,i+4)])
        shade=random.choices([0,1,2],[.30,.20,.50])[0];mats.extend([shade,shade])
    o=mesh(name,vs,fs,filaments[0]);o.location=c
    for m in filaments[1:]:o.data.materials.append(m)
    o.data.polygons.foreach_set('material_index',mats)
    return o


section('05 Muse 指挥 · 蓝西装红领带')
character_collection=group
X=.26
# Use the user's image for the visible face, collar, tie and blazer front.
# The head, torso, limbs and silhouette are volumetric and stay editable.
portrait_file=ROOT/'muse指挥.webp'
portrait=bpy.data.images.load(str(portrait_file));portrait.pack()
portrait.name='Muse 指挥 · 原始形象参考'
# A mirrored patch of the actual forehead nap supplies the fine base texture.
pixels=np.empty(portrait.size[0]*portrait.size[1]*4,dtype=np.float32)
portrait.pixels.foreach_get(pixels)
sample=pixels.reshape(portrait.size[1],portrait.size[0],4)[::-1][128:192,722:866,:3]
sample=np.where(sample<=.0031308,12.92*sample,1.055*np.maximum(sample,0)**(1/2.4)-.055)
sample=np.concatenate([sample,sample[:,::-1]],axis=1)
sample=np.concatenate([sample,sample[::-1]],axis=0)
fur_file=CACHE/'原图细绒.png'
png(fur_file,sample/sample.mean(axis=(0,1))*np.array((231,215,183)))
fur_shader=fur.node_tree.nodes['Principled BSDF']
tex(fur,fur_file,fur_shader.inputs['Base Color'])
for node in fur.node_tree.nodes:
    if node.type=='NORMAL_MAP':node.inputs['Strength'].default_value=.27
def reference_mat(name,rough):
    mat=material(name,'E7D1AE',rough)
    nt=mat.node_tree; node=nt.nodes.new('ShaderNodeTexImage');node.image=portrait
    node.extension='EXTEND'
    nt.links.new(node.outputs['Color'],nt.nodes['Principled BSDF'].inputs['Base Color'])
    return mat


face_photo=reference_mat('原图投影 · 脸部与腮红',.64)
suit_photo=reference_mat('原图投影 · 西装前襟与丝质领带',.81)
suit=material('海军蓝精纺西装','1F2D4D',.84,fabric=.23,grain='weave',contrast=.065)
stitch=material('藏青缝线','3B4A65',.78)
def photo_uv(o,mapper,only_front=False):
    # Active UV stays available for the plain fabric on the back.
    uv=o.data.uv_layers.active or o.data.uv_layers.new()
    if only_front:
        o.data.materials.append(suit)
    for poly in o.data.polygons:
        if only_front and poly.normal.y>-.45:
            poly.material_index=1
            continue
        for li in poly.loop_indices:
            v=o.data.vertices[o.data.loops[li].vertex_index].co
            x,y=mapper(v)
            uv.data[li].uv=(x/portrait.size[0],1-y/portrait.size[1])


def ref_world(x,z):
    return (800+x*623,92+(2.70-z)*627)


# The reference has one rounded belly with two short stubs. Join the forms
# before adding pile so there is no separate ankle or shoe in silhouette.
belly=blob('圆肚与短绒脚',(X,.300,.747),(.435,.322,.222),2.75,fur)
forms=[belly]
for sign in (-1,1):
    stub=blob('短绒腿坯',(X+sign*.202,.047,.550),(.166,.157,.218),2.85,fur)
    for vertex in stub.data.vertices:
        height=vertex.co.z/.218
        vertex.co.y+=.115*height
        vertex.co.x*=1+.06*height
    stub.data.update()
    forms.append(stub)
bpy.ops.object.select_all(action='DESELECT')
for part in forms:
    part.select_set(True)
bpy.context.view_layer.objects.active=belly
bpy.ops.object.join()
belly.data.remesh_voxel_size=.011
bpy.ops.object.voxel_remesh()
blend=belly.modifiers.new('绒偶填充过渡','SMOOTH')
blend.factor=.92
blend.iterations=18
bpy.ops.object.modifier_apply(modifier=blend.name)
smooth(belly)
for vertex in belly.data.vertices:
    vertex.co.z=max(vertex.co.z,.337-belly.location.z)
belly.data.update()
uv=belly.data.uv_layers.new(name='绒布纹理')
for poly in belly.data.polygons:
    axis=max(range(3),key=lambda i:abs(poly.normal[i]))
    for li in poly.loop_indices:
        co=belly.data.vertices[belly.data.loops[li].vertex_index].co
        uv.data[li].uv=((co.y if axis==0 else co.x)*3,(co.y if axis==2 else co.z)*3)
belly.data.calc_loop_triangles()
triangles=list(belly.data.loop_triangles)
chosen=random.choices(triangles,weights=[t.area for t in triangles],k=12200)
fibres=[];faces=[]
for triangle in chosen:
    a,b,c=[belly.data.vertices[i].co for i in triangle.vertices]
    u=math.sqrt(random.random());v=random.random()
    root=a*(1-u)+b*(u*(1-v))+c*(u*v)
    if root.z+belly.location.z<.347:
        continue
    normal=triangle.normal
    gravity=Vector((.14,.03,-1))
    sweep=gravity-normal*gravity.dot(normal)
    if sweep.length_squared<.002:
        sweep=Vector((0,1,0))
    sweep.normalize()
    side=normal.cross(sweep).normalized()
    length=random.uniform(.006,.012)
    last=len(fibres)
    fibres.extend((root-side*length*.09,root+side*length*.09,root+(normal*.65+sweep*.78)*length))
    faces.append((last,last+1,last+2))
pile=mesh('肚皮与脚尖的短绒',fibres,faces,filaments[2])
pile.location=belly.location
tor=(X,.307,1.065);tr=(.533,.314,.51);tp=2.79
body=blob('西装前襟、白衬衣与红领带',tor,tr,tp,suit_photo)
photo_uv(body,lambda v:ref_world(v.x,v.z+1.39),True)
# Give the photographed tie and lapel a little relief on the torso itself.
for v in body.data.vertices:
    if v.co.y>=-.1:continue
    x,z=v.co.x,1.39+v.co.z
    if .99<z<1.57 and abs(x)<.083:
        v.co.y-=.012*max(0,1-(x/.083)**2)
body.data.update()
body.scale.z=.78
body.rotation_euler.x=math.radians(6)
for sign in (-1,1):
    shoulder=Vector((X+sign*.386,.239,1.306))
    elbow=Vector((X+sign*.507,.035,1.012))
    cuff=Vector((X+sign*.291,-.399,1.145))
    approach=elbow.lerp(shoulder,.38)
    leave=elbow.lerp(cuff,.32)
    rings=23;sides=32;verts=[];faces=[]
    for j in range(rings):
        t=j/(rings-1)
        if t<.32:
            center=shoulder.lerp(approach,t/.32)
            along=(approach-shoulder).normalized()
        elif t<.64:
            u=(t-.32)/.32
            center=approach*(1-u)**2+elbow*(2*u*(1-u))+leave*u*u
            along=((elbow-approach)*(1-u)+(leave-elbow)*u).normalized()
        else:
            center=leave.lerp(cuff,(t-.64)/.36)
            along=(cuff-leave).normalized()
        side=along.cross(Vector((0,1,0))).normalized()
        across=along.cross(side).normalized()
        radius=(.172-.062*t)*(1+.027*math.cos(t*math.pi*7))
        radius*=.12+.88*math.sin(min(1,t/.20)*math.pi*.5)
        for k in range(sides):
            a=math.tau*k/sides
            verts.append(center+radius*(math.cos(a)*side+math.sin(a)*across))
            if j<rings-1:
                i=j*sides+k;n=j*sides+(k+1)%sides
                faces.append((i,n,n+sides,i+sides))
    faces.extend([tuple(range(sides-1,-1,-1)),tuple(range((rings-1)*sides,rings*sides))])
    sleeve=smooth(mesh('一体式西装袖',verts,faces,suit))
    uv=sleeve.data.uv_layers.new()
    for poly in sleeve.data.polygons:
        for li in poly.loop_indices:
            i=sleeve.data.loops[li].vertex_index
            uv.data[li].uv=((i%sides)/sides,(i//sides)/(rings-1))
    seam=[verts[(rings-2)*sides+k] for k in range(sides)]
    line('袖口走线',seam,.0023,stitch,True)
    palm=(X+sign*.242,-.512,1.176)
    palm_size=(.116,.158,.084)
    paw=blob('奶油绒手',palm,palm_size,2.23,fur)
    paw.rotation_euler=(.10,0,-sign*.19)
    pile=nap('手背细绒',palm,palm_size,2.23,2100,.011)
    pile.rotation_euler=paw.rotation_euler
head=(X,.12,2.175);hr=(.608,.437,.532);hp=2.57
fc=(X,-.222,2.207);fr=(.449,.168,.322);fp=2.77
def covered_by_face(v):
    co=(v.x*(1-.115*v.z/hr[2]),v.y+head[1]-fc[1],v.z+head[2]-fc[2])
    return sum(abs(t/r)**fp for t,r in zip(co,fr))<.94
hood=blob('奶油色短绒头套',head,hr,hp,fur)
for loop_uv in hood.data.uv_layers.active.data:
    loop_uv.uv=(loop_uv.uv.x*8,loop_uv.uv.y*6)
hairs=nap('顶部与脸周的绒尖',head,hr,hp,56000,.014,covered_by_face)
for obj in (hood,hairs):
    coords=np.empty(len(obj.data.vertices)*3,dtype=np.float32)
    obj.data.vertices.foreach_get('co',coords)
    pts=coords.reshape((-1,3))
    pts[:,0]*=1-.115*pts[:,2]/hr[2]
    obj.data.vertices.foreach_set('co',coords)
    obj.data.update()
mask=blob('脸 · 按原图投射五官',fc,fr,fp,face_photo)
def face_map(v):
    return (800+v.x/fr[0]*268,407-v.z/fr[2]*192)
photo_uv(mask,face_map)
# Displace only the eye surfaces; the catchlights, spacing, smile and blush
# are sampled intact from the original art instead of redrawing the face.
for v in mask.data.vertices:
    if v.co.y>=0:continue
    px,py=face_map(v.co)
    r=min(((px-x)/25)**2+((py-416)/29)**2 for x in (662,937))
    if r<1:v.co.y-=.016*(1-r)**1.4
mask.data.update()
head_pivot=bpy.data.objects.new('头部 · 颈肩处整体调节',None)
group.objects.link(head_pivot)
head_pivot.location=(X,.105,1.655)
head_pivot.empty_display_type='PLAIN_AXES'
head_pivot.empty_display_size=.12
for part in (hood,hairs,mask):
    part.parent=head_pivot
    part.location-=head_pivot.location
head_pivot.scale=(.85,.85,.85)
head_pivot.location.y+=.056
head_pivot.location.z-=.36

section('06 资料架与手边物件')
sx=1.82;sy=1.49
for x in (sx-.60,sx+.60):
    cube('矮柜侧板',(x,sy,.556),(.078,.58,1.00),oak,.025)
for z in (.13,.591,1.065):
    cube('矮柜搁板',(sx,sy,z),(1.32,.65,.079),edge,.03)
cube('柜背衬板',(sx,sy+.26,.601),(1.23,.04,.91),wains,.012)
cube('中央分格',(sx+.13,sy,.59),(.057,.58,.89),oak,.013)
for i,(w,h,m) in enumerate([(.096,.356,navy),(.114,.330,rust),(.082,.389,teal),(.138,.34,ochre)]):
    x=sx-.47+i*.113
    cube('资料册',(x,sy-.035,.628+h/2),(w,.376,h),m,.012)
    cube('档案脊标',(x,sy-.23,.78),(w*.63,.008,.069),paper,.004)
for i in range(2):
    cube('带布面的收纳盒',(sx+.374,sy,.292+i*.46),(.392,.437,.241),[teal,rug][i],.03)
    cube('收纳盒皮拉手',(sx+.374,sy-.227,.31+i*.46),(.107,.025,.030),walnut,.010)
book(sx-.25,sy,1.106,.60,.37,.085,navy,.055)
book(sx-.26,sy+.015,1.191,.50,.32,.063,rust,-.077)
plant(sx+.37,sy+.03,1.108,1.13)
# Gooseneck task lamp, with a glazed enamel shade and no emissive halo.
lx,ly=1.10,-.27
lathe('灯座',(lx,ly,.99),[(.001,0),(.144,0),(.150,.018),(.131,.058),(.073,.077),(.001,.077)],wains)
stem=[(lx,ly,1.052),(lx,ly,1.49),(lx+.015,ly,1.555),(lx+.06,ly,1.605),(lx+.145,ly,1.631),(lx+.213,ly-.01,1.616)]
line('铜灯臂',stem,.018,gold)
shade=lathe('搪瓷灯罩',(lx+.225,ly-.012,1.467),[(.166,0),(.17,.011),(.142,.071),(.082,.143),(.047,.166),(.006,.166)],wains)
shade.rotation_euler.y=-.29
joint=(lx+.225-.166*math.sin(.29),ly-.012,1.467+.166*math.cos(.29))
rod('灯头转接件',stem[-1],joint,.019,gold)
oval('灯罩铜铰',joint,(.035,.028,.029),gold)
lathe('灯罩内胆',(lx+.225,ly-.012,1.469),[(.001,.02),(.149,.018),(.162,.009)],pottery).rotation_euler.y=-.29
# A small wall clock quietly balances the off-centre print.
def wall_disk(n,x,y,z,r,depth,m):
    return rod(n,(x,y+depth/2,z),(x,y-depth/2,z),r,m)
wall_disk('壁钟木壳',1.74,1.86,2.24,.307,.08,walnut)
wall_disk('壁钟面',1.74,1.808,2.24,.275,.025,paper)
for i in range(12):
    a=i*math.tau/12
    line('小时刻度',[(1.74+r*math.sin(a),1.789,2.24+r*math.cos(a)) for r in (.229,.248)],.006,sepia)
for a,r in ((-.97,.125),(1.17,.192)):
    line('时针分针',[(1.74,1.782,2.24),(1.74+r*math.sin(a),1.782,2.24+r*math.cos(a))],.010,sepia)
wall_disk('黄铜轴帽',1.74,1.771,2.24,.021,.015,gold)


section('07 摄影 · 相机与灯光')
def aim(o,target):
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()


def camera(name,loc,target,scale):
    d=bpy.data.cameras.new(name);o=bpy.data.objects.new(name,d);group.objects.link(o)
    o.location=loc;aim(o,target);d.type='ORTHO';d.ortho_scale=scale
    return o


wide=camera('全景 · 窗边办公室',(5.9,-10.2,6.0),(0,.16,1.29),8.22)
detail=camera('近景 · Muse 的工位',(1.65,-8.28,3.32),(.10,.02,1.31),3.90)
seated=camera('角色与座椅',(3.75,-3.87,2.13),(.26,.28,1.125),2.91)
def softbox(name,loc,target,power,size,color):
    d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;d.color=color
    o=bpy.data.objects.new(name,d);group.objects.link(o);o.location=loc;aim(o,target)
softbox('窗外大柔光',(-3.2,-3.8,6.7),(0,.1,.8),510,5.0,(1,.90,.77))
softbox('摄影棚顶面',(.7,1,7.2),(0,0,0),390,4.0,(1,.94,.83))
softbox('冷色补光',(4.6,-3.1,3.8),(0,0,1.3),240,4.5,(.78,.87,1))
softbox('绒边分离光',(-.6,1.5,3.4),(.3,.00,1.5),45,1.55,(1,.88,.70))
bg=material('摄影台面','DFD7C8',.9)
ground=cube('摄影台面（仅渲染）',(0,0,-.395),(200,200,.09),bg,0)
scene.camera=wide
scene.render.resolution_x=1500;scene.render.resolution_y=1120
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.overlay.show_overlays=False
        area.spaces.active.shading.color_type='MATERIAL'
bpy.context.view_layer.objects.active=None
bpy.ops.object.select_all(action='DESELECT')
bpy.context.preferences.filepaths.save_version=0
for collection in (chair_collection,character_collection):
    for obj in collection.objects:
        obj['seatedStudy']=True
if not PREVIEW:
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'window-office.blend'))
    for collection in list(scene.collection.children)[:-1]:
        for o in collection.objects:o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT/'window-office.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_cameras=False,export_lights=False,export_animations=False,export_extras=True)
    # glTF sheen colour carries the weight as well as the tint.
    glb=OUT/'window-office.glb'
    raw=glb.read_bytes();json_end=20+struct.unpack_from('<I',raw,12)[0]
    model=json.loads(raw[20:json_end])
    for mat in model['materials']:
        sheen=mat.get('extensions',{}).get('KHR_materials_sheen')
        if sheen:
            bs=bpy.data.materials[mat['name']].node_tree.nodes['Principled BSDF']
            weight=bs.inputs['Sheen Weight'].default_value
            sheen['sheenColorFactor']=[weight*t for t in bs.inputs['Sheen Tint'].default_value[:3]]
    chunk=json.dumps(model,separators=(',',':'),ensure_ascii=False).encode()
    chunk+=b' '*(-len(chunk)%4)
    binary=raw[json_end:]
    glb.write_bytes(raw[:8]+struct.pack('<I',20+len(chunk)+len(binary))+struct.pack('<I',len(chunk))+b'JSON'+chunk+binary)
    bpy.ops.object.select_all(action='DESELECT')
room_collections=[c for c in scene.collection.children if c not in (chair_collection,character_collection,group)]
for cam,name,w,h in [(wide,'room',1500,1120),(detail,'desk',1500,1080),(seated,'seated',1320,1100)]:
    for collection in room_collections:
        collection.hide_render=(cam==seated)
    ground.location.z=.047 if cam==seated else -.395
    scene.camera=cam;scene.render.resolution_x=w;scene.render.resolution_y=h
    scene.render.resolution_percentage=52 if PREVIEW else 100
    scene.render.filepath=str((Path(tempfile.gettempdir()) if PREVIEW else OUT)/(('muse-study-' if PREVIEW else '')+name+'.png'))
    bpy.ops.render.render(write_still=True)
