const assert = require('node:assert/strict');
const path = require('node:path');

exports.runTumTests = async function runTumTests(outDir) {
  const { groupUpdates, localizedTumText } = require(path.join(outDir, 'utils/tumUpdates.js'));
  const { createTauriPackageManager } = require(path.join(outDir, 'utils/pmTauri.js'));
  const { loadPackageInventory, createPackageOperationFlow } = require(path.join(outDir, 'utils/pmOperations.js'));
  const packages = [
    { name: 'security:amd64', isSecurity: true, isImportant: true },
    { name: 'migration:amd64', isImportant: true },
    { name: 'regular:amd64' },
  ];
  const topic = (id, names, security = false) => ({
    manifest_name: id, name: { default: id, zh_CN: '系统迁移' }, is_security: security,
    package_count: names.length, package_names: names, caution: { default: 'Read before updating' },
  });
  const topics = [
    topic('security', ['security:amd64'], true),
    topic('migration', ['migration:amd64', 'migration:amd64', 'not-installed']),
    topic('cumulative', ['security:amd64', 'migration:amd64']),
  ];
  const groups = groupUpdates(packages, topics);
  assert.deepEqual(groups.important.map(p => p.name), ['security:amd64', 'migration:amd64']);
  assert.deepEqual(groups.ordinary.map(p => p.name), ['regular:amd64']);
  assert.equal(groups.groups[1].packages.length, 1);
  assert.equal(localizedTumText(topics[1].name, 'zh-CN'), '系统迁移');
  assert.equal(localizedTumText(topics[1].name, 'en'), 'migration');
  assert.equal(groupUpdates(packages, []).ungrouped.length, 2);
  const unresolved = groupUpdates(packages, [
    { ...topic('cumulative', []), unresolved: true },
    { ...topic('partial', ['migration:amd64']), unresolved: true },
  ]);
  assert.equal(unresolved.groups.length, 2);
  assert.equal(unresolved.unresolved, true);
  assert.equal(unresolved.groups[0].packages.length, 0);
  assert.deepEqual(unresolved.groups[1].packages.map(p => p.name), ['migration:amd64']);

  const client = createTauriPackageManager(async command => {
    if (command === 'pm_capabilities') return { capabilities: [] };
    if (command === 'pm_update_summary') return { total: 3, important: 2, security: 1, importantClassificationAvailable: true };
    if (command === 'pm_list_updates') return { packages, tum: topics, tumClassificationAvailable: true };
    throw Error(command);
  });
  const inventory = await loadPackageInventory(client);
  assert.equal(inventory.tumClassificationAvailable, true);
  assert.equal(inventory.summary.important, 2);
  assert.equal(inventory.updates[1].isImportant, true);
  assert.equal(inventory.tum[1].caution.default, 'Read before updating');
  const missing = await createTauriPackageManager(async () => ({ packages })).listUpdates();
  assert.equal(missing.tumClassificationAvailable, false);
  const malformed = await createTauriPackageManager(async () => ({
    packages, tum: [{ manifest_name: 'broken', package_names: 'migration:amd64' }], tumClassificationAvailable: true,
  })).listUpdates();
  assert.equal(malformed.tumClassificationAvailable, false);

  const calls = [];
  const state = { plan: null, activeOperation: null, busy: false, submitting: false, error: '' };
  const flow = createPackageOperationFlow({
    planUpdate: async selected => ({ operation: 'update', packages: selected, install: [], remove: [] }),
    startUpdate: async selected => { calls.push(selected); return { id: 'task' }; },
  }, state, async () => {});
  await flow.prepare('update', groups.ordinary.map(p => p.name));
  assert.deepEqual(calls, []);
  assert.deepEqual(state.plan.packages, ['regular:amd64']);
  await flow.confirm();
  assert.deepEqual(calls, [['regular:amd64']]);
  const fullCalls = [];
  const fullState = { plan: null, activeOperation: null, busy: false, submitting: false, error: '' };
  const fullFlow = createPackageOperationFlow({
    planUpdate: async (packages, fullUpgrade) => { fullCalls.push(['plan', packages, fullUpgrade]); return { operation: 'update', packages, install: [], remove: [] }; },
    startUpdate: async (packages, fullUpgrade) => { fullCalls.push(['start', packages, fullUpgrade]); return { id: 'full' }; },
  }, fullState, async () => {});
  await fullFlow.prepare('update', []);
  assert.ok(fullState.error);
  assert.deepEqual(fullCalls, []);
  await fullFlow.prepare('update', [], true);
  assert.equal(fullState.plan.fullUpgrade, true);
  await fullFlow.confirm();
  assert.deepEqual(fullCalls, [['plan', [], true], ['start', [], true]]);
  console.log('TUM grouping and operation boundary tests passed');
};
