import { gzipSync } from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { clearNodeParent, dedup, join, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

export async function packStudioGLB(path, name) {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});
  const doc = await io.read(path);
  if (name === 'room') {
    // Batch fixed furniture together, and batch each removable wall separately.
    for (const node of doc.getRoot().listNodes()) {
      const parent=node.getParentNode();
      if (node.getMesh() && parent && !parent.getExtras().wallSide && !parent.getExtras().hallCeiling) clearNodeParent(node);
    }
    await doc.transform(dedup(), join(), prune());
  }
  else if (name !== 'paper') {
    await doc.transform(weld(),simplify({simplifier:MeshoptSimplifier,ratio:.39,error:.0008}),dedup(),prune());
  }
  await doc.transform(
    textureCompress({encoder:sharp,targetFormat:'webp',quality:91,resize:[1024,1024],pattern:/^(?!.*studio-architecture).+$/i,slots:/^baseColorTexture$/}),
    textureCompress({encoder:sharp,targetFormat:'webp',lossless:true,pattern:/studio-architecture/i}),
    meshopt({encoder:MeshoptEncoder,level:'medium'}));
  return gzipSync(await io.writeBinary(doc),{level:7});
}
