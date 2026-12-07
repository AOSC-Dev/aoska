<template>
  <article class="tum-update" :class="{ security: topic.is_security }">
    <header>
      <h3>{{ localizedTumText(topic.name, locale) || topic.manifest_name }}</h3>
      <span v-if="topic.is_security" class="security-label">{{ $t('updates.securityUpdate') }}</span>
    </header>
    <p v-if="topic.caution" class="caution">{{ localizedTumText(topic.caution, locale) }}</p>
    <p v-if="topic.unresolved" class="caution" role="status">{{ $t('updates.unresolvedTopic') }}</p>
    <details v-if="packages.length">
      <summary>{{ $t('updates.packageCount', { count: packages.length }) }}</summary>
      <ul>
        <li v-for="pkg in packages" :key="pkg.name">
          {{ pkg.displayName }} <span v-if="pkg.currentVersion">{{ pkg.currentVersion }} → </span>{{ pkg.newVersion }}
        </li>
      </ul>
    </details>
    <button v-if="!systemTopic" type="button" :disabled="disabled || topic.unresolved || !packages.length" @click="$emit('update', packages.map(pkg => pkg.name))">
      {{ $t('updates.updateTopic') }}
    </button>
    <p v-else class="caution">{{ $t('updates.systemTopicNotice') }}</p>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { PmPackageRecord, PmTumUpdateInfo } from '../../../types/pm';
import { localizedTumText } from '../../../utils/tumUpdates';

const props = defineProps<{ topic: PmTumUpdateInfo; packages: PmPackageRecord[]; disabled?: boolean; readOnly?: boolean }>();
const systemTopic = computed(() => props.readOnly || props.packages.some(pkg => !pkg.aoskaManageable || pkg.isSystem)
  || props.topic.package_names.some(name => !props.packages.some(pkg => pkg.name === name)));
defineEmits<{ update: [packages: string[]] }>();
const { locale } = useI18n();
</script>

<style scoped>
.tum-update { padding: 18px 20px; background: var(--color-info); border: 1px solid var(--color-info-border); border-radius: var(--radius-card); }
.tum-update.security { background: var(--color-security); border-color: var(--color-security-border); }
header { display: flex; align-items: baseline; flex-wrap: wrap; gap: 12px; }
h3 { font-size: 22px; line-height: 1.4; font-weight: 500; }
.security-label { font-size: 14px; color: var(--color-text-muted); }
.caution { margin-top: 10px; white-space: pre-wrap; line-height: 1.6; }
details { margin-top: 12px; }
summary { cursor: pointer; }
ul { padding-left: 24px; margin: 10px 0; line-height: 1.6; }
button { display: block; margin: 14px 0 0 auto; padding: 6px 16px; min-width: 128px; color: var(--color-text); background: var(--color-button-blue); border: 1px solid var(--color-border-strong); border-radius: var(--radius-control); cursor: pointer; }
button:disabled { opacity: .5; cursor: default; }
</style>
