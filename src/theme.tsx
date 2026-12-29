import { createContext, useContext } from 'react';

/** The colors of the charts. */
export const THEMES = {
  Dark: { background: '#000000', text: '#dce2e8', area: '#7fb2e0', section: '#ff4fa0', city: '#ffffff', state: '#aebccb', county: '#4a5866', ground: 0.7 },
  Light: { background: '#ffffff', text: '#1c2630', area: '#2a6fb0', section: '#d6006c', city: '#10181f', state: '#33414e', county: '#a9b4be', ground: 1 },
} as const;

export type Theme = typeof THEMES[keyof typeof THEMES];

const ThemeContext = createContext<Theme>(THEMES.Dark);

export const ThemeProvider = ThemeContext.Provider;

export function useTheme() {
  return useContext(ThemeContext);
}
