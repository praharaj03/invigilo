import "server-only";
function integer(name: string, fallback: number, min: number, max: number) {
  const raw = process.env[name];
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(
      `Invalid ${name}; expected an integer from ${min} to ${max}.`,
    );
  return value;
}
export function databaseOptions() {
  return {
    maxPoolSize: integer("MONGODB_MAX_POOL_SIZE", 10, 1, 100),
    minPoolSize: 0,
    maxIdleTimeMS: integer("MONGODB_MAX_IDLE_TIME_MS", 60_000, 1000, 600_000),
    waitQueueTimeoutMS: integer(
      "MONGODB_WAIT_QUEUE_TIMEOUT_MS",
      5000,
      100,
      60_000,
    ),
    serverSelectionTimeoutMS: integer(
      "MONGODB_SERVER_SELECTION_TIMEOUT_MS",
      8000,
      100,
      60_000,
    ),
  };
}
