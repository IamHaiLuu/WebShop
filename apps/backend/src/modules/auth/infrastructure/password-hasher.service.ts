import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

@Injectable()
export class PasswordHasherService {
    private readonly options: argon2.Options = {
        type: argon2.argon2id,
        memoryCost: 19456, // 19 MiB (OWASP recommended baseline)
        timeCost: 2,
        parallelism: 1,
    };

    async hash(plainPassword: string): Promise<string> {
        return argon2.hash(plainPassword, this.options);
    }

    async verify(passwordHash: string | null | undefined, plainPassword: string): Promise<boolean> {
        if (!passwordHash || !plainPassword) {
            return false;
        }
        if (!passwordHash.startsWith('$argon2')) {
            return false;
        }
        try {
            return await argon2.verify(passwordHash, plainPassword);
        } catch {
            return false;
        }
    }
}
