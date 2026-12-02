"""Dress the approved Muse, preserving the existing skin and walk Action."""
import math
import os
from pathlib import Path
import struct
import sys
import tempfile
import zlib

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from muse_pattern import U, world, portrait_points, lin, ease, profile, section_value, body_front, sample_img, textile

ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / 'studies' / 'muse-chief'
OUT = ROOT / 'studies' / 'muse-wardrobe'
DRAFT = os.environ.get('MUSE_OUTFIT_DRAFT') == '1'
TEMP = tempfile.TemporaryDirectory(prefix='muse-outfits-')
TMP = Path(TEMP.name)
NAMES = {'muse-01': ('信号探索员', 'muse1.webp'), 'muse-02': ('绿西装创作者', 'muse2.webp')}


def encoded_image(name, rgb):
    pixels = np.uint8(np.clip(rgb,0,255).round())
    h,w,_ = pixels.shape
    def chunk(key,data):
        return struct.pack('>I',len(data))+key+data+struct.pack('>I',zlib.crc32(key+data))
    path = TMP/(name+'.png')
    path.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))
                     +chunk(b'IDAT',zlib.compress(b''.join(b'\0'+r.tobytes() for r in pixels)))+chunk(b'IEND',b''))
    img = bpy.data.images.load(str(path))
    img.pack()
    return img


def material(name, code, roughness=.82, metal=0, image=None):
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=(*lin(code),1)
    mat.use_nodes=True
    bs=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    for key,val in [('Base Color',mat.diffuse_color),('Roughness',roughness),('Metallic',metal)]:
        bs.inputs[key].default_value=val
    if image:
        node=mat.node_tree.nodes.new('ShaderNodeTexImage');node.image=image
        mat.node_tree.links.new(node.outputs['Color'],bs.inputs['Base Color'])
    return mat


def stitch_skin(obj, xyz):
    row=xyz[:,2]
    low=ease((row-950)/220);high=1-ease((row-805)/210)
    # Use exactly the same 1/128 quantization as the standing master's jacket.
    weights=np.stack((high,1-low-high,low),axis=1)
    units=np.rint(weights*128).astype(int)
    units[np.arange(len(row)),np.argmax(weights,axis=1)]+=128-units.sum(axis=1)
    for name,values in zip(('chest','spine','pelvis'),units.T):
        levels=np.unique(values[values>0])
        if len(levels):
            group=obj.vertex_groups.new(name=name)
            for level in levels:group.add(np.flatnonzero(values==level).tolist(),level/128,'REPLACE')
    obj.parent=rig
    obj.modifiers.new('共用 Muse 骨架','ARMATURE').object=rig


def mesh(name,grid,mat,closed=True,uv='portrait',thickness=0):
    rows,cols,_=grid.shape
    j,i=np.indices((rows-1,cols if closed else cols-1))
    k=(i+1)%cols
    ids=np.stack((j*cols+i,(j+1)*cols+i,(j+1)*cols+k,j*cols+k),axis=2).reshape(-1,4)
    xyz=grid.reshape(-1,3)
    data=bpy.data.meshes.new(name)
    data.from_pydata(world(xyz).tolist(),[],ids.tolist());data.update()
    ob=bpy.data.objects.new(name,data);collection.objects.link(ob)
    data.materials.append(mat)
    data.polygons.foreach_set('use_smooth',np.ones(len(ids),bool))
    layer=data.uv_layers.new(name='裁片纹理')
    if uv=='portrait':
        tex=np.stack((xyz[:,0]/1600,1-xyz[:,2]/1600),axis=1)[ids]
    elif uv=='fabric':
        # An approximately constant world-space weave scale in every view.
        circumference=np.linalg.norm(np.roll(grid,-1,axis=1)-grid,axis=2).sum(axis=1)
        across=np.arange(i.shape[1]+1)/i.shape[1]*np.median(circumference)/190
        down=np.r_[0,np.cumsum(np.linalg.norm(np.diff(grid,axis=0),axis=2).mean(axis=1))]/190
        tex=np.stack([np.stack((across[u],1-down[v]),axis=-1)
                      for u,v in ((i,j),(i,j+1),(i+1,j+1),(i+1,j))],axis=2)
    else:
        tex=np.zeros((len(ids),4,2))
    layer.data.foreach_set('uv',tex.astype(np.float32).ravel())
    if thickness:
        mod=ob.modifiers.new('面料翻边','SOLIDIFY');mod.thickness=thickness/U;mod.offset=-1
        bpy.context.view_layer.objects.active=ob
        bpy.ops.object.modifier_apply(modifier=mod.name)
        xyz=portrait_points(np.array([v.co[:] for v in data.vertices]))
    stitch_skin(ob,xyz)
    return ob


