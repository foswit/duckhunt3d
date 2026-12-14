#!/usr/bin/env node
// Bundles src/ + vendor/ into one self-contained dist/index.html (no network, no assets).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const ORDER = [
  'vendor/three.min.js', 'vendor/Pass.js', 'vendor/CopyShader.js', 'vendor/LuminosityHighPassShader.js',
  'vendor/EffectComposer.js', 'vendor/RenderPass.js', 'vendor/ShaderPass.js', 'vendor/UnrealBloomPass.js',
  'src/scene3d.js', 'src/land.js', 'src/sfx.js', 'src/music.js', 'src/game3d.js'
];
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const scripts = ORDER.map((f) => '<script>\n' + read(f).replace(/<\/script/gi, '<\\/script') + '\n</script>').join('\n');
const html = read('src/template.html').replace('/*SCRIPTS*/', () => scripts);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'index.html'), html);
console.log('built dist/index.html (' + Math.round(html.length / 1024) + ' KB)');
