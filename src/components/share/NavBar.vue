<template>
  <div class="navigator">
    <div class="nav-left">
      <RouterLink
        v-for="item in navItems"
        :key="item.to"
        :to="item.to"
        custom
        v-slot="{ href, isActive, navigate }"
        class="router-link"
      >
        <a :href="href" :class="{ active: isActive }" @click="navigate">
          {{ $t(item.label) }}
        </a>
      </RouterLink>
    </div>
    <div class="nav-right">
      <form class="search-input" :aria-label="$t('app.search')" role="search" @submit.prevent="submitSearch">
        <input v-model="searchQuery" :aria-label="$t('app.search')" :placeholder="$t('app.search')" @keydown.enter.prevent="submitSearch" />
        <button class="search-icon" type="submit" :aria-label="$t('app.search')">
          <Search :size="18" aria-hidden="true" />
        </button>
      </form>
      <RouterLink to="/settings" active-class="active">{{ $t('settings.title') }}</RouterLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { Search } from '@lucide/vue';
import { useRoute, useRouter } from 'vue-router';
import { normalizeSearchQuery } from '../../utils/catalogSearch';

const route = useRoute();
const router = useRouter();
const searchQuery = ref(typeof route.query.q === 'string' ? route.query.q : '');

const navItems = [
  { to: "/home", label: "app.home" },
  { to: "/category/office", label: "app.working" },
  { to: "/category/games", label: "app.games" },
  { to: "/category/video", label: "app.video" },
  { to: "/category/creating", label: "app.creating" },
  { to: "/view-all", label: "app.view-all" },
  { to: "/updates", label: "app.updates" },
];

watch(
  () => route.query.q,
  (query) => {
    searchQuery.value = typeof query === 'string' ? query : '';
  },
);

function submitSearch() {
  const query = normalizeSearchQuery(searchQuery.value);
  void router.push(query.length > 0
    ? { path: '/view-all', query: { q: query } }
    : { path: '/view-all' });
}
</script>

<style scoped>
.navigator {
  color-scheme: dark;
  --color-accent: #f5b400;
  --color-focus: #3daee9;
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  height: var(--nav-height);
  background:
    linear-gradient(90deg, rgba(2, 47, 17, 0.96), rgba(8, 83, 27, 0.84)),
    radial-gradient(circle at 75% 10%, rgba(255, 255, 255, 0.16), transparent 30%);
  position: fixed;
  top: 0;
  left: 0;
  z-index: 9999;
  padding: 0 12px;
  box-shadow: inset 0 -1px 0 rgba(255, 255, 255, 0.14);
}

.nav-left,
.nav-right {
  display: flex;
  align-items: center;
}

.navigator a {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  height: 42px;
  padding: 0 10px;
  color: white;
  font-size: 17px;
  text-decoration: none;
  white-space: nowrap;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
  transition: background 0.2s, box-shadow 0.2s;
}

.navigator a:hover {
  background-color: rgba(0, 0, 0, 0.24);
}

.navigator a.active {
  box-shadow: inset 0 -4px 0 0 var(--color-accent);
}

.navigator a:focus-visible {
  outline-offset: -3px;
}

.nav-left {
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.nav-right {
  flex-shrink: 0;
  gap: 6px;
}

.search-input {
  display: flex;
  align-items: center;
  width: clamp(100px, 18vw, 260px);
  height: 26px;
  border: 1px solid rgba(255, 255, 255, 0.7);
  border-radius: var(--radius-control);
  background-color: rgba(0, 0, 0, 0.16);
  color: white;
}

.search-input input {
  min-width: 0;
  flex: 1;
  height: 100%;
  padding: 0 8px;
  border: 0;
  outline: none;
  background: transparent;
  color: white;
}

.search-input input::placeholder {
  color: rgba(255, 255, 255, 0.74);
}

.search-input:focus-within {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.search-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  flex: 0 0 32px;
  padding: 0;
  border: 0;
  background: transparent;
  color: rgba(255, 255, 255, 0.86);
  cursor: pointer;
}

@media (max-width: 60rem) {
  .navigator {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 42px 42px;
  }

  .nav-left,
  .nav-right {
    width: 100%;
    min-width: 0;
  }

  .search-input {
    flex: 1;
    min-width: 0;
    width: auto;
  }
}
</style>