def pattern(name,outline,mat,front,uv='portrait',thickness=2):
    points=np.array(outline,float)
    if np.sum(points[:,0]*np.roll(points[:,1],-1)-points[:,1]*np.roll(points[:,0],-1))>0:
        points=points[::-1]
    rim=[]
    for a,b in zip(points,np.roll(points,-1,axis=0)):
        for t in np.linspace(0,1,max(2,math.ceil(np.linalg.norm(b-a)/6)),endpoint=False):
            rim.append(a+(b-a)*t)
    center=points.mean(axis=0);grid=[]
    for radius in np.linspace(.001,1,19):
        x,y=(center+(np.array(rim)-center)*radius).T
        grid.append(np.stack((x,front(x,y,radius),y),axis=1))
    return mesh(name,np.array(grid),mat,uv=uv,thickness=thickness)


def cord(name,points,radius,mat):
    path=np.array(points,float)
    tangent=np.gradient(path,axis=0)
    tangent/=np.linalg.norm(tangent,axis=1,keepdims=True).clip(1e-8)
    axis=np.cross(tangent,np.array((0,1,0)))
    axis/=np.linalg.norm(axis,axis=1,keepdims=True).clip(1e-8)
    other=np.cross(tangent,axis)
    angle=np.arange(12)*math.tau/12
    radius=np.broadcast_to(radius,(len(path),))[:,None,None]
    grid=path[:,None,:]+radius*(axis[:,None,:]*np.cos(angle)[None,:,None]+other[:,None,:]*np.sin(angle)[None,:,None])
    return mesh(name,grid[:,::-1],mat,uv='plain')


def line(name,x,y,offset,radius,mat):
    x,y=np.broadcast_arrays(x,y)
    return cord(name,np.stack((x,front_surface(x,y)-offset,y),axis=1),radius,mat)


def front_surface(x,y):
    return body_front(x,y)-4


def cloth(name, box, tone):
    x,y,w,h=box
    swatch=textile(photo[y:y+h,x:x+w],tone)
    return material(name,'FFFFFF',image=encoded_image(name,swatch))


