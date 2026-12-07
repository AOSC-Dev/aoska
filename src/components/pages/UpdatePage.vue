<template>
  <main class="updates-page">
    <section class="hero-grid" :class="{ 'without-storage': !storage }">
      <UpdateCard
        class="update-status"
        :update="summary?.importantClassificationAvailable ? Math.max(0, summary.total - (summary.important ?? 0)) : (summary?.total ?? 0)"
        :update-important="summary?.important ?? 0"
        :important-classification-available="summary?.importantClassificationAvailable ?? false"
        :update-security="summary?.security ?? 0"
        :security-classification-available="summary?.securityClassificationAvailable ?? true"
        :is-loading="loading"
        :last-checked-at="summary?.lastCheckedAt"
        :stale="summary?.stale"
        :can-refresh="canRefresh"
        :can-update="canUpdateAll"
        :error="errorMessage"
        :disabled="operationBusy || (!errorMessage && !(summary?.total ? canUpdateAll : canRefresh))"
        @action="handleSummaryAction"
      />
      <StorageSummary
        v-if="storage"
        class="storage-summary"
        :storage="storage"
      />
    </section>

    <section class="management-card">
      <header class="management-header">
        <div>
          <h1>{{ $t('updates.managementTitle') }}</h1>
          <p v-if="activeTab === 'installed' && installedScope === 'catalog'" class="intro">{{ $t('updates.catalogScope') }}</p>
        </div>
        <button class="refresh" type="button" :disabled="loading || operationBusy || (!errorMessage && !canRefresh)" @click="errorMessage ? loadPackageState() : refresh()">
          {{ $t('updates.refresh') }}
        </button>
      </header>

      <div v-if="errorMessage || actionError || operationError" class="error" role="alert">
        {{ errorMessage || actionError || operationError }}
      </div>

      <div class="toolbar">
        <div class="tabs" role="tablist" aria-label="Package list type">
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'updates'"
            :class="{ active: activeTab === 'updates' }"
            @click="activeTab = 'updates'"
          >
            {{ $t('updates.upgradable') }} <span>{{ updates.length }}</span>
          </button>
          <button
            type="button"
            role="tab"
            v-if="installedScope !== 'unavailable'"
            :aria-selected="activeTab === 'installed'"
            :class="{ active: activeTab === 'installed' }"
            @click="activeTab = 'installed'"
          >
            {{ installedScope === 'catalog' ? $t('updates.catalogInstalled') : $t('updates.installed') }} <span v-if="!installedError">{{ installed.length }}</span>
          </button>
        </div>

        <div class="batch-actions">
          <button
            v-if="activeTab === 'updates'"
            type="button"
            class="primary"
            :disabled="loading || !!errorMessage || !updates.length || operationBusy || !canUpdateAll"
            @click="runBatchUpdate"
          >
            {{ $t('updates.fullUpgrade') }} ({{ updates.length }})
          </button>
          <button
            v-else
            type="button"
            class="danger"
            :disabled="loading || !!errorMessage || !!installedError || !removeBatch.enabled || operationBusy || !canRemove"
            @click="runBatchRemove"
          >
            {{ $t('updates.removeSelected') }} ({{ removeBatch.count }})
          </button>
        </div>
      </div>

      <div v-if="loading" class="list-state">
        {{ $t('updates.loading') }}
      </div>
      <div v-else-if="errorMessage" class="list-state">{{ $t('updates.stateUnavailable') }}</div>
      <div v-else-if="activeTab === 'installed' && installedError" class="list-state" role="alert">{{ installedError }} <button type="button" @click="loadPackageState">{{ $t('home.retry') }}</button></div>
      <div v-else-if="visiblePackages.length === 0" class="list-state">
        {{ activeTab === 'updates' ? $t('updates.noUpdates') : $t('updates.noInstalled') }}
      </div>
      <div v-else-if="activeTab === 'updates'" class="package-list update-groups">
        <section v-if="systemUpdates.length || systemTopics.length" class="system-group" aria-labelledby="system-heading">
          <header class="group-header">
            <h2 id="system-heading">{{ $t('updates.systemSoftware') }} ({{ systemUpdates.length }})</h2>
          </header>
          <p class="classification-notice">{{ $t('updates.systemReadOnly') }}</p>
          <UpdateItem
            v-for="group in systemTopics" :key="group.topic.manifest_name"
            :topic="group.topic" :packages="group.packages" read-only />
          <details v-if="systemUpdates.length">
            <summary>{{ $t('updates.systemCandidates', { count: systemUpdates.length }) }}</summary>
            <PackageOperationRow
              v-for="pkg in systemUpdates" :key="pkg.name" :pkg="pkg"
              :selected="false" :disabled="true" :selectable="false"
              :can-update="false" :can-remove="false" />
          </details>
        </section>
        <p v-if="!tumClassificationAvailable" class="classification-notice" role="status">
          {{ $t('updates.classificationUnknown') }}
        </p>
        <section v-if="grouped.important.length || grouped.groups.length" class="important-group" aria-labelledby="important-heading">
          <header class="group-header">
            <h2 id="important-heading">{{ $t('updates.important') }}<span v-if="tumClassificationAvailable"> ({{ grouped.important.length }})</span></h2>
            <button
              class="primary" type="button" :disabled="operationBusy || !canUpdateSelected || grouped.unresolved || !grouped.important.length"
              @click="startOperation('update', grouped.important.map(pkg => pkg.name))">{{ $t('updates.updateImportantApps') }}</button>
          </header>
          <UpdateItem
            v-for="group in grouped.groups" :key="group.topic.manifest_name"
            :topic="group.topic" :packages="group.packages" :disabled="operationBusy || !canUpdateSelected"
            @update="startOperation('update', $event)" />
          <PackageOperationRow
            v-for="pkg in grouped.ungrouped" :key="pkg.name" :pkg="pkg"
            :selected="false" :disabled="operationBusy" :selectable="false"
            :can-update="canUpdateSelected" :can-remove="false" @action="handleRowAction" />
        </section>
        <section v-if="grouped.ordinary.length" class="ordinary-group" aria-labelledby="ordinary-heading">
          <header class="group-header">
            <h2 id="ordinary-heading">{{ $t(tumClassificationAvailable ? 'updates.ordinary' : 'updates.unclassified') }} ({{ grouped.ordinary.length }})</h2>
            <button class="primary" type="button" :disabled="operationBusy || !canUpdateSelected" @click="runOrdinaryUpdate">
              {{ $t(selectedUpdates.size ? 'updates.updateSelected' : (tumClassificationAvailable ? 'updates.updateOrdinary' : 'updates.updateListed')) }}
              ({{ selectedUpdates.size || grouped.ordinary.length }})
            </button>
          </header>
          <PackageOperationRow
            v-for="pkg in grouped.ordinary" :key="pkg.name" :pkg="pkg"
            :selected="selectedUpdates.has(pkg.name)" :disabled="operationBusy"
            :can-update="canUpdateSelected" :can-remove="false"
            @toggle="toggleSelection('updates', $event)" @action="handleRowAction" />
        </section>
      </div>
      <div v-else class="package-list">
        <PackageOperationRow
          v-for="pkg in visiblePackages" :key="pkg.name" :pkg="pkg"
          :selected="activeSelection.has(pkg.name)" :disabled="operationBusy"
          :can-update="canUpdateSelected" :can-remove="canRemove"
          @toggle="toggleSelection(activeTab, $event)" @action="handleRowAction" />
      </div>
    </section>

    <OperationDialog :operation="activeOperation" :plan="plan" :submitting="submitting" :error="operationError" @confirm="confirm" @finished="finished" @close="close" />
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { launchCatalogApp } from '../../utils/desktopClient';
import OperationDialog from '../share/OperationDialog.vue';
import UpdateCard from '../share/UpdateCard.vue';
import type { PackageOperationKind, PmPackageRecord, PmStorageSummary, PmUpdateSummary, PmCapabilities, PmTumUpdateInfo } from '../../types/pm';
import { getPackageManager } from '../../utils/pmClient';
import { loadPackageInventory, type InstalledScope } from '../../utils/pmOperations';
import { usePackageOperation } from '../../utils/usePackageOperation';
import { batchActionState, selectedPackageNames } from '../../utils/pmSelection';
import { groupUpdates } from '../../utils/tumUpdates';
import UpdateItem from './Updates/UpdateItem.vue';
import PackageOperationRow from './Updates/PackageOperationRow.vue';
import StorageSummary from './Updates/StorageSummary.vue';

