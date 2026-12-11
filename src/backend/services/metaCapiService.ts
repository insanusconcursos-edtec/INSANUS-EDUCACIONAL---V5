import axios from 'axios';
import crypto from 'crypto';
import { getAdminConfig } from './firebaseAdmin.js';

const META_GRAPH_VERSION = 'v21.0';
const META_PIXEL_ID_REGEX = /^\d{5,25}$/;
const inFlightOrders = new Set<string>();

const sha256Normalize = (value: string): string => {
  return crypto.createHash('sha256').update(value.trim().toLowerCase()).digest('hex');
};

const normalizeNameToken = (value: string): string => {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .trim();
};

const normalizeBrazilianPhone = (rawPhone: string): string => {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) {
    return digits;
  }
  if (digits.length >= 10 && digits.length <= 11) {
    return `55${digits}`;
  }
  return digits;
};

const sanitizeHttpUrl = (rawUrl?: string): string | undefined => {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    // Ignore invalid URLs
  }
  return undefined;
};

const sanitizeIp = (rawIp?: string): string | undefined => {
  if (!rawIp || typeof rawIp !== 'string') return undefined;
  const firstIp = rawIp.split(',')[0].trim();
  if (/^[0-9a-fA-F:.]{3,45}$/.test(firstIp)) {
    return firstIp;
  }
  return undefined;
};

export interface MetaCapiOrderPayload {
  id?: string;
  amount?: number;
  description?: string;
  customer?: {
    name?: string;
    email?: string;
    document?: string;
    phones?: {
      mobile_phone?: {
        country_code?: string;
        area_code?: string;
        number?: string;
      };
    };
  };
  items?: Array<{
    code?: string;
    description?: string;
    quantity?: number;
  }>;
  metadata?: Record<string, unknown>;
}

/**
 * Sends a server-side Purchase event to the Meta Conversions API (CAPI)
 * when Pagar.me confirms payment (order.paid), deduplicated via order.id.
 */
