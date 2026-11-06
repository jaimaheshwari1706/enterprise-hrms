import { createSlice } from '@reduxjs/toolkit';

const MODE_KEY = 'hrms-theme';
const COLOR_KEY = 'hrms-color-theme';

/* ─── 5 Color Themes ─── */
export const COLOR_THEMES = {
  purple: {
    id: 'purple',
    label: 'Royal Purple',
    navbar: '#542ea7',
    navbarHover: '#45248c',
    swatch: '#542ea7',
    accent: '#7c3aed',
    activeTab: '#542ea7',
    darkActiveTab: '#a78bfa',
    sidebarActive: '#542ea7',
  },
  blue: {
    id: 'blue',
    label: 'Ocean Blue',
    navbar: '#1e40af',
    navbarHover: '#1e3a8a',
    swatch: '#1e40af',
    accent: '#3b82f6',
    activeTab: '#1e40af',
    darkActiveTab: '#60a5fa',
    sidebarActive: '#1e40af',
  },
  teal: {
    id: 'teal',
    label: 'Emerald Teal',
    navbar: '#0f766e',
    navbarHover: '#115e59',
    swatch: '#0f766e',
    accent: '#14b8a6',
    activeTab: '#0f766e',
    darkActiveTab: '#2dd4bf',
    sidebarActive: '#0f766e',
  },
  rose: {
    id: 'rose',
    label: 'Rose Pink',
    navbar: '#be123c',
    navbarHover: '#9f1239',
    swatch: '#be123c',
    accent: '#f43f5e',
    activeTab: '#be123c',
    darkActiveTab: '#fb7185',
    sidebarActive: '#be123c',
  },
  slate: {
    id: 'slate',
    label: 'Dark Slate',
    navbar: '#1e293b',
    navbarHover: '#0f172a',
    swatch: '#1e293b',
    accent: '#475569',
    activeTab: '#334155',
    darkActiveTab: '#94a3b8',
    sidebarActive: '#334155',
  },
};

function readStoredMode() {
  try {
    const stored = localStorage.getItem(MODE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    /* private mode / blocked storage */
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredColor() {
  try {
    const stored = localStorage.getItem(COLOR_KEY);
    if (stored && COLOR_THEMES[stored]) return stored;
  } catch {
    /* ignore */
  }
  return 'purple';
}

function applyMode(mode) {
  document.documentElement.classList.toggle('dark', mode === 'dark');
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}

function applyColor(colorId) {
  const theme = COLOR_THEMES[colorId] || COLOR_THEMES.purple;
  document.documentElement.style.setProperty('--theme-navbar', theme.navbar);
  document.documentElement.style.setProperty('--theme-navbar-hover', theme.navbarHover);
  document.documentElement.style.setProperty('--theme-accent', theme.accent);
  document.documentElement.style.setProperty('--theme-active-tab', theme.activeTab);
  document.documentElement.style.setProperty('--theme-dark-active-tab', theme.darkActiveTab);
  try {
    localStorage.setItem(COLOR_KEY, colorId);
  } catch {
    /* ignore */
  }
}

// Applied synchronously before first render
const initialMode = readStoredMode();
const initialColor = readStoredColor();
document.documentElement.classList.toggle('dark', initialMode === 'dark');
applyColor(initialColor);

const themeSlice = createSlice({
  name: 'theme',
  initialState: {
    mode: initialMode,    // 'light' | 'dark'
    colorTheme: initialColor, // 'purple' | 'blue' | 'teal' | 'rose' | 'slate'
  },
  reducers: {
    toggleTheme(state) {
      state.mode = state.mode === 'dark' ? 'light' : 'dark';
      applyMode(state.mode);
    },
    setTheme(state, action) {
      state.mode = action.payload;
      applyMode(state.mode);
    },
    setColorTheme(state, action) {
      const colorId = action.payload;
      if (COLOR_THEMES[colorId]) {
        state.colorTheme = colorId;
        applyColor(colorId);
      }
    },
  },
});

export const { toggleTheme, setTheme, setColorTheme } = themeSlice.actions;

// Selectors
export const selectColorTheme = (state) => COLOR_THEMES[state.theme.colorTheme] || COLOR_THEMES.purple;
export const selectColorThemeId = (state) => state.theme.colorTheme;

export default themeSlice.reducer;
