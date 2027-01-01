function loadConfig(env = process.env) {
  const port = env.PORT === undefined ? 3000 : Number(env.PORT);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a whole number between 1 and 65535');
  }

  return {
    port,
    siteDir: env.SITE_DIR || 'out',
    appEnv: env.APP_ENV || 'development',
    dbUrl: env.DB_URL || null,
    banner: env.BANNER || ''
  };
}

module.exports = { loadConfig };