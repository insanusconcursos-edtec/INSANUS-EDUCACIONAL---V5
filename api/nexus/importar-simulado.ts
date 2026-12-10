import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  handleNexusImportSimuladoRequest,
  NexusServiceError,
} from '../../src/backend/services/nexusBackendService.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  try {
    const result = await handleNexusImportSimuladoRequest(
      req.body,
      typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined
    );
    res.setHeader('Cache-Control', 'no-store, private');
    return res.status(result.status).json(result.data);
  } catch (error: unknown) {
    if (error instanceof NexusServiceError) {
      return res.status(error.statusCode).json({ ok: false, error: error.message });
    }
    console.error('[NEXUS IMPORT SIMULADO SERVERLESS] Unexpected error:', error);
    return res.status(500).json({
      ok: false,
      error: 'Erro interno ao enviar simulado para o Assistente NEXUS.',
    });
  }
}
