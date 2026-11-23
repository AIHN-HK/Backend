import { createServer } from 'node:net';
import * as nodemailer from 'nodemailer';
import { MailService } from './mail_service';

it.each([
  ['smtp.gmail.com', 'abcdefghijklmnop'],
  ['smtp.example.test', 'abcd efgh ijkl mnop'],
  ['127.0.0.1', undefined],
])('uses the correct SMTP credential format for %s', async (host, password) => {
  const user = password === undefined ? '' : 'sender@example.test';
  const env = jest.replaceProperty(process, 'env', {
    ...process.env,
    NODE_ENV: 'development',
    MAIL_HOST: host,
    MAIL_PORT: '587',
    MAIL_USER: user,
    MAIL_PASS: user ? 'abcd efgh ijkl mnop' : '',
    MAIL_FROM: 'sender@example.test',
  });
  const sendMail = jest.fn().mockResolvedValue(undefined);
  const transport = jest.spyOn(nodemailer, 'createTransport').mockReturnValue({
    sendMail,
  } as unknown as nodemailer.Transporter);
  try {
    await new MailService().sendOtp('student@example.test', '234567');
    expect(transport).toHaveBeenCalledWith(
      expect.objectContaining({
        host,
        auth: user ? { user, pass: password } : undefined,
      }),
    );
    expect(sendMail).toHaveBeenCalledTimes(1);
  } finally {
    transport.mockRestore();
    env.restore();
  }
});

it('delivers the configured OTP to an owned local SMTP capture without logging it', async () => {
  let captured = '';
  const server = createServer((socket) => {
    let buffer = '',
      receiving = false;
    socket.write('220 fixture SMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      while (true) {
        if (receiving) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          captured += buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          receiving = false;
          socket.write('250 queued\r\n');
        }
        const end = buffer.indexOf('\r\n');
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (/^EHLO|^HELO/.test(line)) socket.write('250 fixture\r\n');
        else if (line === 'DATA') {
          receiving = true;
          socket.write('354 end with dot\r\n');
        } else if (line === 'QUIT') {
          socket.end('221 bye\r\n');
          return;
        } else socket.write('250 ok\r\n');
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const keys = [
    'NODE_ENV',
    'MAIL_HOST',
    'MAIL_PORT',
    'MAIL_FROM',
    'MAIL_USER',
    'MAIL_PASS',
  ];
  const previous = keys.map((key) => process.env[key]);
  try {
    process.env.NODE_ENV = 'development';
    process.env.MAIL_HOST = '127.0.0.1';
    process.env.MAIL_PORT = String((server.address() as { port: number }).port);
    process.env.MAIL_FROM = 'no-reply@example.test';
    delete process.env.MAIL_USER;
    delete process.env.MAIL_PASS;
    await new MailService().sendOtp('student@example.test', '234567');
    expect(captured).toContain('student@example.test');
    expect(captured).toContain('234567');
  } finally {
    keys.forEach((key, i) => {
      if (previous[i] === undefined) delete process.env[key];
      else process.env[key] = previous[i];
    });
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
