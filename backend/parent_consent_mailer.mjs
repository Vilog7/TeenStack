import net from 'node:net';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildParentConsentEmailContent({
  studentName,
  studentUsername,
  yesUrl,
  noUrl,
}) {
  const safeName = escapeHtml(studentName || 'Your child');
  const safeHandle = escapeHtml(String(studentUsername || '').replace(/^@+/, ''));
  const safeYesUrl = escapeHtml(yesUrl);
  const safeNoUrl = escapeHtml(noUrl);

  const subject = `Parental Consent Request: Approve or Decline ${studentName}'s TeenStack Sign Up`;

  const text = [
    `TeenStack Parental Consent Request`,
    `----------------------------------`,
    `${studentName} (@${safeHandle}) has requested to create a student account on TeenStack (verified age group: 13–17).`,
    ``,
    `About TeenStack & Parental Consent:`,
    `- TeenStack is a moderated student learning, project-building, and community platform.`,
    `- Personal contact details are encrypted at rest and hidden by default.`,
    `- Under TeenStack's child-safety rules and the DPDP Act, a parent or legal guardian must explicitly approve registration before the account can be used.`,
    `- You may withdraw consent at any time.`,
    ``,
    `Please reply using one of the options below (valid for 30 minutes):`,
    ``,
    `YES — Approve Sign Up:`,
    `${yesUrl}`,
    ``,
    `NO — Decline Sign Up:`,
    `${noUrl}`,
    ``,
    `If you did not expect this request, select NO or ignore this email and the pending registration will remain locked.`,
  ].join('\r\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#080910;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#ffffff;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#111426;border:1px solid rgba(255,255,255,0.12);border-radius:20px;overflow:hidden;">
    <tr>
      <td style="padding:28px 28px 18px 28px;border-bottom:1px solid rgba(255,255,255,0.08);">
        <div style="font-size:13px;font-weight:700;letter-spacing:0.2em;text-transform:uppercase;color:#ffffff;">
          TEEN<span style="color:#27D9D0;">STACK</span> &middot; PARENTAL CONSENT
        </div>
        <h1 style="margin:12px 0 0 0;font-size:22px;line-height:1.3;color:#ffffff;">
          Approve ${safeName}&rsquo;s Student Account?
        </h1>
      </td>
    </tr>
    <tr>
      <td style="padding:22px 28px;font-size:14px;line-height:1.65;color:#CBD0E2;">
        <p style="margin:0 0 14px 0;">
          <strong style="color:#ffffff;">${safeName}</strong> (<code style="color:#27D9D0;">@${safeHandle}</code>) has completed age verification (13&ndash;17) and listed you as their parent or legal guardian on <strong style="color:#ffffff;">TeenStack</strong>.
        </p>
        <p style="margin:0 0 16px 0;">
          Before ${safeName}&rsquo;s sign-up can be completed, we require your informed parental consent:
        </p>
        <ul style="margin:0 0 20px 0;padding-left:20px;color:#A5A9BC;font-size:13px;">
          <li style="margin-bottom:6px;">TeenStack provides moderated student communities, skill lessons, and project portfolios.</li>
          <li style="margin-bottom:6px;">Student contact information is hidden by default and behavioral ad targeting for minors is disabled.</li>
          <li>Selecting <strong style="color:#ffffff;">Yes</strong> completes sign-up and unlocks profile setup; selecting <strong style="color:#ffffff;">No</strong> cancels registration immediately.</li>
        </ul>

        <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0 18px 0;">
          <tr>
            <td style="padding-right:12px;">
              <a href="${safeYesUrl}" style="display:inline-block;padding:13px 28px;border-radius:12px;background:linear-gradient(90deg,#27D9D0,#258BFF);background-color:#258BFF;color:#080910;font-size:14px;font-weight:700;text-decoration:none;">
                Yes
              </a>
            </td>
            <td>
              <a href="${safeNoUrl}" style="display:inline-block;padding:13px 28px;border-radius:12px;background-color:#E11D48;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">
                No
              </a>
            </td>
          </tr>
        </table>

        <p style="margin:16px 0 0 0;font-size:12px;color:#8D93AA;">
          This single-use consent request expires in 30 minutes.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

function createSmtpLineReader(socket) {
  let buffer = '';
  const waiters = [];

  const flush = () => {
    while (waiters.length > 0) {
      const match = buffer.match(/^(?:(\d{3})-.*\r?\n)*(\d{3}) .*\r?\n/);
      if (!match) break;
      const fullReply = match[0];
      const statusCode = Number(match[2]);
      buffer = buffer.slice(fullReply.length);
      const w = waiters.shift();
      w.resolve({ code: statusCode, raw: fullReply.trim() });
    }
  };

  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    flush();
  });

  socket.on('error', (err) => {
    while (waiters.length > 0) {
      waiters.shift().reject(err);
    }
  });

  return {
    readReply(timeoutMs = 8000) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error('SMTP response timed out'));
        }, timeoutMs);
        waiters.push({
          resolve: (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          reject: (err) => {
            clearTimeout(timer);
            reject(err);
          },
        });
        flush();
      });
    },
  };
}

