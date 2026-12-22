import type { SupportedStorage } from '@supabase/supabase-js';

const STORAGE_NAMESPACE = 'sbauth.v1';
const METADATA_VERSION = 1;
const DEFAULT_MAX_CHUNK_BYTES = 1800;
const MIN_CHUNK_BYTES = 4;
const MAX_CHUNK_BYTES = 1800;
const MAX_CHUNK_COUNT = 1024;
const GENERATION_PATTERN = /^[a-z0-9_-]{1,32}$/;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;

const SHA256_INITIAL_HASH = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
] as const;

const SHA256_ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
] as const;

export interface LegacyAuthStorage {
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

export interface SecureKeyValueStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface SecureAuthStorageOptions {
  maxChunkBytes?: number;
}

interface ChunkMetadata {
  v: 1;
  gen: string;
  count: number;
  length: number;
  sha256: string;
}

export class SecureAuthStorageError extends Error {
  readonly causes: readonly unknown[];

  constructor(message: string, causes: readonly unknown[] = []) {
    super(message);
    this.name = 'SecureAuthStorageError';
    this.causes = causes;
  }
}

let generationCounter = 0;

function rotateRight(value: number, bits: number): number {
  return ((value >>> bits) | (value << (32 - bits))) >>> 0;
}

function encodeUtf8Bytes(input: string): number[] {
  const bytes: number[] = [];

  for (let i = 0; i < input.length; i += 1) {
    let codeUnit = input.charCodeAt(i);

    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        const codePoint =
          0x10000 + ((codeUnit - 0xd800) << 10) + (next - 0xdc00);
        bytes.push(
          0xf0 | (codePoint >> 18),
          0x80 | ((codePoint >> 12) & 0x3f),
          0x80 | ((codePoint >> 6) & 0x3f),
          0x80 | (codePoint & 0x3f),
        );
        i += 1;
        continue;
      }
      // Replace lone high surrogate with U+FFFD to match standard UTF-8 encoding.
      codeUnit = 0xfffd;
    } else if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
      // Replace lone low surrogate with U+FFFD to match standard UTF-8 encoding.
      codeUnit = 0xfffd;
    }

    if (codeUnit <= 0x7f) {
      bytes.push(codeUnit);
    } else if (codeUnit <= 0x7ff) {
      bytes.push(0xc0 | (codeUnit >> 6), 0x80 | (codeUnit & 0x3f));
    } else {
      bytes.push(
        0xe0 | (codeUnit >> 12),
        0x80 | ((codeUnit >> 6) & 0x3f),
        0x80 | (codeUnit & 0x3f),
      );
    }
  }

  return bytes;
}

