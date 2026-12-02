"""Build the neutral, skinned Muse chief from the project's front portrait.

Modelling coordinates below are (portrait x, depth, portrait row), in pixels.
The conversion to Blender units is shared by geometry, grooming and bones.
"""
import math
import os
from pathlib import Path
import struct
import tempfile
import sys
import zlib

import bpy
from mathutils import Quaternion, Vector
import numpy as np


sys.path.insert(0, str(Path(__file__).resolve().parent))
from muse_pattern import (U, SOLE, world, portrait_points, lin, tile, textile, ease,
                          sample_img, section_value, profile, body_front)

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'studies' / 'muse-chief'
DRAFT = os.environ.get('MUSE_DRAFT') == '1'
OUT.mkdir(parents=True, exist_ok=True)
temporary = tempfile.TemporaryDirectory(prefix='muse-standing-')
TMP = Path(temporary.name)
rng = np.random.default_rng(7451)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
character = bpy.data.collections.new('Muse 指挥 · 站姿母模')
studio = bpy.data.collections.new('摄影棚')
scene.collection.children.link(character)
scene.collection.children.link(studio)
pieces = {}


def save_texture(name, data):
    data = np.rint(np.clip(data, 0, 255)).astype(np.uint8)
    h, w, _ = data.shape
    def chunk(key, value):
        return struct.pack('>I',len(value))+key+value+struct.pack('>I',zlib.crc32(key+value))
    rows = b''.join(b'\0'+row.tobytes() for row in data)
    file = TMP/(name+'.png')
    file.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+
                     chunk(b'IDAT',zlib.compress(rows,5))+chunk(b'IEND',b''))
    image = bpy.data.images.load(str(file))
    image.pack()
    return image


ref = bpy.data.images.load(str(ROOT/'muse指挥.webp'))
ref.name = '造型依据 · Muse 指挥正面'
ref.pack()
ref.use_fake_user = True
pixels = np.empty(ref.size[0]*ref.size[1]*4, dtype=np.float32)
ref.pixels.foreach_get(pixels)
# Blender exposes byte-backed WebP pixels in their encoded sRGB space.
photo = 255*pixels.reshape(ref.size[1],ref.size[0],4)[::-1,:,:3]
del pixels


def material(name, code, rough, image=None, metal=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*lin(code),1)
    m.use_nodes = True
    shader = m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = m.diffuse_color
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Metallic'].default_value = metal
    if image:
        node=m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image=image
        m.node_tree.links.new(node.outputs['Color'],shader.inputs['Base Color'])
    return m


pile_sample=textile(photo[137:204,673:917],(231,214,182))
fur=material('短绒底布','E9D9B8',.88,save_texture('短绒底布',pile_sample))
filament=[material('奶油色绒丝 '+str(i),c,.90) for i,c in enumerate(('ECDDBC','E0CEAA','E7D6B4'))]
for strand in filament:
    strand.use_backface_culling=True
    strand.node_tree.nodes['Principled BSDF'].inputs['Sheen Weight'].default_value=.22
cloth_sample=textile(photo[1000:1107,1053:1140],(37,48,77))
cloth=material('藏蓝精纺','25304D',.79,save_texture('西装织纹',cloth_sample))
ivory=material('白棉衬衣','E9E5DD',.82)
thread=material('藏蓝缝线','35435F',.85)
gold=material('徽章金属','D3A851',.33,metal=.79)
silk=material('领带暗红衬面','862F31',.73)
eye=material('黑色树脂眼睛','161613',.18)
lip=material('微笑绣线','302B24',.64)


def make_mesh(name, points, faces, mat, region):
    data=bpy.data.meshes.new(name)
    data.from_pydata(points,[],faces)
    data.update()
    obj=bpy.data.objects.new(name,data)
    character.objects.link(obj)
    data.materials.append(mat)
    data.polygons.foreach_set('use_smooth',np.ones(len(data.polygons),dtype=bool))
    pieces[obj]=region
    return obj


def grid_mesh(name, grid, mat, region, closed=True):
    rows, cols, _=grid.shape
    faces=[]
    uv=[]
    segments=cols if closed else cols-1
    for j in range(rows-1):
        for i in range(segments):
            k=(i+1)%cols
            faces.append((j*cols+i,(j+1)*cols+i,(j+1)*cols+k,j*cols+k))
            uv.extend(((i/segments,1-j/(rows-1)),(i/segments,1-(j+1)/(rows-1)),
                       ((i+1)/segments,1-(j+1)/(rows-1)),((i+1)/segments,1-j/(rows-1))))
    obj=make_mesh(name,world(grid.reshape(-1,3)),faces,mat,region)
    obj.data.uv_layers.new(name='展平纹理').data.foreach_set('uv',np.asarray(uv,dtype=np.float32).ravel())
    return obj