async function sendViaSmtp({ host, port, user, pass, from, to, subject, text, html }) {
  const portNum = Number(port || 465);
  const implicitTls = portNum === 465;

  let socket = implicitTls
    ? tls.connect({ host, port: portNum, servername: host })
    : net.connect({ host, port: portNum });

  await new Promise((resolve, reject) => {
    socket.once(implicitTls ? 'secureConnect' : 'connect', resolve);
    socket.once('error', reject);
  });

  let reader = createSmtpLineReader(socket);
  const sendCmd = async (cmd, expectedPrefix = [2, 3]) => {
    socket.write(`${cmd}\r\n`);
    const rep = await reader.readReply();
    const firstDigit = Math.floor(rep.code / 100);
    if (!expectedPrefix.includes(firstDigit)) {
      throw new Error(`SMTP error (${rep.code}): ${rep.raw}`);
    }
    return rep;
  };

  try {
    await reader.readReply(); // 220 banner
    await sendCmd('EHLO teenstack.app');

    if (!implicitTls) {
      await sendCmd('STARTTLS', [2]);
      socket = tls.connect({ socket, servername: host });
      await new Promise((resolve, reject) => {
        socket.once('secureConnect', resolve);
        socket.once('error', reject);
      });
      reader = createSmtpLineReader(socket);
      await sendCmd('EHLO teenstack.app');
    }

    if (user && pass) {
      await sendCmd('AUTH LOGIN', [3]);
      await sendCmd(Buffer.from(String(user), 'utf8').toString('base64'), [3]);
      await sendCmd(Buffer.from(String(pass), 'utf8').toString('base64'), [2]);
    }

    const fromAddr = (from.match(/<([^>]+)>/) || [null, from])[1].trim();
    await sendCmd(`MAIL FROM:<${fromAddr}>`, [2]);
    await sendCmd(`RCPT TO:<${to}>`, [2]);
    await sendCmd('DATA', [3]);

    const boundary = `ts_mime_${randomBytes(12).toString('hex')}`;
    const msgId = `<${randomBytes(12).toString('hex')}@teenstack.app>`;
    const mime = [
      `From: ${from}`,
      `To: <${to}>`,
      `Subject: =?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`,
      `Message-ID: ${msgId}`,
      `Date: ${new Date().toUTCString()}`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      ``,
      `--${boundary}`,
      `Content-Type: text/plain; charset="UTF-8"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      Buffer.from(text, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
      ``,
      `--${boundary}`,
      `Content-Type: text/html; charset="UTF-8"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      Buffer.from(html, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
      ``,
      `--${boundary}--`,
      `.`,
    ].join('\r\n');

    await sendCmd(mime, [2]);
    socket.write('QUIT\r\n');
    socket.end();
  } catch (err) {
    socket.destroy();
    throw err;
  }
}

export function createParentConsentMailer(env = process.env) {
  const recentOutbox = [];

  async function sendParentConsentEmail({
    toEmail,
    studentName,
    studentUsername,
    yesUrl,
    noUrl,
  }) {
    const { subject, text, html } = buildParentConsentEmailContent({
      studentName,
      studentUsername,
      yesUrl,
      noUrl,
    });

    const fromAddress =
      env.MAIL_FROM ||
      env.SMTP_FROM ||
      (env.SMTP_USER ? `TeenStack Safety <${env.SMTP_USER}>` : 'TeenStack Safety <noreply@teenstack.app>');

    // 1. Resend HTTPS API
    if (env.RESEND_API_KEY && env.NODE_ENV !== 'test') {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [toEmail],
          subject,
          text,
          html,
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        throw new Error(`Resend email delivery failed (${resp.status}): ${errBody.slice(0, 160)}`);
      }
      return { dispatched: true, mode: 'resend_api' };
    }

    // 2. Brevo (Sendinblue) HTTPS API
    if (env.BREVO_API_KEY && env.NODE_ENV !== 'test') {
      const senderEmail = (fromAddress.match(/<([^>]+)>/) || [null, fromAddress])[1].trim();
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'TeenStack Safety', email: senderEmail },
          to: [{ email: toEmail }],
          subject,
          textContent: text,
          htmlContent: html,
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        throw new Error(`Brevo email delivery failed (${resp.status}): ${errBody.slice(0, 160)}`);
      }
      return { dispatched: true, mode: 'brevo_api' };
    }

    // 3. Native TLS / STARTTLS SMTP
    if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.NODE_ENV !== 'test') {
      await sendViaSmtp({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT || 465,
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
        from: fromAddress,
        to: toEmail,
        subject,
        text,
        html,
      });
      return { dispatched: true, mode: 'smtp' };
    }

    // 4. Outbox record when running in test or before live SMTP/API credentials are configured
    const record = {
      id: `mail_${randomBytes(8).toString('hex')}`,
      toEmail,
      subject,
      yesUrl,
      noUrl,
      text,
      html,
      createdAt: new Date().toISOString(),
    };
    recentOutbox.unshift(record);
    if (recentOutbox.length > 50) recentOutbox.pop();

    return {
      dispatched: false,
      mode: 'outbox_queued',
      messageId: record.id,
    };
  }

  function getRecentOutbox() {
    return [...recentOutbox];
  }

  return {
    sendParentConsentEmail,
    getRecentOutbox,
  };
}
