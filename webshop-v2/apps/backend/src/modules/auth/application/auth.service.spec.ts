import { ConflictException, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { PasswordHasherService } from '../infrastructure/password-hasher.service';

describe('AuthService (Unit)', () => {
  const passwordHasher = new PasswordHasherService();

  function createHarness() {
    const prismaMock = {
      user: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      role: {
        findUnique: jest.fn(),
      },
      passwordResetToken: {
        updateMany: jest.fn(),
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn(async (ops: Array<Promise<unknown>>) => Promise.all(ops)),
    };

    const sessionMock = {
      createSession: jest.fn().mockResolvedValue({ csrfToken: 'csrf-test-token', sessionId: 'sess-1' }),
      revokeSession: jest.fn(),
      revokeAllUserSessions: jest.fn(),
      clearSessionCookie: jest.fn(),
      ensureGuestCsrfToken: jest.fn().mockReturnValue('guest-csrf'),
    };

    const rateLimitMock = {
      consumeOrThrow: jest.fn().mockResolvedValue(undefined),
    };

    const auditMock = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    const notificationsMock = {
      sendPasswordResetEmail: jest.fn().mockResolvedValue({ deliveryMode: 'console' }),
    };

    const service = new AuthService(
      prismaMock as never,
      passwordHasher,
      sessionMock as never,
      rateLimitMock as never,
      auditMock as never,
      notificationsMock as never,
    );

    return { service, prismaMock, sessionMock, rateLimitMock, auditMock, notificationsMock };
  }

  it('hashes password with Argon2id on registration and never returns passwordHash', async () => {
    const { service, prismaMock } = createHarness();
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.role.findUnique.mockResolvedValue({ id: 'role-cust', code: 'CUSTOMER' });
    prismaMock.user.create.mockImplementation(async ({ data }) => ({
      id: 99,
      username: data.username,
      passwordHash: data.passwordHash,
      fullname: data.fullname,
      email: data.email,
      avatarMediaId: null,
      legacyPhotoUrl: null,
      isActive: true,
      requiresPasswordReset: false,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      userRoles: [{ role: { code: 'CUSTOMER', legacyCode: 'CUST', name: 'Customers' } }],
    }));

    const result = await service.register(
      {
        username: 'hai_luu',
        password: 'MySecretPassword!2026',
        fullname: 'Hải Lưu',
        email: 'hailuu@example.com',
      },
      '127.0.0.1',
    );

    expect(prismaMock.user.create).toHaveBeenCalledTimes(1);
    const savedHash = prismaMock.user.create.mock.calls[0][0].data.passwordHash as string;
    expect(savedHash.startsWith('$argon2id$')).toBe(true);
    expect(await passwordHasher.verify(savedHash, 'MySecretPassword!2026')).toBe(true);
    expect('passwordHash' in result.user).toBe(false);
    expect(result.user.roles).toEqual(['CUSTOMER']);
  });

  it('rejects duplicate username during registration', async () => {
    const { service, prismaMock } = createHarness();
    prismaMock.user.findFirst.mockResolvedValue({
      id: 1,
      username: 'admin',
      email: 'other@example.com',
    });

    await expect(
      service.register({
        username: 'ADMIN',
        password: 'Password123',
        fullname: 'Test',
        email: 'unique@example.com',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('blocks login for legacy unhashed accounts with requiresPasswordReset=true', async () => {
    const { service, prismaMock } = createHarness();
    prismaMock.user.findFirst.mockResolvedValue({
      id: 5,
      username: 'anton',
      passwordHash: null,
      isActive: true,
      requiresPasswordReset: true,
      userRoles: [],
    });

    await expect(
      service.login(
        { username: 'anton', password: '123' },
        { ip: '127.0.0.1', headers: {} } as never,
        {} as never,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('verifies currentPassword and revokes other sessions on changePassword', async () => {
    const { service, prismaMock, sessionMock } = createHarness();
    const oldHash = await passwordHasher.hash('OldPass@123');
    prismaMock.user.findUnique.mockResolvedValue({
      id: 3,
      username: 'user',
      passwordHash: oldHash,
      isActive: true,
      deletedAt: null,
    });

    await expect(
      service.changePassword(
        {
          sessionId: 'sess-current',
          userId: 3,
          username: 'user',
          email: 'user@webshop.local',
          fullname: 'User',
          roles: [],
          csrfToken: 'csrf',
        },
        { currentPassword: 'WrongPassword', newPassword: 'NewPass@456' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const res = await service.changePassword(
      {
        sessionId: 'sess-current',
        userId: 3,
        username: 'user',
        email: 'user@webshop.local',
        fullname: 'User',
        roles: [],
        csrfToken: 'csrf',
      },
      { currentPassword: 'OldPass@123', newPassword: 'NewPass@456' },
    );

    expect(res.message).toContain('successfully');
    expect(sessionMock.revokeAllUserSessions).toHaveBeenCalledWith(3, 'sess-current');
  });
});
