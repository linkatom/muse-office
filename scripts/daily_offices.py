"""Physical display mounts and the west office in the web edition of the studio."""
from math import atan2
import bpy
from mathutils import Vector
import build_studio_delivery as studio


def web_point(v):
    return [round(v.x,5),round(v.z,5),round(-v.y,5)]


def enlarge_monitors(scene):
    displays=[]
    for role,tone,site in [('green','pine','bilibili'),('blue','denim','anywhere'),('gray','slate','github')]:
        desk=scene.objects['工位 · '+tone]
        for part in desk.children:
            if not part.name.startswith(('屏面','显示器','屏架','屏脚')):continue
            left=part.location.x>-.4
            part.location.x=-.045 if left else -1.50
            part.location.y+=.13
            if part.name.startswith('屏架'):
                part.location.y-=.055
                part.scale.z=1.55;part.location.z+=.080
            if not part.name.startswith(('屏面','显示器')):continue
            part.scale.x=1.48;part.scale.z=1.48;part.location.z=1.56
            if part.name.startswith('屏面'):
                bpy.context.view_layer.update()
                face=part.matrix_world@Vector((0,.0070,0))
                normal=part.matrix_world.to_quaternion()@Vector((0,1,0))
                displays.append(dict(role=role,kind='launch' if left else 'page',site=site,
                    center=web_point(face),width=.90*1.48,height=.512*1.48,yaw=atan2(normal.x,-normal.y)))
    return displays


def west_office(scene):
    studio.s=scene
    m={k:bpy.data.materials[k] for k in ['maple','ash','oat','cream','ink','denim','blue','pine','sage',
       'slate','grey','clay','gold','felt','paper','walnut','rug','sand','glass']}
    studio.M=m
    studio.font=next(o.data.font for o in scene.objects if o.type=='FONT' and o.data.font.name!='Bfont')
    block=studio.block
    studio.rug('办公区织毯',-4.53,11.58,3.67,2.47,m['felt'])
    block('个人书桌',-4.57,11.48,.86,2.43,.97,.12,m['maple'],.065)
    for x in (-5.48,-3.66):
        block('书桌侧架',x,11.48,.423,.12,.76,.80,m['walnut'],.023)
    block('书写毡',-4.51,11.53,.93,1.49,.63,.019,m['felt'],.018)
    block('随手记封皮',-4.63,11.55,.956,.59,.40,.035,m['clay'])
    block('随手记纸页',-4.63,11.55,.980,.55,.37,.018,m['paper'])
    block('木铅笔',-4.15,11.57,.964,.026,.37,.027,m['walnut'],.007)
    block('个人座椅',-4.64,12.37,.443,.88,.75,.22,m['clay'],.09)
    block('个人座椅靠背',-4.64,12.69,.76,.88,.15,.65,m['clay'],.07)
    for x in (-4.92,-4.36):
        for y in (12.12,12.60):block('座椅木脚',x,y,.19,.09,.09,.37,m['walnut'])
    studio.pot(-6.47,12.46,0,1.16)
    block('大屏木框',-5.06,9.065,1.44,3.56,.14,2.06,m['walnut'],.055)
    block('大屏面板',-5.06,9.15,1.44,3.44,.055,1.99,m['ink'],.032)
    return dict(role='owner',kind='directory',center=web_point(studio.point(-5.06,9.181,1.44)),
                width=3.36*studio.K,height=1.90,yaw=0)
