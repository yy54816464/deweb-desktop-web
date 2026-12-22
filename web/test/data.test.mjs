import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Regression tests for the Web app's URL naming and LWW/mirror merge rules.
// Run with: node web/test/data.test.mjs
const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(here, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

function slice(startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker);
  if (start < 0 || end <= start) throw new Error('cannot locate ' + startMarker);
  return html.slice(start, end);
}

const nameCode = slice('var MAX_APP_NAME', 'function appFromName');
const lwwCode = slice('function lwwStamp(', 'function mergeLocalProfiles(');
const prelude = 'var installed={},aliases={},hidden={},deskPos={},folders=[],' +
  'hiddenTs={},aliasesTs={},deskPosTs={},installedTs={},foldersRemoved={},' +
  "LWW_MIRROR_PREFIX='~lww:';\n";
const api = new Function(prelude + nameCode + '\n' + lwwCode +
  '\nreturn { MAX_APP_NAME, webAppParts, limitAppName, mergeLwwField, lwwMirrorMaps, absorbLwwMirror, enforceLwwDeletions, hiddenTs, installedTs, foldersRemoved, hidden, installed, getFolders: function(){ return folders; } };')();

let failed = 0;
function check(name, cond) {
  if (!cond) { failed++; console.log('FAIL ' + name); }
  else console.log('PASS ' + name);
}

const a = api.webAppParts('https://example.com/a');
const b = api.webAppParts('https://example.com/b');
const q1 = api.webAppParts('https://example.com/a?x=1');
const q2 = api.webAppParts('https://example.com/a?x=2');
const h1 = api.webAppParts('https://example.com/#/one');
const h2 = api.webAppParts('https://example.com/#/two');
check('same host different path has different name', a.name !== b.name);
check('same host different path has different key', a.key !== b.key);
check('query variants are distinct', q1.name !== q2.name && q1.key !== q2.key);
check('hash routes are distinct', h1.name !== h2.name && h1.key !== h2.key);
check('www is normalized', api.webAppParts('https://www.example.com/a').key === a.key);

const long = api.webAppParts('https://example.com/' + 'x'.repeat(400));
check('long name is capped', long.name.length <= api.MAX_APP_NAME);
const mirrorKey = '~lww:' + 'installed' + ':' + long.name;
check('mirror key stays under old 200 cap', mirrorKey.length < 200);

// A newer negative mirror event must beat a stale positive value.
const localMaps = { hiddenTs: { x: 100 }, aliasesTs: {}, deskPosTs: {}, installedTs: {}, foldersRemoved: {} };
const remoteRemoved = { '~lww:hidden:x': -200 };
api.absorbLwwMirror(remoteRemoved, localMaps);
const merged = api.mergeLwwField({ x: 1 }, { x: 1 }, { x: -200 }, localMaps.hiddenTs);
check('absorb-before-merge deletes stale value', merged.values.x === undefined && merged.ts.x === -200);

api.hidden.x = 1; api.hiddenTs.x = -300;
api.installed.y = 1; api.installedTs.y = -300;
api.getFolders().push({ id: 'f1' }); api.foldersRemoved.f1 = 1;
api.enforceLwwDeletions();
check('enforce removes negative hidden values', api.hidden.x === undefined);
check('enforce removes negative installed values', api.installed.y === undefined);
check('enforce drops tombstoned folders', api.getFolders().length === 0);

if (failed) { console.log('FAILED ' + failed); process.exit(1); }
console.log('ALL WEB DATA TESTS PASS');