type ActiveTab = 'updates' | 'installed';
type RowOperation = Extract<PackageOperationKind, 'update' | 'remove'> | 'open';

const loading = ref(true);
const capabilities = ref<PmCapabilities | null>(null);
const supports = (name: string) => capabilities.value?.capabilities.includes(name) ?? false;
const installedScope = ref<InstalledScope>('unavailable');
const canUpdateAll = computed(() => supports('run.upgrade.v1') && supports('plan.upgrade.v1'));
const canRefresh = computed(() => supports('run.refresh.v1'));
const canUpdateSelected = computed(() => supports('run.upgrade.selected.v1') && supports('plan.upgrade.selected.v1'));
const canRemove = computed(() => supports('run.remove.v1') && supports('plan.remove.v1'));
const { plan, activeOperation, submitting, locked: operationBusy, error: operationError, prepare, confirm, refresh, finished, close } = usePackageOperation(loadPackageState);
const errorMessage = ref('');
const actionError = ref('');
const installedError = ref('');
const activeTab = ref<ActiveTab>('updates');
const summary = ref<PmUpdateSummary | null>(null);
const updates = ref<PmPackageRecord[]>([]);
const tum = ref<PmTumUpdateInfo[]>([]);
const tumClassificationAvailable = ref(false);
const applicationUpdates = computed(() => updates.value.filter(pkg => pkg.aoskaManageable && !pkg.isSystem));
const systemUpdates = computed(() => updates.value.filter(pkg => !pkg.aoskaManageable || pkg.isSystem));
const applicationTopics = computed(() => tum.value.filter(topic => !topic.unresolved &&
  topic.package_names.every(name => applicationUpdates.value.some(pkg => pkg.name === name))));
