import { Logger } from '@nestjs/common';
import type { Pool } from 'pg';

const logger = new Logger('Database');

/**
 * QA-09: a server that drops a connection (restart, reset, network cut) must not end the process.
 * `pg-pool` listens for `error` on idle clients only and removes that listener on check-out, so a
 * client inside a transaction would raise an unhandled event. Every client gets its own listener
 * for its whole life. Nothing is retried here: the running query rejects, the server rolls the
 * transaction back (which frees its xact advisory locks), and the pool discards the dead client
 * and opens a new one on next use.
 *
 * Only the error code or class is logged. Driver errors can carry the client object, and with it
 * the connection settings, or quote the user and host in their message.
 */
export const guardPool = (pool: Pool): Pool => {
  pool.on('connect', (client) => {
    let reported = false;
    client.on('error', (err: Error) => {
      if (reported) return; // one dead socket raises more than one event
      reported = true;
      const { code } = err as { code?: unknown };
      const cause = typeof code === 'string' && /^[0-9A-Z_]{1,40}$/.test(code) ? code : err.name;
      logger.warn(`database connection lost (${cause}); the pool replaces it on next use`);
    });
  });
  // The idle-client event is repeated on the pool; the listener above has already reported it.
  pool.on('error', () => undefined);
  return pool;
};
