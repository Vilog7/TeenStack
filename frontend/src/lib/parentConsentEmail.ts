export interface ClientParentEmailPayload {
  parentEmail: string;
  studentName: string;
  studentUsername: string;
  yesUrl: string;
  noUrl: string;
}

/**
 * Dispatches the Parent Consent Email directly from static hosts (e.g. GitHub Pages)
 * when EmailJS (`VITE_EMAILJS_*`) or a mail relay webhook (`VITE_PARENT_EMAIL_WEBHOOK_URL`)
 * is configured.
 */
export async function dispatchParentConsentEmailClientSide(
  payload: ClientParentEmailPayload
): Promise<{ dispatched: boolean; mode: string }> {
  const env = (import.meta as any).env || {};
  const webhookUrl = env.VITE_PARENT_EMAIL_WEBHOOK_URL as string | undefined;
  const emailJsServiceId = env.VITE_EMAILJS_SERVICE_ID as string | undefined;
  const emailJsTemplateId = env.VITE_EMAILJS_TEMPLATE_ID as string | undefined;
  const emailJsPublicKey = env.VITE_EMAILJS_PUBLIC_KEY as string | undefined;

  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error('Could not dispatch parental consent email via configured webhook.');
    }
    return { dispatched: true, mode: 'webhook' };
  }

  if (emailJsServiceId && emailJsTemplateId && emailJsPublicKey) {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: emailJsServiceId,
        template_id: emailJsTemplateId,
        user_id: emailJsPublicKey,
        template_params: {
          to_email: payload.parentEmail,
          student_name: payload.studentName,
          student_username: payload.studentUsername,
          yes_url: payload.yesUrl,
          no_url: payload.noUrl,
        },
      }),
    });
    if (!res.ok) {
      throw new Error('Could not send parental consent email via EmailJS.');
    }
    return { dispatched: true, mode: 'emailjs' };
  }

  return { dispatched: false, mode: 'unconfigured' };
}
