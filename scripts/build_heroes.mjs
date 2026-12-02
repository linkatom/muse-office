import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function findBlender() {
  const base = 'C:\\Program Files\\Blender Foundation';
  if (!fs.existsSync(base)) throw new Error('Blender not found');
  const dirs = fs.readdirSync(base).sort().reverse();
  for (const d of dirs) {
    const exe = path.join(base, d, 'blender.exe');
    if (fs.existsSync(exe)) return exe;
  }
  throw new Error('blender.exe not found');
}

const blender = findBlender();
execFileSync(blender, ['--background', '--python', 'scripts/build_studio_heroes.py'], {
  stdio: 'inherit',
});
