import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';

export const COST = 32768;
export const BLOCK_SIZE = 8;
export const PARALLELISATION = 3;
export const SALT_BYTES = 16;
export const KEY_BYTES = 64;

export const MAX_MEMORY = 64 * 1024 * 1024;

export const ALGORITHM = 'scrypt';
export const SEPARATOR = '$';

   
                                                                          
  
                                                                            
                                                                            
                                                                        
                                                                            
           
   
export const MAX_WORK_FACTOR = 4;

const DEFAULT_WORK = COST * BLOCK_SIZE * PARALLELISATION;

interface DerivationParameters {
  cost: number;
  blockSize: number;
  parallelisation: number;
}

interface StoredValue {
  parameters: DerivationParameters;
  salt: Buffer;
  key: Buffer;
}

function deriveKey(password: string, salt: Buffer, parameters: DerivationParameters): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      Buffer.from(password, 'utf8'),
      salt,
      KEY_BYTES,
      {
        N: parameters.cost,
        r: parameters.blockSize,
        p: parameters.parallelisation,
        maxmem: MAX_MEMORY,
      },
      (error, key) => {
        if (error !== null) {
          reject(error);
          return;
        }
        resolve(key);
      },
    );
  });
}

function parsePositiveInteger(value: string): number | undefined {
  if (!/^\d+$/.test(value)) {
    return undefined;
  }
  const parsed = Number(value);

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function decodeBase64(value: string): Buffer | undefined {
  const decoded = Buffer.from(value, 'base64');

  return decoded.toString('base64') === value ? decoded : undefined;
}

function isDerivableCost(cost: number): boolean {
  return cost > 1 && (cost & (cost - 1)) === 0;
}

function parametersFit(parameters: DerivationParameters): boolean {
  if (128 * parameters.cost * parameters.blockSize > MAX_MEMORY) {
    return false;
  }

  const work = parameters.cost * parameters.blockSize * parameters.parallelisation;

  if (work > DEFAULT_WORK * MAX_WORK_FACTOR) {
    return false;
  }

  return isDerivableCost(parameters.cost);
}

function parseStoredValue(stored: string): StoredValue | undefined {
  const segments = stored.split(SEPARATOR);

  if (segments.length !== 6 || segments[0] !== ALGORITHM) {
    return undefined;
  }

  const cost = parsePositiveInteger(segments[1] ?? '');
  const blockSize = parsePositiveInteger(segments[2] ?? '');
  const parallelisation = parsePositiveInteger(segments[3] ?? '');

  if (cost === undefined || blockSize === undefined || parallelisation === undefined) {
    return undefined;
  }

  const parameters = { cost, blockSize, parallelisation };

  if (!parametersFit(parameters)) {
    return undefined;
  }

  const salt = decodeBase64(segments[4] ?? '');
  const key = decodeBase64(segments[5] ?? '');

  if (salt === undefined || salt.length !== SALT_BYTES) {
    return undefined;
  }
  if (key === undefined || key.length !== KEY_BYTES) {
    return undefined;
  }

  return { parameters, salt, key };
}

async function hashWith(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt, { cost: COST, blockSize: BLOCK_SIZE, parallelisation: PARALLELISATION });

  return [ALGORITHM, COST, BLOCK_SIZE, PARALLELISATION, salt.toString('base64'), key.toString('base64')].join(
    SEPARATOR,
  );
}

const dummyHashValue: Promise<string> = hashWith(randomBytes(32).toString('base64'));

export function dummyHash(): Promise<string> {
  return dummyHashValue;
}

@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    return hashWith(password);
  }

  async verify(password: string, stored: string): Promise<boolean> {
    const parsed = parseStoredValue(stored);

    if (parsed === undefined) {
      return false;
    }

    let derived: Buffer;

    try {
      derived = await deriveKey(password, parsed.salt, parsed.parameters);
    } catch {
      return false;
    }

    if (derived.length !== KEY_BYTES) {
      return false;
    }

    return timingSafeEqual(derived, parsed.key);
  }

  async dummyVerify(password: string): Promise<void> {
    await this.verify(password, await dummyHashValue);
  }
}
