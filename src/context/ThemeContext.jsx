/* oxlint-disable react/only-export-components */
import React, { createContext, useContext, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { soundFX } from '../utils/audio.js';

const THEME_STORAGE_KEY = 'portfolio_theme';
const THEME_OVERRIDE_KEY = 'portfolio_theme_override';

/**
 * Automatic day/night theme by Indian Standard Time (Asia/Kolkata),
 * regardless of the visitor's own timezone or OS setting:
 *   06:00 IST – 18:00 IST  -> light (day mode)
 *   18:00 IST – 06:00 IST  -> dark  (night mode)
 * A manual toggle overrides the schedule only until the next
 * 06:00/18:00 IST switch, after which automatic mode resumes.
 */
const DAY_START_HOUR_IST = 6;
const NIGHT_START_HOUR_IST = 18;

function getISTParts(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type) => Number(parts.find((part) => part.type === type)?.value || 0);
    return { hour: get('hour') % 24, minute: get('minute'), second: get('second') };
  } catch {
    // Fallback: IST is a fixed UTC+05:30 offset (no daylight saving).
    const ist = new Date(date.getTime() + (5 * 60 + 30) * 60 * 1000);
    return { hour: ist.getUTCHours(), minute: ist.getUTCMinutes(), second: ist.getUTCSeconds() };
  }
}

export function getThemeForIST(date = new Date()) {
  const { hour } = getISTParts(date);
  return hour >= DAY_START_HOUR_IST && hour < NIGHT_START_HOUR_IST ? 'light' : 'dark';
}

/** Milliseconds from now until the next 06:00 / 18:00 IST switch. */
function msUntilNextISTSwitch(date = new Date()) {
  const { hour, minute, second } = getISTParts(date);
  const secondsToday = hour * 3600 + minute * 60 + second;
  const boundaries = [DAY_START_HOUR_IST * 3600, NIGHT_START_HOUR_IST * 3600, 24 * 3600 + DAY_START_HOUR_IST * 3600];
  const next = boundaries.find((boundary) => boundary > secondsToday) ?? boundaries[boundaries.length - 1];
  return Math.max(1000, (next - secondsToday) * 1000 + 250);
}

function readManualOverride() {
  try {
    const raw = localStorage.getItem(THEME_OVERRIDE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if ((parsed?.theme === 'light' || parsed?.theme === 'dark') && typeof parsed?.until === 'number' && parsed.until > Date.now()) {
      return parsed.theme;
    }
    localStorage.removeItem(THEME_OVERRIDE_KEY);
  } catch {
    // localStorage may fail in restricted/private contexts
  }
  return null;
}

function saveManualOverride(theme) {
  try {
    localStorage.setItem(THEME_OVERRIDE_KEY, JSON.stringify({
      theme,
      until: Date.now() + msUntilNextISTSwitch(),
    }));
  } catch {
    // Ignore write errors in restricted mode
  }
}

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    // 0. URL param (?theme=light or ?theme=dark) counts as a manual
    //    override until the next IST day/night switch.
    if (typeof window !== 'undefined' && window.location) {
      try {
        const params = new URLSearchParams(window.location.search);
        const urlTheme = params.get('theme');
        if (urlTheme === 'light' || urlTheme === 'dark') {
          saveManualOverride(urlTheme);
          return urlTheme;
        }
      } catch {
        // Fallback on restricted/SSR contexts
      }
    }
    // 1. A still-valid manual override wins.
    const override = readManualOverride();
    if (override) return override;
    // 2. Otherwise the IST clock decides.
    return getThemeForIST();
  });

  const transitionTimerRef = useRef(null);

  // Manual theme change (toggle button, terminal, control center):
  // applies now and holds until the next 06:00/18:00 IST switch.
  const setTheme = useCallback((next) => {
    setThemeState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      if (resolved === 'light' || resolved === 'dark') {
        saveManualOverride(resolved);
        return resolved;
      }
      return prev;
    });
  }, []);

  // Apply theme changes to document and attributes
  useEffect(() => {
    const root = document.documentElement;

    // Apply temporary transition class for smooth theme shift
    root.classList.add('theme-transition');
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = setTimeout(() => {
      root.classList.remove('theme-transition');
    }, 350);

    if (theme === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }

    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore write errors in restricted mode
    }

    return () => {
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
      }
    };
  }, [theme]);

  // Automatic IST day/night switching: fire exactly at the next
  // 06:00/18:00 IST boundary (also re-check when the tab wakes up,
  // since timers pause in background tabs / sleeping phones).
  useEffect(() => {
    let timer = null;

    const applyScheduledTheme = () => {
      if (readManualOverride()) {
        schedule();
        return;
      }
      const scheduled = getThemeForIST();
      setThemeState((prev) => {
        if (prev !== scheduled && typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('portfolio:announce', {
              detail: {
                message: scheduled === 'dark' ? 'Night mode (IST)' : 'Day mode (IST)',
                priority: 'polite',
              },
            })
          );
        }
        return scheduled;
      });
      schedule();
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(applyScheduledTheme, msUntilNextISTSwitch());
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        applyScheduledTheme();
      }
    };

    schedule();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Listen for cross-tab manual override synchronization
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleStorage = (e) => {
      if (e.key === THEME_OVERRIDE_KEY) {
        const override = readManualOverride();
        setThemeState(override || getThemeForIST());
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const nextTheme = prev === 'dark' ? 'light' : 'dark';
      saveManualOverride(nextTheme);
      // Play audio feedback safely
      try {
        if (soundFX && typeof soundFX.playSparkle === 'function') {
          soundFX.playSparkle();
        }
      } catch (err) {
        console.warn('Theme audio feedback skipped:', err);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('portfolio:announce', {
            detail: { message: `Switched to ${nextTheme} mode`, priority: 'polite' }
          })
        );
      }
      return nextTheme;
    });
  }, []);

  const value = useMemo(() => ({
    theme,
    isDark: theme === 'dark',
    toggleTheme,
    setTheme,
  }), [theme, toggleTheme, setTheme]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
