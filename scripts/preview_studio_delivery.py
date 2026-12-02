"""Render a continuous review film and a wide still from the baked studio scene."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess, sys, math
import bpy

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'studies/studio-layout'
TITLE='三室工作室·绿衣送稿'

def event(r,name):
    return next(m.frame for m in r.animation_data.action.pose_markers if m.name==name)

def ass_time(t):
    n=round(100*t)
    return f'{n//360000}:{n//6000%60:02d}:{n//100%60:02d}.{n%100:02d}'

def corridor_preview(movie,start,end):
    # Crop the fixed hallway camera to both doors. Leave the caption band out.
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-ss',str(start),
        '-i',str(movie),'-t',str(end-start),'-vf','crop=480:330:114:96',
        '-c:v','libwebp_anim','-lossless','0','-quality','80','-loop','0','-an',
        str(OUT/'绿衣送稿·走廊转弯.webp')],check=True)

def encode(folder,captions,fps,output=None):
    header="""[Script Info]
ScriptType: v4.00+
PlayResX: 768
PlayResY: 544
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Microsoft YaHei,19,&H0036413E,&H0036413E,&H00FFFFFF,&H00FFFFFF,0,0,0,0,100,100,0,0,1,0,0,1,19,12,6,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines=[]
    start=0
    for i in range(1,len(captions)+1):
        if i==len(captions) or captions[i]!=captions[start]:
            lines.append(f'Dialogue: 0,{ass_time(start/fps)},{ass_time(i/fps)},Default,,0,0,0,,{captions[start]}')
            start=i
    (folder/'notes.ass').write_text(header+'\n'.join(lines)+'\n',encoding='utf-8-sig')
    result=folder/'review.mp4'
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-framerate',str(fps),'-i','%05d.jpg',
        '-vf','pad=768:544:0:0:color=0xf3efe6,ass=notes.ass','-c:v','libx264','-preset','fast',
        '-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(result)],cwd=folder,check=True)
    count=subprocess.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries',
        'stream=nb_read_frames','-of','csv=p=0',str(result)],text=True)
    assert int(count)==len(captions)
    import shutil
    shutil.copyfile(result,output if output is not None else OUT/(TITLE+'.mp4'))
    print('成片',len(captions),'帧',round(len(captions)/fps,2),'秒',flush=True)

def render():
    s=bpy.context.scene
    green=next(ob for ob in s.objects if ob.type=='ARMATURE' and '绿' in ob.name)
    blue=next(ob for ob in s.objects if ob.type=='ARMATURE' and '指挥' in ob.name)
    g_seat=event(green,'feet.planted');g_take=event(green,'paper.collected');placed=event(green,'paper.onTray')
    b_seat=event(blue,'feet.planted');b_take=event(blue,'paper.collected')
    corridor=event(green,'corridor.enter');turn=event(green,'corridor.turn')
    markers=sorted((m.frame,m.camera) for m in s.timeline_markers if m.camera)
    for m in s.timeline_markers:m.camera=None
    s.frame_set((corridor+turn)//2);s.camera=s.objects['全景 · 三间办公室']
    s.render.engine='CYCLES';s.cycles.samples=20;s.cycles.max_bounces=3;s.cycles.use_denoising=True
    s.render.resolution_x=1200;s.render.resolution_y=870;s.render.resolution_percentage=100
    s.render.filepath=str(OUT/'三室工作室·交接全景.png');s.render.image_settings.file_format='PNG'
    bpy.ops.render.render(write_still=True)
    if sys.argv[-1]=='still':return
    fps=24
    # Preserve the footfalls through bends. Ease the preview rate at transitions.
    details=[(g_seat-51,g_seat+4),(g_take-24,g_take+29),(placed-33,placed+25),
             (b_seat-51,b_seat+4),(b_take-28,b_take+30)]
    frames=[];f=1
    while f<s.frame_end:
        frames.append(f)
        separation=min(max(a-f,0,f-b) for a,b in details)
        u=min(1,separation/18)
        f+=s.render.fps/fps*(1+.35*u*u*(3-2*u))
    frames.append(s.frame_end)
    tags=[(1,'三间办公室'),(50,'创作室  ·  绿衣从工位起身'),(g_seat+30,'创作室  ·  走到本室交接盘'),
          (g_take-29,'创作室  ·  托起分镜稿'),(g_take+38,'绿衣出门，进入公共走廊'),
          (corridor,'公共走廊  ·  从创作室前往指挥室'),(event(green,'door.blue.enter'),'指挥室  ·  从门廊进入'),
          (placed-64,'指挥室  ·  分镜稿放入交接盘'),(placed+27,'绿衣让开，返回创作室'),
          (b_seat-53,'指挥室  ·  蓝衣从工位下来'),(b_take-32,'指挥室  ·  蓝衣取走同一份分镜稿')]
    s.render.engine='BLENDER_EEVEE';s.eevee.taa_render_samples=12
    s.render.resolution_x=768;s.render.resolution_y=508
    s.render.image_settings.file_format='JPEG';s.render.image_settings.quality=94;s.render.use_persistent_data=True
    for cam in {cam for _,cam in markers}:cam.data.ortho_scale*=1.036
    captions=[]
    with TemporaryDirectory(prefix='studio-green-blue-') as tmp:
        folder=Path(tmp)
        for idx,frame in enumerate(frames):
            s.frame_set(int(frame),subframe=frame-int(frame))
            s.camera=next(cam for t,cam in reversed(markers) if t<=frame)
            s.render.filepath=str(folder/f'{idx:05d}.jpg')
            bpy.ops.render.render(write_still=True)
            captions.append(next(label for t,label in reversed(tags) if t<=frame))
            if (idx+1)%60==0: print('预览',idx+1,'/',len(frames),flush=True)
        encode(folder,captions,fps)
        first=next(i for i,f in enumerate(frames) if f>=corridor-95)
        last=next(i for i,f in enumerate(frames) if f>=event(green,'door.blue.enter'))
        corridor_preview(OUT/(TITLE+'.mp4'),first/fps,last/fps)
if __name__=='__main__':render()

