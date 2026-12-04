import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

/**
 * PAY-01 (CR-006, D-123, D-165, D-166): configuration of the VietQR payment gateway. Read from the environment only;
 * secrets and the receiving account never live in the repo (`.env.example` names the variables, values empty).
 */
export type GatewayProvider = 'mock' | 'sepay_sandbox' | 'sepay_live';
export const GATEWAY_PROVIDERS: readonly GatewayProvider[] = [
  'mock',
  'sepay_sandbox',
  'sepay_live',
];

export interface GatewayConfig {
  provider: GatewayProvider;
  /** NAPAS BIN of the receiving bank (6 digits) and account number. Required unless `mock`. */
  bankBin: string;
  bankAccount: string;
  /** Shown on screen next to the QR (the account holder, as the bank shows it). */
  accountName: string;
  bankName: string;
  /** SePay webhook: `Authorization: Apikey <key>` and/or HMAC-SHA256 secret (`X-SePay-Signature`). */
  webhookApiKey: string;
  webhookHmacSecret: string;
  /** Payment code prefix, also set in the SePay dashboard (2–5 letters). */
  codePrefix: string;
  intentTtlMs: number;
  /** D-166: largest amount of one Live intent. */
  liveCapVnd: number;
}

export const GATEWAY_CONFIG = Symbol('PAY_GATEWAY_CONFIG');

/** A visibly fake account for `mock` when none is configured: the QR scans, but no bank holds it. */
const MOCK_ACCOUNT = {
  bin: '970422',
  account: '0000000000',
  name: 'SMART APARTMENT DEMO',
  bank: 'Ngân hàng giả lập',
};

function intEnv(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${name} must be a positive integer`);
  return n;
}

export function gatewayConfigFromEnv(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const provider = (env.PAYMENT_PROVIDER ?? 'mock') as GatewayProvider;
  if (!GATEWAY_PROVIDERS.includes(provider)) {
    throw new Error(`PAYMENT_PROVIDER must be one of ${GATEWAY_PROVIDERS.join(', ')}`);
  }
  const prefix = (env.PAYMENT_CODE_PREFIX ?? 'SA').toUpperCase();
  if (!/^[A-Z]{2,5}$/.test(prefix)) throw new Error('PAYMENT_CODE_PREFIX must be 2–5 letters');
  const mock = provider === 'mock';
  const bankBin = env.PAYMENT_BANK_BIN || (mock ? MOCK_ACCOUNT.bin : '');
  const bankAccount = env.PAYMENT_BANK_ACCOUNT || (mock ? MOCK_ACCOUNT.account : '');
  if (!/^\d{6}$/.test(bankBin)) throw new Error('PAYMENT_BANK_BIN must be 6 digits');
  if (!/^[0-9A-Za-z]{4,19}$/.test(bankAccount))
    throw new Error('PAYMENT_BANK_ACCOUNT is required (4–19 characters)');
  const webhookApiKey = env.SEPAY_WEBHOOK_API_KEY ?? '';
  const webhookHmacSecret = env.SEPAY_WEBHOOK_SECRET ?? '';
  // Without a key every webhook is refused: fail at start instead of losing automatic receipts silently.
  if (!mock && webhookApiKey === '' && webhookHmacSecret === '') {
    throw new Error(
      'SEPAY_WEBHOOK_API_KEY or SEPAY_WEBHOOK_SECRET is required unless PAYMENT_PROVIDER=mock',
    );
  }
  return {
    provider,
    bankBin,
    bankAccount,
    accountName: env.PAYMENT_ACCOUNT_NAME || (mock ? MOCK_ACCOUNT.name : ''),
    bankName: env.PAYMENT_BANK_NAME || (mock ? MOCK_ACCOUNT.bank : ''),
    webhookApiKey,
    webhookHmacSecret,
    codePrefix: prefix,
    intentTtlMs: intEnv(env, 'PAYMENT_INTENT_TTL_HOURS', 72) * 3_600_000,
    liveCapVnd: intEnv(env, 'PAYMENT_LIVE_CAP_VND', 50_000),
  };
}

/** No 0/O, 1/I/L: people type the code by hand when the QR is not used. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_SUFFIX_LENGTH = 8;

export function newPaymentCode(prefix: string): string {
  let out = prefix;
  for (let i = 0; i < CODE_SUFFIX_LENGTH; i++)
    out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

/**
 * The payment code in a transfer: SePay's `code` when it detected one, else the first `<prefix><8 alnum>` token of the
 * content (banks may glue words together, so only letters/digits around it end the token). Upper case.
 */
export function findPaymentCode(prefix: string, code: unknown, content: unknown): string | null {
  const token = new RegExp(`(?<![A-Z0-9])${prefix}[A-Z0-9]{${CODE_SUFFIX_LENGTH}}(?![A-Z0-9])`);
  for (const source of [code, content]) {
    if (typeof source !== 'string') continue;
    const m = token.exec(source.toUpperCase());
    if (m) return m[0];
  }
  return null;
}

// --- VietQR (NAPAS EMVCo merchant-presented QR, "QRIBFTTA" = transfer to an account)

const tlv = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`;

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF), as EMVCo §4.7.3 asks; 4 upper-case hex digits. */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(text, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++)
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** The VietQR string for a dynamic transfer of `amountVnd` with `note` as the transfer content. */
export function vietQr(bankBin: string, account: string, amountVnd: number, note: string): string {
  const merchant =
    tlv('00', 'A000000727') +
    tlv('01', tlv('00', bankBin) + tlv('01', account)) +
    tlv('02', 'QRIBFTTA');
  const body =
    tlv('00', '01') +
    tlv('01', '12') +
    tlv('38', merchant) +
    tlv('53', '704') +
    tlv('54', String(amountVnd)) +
    tlv('58', 'VN') +
    tlv('62', tlv('08', note));
  const withCrcTag = `${body}6304`;
  return withCrcTag + crc16(withCrcTag);
}

// --- SePay webhook authentication (developer.sepay.vn/vi/sepay-webhooks/xac-thuc, read 04/12/2026)

const sameText = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Five minutes either way, as SePay's sample does. */
export const SIGNATURE_WINDOW_SECONDS = 300;

/**
 * True when the request carries the configured API key (`Authorization: Apikey <key>`) or a valid HMAC-SHA256
 * signature over `<timestamp>.<raw body>` (`X-SePay-Signature: sha256=<hex>`, `X-SePay-Timestamp`). Both compares
 * are constant time. Nothing configured = nothing accepted.
 */
export function verifySepay(
  config: Pick<GatewayConfig, 'webhookApiKey' | 'webhookHmacSecret'>,
  headers: { authorization?: string; signature?: string; timestamp?: string },
  rawBody: Buffer | undefined,
  nowSeconds: number,
): boolean {
  if (config.webhookApiKey !== '' && headers.authorization !== undefined) {
    if (sameText(headers.authorization.trim(), `Apikey ${config.webhookApiKey}`)) return true;
  }
  if (config.webhookHmacSecret !== '' && headers.signature && headers.timestamp && rawBody) {
    if (!/^\d{1,12}$/.test(headers.timestamp)) return false;
    if (Math.abs(nowSeconds - Number(headers.timestamp)) > SIGNATURE_WINDOW_SECONDS) return false;
    const expected =
      'sha256=' +
      createHmac('sha256', config.webhookHmacSecret)
        .update(`${headers.timestamp}.`)
        .update(rawBody)
        .digest('hex');
    return sameText(headers.signature.trim().toLowerCase(), expected);
  }
  return false;
}
