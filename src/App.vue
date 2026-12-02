<template>
  <div class="app-shell">
    <NavBar />
    <main class="app-main">
      <RouterView />
    </main>
  </div>
</template>

<script setup lang='ts'>
import { RouterView } from 'vue-router';
import NavBar from './components/share/NavBar.vue';
</script>

<style>
* {
  margin: 0;
  padding: 0;
}

.app-shell {
  min-height: 100vh;
  background:
    radial-gradient(circle at 18% 0%, var(--color-app-glow), transparent 34%),
    linear-gradient(180deg, var(--color-app-top) 0%, var(--color-app-bg) 220px, var(--color-app-bg) 100%);
  color: var(--color-text);
}

.app-main {
  min-height: calc(100vh - var(--nav-height));
}
</style>
