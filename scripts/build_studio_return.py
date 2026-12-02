"""Open the approved scene and bake a parameterized task. Blender: -- blue green."""
from pathlib import Path
import argparse,json
import sys
import bpy
from math import ceil
sys.path.insert(0,str(Path(__file__).resolve().parent))
import build_muse_motion_kit as kit
from build_studio_delivery import SCENE, OUT
from muse_delivery import DeliveryTask, studio_rooms
from muse_motion import Performer, Document

COLORS={'blue':'蓝衣','green':'绿衣','gray':'灰衣'}
RIG_KEYS={'blue':'指挥','green':'绿','gray':'信号'}
RESULT=OUT/'三室工作室·蓝衣退稿.blend'


def build(sender='blue',receiver='green',verify_only=False,ready_frame=73):
    if sender not in COLORS or receiver not in COLORS or sender==receiver or ready_frame<1:
        raise ValueError('需要两名不同的已有角色，事件发生帧须大于零。')
    bpy.ops.wm.open_mainfile(filepath=str(SCENE))
    scene=bpy.context.scene;kit.scene=scene
    scene.frame_set(1)
    scene.timeline_markers.clear()
    for key in ('技术室切网页起始帧','绿衣让出交接盘及椅侧过道','角色队列'):
        if key in scene:del scene[key]
    bpy.context.preferences.filepaths.save_version=0
    rooms=studio_rooms(scene)
    rigs={k:next(o for o in scene.objects if o.type=='ARMATURE' and tag in o.name) for k,tag in RIG_KEYS.items()}
    for rig in rigs.values():
        rig.animation_data.action.use_fake_user=False;rig.animation_data_clear()
    # The baseline's independent gray browser take belongs to the previous day.
    for kind in ('launch','page'):
        graph=bpy.data.materials['工位 · slate · '+kind].node_tree;graph.animation_data_clear()
        for n in graph.nodes:
            if n.type=='MIX_RGB':n.inputs[0].default_value=0
    pointer=scene.objects['公共网站 · 鼠标指针'];pointer.animation_data_clear();pointer.scale=(0,0,0)
    actors={k:Performer(r,rooms[k].seat,label=COLORS[k]+' · 工作文件交接') for k,r in rigs.items()}
    prop=scene.objects['工作文件 · 同一份分镜稿'];prop.animation_data_clear()
    doc=Document(prop,rooms[sender].tray)
    # The signed review tab moves with this same folder, including both handovers.
    if sender=='blue':
        ink=bpy.data.materials['denim'];cream=bpy.data.materials['paper']
        kit.box('审阅签',prop,(.245,.075,.031),(.23,.091,.008),ink,.004)
        for x,y,angle,length in [(.172,.073,-.67,.036),(.198,.079,.77,.068)]:
            tick=kit.box('审阅勾',prop,(x,y,.037),(length,.012,.004),cream,.002)
            tick.rotation_euler.z=angle
        kit.box('签批线',prop,(.282,.073,.037),(.077,.009,.004),cream,.001)
    trigger='review.completed' if sender=='blue' else 'document.ready'
    task=DeliveryTask(sender,receiver,doc,trigger)
    task.dispatch(trigger,ready_frame,actors,rooms)
    result=task.events
    scene.frame_end=actors[receiver].frame
    idle=next(actor for k,actor in actors.items() if k not in (sender,receiver))
    idle.work(ceil(scene.frame_end/72))
    for key,actor in actors.items():
        for f,event in actor.cues:kit.cue(COLORS[key]+' · '+event,f)
    for name,frame in result.items():kit.cue(name,frame)
    scene['送件人']=sender;scene['收件人']=receiver;scene['触发记录']=json.dumps(result)
    print('任务',sender,receiver,result,flush=True)
    room_cams={'blue':'指挥室 · 交接','green':'创作室 · 起身取稿','gray':'全景 · 三间办公室'}
    cameras=[(1,room_cams[sender]),(result['sender.leftRoom']-22,'走廊 · 两扇门'),
             (result['sender.enteredRoom']-15,room_cams[receiver])]
    if receiver in ('blue','green'):
        close='指挥室 · 取稿近景' if receiver=='blue' else '创作室 · 取稿近景'
        cameras.append((result['receiver.took']-42,close))
    for frame,name in cameras:kit.cue('镜头 · '+name,frame,scene.objects[name])
    scene.camera=scene.objects[room_cams[sender]];scene.frame_set(1)
    from check_studio_task import check
    check(task,actors,rooms)
    scene.frame_set(1)
    if not verify_only:
        path=RESULT if (sender,receiver)==('blue','green') else OUT/('三室工作室·'+COLORS[sender]+'送'+COLORS[receiver]+'.blend')
        bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
    return task,actors,rooms


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    cli=argparse.ArgumentParser(description='为指定的两间办公室生成送件任务。')
    cli.add_argument('sender',nargs='?',choices=COLORS,default='blue')
    cli.add_argument('receiver',nargs='?',choices=COLORS,default='green')
    cli.add_argument('--at',type=int,default=73,help='文件准备好或审阅完成的帧')
    cli.add_argument('--check-only',action='store_true',help='检查任务，无需输出场景文件')
    options=cli.parse_args(args)
    build(options.sender,options.receiver,options.check_only,options.at)
