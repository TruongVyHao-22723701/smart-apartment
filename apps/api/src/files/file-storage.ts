import { randomUUID } from 'node:crypto';
import { type ReadStream, createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';

export const FILE_CONFIG = Symbol('FILE_CONFIG');

export interface FileConfig {
  /** Directory outside any web root; a Docker volume in Compose. */
  storageDir: string;
}

export function fileConfigFromEnv(env: NodeJS.ProcessEnv = process.env): FileConfig {
  return { storageDir: env.FILE_STORAGE_DIR?.trim() || './var/files' };
}

const KEY = /^[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{32}$/;

/**
 * Content on the local disk under random keys (`ab/cd/<32 hex>`): no original name, no person, no
 * extension. Written to a temporary name and renamed, so a reader never sees half a file.
 */
@Injectable()
export class FileStorage {
  private readonly root: string;

  constructor(@Inject(FILE_CONFIG) config: FileConfig) {
    this.root = resolve(config.storageDir);
  }

  async write(content: Buffer): Promise<string> {
    const id = randomUUID().replaceAll('-', '');
    const key = `${id.slice(0, 2)}/${id.slice(2, 4)}/${id}`;
    const target = this.path(key);
    const temp = join(this.root, '.tmp', id);
    await mkdir(dirname(temp), { recursive: true });
    await mkdir(dirname(target), { recursive: true });
    try {
      await writeFile(temp, content, { flag: 'wx', mode: 0o600 });
      await rename(temp, target);
    } catch (err) {
      await rm(temp, { force: true });
      throw err;
    }
    return key;
  }

  /** Best effort: a failure to delete must not hide the error that caused the clean-up. */
  async remove(key: string): Promise<void> {
    await rm(this.path(key), { force: true }).catch(() => undefined);
  }

  /** Retention must surface I/O failures for retry; a missing file is already cleaned. */
  async removeExpired(key: string): Promise<boolean> {
    try {
      await rm(this.path(key));
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw err;
    }
  }

  /** Opens for reading; `undefined` when the content is gone (the caller decides what to answer). */
  async open(key: string): Promise<ReadStream | undefined> {
    const path = this.path(key);
    const present = await stat(path).then(
      (s) => s.isFile(),
      () => false,
    );
    return present ? createReadStream(path) : undefined;
  }

  private path(key: string): string {
    // Keys are generated here; the check keeps a corrupted row from escaping the directory.
    if (!KEY.test(key)) throw new Error('invalid storage key');
    return join(this.root, ...key.split('/'));
  }
}
