import { checkDatabaseHealth } from '../../config/database.js';
import { checkRedisHealth } from '../../config/redis.js';

export async function getSystemHealth() {
  const [database, redis] = await Promise.all([
    checkDatabaseHealth(),
    checkRedisHealth(),
  ]);

  const isHealthy = database === 'connected' && redis === 'connected';

  return {
    isHealthy,
    status: isHealthy ? 'healthy' : 'degraded',
    database,
    redis,
    uptime: Math.floor(process.uptime()),
  };
}
