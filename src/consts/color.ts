import type { ColorValue, ColorStyleValue } from '@/core/color.ts';

const defaultColor: ColorValue = '000000';

export const DEFAULT_ICON_COLOR: ColorValue = defaultColor;
export const DEFAULT_ACCOUNT_COLOR: ColorValue = defaultColor;
export const DEFAULT_CATEGORY_COLOR: ColorValue = defaultColor;

export const DEFAULT_COLOR_STYLE_VARIABLE: ColorStyleValue = 'var(--ebk-icon-default-color)';

const allAvailableColors: ColorValue[] = [
    '000000', // black
    '8e8e93', // gray
    'ff3b30', // red
    'ff2d55', // pink
    'ff6b22', // deep orange
    'ff9500', // orange
    'ffcc00', // yellow
    'cddc39', // lime
    '009688', // teal
    '4cd964', // green
    '5ac8fa', // light blue
    '2196f3', // blue
    '673ab7', // deep purple
    '9c27b0', // purple
];

export const ALL_ACCOUNT_COLORS: ColorValue[] = allAvailableColors;
export const ALL_CATEGORY_COLORS: ColorValue[] = allAvailableColors;

export const DEFAULT_MOBILE_OVERVIEW_WIDGET_LIGHT_BACKGROUND_COLOR: ColorValue = 'cfe1e2';
export const DEFAULT_MOBILE_OVERVIEW_WIDGET_DARK_BACKGROUND_COLOR: ColorValue = '1d4650';
export const DEFAULT_MOBILE_ADD_TRANSACTION_BUTTON_BACKGROUND_COLOR: ColorValue = 'a3c9c9';

export const DEFAULT_CHART_COLORS: ColorValue[] = [
    // Neighbours stay different for people who are colour-blind, on a light and on a dark page
    '0f97a6',
    'd08a1f',
    '7a6ee0',
    '3f9c4e',
    'd0559a',
    '3b7fd9',
    'd3603f',
    '8c9a3a',
    '8a5fb0',
    '6f8488'
];
