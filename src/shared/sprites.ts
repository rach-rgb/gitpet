/**
 * Interface for pet sprites defined as pixel maps.
 * Adheres to .agent/clean-code.md conventions.
 */

export interface ColorPalette {
    [key: string]: string | undefined;
    outline: string;
    primary?: string; // Legacy
    secondary?: string; // Legacy
    base?: string;
    shadow?: string;
    highlight?: string;
    accent1?: string;
    accent2?: string;
    eye?: string;
    eyeHighlight?: string;
}


export const BASE_PALETTES: Record<string, ColorPalette> = {
    lone_coder: {
        outline: '#06091c',
        primary: '#2f6158',
        secondary: '#283f68',
        base: '#2f6158',
        shadow: '#283f68',
        highlight: '#4f8f7e',
        accent1: '#25ffe2',
        accent1Shade: '#0ac5ac',
        glow: '#9dfff8',
        accent2: '#e8a62c',
        iris: '#fcf67e',
        eye: '#ffffff',
        shell: '#ede4d3',
        shellShade: '#d4c6ac',
        accent1Light: '#66ffeb',
        secondaryShade: '#24335a',
    },
    collaborator: {
        outline: '#070403',
        primary: '#ee9a38',
        secondary: '#b86d31',
        base: '#ee9a38',
        shadow: '#b86d31',
        accent2: '#623327',
        accent1: '#8fc0e6',
        eye: '#f6f1e7',
        red: '#ae3a32',
        accent1Shade: '#7294b8',
        highlight: '#f2b064',
        secondaryShade: '#905631',
    },
    craftsman: {
        outline: '#0a0403',
        primary: '#8c4827',
        secondary: '#6c381c',
        base: '#8c4827',
        shadow: '#6c381c',
        stripe: '#472515',
        wood: '#b67d3c',
        apron: '#bb905b',
        accent1: '#f7cb2b',
        accent2: '#b3b2b2',
        metalShade: '#6f6d6e',
        eye: '#f6f1e7',
        accent1Light: '#f9db6b',
        accent2Light: '#cac9c9',
        apronLight: '#cfb18c',
        apronShade: '#937050',
        highlight: '#a57057',
        secondaryShade: '#582e21',
        woodLight: '#cca476',
        woodShade: '#8f6239',
    },
    architect: {
        outline: '#060503',
        primary: '#faeb84',
        secondary: '#e6cf5c',
        base: '#faeb84',
        shadow: '#e6cf5c',
        comb: '#fbe02a',
        accent2: '#f98e3e',
        accent1: '#7dcea0',
        glow: '#a4f0c2',
        accent1Shade: '#476853',
        red: '#ae3a39',
        eye: '#fefefe',
        accent1Light: '#a4ddbc',
        accent2Light: '#fbb078',
        accent2Shade: '#c16e3a',
        combLight: '#fce96a',
        combShade: '#c3ac2c',
        highlight: '#fbef9f',
        secondaryShade: '#b39f51',
    },
    sprinter: {
        outline: '#050503',
        primary: '#fbd800',
        secondary: '#b99d16',
        base: '#fbd800',
        shadow: '#b99d16',
        accent1: '#00f4f6',
        accent1Shade: '#10b8b7',
        glow: '#a6f5f4',
        accent2: '#1c433f',
        eye: '#ffffff',
        accent1Light: '#4cf7f9',
        accent2Shade: '#1c363b',
        highlight: '#fce138',
        secondaryShade: '#917a1c',
    },
    egg: {
        outline: '#333333',
        primary: '#f3f3f3',
        secondary: '#e0e0e0',
        base: '#f3f3f3',
        shadow: '#e0e0e0',
        highlight: '#ffffff',
        accent1: '#f48c8c', // Blush
        accent2: '#f5a623', // Beak
        eye: '#ffffff',
        shell: '#fffaf0',
    },
};
