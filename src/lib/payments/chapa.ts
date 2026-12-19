import crypto from 'crypto';
import { ChapaInitResponse } from './types';

const CHAPA_API_URL = 'https://api.chapa.co/v1';
const REQUEST_TIMEOUT_MS = 15_000;

function getSecretKey(): string | null {
  const key = process.env.CHAPA_SECRET_KEY?.trim();
  if (!key || /placeholder|your-/i.test(key)) return null;
  return key;
}

export function isChapaConfigured(): boolean {
  return getSecretKey() !== null;
}

/** The fake "sandbox" is ONLY allowed outside production. In production a missing key is an error. */
export function isSandboxMode(): boolean {
  return process.env.NODE_ENV !== 'production' && !isChapaConfigured();
}

export async function initializeChapaCheckout({
  amount,
  currency,
  email,
  firstName,
  lastName,
  txRef,
  callbackUrl,
  returnUrl,
  title,
  description,
}: {
  amount: number;
  currency: 'ETB' | 'USD';
  email: string;
  firstName: string;
  lastName: string;
  txRef: string;
  callbackUrl?: string;
  returnUrl: string;
  title: string;
  description: string;
}): Promise<{ checkoutUrl?: string; error?: string; isTestMode?: boolean }> {
  const secretKey = getSecretKey();

  if (!secretKey) {
    if (isSandboxMode()) {
      return { checkoutUrl: returnUrl, isTestMode: true };
    }
    return { error: 'Payments are not configured. Please contact support.' };
  }

  try {
    const res = await fetch(`${CHAPA_API_URL}/transaction/initialize`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: amount.toString(),
        currency,
        email,
        first_name: firstName,
        last_name: lastName,
        tx_ref: txRef,
        callback_url: callbackUrl,
        return_url: returnUrl,
        'customization[title]': title.slice(0, 16), // Chapa limits the title length
        'customization[description]': description,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const data: ChapaInitResponse = await res.json();
    if (data.status === 'success' && data.data?.checkout_url) {
      return { checkoutUrl: data.data.checkout_url };
    }
    return { error: data.message || 'Failed to start checkout' };
  } catch (err) {
    console.error('[chapa] initialize failed', err);
    return { error: 'Could not reach the payment provider. Please try again.' };
  }
}

export interface ChapaVerifyResult {
  paid: boolean;
  amount?: number;
  currency?: string;
  error?: string;
}

/** Ask Chapa directly whether a transaction was paid. Never trust a webhook body or a return URL alone. */
export async function verifyChapaTransaction(txRef: string): Promise<ChapaVerifyResult> {
  const secretKey = getSecretKey();
  if (!secretKey) {
    if (isSandboxMode()) return { paid: true, error: undefined }; // dev only; amounts are not checked
    return { paid: false, error: 'Payments are not configured' };
  }

  try {
    const res = await fetch(`${CHAPA_API_URL}/transaction/verify/${encodeURIComponent(txRef)}`, {
      headers: { Authorization: `Bearer ${secretKey}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const data = await res.json();
    if (res.ok && data?.status === 'success' && data?.data?.status === 'success') {
      return { paid: true, amount: Number(data.data.amount), currency: String(data.data.currency) };
    }
    return { paid: false };
  } catch (err) {
    console.error('[chapa] verify failed', err);
    return { paid: false, error: 'verify_unavailable' };
  }
}

/** Constant-time HMAC-SHA256 check of the webhook body against the signature header. */
export function verifyChapaWebhookSignature(
  signature: string | null | undefined,
  secret: string,
  rawBody: string
): boolean {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.trim().toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
