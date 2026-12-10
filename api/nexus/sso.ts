import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  handleNexusSsoRequest,
  NexusServiceError,
} from '../../src/backend/services/nexusBackendService.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  try {
    const result = await handleNexusSsoRequest(
      req.body,
      typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined
    );
    res.setHeader('Cache-Control', 'no-store, private');
    return res.status(200).json(result);
  } catch (error: unknown) {
    if (error instanceof NexusServiceError) {
      return res.status(error.statusCode).json({ ok: false, error: error.message });
    }
    console.error('[NEXUS SSO SERVERLESS] Unexpected error:', error);
    return res.status(500).json({
      ok: false,
      error: 'Erro interno ao gerar token de acesso ao Assistente NEXUS.',
    });
  }
}
