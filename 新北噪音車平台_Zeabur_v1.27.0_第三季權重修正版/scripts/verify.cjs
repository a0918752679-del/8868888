'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const vendor = path.dirname(require.resolve('ntpc-browser-assets'));
const version = require('../package.json').version;
function assetPath(url) {
  const route = url.replace(/^\//, '');
  if (route.startsWith('ui/')) return path.join(root, 'portal', route.slice(3));
  if (route.startsWith('vendor/')) return path.join(vendor, route.slice(7));
  return path.join(root, 'public', route);
}

const assets = new Set();
for (const page of ['portal/index.html', 'src/index.template.html']) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  for (const [, url] of html.matchAll(/(?:src|href)="([^"#?]+\.(?:js|css|webp))"/g)) {
    assets.add(assetPath(url));
  }
}
// Leaflet also requests retina icons and the marker shadow in JavaScript.
for (const name of ['marker-icon.png', 'marker-icon-2x.png', 'marker-shadow.png', 'layers.png', 'layers-2x.png']) {
  assets.add(path.join(vendor, 'images', name));
}
for (const file of assets) {
  const bytes = fs.readFileSync(file);
  if (!bytes.length) throw Error('Empty build asset: ' + file);
  if (file.endsWith('.js')) new vm.Script(bytes.toString('utf8'), { filename: file });
  if (file.endsWith('.png') && !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    throw Error('Invalid PNG asset: ' + file);
  }
}
const versions = [...require('../quarterly/reference-history.json').versions, require('../quarterly/q3-seed.json')];
for (const v of versions) {
  if (v.rows.length !== 100 || v.rows.some((r, i) => r.rank !== i + 1)) throw Error('季度名單未通過核對');
}
for (const file of ['q1-1150401.xlsx', 'q2-1150731.xlsx', 'q3-1151031.xlsx', 'q3-1151031-v126.xlsx', 'q3-1151031-nov27.xlsx', 'q3-1151031-geo.xlsx', 'q3-1151031-initial.xlsx']) {
  fs.accessSync(path.join(root, 'quarterly/references', file));
}
console.log('Browser assets verified; three quarterly lists verified. Release ' + version);
