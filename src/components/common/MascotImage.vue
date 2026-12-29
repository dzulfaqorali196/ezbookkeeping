<template>
    <img class="mascot" alt="" draggable="false" :src="POSES[pose]" />
</template>

<script setup lang="ts">
import face from '@/assets/mascot/face.webp';
import coin from '@/assets/mascot/coin.webp';
import thumb from '@/assets/mascot/thumb.webp';

const POSES = { face, coin, thumb };

defineProps<{
    pose: keyof typeof POSES;
}>();
</script>

<style>
.mascot {
    display: block;
    object-fit: contain;
    user-select: none;
}
</style>
