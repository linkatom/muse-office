import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const RAW_DIR = path.join(ROOT, 'raw-models');
const OUT_DIR = path.join(ROOT, 'public', 'assets', 'models', 'custom');
const PREPARE_SCRIPT = path.join(ROOT, 'scripts', 'prepare_glb.py');

function findBlender() {
  const base = 'C:\\Program Files\\Blender Foundation';
  if (!fs.existsSync(base)) return null;
  const dirs = fs.readdirSync(base).sort().reverse();
  for (const d of dirs) {
    const exe = path.join(base, d, 'blender.exe');
    if (fs.existsSync(exe)) return exe;
  }
  return null;
}

fs.mkdirSync(RAW_DIR, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

const files = fs
  .readdirSync(RAW_DIR)
  .filter((f) => /\.(glb|gltf|fbx|obj)$/i.test(f));

if (files.length === 0) {
  console.log(`📂 请把网上下载或图生3D生成的 .glb/.fbx/.obj 模型放入: ${RAW_DIR}`);
  process.exit(0);
}

const blender = findBlender();
if (!blender) {
  console.error('❌ 未找到 Blender，请先安装 Blender 5.x');
  process.exit(1);
}

for (const file of files) {
  const src = path.join(RAW_DIR, file);
  const stem = file.replace(/\.[^.]+$/, '');
  const tempGlb = path.join(OUT_DIR, `${stem}.raw.glb`);
  const finalGlb = path.join(OUT_DIR, `${stem}.glb`);

  console.log(`\n🛠️ 正在用 Blender 规范化与减面: ${file}`);
  execFileSync(blender, ['--background', '--python', PREPARE_SCRIPT, '--', src, tempGlb], {
    stdio: 'inherit',
  });

  console.log(`📦 正在用 gltf-transform 压缩纹理为 WebP: ${stem}.glb`);
  execFileSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    [
      '--no-install',
      'gltf-transform',
      'optimize',
      tempGlb,
      finalGlb,
      '--compress',
      'quantize',
      '--texture-compress',
      'webp',
      '--texture-size',
      '512',
      '--simplify',
      'false',
    ],
    { stdio: 'inherit' }
  );

  if (fs.existsSync(tempGlb)) fs.unlinkSync(tempGlb);
  console.log(`✅ 处理完成: /assets/models/custom/${stem}.glb`);
}
