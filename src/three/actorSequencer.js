// Frames refer to exported poses. Each actor owns a clock, including while idle.
// A guard can hold the last pose until another actor releases a shared resource.
export class ActorSequencer {
  constructor(clips, initial, onEvent) {
    this.clips = clips;
    this.onEvent = onEvent;
    this.play(initial);
  }

  play(name) {
    const clip = this.clips[name];
    if (!clip || clip.end <= clip.start) throw new Error('无效动作 ' + name);
    this.name = name;
    this.frame = clip.start;
    this.finished = false;
  }

  step(seconds, fps) {
    const clip = this.clips[this.name];
    const before = this.frame;
    const advance = seconds * fps;
    const after = Math.min(clip.end, before + advance);
    this.frame = after;
    for (const [frame, event] of clip.markers ?? []) {
      if (before < frame && after >= frame) this.onEvent(event);
    }
    if (after < clip.end) return;
    if (clip.loop) {
      this.frame = clip.start + (before + advance - clip.end) % (clip.end - clip.start);
    } else {
      this.finished = true;
    }
  }
}
