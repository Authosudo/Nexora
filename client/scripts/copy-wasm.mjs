import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');
const src = path.join(clientRoot, 'node_modules', '@mlightcad', 'libredwg-web', 'wasm', 'libredwg-web.wasm');
const destDir = path.join(clientRoot, 'public', 'wasm');
const dest = path.join(destDir, 'libredwg-web.wasm');

if (fs.existsSync(src)) {
  fs.mkdirSync(destDir, { recursive: true });
  const srcStat = fs.statSync(src);
  const needsCopy = !fs.existsSync(dest) || fs.statSync(dest).size !== srcStat.size;
  if (needsCopy) {
    fs.copyFileSync(src, dest);
    console.log(`[copy-wasm] Copied libredwg-web.wasm (${(srcStat.size / 1024 / 1024).toFixed(2)} MB) to public/wasm/`);
  }
} else {
  console.warn('[copy-wasm] Warning: @mlightcad/libredwg-web WASM not found at', src);
}