const grouped = computed(() => groupUpdates(applicationUpdates.value, applicationTopics.value));
const systemTopics = computed(() => groupUpdates(updates.value,
  tum.value.filter(topic => !applicationTopics.value.includes(topic))).groups);
const installed = ref<PmPackageRecord[]>([]);
const storage = ref<PmStorageSummary | null>(null);
const selectedUpdates = ref<Set<string>>(new Set());
const selectedInstalled = ref<Set<string>>(new Set());

const visiblePackages = computed(() => activeTab.value === 'updates' ? updates.value : installed.value);
const activeSelection = computed(() => activeTab.value === 'updates' ? selectedUpdates.value : selectedInstalled.value);
const removeBatch = computed(() => batchActionState('remove', installed.value, selectedInstalled.value));

onMounted(loadPackageState);

async function loadPackageState() {
  loading.value = true;
  errorMessage.value = '';
  actionError.value = '';
  try {
    const pm = getPackageManager();
    const inventory = await loadPackageInventory(pm);
    capabilities.value = inventory.capabilities;
    summary.value = inventory.summary;
    updates.value = inventory.updates;
    tum.value = inventory.tum;
    tumClassificationAvailable.value = inventory.tumClassificationAvailable;
    installed.value = inventory.installed;
    installedError.value = inventory.installedError ?? '';
    storage.value = inventory.storage;
    installedScope.value = inventory.installedScope;
    if (inventory.installedScope === 'unavailable') activeTab.value = 'updates';
    selectedUpdates.value = filterSelection(selectedUpdates.value, grouped.value.ordinary);
    selectedInstalled.value = filterSelection(selectedInstalled.value, installed.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error);
  } finally {
    loading.value = false;
  }
}

function filterSelection(selected: ReadonlySet<string>, packages: PmPackageRecord[]): Set<string> {
  const validNames = new Set(packages.map((pkg) => pkg.name));
  return new Set([...selected].filter((name) => validNames.has(name)));
}

function toggleSelection(tab: ActiveTab, name: string) {
  const source = tab === 'updates' ? selectedUpdates : selectedInstalled;
  const next = new Set(source.value);
  if (next.has(name)) {
    next.delete(name);
  } else {
    next.add(name);
  }
  source.value = next;
}

async function handleSummaryAction(intent?: 'refresh' | 'update' | 'retry') {
  if (intent === 'retry') { await loadPackageState(); return; }
  if (intent === 'refresh') { await refresh(); return; }
  if (errorMessage.value) { await loadPackageState(); return; }
  if (summary.value?.total) await startOperation('update', [], true);
  else await refresh();
}

async function runBatchUpdate() {
  if (!updates.value.length) return;
  await startOperation('update', [], true);
}

async function runOrdinaryUpdate() {
  const selected = selectedPackageNames(grouped.value.ordinary, selectedUpdates.value);
  const packages = selected.length ? selected : grouped.value.ordinary.map(pkg => pkg.name);
  if (packages.length) await startOperation('update', packages);
}

