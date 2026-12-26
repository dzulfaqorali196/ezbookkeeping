import { isArray, isNumber, isObject, isString } from './common.ts';

export type NewsTopic = 'finance' | 'technology';

export interface NewsItem {
    readonly title: string;
    readonly url: string;
    readonly source: string;
    readonly time: number;
    readonly headline: string;
    readonly summary: string;
    readonly paid: boolean; // most articles of this source can only be read by subscribers
}

// A summary of the news of one day. The day is empty when only headlines could be collected.
export interface News extends Record<NewsTopic, NewsItem[]> {
    readonly day: string;
    readonly intro: string;
}

const NEWS_MAX_ITEMS: number = 8;

function parseNewsItems(items: unknown): NewsItem[] {
    if (!isArray(items)) {
        return [];
    }

    const result: NewsItem[] = [];

    for (const item of items as unknown[]) {
        if (!isObject(item)) {
            continue;
        }

        const { title, url, source, time, headline, summary, paid } = item as Record<string, unknown>;

        // The titles and links come from other websites
        if (isString(title) && title.trim() && isString(url) && /^https:\/\/[^\s]+$/i.test(url) && result.length < NEWS_MAX_ITEMS) {
            result.push({ title: title.trim(), url, source: isString(source) ? source : '', time: isNumber(time) ? time : 0, headline: isString(headline) ? headline.trim() : '', summary: isString(summary) ? summary.trim() : '', paid: paid === true });
        }
    }

    return result;
}

// The file is written by tools/berita/berita.py, it does not exist when this tool is not used
export function parseNews(data: unknown): News | null {
    if (!isObject(data)) {
        return null;
    }

    const { day, intro, finance, technology } = data as Record<string, unknown>;
    return { day: isString(day) && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '', intro: isString(intro) ? intro.trim() : '', finance: parseNewsItems(finance), technology: parseNewsItems(technology) };
}

export function getNewsAge(time: number, now: number): { unit: 'minutesAgo' | 'hoursAgo' | 'daysAgo', value: number } | null {
    if (time <= 0) {
        return null;
    }

    const minutes = Math.max(1, Math.floor((now - time) / 60));

    if (minutes < 60) {
        return { unit: 'minutesAgo', value: minutes };
    } else if (minutes < 24 * 60) {
        return { unit: 'hoursAgo', value: Math.floor(minutes / 60) };
    }

    return { unit: 'daysAgo', value: Math.floor(minutes / 60 / 24) };
}
