import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const membership = readFileSync(new URL('../cloud-membership.js', import.meta.url), 'utf8');

function slice(source, start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  assert(first >= 0 && last > first);
  return source.slice(first, last);
}

function storage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}

async function tickUntil(predicate) {
  for (let i = 0; i < 50 && !predicate(); i++) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

function cloud(overrides = {}) {
  const context = { AbortController, AbortSignal, Event, TextEncoder,
    crypto: webcrypto, localStorage: storage(), sessionStorage: storage(),
    setTimeout, clearTimeout, dispatchEvent() {}, location: { hostname: 'localhost' },
    document: { readyState: 'loading', addEventListener() {} }, ...overrides };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(membership.replace(/\n\}\)\(\);\s*$/, `
    API = 'https://test.invalid';
    status = refresh = refreshButtons = function() {};
    window.audit = { pushProfile, markResetWallpaper, wallDirtyMatches,
      mockProfile() {
        encryptProfile = async data => data;
        deriveFileSecret = async () => new Uint8Array(32);
        ensureMasterKey = () => {};
      },
      authenticate, signOutCloud, mergeData, hookWrites, flushPendingWalls,
      pushDirtyLocalWall, setSession(owner) {
        token = 'cookie'; cloudAddress = owner; profileKey = {};
        profileKeyVerified = true;
        window.__dewebLiveWalletAddress = owner;
      },
      clearProfileKey() {
        profileKey = null; profileSalt = ''; fileSecretKey = null;
        profileKeyVerified = false;
      },
      setUnverifiedKey() { profileKey = {}; profileKeyVerified = false; },
      getProfileKey() { return profileKey; },
      setAskPassword(fn) { askPassword = fn; },
      setDeriveProfileKey(fn) { deriveProfileKey = fn; },
      setDeriveFileSecret(fn) { deriveFileSecret = fn; },
      invalidateProfileSession, hydrateRemote, unlockRemoteProfile,
      isSignedIn() { return !!token; },
      mockEncryption() {
        dataUrlBlob = () => ({type:'image/png', size:1});
        encryptWall = async () => ({ct:new Uint8Array([1])});
        ensureMasterKey = () => new Uint8Array(32);
      }
    };
  })();`), context);
  return context;
}

test('web shortcut identity preserves path, query, fragment and port', () => {
  const parts = new Function(slice(html, 'var MAX_APP_NAME', 'function appFromName') + '\nreturn webAppParts;')();
  for (const [a, b] of [['/Path', '/path'], ['/x?x=A', '/x?x=a'], ['/#A', '/#a'], [':8443/', '/']]) {
    const first = parts('https://example.com' + a);
    const second = parts('https://example.com' + b);
    assert.notEqual(first.key, second.key);
    assert.notEqual(first.name, second.name);
  }
});

test('cloud and local folder merges use the same edit and deletion rules', () => {
  const context = cloud();
  vm.runInContext(slice(html, 'function removedStamp(', 'function switchProfile(') +
    slice(html, 'function cleanTsMap(', 'function saveFoldersRemoved(') +
    "\nvar LWW_MIRROR_PREFIX = '~lww:';", context);
  const first = {folders: [{id:'f', name:'old', apps:['a'], updatedAt:10}, {id:'empty', name:'empty', apps:[]}]};
  const second = {folders: [{id:'f', name:'new', apps:[], updatedAt:20}], foldersRemoved:{f:15}};
  const deleted = {foldersRemoved:{f:20}};
  for (const merge of [context.mergeLocalProfiles, context.audit.mergeData]) {
    assert.equal(JSON.stringify(merge(first, second).folders), JSON.stringify(merge(second, first).folders));
    assert.equal(merge(first, second).folders.find(f => f.id === 'f').name, 'new');
    assert.equal(merge(first, second).folders.find(f => f.id === 'empty').apps.length, 0);
    assert.equal(merge(second, deleted).folders.length, 0);
    const tie = {folders: [{id:'f', name:'other', apps:[], updatedAt:20}]};
    assert.equal(JSON.stringify(merge(second, tie).folders), JSON.stringify(merge(tie, second).folders));
  }
});

