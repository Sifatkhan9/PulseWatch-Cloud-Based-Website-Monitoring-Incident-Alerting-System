const formatLog = (level, scope, message, meta) => {
  const timestamp = new Date().toISOString();
  const base = `[${timestamp}] [${level}] [${scope}] ${message}`;
  if (meta !== undefined) {
    return `${base} ${typeof meta === 'string' ? meta : JSON.stringify(meta)}`;
  }
  return base;
};

export const logger = {
  info(scope, message, meta) {
    console.log(formatLog('INFO', scope, message, meta));
  },
  warn(scope, message, meta) {
    console.warn(formatLog('WARN', scope, message, meta));
  },
  error(scope, message, meta) {
    console.error(formatLog('ERROR', scope, message, meta));
  },
};
