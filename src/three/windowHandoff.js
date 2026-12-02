import { ActorSequencer } from './actorSequencer.js';

// Bind semantic actions to ranges in the approved Blender takes. Moving an
// office station requires a new route, changing workflow timing does not.
export const creatorClips = {
  office: { label: '在自己的办公室', start: 367, end: 369, loop: true },
  approach: { label: '从门口捧稿走进来', start: 1, end: 156 },
  place: { label: '放稿、收手', start: 156, end: 198, markers: [[178, 'paper.onTray']] },
  clear: { label: '转身走向门口', start: 198, end: 272, markers: [[272, 'aisle.clear']] },
  exit: { label: '出门回办公室', start: 272, end: 367 },
};
export const chiefClips = {
  review: { label: '坐在桌边审阅', start: 61, end: 133, loop: true },
  notice: { label: '转头看向稿件', start: 179, end: 201 },
  scoot: { label: '扶椅移到座边', start: 272, end: 303 },
  land: { label: '从椅边落地', start: 303, end: 329 },
  approach: { label: '走向交接盘', start: 329, end: 421 },
  take: { label: '托住纸边取稿', start: 421, end: 453, markers: [[435, 'paper.collected']] },
  return: { label: '捧稿回桌', start: 453, end: 579 },
  place: { label: '把稿子放到桌面', start: 579, end: 616, markers: [[598, 'paper.onDesk']] },
  sit: { label: '回到软椅上', start: 616, end: 708 },
};

export const deskFrame = chiefClips.place.markers[0][0];

export class WindowHandoff {
  constructor() {
    this.reset();
  }

  reset() {
    const marker = event => this.dispatch(event);
    this.creator = new ActorSequencer(creatorClips, 'office', marker);
    this.chief = new ActorSequencer(chiefClips, 'review', marker);
    this.active = null;
    this.queue = [];
    this.seen = new Set();
    this.aisle = null;
    this.owner = 'office';
    this.delivered = 0;
  }

  submit(id) {
    if (!id || this.seen.has(id)) return false;
    this.seen.add(id);
    this.queue.push(id);
    this.schedule();
    return true;
  }

  dispatch(event) {
    if (event === 'paper.onTray') {
      this.owner = 'tray';
    } else if (event === 'aisle.clear') {
      this.aisle = null;
    } else if (event === 'paper.collected') {
      this.owner = 'chief';
    } else if (event === 'paper.onDesk') {
      this.owner = 'desk';
      this.delivered++;
    }
  }

  schedule() {
    const { creator, chief } = this;
    if (creator.finished) {
      const next = { approach: 'place', place: 'clear', clear: 'exit', exit: 'office' };
      creator.play(next[creator.name]);
    }
    if (chief.finished) {
      const next = { notice: 'scoot', scoot: 'land', land: 'approach', approach: 'take', take: 'return', return: 'place', place: 'sit', sit: 'review' };
      if (chief.name !== 'notice' || !this.aisle) {
        if (chief.name === 'notice') this.aisle = 'chief';
        if (chief.name === 'place') this.aisle = null;
        chief.play(next[chief.name]);
      }
    }
    if (this.active && this.owner === 'desk' && !this.aisle) this.active = null;
    if (!this.active && this.queue.length && creator.name === 'office' && !this.aisle) {
      this.active = this.queue.shift();
      this.aisle = 'creator';
      this.owner = 'creator';
      creator.play('approach');
    }
    // A second draft may be delivered while the chief is still getting seated.
    if (chief.name === 'review' && this.owner === 'tray') chief.play('notice');
  }

  update(seconds, creatorFps = 38, chiefFps = 38) {
    // Substeps preserve signal ordering across low refresh rates and speed changes.
    while (seconds > 1e-8) {
      const step = Math.min(seconds, 1 / 120);
      this.creator.step(step, creatorFps);
      this.chief.step(step, chiefFps);
      this.schedule();
      seconds -= step;
    }
  }

  get paperFrame() {
    if (this.owner === 'office') return creatorClips.approach.start;
    if (this.owner === 'creator') return this.creator.frame;
    if (this.owner === 'chief') return this.chief.frame;
    return this.owner === 'tray' ? creatorClips.place.markers[0][0] : deskFrame;
  }
}