test('legacy device folders are imported only into the last active profile', () => {
  const localStorage = storage();
  localStorage.setItem('active', 'a');
  localStorage.setItem('profile:a', '{"apps":[]}');
  localStorage.setItem('profile:b', '{"folders":[{"id":"other-wallet"}]}');
  localStorage.setItem('folders', '[{"id":"legacy","name":"Empty","apps":[]},{"id":"deleted"}]');
  localStorage.setItem('folder-tombstones', '{"deleted":100}');
  const context = vm.createContext({localStorage, storageWriteFailed(error) { throw error; }});
  vm.runInContext(`var K_ACTIVE='active', K_PROFILE='profile:', K_FOLDERS='folders',
      K_FOLDERS_REMOVED='folder-tombstones';\n` +
    slice(html, 'function profileKey(', 'function cleanTsMap(') +
    slice(html, 'function readProfile(', 'function hasWalletProfiles(') +
    slice(html, 'function migrateLegacyFolders(', 'function loadAll(') +
    slice(html, 'function lwwStamp(', 'function enforceLwwDeletions(') +
    '\nmigrateLegacyFolders(); migrateLegacyFolders();', context);
  const a = JSON.parse(localStorage.getItem('profile:a'));
  assert.deepEqual(a.folders.map(folder => folder.id), ['legacy']);
  assert.deepEqual(a.foldersRemoved, {deleted:100});
  assert.deepEqual(JSON.parse(localStorage.getItem('profile:b')).folders, [{id:'other-wallet'}]);
  assert.equal(localStorage.getItem('folders'), null);
});

test('unlockRemoteProfile discards a key when the wallet changes during the password box', async () => {
  const context = cloud();
  let releasePassword;
  context.audit.setAskPassword(() => new Promise(resolve => { releasePassword = resolve; }));
  context.audit.setDeriveProfileKey(async () => ({ fake: true }));
  context.audit.setDeriveFileSecret(async () => new Uint8Array(32));
  context.audit.setSession('0xa');
  context.audit.clearProfileKey();
  const pending = context.audit.unlockRemoteProfile({
    tape: { manifest: {} },
    kdf: { salt: 'salt', iterations: 210000 },
  });
  context.audit.setSession('0xb');
  context.audit.clearProfileKey();
  context.audit.invalidateProfileSession();
  releasePassword('password');
  await assert.rejects(pending, /云账号已切换/);
  assert.equal(context.audit.getProfileKey(), null);
});

test('stale profile read cannot expire a newly established session', async () => {
  const context = cloud();
  context.audit.setSession('0xa');
  context.audit.mockProfile();
  let rejectRead;
  context.DeWEBTapeDirect = {
    readProfile() { return new Promise((_, reject) => { rejectRead = reject; }); },
  };
  const pending = context.audit.hydrateRemote({ tape: { manifest: {} } });
  await tickUntil(() => !!rejectRead);
  context.audit.setSession('0xb');
  context.audit.invalidateProfileSession();
  rejectRead({ status: 401 });
  await assert.rejects(pending, /已取消旧读取/);
  assert.equal(context.audit.isSignedIn(), true);
});

test('stale successful profile read does not mutate its remote object', async () => {
  const context = cloud();
  context.audit.setSession('0xa');
  context.audit.mockProfile();
  let resolveRead;
  context.DeWEBTapeDirect = {
    readProfile() { return new Promise(resolve => { resolveRead = resolve; }); },
  };
  const remote = { tape: { manifest: {} } };
  const pending = context.audit.hydrateRemote(remote);
  await tickUntil(() => !!resolveRead);
  context.audit.setSession('0xb');
  context.audit.invalidateProfileSession();
  resolveRead({ enc: 1, ciphertext: 'x' });
  await assert.rejects(pending, /已取消旧读取/);
  assert.equal(remote.data, undefined);
});

test('an unverified profile key cannot write to the cloud', async () => {
  const context = cloud();
  context.audit.setSession('0xa');
  context.audit.setUnverifiedKey();
  await assert.rejects(context.audit.pushProfile({ apps: [] }, 1), /密钥尚未验证/);
});

test('late native connect cannot resume cloud sign-in after logout', async () => {
  let requestId;
  const context = cloud({
    dewebCloudAuth: {connect(id) { requestId = id; }},
    fetch() { assert.fail('late wallet response reached the cloud'); },
  });
  const login = context.audit.authenticate();
  assert(requestId);
  await context.audit.signOutCloud();
  context.__dewebCloudAuthResult(requestId, '0xlate', '', '');
  assert.equal(await login, false);
  assert.equal(context.audit.isSignedIn(), false);
  assert.equal(context.__dewebLiveWalletAddress, '');
});

test('logout clears the server session after an in-flight verification', {timeout:3000}, async () => {
  let startVerification;
  const verificationStarted = new Promise(resolve => { startVerification = resolve; });
  let finishVerification;
  const requests = [];
  const context = cloud({
    __dewebLiveWalletAddress: 'a',
    dewebCloudAuth: {connect() {}, sign(id) { context.__dewebCloudAuthResult(id, 'a', 'signature', ''); }},
    async fetch(url) {
      const endpoint = new URL(url).pathname.replace(/^\/api/, '');
      requests.push(endpoint);
      if (endpoint === '/auth/verify') {
        await new Promise(resolve => { finishVerification = resolve; startVerification(); });
      }
      return {ok:true, text:async () => '{"nonce":"nonce"}'};
    },
  });
  const login = context.audit.authenticate();
  await verificationStarted;
  const logout = context.audit.signOutCloud();
  assert.deepEqual(requests, ['/auth/nonce', '/auth/verify']);
  finishVerification();
  await logout;
  assert.equal(await login, false);
  assert.equal(context.audit.isSignedIn(), false);
  assert.deepEqual(requests, ['/auth/nonce', '/auth/verify', '/auth/logout']);
});