export const sendMetaCapiPurchase = async (
  orderData: MetaCapiOrderPayload,
  resolvedProductId?: string
): Promise<{ sent: boolean; skipped?: string }> => {
  const pixelId = (process.env.META_PIXEL_ID || process.env.VITE_META_PIXEL_ID || '').trim();
  const accessToken = (process.env.META_CAPI_ACCESS_TOKEN || '').trim();
  const testEventCode = (process.env.META_CAPI_TEST_EVENT_CODE || '').trim();

  if (!pixelId || !META_PIXEL_ID_REGEX.test(pixelId) || !accessToken) {
    return { sent: false, skipped: 'not_configured' };
  }

  const orderId = String(orderData?.id || '').trim();
  if (!orderId) {
    return { sent: false, skipped: 'missing_order_id' };
  }

  if (inFlightOrders.has(orderId)) {
    return { sent: false, skipped: 'in_flight' };
  }

  inFlightOrders.add(orderId);

  try {
    const { dbAdmin } = getAdminConfig();
    const dedupeRef = dbAdmin.collection('meta_capi_events').doc(orderId);
    const existingSnap = await dedupeRef.get();

    if (existingSnap.exists && existingSnap.data()?.status === 'sent') {
      return { sent: false, skipped: 'already_sent' };
    }

    const metadata = (orderData.metadata || {}) as Record<string, unknown>;
    const customer = orderData.customer || {};

    const rawEmail = String(customer.email || metadata.userEmail || '').trim();
    const rawName = String(customer.name || metadata.userName || '').trim();
    const rawCpf = String(customer.document || metadata.userCpf || '').replace(/\D/g, '');

    let rawPhone = String(metadata.userPhone || '');
    if (!rawPhone && customer.phones?.mobile_phone) {
      const mp = customer.phones.mobile_phone;
      rawPhone = `${mp.country_code || '55'}${mp.area_code || ''}${mp.number || ''}`;
    }
    const cleanPhone = normalizeBrazilianPhone(rawPhone);

    const userData: Record<string, unknown> = {
      country: [sha256Normalize('br')],
    };

    if (rawEmail && rawEmail.includes('@')) {
      userData.em = [sha256Normalize(rawEmail)];
    }

    if (cleanPhone.length >= 10) {
      userData.ph = [sha256Normalize(cleanPhone)];
    }

    if (rawName) {
      const parts = rawName.split(/\s+/).filter(Boolean);
      const firstName = normalizeNameToken(parts[0] || '');
      const lastName = normalizeNameToken(parts.length > 1 ? parts[parts.length - 1] : '');
      if (firstName) userData.fn = [sha256Normalize(firstName)];
      if (lastName) userData.ln = [sha256Normalize(lastName)];
    }

    if (rawCpf.length >= 11) {
      userData.external_id = [sha256Normalize(rawCpf)];
    } else if (rawEmail && rawEmail.includes('@')) {
      userData.external_id = [sha256Normalize(rawEmail)];
    }

    const fbp = typeof metadata.meta_fbp === 'string' ? metadata.meta_fbp.trim() : '';
    const fbc = typeof metadata.meta_fbc === 'string' ? metadata.meta_fbc.trim() : '';
    const clientIp = sanitizeIp(typeof metadata.meta_client_ip === 'string' ? metadata.meta_client_ip : undefined);
    const clientUa = typeof metadata.meta_user_agent === 'string' ? metadata.meta_user_agent.trim().slice(0, 250) : '';

    if (fbp) userData.fbp = fbp;
    if (fbc) userData.fbc = fbc;
    if (clientIp) userData.client_ip_address = clientIp;
    if (clientUa) userData.client_user_agent = clientUa;

    const amountCents = Number(orderData.amount || 0);
    const valueBRL = Number((amountCents / 100).toFixed(2));
    const productId = String(
      resolvedProductId || metadata.courseId || metadata.productId || orderData.items?.[0]?.code || 'product'
    );
    const contentName = String(
      orderData.items?.[0]?.description || orderData.description || 'Insanus Educacional'
    ).slice(0, 200);
    const sourceUrl = sanitizeHttpUrl(
      typeof metadata.meta_source_url === 'string' ? metadata.meta_source_url : undefined
    );

    const eventPayload: Record<string, unknown> = {
      event_name: 'Purchase',
      event_time: Math.floor(Date.now() / 1000),
      event_id: orderId,
      action_source: 'website',
      user_data: userData,
      custom_data: {
        currency: 'BRL',
        value: valueBRL,
        content_ids: [productId],
        content_name: contentName,
        content_type: 'product',
        order_id: orderId,
      },
    };

    if (sourceUrl) {
      eventPayload.event_source_url = sourceUrl;
    }

    const requestBody: Record<string, unknown> = {
      data: [eventPayload],
    };

    if (testEventCode) {
      requestBody.test_event_code = testEventCode;
    }

    const endpoint = `https://graph.facebook.com/${META_GRAPH_VERSION}/${pixelId}/events`;
    const response = await axios.post(endpoint, requestBody, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      timeout: 8000,
    });

    await dedupeRef.set({
      orderId,
      eventName: 'Purchase',
      productId,
      value: valueBRL,
      currency: 'BRL',
      status: 'sent',
      eventsReceived: response.data?.events_received ?? 1,
      sentAt: new Date().toISOString(),
    });

    console.log(`[META CAPI] Purchase enviado com sucesso para ordem ${orderId} (R$ ${valueBRL.toFixed(2)})`);
    return { sent: true };
  } catch (error: unknown) {
    const errObj = error as { response?: { status?: number; data?: { error?: { message?: string } } }; message?: string };
    const status = errObj.response?.status;
    const apiMessage = errObj.response?.data?.error?.message || errObj.message || 'Erro desconhecido';
    console.error(`[META CAPI] Falha ao enviar Purchase para ordem ${orderId} (status ${status ?? 'N/A'}): ${apiMessage}`);
    return { sent: false, skipped: 'api_error' };
  } finally {
    inFlightOrders.delete(orderId);
  }
};
