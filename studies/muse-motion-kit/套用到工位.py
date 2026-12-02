"""在新工位中选中 Muse 骨架，从 Blender 文本编辑器运行。空物体命名见使用说明。"""
from pathlib import Path
import sys
import bpy

editor = getattr(bpy.context.space_data, 'text', None)
filepath = bpy.path.abspath(editor.filepath) if editor and editor.filepath else __file__
folder = Path(filepath).resolve().parent
for candidate in (folder, folder.parents[1]/'scripts' if len(folder.parents)>1 else folder):
    if (candidate/'muse_motion.py').exists():
        sys.path.insert(0, str(candidate))
        break
from muse_motion import Document, Dock, Performer, Station, INPUT_SETBACK
from math import degrees


def anchor(name):
    obj=bpy.context.scene.objects.get(name)
    if obj is None or obj.type!='EMPTY':
        raise ValueError(f'缺少空物体 {name}')
    return obj


def floor_points(prefix, floor):
    points=[]
    for obj in sorted(bpy.context.scene.objects, key=lambda o:o.name):
        if obj.name.startswith(prefix+'.'):
            p=obj.matrix_world.translation.copy()
            if abs(floor-p.z)>.001:
                raise ValueError(f'{obj.name} 应放在行走地面上。')
            points.append(p)
    return points


def bake(mode='送件'):
    scene=bpy.context.scene
    rig=bpy.context.active_object
    if rig is None or rig.type!='ARMATURE':
        raise ValueError('先选中要使用动作的 Muse 骨架。')
    if mode not in ('送件','领件'):raise ValueError('模式可选送件或领件。')
    seat=anchor('Muse.Seat')
    loc=seat.matrix_world.translation
    station=Station(loc.x,loc.y,degrees(seat.matrix_world.to_euler().z),loc.z)
    def read_dock(name,on_desk=False):
        obj=anchor(name);p=obj.matrix_world.translation
        return Dock(p.x,p.y,degrees(obj.matrix_world.to_euler().z),loc.z,p.z-loc.z,desktop=on_desk)
    source=read_dock('Muse.Source')
    target=read_dock('Muse.Target',mode=='领件')
    path_to_source=floor_points('Muse.A',loc.z)
    path_to_target=floor_points('Muse.B',loc.z)
    path_to_seat=floor_points('Muse.C',loc.z)
    prop=scene.objects.get('Muse.Paper')
    if prop is None or prop.parent or prop.animation_data:
        raise ValueError('Muse.Paper 应为工作文件的独立根对象，初始没有动画。')
    if scene.render.fps/scene.render.fps_base!=30:
        raise ValueError('请把示例场景设为 30 fps，再烘焙。')
    actor=Performer(rig,station,frame=scene.frame_current,label=rig.name+' · '+mode,
                    seat_height=seat.get('seat_height',.38),keyboard_height=seat.get('keyboard_height',.842),
                    mouse_height=seat.get('mouse_height',.8635),input_setback=seat.get('input_setback',INPUT_SETBACK))
    document=Document(prop,source,frame=actor.frame)
    first=actor.frame;actor.work()
    if mode=='送件':
        actor.deliver(document,source,target,to_source=path_to_source,via=path_to_target)
        actor.return_to_seat(path_to_seat)
    else:
        actor.receive(document,source,target,to_inbox=path_to_source,to_desk=path_to_target,to_seat=path_to_seat)
    actor.work()
    scene.frame_end=max(scene.frame_end,actor.frame)
    scene.frame_set(first)
    return actor


if __name__=='__main__':
    bake('送件')

