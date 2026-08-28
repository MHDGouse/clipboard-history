/**
 * textUtils.js — Shared text analysis utilities
 *
 * Provides text subtype detection used by both clipboardMonitor
 * and historyStore to classify clipboard text entries.
 */

/**
 * Detect the subtype of a clipboard text entry.
 * @param {string} text - The clipboard text content
 * @returns {string} 'link', 'color', or 'text'
 */
export function detectTextSubtype(text) {
    if (!text)
        return 'text';
    const trimmed = text.trim();

    if (/^(https?:\/\/|ftps?:\/\/|www\.)[^\s]+$/i.test(trimmed) ||
        /^[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+(\\/[^\s]*)?$/i.test(trimmed))
        return 'link';

    if (/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed))
        return 'color';

    if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*(,\s*[\d.]+%?\s*)?\)$/i.test(trimmed))
        return 'color';

    if (/^hsla?\(\s*\d+\s*,\s*\d+%\s*,\s*\d+%\s*(,\s*[\d.]+%?\s*)?\)$/i.test(trimmed))
        return 'color';

    return 'text';
}
