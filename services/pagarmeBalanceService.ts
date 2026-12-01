export interface PagarmeRecipientBalance {
  available: number;
  waiting_funds: number;
  transferred: number;
  recipient_name?: string;
}

export interface FetchRecipientBalanceResult {
  balance: PagarmeRecipientBalance | null;
  error: string | null;
}

export function normalizeRecipientId(raw: unknown): string {
  return String(raw || '')
    .replace(/['"\s\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

function normalizeBalancePayload(rawBalance: any): PagarmeRecipientBalance | null {
  if (!rawBalance || typeof rawBalance !== 'object') return null;

  const parseAmount = (primary: unknown, fallback: unknown): number => {
    if (typeof primary === 'number' && Number.isFinite(primary)) return primary;
    if (primary && typeof primary === 'object' && 'amount' in primary) {
      const amt = Number((primary as { amount?: unknown }).amount);
      if (Number.isFinite(amt)) return amt;
    }
    const fb = Number(fallback);
    return Number.isFinite(fb) ? fb : 0;
  };

  return {
    available: parseAmount(rawBalance.available, rawBalance.available_amount),
    waiting_funds: parseAmount(rawBalance.waiting_funds, rawBalance.waiting_funds_amount),
    transferred: parseAmount(rawBalance.transferred, rawBalance.transferred_amount),
    recipient_name: typeof rawBalance.recipient_name === 'string'
      ? rawBalance.recipient_name.trim()
      : (typeof rawBalance.recipient?.name === 'string' ? rawBalance.recipient.name.trim() : ''),
  };
}

/**
 * Busca o saldo em tempo real do recebedor Pagar.me com fallback automático entre
 * rota direta (`/api/payments/pagarme/recipient-balance`) e rota legada (`/api/payments/pagarme/balance`),
 * garantindo compatibilidade total tanto na Vercel quanto no servidor Express local.
 */
export async function fetchPagarmeRecipientBalance(
  recipientId: string,
  signal?: AbortSignal
): Promise<FetchRecipientBalanceResult> {
  const cleanId = normalizeRecipientId(recipientId);
  if (!cleanId || cleanId === 'undefined' || cleanId === 'null') {
    return { balance: null, error: 'ID de recebedor Pagar.me não configurado.' };
  }

  const encodedId = encodeURIComponent(cleanId);
  const endpoints = [
    `/api/payments/pagarme/recipient-balance?recipientId=${encodedId}`,
    `/api/payments/pagarme/balance?recipientId=${encodedId}`,
  ];

  let lastError = 'Não foi possível sincronizar o saldo com a Pagar.me.';

  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
        },
        signal,
      });

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        lastError = `Resposta inválida do servidor (${response.status}).`;
        continue;
      }

      const data = await response.json();
      if (response.ok && data?.success && data?.balance) {
        const normalized = normalizeBalancePayload(data.balance);
        if (normalized) {
          return { balance: normalized, error: null };
        }
      }

      if (data?.error && typeof data.error === 'string') {
        lastError = data.error;
      } else {
        lastError = `Falha ao consultar saldo (HTTP ${response.status}).`;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { balance: null, error: null };
      }
      lastError = err?.message || 'Erro de conexão ao consultar saldo.';
    }
  }

  return { balance: null, error: lastError };
}
