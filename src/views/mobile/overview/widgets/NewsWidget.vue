<template>
    <f7-list strong inset dividers class="news-widget no-margin-top margin-bottom">
        <f7-list-item group-title v-if="showTitle">
            <small>{{ title || tt('News') }}</small>
        </f7-list-item>
        <f7-list-item class="item-title-full-line">
            <template #title>
                <f7-segmented strong round>
                    <f7-button round small :text="tt('Finance')" :active="topic === 'finance'" @click="topic = 'finance'"></f7-button>
                    <f7-button round small :text="tt('Technology')" :active="topic === 'technology'" @click="topic = 'technology'"></f7-button>
                </f7-segmented>
                <div class="news-empty" v-if="!items.length">{{ tt('There is no news yet') }}</div>
                <a class="link external news-item" target="_blank" rel="noopener noreferrer" :href="item.url" :key="item.url" v-for="item in items">
                    <span class="news-item-title">{{ item.title }}</span>
                    <span class="news-item-why" v-if="item.why">{{ item.why }}</span>
                    <span class="news-item-info">{{ item.info }}</span>
                </a>
            </template>
        </f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { type News, type NewsTopic, getNewsAge, parseNews } from '@/lib/news.ts';
import { getCurrentUnixTime } from '@/lib/datetime.ts';
import logger from '@/lib/logger.ts';

const NEWS_URL: string = 'img/news.json';
const NEWS_RELOAD_SECONDS: number = 300;

defineProps<{
    title?: string;
    showTitle: boolean;
}>();

const { tt } = useI18n();

const news = ref<News | null>(null);
const topic = ref<NewsTopic>('finance');
const loadedTime = ref<number>(0);

const items = computed(() => (news.value?.[topic.value] ?? []).map(item => {
    const age = getNewsAge(item.time, loadedTime.value);
    return { ...item, info: [item.source, age ? tt(`format.misc.${age.unit}`, { n: age.value }) : '', item.paid ? tt('may need a subscription') : ''].filter(Boolean).join(' · ') };
}));

function load(): void {
    const now = getCurrentUnixTime();

    if (document.visibilityState !== 'visible' || now - loadedTime.value < NEWS_RELOAD_SECONDS) {
        return;
    }

    loadedTime.value = now;

    fetch(`${NEWS_URL}?t=${now}`, { cache: 'no-store' }).then(response => response.ok ? response.json() : null).then(data => {
        news.value = parseNews(data) ?? news.value;
    }).catch(error => {
        // The rest of the home page does not depend on the news
        logger.warn('failed to load news', error);
        loadedTime.value = 0;
    });
}

onMounted(() => {
    load();
    document.addEventListener('visibilitychange', load);
});
onUnmounted(() => document.removeEventListener('visibilitychange', load));
</script>

<style>
.news-widget .news-item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
    padding: 12px 0;
    color: var(--f7-text-color);
    white-space: normal;
    text-align: start;
}

.news-widget .news-item > span {
    margin: 0;
}

.news-widget .news-item + .news-item {
    border-top: 1px solid var(--f7-list-item-border-color);
}

.news-widget .news-item:last-child {
    padding-bottom: 0;
}

.news-widget .news-item-title {
    font-size: 15px;
    font-weight: 600;
    line-height: 1.35;
}

.news-widget .news-item-why {
    font-size: 13px;
    line-height: 1.4;
    opacity: 0.8;
}

.news-widget .news-item-info,
.news-widget .news-empty {
    font-size: 12px;
    opacity: 0.55;
}

.news-widget .news-empty {
    padding-top: 12px;
}
</style>
