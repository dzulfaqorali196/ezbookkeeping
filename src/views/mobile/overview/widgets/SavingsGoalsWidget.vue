<template>
    <f7-list strong inset dividers class="savings-goals-widget no-margin-top margin-bottom">
        <f7-list-item group-title>
            <small>{{ title || tt('Savings Goals') }}</small>
            <f7-link class="savings-goals-more" href="/goal" v-if="rows.length && rows.length < savingsAccounts.length"><small>{{ tt('Add') }}</small></f7-link>
        </f7-list-item>
        <f7-list-item class="item-title-full-line" v-if="rows.length">
            <template #title><savings-goals linkable :rows="rows" @open="f7.views.main.router.navigate(`/goal?accountId=${$event}`)" /></template>
        </f7-list-item>
        <f7-list-item link="/goal" :title="tt('Set a savings goal')" v-else></f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { f7 } from 'framework7-vue';

import SavingsGoals from '@/components/common/spending/SavingsGoals.vue';

import { useI18n } from '@/locales/helpers.ts';
import { useSavingsGoalBase } from '@/views/base/SavingsGoalBase.ts';

defineProps<{
    title?: string;
}>();

const { tt } = useI18n();
const { rows, savingsAccounts, updateToday } = useSavingsGoalBase();

onMounted(() => document.addEventListener('visibilitychange', updateToday));
onUnmounted(() => document.removeEventListener('visibilitychange', updateToday));
</script>

<style>
.savings-goals-widget .savings-goals-more {
    margin-inline-start: auto;
}
</style>