def atlas_material(name, grid, mode, closed=True, source=None):
    # Unwrap the photographed front onto the volume. The side gradually picks
    # up a seamless material swatch, and the back is entirely reconstructed.
    width,height=(1024,768) if mode in ('hood','coat') else (768,512)
    rows,cols,_=grid.shape
    u=np.arange(width)/width
    v=np.linspace(0,rows-1.00001,height)[:,None]
    i=u*(cols if closed else cols-1)
    left=i.astype(int); right=(left+1)%cols
    frac=(i-left)[None,:,None]
    j=v.astype(int); t=(v-j)[...,None]
    a=grid[j,left]*(1-frac)+grid[j,right]*frac
    b=grid[j+1,left]*(1-frac)+grid[j+1,right]*frac
    p=a*(1-t)+b*t
    x,_,y=np.moveaxis(p,2,0)
    color=sample_img(photo if source is None else source,x,y)
    h,w=(pile_sample if mode in ('hood','hand') else cloth_sample).shape[:2]
    swatch=pile_sample if mode in ('hood','hand') else cloth_sample
    iy,ix=np.indices((height,width))
    phase_x=math.tau*ix/width
    phase_y=math.tau*iy/height
    sx=(ix*2+14*np.sin(phase_x+2*phase_y)+7*np.sin(4*phase_y))%w
    sy=(iy*2+11*np.sin(3*phase_x-phase_y)+5*np.sin(5*phase_x))%h
    base=sample_img(swatch,sx,sy)
    if mode=='face':
        result=color
    else:
        across=(grid[j,right]-grid[j,left])*(1-t)+(grid[j+1,right]-grid[j+1,left])*t
        normal=np.cross(b-a,across)
        facing=normal[:,:,1]/np.maximum(np.linalg.norm(normal,axis=2),1e-8)
        front=ease((facing-.22)/.59)
        if mode in ('hood','hand'):
            valid=ease((color[:,:,0]-color[:,:,2]-9)/16)*ease((color[:,:,0]-125)/55)
        else:
            valid=ease((color[:,:,2]-color[:,:,0]-3)/9)*ease((155-color.mean(axis=2))/50)
            if mode=='coat':
                under_lapel=ease((356-.71*(y-680)-abs(x-800))/10)*ease((1040-y)/20)
                under_pin=ease((1.4-((x-1018)/38)**2-((y-806)/37)**2)/.35)
                valid*=1-np.maximum(under_lapel,under_pin)
        alpha=(front*valid)[...,None]
        result=base*(1-alpha)+color*alpha
    return material(name,'E8D7B6' if mode in ('face','hood','hand') else '25304D',
                    .64 if mode=='face' else .85,save_texture(name,result))


def loft_grid(profile, rings=56, segments=96, power=.83):
    # Each section gives image row, horizontal centre, half width, depth
    # centre and half thickness. Pixel coordinates preserve the front outline.
    p=np.array(profile,dtype=float)
    ys=np.linspace(p[0,0],p[-1,0],rings)
    x,rx,cy,ry=[section_value(ys,p,k)[:,None] for k in range(1,5)]
    a=np.arange(segments)*math.tau/segments
    sn=np.sign(np.sin(a))*abs(np.sin(a))**power
    cs=np.sign(np.cos(a))*abs(np.cos(a))**power
    return np.stack((x+rx*sn,cy-ry*cs,np.broadcast_to(ys[:,None],(rings,segments))),axis=2)


def cap(obj, grid):
    # The tiny pole rings are closed before volumetric joining.
    import bmesh
    bm=bmesh.new(); bm.from_mesh(obj.data); bm.verts.ensure_lookup_table()
    n=grid.shape[1]
    bm.faces.new([bm.verts[i] for i in range(n)])
    start=(grid.shape[0]-1)*n
    bm.faces.new([bm.verts[start+i] for i in reversed(range(n))])
    bm.to_mesh(obj.data); bm.free()


# Trace both the pink face opening and the outer plush outline. Equal polar
# angles connect the nested outlines so the hood and face share a real rim.
angles=np.arange(128)*math.tau/128
def contour(right_half):
    half=np.asarray(right_half,float)
    full=np.concatenate((half,np.column_stack((1600-half[-2:0:-1,0],half[-2:0:-1,1]))))
    dx=full[:,0]-800; dy=full[:,1]-408
    theta=np.arctan2(dy,dx)
    radius=np.interp(angles,theta,np.hypot(dx,dy),period=math.tau)
    # Smooth the sampled polyline without displacing the key proportions.
    for _ in range(2):radius=(np.roll(radius,1)+6*radius+np.roll(radius,-1))/8
    return np.stack((800+radius*np.cos(angles),408+radius*np.sin(angles)),axis=1)


outer=contour([(800,94),(895,104),(972,126),(1030,159),(1074,202),(1104,244),
               (1131,300),(1149,361),(1161,427),(1167,489),(1168,555),(1167,608),
               (1145,621),(1083,650),(990,680),(916,703),(845,717),(800,727)])
opening=contour([(800,215),(870,219),(933,230),(983,252),(1018,281),(1042,324),
                 (1059,366),(1068,419),(1067,478),(1058,522),(1041,553),(1015,574),
                 (969,589),(897,600),(844,604),(800,605)])
def skin_depth(x,y):
    cheek=np.exp(-((abs(x-800)-147)/88)**2-((y-475)/73)**2)
    return -352+102*((x-800)/268)**2+65*((y-403)/200)**2-19*cheek


face_grid=[]
for t in np.linspace(.0001,1,55):
    x=800+(opening[:,0]-800)*t; y=408+(opening[:,1]-408)*t
    face_grid.append(np.stack((x,skin_depth(x,y),y),axis=1))
face_grid=np.array(face_grid)[:,::-1]
# Restore uninterrupted skin under the separately modelled eyes and mouth.
clean=photo.copy()
for cx,cy,rx,ry in [(663,415,33,35),(938,415,33,35),(803,477,49,17)]:
    yy,xx=np.mgrid[cy-ry-8:cy+ry+9,cx-rx-8:cx+rx+9]
    radius=np.sqrt(((xx-cx)/rx)**2+((yy-cy)/ry)**2)
    weight=(1-ease((radius-.85)/.32))[...,None]
    upper=sample_img(photo,xx,np.full_like(yy,cy-ry-8))
    lower=sample_img(photo,xx,np.full_like(yy,cy+ry+8))
    mix=np.clip((yy-cy+ry+8)/(2*ry+16),0,1)[...,None]
    clean[yy,xx]=clean[yy,xx]*(1-weight)+(upper*(1-mix)+lower*mix)*weight
