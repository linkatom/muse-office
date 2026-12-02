import assert from 'node:assert/strict';
import { WindowHandoff } from '../src/three/windowHandoff.js';

for (const [creatorRate, chiefRate] of [[38,38],[21,54],[60,17]]) {
  const scene = new WindowHandoff();
  scene.submit('第一份');
  scene.submit('第二份');
  assert.equal(scene.submit('第一份'), false);
  let notices = 0;
  let previousAction = scene.chief.name;
  let watchedFromSeat = false;
  const custody = [];
  for (let i=0; i<5400; i++) {
    scene.update(1/45,creatorRate,chiefRate);
    if (scene.owner !== custody.at(-1)) custody.push(scene.owner);
    const action = scene.chief.name;
    if (action === 'notice' && previousAction !== action) {
      // A queued draft may already be on the tray as the chief finishes sitting.
      assert.ok(['review','sit'].includes(previousAction));
      assert.equal(scene.owner,'tray');
      notices++;
    }
    if (['scoot','land','approach'].includes(action)) assert.equal(scene.aisle,'chief');
    if (action === 'scoot' && previousAction !== action) assert.equal(previousAction,'notice');
    if (scene.creator.name === 'clear' && action === 'notice') watchedFromSeat = true;
    previousAction = action;
    if (scene.delivered === 2 && scene.chief.name === 'review') break;
  }
  const trip = ['creator','tray','chief','desk'];
  assert.deepEqual(custody,[...trip,...trip]);
  assert.equal(notices,2);
  assert.equal(watchedFromSeat,true);
  assert.equal(scene.creator.name,'office');
  assert.equal(scene.chief.name,'review');
  assert.equal(scene.aisle,null);
  assert.equal(scene.active,null);
  scene.reset();
  assert.equal(scene.delivered,0);
  assert.equal(scene.queue.length,0);
  assert.equal(scene.submit('第一份'),true);
}
console.log('三组独立步频均通过双稿排队、事件去重、并行动作、通道互斥和重置检查');
