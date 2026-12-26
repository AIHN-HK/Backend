import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { ConfigService } from '@nestjs/config';
import { JourneyClient } from '../journey';
import { UsersService } from './users.service';
import { UsersRepository } from './users.repository';

const makeUser = (id: number) => ({
  id,
  fullname: `Student ${id}`,
  email: `${id}@example.test`,
  password: 'secret',
  role: 'USER',
  yob: new Date('2009-01-01'),
  phone: '0901234567',
  address: null,
  gender: null,
  class: null,
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe('personal profiles', () => {
  let users: Map<number, ReturnType<typeof makeUser>>;
  let service: UsersService;
  beforeEach(() => {
    users = new Map([
      [1, makeUser(1)],
      [2, makeUser(2)],
    ]);
    const repository = {
      findById: async (id: number) => users.get(id) ?? null,
      update: async (id: number, data: object) => {
        if (!users.has(id)) throw { code: 'P2025' };
        const updated = { ...users.get(id)!, ...data };
        users.set(id, updated);
        return updated;
      },
    } as unknown as UsersRepository;
    // Poisoned cache must never override authoritative profile data.
    const staleCache = {
      del: async () => {
        throw new Error('Redis offline');
      },
      getOrSet: async () => makeUser(2),
      setEx: async () => {
        throw new Error('Redis offline');
      },
    };
    service = new (UsersService as any)(repository, staleCache);
  });
  it('reads the requested user, with nullable fields and no sensitive data', async () => {
    const result = await service.findById(1);
    expect(result.fullname).toBe('Student 1');
    expect(result.gender).toBeNull();
    expect(result).not.toHaveProperty('password');
    expect(result).not.toHaveProperty('role');
    expect(result).not.toHaveProperty('id');
  });
  it('PATCH followed by GET reads new DB data despite stale/offline Redis', async () => {
    const result = await service.update(1, {
      fullname: 'Updated',
      phone: '0901234567',
    });
    expect(result.fullname).toBe('Updated');
    expect((await service.findById(1)).fullname).toBe('Updated');
    expect((await service.findById(2)).fullname).toBe('Student 2');
  });
  it('rejects missing users on read and update', async () => {
    await expect(service.findById(99)).rejects.toThrow(NotFoundException);
    await expect(
      service.update(99, { fullname: 'A', phone: '0901234567' }),
    ).rejects.toThrow(NotFoundException);
  });
  it('verifies password before deleting account data and avatar', async () => {
    const hashed = await bcrypt.hash('CorrectPass123!', 4);
    users.set(3, { ...makeUser(3), password: hashed });
    const deletedIds: number[] = [];
    const removedAvatars: number[] = [];
    const repository = {
      findById: async (id: number) => users.get(id) ?? null,
      deleteAccountData: async (id: number) => {
        deletedIds.push(id);
        users.delete(id);
        return { deleted: true, attemptsRemoved: 0 };
      },
    } as unknown as UsersRepository;
    const avatarService = {
      remove: async (id: number) => {
        removedAvatars.push(id);
      },
    };
    const deleteService = new (UsersService as any)(
      repository,
      undefined,
      avatarService,
      new JourneyClient(new ConfigService({ AI_HTTP_URL: '', AI_WS_URL: '' })),
    );
    await expect(deleteService.deleteAccount(3, 'WrongPass')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(deletedIds).toEqual([]);
    await expect(
      deleteService.deleteAccount(3, 'CorrectPass123!'),
    ).resolves.toEqual({ deleted: true });
    expect(deletedIds).toEqual([3]);
    expect(removedAvatars).toEqual([3]);
    expect(users.has(3)).toBe(false);
  });
  it('erases the AI journey before account data, and keeps the account if AI-Service refuses', async () => {
    const hashed = await bcrypt.hash('CorrectPass123!', 4);
    users.set(4, { ...makeUser(4), password: hashed });
    const order: string[] = [];
    let aiDown = true;
    const repository = {
      findById: async (id: number) => users.get(id) ?? null,
      deleteAccountData: async () => {
        order.push('db');
        return { deleted: true, attemptsRemoved: 1 };
      },
    } as unknown as UsersRepository;
    const journey = {
      eraseIfConfigured: async (id: number) => {
        order.push(`ai:${id}`);
        if (aiDown) throw new Error('AI_UNAVAILABLE');
      },
    };
    const deleteService = new (UsersService as any)(
      repository,
      undefined,
      undefined,
      journey,
    );
    await expect(
      deleteService.deleteAccount(4, 'CorrectPass123!'),
    ).rejects.toThrow('AI_UNAVAILABLE');
    expect(order).toEqual(['ai:4']);
    aiDown = false;
    await deleteService.deleteAccount(4, 'CorrectPass123!');
    expect(order).toEqual(['ai:4', 'ai:4', 'db']);
  });
  it('blocks local deletion when AI is configured without an HTTP erasure path', async () => {
    const password = 'CorrectPass123!';
    const repository = {
      findById: jest
        .fn()
        .mockResolvedValue({ password: await bcrypt.hash(password, 4) }),
      deleteAccountData: jest.fn(),
    };
    const journey = new JourneyClient(
      new ConfigService({
        AI_HTTP_URL: '',
        AI_WS_URL: 'wss://ai.example.test',
      }),
    );
    const service = new (UsersService as any)(
      repository,
      undefined,
      undefined,
      journey,
    );
    await expect(service.deleteAccount(1, password)).rejects.toMatchObject({
      status: 503,
    });
    expect(repository.deleteAccountData).not.toHaveBeenCalled();
  });

  it('requires AI to acknowledge JSON erasure before deleting from the DB', async () => {
    const password = 'CorrectPass123!';
    const repository = {
      findById: jest
        .fn()
        .mockResolvedValue({ password: await bcrypt.hash(password, 4) }),
      deleteAccountData: jest.fn(),
    };
    const journey = new JourneyClient(
      new ConfigService({ AI_HTTP_URL: 'https://ai.example.test' }),
    );
    const service = new (UsersService as any)(
      repository,
      undefined,
      undefined,
      journey,
    );
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('{"deleted":false}', { status: 200 }));
    try {
      await expect(service.deleteAccount(1, password)).rejects.toMatchObject({
        status: 503,
      });
      expect(repository.deleteAccountData).not.toHaveBeenCalled();
    } finally {
      fetchMock.mockRestore();
    }
  });
});
