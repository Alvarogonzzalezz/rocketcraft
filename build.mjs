// Builds dist/index.html: one self-contained page (engine + UI + motor data inlined).
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const engine = read('./src/engine.js').replace(/^export /gm, '');
const motors = {};
for (const f of fs.readdirSync(new URL('./motors/', import.meta.url))) if (f.endsWith('.eng')) motors[f.replace('.eng', '')] = read('./motors/' + f);
let html = read('./src/ui.html')
  .replace('/*MOTORS*/', () => JSON.stringify(motors))
  .replace('/*ENGINE*/', () => engine)
  .replace('<script src="ui.js"></script>', () => '<script>\n' + read('./src/ui.js') + '\n</script>');
fs.mkdirSync(new URL('./dist/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('./dist/index.html', import.meta.url), html);
// GitHub Pages serves the /docs folder
fs.mkdirSync(new URL('./docs/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('./docs/index.html', import.meta.url), html);
console.log('dist/index.html', (html.length / 1024).toFixed(1), 'KB');