function sha256Hex(input: string): string {
  const bytes = encodeUtf8Bytes(input);
  const bitLength = bytes.length * 8;

  bytes.push(0x80);
  while (bytes.length % 64 !== 56) {
    bytes.push(0);
  }

  const highBits = Math.floor(bitLength / 0x100000000);
  const lowBits = bitLength >>> 0;
  bytes.push(
    (highBits >>> 24) & 0xff,
    (highBits >>> 16) & 0xff,
    (highBits >>> 8) & 0xff,
    highBits & 0xff,
    (lowBits >>> 24) & 0xff,
    (lowBits >>> 16) & 0xff,
    (lowBits >>> 8) & 0xff,
    lowBits & 0xff,
  );

  let h0: number = SHA256_INITIAL_HASH[0];
  let h1: number = SHA256_INITIAL_HASH[1];
  let h2: number = SHA256_INITIAL_HASH[2];
  let h3: number = SHA256_INITIAL_HASH[3];
  let h4: number = SHA256_INITIAL_HASH[4];
  let h5: number = SHA256_INITIAL_HASH[5];
  let h6: number = SHA256_INITIAL_HASH[6];
  let h7: number = SHA256_INITIAL_HASH[7];

  const schedule = new Uint32Array(64);

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      const idx = offset + i * 4;
      schedule[i] =
        ((bytes[idx] << 24) |
          (bytes[idx + 1] << 16) |
          (bytes[idx + 2] << 8) |
          bytes[idx + 3]) >>>
        0;
    }

    for (let i = 16; i < 64; i += 1) {
      const s0 =
        (rotateRight(schedule[i - 15], 7) ^
          rotateRight(schedule[i - 15], 18) ^
          (schedule[i - 15] >>> 3)) >>>
        0;
      const s1 =
        (rotateRight(schedule[i - 2], 17) ^
          rotateRight(schedule[i - 2], 19) ^
          (schedule[i - 2] >>> 10)) >>>
        0;
      schedule[i] = (schedule[i - 16] + s0 + schedule[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = (rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (h + S1 + ch + SHA256_ROUND_CONSTANTS[i] + schedule[i]) >>> 0;
      const S0 = (rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

function getCodePointUtf8ByteLength(codePoint: number): number {
  if (codePoint <= 0x7f) return 1;
  if (codePoint <= 0x7ff) return 2;
  if (codePoint <= 0xffff) return 3;
  return 4;
}

function splitIntoUtf8Chunks(value: string, maxChunkBytes: number): string[] {
  if (value.length === 0) {
    return [];
  }

  const chunks: string[] = [];
  let startIndex = 0;
  let currentBytes = 0;

  for (let i = 0; i < value.length; ) {
    const codePoint = value.codePointAt(i) ?? 0;
    const codeUnitLength = codePoint > 0xffff ? 2 : 1;
    const byteLength = getCodePointUtf8ByteLength(codePoint);

    if (currentBytes > 0 && currentBytes + byteLength > maxChunkBytes) {
      chunks.push(value.slice(startIndex, i));
      startIndex = i;
      currentBytes = 0;
    }

    currentBytes += byteLength;
    i += codeUnitLength;
  }

  if (startIndex < value.length) {
    chunks.push(value.slice(startIndex));
  }

  return chunks;
}

function getKeyPrefix(logicalKey: string): string {
  return `${STORAGE_NAMESPACE}.${sha256Hex(logicalKey)}`;
}

function getMetaKey(logicalKey: string): string {
  return `${getKeyPrefix(logicalKey)}.meta`;
}

function getChunkKey(logicalKey: string, gen: string, index: number): string {
  return `${getKeyPrefix(logicalKey)}.g.${gen}.c.${index}`;
}

function createGenerationId(previousGen?: string): string {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    generationCounter = (generationCounter + 1) % 0x100000;
    const candidate = `${Date.now().toString(36)}${generationCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`.slice(
      0,
      32,
    );
    if (candidate !== previousGen && GENERATION_PATTERN.test(candidate)) {
      return candidate;
    }
  }

  return `g${generationCounter.toString(36)}${previousGen === 'fallback' ? '1' : '0'}`;
}

function parseMetadata(raw: string): ChunkMetadata | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  if (
    record.v !== METADATA_VERSION ||
    typeof record.gen !== 'string' ||
    !GENERATION_PATTERN.test(record.gen) ||
    typeof record.count !== 'number' ||
    !Number.isSafeInteger(record.count) ||
    record.count < 0 ||
    record.count > MAX_CHUNK_COUNT ||
    typeof record.length !== 'number' ||
    !Number.isSafeInteger(record.length) ||
    record.length < 0 ||
    typeof record.sha256 !== 'string' ||
    !SHA256_HEX_PATTERN.test(record.sha256)
  ) {
    return null;
  }

  return {
    v: METADATA_VERSION,
    gen: record.gen,
    count: record.count,
    length: record.length,
    sha256: record.sha256,
  };
}

function resolveMaxChunkBytes(options?: SecureAuthStorageOptions): number {
  const candidate = options?.maxChunkBytes ?? DEFAULT_MAX_CHUNK_BYTES;
  if (
    !Number.isSafeInteger(candidate) ||
    candidate < MIN_CHUNK_BYTES ||
    candidate > MAX_CHUNK_BYTES
  ) {
    throw new SecureAuthStorageError(
      `maxChunkBytes must be an integer between ${MIN_CHUNK_BYTES} and ${MAX_CHUNK_BYTES}.`,
    );
  }
  return candidate;
}

export function createSecureAuthStorage(
  legacyStorage: LegacyAuthStorage,
  secureStorage: SecureKeyValueStorage,
  options?: SecureAuthStorageOptions,
): SupportedStorage {
  const maxChunkBytes = resolveMaxChunkBytes(options);
  const keyQueues = new Map<string, Promise<void>>();

  const runExclusive = async <T>(
    logicalKey: string,
    task: () => Promise<T>,
  ): Promise<T> => {
    const previous = keyQueues.get(logicalKey) ?? Promise.resolve();
    let releaseCurrent!: () => void;
    const current = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });
    const tail = previous.then(() => current);
    keyQueues.set(logicalKey, tail);

    await previous;
    try {
      return await task();
    } finally {
      releaseCurrent();
      if (keyQueues.get(logicalKey) === tail) {
        keyQueues.delete(logicalKey);
      }
    }
  };

  const cleanupGenerationChunksBestEffort = async (
    logicalKey: string,
    gen: string,
    count: number,
  ): Promise<void> => {
    for (let i = 0; i < count; i += 1) {
      try {
        await secureStorage.deleteItemAsync(getChunkKey(logicalKey, gen, i));
      } catch {
        // Best-effort cleanup for uncommitted or superseded chunks.
      }
    }
  };

  const removeLegacyStorageEntryBestEffort = (logicalKey: string): void => {
    try {
      if (legacyStorage.getItem(logicalKey) !== null) {
        legacyStorage.removeItem(logicalKey);
      }
    } catch {
      // Keep the legacy entry intact so a subsequent access can retry cleanup.
    }
  };

  const cleanupLegacyEntriesBestEffort = async (
    logicalKey: string,
  ): Promise<void> => {
    try {
      const rawSecureValue = await secureStorage.getItemAsync(logicalKey);
      if (rawSecureValue !== null) {
        await secureStorage.deleteItemAsync(logicalKey);
      }
    } catch {
      // Keep the legacy raw SecureStore entry intact for a future cleanup attempt.
    }

    removeLegacyStorageEntryBestEffort(logicalKey);
  };

  const cleanupLegacyEntries = async (logicalKey: string): Promise<void> => {
    const rawSecureValue = await secureStorage.getItemAsync(logicalKey);
    if (rawSecureValue !== null) {
      await secureStorage.deleteItemAsync(logicalKey);
    }

    if (legacyStorage.getItem(logicalKey) !== null) {
      legacyStorage.removeItem(logicalKey);
    }
  };

  const readValidatedChunks = async (
    logicalKey: string,
    metadata: ChunkMetadata,
  ): Promise<string> => {
    const parts: string[] = [];

    for (let i = 0; i < metadata.count; i += 1) {
      const chunk = await secureStorage.getItemAsync(
        getChunkKey(logicalKey, metadata.gen, i),
      );
      if (chunk === null) {
        throw new SecureAuthStorageError(
          'Stored Supabase auth session is incomplete.',
        );
      }
      parts.push(chunk);
    }

    const combined = parts.join('');
    if (
      combined.length !== metadata.length ||
      sha256Hex(combined) !== metadata.sha256
    ) {
      throw new SecureAuthStorageError(
        'Stored Supabase auth session failed integrity verification.',
      );
    }

    return combined;
  };

  const writeChunkedValue = async (
    logicalKey: string,
    value: string,
    previousMetadata: ChunkMetadata | null,
  ): Promise<void> => {
    const chunks = splitIntoUtf8Chunks(value, maxChunkBytes);
    if (chunks.length > MAX_CHUNK_COUNT) {
      throw new SecureAuthStorageError(
        'Supabase auth session exceeds the maximum chunk count.',
      );
    }

    const metaKey = getMetaKey(logicalKey);
    const nextGen = createGenerationId(previousMetadata?.gen);
    const nextMetadata: ChunkMetadata = {
      v: METADATA_VERSION,
      gen: nextGen,
      count: chunks.length,
      length: value.length,
      sha256: sha256Hex(value),
    };
    const serializedMetadata = JSON.stringify(nextMetadata);

    let writtenChunks = 0;
    let metadataCommitted = false;

    try {
      for (let i = 0; i < chunks.length; i += 1) {
        const chunkKey = getChunkKey(logicalKey, nextGen, i);
        await secureStorage.setItemAsync(chunkKey, chunks[i]);
        writtenChunks = i + 1;

        const readBackChunk = await secureStorage.getItemAsync(chunkKey);
        if (readBackChunk !== chunks[i]) {
          throw new SecureAuthStorageError(
            'Persisted Supabase auth chunk verification failed.',
          );
        }
      }

      await secureStorage.setItemAsync(metaKey, serializedMetadata);
      const readBackMetadata = await secureStorage.getItemAsync(metaKey);
      if (readBackMetadata !== serializedMetadata) {
        throw new SecureAuthStorageError(
          'Persisted Supabase auth metadata verification failed.',
        );
      }

      metadataCommitted = true;
    } catch (error) {
      if (!metadataCommitted) {
        let safeToRollback = true;
        try {
          const currentMetaRaw = await secureStorage.getItemAsync(metaKey);
          if (currentMetaRaw === serializedMetadata) {
            safeToRollback = false;
          }
        } catch {
          // If metadata state cannot be confirmed, keep the newly written chunks
          // instead of risking deletion of a committed generation.
          safeToRollback = false;
        }

        if (safeToRollback) {
          await cleanupGenerationChunksBestEffort(
            logicalKey,
            nextGen,
            writtenChunks,
          );
        }
      }

      if (error instanceof SecureAuthStorageError) {
        throw error;
      }

      throw new SecureAuthStorageError(
        'Failed to persist Supabase auth data securely.',
        [error],
      );
    }

    if (previousMetadata && previousMetadata.gen !== nextGen) {
      await cleanupGenerationChunksBestEffort(
        logicalKey,
        previousMetadata.gen,
        previousMetadata.count,
      );
    }
  };

  return {
    getItem: async (key: string): Promise<string | null> =>
      runExclusive(key, async () => {
        const rawMetadata = await secureStorage.getItemAsync(getMetaKey(key));

        if (rawMetadata !== null) {
          const metadata = parseMetadata(rawMetadata);
          if (!metadata) {
            throw new SecureAuthStorageError(
              'Stored Supabase auth metadata is invalid or corrupted.',
            );
          }

          const combined = await readValidatedChunks(key, metadata);
          await cleanupLegacyEntriesBestEffort(key);
          return combined;
        }

        const rawSecureValue = await secureStorage.getItemAsync(key);
        if (rawSecureValue !== null) {
          try {
            await writeChunkedValue(key, rawSecureValue, null);
          } catch (error) {
            if (error instanceof SecureAuthStorageError) {
              throw new SecureAuthStorageError(
                'Legacy SecureStore auth session migration failed.',
                error.causes.length > 0 ? error.causes : [error],
              );
            }
            throw new SecureAuthStorageError(
              'Legacy SecureStore auth session migration failed.',
              [error],
            );
          }

          await cleanupLegacyEntriesBestEffort(key);
          return rawSecureValue;
        }

        const legacyValue = legacyStorage.getItem(key);
        if (legacyValue === null) {
          return null;
        }

        try {
          await writeChunkedValue(key, legacyValue, null);
        } catch (error) {
          if (error instanceof SecureAuthStorageError) {
            throw new SecureAuthStorageError(
              'Legacy auth storage migration failed.',
              error.causes.length > 0 ? error.causes : [error],
            );
          }
          throw new SecureAuthStorageError(
            'Legacy auth storage migration failed.',
            [error],
          );
        }

        removeLegacyStorageEntryBestEffort(key);
        return legacyValue;
      }),

    setItem: async (key: string, value: string): Promise<void> =>
      runExclusive(key, async () => {
        let previousMetadata: ChunkMetadata | null = null;
        const rawMetadata = await secureStorage.getItemAsync(getMetaKey(key));
        if (rawMetadata !== null) {
          previousMetadata = parseMetadata(rawMetadata);
        }

        await writeChunkedValue(key, value, previousMetadata);
        await cleanupLegacyEntries(key);
      }),

    removeItem: async (key: string): Promise<void> =>
      runExclusive(key, async () => {
        const failures: unknown[] = [];
        const metaKey = getMetaKey(key);
        let metadata: ChunkMetadata | null = null;

        try {
          const rawMetadata = await secureStorage.getItemAsync(metaKey);
          if (rawMetadata !== null) {
            metadata = parseMetadata(rawMetadata);
          }
        } catch (error) {
          failures.push(error);
        }

        if (metadata) {
          for (let i = 0; i < metadata.count; i += 1) {
            try {
              await secureStorage.deleteItemAsync(
                getChunkKey(key, metadata.gen, i),
              );
            } catch (error) {
              failures.push(error);
            }
          }
        }

        try {
          await secureStorage.deleteItemAsync(metaKey);
        } catch (error) {
          failures.push(error);
        }

        try {
          await secureStorage.deleteItemAsync(key);
        } catch (error) {
          failures.push(error);
        }

        try {
          legacyStorage.removeItem(key);
        } catch (error) {
          failures.push(error);
        }

        if (failures.length > 0) {
          throw new SecureAuthStorageError(
            'Failed to remove Supabase auth data from local storage.',
            failures,
          );
        }
      }),
  };
}