face_obj=grid_mesh('面部 · 淡腮红',face_grid,atlas_material('面部肤色',face_grid,'face',source=clean),'head')
hood_grid=[]
rim_depth=skin_depth(opening[:,0],opening[:,1])+1.5
chin=-253*ease((outer[:,1]-593)/132)
for theta in np.linspace(0,math.pi/2,43):
    t=math.sin(theta)
    outline=opening+(outer-opening)*t
    depth=rim_depth*np.cos(theta)+chin*(1-np.cos(theta))-12*np.sin(4*theta)*np.exp(-2.4*theta)
    hood_grid.append(np.stack((outline[:,0],depth,outline[:,1]),axis=1))
rear_center=np.array((800.,389.))
edge=outer-rear_center
ellipse=edge/np.sqrt((edge[:,0]/368)**2+(edge[:,1]/315)**2)[:,None]
for theta in np.linspace(.03,math.pi/2-.0001,46):
    radius=math.cos(theta)
    section=ellipse+(edge-ellipse)*ease((radius-.35)/.65)
    x,y=(rear_center+radius*section).T
    # Carry the anterior tuck only under the jaw. Its portrait angle must
    # not propagate towards the pole and crease the back of the skull.
    nape=ease((y-430)/263)
    depth=(261-30*nape)*math.sin(theta)-253*ease((y-593)/132)
    hood_grid.append(np.stack((x,depth,y),axis=1))
hood_grid=np.array(hood_grid)[:,::-1]
hood=grid_mesh('奶油短绒头套',hood_grid,atlas_material('头套绒面',hood_grid,'hood'),'head')
neck_grid=loft_grid([(601,800,264,-6,177),(625,800,288,-9,190),(665,800,268,-15,202),
                     (704,800,219,-19,211),(739,800,153,-17,205),(773,800,91,0,150),
                     (789,800,4,0,4)],33,80)
neck=grid_mesh('领口内的连续绒颈',neck_grid,fur,'neck')
cap(neck,neck_grid)


def ellipsoid(name,center,radii,mat,region):
    a=np.arange(40)*math.tau/40
    g=[]
    for phi in np.linspace(.0001,math.pi-.0001,25):
        g.append(np.stack((center[0]+radii[0]*math.sin(phi)*np.sin(a),
                           center[1]-radii[1]*math.sin(phi)*np.cos(a),
                           np.full_like(a,center[2]-radii[2]*math.cos(phi))),axis=1))
    return grid_mesh(name,np.array(g),mat,region)


for x in (663,938):
    obj=ellipsoid('圆润黑眼睛',(x,skin_depth(x,415)+2,415),(27,17,29),eye,'head')
    # Seat the eye on the local tangent of the cheek so the far eye wraps away.
    tilt=(skin_depth(x+1,415)-skin_depth(x-1,415))/2
    for vertex in obj.data.vertices:
        vertex.co.y+=tilt*(vertex.co.x-(x-800)/U)


def tube(name,points,radii,mat,region):
    pts=world(points)
    tangent=np.gradient(pts,axis=0)
    tangent/=np.linalg.norm(tangent,axis=1)[:,None]
    side=np.cross(tangent,np.array([0.,1.,0.]))
    side/=np.maximum(np.linalg.norm(side,axis=1)[:,None],1e-8)
    other=np.cross(tangent,side)
    a=np.arange(10)*math.tau/10
    grid=pts[:,None,:]+np.asarray(radii).reshape(-1,1,1)/U*(np.cos(a)[None,:,None]*side[:,None,:]+np.sin(a)[None,:,None]*other[:,None,:])
    return grid_mesh(name,portrait_points(grid),mat,region)


t=np.linspace(0,1,35)
x=762+82*t; y=466+17*np.sin(t*math.pi)**.85
tube('微笑弧线',np.stack((x,skin_depth(x,y)-2,y),axis=1),1.0+3.45*np.sin(math.pi*t)**.48,lip,'head')


# A genuinely open jacket with rounded front hems and outward-folding lapels.
coat_grid=[]
for y0 in np.linspace(610,1205,75):
    w,cy,d=[section_value(y0,profile,k) for k in (2,3,4)]
    gap=np.interp(y0,[610,650,710,770,840,920,1000,1060,1130,1183,1205],
                      [355,269,201,159,121,81,55,51,55,69,95])
    amin=math.asin(min(.997,gap/w))
    a=np.linspace(amin,math.tau-amin,129)
    sn=np.sin(a)
    cs=np.cos(a)
    x=800+w*sn; depth=cy-d*cs
    hem=ease((y0-1100)/105)
    ys=y0+hem*(16*np.maximum(cs,0)-16*(abs(sn)**5))
    coat_grid.append(np.stack((x,depth,ys),axis=1))
coat_grid=np.array(coat_grid)
# Turn the upper fabric inward across the shoulders to meet the neck.
shoulder=[]
for fraction in np.linspace(.56,.98,12):
    row=coat_grid[0].copy()
    row[:,0]=800+fraction*(row[:,0]-800)
    row[:,1]*=fraction
    row[:,2]-=23*(1-fraction)
    shoulder.append(row)
coat_grid=np.concatenate((shoulder,coat_grid))
coat=grid_mesh('敞襟西装 · 后中缝与下摆',coat_grid,atlas_material('藏蓝西装面料',coat_grid,'coat',False),'torso',False)
thick=coat.modifiers.new('衣料厚度','SOLIDIFY');thick.thickness=.006
coat.data.materials.append(cloth);thick.material_offset=1;thick.material_offset_rim=1


