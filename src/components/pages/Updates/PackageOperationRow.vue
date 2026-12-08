<template>
  <article class="package-row" :class="{ selected, unselectable: !selectable }">
    <input
      v-if="selectable !== false && pkg.aoskaManageable && !pkg.isSystem"
      class="checkbox"
      type="checkbox"
      :checked="selected"
      :disabled="disabled"
      :aria-label="pkg.displayName"
      @change="$emit('toggle', pkg.name)"
    />
    <img v-if="pkg.icon" class="icon" :src="pkg.icon" alt="" />
    <div v-else class="icon" aria-hidden="true"><Package :size="24" /></div>
    <div class="main">
      <RouterLink v-if="pkg.aoskaManageable && !pkg.isSystem && pkg.catalogName" class="name" :to="`/app/${encodeURIComponent(pkg.catalogName)}`">{{ pkg.displayName }}</RouterLink><div v-else class="name">{{ pkg.displayName }}</div>
      <div class="versions">
        <template v-if="pkg.currentVersion && pkg.newVersion">
          {{ pkg.currentVersion }} → {{ pkg.newVersion }}
        </template>
        <template v-else-if="pkg.currentVersion">
          {{ pkg.currentVersion }}
        </template>
        <template v-else>
          {{ pkg.source ?? pkg.packageName }}
        </template>
      </div>
    </div>
    <div class="size">{{ size }}</div>
    <div v-if="pkg.aoskaManageable && !pkg.isSystem" class="row-actions">
      <button v-if="pkg.upgradable && canUpdate" :disabled="disabled" type="button" class="link update" @click="$emit('action', 'update', pkg.name)">
        {{ localeZh ? '更新' : 'Update' }}
      </button>
      <button v-if="pkg.installed && canRemove" :disabled="disabled" type="button" class="link remove" @click="$emit('action', 'remove', pkg.name)">
        {{ localeZh ? '卸载' : 'Remove' }}
      </button>
      <button v-if="pkg.openable" :disabled="disabled" type="button" class="link open" @click="$emit('action', 'open', pkg.name)">
        {{ localeZh ? '打开' : 'Open' }}
      </button>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Package } from '@lucide/vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { filesize } from 'filesize';
import type { PackageOperationKind, PmPackageRecord } from '../../../types/pm';

const props = withDefaults(defineProps<{
  pkg: PmPackageRecord;
  selectable?: boolean;
  selected: boolean;
  disabled?: boolean;
  canUpdate?: boolean;
  canRemove?: boolean;
}>(), { selectable: true });

defineEmits<{
  toggle: [name: string];
  action: [operation: Extract<PackageOperationKind, 'update' | 'remove'> | 'open', name: string];
}>();

const { locale } = useI18n();
const localeZh = computed(() => locale.value.startsWith('zh'));
const size = computed(() => {
  const bytes = props.pkg.upgradable ? props.pkg.downloadSize : props.pkg.installedSize;
  return bytes === undefined ? (localeZh.value ? '大小未知' : 'Size unknown') : filesize(bytes, { standard: 'iec' });
});
</script>

<style scoped>
.package-row {
  display: grid;
  grid-template-columns: 28px 52px minmax(0, 1fr) 110px 210px;
  align-items: center;
  min-height: 68px;
  gap: 12px;
  border-bottom: 1px solid var(--color-divider);
  color: var(--color-text);
}

.package-row.selected {
  background: rgba(61, 174, 233, 0.08);
}

.package-row.unselectable {
  grid-template-columns: 52px minmax(0, 1fr) 110px 210px;
}

.checkbox {
  width: 15px;
  height: 15px;
  accent-color: var(--color-focus);
}

.icon {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  color: var(--color-link);
  background: var(--color-surface-raised);
  object-fit: contain;
}

.main {
  min-width: 0;
}

.name {
  color: inherit;
  text-decoration: none;
  font-size: 18px;
}

.versions {
  margin-top: 4px;
  color: var(--color-text-muted);
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.size {
  color: var(--color-text-muted);
  font-size: 13px;
}

.row-actions {
  display: flex;
  justify-content: flex-end;
  gap: 14px;
}

.link {
  border: 0;
  background: transparent;
  cursor: pointer;
  font-size: 14px;
}

.link:hover {
  text-decoration: underline;
}

.update { color: var(--color-link); }
.remove { color: var(--color-accent); }
.open { color: var(--color-text-subtle); }
</style>
