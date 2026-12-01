import type { VercelRequest, VercelResponse } from '@vercel/node';
import axios from 'axios';

const PAGARME_BASE_URL = 'https://api.pagar.me/core/v5';
const DEFAULT_MASTER_RECIPIENT_ID = 're_cmouicmz204gz0l9tyr4jkmut';
const SAFE_RECIPIENT_ID_REGEX = /^[a-zA-Z0-9_-]{4,80}$/;

function sanitizeRecipientId(raw: unknown): string {
  const first = Array.isArray(raw) ? raw[0] : raw;
  return String(first || '')
    .replace(/['"\s\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

function parseCentsField(primary: unknown, fallback: unknown): number {
  if (typeof primary === 'number' && Number.isFinite(primary)) return primary;
  if (primary && typeof primary === 'object' && 'amount' in primary) {
    const amt = Number((primary as { amount?: unknown }).amount);
    if (Number.isFinite(amt)) return amt;
  }
  const fb = Number(fallback);
  return Number.isFinite(fb) ? fb : 0;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    const rawRecipientId = sanitizeRecipientId(req.query.recipientId);
    
    // Suporte a Master Recipient: se omitido ou for 'master'/'default', busca a carteira da empresa
    const isMaster = !rawRecipientId || rawRecipientId.toLowerCase() === 'master' || rawRecipientId.toLowerCase() === 'default';
    
    let recipientId = rawRecipientId;
    if (isMaster) {
      const envMaster = sanitizeRecipientId(process.env.PAGARME_MASTER_RECIPIENT_ID);
      recipientId = (envMaster && envMaster.startsWith('re_')) ? envMaster : DEFAULT_MASTER_RECIPIENT_ID;
    }

    if (!SAFE_RECIPIENT_ID_REGEX.test(recipientId)) {
      return res.status(400).json({ success: false, error: 'ID de recebedor Pagar.me inválido.' });
    }

    const secretKey = (process.env.PAGARME_SECRET_KEY || '').trim();
    if (!secretKey) {
      console.error("[RECIPIENT_BALANCE] PAGARME_SECRET_KEY não configurada no ambiente.");
      return res.status(500).json({ success: false, error: 'PAGARME_SECRET_KEY não encontrada no ambiente da Vercel.' });
    }

    const auth = Buffer.from(`${secretKey}:`).toString('base64');
    const headers = {
      'Authorization': `Basic ${auth}`,
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    };

    const url = `${PAGARME_BASE_URL}/recipients/${encodeURIComponent(recipientId)}/balance`;
    console.log(`[BALANCE] Consultando saldo de recebedor: ${recipientId} (isMaster: ${isMaster})`);

    const response = await axios.get(url, { headers, timeout: 12000 });
    const data = response.data || {};

    const available = parseCentsField(data.available, data.available_amount);
    const waiting_funds = parseCentsField(data.waiting_funds, data.waiting_funds_amount);
    const transferred = parseCentsField(data.transferred, data.transferred_amount);

    return res.status(200).json({
      success: true,
      balance: {
        available,
        waiting_funds,
        transferred,
        recipient_name: data.recipient?.name || (isMaster ? 'INSANUS EDUCACIONAL' : '')
      }
    });
  } catch (error: any) {
    console.error("[RECIPIENT_BALANCE] Erro ao buscar saldo do recebedor na Vercel:", error.response?.data || error.message);
    const statusCode = error.response?.status && error.response.status >= 400 && error.response.status < 600
      ? error.response.status
      : 500;
    return res.status(statusCode).json({
      success: false,
      error: error.response?.data?.message || 'Erro ao consultar saldo do recebedor Pagar.me'
    });
  }
}
