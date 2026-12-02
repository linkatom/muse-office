"""Build continuous walls, framed openings and removable ceiling over the entrance axis."""
from math import pi
import bpy
import build_studio_delivery as studio
from daily_plan import WEST,EAST,NORTH,SOUTH,HALL_NORTH,HALL_SOUTH,HALL_CENTER,NORTH_BAYS,SOUTH_BAYS


def shell(f):
    old_prefix=('墙 · ','墙帽 · ','踢脚线 · ','门柱 · ','门柱色签 · ','门槛 · ','窗景','窗框','窗棂','窗台',
                '门廊与创作室之间的墙芯','走廊木板缝','木板短缝','西廊木板缝')
    for obj in list(f.scene.objects):
        if obj.name.startswith(old_prefix) or obj.name.endswith((' · 地台',' · 楼板')):
            bpy.data.objects.remove(obj,do_unlink=True)

    glass=f.materials['glass'].copy()
    glass.name='建筑玻璃 · 淡青'
    shader=next(n for n in glass.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Alpha'].default_value=.30
    shader.inputs['Roughness'].default_value=.22
    f.materials['pane']=glass

    def wall(name,side,axis,start,end,fixed,paint,trim,opening=None):
        horizontal=axis=='x'
        def piece(label,lo,hi,z,depth,height,color,group=None,offset=0,bevel=.015):
            center=(lo+hi)/2
            x,y=(center,fixed+offset) if horizontal else (fixed+offset,center)
            w,d=(hi-lo,depth) if horizontal else (depth,hi-lo)
            return f.block(label+' · '+name,x,y,z,w,d,height,color,group,bevel)
        cut,top=.73,2.98
        piece('墙裙',start,end,cut/2,.18,cut,trim)
        piece('踢脚线',start,end,.063,.208,.126,'walnut')
        piece('腰线',start,end,cut,.219,.068,'ash')
        piece('檐口',start,end,top-.085,.186,.071,trim,side)
        piece('墙帽',start,end,top+.008,.224,.088,'maple',side)
        length=end-start
        for i in range(1,int(length/.8)+1):
            u=start+i*length/(int(length/.8)+1)
            piece('板缝压条',u-.014,u+.014,.37,.19,.59,trim)
        if not opening:
            piece('墙',start,end,(top+cut)/2,.161,top-cut,paint,side)
            return
        center,width,sill,head=opening
        lo,hi=center-width/2,center+width/2
        assert start<lo<hi<end and cut<sill<head<top, name
        piece('窗左墙垛',start,lo,(top+cut)/2,.161,top-cut,paint,side)
        piece('窗右墙垛',hi,end,(top+cut)/2,.161,top-cut,paint,side)
        piece('窗下墙',lo,hi,(cut+sill)/2,.161,sill-cut,paint,side)
        piece('窗过梁',lo,hi,(top+head)/2,.161,top-head,paint,side)
        for u in (lo,hi):
            piece('窗套竖梃',u-.038,u+.038,(sill+head)/2,.208,head-sill+.08,'maple',side)
        piece('窗楣',lo-.056,hi+.056,head,.211,.10,'maple',side)
        piece('挑窗台',lo-.095,hi+.095,sill,.36,.095,'ash',side,bevel=.029)
        piece('窗玻璃',lo+.039,hi-.039,(sill+head)/2,.012,head-sill-.075,'pane',side,bevel=0)
        lights=max(2,round(width/1.22))
        for i in range(1,lights):
            u=lo+width*i/lights
            piece('木窗中梃',u-.022,u+.022,(head+sill)/2,.112,head-sill,'creamware',side)
        transom=head-min(.40,(head-sill)*.32)
        piece('亮窗横梃',lo,hi,transom,.11,.045,'creamware',side)
        inside=.067 if side in ('north','west') else -.067
        u=lo+width/lights
        piece('青铜窗扣',u-.010,u+.063,sill+(head-sill)*.36,.042,.060,'cedar',side,inside)

    def door(name,a,b,y,tone):
        studio.doorway(name,a,b,y,f.materials[tone])
        for x in (a,b):
            f.block('门柱 · 延长',x,y,2.335,.112,.20,.42,'maple')
        mid=(a+b)/2
        f.block('门楣 · '+name,mid,y,2.60,b-a+.16,.235,.16,'maple')
        f.block('门楣嵌板 · '+name,mid,y,2.815,b-a+.13,.165,.28,tone)
        f.block('门套压顶 · '+name,mid,y,2.999,b-a+.18,.225,.09,'maple')
        for sign in (1,-1):
            obj=studio.plaque('门牌 · '+name,mid,y+sign*.086,2.805,name,f.materials['creamware'],.195)
            if sign<0:obj.rotation_euler.z=pi

    # One shared slab, two rows of bays, one longitudinal circulation axis.
    f.block('矩形基座',(WEST+EAST)/2,(NORTH+SOUTH)/2,-.209,EAST-WEST+.12,SOUTH-NORTH+.12,.38,'walnut',bevel=.075)
    def floor(name,xa,xb,ya,yb,color):
        f.block(name+' · 楼板',(xa+xb)/2,(ya+yb)/2,-.056,xb-xa,yb-ya,.105,color)
    for north,bays in ((True,NORTH_BAYS),(False,SOUTH_BAYS)):
        back,front=(NORTH,HALL_NORTH) if north else (SOUTH,HALL_SOUTH)
        ya,yb=sorted((front,back))
        start=WEST
        for bay in bays:
            stop=bay.end
            floor(bay.name,start,stop,ya,yb,bay.floor)
            wall(bay.name+'外墙','north' if north else 'south','x',start,stop,back,bay.paint,bay.trim,bay.window)
            a,b=bay.door
            for tag,l,r in [('左',start,a),('右',b,stop)]:
                wall(bay.name+'门'+tag,'south' if north else 'southWing','x',l,r,front,bay.paint,bay.trim)
            door(bay.name,a,b,front,bay.trim)
            side_window=(3.08,3.92,.84,2.65) if bay.name=='会客厅' else None
            wall(bay.name+'西墙','west','y',ya,yb,start,bay.paint,bay.trim,side_window)
            start=stop
        end_window=(3.95,3.19,.81,2.67) if north else (11.39,3.22,.84,2.65)
        wall(bays[-1].name+'东墙','east','y',ya,yb,EAST,bays[-1].paint,bays[-1].trim,end_window)
    f.block('廊板缝底',(WEST+EAST)/2,HALL_CENTER,-.066,EAST-WEST,HALL_SOUTH-HALL_NORTH,.092,'rug')
    edges=(HALL_NORTH,6.64,7.02,7.40,7.78,8.16,8.54,HALL_SOUTH)
    for y1,y2 in zip(edges,edges[1:]):
        f.block('通廊木地板',(WEST+EAST)/2,(y1+y2)/2,-.049,EAST-WEST,y2-y1-.010,.084,'sand',bevel=.004)
    wall('西廊尽头','west','y',HALL_NORTH,HALL_SOUTH,WEST,'linen','cedar')
    for a,b in ((HALL_NORTH,6.57),(8.63,HALL_SOUTH)):
        wall('东侧入口','east','y',a,b,EAST,'plaster','cedar')
    for y in (6.57,8.63):
        f.block('入口木门套',EAST,y,1.35,.26,.12,2.70,'cedar')
    f.block('入口木门楣',EAST,HALL_CENTER,2.82,.27,2.20,.32,'cedar')
    # The ceiling is present in the eye-level entrance view and lifts off for the model views.
    lid=bpy.data.objects.new('入口视点廊顶',None)
    lid['hallCeiling']=True
    f.scene.collection.objects.link(lid)
    def mounted(obj):
        obj.parent=lid
    mounted(f.block('走廊亚麻顶',(WEST+EAST)/2,HALL_CENTER,3.08,EAST-WEST,2.70,.11,'linen'))
    for x in (-5.2,-1.5,2.2,5.9,9.6):
        mounted(f.block('廊顶横木',x,HALL_CENTER,2.98,.10,2.70,.12,'maple'))
        at=lambda z:studio.point(x,HALL_CENTER,z)
        mounted(f.rod('吸顶灯边',at(2.89),at(2.94),.165,'cedar',vertices=28))
        mounted(f.rod('吸顶灯罩',at(2.86),at(2.90),.14,'creamware',vertices=28))
