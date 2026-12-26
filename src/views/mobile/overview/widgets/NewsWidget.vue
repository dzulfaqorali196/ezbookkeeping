<template>
    <f7-list strong inset dividers class="news-widget no-margin-top margin-bottom">
        <f7-list-item group-title v-if="showTitle">
            <small>{{ title || tt('News Today') }}</small>
            <small class="news-day" v-if="displayDay">{{ displayDay }}</small>
        </f7-list-item>
        <f7-list-item class="item-title-full-line">
            <template #title>
                <div class="news-intro" v-if="news?.intro">{{ news.intro }}</div>
                <div class="news-empty" v-if="!items.length">{{ tt('There is no news yet') }}</div>
                <a class="link external news-item" target="_blank" rel="noopener noreferrer" :href="item.url" :key="item.url" v-for="item in visibleItems">
                    <span class="news-item-title">{{ item.headline || item.title }}</span>
                    <span class="news-item-summary" v-if="item.summary">{{ item.summary }}</span>
                    <span class="news-item-info">{{ item.info }}</span>
                </a>
                <f7-button small tonal round class="news-more" :text="tt(showAll ? 'Show Less' : 'Read All')" @click="showAll = !showAll" v-if="items.length > NEWS_VISIBLE_ITEMS"></f7-button>
            </template>
        </f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import type { TextualYearMonthDay } from '@/core/datetime.ts';

import { type News, getNewsAge, parseNews } from '@/lib/news.ts';
import { getCurrentUnixTime } from '@/lib/datetime.ts';
import logger from '@/lib/logger.ts';

const NEWS_URL: string = 'img/news.json';
const NEWS_RELOAD_SECONDS: number = 300;
const NEWS_VISIBLE_ITEMS: number = 3;

defineProps<{
    title?: string;
    showTitle: boolean;
}>();

const { tt, formatGregorianTextualYearMonthDayToLongDate } = useI18n();

const news = ref<News | null>(null);
const showAll = ref<boolean>(false);
const loadedTime = ref<number>(0);

const items = computed(() => [
    ...(news.value?.finance ?? []).map(item => ({ ...item, topic: tt('Finance') })),
    ...(news.value?.technology ?? []).map(item => ({ ...item, topic: tt('Technology') }))
].map(item => {
    const age = getNewsAge(item.time, loadedTime.value);
    return { ...item, info: [item.topic, item.source, age ? tt(`format.misc.${age.unit}`, { n: age.value }) : '', item.paid ? tt('may need a subscription') : ''].filter(Boolean).join(' · ') };
}));
const visibleItems = computed(() => showAll.value ? items.value : items.value.slice(0, NEWS_VISIBLE_ITEMS));
const displayDay = computed<string>(() => news.value?.day ? formatGregorianTextualYearMonthDayToLongDate(news.value.day as TextualYearMonthDay) : '');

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
.news-widget .news-day {
    margin-inline-start: auto;
    min-width: 0;
    white-space: normal;
    text-align: end;
}

.news-widget .news-intro {
    font-size: 15px;
    line-height: 1.45;
    white-space: normal;
}

.news-widget .news-more {
    margin-top: 12px;
}

.news-widget .news-intro + .news-item {
    margin-top: 12px;
    border-top: 1px solid var(--f7-list-item-border-color);
}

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

.news-widget .news-item-summary {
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
