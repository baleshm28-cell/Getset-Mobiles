import type { ThemeMode, VisualTheme } from '../types/navigation';

export const VISUAL_THEME_STORAGE_KEY = 'gsm_visual_theme_v1';
export const THEME_SNAPSHOT_STORAGE_KEY = 'gsm_previous_theme_snapshot_v1';

/**
 * Saved snapshot of the pre-glass GetSetMobiles visual theme (colours, fonts,
 * flat surfaces) so "go back to previous state" restores only visual styling
 * without touching features, sidebar, back navigation, or user data.
 */
export const SAVED_LEGACY_THEME_SNAPSHOT = {
  id: 'legacy' as const,
  label: 'Previous Classic Theme',
  fonts: {
    display: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
    body: '"DM Sans", system-ui, -apple-system, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
  light: {
    bgGradient: 'linear-gradient(135deg, #cbb8f4 0%, #e4def9 48%, #aedcbf 100%)',
    surface: '#ffffff',
    surfaceMuted: '#f5f2fb',
    border: 'rgba(76, 58, 122, 0.22)',
    ink: '#1b1120',
    inkMuted: '#4b3d59',
    accent: '#9d174d',
    chrome: '#160711',
  },
  dark: {
    bgGradient: 'linear-gradient(160deg, #0b0507 12%, #2f0d1b 56%, #742c44 100%)',
    surface: '#1b0a12',
    surfaceMuted: '#29111d',
    border: 'rgba(244, 180, 198, 0.22)',
    ink: '#f8eef1',
    inkMuted: '#d5bcc3',
    accent: '#be2b5b',
    chrome: '#12040a',
  },
};

export function readInitialVisualTheme(): VisualTheme {
  if (typeof window === 'undefined') return 'glass';
  try {
    // Persist the pre-glass snapshot automatically so theme undo is always backed up
    if (!window.localStorage.getItem(THEME_SNAPSHOT_STORAGE_KEY)) {
      window.localStorage.setItem(
        THEME_SNAPSHOT_STORAGE_KEY,
        JSON.stringify(SAVED_LEGACY_THEME_SNAPSHOT),
      );
    }
    const saved = window.localStorage.getItem(VISUAL_THEME_STORAGE_KEY);
    if (saved === 'legacy' || saved === 'glass') {
      return saved;
    }
  } catch {
    // Ignore storage restrictions in embedded iframes
  }
  return 'glass';
}

export function applyVisualThemeAttributes(visualTheme: VisualTheme, themeMode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-visual-theme', visualTheme);
  if (themeMode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  try {
    window.localStorage.setItem(VISUAL_THEME_STORAGE_KEY, visualTheme);
  } catch {
    // Ignore storage restrictions
  }
}
