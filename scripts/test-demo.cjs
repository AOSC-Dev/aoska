const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { buildDemo } = require('./build-demo.cjs');
const demo = require('../src/fixtures/demo.json');

exports.runDemoTests = async function runDemoTests(outDir) {
  const { createAsmrCatalog } = require(path.join(outDir, 'utils/asmr.js'));
  const { createStubPackageManager } = require(path.join(outDir, 'utils/pmStub.js'));
  const { createPackageOperationFlow } = require(path.join(outDir, 'utils/pmOperations.js'));
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'aoska-demo-test-'));
  try {
    buildDemo(output);
    const manifest = JSON.parse(fs.readFileSync(path.join(output, 'manifest.json')));
    for (const file of manifest.files) {
      const data = fs.readFileSync(path.join(output, file.path));
      assert.equal(data.length, file.bytes);
      assert.equal(createHash('sha256').update(data).digest('hex'), file.sha256);
    }
    buildDemo(output);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(output, 'manifest.json'))), manifest);
    const root = 'https://demo.invalid/v1/';
    const catalog = createAsmrCatalog(root, async url => JSON.parse(fs.readFileSync(path.join(output, url.slice(root.length)))));
    const pm = createStubPackageManager({ durationMs: 0 });
    const index = JSON.parse(fs.readFileSync(path.join(output, 'index.json')));
    for (const entry of index.apps) {
      assert.equal(entry.external, false);
      assert.deepEqual(entry.installer_kinds, ['aosc-repository']);
      assert.deepEqual(entry.package_refs, [entry.id]);
      for (const name of entry.package_refs) {
        assert.equal((await pm.packageState(name)).aoskaManageable, entry.entry_type === 'application');
      }
    }
    const cards = await catalog.cards('zh-CN');
    assert.equal(cards.length, demo.packages.length);
    for (const card of cards) {
      const pkg = await pm.packageState(card.id);
      assert.equal(pkg.aoskaManageable, card.entryType === 'application');
      assert.equal(pkg.isSystem, card.entryType === 'system-package');
      assert.equal(pkg.openable, false);
      assert.equal('candidateInstalledSize' in pkg, false);
      if (card.entryType === 'application') {
        const detail = await catalog.detail(card.id, 'zh-CN');
        assert.deepEqual(detail.packageNames, [pkg.name]);
        assert.equal(detail.name, pkg.displayName);
        assert.equal(pkg.catalogName, card.id);
        assert.deepEqual(detail.disclosures, { runtime: 'native', availability: 'unverified' });
        assert.deepEqual(detail.screenshots, []);
        const hero = fs.readFileSync(path.join(output, detail.hero.slice(root.length)), 'utf8');
        const iconBytes = fs.readFileSync(path.join(output, detail.icon.slice(root.length)));
        assert.ok(hero.includes(iconBytes.toString('base64')));
        for (const url of [detail.icon, detail.hero, ...detail.screenshots.map(shot => shot.url)]) {
          assert.ok(manifest.files.some(file => root + file.path === url));
        }
      }
    }
    await assert.rejects(catalog.detail('glibc', 'zh-CN'), /system packages/);
    assert.equal(fs.existsSync(path.join(output, 'apps/glibc.json')), false);
    const home = await catalog.homepage('zh-CN');
    assert.deepEqual(home.banners.map(banner => banner.target.app), ['firefox', 'vlc']);
    assert.deepEqual(home.essentials.apps.map(app => app.id), ['firefox', 'vlc', 'gimp']);
    assert.equal(home.guides.items.length, 1);
    assert.equal(await pm.storageSummary(), null);
    assert.equal((await pm.packageState('missing')).action.primary, 'none');
    const caps = (await pm.capabilities()).capabilities;
    for (const unsupported of ['query.installed.v1', 'storage.summary.v1', 'desktop.launch.v1', 'operation.cancel.v1']) {
      assert.ok(!caps.includes(unsupported));
    }
    for (const method of ['planInstall', 'startInstall', 'planUpdate', 'startUpdate', 'planRemove', 'startRemove']) {
      await assert.rejects(pm[method](['glibc']), /read-only/);
      await assert.rejects(pm[method](['missing']), /read-only/);
    }
    const state = { plan: null, activeOperation: null, busy: false, submitting: false, error: '' };
    const flow = createPackageOperationFlow(pm, state, async () => {});
    await flow.prepare('update', ['firefox']);
    assert.deepEqual(state.plan.packages, ['firefox']);
    assert.deepEqual(state.plan.install.map(pkg => pkg.name), ['firefox', 'glibc']);
    assert.equal(state.plan.totalDownloadSize, 227871652);
    assert.equal(state.plan.diskSizeDelta, (355296 - 350660) * 1024);
    assert.deepEqual(state.plan.install.map(pkg => pkg.installedSize), [355296 * 1024, 285936 * 1024]);
    assert.equal((await pm.packageState('glibc')).currentVersion, '1:2.44-1');
    assert.equal((await pm.tumUpdates())[0].is_security, false);
    await flow.confirm();
    assert.deepEqual(state.activeOperation.packages, ['firefox', 'glibc']);
    assert.equal((await pm.operationStatus(state.activeOperation.id)).state, 'succeeded');
    assert.equal((await pm.packageState('firefox')).currentVersion, '161.0');
    assert.equal((await pm.packageState('firefox')).installedSize, 355296 * 1024);
    assert.equal((await pm.packageState('glibc')).currentVersion, '1:2.44-2');
    assert.deepEqual((await pm.listUpdates()).packages, []);
    assert.deepEqual(await pm.tumUpdates(), []);
    assert.equal((await pm.updateSummary()).total, 0);
    const removePlan = await pm.planRemove(['firefox']);
    assert.equal(removePlan.diskSizeDelta, -355296 * 1024);
    assert.equal(removePlan.totalDownloadSize, 0);
    assert.deepEqual(removePlan.remove.map(pkg => pkg.name), ['firefox']);
    const removal = await pm.startRemove(['firefox']);
    await pm.operationStatus(removal.id);
    assert.equal((await pm.packageState('glibc')).installed, true);
    assert.equal((await pm.packageState('firefox')).aoskaManageable, true);
    assert.equal((await pm.packageState('firefox')).installedSize, undefined);
    assert.deepEqual((await pm.planInstall(['vlc'])).install.map(pkg => pkg.name), ['vlc']);

    const fresh = createStubPackageManager({ durationMs: 0 });
    const vlcPlan = await fresh.planInstall(['vlc']);
    assert.deepEqual(vlcPlan.install.map(pkg => pkg.name), ['vlc', 'glibc']);
    assert.equal(vlcPlan.totalDownloadSize, 18234572 + 72627250);
    assert.equal(vlcPlan.diskSizeDelta, 66476 * 1024);
    const install = await fresh.startInstall(['vlc']);
    await fresh.operationStatus(install.id);
    assert.equal((await fresh.packageState('vlc')).installed, true);
    assert.equal((await fresh.packageState('vlc')).installedSize, 66476 * 1024);
    assert.equal((await fresh.packageState('vlc')).openable, false);
    assert.equal((await fresh.packageState('glibc')).currentVersion, '1:2.44-2');
    assert.deepEqual(await fresh.tumUpdates(), []);
    assert.deepEqual((await fresh.listUpdates()).packages.map(pkg => pkg.name), ['firefox']);
    const full = createStubPackageManager({ durationMs: 0 });
    const fullPlan = await full.planUpdate([], true);
    assert.deepEqual(fullPlan.packages, []);
    assert.equal(fullPlan.fullUpgrade, true);
    assert.deepEqual(fullPlan.install.map(pkg => pkg.name), ['firefox', 'glibc']);
    const upgrade = await full.startUpdate([], true);
    await full.operationStatus(upgrade.id);
    assert.equal((await full.updateSummary()).total, 0);
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
  console.log('demo fixture and static ASMR integration tests passed');
};
