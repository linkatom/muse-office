"""Assemble the synchronized Cycles views using Pillow, then encode with Blender.

Use the same MUSE_WALK_FRAMES directory as build_muse_walk.py. Run once with
system Python and once with Blender --background --python to encode the MP4.
"""
import os
import tempfile
from pathlib import Path


OUT = Path(__file__).resolve().parents[1] / 'studies' / 'muse-chief' / 'walk'
TMP = Path(os.environ.get('MUSE_WALK_FRAMES', Path(tempfile.gettempdir()) / 'muse-walk-frames'))
FPS = 24
COUNT = 32
SIZE = (944, 572)


def assemble():
    from PIL import Image

    frames = []
    for index in range(COUNT):
        frame = Image.new('RGB', SIZE)
        for col, view in enumerate(('quarter','side')):
            name = TMP / f'{view}-{2*index+1:04d}.png'
            with Image.open(name) as render:
                panel = render.crop((54,4,526,576))
            frame.paste(panel,(col*472,0))
        frame.save(TMP / f'walk-{index:03d}.png')
        frames.append(frame)
    durations = [round(1000*(i+1)/FPS)-round(1000*i/FPS) for i in range(COUNT)]
    frames[0].save(OUT/'muse-walk.webp', save_all=True, append_images=frames[1:],
                   duration=durations, loop=0, quality=89, method=5)


def encode(bpy):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = SIZE
    scene.render.resolution_percentage = 100
    scene.render.fps = FPS
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    editor = scene.sequence_editor_create()
    strip = editor.strips.new_image('小步走 · 跟拍',str(TMP/'walk-000.png'),1,1)
    # Three uninterrupted repeats also make the standalone movie easy to watch.
    for index in range(1,COUNT*3):
        strip.elements.append(f'walk-{index%COUNT:03d}.png')
    scene.frame_start, scene.frame_end = 1, COUNT*3
    scene.render.image_settings.media_type = 'VIDEO'
    scene.render.image_settings.file_format = 'FFMPEG'
    scene.render.ffmpeg.format = 'MPEG4'
    scene.render.ffmpeg.codec = 'H264'
    scene.render.ffmpeg.constant_rate_factor = 'HIGH'
    scene.render.ffmpeg.audio_codec = 'NONE'
    scene.render.filepath = str(OUT/'muse-walk.mp4')
    bpy.ops.render.render(animation=True)


if __name__ == '__main__':
    try:
        import bpy
    except ModuleNotFoundError:
        assemble()
    else:
        encode(bpy)
