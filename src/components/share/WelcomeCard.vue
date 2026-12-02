<template>
  <button class="welcome" type="button">
    <img :src="image" alt="" />
    <span class="scrim">
      <span v-if="subtitle" class="sub-title">{{ subtitle }}</span>
      <span class="title">{{ title }}</span>
    </span>
  </button>
</template>

<script setup lang="ts">
defineProps<{ image: string; title: string; subtitle?: string }>();
</script>

<style scoped>
.welcome {
  display: flex;
  min-width: 0;
  min-height: 200px;
  position: relative;
  overflow: hidden;
  border: 0;
  border-radius: var(--radius-card);
  background: var(--color-surface);
  box-shadow: var(--shadow-card);
  text-align: left;
  cursor: pointer;
  color: white;
}

img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.scrim {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  flex: 1;
  min-width: 0;
  padding: clamp(16px, 2.5vw, 24px) clamp(16px, 3vw, 30px);
  background: linear-gradient(90deg, rgba(0, 0, 0, 0.8), rgba(0, 0, 0, 0.12));
}

.sub-title {
  font-size: clamp(16px, 1.8vw, 20px);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.title {
  margin-top: 4px;
  font-size: clamp(28px, 3.3vw, 38px);
  line-height: 1.2;
  font-weight: 600;
  overflow-wrap: anywhere;
}
</style>