def patch(name,outline,mat,region,depth_fn,source_projection=False,lining=None,thickness=.003):
    # Dense, softly rounded sheet fitted to the curved chest, with a real edge.
    bound=np.array(outline,float)
    boundary=[]
    for i in range(len(bound)):
        a,b=bound[i],bound[(i+1)%len(bound)]
        for t in np.linspace(0,1,max(3,math.ceil(np.linalg.norm(b-a)/10)),endpoint=False):
            boundary.append(a*(1-t)+b*t)
    boundary=np.asarray(boundary)
    if np.sum(boundary[:,0]*np.roll(boundary[:,1],-1)-boundary[:,1]*np.roll(boundary[:,0],-1))>0:
        boundary=boundary[::-1]
    center=bound.mean(axis=0)
    grid=[]
    for t in np.linspace(.001,1,20):
        xy=center+(boundary-center)*t
        grid.append(np.stack((xy[:,0],depth_fn(xy[:,0],xy[:,1],t),xy[:,1]),axis=1))
    grid=np.array(grid)
    obj=grid_mesh(name,grid,mat,region)
    if source_projection:
        uv=obj.data.uv_layers.active.data
        ids=np.empty(len(obj.data.loops),np.int32);obj.data.loops.foreach_get('vertex_index',ids)
        flat=grid.reshape(-1,3)[ids]
        uv.foreach_set('uv',np.stack((flat[:,0]/1600,1-flat[:,2]/1600),axis=1).astype(np.float32).ravel())
    solid=obj.modifiers.new('翻边厚度','SOLIDIFY');solid.thickness=thickness
    if lining:
        obj.data.materials.append(lining);solid.material_offset=1;solid.material_offset_rim=1
    return obj


reference_weave=material('正面剪裁细节','FCF5E5',.79,ref)
shirt=patch('衬衣前胸',[(505,649),(650,688),(800,720),(950,688),(1095,649),(998,950),(860,1092),(744,1092),(602,950)],
            ivory,'torso',lambda x,y,t:body_front(x,y)+10)
for sign in (-1,1):
    def mirror(points):return [(800+sign*(x-800),y) for x,y in points]
    patch('驳领与领缺',mirror([(1170,619),(1194,669),(1100,755),(1041,746),(1081,801),(1004,881),
                          (905,958),(854,1023),(894,909),(951,805),(1010,707)]),
          reference_weave,'torso',lambda x,y,t:body_front(x,y)-4-14*(1-t*t),True,cloth,.005)
    patch('白衬衣翻领',mirror([(1071,663),(1005,686),(952,756),(883,806),(855,797),(819,724),(915,704)]),
          reference_weave,'torso',lambda x,y,t:body_front(x,y)-7-12*(1-t*t),True,ivory,.004)
patch('领带 · 长舌',[(779,798),(824,798),(839,881),(856,1028),(849,1082),(801,1128),(752,1082),(747,1027),(759,900)],
      reference_weave,'torso',lambda x,y,t:body_front(x,y)+2-8*(1-t*t)+13*ease((y-1060)/68),True,silk,.004)
patch('领带 · 紧结',[(752,735),(778,728),(824,729),(850,740),(838,778),(826,802),(775,805),(758,768)],
      reference_weave,'torso',lambda x,y,t:body_front(x,y)-3-19*(1-t*t),True,silk,.013)
# A single pressed disc follows the slope of the lapel, including its metal rim.
badge_x,badge_y=1018,806
angles_badge=-np.arange(64)*math.tau/64
badge_grid=[]
for radius,offset in [(.001,21),(.42,21.5),(.82,21),(.88,21.3),(.91,22.4),(.97,20.4),(1,17),(1,12)]:
    x=badge_x+27*radius*np.cos(angles_badge)
    y=badge_y+28*radius*np.sin(angles_badge)
    badge_grid.append(np.stack((x,body_front(x,y)-offset,y),axis=1))
badge_grid=np.asarray(badge_grid)
badge=grid_mesh('包金圆章 · 压纹与卷边',badge_grid,reference_weave,'torso')
badge.data.materials.append(gold)
for poly in badge.data.polygons:
    poly.material_index=int(poly.index>=3*len(angles_badge))
    for loop_id in poly.loop_indices:
        vx,_,vy=badge_grid.reshape(-1,3)[badge.data.loops[loop_id].vertex_index]
        badge.data.uv_layers.active.data[loop_id].uv=(vx/1600,1-vy/1600)


def arm_piece(sign):
    tag='L' if sign==1 else 'R'
    stops=np.array([(681,1149,19,29),(698,1159,56,64),(736,1174,75,89),
                    (800,1199,83,102),(890,1237,88,104),(975,1270,97,103),
                    (1068,1292,100,101),(1099,1300,101,98)],float)
    grid=[]; a=np.arange(96)*math.tau/96
    for row in np.linspace(681,1099,54):
        xc,rx,rd=[section_value(row,stops,i) for i in (1,2,3)]
        across=rx*np.sin(a)
        axis_depth=np.interp(row,[681,800,903,1010,1099],[-6,14,12,-18,-52])
        grid.append(np.stack((800+sign*(xc-800+.931*across),axis_depth-1.10*rd*np.cos(a),
                              row-.374*across),axis=1))
    grid=np.array(grid)
    if sign<0:grid=grid[:,::-1]
    sleeve=grid_mesh('西装袖.'+tag,grid,atlas_material('袖料.'+tag,grid,'sleeve'),'arm.'+tag)
    cap(sleeve,grid)
    center=grid[-1].mean(axis=0)
    hem=(grid[-1]-center)*1.004+center;hem[:,2]-=5
    seam=np.vstack((hem,hem[:1]))
    tube('袖口缝线.'+tag,seam,np.full(len(seam),.82),thread,'arm.'+tag)
    hand_grid=loft_grid([(1050,1292,47,-44,60),(1082,1297,76,-50,89),(1127,1304,89,-57,99),
                         (1173,1306,90,-65,102),(1218,1309,79,-76,94),(1250,1310,61,-82,77),
                         (1270,1310,39,-84,50),(1281,1310,3,-85,5)],40,72)
    hand_grid[:,:,0]=800+sign*(hand_grid[:,:,0]-800)
    if sign<0:hand_grid=hand_grid[:,::-1]
    hand=grid_mesh('绒手.'+tag,hand_grid,atlas_material('手部绒面.'+tag,hand_grid,'hand'),'hand.'+tag)
    cap(hand,hand_grid)
    return hand


