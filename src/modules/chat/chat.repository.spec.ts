import { Prisma } from '@prisma/client';
import { ChatRepository } from './chat.repository';

it('selects the latest existing session by createdAt/id desc and updates without creating', async () => {
  const tx = {
    chatSession: {
      findFirst: jest.fn().mockResolvedValue({ id: 23 }),
      update: jest.fn().mockResolvedValue({ id: 23, status: 'ACTIVE' }),
      create: jest.fn(),
    },
  };
  const $transaction = jest.fn(async (cb: (client: typeof tx) => unknown) =>
    cb(tx),
  );
  const repository = new ChatRepository({ $transaction } as never);
  await expect(repository.openStudentSession(4, 'new-socket')).resolves.toEqual(
    { id: 23, status: 'ACTIVE' },
  );
  expect($transaction).toHaveBeenCalledWith(expect.any(Function), {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  });
  expect(tx.chatSession.findFirst).toHaveBeenCalledWith({
    where: { userId: 4 },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true },
  });
  expect(tx.chatSession.update).toHaveBeenCalledWith({
    where: { id: 23 },
    data: { socketId: 'new-socket', status: 'ACTIVE', closedAt: null },
  });
  expect(tx.chatSession.create).not.toHaveBeenCalled();
});

it('creates a new session when the student has none', async () => {
  const tx = {
    chatSession: {
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 9, userId: 4 }),
    },
  };
  const $transaction = jest.fn(async (cb: (client: typeof tx) => unknown) =>
    cb(tx),
  );
  const repository = new ChatRepository({ $transaction } as never);
  await expect(repository.openStudentSession(4, 's1')).resolves.toEqual({
    id: 9,
    userId: 4,
  });
  expect(tx.chatSession.create).toHaveBeenCalledWith({
    data: {
      userId: 4,
      socketId: 's1',
      status: 'ACTIVE',
      title: 'Trò chuyện với AIHN',
    },
  });
});

it('retries serialization conflict (P2034) and userId P2002 up to 3 attempts', async () => {
  const $transaction = jest
    .fn()
    .mockRejectedValueOnce({ code: 'P2034' })
    .mockRejectedValueOnce({ code: 'P2002', meta: { target: ['userId'] } })
    .mockResolvedValueOnce({ id: 44 });
  const repository = new ChatRepository({ $transaction } as never);
  await expect(repository.openStudentSession(4, 's2')).resolves.toEqual({
    id: 44,
  });
  expect($transaction).toHaveBeenCalledTimes(3);
});

it('does not exceed 3 attempts on repeated conflicts and does not retry unrelated unique errors', async () => {
  const conflict = { code: 'P2034' };
  const txRepeat = jest.fn().mockRejectedValue(conflict);
  await expect(
    new ChatRepository({ $transaction: txRepeat } as never).openStudentSession(
      4,
      'socket',
    ),
  ).rejects.toBe(conflict);
  expect(txRepeat).toHaveBeenCalledTimes(3);

  const unrelated = { code: 'P2002', meta: { target: ['id'] } };
  const txUnrelated = jest.fn().mockRejectedValueOnce(unrelated);
  await expect(
    new ChatRepository({
      $transaction: txUnrelated,
    } as never).openStudentSession(4, 'socket'),
  ).rejects.toBe(unrelated);
  expect(txUnrelated).toHaveBeenCalledTimes(1);
});
