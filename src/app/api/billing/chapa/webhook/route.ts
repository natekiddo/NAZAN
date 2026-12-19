import { NextResponse } from 'next/server';
import { verifyChapaWebhookSignature } from '@/lib/payments/chapa';
import { activatePaymentByTxRef } from '@/lib/billing/subscriptions';

export const runtime = 'nodejs';

// Chapa calls this after a payment. We (1) check the signature, then (2) ask Chapa directly
// whether the payment succeeded and whether the amount matches. The body is never trusted.
export async function POST(request: Request) {
  const secret = process.env.CHAPA_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'Webhook is not configured' }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature =
    request.headers.get('x-chapa-signature') || request.headers.get('chapa-signature');

  if (!verifyChapaWebhookSignature(signature, secret, rawBody)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let txRef: string | undefined;
  try {
    const payload = JSON.parse(rawBody);
    txRef = payload?.tx_ref || payload?.trx_ref || payload?.data?.tx_ref;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (typeof txRef !== 'string' || !txRef) {
    return NextResponse.json({ error: 'Missing tx_ref' }, { status: 400 });
  }

  const result = await activatePaymentByTxRef(txRef);
  // 200 for handled/duplicate/not-paid-yet so Chapa does not retry forever; 500 only for real failures.
  if (result.status === 'error') {
    console.error('[billing] webhook activation error', result.error);
    return NextResponse.json({ error: result.error }, { status: 500 });
  }
  return NextResponse.json({ ok: true, status: result.status });
}
