export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ env }, { scheduleCleanUp }] = await Promise.all([
    import('@/server/core/env'),
    import('@/server/core/maintenance'),
  ]);
  // Fail at boot, not on the first request, when configuration is wrong.
  env();
  scheduleCleanUp();
}
