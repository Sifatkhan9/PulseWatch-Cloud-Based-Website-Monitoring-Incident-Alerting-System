import { useCallback, useEffect, useState } from 'react';
import { fetchSystemHealth } from '../services/healthService.js';

export function useSystemHealth() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const result = await fetchSystemHealth();
    setHealth(result);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;

    async function load() {
      const result = await fetchSystemHealth();
      if (active) {
        setHealth(result);
        setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  return { health, loading, refresh };
}