hands=[arm_piece(sign) for sign in (1,-1)]


def body_loft(name,profile,region,power=.83):
    grid=loft_grid(profile,66,96,power)
    obj=grid_mesh(name,grid,fur,region)
    cap(obj,grid)
    return obj


belly=body_loft('圆肚连短腿 · 整体绒壳',[(901,800,305,-1,258),(1070,800,355,-6,287),
                 (1176,800,380,-7,287),(1207,800,388,-8,295),(1245,800,377,-13,289),
                 (1295,800,350,-13,260),(1322,800,322,-9,219),(1341,800,260,-4,163),
                 (1355,800,126,-1,83),(1360,800,2,-1,3)],'lower',power=1)
forms=[belly]
# Half widths trace the standing portrait. The calf tapers continuously. A
# few extra millimetres of depth near the floor carry the compressed stuffing.
leg_profile=[(1258,972,158,12,168),(1300,978,177,9,183),(1325,980,163,5,177),
             (1340,980,156,1,167),(1363,980,146,-2,157),(1381,980,139,-4,150),
             (1402,980,134,-5,145),(1423,980,131,-6,142),(1445,980,128,-8,140),
             (1463,980,126,-10,142),(1478,980,123,-14,147),(1490,982,117,-16,146),
             (1498,983,110,-15,139),(1504,984,102,-14,130),(1509,985,92,-12,117),
             (1511,985,86,-12,109)]
for sign in (-1,1):
    sections=[(row,800+sign*(x-800),rx,depth,ry) for row,x,rx,depth,ry in leg_profile]
    forms.append(body_loft('绒脚坯',sections,'lower',power=.90))
bpy.ops.object.select_all(action='DESELECT')
for obj in forms:obj.select_set(True)
for obj in forms[1:]:del pieces[obj]
bpy.context.view_layer.objects.active=belly
bpy.ops.object.join()
belly.data.remesh_voxel_size=.010
bpy.ops.object.voxel_remesh()
soft=belly.modifiers.new('布偶填充过渡','SMOOTH');soft.factor=.85;soft.iterations=29
bpy.ops.object.modifier_apply(modifier=soft.name)
for v in belly.data.vertices:v.co.z=max(0,v.co.z-.003)
belly.data.polygons.foreach_set('use_smooth',np.ones(len(belly.data.polygons),dtype=bool))
belly.data.update()
# Preserve the direction changes in the original belly, knees and toes. The
# short fibers keep their depth; this atlas supplies what lies between them.
patch_x,patch_y=363,1050
lower_photo=photo[patch_y:1528,patch_x:1238]
yy,xx=np.indices(lower_photo.shape[:2])
swatch=tile(photo[1230:1319,724:864])
swatch=np.clip(swatch-swatch.mean(axis=(0,1))+[216,198,165],0,255)
base=swatch[yy%swatch.shape[0],xx%swatch.shape[1]]
warm=ease((lower_photo[:,:,0]-lower_photo[:,:,2]-13)/15)
light=ease((lower_photo.mean(axis=2)-91)/51)
coverage=(warm*light)[...,None]
surface=base*(1-coverage)+(.83*lower_photo+.17*base)*coverage
belly.data.materials.clear()
front_photo=save_texture('腹部正面绒色',surface)
while belly.data.uv_layers:
    belly.data.uv_layers.remove(belly.data.uv_layers[0])
uv=belly.data.uv_layers.new(name='腹部足尖绒向')
for poly in belly.data.polygons:
    for li in poly.loop_indices:
        co=belly.data.vertices[belly.data.loops[li].vertex_index].co
        px=800+co.x*U
        row=SOLE-co.z*U
        # Keep the original transition in fur direction at the bottom of each
        # leg. Sample slightly inside its silhouette to avoid the white ground.
        paw=ease((row-1365)/90)
        side=1 if co.x>=0 else -1
        foot_tex_x=800+side*180+.95*(px-(800+side*180))
        u=((1-paw)*px+paw*foot_tex_x-patch_x)/surface.shape[1]
        v=1-(row-6*paw-patch_y)/surface.shape[0]
        uv.data[li].uv=(np.clip(u,.001,.999),np.clip(v,.001,.999))

