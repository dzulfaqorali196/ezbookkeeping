<template>
    <v-card class="overview-widget savings-goals-widget h-100" :class="{ disabled: loading }">
        <template #title>
            <overview-widget-header :title="title || tt('Savings Goals')" :icon="mdiFlagCheckered" />
        </template>

        <v-card-text class="overview-widget__body">
            <savings-goals :rows="rows" v-if="rows.length" />
            <div class="overview-widget__empty text-center" v-else>
                <v-icon :icon="mdiFlagCheckered" size="32" />
                <span>{{ tt('Set a savings goal in the mobile app') }}</span>
            </div>
        </v-card-text>
    </v-card>
</template>

<script setup lang="ts">
import OverviewWidgetHeader from './OverviewWidgetHeader.vue';
import SavingsGoals from '@/components/common/spending/SavingsGoals.vue';

import { useI18n } from '@/locales/helpers.ts';
import { useSavingsGoalBase } from '@/views/base/SavingsGoalBase.ts';

import { mdiFlagCheckered } from '@mdi/js';

defineProps<{
    loading: boolean;
    title?: string;
}>();

const { tt } = useI18n();
const { rows } = useSavingsGoalBase();
</script>
