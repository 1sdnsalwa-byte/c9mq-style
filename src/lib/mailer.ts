import { BRAND_CONFIG } from '../config/brand.ts';

export interface MailDeliveryResult {
  configured: boolean;
  delivered: boolean;
  provider: 'resend' | 'none';
}

export async function sendPasswordResetEmail(input: {
  to: string;
  recipientName: string;
  resetUrl: string;
  expiresMinutes: number;
}): Promise<MailDeliveryResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();

  if (!apiKey || !from) {
    return { configured: false, delivered: false, provider: 'none' };
  }

  // Never log apiKey or resetUrl/token anywhere.
  const safeName = input.recipientName.replace(/[<>]/g, '').trim() || 'User';
  const subject = `${BRAND_CONFIG.nameEn} — Password Reset Request / إعادة تعيين كلمة المرور`;
  const textBody = [
    `Hello ${safeName},`,
    '',
    `We received a request to reset your ${BRAND_CONFIG.nameEn} account password.`,
    `Use this single-use link (valid for ${input.expiresMinutes} minutes):`,
    input.resetUrl,
    '',
    'If you did not request this, you can safely ignore this email.',
    '',
    '---',
    `مرحباً ${safeName}،`,
    `تلقينا طلباً لإعادة تعيين كلمة المرور لحسابك في ${BRAND_CONFIG.nameAr}.`,
    `استخدم الرابط التالي لمرة واحدة فقط (صالح لمدة ${input.expiresMinutes} دقيقة):`,
    input.resetUrl,
  ].join('\n');

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject,
        text: textBody,
      }),
    });

    if (!response.ok) {
      console.error('Password reset email dispatch failed with status', response.status);
      return { configured: true, delivered: false, provider: 'resend' };
    }
    return { configured: true, delivered: true, provider: 'resend' };
  } catch {
    console.error('Password reset email dispatch network error');
    return { configured: true, delivered: false, provider: 'resend' };
  }
}
