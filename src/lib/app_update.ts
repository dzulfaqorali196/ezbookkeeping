import { getBasePath } from './web.ts';
import logger from './logger.ts';

const CHECK_INTERVAL: number = 60 * 1000;
const ENTRY_SCRIPT_PATTERN: RegExp = /<script[^>]+type="module"[^>]+src="[^"]*?(js\/(?:mobile|desktop)-[^"/]+\.js)"/;

let lastCheckTime: number = Date.now();

export function getEntryScript(html: string): string | null {
    return ENTRY_SCRIPT_PATTERN.exec(html)?.[1] ?? null;
}

// An installed app is rarely closed, so it would keep running an old version for days
export async function reloadWhenUpdated(page: 'mobile' | 'desktop', canReload: () => boolean): Promise<void> {
    if (Date.now() - lastCheckTime < CHECK_INTERVAL) {
        return;
    }

    lastCheckTime = Date.now();

    try {
        const response = await fetch(`${getBasePath()}/${page}`, { cache: 'no-store' });
        const latestScript = response.ok ? getEntryScript(await response.text()) : null;
        const currentScript = getEntryScript(document.documentElement.outerHTML);

        if (latestScript && currentScript && latestScript !== currentScript && canReload()) {
            window.location.reload();
        }
    } catch (error) {
        logger.warn('failed to check for a new version', error);
    }
}
