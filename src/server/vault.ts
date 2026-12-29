/**
 * Everything the server keeps, encrypted on its disk. A random key encrypts each item, and the passphrase encrypts that key.
 * Whoever copies the files learns nothing without the passphrase, and neither does the server itself once it is locked.
 */
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs';
import path from 'node:path';

/** One opening costs 128 MB and a good part of a second, to us and to whoever tries to guess. */
const COST = { N: 2 ** 17, r: 8, p: 1 };
const [NONCE, TAG, KEY] = [12, 16, 32];
/** Days of progress kept beside the current one. */
export const COPIES = 14;
export const SHORTEST = 12;
export const NAME = /^athena(\.[a-z0-9]{1,30}){1,4}$/;
const DAY = /^\d{4}-\d\d-\d\d$/;

/** The label is part of the seal: a file put in the place of another one does not open. */
export function seal(key: Buffer, label: string, text: Buffer): Buffer {
  const nonce = randomBytes(NONCE);
  const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG }).setAAD(Buffer.from(label));
  const hidden = Buffer.concat([cipher.update(text), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), hidden]);
}
/** Throws when the key, the label or a single bit is not the right one. */
export function unseal(key: Buffer, label: string, sealed: Buffer): Buffer {
  const cipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, NONCE), { authTagLength: TAG }).setAAD(Buffer.from(label)).setAuthTag(sealed.subarray(NONCE, NONCE + TAG));
  return Buffer.concat([cipher.update(sealed.subarray(NONCE + TAG)), cipher.final()]);
}

interface Head { version: 1; N: number; r: number; p: number; salt: string; key: string }
export interface Item { v: number; text: string }

export class Vault {
  private readonly folder: string;
  /** One derivation at a time: several would exhaust the memory of the container. */
  private turn: Promise<unknown> = Promise.resolve();
  constructor(folder: string) {
    this.folder = folder;
    for (const f of ['items', 'copies']) mkdirSync(path.join(folder, f), { recursive: true, mode: 0o700 });
  }
  private get head(): string { return path.join(this.folder, 'vault.json'); }
  get exists(): boolean { return existsSync(this.head); }

  private derive(passphrase: string, { N, r, p, salt }: Pick<Head, 'N' | 'r' | 'p' | 'salt'>): Promise<Buffer> {
    const work = this.turn.then(() => new Promise<Buffer>((done, fail) => scrypt(passphrase.normalize('NFKC'), Buffer.from(salt, 'base64'), KEY, { N, r, p, maxmem: 256 * 2 ** 20 }, (e, key) => (e ? fail(e) : done(key)))));
    this.turn = work.catch(() => undefined);
    return work;
  }
  private async lockWith(passphrase: string, key: Buffer): Promise<void> {
    const how = { ...COST, salt: randomBytes(16).toString('base64') };
    const outer = await this.derive(passphrase, how);
    const head: Head = { version: 1, ...how, key: seal(outer, 'athena key', key).toString('base64') };
    outer.fill(0);
    this.write(this.head, Buffer.from(JSON.stringify(head)));
  }
  async create(passphrase: string): Promise<Buffer> {
    const key = randomBytes(KEY);
    await this.lockWith(passphrase, key);
    return key;
  }
  /** Undefined when the passphrase is not the right one. */
  async open(passphrase: string): Promise<Buffer | undefined> {
    const head = JSON.parse(readFileSync(this.head, 'utf8')) as Head;
    if (head.version !== 1) throw new Error('This data was written by a newer version of Athena.');
    const outer = await this.derive(passphrase, head);
    try { return unseal(outer, 'athena key', Buffer.from(head.key, 'base64')); } catch { return undefined; } finally { outer.fill(0); }
  }
  /** The items stay as they are: only their key is locked again. */
  change = (passphrase: string, key: Buffer): Promise<void> => this.lockWith(passphrase, key);

  private place(name: string): string {
    if (!NAME.test(name)) throw new Error('not a name');
    return path.join(this.folder, 'items', `${name}.bin`);
  }
  names(): string[] { return readdirSync(path.join(this.folder, 'items')).filter((f) => f.endsWith('.bin')).map((f) => f.slice(0, -4)).filter((n) => NAME.test(n)).sort(); }
  /** Throws when the file is damaged. */
  get(key: Buffer, name: string): Item | undefined {
    const file = this.place(name);
    return existsSync(file) ? JSON.parse(unseal(key, name, readFileSync(file)).toString()) as Item : undefined;
  }
  put(key: Buffer, name: string, item: Item): void { this.write(this.place(name), seal(key, name, Buffer.from(JSON.stringify(item)))); }
  drop(name: string): void { rmSync(this.place(name), { force: true }); }
  /** A file that no longer opens is kept, out of the way. */
  setAside(name: string): void { renameSync(this.place(name), `${this.place(name)}.damaged-${Date.now()}`); }

  /** Before the first change of a day: what the item was until then. */
  copy(name: string, day: string): void {
    const [from, folder] = [this.place(name), path.join(this.folder, 'copies')];
    const to = path.join(folder, `${day}.bin`);
    if (!existsSync(from) || existsSync(to)) return;
    this.write(to, readFileSync(from));
    for (const old of this.copies().slice(COPIES)) rmSync(path.join(folder, `${old}.bin`));
  }
  copies(): string[] { return readdirSync(path.join(this.folder, 'copies')).filter((f) => f.endsWith('.bin')).map((f) => f.slice(0, -4)).filter((d) => DAY.test(d)).sort().reverse(); }
  readCopy(key: Buffer, name: string, day: string): string | undefined {
    const file = path.join(this.folder, 'copies', `${day}.bin`);
    return DAY.test(day) && existsSync(file) ? (JSON.parse(unseal(key, name, readFileSync(file)).toString()) as Item).text : undefined;
  }

  /** The old file or the new one, never a half, even if the power goes. */
  private write(file: string, bytes: Buffer): void {
    const draft = `${file}.new`;
    const f = openSync(draft, 'w', 0o600);
    try { for (let at = 0; at < bytes.length;) at += writeSync(f, bytes, at); fsyncSync(f); } finally { closeSync(f); }
    renameSync(draft, file);
    const folder = openSync(path.dirname(file), 'r');
    try { fsyncSync(folder); } finally { closeSync(folder); }
  }
}