def uncovered_pile():
    # The master atlas contains the printed outline of the blue suit on the
    # normally hidden upper belly. Refill only the area exposed by these hems.
    ob=bpy.data.objects['圆肚连短腿 · 整体绒壳']
    data=ob.data;data.calc_loop_triangles()
    xyz=portrait_points(np.array([v.co[:] for v in data.vertices]))
    uv=np.empty(len(data.loops)*2,np.float32)
    data.uv_layers.active.data.foreach_get('uv',uv);uv=uv.reshape(-1,2)
    shader=next(n for n in data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE')
    original=shader.image;w,h=original.size
    buf=np.empty(w*h*4,np.float32);original.pixels.foreach_get(buf)
    raw=(255*buf.reshape(h,w,4)[::-1,:,:3]).copy()
    for tri in data.loop_triangles:
        a,b,c=xyz[list(tri.vertices)]
        pts=xyz[list(tri.vertices)]
        if pts[:,2].min()>1258 or pts[:,2].max()<1110 or min(pts[:,1])>-100 or abs(pts[:,0].mean()-800)>240:
            continue
        xy=uv[list(tri.loops)]*np.array([w,-h])+[0,h]
        lo=np.maximum(np.floor(xy.min(0)).astype(int)-1,0);hi=np.minimum(np.ceil(xy.max(0)).astype(int)+1,[w,h])
        if np.any(hi<=lo):continue
        yy,xx=np.mgrid[lo[1]:hi[1],lo[0]:hi[0]]
        t1=xy[1]-xy[0];t2=xy[2]-xy[0];det=t1[0]*t2[1]-t1[1]*t2[0]
        if abs(det)<1e-7:continue
        dx,dy=xx+.5-xy[0,0],yy+.5-xy[0,1]
        u=(dx*t2[1]-dy*t2[0])/det;v=(dy*t1[0]-dx*t1[1])/det
        mask=(u>=0)&(v>=0)&(u+v<=1)
        if not mask.any():continue
        x,d,y=(a+u[mask,None]*(b-a)+v[mask,None]*(c-a)).T
        alpha=(ease((220-abs(x-800))/45)*ease((1258-y)/30)*ease((y-1110)/20)*ease((-d-95)/55))[:,None]
        fill=sample_img(photo,800+.62*(x-800) if signal else 800+.43*(x-800),np.maximum(y,1164))
        iy,ix=yy[mask],xx[mask]
        raw[iy,ix]=raw[iy,ix]*(1-alpha)+fill*alpha
    shader.image=encoded_image('敞襟内露出的原色绒面',raw)


def chest_profile(y):
    w,cy,d=[section_value(y,profile,k) for k in (2,3,4)]
    return w,cy,d+4


def jacket_gap(y):
    if signal:
        return np.interp(y,[580,625,690,725,810,880,1080,1230,1250],[350,310,189,153,122,115,118,130,132])
    return np.interp(y,[580,625,690,760,850,935,1020,1135,1190,1240],[350,310,211,155,113,95,84,86,94,113])


def outerwear():
    grid=[]
    for row in np.linspace(601,1224 if signal else 1214,92):
        w,cy,d=chest_profile(row)
        angle=np.linspace(np.arcsin(min(.99,jacket_gap(row)/w)),math.tau-np.arcsin(min(.99,jacket_gap(row)/w)),145)
        sn,cs=np.sin(angle),np.cos(angle)
        hem=ease((row-1120)/100)
        y=row+hem*(15*np.maximum(cs,0)-17*abs(sn)**4)
        grid.append(np.stack((800+w*sn,cy-d*cs,y),axis=1))
    grid=np.array(grid)
    shoulder=[]
    for f in np.linspace(.55,.98,10):
        ring=grid[0].copy();ring[:,0]=800+(ring[:,0]-800)*f;ring[:,1]*=f;ring[:,2]-=23*(1-f)
        shoulder.append(ring)
    mesh('拉链夹克衣身' if signal else '绿外套衣身',np.concatenate((shoulder,grid)),fabric,False,'fabric',3)
    # A closed undershirt keeps the openings correct from either side.
    angle=np.arange(144)*math.tau/144
    sn,cs=np.sin(angle),np.cos(angle)
    front=np.maximum(cs,0)
    start=606+(122*front**2 if signal else 195*front**7)
    grid=[]
    for u in np.linspace(0,1,60):
        y=start+(1130+20*(not signal)-start)*u
        w,cy,d=chest_profile(y)
        grid.append(np.stack((800+(w-17)*sn,cy-(d-16)*cs,y),axis=1))
    mesh('圆领炭黑内搭' if signal else '米色开领衬衫',np.array(grid),inner,uv='fabric',thickness=2.5)
    # The sleeve mesh retains the master's shoulder, elbow and wrist weights.
    for tag in ('L','R'):
        ob=bpy.data.objects['西装袖.'+tag]
        ob.name=('夹克袖' if signal else '绿外套袖')+'.'+tag
        original=np.array([v.co[:] for v in ob.data.vertices])
        grid=portrait_points(original.reshape(54,96,3))
        progress=np.linspace(0,1,len(grid))[:,None]
        grid[:,:,2]+=(38 if signal else 7)*progress**2
        if signal:
            mid=grid.mean(axis=1,keepdims=True)
            grid=mid+(grid-mid)*(1+.12*progress[:,:,None]**2)
        ob.data.vertices.foreach_set('co',world(grid).astype(np.float32).ravel())
        # Use the actual sleeve in the reference toward the camera, wrapping
        # the weave swatch around the silhouette and the back.
        rd,cd=grid.shape[:2];h,w=560,480
        rr,cc=np.indices((h,w));vf=rr*(rd-1)/(h-1);uf=cc*cd/w
        j=np.minimum(vf.astype(int),rd-2);i=uf.astype(int)%cd;k=(i+1)%cd
        v=(vf-j)[...,None];u=(uf-i)[...,None]
        a=grid[j,i]*(1-u)+grid[j,k]*u;b=grid[j+1,i]*(1-u)+grid[j+1,k]*u
        x,depth,y=np.moveaxis(a+(b-a)*v,2,0)
        normal=np.cross(b-a,(grid[j,k]-grid[j,i])*(1-v)+(grid[j+1,k]-grid[j+1,i])*v)
        facing=normal[:,:,1]/np.maximum(np.linalg.norm(normal,axis=2),1e-6)
        src=sample_img(photo,x,y)
        valid=(ease((130-src.mean(axis=2))/48) if signal else
               ease((src[:,:,1]-src[:,:,2]-2)/9)*ease((src[:,:,1]-src[:,:,0]+6)/11))
        weight=(.78*ease((facing-.22)/.6)*valid)[...,None]
        fallback=sleeve_swatch[rr%sleeve_swatch.shape[0],cc%sleeve_swatch.shape[1]]
        mat=material('袖面.'+tag,'FFFFFF',image=encoded_image('袖面.'+tag,src*weight+fallback*(1-weight)))
        ob.data.materials.clear();ob.data.materials.append(mat)
        ob.data.update()


def explorer():
    for sign in (-1,1):
        def mirror(points):return [(800+sign*(x-800),y) for x,y in points]
        outline=mirror([(1167,591),(1185,621),(1190,661),(1168,693),(1101,762),
                        (1087,758),(1020,692),(995,692),(966,707),(995,679),(1082,636)])
        pattern('夹克翻领',outline,refmat,lambda x,y,t:front_surface(x,y)-8-13*(1-t*t))
        ys=np.linspace(702,1231,105); xs=800+sign*(jacket_gap(ys)+9)
        # Woven tape and twin rows of individually visible metal teeth.
        line('拉链布边',xs,ys,6,6,zip_tape)
        ridges=2.9+1.7*np.cos(math.tau*(ys-ys[0])/8)
        line('拉链齿',xs,ys,10,ridges,gunmetal)
        hand_pocket=mirror([(1050,956),(1062,954),(1151,1103),(1147,1112)])
        pattern('侧袋斜嵌线',hand_pocket,refmat,lambda x,y,t:front_surface(x,y)-4)
    pocket=[(990,830),(1148,830),(1152,976),(1144,1002),(1129,1013),(1030,1012),
            (1009,1003),(998,985)]
    pattern('炭黑贴胸袋',pocket,fabric,lambda x,y,t:front_surface(x,y)-6-3*(1-t),uv='fabric')
    for r in (41,28,15):
        for sign in (-1,1):
            a=np.linspace(-.92,.92,25)
            line('银色信号弧',1074+sign*r*np.cos(a),840+r*np.sin(a),17,3.0,silver)
    ys=np.linspace(837,907,22)
    rr=np.interp(ys,[837,842,849,854,884,891,898,906,907],[1,7,5,2,3.4,3.4,10,7,1])
    line('天线与底座',np.full_like(ys,1074),ys,18,rr,silver)
    a=-np.arange(32)*math.tau/32
    pattern('椭圆天线座',list(zip(1075+19*np.cos(a),905+9*np.sin(a))),silver,
            lambda x,y,t:front_surface(x,y)-18-3*(1-t*t),uv='plain')
    path=np.array([(925,1196),(938,1194),(947,1246),(944,1250),(922,1250),(919,1246),(922,1201),(925,1196)])
    line('金属拉链头',path[:,0],path[:,1],13,3.5,gunmetal)
    # Cotton ribbing and the slightly raised facing crossing the front hem.
    for sign in (-1,1):
        xs=800+sign*np.linspace(135,386,65)
        ys=1167-20*((abs(xs-800)-135)/251)**2
        line('下摆压线',xs,ys,1.6,1.25,zip_tape)


def creator():
    throat=[(670,684),(930,684),(927,718),(884,759),(849,799),(800,824),(751,799),(716,759),(673,718)]
    pattern('开领内的绒面',throat,bpy.data.materials['短绒底布'],
            lambda x,y,t:front_surface(x,y)+26,uv='fabric')
    for sign in (-1,1):
        def mirror(points):return [(800+sign*(x-800),y) for x,y in points]
        pattern('鼠尾草绿驳领',mirror([(1162,594),(1182,622),(1183,648),(1106,728),
                (1058,722),(1090,784),(1010,869),(906,995),(886,1018),(908,903),
                (950,789),(1004,689)]),refmat,lambda x,y,t:front_surface(x,y)-5-11*(1-t*t))
        pattern('奶油色衬衫领',mirror([(1043,652),(994,675),(951,749),(918,795),
                (901,792),(870,735),(852,722),(838,737),(851,718),(868,705)]),
                refmat,lambda x,y,t:front_surface(x,y)+2-8*(1-t*t))
    pattern('衬衫门襟',[(789,803),(811,779),(812,1149),(787,1149)],inner,
            lambda x,y,t:front_surface(x,y)+10,uv='fabric')
    # Brush is behind the pocket face, with exposed wood, ferrule and paint tip.
    for name,y0,y1,radii,mat in [
        ('木质笔杆',804,938,[4.2,6.2],wood),('笔刷金属箍',776,809,[5.5,6.1],silver),
        ('笔刷毛束',741,779,[1.3,9.2,7,5.6],bristles),('笔尖颜料',734,749,[.5,4.6,6.0],paint)]:
        y=np.linspace(y0,y1,20);x=1124-(y-734)*.242
        line(name,x,y,13,np.interp(y,np.linspace(y0,y1,len(radii)),radii),mat)
    outline=[(998,871),(1126,870),(1129,951),(1126,978),(1115,994),(1096,1004),
             (1053,1006),(1027,1000),(1011,987),(1002,968)]
    pattern('画笔口袋 · 彩点棉布',outline,refmat,lambda x,y,t:front_surface(x,y)-20-4*(1-t*t))
    pattern('叶形胸针',[(987,815),(990,795),(998,781),(1017,774),(1034,767),(1031,787),
            (1025,799),(1011,810),(996,811),(988,817)],refmat,
            lambda x,y,t:front_surface(x,y)-21-4*(1-t*t))
    rng=np.random.default_rng(42)
    for cx,cy in [(982,938),(988,964),(1003,1010),(1061,1023),(1137,945),(1062,850),(1090,839)]:
        for _ in range(5):
            x,y=np.array((cx,cy))+rng.normal(0,7,2)
            r=rng.uniform(1.2,3.4);a=-np.arange(9)*math.tau/9
            outline=list(zip(x+r*np.cos(a),y+r*1.35*np.sin(a)))
            pattern('布面颜料点',outline,rng.choice(pigments),lambda x,y,t:front_surface(x,y)-.9,
                    uv='plain',thickness=0)


for role,(title,filename) in NAMES.items():
    if '--' in sys.argv and role not in sys.argv[sys.argv.index('--')+1:]:
        continue
    bpy.ops.wm.open_mainfile(filepath=str(MASTER/'muse-chief.blend'))
    scene=bpy.context.scene
    rig=next(o for o in scene.objects if o.type=='ARMATURE')
    collection=rig.users_collection[0];collection.name='Muse · '+title
    rig.name='Muse '+title+' · 动作骨架'
    signal=role=='muse-01'
    for obj in list(rig.children):
        if obj.name.startswith(('敞襟西装','衬衣前胸','驳领与领缺','白衬衣翻领','领带','包金圆章','袖口缝线')):
            bpy.data.objects.remove(obj,do_unlink=True)
    ref=bpy.data.images.load(str(ROOT/filename));ref.pack()
    pix=np.empty(1600*1600*4,np.float32);ref.pixels.foreach_get(pix)
    photo=255*pix.reshape(1600,1600,4)[::-1,:,:3]
    refmat=material('裁片正面 · '+title,'FFFFFF',image=ref)
    tone=(58,56,57) if signal else (155,175,151)
    fabric=cloth('炭灰棉帆布' if signal else '鼠尾草绿棉麻',(530,1025,96,82),tone)
    sleeve_swatch=textile(photo[890:948,360:393],tone)
    if signal:
        # Keep only the fine cotton grain around the back of the sleeve.
        # A large fold from the swatch would otherwise repeat around the arm.
        sleeve_swatch=tone+np.clip((sleeve_swatch-tone)*.48,-6,6)
    inner=cloth('炭黑针织' if signal else '奶油棉衬衫',(825,890,45,110),
                (44,43,42) if signal else (231,221,198))
    silver=material('暖银合金','C4BFB2',.35,.55)
    uncovered_pile()
    outerwear()
    if signal:
        zip_tape=material('石墨色拉链带','252424')
        gunmetal=material('枪灰拉链五金','66645F',.41,.65)
        explorer()
    else:
        wood=material('木笔杆','B17F55');bristles=material('笔刷毛束','BD9B75')
        paint=material('笔尖灰绿颜料','738974')
        pigments=[material('布面颜料 '+c,c) for c in ('E5C5A5','DFD9B9','87987C','D0AB8C')]
        creator()
    rig['依据']=filename+'，服装按正面参考制作，角色沿用定稿 Muse 母模。'
    rig['walk_stride_m']=.28;rig['walk_cycle_seconds']=4/3;rig['walk_forward_speed_m_s']=.21
    stage=Path(tempfile.gettempdir())/'muse-wardrobe-draft' if DRAFT else OUT/role
    stage.mkdir(exist_ok=True,parents=True)
    with bpy.data.libraries.load(str(MASTER/'walk'/'muse-walk.blend')) as (src,dst):
        dst.actions=['Walk_SmallSteps']
    walk=dst.actions[0];walk.use_fake_user=True
    # Keep the default saved pose neutral. A named NLA track holds the original
    # action for playback in Blender, and the same keys are exported to glTF.
    anim=rig.animation_data_create()
    anim.action=walk
    anim.action_slot=walk.slots[0]
    scene.render.fps=48;scene.frame_start=1;scene.frame_end=65;scene.frame_set(1)
    if not DRAFT:
        bpy.ops.object.select_all(action='DESELECT')
        for ob in [rig,*rig.children_recursive]:ob.select_set(True)
        bpy.context.view_layer.objects.active=rig
        bpy.ops.export_scene.gltf(filepath=str(stage/(role+'.glb')),export_format='GLB',use_selection=True,
            export_animations=True,export_animation_mode='ACTIONS',export_frame_range=True,export_force_sampling=True,
            export_anim_slide_to_zero=True,export_extras=True,export_skins=True,export_cameras=False,export_lights=False)
    anim.action=None
    track=anim.nla_tracks.new();track.name='小步走'
    strip=track.strips.new(walk.name,2,walk)
    strip.action_slot=walk.slots[0]
    strip.extrapolation='NOTHING'
    # Removing the active action does not clear the last evaluated transforms.
    for pb in rig.pose.bones:
        pb.location=(0,0,0);pb.rotation_quaternion=(1,0,0,0);pb.scale=(1,1,1)
    scene.frame_end=65;scene.frame_set(1)
    scene.timeline_markers.new('定稿站姿',frame=1)
    scene.timeline_markers.new('两步循环',frame=2)
    bpy.ops.object.select_all(action='DESELECT')
    scene.camera=bpy.data.objects['四分之三 · 站姿']
    scene.render.filepath='//'+role+'.png'
    if not DRAFT:
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str(stage/(role+'.blend')))
    scene.render.resolution_x=scene.render.resolution_y=650 if DRAFT else 1050
    scene.cycles.samples=10 if DRAFT else 32
    for camera,label in [('正面 · 原图比例','front'),('四分之三 · 站姿','quarter')]:
        scene.camera=bpy.data.objects[camera]
        scene.render.filepath=str(stage/(role+'-'+label+'.png'))
        bpy.ops.render.render(write_still=True)
