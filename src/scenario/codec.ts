/**
 * codec.ts — share-link codec for ScenarioConfig.
 *
 * Encodes a validated config as canonical (recursively key-sorted) JSON in
 * unpadded base64url. Encoding is deterministic for a given config, so the
 * same scenario always produces the same `?scenario=` token. Browser- and
 * Bun-safe: no Node globals. Nothing here throws for bad input.
 */
import { SCENARIO_VERSION, validateScenarioConfig } from './config';
import type { ScenarioConfig, ScenarioFieldError } from './config';

/** Maximum encoded token length (share-URL budget). */
export const MAX_TOKEN_LENGTH = 4096;

const B64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

export type ScenarioCodecErrorCode =
  | 'invalid_config'
  | 'too_long'
  | 'bad_base64'
  | 'bad_json'
  | 'bad_version';

export interface ScenarioCodecError {
  code: ScenarioCodecErrorCode;
  message: string;
  /** Field-level issues, present for `invalid_config`. */
  issues?: ScenarioFieldError[];
}

export type ScenarioEncodeResult =
  | { ok: true; token: string }
  | { ok: false; error: ScenarioCodecError };

export type ScenarioDecodeResult =
  | { ok: true; config: ScenarioConfig }
  | { ok: false; error: ScenarioCodecError };

// ---------------------------------------------------------------------------
// Canonical JSON
// ---------------------------------------------------------------------------

/** Deterministic JSON: object keys sorted, no whitespace, arrays in order. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}

// ---------------------------------------------------------------------------
// base64url (unpadded, strict)
// ---------------------------------------------------------------------------

function base64UrlEncode(bytes: Uint8Array): string {
  let out = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const b0 = bytes[index];
    const b1 = index + 1 < bytes.length ? bytes[index + 1] : undefined;
    const b2 = index + 2 < bytes.length ? bytes[index + 2] : undefined;
    out += B64URL_ALPHABET[b0 >> 2];
    out += B64URL_ALPHABET[((b0 & 0x03) << 4) | ((b1 ?? 0) >> 4)];
    if (b1 === undefined) break;
    out += B64URL_ALPHABET[((b1 & 0x0f) << 2) | ((b2 ?? 0) >> 6)];
    if (b2 === undefined) break;
    out += B64URL_ALPHABET[b2 & 0x3f];
  }
  return out;
}

/** Strict decode: charset check, no padding, and zero trailing bits. */
function base64UrlDecode(token: string): Uint8Array | null {
  if (token.length % 4 === 1) return null;
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of token) {
    const index = B64URL_ALPHABET.indexOf(char);
    if (index < 0) return null;
    buffer = ((buffer << 6) | index) & 0xfff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  }
  if (bits > 0 && buffer !== 0) return null;
  return Uint8Array.from(bytes);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Encodes a config as a share token. Returns structured errors (never throws)
 * for invalid configs and for configs whose token would exceed the limit.
 */
export function encodeScenarioConfig(input: unknown): ScenarioEncodeResult {
  const validation = validateScenarioConfig(input);
  if (!validation.ok) {
    return {
      ok: false,
      error: {
        code: 'invalid_config',
        message: 'config failed scenario validation',
        issues: validation.errors,
      },
    };
  }
  const token = base64UrlEncode(utf8Encoder.encode(canonicalJson(validation.config)));
  if (token.length > MAX_TOKEN_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'too_long',
        message: `encoded token is ${token.length} characters, limit is ${MAX_TOKEN_LENGTH}`,
      },
    };
  }
  return { ok: true, token };
}

/**
 * Decodes a share token back into a validated config. Returns structured
 * errors (never throws) for bad base64url, bad JSON, unsupported version,
 * over-long tokens and invalid payloads.
 */
export function decodeScenarioConfig(input: unknown): ScenarioDecodeResult {
  if (typeof input !== 'string') {
    return { ok: false, error: { code: 'bad_base64', message: 'token must be a string' } };
  }
  if (input.length > MAX_TOKEN_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'too_long',
        message: `token is ${input.length} characters, limit is ${MAX_TOKEN_LENGTH}`,
      },
    };
  }
  const bytes = base64UrlDecode(input);
  if (bytes === null) {
    return {
      ok: false,
      error: {
        code: 'bad_base64',
        message: 'token is not valid base64url (unpadded charset A-Z a-z 0-9 - _)',
      },
    };
  }
  let text: string;
  try {
    text = utf8Decoder.decode(bytes);
  } catch {
    return { ok: false, error: { code: 'bad_json', message: 'token payload is not valid UTF-8' } };
  }
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return { ok: false, error: { code: 'bad_json', message: 'token payload is not valid JSON' } };
  }
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      ok: false,
      error: { code: 'bad_json', message: 'token payload must be a JSON object' },
    };
  }
  const version = (payload as Record<string, unknown>).version;
  if (version !== SCENARIO_VERSION) {
    return {
      ok: false,
      error: {
        code: 'bad_version',
        message: `unsupported scenario version ${JSON.stringify(version) ?? String(version)}, expected ${SCENARIO_VERSION}`,
      },
    };
  }
  const validation = validateScenarioConfig(payload);
  if (!validation.ok) {
    return {
      ok: false,
      error: {
        code: 'invalid_config',
        message: 'token payload failed scenario validation',
        issues: validation.errors,
      },
    };
  }
  return { ok: true, config: validation.config };
}
