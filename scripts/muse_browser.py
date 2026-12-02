"""Animate the approved dual-monitor Muse desk, using its packed website artwork."""
import bpy


# Point inside each site's tile on the original 320 by 166 launcher drawing.
TILES={'github':(71,142),'bilibili':(170,95),'anywhere':(271,142)}


class DeskBrowser:
    def __init__(self,desk,initial,textures=None):
        self.site=initial
        self.selectors={}
        self.desk=desk
        for kind in ('launch','page'):
            base='screen-'+kind+'-'
            originals={site:(textures[(site,kind)] if textures else bpy.data.materials[base+site])
                       for site in TILES}
            # Keep the original panels available to other desks after reopening the file.
            for source in originals.values():source.use_fake_user=True
            panel=next(o for o in desk.children if o.type=='MESH' and o.active_material==originals[initial])
            if kind=='launch':self.launcher=panel
            mat=originals[initial].copy();mat.name=desk.name+' · '+kind
            if panel.data.users>1:panel.data=panel.data.copy()
            panel.data.materials[0]=mat
            tree=mat.node_tree
            shader=tree.nodes.get('Principled BSDF')
            color=shader.inputs['Base Color'].links[0].from_socket
            switches={}
            for site,source in originals.items():
                if site==initial:continue
                pict=tree.nodes.new('ShaderNodeTexImage')
                pict.image=next(n.image for n in source.node_tree.nodes if n.type=='TEX_IMAGE')
                mix=tree.nodes.new('ShaderNodeMixRGB');mix.label=site
                tree.links.new(color,mix.inputs[1]);tree.links.new(pict.outputs['Color'],mix.inputs[2])
                toggle=mix.inputs[0];toggle.default_value=0
                toggle.keyframe_insert('default_value',frame=1)
                switches[site]=toggle;color=mix.outputs[0]
            tree.links.new(color,shader.inputs['Base Color'])
            self.selectors[kind]=switches
        self.pointer=self.make_pointer()
        self.pointer.scale=(0,0,0);self.pointer.keyframe_insert('scale',frame=1)

    def make_pointer(self):
        mesh=bpy.data.meshes.new('屏幕指针')
        # Local +X points left as viewed from the chair. Two silhouettes colour the arrow.
        outline=((0,0),(0,16),(4.0,12.1),(7.3,18),(10,16.4),(6.5,10.8),(12.8,10.1))
        faces=[(0,1,2,3,4,5,6),(7,8,9,10,11,12,13)]
        verts=[(-x*.004*k+dx,yoffset,-z*.004*k+dz) for k,dx,yoffset,dz in
               [(1,0,0,0),(.66,-.004,.002,-.008)] for x,z in outline]
        mesh.from_pydata(verts,[],faces);mesh.update()
        ob=bpy.data.objects.new('公共网站 · 鼠标指针',mesh)
        self.desk.users_collection[0].objects.link(ob);ob.parent=self.launcher
        for name,value in [('墨边',.012),('白芯',1.0)]:
            mat=bpy.data.materials.get('指针 · '+name) or bpy.data.materials.new('指针 · '+name)
            mat.diffuse_color=(value,value,value,1);mat.use_nodes=True
            tree=mat.node_tree;emission=tree.nodes.new('ShaderNodeEmission')
            emission.inputs[0].default_value=(value,value,value,1)
            tree.links.new(emission.outputs[0],tree.nodes.get('Material Output').inputs['Surface'])
            mesh.materials.append(mat)
        mesh.polygons[1].material_index=1
        return ob

    def switch(self,actor,target):
        if target not in TILES or target==self.site:
            raise ValueError('请选择另一个已有页面画面的站点。')
        if (abs(actor.station.x-self.desk.location.x)>.001 or abs(actor.station.y-self.desk.location.y)>.001
                or abs(actor.station.floor-self.desk.location.z)>.001):
            raise ValueError('请在角色自己的工位切换网页。')
        start=actor.switch_site(target)
        for kind,offset in [('launch',45),('page',49)]:
            for site,socket in self.selectors[kind].items():
                socket.default_value=float(site==self.site);socket.keyframe_insert('default_value',frame=start+offset-1)
                socket.default_value=float(site==target);socket.keyframe_insert('default_value',frame=start+offset)
        old,new=TILES[self.site],TILES[target]
        for i,amount in [(0,0),(12,0),(18,.05),(24,.28),(32,.75),(38,.97),(41,1),(102,1)]:
            u=old[0]+(new[0]-old[0])*amount;v=old[1]+(new[1]-old[1])*amount
            self.pointer.location=((.5-u/320)*.90,.018,(.5-v/166)*.512)
            self.pointer.keyframe_insert('location',frame=start+i)
        for i,scale in [(0,0),(8,0),(12,1),(43,1),(45,.81),(49,1),(68,1),(74,0)]:
            self.pointer.scale=(scale,)*3;self.pointer.keyframe_insert('scale',frame=start+i)
        self.site=target
        return start
