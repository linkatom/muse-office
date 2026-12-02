"""Render the technical workstation's independent browser action from the studio scene."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import sys
import bpy


def render():
    scene=bpy.context.scene
    start=scene['技术室切网页起始帧']
    camera=scene.objects['技术室 · 双屏近景']
    for marker in scene.timeline_markers:marker.camera=None
    scene.camera=camera;scene.render.engine='BLENDER_EEVEE'
    scene.eevee.taa_render_samples=24
    scene.render.resolution_x=864;scene.render.resolution_y=520;scene.render.resolution_percentage=100
    scene.render.use_persistent_data=True
    out=Path(__file__).resolve().parents[1]/'studies/studio-layout'
    if sys.argv[-1]=='test':
        import tempfile
        scene.frame_set(start+53);scene.render.image_settings.file_format='PNG'
        scene.render.filepath=str(Path(tempfile.gettempdir())/'muse-browser-camera.png')
        bpy.ops.render.render(write_still=True)
        return
    fps=24;count=128
    with TemporaryDirectory(prefix='muse-browser-') as tmp:
        folder=Path(tmp);scene.render.image_settings.file_format='JPEG';scene.render.image_settings.quality=96
        for i in range(count):
            frame=start-25+i*scene.render.fps/fps
            scene.frame_set(int(frame),subframe=frame%1)
            scene.render.filepath=str(folder/f'{i:04d}.jpg')
            bpy.ops.render.render(write_still=True)
        video=folder/'browser.mp4'
        subprocess.run(['ffmpeg','-v','error','-y','-framerate',str(fps),'-i','%04d.jpg',
                        '-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',
                        str(video)],cwd=folder,check=True)
        probe=subprocess.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0',
                                      '-show_entries','stream=nb_read_frames','-of','csv=p=0',str(video)])
        assert int(probe)==count
        from shutil import copyfile
        copyfile(video,out/'灰衣Muse·双屏切网页.mp4')
        subprocess.run(['ffmpeg','-v','error','-y','-i',str(video),'-vf','fps=16,scale=720:-2',
                        '-c:v','libwebp_anim','-quality','83','-loop','0','-an',
                        str(out/'灰衣Muse·双屏切网页.webp')],check=True)


if __name__=='__main__':render()