test('only the wallet that selected an image can flush it', {timeout:3000}, async () => {
  const uploads = [];
  let finishWrite;
  let saved;
  let dirtyRecorded;
  const recorded = new Promise(resolve => { dirtyRecorded = resolve; });
  const localStorage = storage();
  const store = localStorage.setItem;
  localStorage.setItem = (key, value) => {
    store(key, value);
    if (key === 'deweb.cloud.wall.dirty.a.desktop') dirtyRecorded();
  };
  const context = cloud({
    localStorage,
    wallPut(_mode, data) {
      return new Promise(resolve => { finishWrite = () => { saved = data; resolve(); }; });
    },
    wallGet: async () => saved,
    DeWEBTapeDirect: {async uploadWallpaper(_data, _mode, _meta, _token, _master, owner) { uploads.push(owner); }},
  });
  context.audit.mockEncryption();
  context.audit.hookWrites();

  const guestWrite = context.wallPut('desktop', 'data:image/png;base64,QQ==');
  context.audit.setSession('b');
  finishWrite();
  await guestWrite;
  await context.audit.flushPendingWalls();
  await context.audit.pushDirtyLocalWall('desktop');
  assert.deepEqual(uploads, []);

  context.audit.setSession('a');
  const walletWrite = context.wallPut('desktop', 'data:image/png;base64,Qg==');
  context.audit.setSession('b');
  finishWrite();
  await walletWrite;
  await context.audit.flushPendingWalls();
  await context.audit.pushDirtyLocalWall('desktop');
  assert.deepEqual(uploads, []);

  await recorded;
  context.audit.setSession('a');
  await context.audit.pushDirtyLocalWall('desktop');
  assert.deepEqual(uploads, ['a']);
});

test('browser disconnect invalidates an outstanding wallet connection', async () => {
  let approve;
  const noop = () => {};
  const context = vm.createContext({
    window:{}, walletIdentityChanged:noop, paintWallet:noop, closeWalletModal:noop,
    openWalletModal:noop, setTimeout:noop, switchProfile:owner => { context.profile = owner; },
    ethProvider:() => ({request:({method}) => method === 'eth_requestAccounts'
      ? new Promise(resolve => { approve = resolve; }) : Promise.resolve('0x38')}),
  });
  vm.runInContext(slice(html, 'var walletConnectEpoch', 'if (walletBtn){'), context);
  const connecting = context.connectWallet();
  await context.disconnectWallet();
  approve(['a']);
  await connecting;
  assert.equal(context.profile, null);
  assert.equal(context.walletUserConnected, false);
  assert.equal(context.window.__dewebWalletDisconnected, true);
});

for (const scenario of ['REGISTER_BUSY', 'FINISH_BUSY', 'REVISION_CONFLICT', 'late 401']) {
  test('profile switch cancels ' + scenario, async () => {
    const uploads = [];
    const context = cloud({
      setTimeout(callback) { context.audit.setSession('b'); callback(); },
      async fetch() {
        context.audit.setSession('b');
        return {ok:true, text:async () => '{}'};
      },
      DeWEBTapeDirect:{async uploadProfile(data, revision, token, secret, owner) {
        uploads.push(owner);
        if (uploads.length > 1) return {revision:2};
        if (scenario === 'late 401') {
          context.audit.setSession('b');
          throw {status:401};
        }
        throw {status:409, payload:{code:scenario}};
      }},
    });
    context.audit.setSession('a');
    context.audit.mockProfile();
    await assert.rejects(context.audit.pushProfile({apps:['A-only']}, 1), /云账号已切换/);
    assert.deepEqual(uploads, ['a']);
    assert(context.audit.isSignedIn());
  });
}

test('reset stores a digest only for an owned wallpaper', async () => {
  const image = 'data:image/png;base64,QQ==';
  const context = cloud({wallGet:async (mode, owner) => owner === 'a' ? image : ''});
  for (const owner of ['a','b']) {
    context.audit.setSession(owner);
    await context.audit.markResetWallpaper('desktop', owner, 0);
    assert.equal(await context.audit.wallDirtyMatches('desktop', image, owner), owner === 'a');
  }
});