async function runBatchRemove() {
  const packages = selectedPackageNames(installed.value, selectedInstalled.value);
  if (packages.length === 0) return;
  await startOperation('remove', packages);
}

async function handleRowAction(operation: RowOperation, name: string) {
  actionError.value = '';
  const pkg = visiblePackages.value.find(pkg => pkg.name === name);
  if (!pkg?.aoskaManageable || pkg.isSystem) return;
  if (operation === 'open') {
    if (!pkg?.catalogName) return;
    try { await launchCatalogApp(pkg.catalogName, pkg.name); } catch (error) { actionError.value = String(error); }
    return;
  }
  await startOperation(operation, [name]);
}

async function startOperation(operation: Extract<PackageOperationKind, 'update' | 'remove'>, packages: string[], fullUpgrade = false) {
  if (!fullUpgrade && !packages.length) return;
  const capability = operation === 'remove' ? 'remove' : fullUpgrade ? 'upgrade' : 'upgrade.selected';
  if (!supports(`run.${capability}.v1`) || !supports(`plan.${capability}.v1`)) return;
  await prepare(operation, packages, fullUpgrade);
}
</script>

<style scoped>
.updates-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: calc(var(--nav-height) + 20px) 20px 24px;
  color: var(--color-text);
}

.hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.8fr) minmax(320px, 0.9fr);
  gap: 20px;
}

.update-status {
  grid-column: 2;
  grid-row: 1;
  min-height: 190px;
}

.storage-summary { grid-column: 1; grid-row: 1; }

.without-storage { grid-template-columns: 1fr; }
.without-storage .update-status { grid-column: 1; }

.management-card {
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  box-shadow: var(--shadow-card);
}

.management-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  padding: 24px 28px 18px;
  border-bottom: 1px solid var(--color-border);
}


h1 {
  margin: 0;
  font-size: 32px;
  line-height: 1.15;
}

.intro {
  margin: 8px 0 0;
  color: var(--color-text-muted);
  font-size: 15px;
}

.refresh,
.primary,
.danger {
  min-width: 128px;
  height: 36px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-control);
  color: var(--color-text);
  cursor: pointer;
}

.refresh {
  background: var(--color-button-grey);
}

.primary {
  background: var(--color-button-green);
}

.danger {
  background: var(--color-button-red);
}

.refresh:disabled,
.primary:disabled,
.danger:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.error {
  margin: 18px 28px 0;
  padding: 12px 14px;
  border: 1px solid var(--color-danger-border);
  border-radius: var(--radius-control);
  background: var(--color-danger);
  color: var(--color-text);
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 18px 28px;
}

.tabs {
  display: inline-flex;
  padding: 3px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
  background: var(--color-surface-raised);
}

.tabs button {
  min-width: 132px;
  height: 34px;
  border: 0;
  border-radius: calc(var(--radius-control) - 2px);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
}

.tabs button.active {
  background: var(--color-info);
  color: var(--color-text);
}

.tabs span {
  margin-left: 6px;
  color: var(--color-text-subtle);
}

.batch-actions {
  display: flex;
  gap: 10px;
}

.package-list {
  padding: 0 28px 12px;
}

.list-state {
  margin: 0 28px 28px;
  padding: 36px;
  border: 1px dashed var(--color-border);
  border-radius: var(--radius-card);
  color: var(--color-text-muted);
  text-align: center;
}

@media (max-width: 900px) {
  .storage-summary,
  .update-status { grid-column: 1; grid-row: auto; }

  .hero-grid,
  .management-header,
  .toolbar {
    grid-template-columns: 1fr;
    flex-direction: column;
    align-items: stretch;
  }

  .toolbar {
    align-items: stretch;
  }

  .tabs,
  .tabs button,
  .batch-actions button {
    width: 100%;
  }
}
.group-header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin: 20px 0 12px; }
.group-header h2 { font-size: 24px; font-weight: 500; }
.group-header button { padding: 0 12px; }
.important-group { display: grid; gap: 12px; }
.classification-notice { color: var(--color-text-muted); margin-bottom: 12px; }
.ordinary-group { margin-top: 24px; }
.system-group { display: grid; gap: 12px; padding: 16px; border: 1px solid var(--color-border); border-radius: var(--radius-card); background: var(--color-surface); }
.system-group .group-header { margin: 0; }
.system-group summary { cursor: pointer; padding: 8px 0; }
</style>
