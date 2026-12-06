import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'color-scheme';

function getStoredScheme() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'light' || value === 'dark' || value === 'light dark') {
      return value;
    }
  } catch {
    // Ignore storage access errors in restricted browser contexts
  }
  return 'light';
}

function applySchemeToMeta(scheme) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', scheme);
  }
}

export function useColorScheme() {
  const [scheme, setSchemeState] = useState(getStoredScheme);

  const setScheme = useCallback((nextScheme) => {
    setSchemeState(nextScheme);
    applySchemeToMeta(nextScheme);
    try {
      if (nextScheme === 'light dark') {
        localStorage.setItem(STORAGE_KEY, 'light dark');
      } else {
        localStorage.setItem(STORAGE_KEY, nextScheme);
      }
    } catch {
      // Theme still applies to current session even if persistence is blocked
    }
  }, []);

  useEffect(() => {
    applySchemeToMeta(scheme);
  }, [scheme]);

  useEffect(() => {
    function handleStorage(event) {
      if (event.key === STORAGE_KEY) {
        const synced = getStoredScheme();
        setSchemeState(synced);
        applySchemeToMeta(synced);
      }
    }

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  return { scheme, setScheme };
}
