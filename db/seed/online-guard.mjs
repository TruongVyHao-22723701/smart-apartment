// Checks of the one-time online seed (DEP-03), all made before any database connection. Pure: no
// database, no file, no output. A refusal names flags and variables, never their values.

export const CONFIRM_FLAG = '--confirm-synthetic-data';
export const MIN_PASSWORD_LENGTH = 16;
export const MAX_PASSWORD_LENGTH = 128;
const MIN_DISTINCT_CHARACTERS = 8;
/** Parts of sample, dev and CI values found in this repository or typed as placeholders. */
const SAMPLE_PARTS = ['changeme', 'change_me', 'not_secret', 'password', 'matkhau', 'example'];

export class OnlineSeedRefused extends Error {
  constructor(message) {
    super(message);
    this.name = 'OnlineSeedRefused';
  }
}
const refuse = (message) => {
  throw new OnlineSeedRefused(message);
};

/** `kythuat.toa-a.demo@example.test` -> `SEED_PASSWORD_KYTHUAT_TOA_A`. */
export const passwordVariable = (login) =>
  `SEED_PASSWORD_${login
    .split('@')[0]
    .replace(/\.demo$/, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')}`;

const parseUrl = (value, name) => {
  try {
    return new URL(value);
  } catch {
    // The URL error of Node carries the input, password included: replace it.
    return refuse(`${name} không phải URL hợp lệ`);
  }
};
const isSample = (value) => SAMPLE_PARTS.some((part) => value.toLowerCase().includes(part));

export function checkConfirmation(argv, env) {
  const usage = `chạy với đúng một tham số ${CONFIRM_FLAG}=<host của APP_ORIGINS>`;
  if (argv.length !== 1 || !argv[0].startsWith(`${CONFIRM_FLAG}=`))
    refuse(`thiếu cờ xác nhận: ${usage}`);
  if (!env.APP_ORIGINS) refuse('thiếu APP_ORIGINS');
  const origin = parseUrl(env.APP_ORIGINS, 'APP_ORIGINS');
  if (origin.protocol !== 'https:' || origin.origin !== env.APP_ORIGINS) {
    refuse('APP_ORIGINS phải là đúng một origin https://<host>');
  }
  if (argv[0].slice(CONFIRM_FLAG.length + 1) !== origin.host) {
    refuse(`cờ xác nhận không khớp môi trường này: ${usage}`);
  }
}

export function checkDatabaseUrl(env) {
  if (!env.OWNER_DATABASE_URL) refuse('thiếu OWNER_DATABASE_URL');
  const url = parseUrl(env.OWNER_DATABASE_URL, 'OWNER_DATABASE_URL');
  if (!/^postgres(ql)?:$/.test(url.protocol) || !url.password) {
    refuse('OWNER_DATABASE_URL phải là postgres://<user>:<mật khẩu>@<host>/<db>');
  }
  if (isSample(url.password)) refuse('mật khẩu trong OWNER_DATABASE_URL là giá trị mẫu của dev/CI');
  return env.OWNER_DATABASE_URL;
}

/** One password per account, from the environment only: there is no default and none is generated. */
function checkPasswords(env, accounts) {
  const missing = accounts.map((a) => passwordVariable(a.login)).filter((name) => !env[name]);
  if (missing.length) refuse(`thiếu biến mật khẩu: ${missing.join(', ')}`);
  const passwords = new Map();
  const seen = new Set();
  for (const { login } of accounts) {
    const name = passwordVariable(login);
    const value = env[name];
    // Printable ASCII only: it survives the env file and every keyboard unchanged.
    if (!/^[\x21-\x7e]+$/.test(value))
      refuse(`${name} chỉ được gồm ký tự ASCII in được, không khoảng trắng`);
    if (value.length < MIN_PASSWORD_LENGTH || value.length > MAX_PASSWORD_LENGTH) {
      refuse(`${name} phải dài ${MIN_PASSWORD_LENGTH}–${MAX_PASSWORD_LENGTH} ký tự`);
    }
    if (new Set(value).size < MIN_DISTINCT_CHARACTERS || isSample(value)) {
      refuse(`${name} quá dễ đoán hoặc là giá trị mẫu: hãy sinh ngẫu nhiên`);
    }
    if (seen.has(value))
      refuse(`${name} trùng mật khẩu của tài khoản khác: mỗi tài khoản một mật khẩu`);
    seen.add(value);
    passwords.set(login, value);
  }
  return passwords;
}

/** Throws OnlineSeedRefused, or returns { databaseUrl, passwords: Map<login, password> }. */
export function checkOnlineSeed(argv, env, accounts) {
  checkConfirmation(argv, env);
  const databaseUrl = checkDatabaseUrl(env);
  return { databaseUrl, passwords: checkPasswords(env, accounts) };
}
