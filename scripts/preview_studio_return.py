"""Present the return task. Keep placement, doorway clearance and standing up in one shot."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json,sys,subprocess
import bpy
sys.path.insert(0,str(Path(__file__).resolve().parent))
from preview_studio_delivery import encode, OUT


def render():
    s=bpy.context.scene;e=json.loads(s['触发记录'])
    for m in s.timeline_markers:m.camera=None
    blue='指挥室 · 交接';green='创作室 · 起身取稿';hall='走廊 · 两扇门'
    take=e['sender.took'];enter=e['sender.enteredRoom'];put=e['paper.onTray']
    clear=e['handoff.clear'];rise=e['receiver.depart'];got=e['receiver.took']
    # Each edit takes off or lands on a different camera. The essential handoff plays continuously.
    shots=[
        (blue,24,e['sender.depart']+61,'指挥室  ·  审稿完成，蓝衣起身',1.2),
        ('指挥室 · 取稿近景',take-27,take+37,'蓝衣取走带签批标记的分镜稿',1),
        (hall,e['sender.leftRoom']-25,enter-7,'公共走廊  ·  蓝衣前往创作室',1.45),
        (green,enter-6,rise+56,'',1.32),
        (green,rise+57,got-42,'创作室  ·  绿衣绕过桌子去交接盘',1.42),
        ('创作室 · 取稿近景',got-41,min(got+55,s.frame_end),'绿衣取走同一份审阅稿',1),
    ]
    fps=24;s.render.engine='BLENDER_EEVEE';s.eevee.taa_render_samples=8
    s.render.resolution_x=768;s.render.resolution_y=508;s.render.resolution_percentage=100
    s.render.image_settings.file_format='JPEG';s.render.image_settings.quality=94;s.render.use_persistent_data=True
    captions=[];arrival_frame=0
    with TemporaryDirectory(prefix='muse-return-film-') as tmp:
        folder=Path(tmp)
        for cam,start,end,label,speed in shots:
            if start==enter-6:arrival_frame=len(captions)
            f=start;s.camera=s.objects[cam]
            while f<=end:
                s.frame_set(int(f),subframe=f%1)
                s.render.filepath=str(folder/f'{len(captions):05d}.jpg');bpy.ops.render.render(write_still=True)
                if label:caption=label
                elif f<put:caption='蓝衣进门送稿，绿衣继续用电脑'
                elif f<clear:caption='稿件已放好  ·  绿衣继续工作'
                elif f<rise:caption='蓝衣已让开门口'
                else:caption='绿衣结束手头操作，起身取件'
                captions.append(caption)
                rate=1 if any(abs(f-v)<25 for v in (put,rise,got)) else speed
                f+=s.render.fps/fps*rate
        movie=OUT/'三室工作室·蓝衣退稿.mp4'
        encode(folder,captions,fps,movie)
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-ss',str(arrival_frame/fps),
            '-i',str(movie),'-vf','fps=14,scale=640:-2','-c:v','libwebp_anim','-quality','79',
            '-loop','0','-an',str(OUT/'蓝衣退稿·绿衣取件.webp')],check=True)


if __name__=='__main__':render()
