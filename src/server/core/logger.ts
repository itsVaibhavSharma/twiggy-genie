import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'twiggy-genie' },
  redact: ['token', 'password', 'authorization', '*.token', '*.password', '*.authorization'],
});