# Bake a continuous all-around fabric atlas. Near a grazing angle the portrait
# would stretch sideways, so blend into a small box-projected weave instead.
front_uv=uv.name
body_uv=belly.data.uv_layers.new(name='全身绒面展开')
belly.data.uv_layers.active=body_uv
body_uv.active_render=True
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(61),island_margin=.014)
bpy.ops.object.mode_set(mode='OBJECT')
bake_mat=bpy.data.materials.new('绒面烘焙')
bake_mat.use_nodes=True
belly.data.materials.append(bake_mat)
tree=bake_mat.node_tree
node=tree.nodes.new
link=tree.links.new
uv_source=node('ShaderNodeUVMap');uv_source.uv_map=front_uv
front_color=node('ShaderNodeTexImage');front_color.image=front_photo
link(uv_source.outputs['UV'],front_color.inputs['Vector'])
side_photo=save_texture('足侧绒向样本',textile(photo[1230:1319,724:864],(212,193,159)))
side_color=node('ShaderNodeTexImage');side_color.image=side_photo
side_color.projection='BOX';side_color.projection_blend=.45
coords=node('ShaderNodeTexCoord')
scale=node('ShaderNodeVectorMath');scale.operation='SCALE';scale.inputs['Scale'].default_value=3.9
link(coords.outputs['Object'],scale.inputs[0]);link(scale.outputs[0],side_color.inputs['Vector'])
normal=node('ShaderNodeNewGeometry')
facing=node('ShaderNodeVectorMath');facing.operation='DOT_PRODUCT';facing.inputs[1].default_value=(0,-1,0)
link(normal.outputs['Normal'],facing.inputs[0])
fade=node('ShaderNodeMapRange');fade.interpolation_type='SMOOTHERSTEP'
fade.inputs['From Min'].default_value=.25;fade.inputs['From Max'].default_value=.82
link(facing.outputs['Value'],fade.inputs['Value'])
mix=node('ShaderNodeMixRGB')
link(fade.outputs[0],mix.inputs[0]);link(side_color.outputs['Color'],mix.inputs[1])
link(front_color.outputs['Color'],mix.inputs[2])
emission=node('ShaderNodeEmission');link(mix.outputs[0],emission.inputs['Color'])
link(emission.outputs[0],tree.nodes.get('Material Output').inputs['Surface'])
baked=bpy.data.images.new('腹部与足尖 · 环绕绒向',1536,1536,alpha=False)
target=node('ShaderNodeTexImage');target.image=baked;tree.nodes.active=target
scene.render.engine='CYCLES'
scene.cycles.samples=1
bpy.ops.object.bake(type='EMIT',margin=12)
baked.filepath_raw=str(TMP/'body-pile.png');baked.file_format='PNG';baked.save();baked.pack()
belly.data.materials.clear()
belly.data.materials.append(material('腹部与足尖 · 顺毛绒面','DCCAA9',.91,baked))
belly.data.uv_layers.remove(belly.data.uv_layers[front_uv])
bpy.data.materials.remove(bake_mat)
bpy.data.images.remove(front_photo);bpy.data.images.remove(side_photo)


def mesh_coords(obj):
    a=np.empty(len(obj.data.vertices)*3,np.float32)
    obj.data.vertices.foreach_get('co',a)
    return a.reshape(-1,3)


def groom(surface, count):
    data=surface.data
    data.calc_loop_triangles()
    tri=np.empty(len(data.loop_triangles)*3,np.int32)
    data.loop_triangles.foreach_get('vertices',tri)
    tri=tri.reshape(-1,3)
    coords=mesh_coords(surface)
    area=np.linalg.norm(np.cross(coords[tri[:,1]]-coords[tri[:,0]],coords[tri[:,2]]-coords[tri[:,0]]),axis=1)
    selected=tri[rng.choice(len(area),size=count,p=area/area.sum())]
    t=np.sqrt(rng.uniform(size=(count,1)));s=rng.uniform(size=(count,1))
    blend=np.concatenate((1-t,t*(1-s),t*s),axis=1)
    root=np.sum(coords[selected]*blend[:,:,None],axis=1)
    normals=np.empty(coords.size,np.float32)
    data.vertices.foreach_get('normal',normals)
    norm=np.sum(normals.reshape(-1,3)[selected]*blend[:,:,None],axis=1)
    norm/=np.maximum(np.linalg.norm(norm,axis=1,keepdims=True),1e-8)
    if surface==belly:
        visible=(root[:,2]>.004)&(portrait_points(root)[:,2]>1085)
        root=root[visible];norm=norm[visible]
    n=len(root)
    down=np.column_stack((.16*np.sin(12*root[:,0])+rng.normal(0,.17,n),
                          -.14+rng.normal(0,.18,n),-np.ones(n)))
    if surface==belly:
        # Nap fans gently across each pad where the filling spreads under load.
        contact=ease((.075-root[:,2])/.07)
        from_center=root[:,0]-np.sign(root[:,0])*180/U
        down[:,0]+=.64*contact*np.clip(from_center*U/120,-1,1)
        down[:,1]-=.29*contact
    flow=down-norm*np.sum(down*norm,axis=1,keepdims=True)
    flow/=np.maximum(np.linalg.norm(flow,axis=1,keepdims=True),1e-6)
    side=np.cross(norm,flow)
    length=np.clip(rng.normal(4.8,1.4,(n,1)),1.8,9.2)/U
    root=root+norm*.00015
    mid=root+length*(norm*.28+flow*.45)
    tip=root+length*(norm*.36+flow*.94)
    width=length*rng.uniform(.028,.047,(n,1))
    vs=np.stack((root-width*side,root+width*side,mid+width*norm,tip),axis=1).reshape(-1,3)
    idx=4*np.arange(n)
    faces=(idx[:,None,None]+np.array([(0,2,1),(0,3,2),(1,2,3),(0,1,3)])).reshape(-1,3)
    obj=make_mesh(surface.name+' · 定向绒尖',vs,faces,filament[0],pieces[surface])
    for m in filament[1:]:obj.data.materials.append(m)
    obj.data.polygons.foreach_set('material_index',np.repeat(rng.choice(3,n,p=[.28,.21,.51]),4).astype(np.int32))
    obj.data.normals_split_custom_set_from_vertices(np.repeat(norm,4,axis=0).tolist())
    obj.visible_shadow=False
    return obj


groom(hood,60000)
groom(belly,41000)
for hand in hands:groom(hand,7000)


# The relaxed stance is the bind pose; limb lengths are never animated.
armature=bpy.data.armatures.new('Muse 双足骨架')
rig=bpy.data.objects.new('Muse 指挥 · 动作骨架',armature)
character.objects.link(rig)
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
def bone(name,start,end,parent=None):
    b=armature.edit_bones.new(name)
    b.head=world(start);b.tail=world(end)
    if parent:b.parent=armature.edit_bones[parent]
    return b


