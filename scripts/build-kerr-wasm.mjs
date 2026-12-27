// Zig 0.14.1 supplies Clang + wasm-ld. No runtime libraries are linked.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const output='public/wasm/kerr-v1.wasm';
mkdirSync(new URL('../public/wasm/',import.meta.url),{recursive:true});
const result=spawnSync(process.env.ZIG || 'zig',[
  'c++','-target','wasm32-freestanding','-std=c++17','-O3','-nostdlib',
  '-fno-exceptions','-fno-rtti','-Wl,--no-entry','-Wl,--export-memory',
  '-Wl,--export=cameraData','-Wl,--export=rayData','-Wl,--export=traceBlock',
  '-Wl,--strip-all','native/kerr.cpp','-o',output
],{cwd:root,stdio:'inherit'});
if(result.error)throw result.error;
process.exitCode=result.status??1;
