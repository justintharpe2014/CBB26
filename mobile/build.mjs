import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const mobile = new URL('./', import.meta.url);
const game = new URL('../', mobile);
const output = new URL('www/', mobile);
const index = await readFile(new URL('index.html', game), 'utf8');
const markup = index.replace(/<!--[\s\S]*?-->/g, '');
const assets = Array.from(markup.matchAll(/\b(?:src|href)="\.\/([\w.-]+\.(?:js|css))(?:\?[^"]*)?"/g), match => match[1]);
const startup = /<script src="\.\/startup\.js(?:\?[^"]*)?"><\/script>/;
if (assets.at(-1) !== 'startup.js' || !startup.test(index)) {
  throw new Error('The football game must load startup.js last.');
}

const app = index
  .replace('<html lang="en">', '<html lang="en" class="ios-app">')
  .replace('width=device-width, initial-scale=1', 'width=device-width, initial-scale=1, viewport-fit=cover')
  .replace('</head>', '  <link rel="stylesheet" href="./ios.css">\n</head>')
  .replace(startup, '<script src="./ios-bridge.js"></script>\n$&');

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await Promise.all([
  ...assets.map(asset => copyFile(new URL(asset, game), new URL(asset, output))),
  copyFile(new URL('ios-bridge.js', mobile), new URL('ios-bridge.js', output)),
  copyFile(new URL('ios.css', mobile), new URL('ios.css', output)),
  writeFile(new URL('index.html', output), app)
]);
console.log(`Bundled ${assets.length} football game assets for iOS.`);