bone('root',(800,0,1508),(800,0,1445)).use_deform=False
bone('pelvis',(800,0,1275),(800,0,1080),'root')
bone('spine',(800,0,1080),(800,0,900),'pelvis')
bone('chest',(800,0,900),(800,0,710),'spine')
bone('neck',(800,0,710),(800,0,652),'chest')
bone('head',(800,0,652),(800,0,158),'neck')
for sign,tag in [(1,'L'),(-1,'R')]:
    def joint(x,d,y):return (800+sign*(x-800),d,y)
    sh=joint(1151,-1,715);el=joint(1238,12,903);wr=joint(1298,-50,1095)
    hip=joint(973,10,1250);kn=joint(978,3,1367);ank=joint(980,-7,1438)
    bone('clavicle.'+tag,joint(843,0,732),sh,'chest')
    bone('upper_arm.'+tag,sh,el,'clavicle.'+tag)
    bone('forearm.'+tag,el,wr,'upper_arm.'+tag)
    bone('hand.'+tag,wr,joint(1308,-81,1255),'forearm.'+tag)
    bone('thigh.'+tag,hip,kn,'pelvis')
    bone('shin.'+tag,kn,ank,'thigh.'+tag)
    bone('foot.'+tag,ank,joint(981,-115,1489),'shin.'+tag)
bpy.ops.object.mode_set(mode='OBJECT')
armature.display_type='STICK'
rig.show_in_front=False


def skin_weights(obj,region):
    pts=portrait_points(mesh_coords(obj))
    x=pts[:,0];y=pts[:,2]
    weights={}
    if region in ('head','neck') or region.startswith('hand.'):
        weights[region]=np.ones(len(pts))
    elif region.startswith('arm.'):
        tag=region.split('.')[1]
        # Tilt the wrist blend to match the oblique cuff on both sides.
        axial=y+.36*(abs(x-800)-500)
        shoulder=ease((axial-625)/92)
        elbow=ease((axial-821)/122)
        wrist=ease((axial-1065)/73)
        weights={'clavicle.'+tag:1-shoulder,'upper_arm.'+tag:shoulder-elbow,
                 'forearm.'+tag:elbow-wrist,'hand.'+tag:wrist}
    elif region=='torso':
        low=ease((y-950)/220);high=1-ease((y-805)/210)
        weights={'chest':high,'spine':1-low-high,'pelvis':low}
    else:
        # At the crotch the pelvis retains its influence until the two legs split.
        attachment=1217+64*(1-ease(abs(x-800)/160))
        leg=ease((y-attachment)/133)
        knee=ease((y-1332)/57)
        toe=ease((-pts[:,1]-40)/95)
        ankle=ease((y+9*toe-1406)/66)
        left=ease((x-766)/68)
        weights['pelvis']=1-leg
        for tag,f in [('L',left),('R',1-left)]:
            weights['thigh.'+tag]=leg*f*(1-knee)
            weights['shin.'+tag]=leg*f*(knee-ankle)
            weights['foot.'+tag]=leg*f*ankle
    # Quantize the small blend bands for batch assignment and exact unit sums.
    names=list(weights)
    stack=np.maximum(np.stack(list(weights.values()),axis=1),0)
    top=np.argsort(stack,axis=1)[:,-4:]
    kept=np.zeros_like(stack)
    np.put_along_axis(kept,top,np.take_along_axis(stack,top,axis=1),axis=1)
    stacked=kept/kept.sum(axis=1,keepdims=True)
    units=np.rint(stacked*128).astype(np.int16)
    units[np.arange(len(units)),np.argmax(stacked,axis=1)]+=128-units.sum(axis=1)
    for j,name in enumerate(names):
        values=units[:,j]
        levels=np.unique(values[values>0])
        if not len(levels):continue
        group=obj.vertex_groups.new(name=name)
        for level in levels:
            group.add(np.flatnonzero(values==level).tolist(),int(level)/128,'REPLACE')
    obj.parent=rig
    mod=obj.modifiers.new('Muse 骨骼蒙皮','ARMATURE');mod.object=rig


for obj,region in pieces.items():
    # Make the turned edges part of the skinned geometry in both Blender and GLB.
    for modifier in list(obj.modifiers):
        if modifier.type=='SOLIDIFY':
            bpy.context.view_layer.objects.active=obj
            bpy.ops.object.modifier_apply(modifier=modifier.name)
    skin_weights(obj,region)
rig['依据']='muse指挥.webp，正面轮廓与五官按图定位；侧面与背面体积由建模补全。'
rig['姿势']='自然站立。root 控制整体位移，pelvis 控制重心。'


backdrop=[(.001,-.001),(10.3,-.001)]
for theta in np.linspace(.04,math.pi/2,32):
    backdrop.append((10.3+3*math.sin(theta),-.001+3*(1-math.cos(theta))))
backdrop.append((13.3,15))
data=bpy.data.meshes.new('无缝摄影台')
sectors=96
circle=np.arange(sectors)*math.tau/sectors
data.from_pydata([(r*math.cos(a),r*math.sin(a),z) for r,z in backdrop for a in circle],[],
                 [(j*sectors+i,(j+1)*sectors+i,(j+1)*sectors+(i+1)%sectors,j*sectors+(i+1)%sectors)
                  for j in range(len(backdrop)-1) for i in range(sectors)])
data.update()
floor=bpy.data.objects.new('摄影台 · 无缝弧面',data);studio.objects.link(floor)
floor.visible_glossy=False
floor.visible_diffuse=False
floor.visible_shadow=False
data.polygons.foreach_set('use_smooth',np.ones(len(data.polygons),dtype=bool))
backdrop_mat=material('象牙白摄影台','F5F2EC',.94)
bs=backdrop_mat.node_tree.nodes['Principled BSDF']
bs.inputs['Emission Color'].default_value=(1,.978,.944,1)
distance=backdrop_mat.node_tree.nodes.new('ShaderNodeVectorMath');distance.operation='LENGTH'
position=backdrop_mat.node_tree.nodes.new('ShaderNodeNewGeometry')
backdrop_mat.node_tree.links.new(position.outputs['Position'],distance.inputs[0])
sweep=backdrop_mat.node_tree.nodes.new('ShaderNodeMapRange');sweep.interpolation_type='SMOOTHERSTEP'
sweep.inputs['From Min'].default_value=3;sweep.inputs['From Max'].default_value=10
sweep.inputs['To Min'].default_value=.30;sweep.inputs['To Max'].default_value=1.22
backdrop_mat.node_tree.links.new(distance.outputs['Value'],sweep.inputs['Value'])
backdrop_mat.node_tree.links.new(sweep.outputs[0],bs.inputs['Emission Strength'])
data.materials.append(backdrop_mat)
def look(obj,target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()


def softbox(name,xyz,target,power,size,color):
    light=bpy.data.lights.new(name,'AREA');light.energy=power;light.shape='DISK'
    light.size=size;light.color=color
    obj=bpy.data.objects.new(name,light);studio.objects.link(obj);obj.location=xyz;look(obj,target)
    if name!='柔光主灯':obj.visible_glossy=False


softbox('柔光主灯',(-3.3,-4.5,5.0),(0,0,1.15),580,3.4,(1,.967,.91))
softbox('前方填光',(2.9,-3.4,1.9),(0,0,1.0),235,4.2,(.96,.98,1))
softbox('头顶轮廓光',(-1.5,2.0,4.2),(0,0,1.2),335,3.0,(1,.94,.82))
scene.world=bpy.data.worlds.new('柔光摄影环境');scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.92,.95,1,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value=.44
def camera(name,loc,target,span):
    data=bpy.data.cameras.new(name);data.type='ORTHO';data.ortho_scale=span
    obj=bpy.data.objects.new(name,data);studio.objects.link(obj);obj.location=loc;look(obj,target)
    return obj


front=camera('正面 · 原图比例',(0,-7,(SOLE-800)/U+.235),(0,0,(SOLE-800)/U),1600/U)
angle=camera('四分之三 · 站姿',(4.8,-5.25,1.81),(0,0,1.02),2.32)
profile_cam=camera('正侧面 · 站姿',(6.2,0,1.24),(0,0,1.02),2.32)
scene.camera=front
scene.render.engine='CYCLES';scene.cycles.samples=10 if DRAFT else 48
scene.cycles.use_denoising=True;scene.cycles.max_bounces=5
scene.render.threads_mode='FIXED';scene.render.threads=max(2,(os.cpu_count() or 8)-2)
scene.view_settings.view_transform='Khronos PBR Neutral'
scene.view_settings.look='None'
scene.view_settings.exposure=-.66
scene.render.resolution_x=1400;scene.render.resolution_y=1400
scene.render.resolution_percentage=46 if DRAFT else 100
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGB'
scene.unit_settings.system='METRIC'
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.overlay.show_overlays=False
        area.spaces.active.shading.color_type='MATERIAL'
bpy.context.view_layer.objects.active=rig
bpy.ops.object.select_all(action='DESELECT')
bpy.context.preferences.filepaths.save_version=0


def pose_probe():
    # Compare evaluated, skinned vertices, not just the movement of the bones.
    targets=[belly,hands[0],hood]
    def evaluated(obj):
        result=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        return mesh_coords(result).copy()
    before=[evaluated(obj) for obj in targets]
    foot_mask=(before[0][:,0]>.11)&(before[0][:,2]<.067)
    planted_mask=(before[0][:,0]<-.11)&(before[0][:,2]<.067)
    for name,axis,degrees in [('thigh.L',(1,0,0),-33),('shin.L',(1,0,0),24),
                              ('upper_arm.L',(1,0,0),19),('forearm.L',(1,0,0),-28)]:
        pb=rig.pose.bones[name]
        local=pb.bone.matrix_local.to_quaternion().inverted()@Vector(axis)
        pb.rotation_quaternion=Quaternion(local,math.radians(degrees))
    bpy.context.view_layer.update()
    after=[evaluated(obj) for obj in targets]
    delta=np.linalg.norm(after[0]-before[0],axis=1)
    hand_motion=np.linalg.norm(after[1]-before[1],axis=1).max()
    assert delta[foot_mask].max()>.075 and delta[planted_mask].max()<.002
    assert hand_motion>.025 and np.max(np.abs(before[2]-after[2]))<.001
    print('POSE_CHECK',round(float(delta[foot_mask].max()),4),round(float(hand_motion),4),flush=True)
    for pb in rig.pose.bones:pb.matrix_basis.identity();pb.rotation_quaternion=(1,0,0,0)
    bpy.context.view_layer.update()
    for obj,initial in zip(targets,before):
        assert np.max(np.abs(evaluated(obj)-initial))<.0001


pose_probe()
if not DRAFT:
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'muse-chief.blend'))
    for obj in character.objects:obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT/'muse-chief.glb'),export_format='GLB',use_selection=True,
                              export_skins=True,export_animations=False,export_yup=True,export_apply=False,
                              export_cameras=False,export_lights=False)
    bpy.ops.object.select_all(action='DESELECT')
for cam,name in [(front,'front'),(angle,'three-quarter'),(profile_cam,'profile')]:
    scene.camera=cam
    scene.render.filepath=str((Path(tempfile.gettempdir()) if DRAFT else OUT)/
                              (('chief-draft-' if DRAFT else '')+name+'.png'))
    bpy.ops.render.render(write_still=True)
