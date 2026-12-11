import express from 'express';
import path from 'path';

console.log(">>>> [VERSION-CHECK] SERVER VERSION 2.0 - RESTART SUCCESSFUL <<<<");
console.log(">>>> [REMIX-BOOT] Iniciando checkout seguro <<<<");

import { fetchPandaVideoTranscription } from './src/backend/services/pandaVideoService.js';
import { generateStudyMaterial, generateAIFlashcards, generateAIMindMap } from './src/backend/services/geminiService.js';
import { getAdminConfig } from './src/backend/services/firebaseAdmin.js';
import { provisionExternalPurchase, revokePurchase } from './src/backend/services/provisioningService.js';
import { createPagarmeOrder, handlePagarmeWebhook, getPagarmeOrderStatus, requestPagarmeTransfer, getPagarmeRecipientBalance, getPagarmeRecipients, MASTER_RECIPIENT_ID, formatPagarmeErrorMessage } from './src/backend/services/pagarmeService.js';
import { initOrderNotificationListener } from './src/backend/services/orderNotificationService.js';
import { initStudyReminderCron } from './src/backend/services/studyReminderService.js';
import {
  addWatermarkToPdf,
  sanitizeDownloadFilename,
  WatermarkServiceError,
} from './src/backend/services/pdfWatermarkService.js';
import {
  isAutentiqueConfigured,
  listAutentiqueFolders,
  syncClassAutentiqueFolder,
  syncAllActiveAutentiqueClasses,
  getAutentiqueSyncLogs,
  handleAutentiqueWebhook,
  initAutentiqueSyncCron,
  resendAutentiqueContractEmail,
  resendFailedClassContractEmails,
  revokeAutentiqueContractEnrollment,
} from './src/backend/services/autentiqueService.js';
import {
  handleNexusSsoRequest,
  handleNexusImportSimuladoRequest,
  NexusServiceError,
} from './src/backend/services/nexusBackendService.js';

process.stdout.write(">>>> [SISTEMA] SERVIDOR INICIALIZADO COM SUCESSO <<<<\n");

// const __filename = fileURLToPath(import.meta.url);
// __dirname is not used in this file, but kept for reference if needed
// const __dirname = path.dirname(__filename);

// Cleanup of Backfill logic.

interface PandaFolder {
  id: string;
  name: string;
  title?: string;
  parent_id?: string | null;
  parent_folder_id?: string | null;
  parentId?: string | null;
}

interface PandaVideo {
  id: string;
  video_id?: string;
  title: string;
  name?: string;
  folder_id?: string | null;
  folderId?: string | null;
  video_player_url?: string;
  embed_url?: string;
  length?: number;
}

interface UserAccess {
  type: string;
  targetId: string;
  isActive: boolean;
  id?: string | number;
  diaInicio?: any;
  diaFim?: any;
}

interface StudentProfile {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone: string;
  userCpf: string;
  userAvatar: string;
  enrollmentType?: string;
  accessOrigin?: string;
  expiresAt?: string | null;
  releasedAt?: string | null;
  active?: boolean;
  createdAt?: unknown;
}

const app = express();
const PORT = 3000;

// No Vercel, o middleware da rota /api/index.ts já cuida do roteamento
// mas mantemos as rotas aqui para o dev server

app.get('/api/log-test', (req, res) => {
  console.log(">>>> [TESTE] LOG ENVIADO PARA VERCEL <<<<");
  res.json({ 
    success: true, 
    message: "Logs enviados",
    env: { VERCEL: process.env.VERCEL, NODE_ENV: process.env.NODE_ENV }
  });
});

app.get('/api/health', (req, res) => {
  res.status(200).send('OK');
});

// Middleware para JSON
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

async function setupVite(app: any) {
  // Vite middleware para desenvolvimento
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
}

// Note: As rotas /api/generate-material, /api/panda-videos, /api/panda-explorer, /api/webhooks/ticto,
  // /api/webhooks/pagarme, /api/payments/pagarme/create
  // e /api/admin/courses/:courseId/students foram migradas para Vercel Serverless Functions na pasta /api.
  // Elas são mantidas aqui apenas para compatibilidade com o ambiente de desenvolvimento local.

  app.get('/api/admin/backfill-sales', async (req, res) => {
    try {
      const { dbAdmin } = getAdminConfig();
      const snapshot = await dbAdmin.collection('admin_sales_report')
        .where('orderId', 'in', ['4403948868', '4404037121', '4396777804'])
        .get();

      const logs = [];
      logs.push(`Found ${snapshot.size} missing test sales.`);
      
      const productCache = new Map();

      for (const doc of snapshot.docs) {
        const sale = doc.data();
        const existing = await dbAdmin.collection('coproduction_commissions')
          .where('orderId', '==', sale.orderId)
          .limit(1)
          .get();
          
        if (!existing.empty) continue;

        let pData = productCache.get(sale.courseId);
        if (!pData) {
           let prodDoc = await dbAdmin.collection('ticto_products').doc(sale.courseId).get();
           if (!prodDoc.exists) prodDoc = await dbAdmin.collection('products').doc(sale.courseId).get();
           if (prodDoc.exists) {
             pData = prodDoc.data();
             productCache.set(sale.courseId, pData);
           }
        }

        if (!pData) continue;

        const pool = sale.grossValue - (sale.gatewayFee || 0);
        const safeAffiliatePart = Number(sale.affiliatePart) || 0;
        const poolForCopro = pool - safeAffiliatePart;

        const coproSource = pData?.coproduction || pData?.coproducers || [];
        for (const copro of coproSource) {
          const recipientId = (copro.pagarmeRecipientId || copro.recipientId || '').trim();
          let userId = copro.userId || copro.id || copro.coproducerId;
          const percentage = Number(copro.percentage) || 0;

          if (!userId && recipientId) {
            const userLookup = await dbAdmin.collection('users').where('pagarmeRecipientId', '==', recipientId).limit(1).get();
            if (!userLookup.empty) userId = userLookup.docs[0].id;
          }
          
          const identifier = userId || recipientId;
          
          if (identifier && percentage > 0) {
            const commissionValue = Math.floor(poolForCopro * (percentage / 100));
            
            await dbAdmin.collection('coproduction_commissions').add({
              coproducerId: identifier,
              recipientId: recipientId,
              orderId: sale.orderId,
              orderCode: sale.orderId.substring(0, 8),
              courseId: sale.courseId,
              courseName: sale.courseName || pData.name || 'Produto',
              commissionValue: commissionValue, 
              grossValue: sale.grossValue,
              paymentMethod: 'pix',
              customerName: sale.customerData?.name || 'Cliente',
              customerEmail: sale.customerData?.email || 'N/A',
              customerPhone: sale.customerData?.phone || 'N/A',
              createdAt: sale.createdAt,
              status: 'paid'
            });
            logs.push(`Created backfill for ${identifier}: ${commissionValue}`);
          }
        }
      }
      res.json({ logs });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  // Rota de Download de PDF (com Marca d'Água - Autenticada)
  app.post('/api/download-watermarked-pdf', async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
          success: false,
          error: 'Autenticação obrigatória para baixar materiais protegidos.',
        });
      }

      const idToken = authHeader.slice(7).trim();
      if (!idToken) {
        return res.status(401).json({ success: false, error: 'Token de sessão ausente.' });
      }

      let verifiedUid: string;
      try {
        const { authAdmin } = getAdminConfig();
        const decoded = await authAdmin.verifyIdToken(idToken);
        verifiedUid = decoded.uid;
      } catch (authError) {
        console.error('[PDF DOWNLOAD] Auth verification failed:', authError);
        return res.status(401).json({
          success: false,
          fallbackClient: true,
          error: 'Sessão inválida ou autenticação do servidor indisponível.',
        });
      }

      const { source, filename } = req.body || {};
      if (!source || (source.type !== 'url' && source.type !== 'base64')) {
        return res.status(400).json({ success: false, error: 'Origem do PDF não informada.' });
      }

      const watermarkedPdfBuffer = await addWatermarkToPdf(source, verifiedUid);
      const safeFileName = sanitizeDownloadFilename(typeof filename === 'string' ? filename : undefined);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Cache-Control', 'no-store, private');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      return res.status(200).send(watermarkedPdfBuffer);
    } catch (error: unknown) {
      if (error instanceof WatermarkServiceError) {
        return res.status(error.statusCode).json({
          success: false,
          fallbackClient: error.fallbackClient,
          error: error.message,
        });
      }
      const msg = error instanceof Error ? error.message : "Falha ao gerar o PDF com marca d'água.";
      console.error('[PDF DOWNLOAD] Error:', error);
      return res.status(500).json({
        success: false,
        fallbackClient: true,
        error: msg,
      });
    }
  });

  // Rotas de Integração Assistente NEXUS (SSO HMAC-SHA256 & Importação de Simulado)
  app.post('/api/nexus/sso', async (req, res) => {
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
      console.error('[NEXUS SSO] Unexpected error:', error);
      return res.status(500).json({
        ok: false,
        error: 'Erro interno ao gerar token de acesso ao Assistente NEXUS.',
      });
    }
  });

  app.post('/api/nexus/importar-simulado', async (req, res) => {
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
      console.error('[NEXUS IMPORT SIMULADO] Unexpected error:', error);
      return res.status(500).json({
        ok: false,
        error: 'Erro interno ao enviar simulado para o Assistente NEXUS.',
      });
    }
  });

  // Rota de API: /api/generate-material
  app.post('/api/generate-material', async (req, res) => {
    try {
      const { lessonIds, folderTitle } = req.body;

      if (!lessonIds || !Array.isArray(lessonIds) || lessonIds.length === 0) {
        return res.status(400).json({ success: false, error: 'IDs das aulas (lessonIds) são obrigatórios.' });
      }

      if (!folderTitle) {
        return res.status(400).json({ success: false, error: 'folderTitle é obrigatório.' });
      }

      const { dbAdmin } = getAdminConfig();
      const pandaVideoIds: string[] = [];
      
      for (const lessonId of lessonIds) {
        try {
          const snapshot = await dbAdmin.collection('course_contents')
            .where('lessonId', '==', lessonId)
            .get();
          
          snapshot.docs.forEach(doc => {
            const data = doc.data();
            if (data.type === 'video' && data.videoPlatform === 'panda' && data.videoUrl) {
              const pandaId = extractPandaId(data.videoUrl);
              if (pandaId && !pandaVideoIds.includes(pandaId)) {
                pandaVideoIds.push(pandaId);
              }
            }
          });
        } catch (err) {
          console.error(`Erro ao buscar conteúdos da aula ${lessonId}:`, err);
        }
      }

      if (pandaVideoIds.length === 0) {
        return res.status(404).json({ 
          success: false, 
          error: 'Nenhum vídeo do Panda Video encontrado nas aulas selecionadas.' 
        });
      }

      let fullTranscription = '';
      for (const videoId of pandaVideoIds) {
        try {
          const transcription = await fetchPandaVideoTranscription(videoId);
          fullTranscription += transcription + '\n\n';
        } catch (error) {
          console.error(`Erro ao extrair transcrição do vídeo ${videoId}:`, error);
        }
      }

      if (!fullTranscription.trim()) {
        return res.status(404).json({ 
          success: false, 
          error: 'Não foi possível extrair nenhuma transcrição dos vídeos selecionados.' 
        });
      }

      const generatedText = await generateStudyMaterial(fullTranscription, folderTitle);

      return res.status(200).json({ 
        success: true, 
        markdown: generatedText 
      });

    } catch (error) {
      console.error("Erro na rota de geração de material:", error);
      return res.status(500).json({ 
        success: false, 
        error: error instanceof Error ? error.message : "Erro interno no servidor." 
      });
    }
  });

  // Rota de API: /api/generate-flashcards
  app.post('/api/generate-flashcards', async (req, res) => {
    try {
      const { files, prompt, quantity } = req.body;

      if (!files || !Array.isArray(files) || files.length === 0) {
        return res.status(400).json({ success: false, error: 'Arquivos PDF de referência são obrigatórios.' });
      }

      console.log(`[API Flashcards] Gerando flashcards para ${files.length} arquivos. Prompt: "${prompt || ''}", Qtde: ${quantity || 'Automático'}`);

      const cards = await generateAIFlashcards(files, prompt, quantity);

      return res.status(200).json({ 
        success: true, 
        cards 
      });

    } catch (error) {
      console.error("Erro na rota de geração de flashcards:", error);
      return res.status(500).json({ 
        success: false, 
        error: error instanceof Error ? error.message : "Erro interno no servidor." 
      });
    }
  });

  // Rota de API: /api/generate-mindmap
  app.post('/api/generate-mindmap', async (req, res) => {
    try {
      const { files, prompt } = req.body;

      if (!files || !Array.isArray(files) || files.length === 0) {
        return res.status(400).json({ success: false, error: 'Arquivos PDF de referência são obrigatórios.' });
      }

      console.log(`[API Mapas Mentais] Gerando mapa mental para ${files.length} arquivos. Prompt: "${prompt || ''}"`);

      const rawNodes = await generateAIMindMap(files, prompt);

      if (!Array.isArray(rawNodes) || rawNodes.length === 0) {
        throw new Error("A IA não retornou uma estrutura de nós válida.");
      }

      // Mapeamento de IDs lógicos para UUIDs para evitar conflito/colisões no Firestore
      const idMap = new Map<string, string>();
      const crypto = await import('crypto');

      rawNodes.forEach((node: any) => {
        if (node && node.id) {
          const newId = crypto.randomUUID();
          idMap.set(String(node.id), newId);
        }
      });

      const cleanNodes = rawNodes.map((node: any) => {
        const strId = String(node.id);
        const newId = idMap.get(strId) || crypto.randomUUID();
        const strParentId = node.parentId ? String(node.parentId) : undefined;
        const newParentId = strParentId ? (idMap.get(strParentId) || strParentId) : undefined;

        return {
          id: newId,
          label: node.label || 'Sem título',
          parentId: newParentId,
          type: node.type || (newParentId ? 'child' : 'root'),
          x: Number(node.x) || 0,
          y: Number(node.y) || 0,
          color: node.color || "",
          collapsed: false,
          notes: []
        };
      });

      return res.status(200).json({ 
        success: true, 
        nodes: cleanNodes
      });

    } catch (error) {
      console.error("Erro na rota de geração de mapas mentais:", error);
      return res.status(500).json({ 
        success: false, 
        error: error instanceof Error ? error.message : "Erro interno no servidor." 
      });
    }
  });

  // Rota de Listagem de Vídeos do Panda com Busca
  app.get('/api/panda-videos', async (req, res) => {
    try {
      const apiKey = process.env.PANDA_API_KEY;
      const search = req.query.search as string;
      
      let url = 'https://api-v2.pandavideo.com.br/videos?limit=1000';
      if (search) {
        url += `&title=${encodeURIComponent(search)}`;
      }

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Authorization': apiKey,
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`Erro na API do Panda: ${response.status}`);
      }

      const data = await response.json();
      const videos = data.videos || data || [];
      
      // Retorna ID, Título e URL de Embed se disponível
      const cleanVideos = Array.isArray(videos) ? videos.map((v: PandaVideo) => ({
        id: v.id,
        video_id: v.video_id || v.id,
        panda_id: v.video_id || v.id,
        external_id: (v as any).external_id || null,
        playback_id: (v as any).playback_id || null,
        title: v.title || v.name || 'Sem título',
        video_player_url: v.video_player_url || v.embed_url || null,
        length: v.length || 0,
        folder_id: v.folder_id || v.folderId || null
      })) : [];

      return res.status(200).json({ success: true, videos: cleanVideos });
    } catch (error) {
      console.error("Erro ao listar vídeos do Panda:", error);
      return res.status(500).json({ success: false, error: "Falha ao carregar vídeos do Panda." });
    }
  });

  // Rota de Detalhes de um Vídeo do Panda
  app.get('/api/panda-video-details', async (req, res) => {
    try {
      const apiKey = process.env.PANDA_API_KEY;
      const videoId = req.query.id as string;

      if (!videoId) {
        return res.status(400).json({ success: false, error: "ID do vídeo é obrigatório." });
      }

      const url = `https://api-v2.pandavideo.com.br/videos/${videoId}`;

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Authorization': apiKey,
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`Erro na API do Panda: ${response.status}`);
      }

      const video = await response.json();
      return res.status(200).json({ success: true, video });
    } catch (error) {
      console.error("Erro ao buscar detalhes do vídeo do Panda:", error);
      return res.status(500).json({ success: false, error: "Falha ao carregar detalhes do vídeo do Panda." });
    }
  });

  // Rota de Alunos do Curso (Admin)
  app.get('/api/admin/courses/:courseId/students', async (req, res) => {
    try {
      const { courseId } = req.params;
      const { dbAdmin } = getAdminConfig();

      // 1. Busca Matrículas Diretas (Coleção course_enrollments)
      const directEnrollmentsSnap = await dbAdmin.collection('course_enrollments')
        .where('courseId', '==', courseId)
        .get();
      
      const directEnrollments = directEnrollmentsSnap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      // 2. Busca Alunos para verificar acesso via Combo (Coleção users -> array access)
      const studentsSnap = await dbAdmin.collection('users')
        .where('role', '==', 'student')
        .get();

      const studentMap = new Map<string, StudentProfile>();

      // Parte A: Processar alunos que ganharam acesso via Combo/Produto
      studentsSnap.docs.forEach(doc => {
        const userData = doc.data();
        const accessArray: UserAccess[] = userData.access || [];
        
        const courseAccess = accessArray.find((acc: UserAccess) => 
          acc.type === 'course' && 
          acc.targetId === courseId && 
          acc.isActive === true
        );

        if (courseAccess) {
          studentMap.set(doc.id, {
            id: doc.id,
            userId: doc.id,
            userName: userData.name || userData.displayName || 'Sem Nome',
            userEmail: userData.email || '',
            userPhone: userData.phone || userData.whatsapp || userData.contact || '',
            userCpf: userData.cpf || '',
            userAvatar: userData.photoURL || '',
            enrollmentType: (courseAccess.id && String(courseAccess.id).startsWith('mig_')) ? 'MIGRACAO' : 'REGULAR',
            accessOrigin: (courseAccess.id && String(courseAccess.id).startsWith('mig_')) ? 'MIGRATION' : 'COMBO',
            expiresAt: courseAccess.diaFim ? (
              (courseAccess.diaFim as any)?.toDate ? (courseAccess.diaFim as any).toDate().toISOString() : 
              String(courseAccess.diaFim)
            ) : null,
            releasedAt: courseAccess.diaInicio ? (
              (courseAccess.diaInicio as any)?.toDate ? (courseAccess.diaInicio as any).toDate().toISOString() : 
              String(courseAccess.diaInicio)
            ) : ((userData.createdAt as any)?.toDate ? (userData.createdAt as any).toDate().toISOString() : String(userData.createdAt || '')),
            active: courseAccess.isActive !== false
          });

          // Adicionar aliases para compatibilidade com o frontend
          (studentMap.get(doc.id) as any).diaInicio = (studentMap.get(doc.id) as any).releasedAt;
          (studentMap.get(doc.id) as any).diaFim = (studentMap.get(doc.id) as any).expiresAt;
        }
      });

      // Parte B: Processar Matrículas Diretas
      for (const enrollment of directEnrollments) {
        const userId = (enrollment as { userId?: string }).userId;
        if (!userId) continue;

        let userProfile = studentMap.get(userId);
        
        if (!userProfile) {
          const userDoc = studentsSnap.docs.find(d => d.id === userId);
          if (userDoc) {
            const userData = userDoc.data();
            userProfile = { 
              id: userDoc.id,
              userId: userDoc.id,
              userName: userData.name || userData.displayName || 'Sem Nome',
              userEmail: userData.email || '',
              userPhone: userData.phone || userData.whatsapp || userData.contact || '',
              userCpf: userData.cpf || '',
              userAvatar: userData.photoURL || '',
              createdAt: userData.createdAt
            };
          } else {
            const docRef = await dbAdmin.collection('users').doc(userId).get();
            if (docRef.exists) {
              const userData = docRef.data() || {};
              userProfile = { 
                id: docRef.id,
                userId: docRef.id,
                userName: userData.name || userData.displayName || 'Sem Nome',
                userEmail: userData.email || '',
                userPhone: userData.phone || userData.whatsapp || userData.contact || '',
                userCpf: userData.cpf || '',
                userAvatar: userData.photoURL || '',
                createdAt: userData.createdAt
              };
            }
          }
        }

        if (userProfile) {
          const enrollmentData = enrollment as any;
          studentMap.set(userId, {
            ...userProfile,
            enrollmentType: enrollmentData.enrollmentType || 'REGULAR',
            accessOrigin: 'DIRECT',
            expiresAt: (enrollmentData.diaFim || enrollmentData.expiresAt) ? (
              (enrollmentData.diaFim as any)?.toDate ? (enrollmentData.diaFim as any).toDate().toISOString() : 
              (enrollmentData.expiresAt as any)?.toDate ? (enrollmentData.expiresAt as any).toDate().toISOString() : 
              String(enrollmentData.diaFim || enrollmentData.expiresAt)
            ) : null,
            releasedAt: (enrollmentData.diaInicio || enrollmentData.releasedAt) ? (
              (enrollmentData.diaInicio as any)?.toDate ? (enrollmentData.diaInicio as any).toDate().toISOString() : 
              (enrollmentData.releasedAt as any)?.toDate ? (enrollmentData.releasedAt as any).toDate().toISOString() : 
              String(enrollmentData.diaInicio || enrollmentData.releasedAt)
            ) : (enrollmentData.createdAt ? (enrollmentData.createdAt.toDate ? (enrollmentData.createdAt.toDate() as Date).toISOString() : String(enrollmentData.createdAt)) : (userProfile.createdAt && (userProfile.createdAt as any).toDate ? (userProfile.createdAt as any).toDate().toISOString() : String(userProfile.createdAt || ''))),
            active: enrollmentData.active !== false
          });

          // Adicionar aliases para compatibilidade
          const updated = studentMap.get(userId) as any;
          if (updated) {
            updated.diaInicio = updated.releasedAt;
            updated.diaFim = updated.expiresAt;
          }
        }
      }

      const aggregatedStudents = Array.from(studentMap.values());
      return res.status(200).json({ success: true, students: aggregatedStudents });
    } catch (error) {
      console.error("Erro ao buscar alunos do curso:", error);
      return res.status(500).json({ success: false, error: "Erro ao buscar alunos." });
    }
  });

  // Rota de Link de Migração (Admin) - GET (Buscar), POST (Criar) e PUT (Gerenciar)
  app.get('/api/admin/courses/:courseId/migration-links', async (req, res) => {
    try {
      const { courseId } = req.params;
      if (!courseId) {
        return res.status(400).json({ success: false, error: 'ID do curso inválido' });
      }
      const { dbAdmin } = getAdminConfig();
      const snapshot = await dbAdmin.collection('MigrationLinks')
        .where('courseId', '==', courseId)
        .get();

      const links = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      // Ordenar por data de criação decrescente
      links.sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

      return res.status(200).json({ success: true, links });
    } catch (error) {
      console.error("Erro ao buscar links de migração:", error);
      return res.status(500).json({ success: false, error: 'Erro ao buscar links' });
    }
  });

  app.post('/api/admin/courses/:courseId/migration-links', async (req, res) => {
    try {
      const { courseId } = req.params;
      const { expiresAt, accessDurationDays, authorizedEmails } = req.body;
      if (!courseId) {
        return res.status(400).json({ success: false, error: 'ID do curso inválido' });
      }
      const { dbAdmin } = getAdminConfig();
      
      const cleanEmails = Array.isArray(authorizedEmails)
        ? authorizedEmails.map((email: string) => ({
            email: email.trim().toLowerCase(),
            status: 'pending',
            completedAt: null,
            completedUid: null
          }))
        : [];

      const newLink = {
        courseId,
        expiresAt,
        accessDurationDays: Number(accessDurationDays),
        active: true,
        createdAt: new Date().toISOString(),
        authorizedEmails: cleanEmails
      };
      
      const docRef = await dbAdmin.collection('MigrationLinks').add(newLink);
      
      return res.status(201).json({
        success: true,
        id: docRef.id,
        link: `/migracao/${docRef.id}`
      });
    } catch (error) {
      console.error("Erro ao gerar link de migração:", error);
      return res.status(500).json({ success: false, error: 'Erro interno ao gerar link de migração.' });
    }
  });

  app.put('/api/admin/courses/:courseId/migration-links', async (req, res) => {
    try {
      const { courseId } = req.params;
      const { linkId, action } = req.body;
      if (!linkId) {
        return res.status(400).json({ success: false, error: 'ID do link é obrigatório' });
      }

      const { dbAdmin } = getAdminConfig();
      const docRef = dbAdmin.collection('MigrationLinks').doc(linkId);
      const docSnap = await docRef.get();

      if (!docSnap.exists) {
        return res.status(404).json({ success: false, error: 'Link de migração não encontrado' });
      }

      const linkData = docSnap.data();
      if (linkData?.courseId !== courseId) {
        return res.status(403).json({ success: false, error: 'Não autorizado para este curso' });
      }

      if (action === 'toggle') {
        const currentActive = linkData?.active !== false;
        await docRef.update({ active: !currentActive });
        return res.status(200).json({ success: true, active: !currentActive });
      }

      if (action === 'delete') {
        await docRef.delete();
        return res.status(200).json({ success: true, message: 'Link excluído com sucesso' });
      }

      if (action === 'edit') {
        const { expiresAt, accessDurationDays, authorizedEmails } = req.body;
        const updates: any = {};
        
        if (expiresAt !== undefined) {
          updates.expiresAt = expiresAt;
        }
        if (accessDurationDays !== undefined) {
          updates.accessDurationDays = Number(accessDurationDays);
        }
        if (authorizedEmails !== undefined) {
          const existingEmails = Array.isArray(linkData?.authorizedEmails) ? linkData.authorizedEmails : [];
          const existingMap = new Map<string, any>();
          existingEmails.forEach((item: any) => {
            if (item && item.email) {
              existingMap.set(item.email.trim().toLowerCase(), item);
            }
          });

          const cleanEmails = Array.isArray(authorizedEmails)
            ? authorizedEmails.map((email: string) => {
                const normalized = email.trim().toLowerCase();
                if (existingMap.has(normalized)) {
                  return existingMap.get(normalized);
                } else {
                  return {
                    email: normalized,
                    status: 'pending',
                    completedAt: null,
                    completedUid: null
                  };
                }
              })
            : [];
          updates.authorizedEmails = cleanEmails;
        }

        await docRef.update(updates);
        
        // Fetch updated doc to return to frontend
        const updatedSnap = await docRef.get();
        return res.status(200).json({ 
          success: true, 
          message: 'Link atualizado com sucesso', 
          link: { id: updatedSnap.id, ...updatedSnap.data() } 
        });
      }

      return res.status(400).json({ success: false, error: 'Ação inválida' });
    } catch (error) {
      console.error("Erro ao gerenciar link de migração:", error);
      return res.status(500).json({ success: false, error: 'Erro interno ao gerenciar link de migração.' });
    }
  });

  // Rota de Sincronização e Atualização do E-mail do Aluno (Admin)
  app.post('/api/admin/students/update-email', async (req, res) => {
    try {
      const { dbAdmin, authAdmin } = getAdminConfig();
      const { uid, novoEmail } = req.body;

      if (!uid || !novoEmail) {
        return res.status(400).json({ success: false, error: "UID e novo e-mail são obrigatórios." });
      }

      const emailTrimmed = String(novoEmail).trim().toLowerCase();

      // 1. Atualizar no Firebase Authentication primeiro
      try {
        await authAdmin.updateUser(uid, {
          email: emailTrimmed
        });
      } catch (authError: any) {
        console.error("Erro ao atualizar e-mail no Auth do Firebase:", authError);
        if (authError.code === 'auth/email-already-exists' || (authError.message && authError.message.includes('already exists'))) {
          return res.status(400).json({ success: false, error: "Este e-mail já está em uso por outro usuário." });
        }
        return res.status(400).json({ success: false, error: authError.message || "Erro no sistema de autenticação." });
      }

      // 2. Se a atualização no Authentication for bem-sucedida, atualizar Firestore
      await dbAdmin.collection('users').doc(uid).update({
        email: emailTrimmed
      });

      return res.status(200).json({ success: true, message: "E-mail atualizado com sucesso no Auth e Firestore." });
    } catch (error: any) {
      console.error("Erro na rota de atualização do e-mail do aluno:", error);
      return res.status(500).json({ success: false, error: error.message || "Erro interno do servidor." });
    }
  });

  // Rota de Redefinição Manual de Senha do Aluno (Admin)
  app.post('/api/admin/students/update-password', async (req, res) => {
    try {
      const { authAdmin, dbAdmin } = getAdminConfig();
      const { uid, novaSenha } = req.body;

      if (!uid || !novaSenha) {
        return res.status(400).json({ success: false, error: "UID e nova senha são obrigatórios." });
      }

      if (String(novaSenha).length < 6) {
        return res.status(400).json({ success: false, error: "A senha deve ter no mínimo 6 caracteres." });
      }

      // Atualizar no Firebase Authentication
      try {
        await authAdmin.updateUser(uid, {
          password: novaSenha
        });
        // Limpar sessões ativas antigas para permitir reconexão limpa
        try {
          await dbAdmin.collection('users').doc(uid).update({ activeSessionIds: [] });
        } catch (sessErr) {
          console.warn("Falha ao limpar activeSessionIds:", sessErr);
        }
      } catch (authError: any) {
        console.error("Erro ao atualizar senha no Auth do Firebase:", authError);
        return res.status(400).json({ success: false, error: authError.message || "Erro no sistema de autenticação." });
      }

      return res.status(200).json({ success: true, message: "Senha atualizada com sucesso no Auth." });
    } catch (error: any) {
      console.error("Erro na rota de redefinição de senha do aluno:", error);
      return res.status(500).json({ success: false, error: error.message || "Erro interno do servidor." });
    }
  });

function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

  // Rota para registrar log de acesso (Anti-Pirataria)
  app.post('/api/auth/log-session', async (req, res) => {
    try {
      const { userId, userEmail, lat, lon, accuracy, fingerprint, sessionId } = req.body;
      if (!userId) {
        return res.status(400).json({ success: false, error: "userId é obrigatório" });
      }

      const ipRaw = (req.headers['x-forwarded-for'] as string || req.socket.remoteAddress || '').split(',')[0].trim();
      const ip = ipRaw.startsWith('::ffff:') ? ipRaw.substring(7) : ipRaw;
      const userAgent = req.headers['user-agent'] || 'unknown';

      let geoData: any = {};
      try {
        if (ip && ip !== '::1' && ip !== '127.0.0.1') {
          const geoRes = await fetch(`http://ip-api.com/json/${ip}?fields=status,message,country,countryCode,region,regionName,city,zip,lat,lon,timezone,isp,org,as,query`);
          if (geoRes.ok) {
            const data = await geoRes.json();
            if (data.status === 'success') {
              geoData = data;
            }
          }
        }
      } catch (geoError) {
        console.error("[GEO] Erro ao buscar localização:", geoError);
      }

      const { dbAdmin } = getAdminConfig();
      const now = new Date();
      
      const currentLat = lat || geoData.lat;
      const currentLon = lon || geoData.lon;

      // Pegar os dados do usuário para verificar role
      const userRef = dbAdmin.collection('users').doc(userId);
      const userSnap = await userRef.get();
      let isStudent = false;

      if (userSnap.exists) {
        const udata = userSnap.data();
        if ((udata?.role || '').toLowerCase() === 'student') {
          isStudent = true;
        }

        // Se estiver bloqueado previamente, verifica se expirou ou já retorna erro
        if (udata?.blocked) {
           if (udata.suspendedUntil) {
             const untilDate = new Date(udata.suspendedUntil);
             if (now > untilDate) {
               // A suspensão expirou! Desbloquear automaticamente
               await userRef.update({ blocked: false, blockReason: '', suspendedUntil: null });
             } else {
               const formatOptions: Intl.DateTimeFormatOptions = { 
                 day: '2-digit', month: '2-digit', year: 'numeric', 
                 hour: '2-digit', minute: '2-digit' 
               };
               const formattedDate = untilDate.toLocaleString('pt-BR', formatOptions);
               return res.status(403).json({ 
                 success: false, 
                 blocked: true, 
                 blockReason: 'suspension', 
                 blockDetails: `Sua conta está suspensa temporariamente até ${formattedDate}.` 
               });
             }
           } else {
             return res.status(403).json({ success: false, blocked: true, blockReason: udata.blockReason });
           }
        }

        if (isStudent && sessionId && !udata?.isException) {
          // --- PREVENÇÃO CONTRA ACESSOS SIMULTÂNEOS ---
          const activeSessions = udata?.activeSessionIds || [];

          if (!activeSessions.includes(sessionId)) {
              if (activeSessions.length >= 2) {
                  // Remove oldest (first) and add new one
                  activeSessions.shift();
              }
              activeSessions.push(sessionId);
              await userRef.update({ activeSessionIds: activeSessions });
          }

          // --- GEOFENCING (BLOQUEIO POR DISTÂNCIA) ---
          if (currentLat && currentLon) {
            // Buscar última sessão para calcular a distância
            const lastSessions = await dbAdmin.collection('user_sessions')
              .where('userId', '==', userId)
              .orderBy('createdAt', 'desc')
              .limit(1)
              .get();

            if (!lastSessions.empty) {
              const lastSession = lastSessions.docs[0].data();
              
              // Determinar a melhor fonte de localização para a sessão atual e anterior
              const currentIsGps = !!(lat && lon);
              const lastLat = lastSession.browserGeo?.lat || lastSession.geo?.lat;
              const lastLon = lastSession.browserGeo?.lon || lastSession.geo?.lon;
              const lastIsGps = !!(lastSession.browserGeo?.lat);

              const sameFingerprint = fingerprint && lastSession.fingerprint === fingerprint;
              const sameIp = ip && lastSession.ip === ip;

              // REGRAS PARA EVITAR FALSOS POSITIVOS EM REDES MÓVEIS (Manaus vs Porto Velho):
              // 1. Se for o mesmo dispositivo ou mesmo IP, ignorar geofencing.
              // 2. Se as fontes forem diferentes (ex: GPS atual vs IP anterior), ser extremamente tolerante.
              
              if (lastLat && lastLon && !sameFingerprint && !sameIp) {
                const distanceKm = calculateDistance(lastLat, lastLon, currentLat, currentLon);
                const lastTime = lastSession.createdAt.toDate().getTime();
                const timeDiffHours = (now.getTime() - lastTime) / (1000 * 60 * 60);

                // Só processa se houver uma diferença de tempo mínima
                if (timeDiffHours > 0.05) { 
                  const speed = distanceKm / timeDiffHours;
                  
                  // Limites dinâmicos:
                  let speedLimit = 800; // km/h (velocidade de avião comercial)
                  let minDistance = 150; // km
                  
                  // Caso 1: Fontes mistas (GPS vs IP)
                  // Redes móveis (Claro/Vivo) roteiam Porto Velho -> Manaus (aprox 800km de distância de IP)
                  if (currentIsGps !== lastIsGps) {
                    speedLimit = 1200; // Tolerância para saltos de gateway
                    minDistance = 900;  // Manaus-PVH é ~760km em linha reta, usamos 900km para segurança
                  }

                  if (speed > speedLimit && distanceKm > minDistance && timeDiffHours < 4) {
                    // Bloquear usuário por Geofencing Impossível
                    await userRef.update({ 
                      blocked: true, 
                      blockReason: 'geofencing',
                      blockDetails: `Fontes: ${currentIsGps ? 'GPS' : 'IP'} vs ${lastIsGps ? 'GPS' : 'IP'}. Distância: ${distanceKm.toFixed(2)}km em ${timeDiffHours.toFixed(2)}h (${speed.toFixed(2)}km/h). IP: ${ip}.` 
                    });
                    return res.status(403).json({ success: false, blocked: true, blockReason: 'geofencing' });
                  }
                }
              }
            }
          }
        }
      }

      await dbAdmin.collection('user_sessions').add({
        userId,
        userEmail: userEmail || null,
        sessionId: sessionId || null,
        ip,
        userAgent,
        geo: geoData,
        browserGeo: lat && lon ? { lat, lon, accuracy } : null,
        fingerprint: fingerprint || null,
        timestamp: now.toISOString(),
        createdAt: now
      });

      return res.status(200).json({ success: true });
    } catch (error: any) {
      console.error("[SESSION LOG] Erro crítico:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  });

  // Rota para o admin listar sessões de um usuário
  app.get('/api/admin/students/:userId/sessions', async (req, res) => {
    try {
      const { userId } = req.params;
      const { dbAdmin } = getAdminConfig();
      
      const snapshot = await dbAdmin.collection('user_sessions')
        .where('userId', '==', userId)
        .orderBy('createdAt', 'desc')
        .limit(100)
        .get();

      const sessions = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      return res.status(200).json({ success: true, sessions });
    } catch (error: any) {
      console.error("[ADMIN SESSIONS] Erro:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  });

  // Rota de Coprodutores (Admin)
  app.get('/api/admin/coproducers', async (req, res) => {
    try {
      const { dbAdmin } = getAdminConfig();
      const snapshot = await dbAdmin.collection('coproducers').orderBy('name', 'asc').get();
      const coproducers = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      return res.status(200).json({ success: true, coproducers });
    } catch (error) {
      console.error("Erro ao listar coprodutores:", error);
      return res.status(500).json({ success: false, error: "Erro ao listar coprodutores." });
    }
  });

  app.post('/api/admin/coproducers', async (req, res) => {
    try {
      const { dbAdmin, authAdmin } = getAdminConfig();
      const { name, username, password, document, pagarmeRecipientId } = req.body;
      const now = new Date().toISOString();

      if (!username) {
          return res.status(400).json({ success: false, error: "Usuário é obrigatório." });
      }

      const domain = "@insanus.com.br";
      const email = `${username.toLowerCase().trim()}${domain}`;
      
      // 1. Criar usuário no Firebase Auth (se for novo)
      let uid;
      try {
        const userRecord = await authAdmin.createUser({
          email,
          password,
          displayName: name,
        });
        uid = userRecord.uid;
      } catch (authError: any) {
        if (authError.code === 'auth/email-already-in-use') {
          const existingUser = await authAdmin.getUserByEmail(email);
          uid = existingUser.uid;
        } else {
          throw authError;
        }
      }

      // 2. Criar perfil na coleção 'users' com a role correta
      await dbAdmin.collection('users').doc(uid).set({
        uid,
        name,
        email,
        username: username.toLowerCase().trim(),
        role: 'coprodutor',
        pagarmeRecipientId: pagarmeRecipientId || null,
        document: document || null,
        status: 'active',
        createdAt: now,
        updatedAt: now
      }, { merge: true });

      // 3. Adicionar à coleção 'coproducers' para compatibilidade com buscas existentes
      await dbAdmin.collection('coproducers').doc(uid).set({
        id: uid,
        name,
        username: username.toLowerCase().trim(),
        email,
        document,
        pagarmeRecipientId,
        isActive: true,
        createdAt: now,
        updatedAt: now
      });

      return res.status(201).json({ success: true, id: uid });
    } catch (error: any) {
      console.error("Erro ao criar coprodutor:", error);
      return res.status(500).json({ success: false, error: error.message || "Erro ao criar coprodutor." });
    }
  });

  app.put('/api/admin/coproducers/:id', async (req, res) => {
    try {
      const { dbAdmin, authAdmin } = getAdminConfig();
      const { id } = req.params;
      const { name, username, password, document, pagarmeRecipientId, isActive } = req.body;
      
      const domain = "@insanus.com.br";
      const updateData: any = {
        updatedAt: new Date().toISOString()
      };

      if (name) updateData.name = name;
      if (username) {
        updateData.username = username.toLowerCase().trim();
        updateData.email = `${updateData.username}${domain}`;
      }
      if (document) updateData.document = document;
      if (pagarmeRecipientId !== undefined) updateData.pagarmeRecipientId = pagarmeRecipientId;
      if (isActive !== undefined) updateData.isActive = isActive;

      // Update Auth if password or username provided
      if (username || password) {
        const docSnap = await dbAdmin.collection('coproducers').doc(id).get();
        const currentData = docSnap.data();
        const usernameToUse = username || currentData?.username;
        
        if (usernameToUse) {
          const emailToUse = `${usernameToUse.toLowerCase().trim()}${domain}`;

          try {
            const authUpdate: any = {};
            if (password) authUpdate.password = password;
            if (username) authUpdate.email = emailToUse;
            if (name) authUpdate.displayName = name;
            
            await authAdmin.updateUser(id, authUpdate);
          } catch (authError: any) {
            if (authError.code === 'auth/user-not-found') {
              // Creating Auth retroactively
              if (password) {
                await authAdmin.createUser({
                  uid: id,
                  email: emailToUse,
                  password: password,
                  displayName: name || currentData?.name || 'Coprodutor'
                });
              }
            } else {
              throw authError;
            }
          }
        }
      }
      
      await dbAdmin.collection('coproducers').doc(id).update(updateData);
      
      // Sync with users collection
      await dbAdmin.collection('users').doc(id).set({
          ...updateData,
          uid: id,
          role: 'coprodutor'
      }, { merge: true });

      return res.status(200).json({ success: true });
    } catch (error: any) {
      console.error("Erro ao atualizar coprodutor:", error);
      return res.status(500).json({ success: false, error: error.message || "Erro ao atualizar coprodutor." });
    }
  });

  app.delete('/api/admin/coproducers/:id', async (req, res) => {
    try {
      const { dbAdmin } = getAdminConfig();
      const { id } = req.params;
      await dbAdmin.collection('coproducers').doc(id).delete();
      return res.status(200).json({ success: true });
    } catch (error) {
      console.error("Erro ao excluir coprodutor:", error);
      return res.status(500).json({ success: false, error: "Erro ao excluir coprodutor." });
    }
  });

  // Rota para o próprio coprodutor atualizar seu ID da Pagar.me
  app.put('/api/users/profile/pagarme', async (req, res) => {
    try {
      const { dbAdmin } = getAdminConfig();
      const { uid, pagarmeRecipientId } = req.body;
      
      if (!uid || !pagarmeRecipientId) {
        return res.status(400).json({ success: false, error: 'UID e RecipientID são obrigatórios' });
      }

      const updateData = {
        pagarmeRecipientId: pagarmeRecipientId.trim(),
        updatedAt: new Date().toISOString()
      };

      await dbAdmin.collection('users').doc(uid).update(updateData);
      
      // Sincronizar com a coleção de coprodutores se existir
      const coproRef = dbAdmin.collection('coproducers').doc(uid);
      const coproDoc = await coproRef.get();
      if (coproDoc.exists) {
        await coproRef.update(updateData);
      }

      return res.status(200).json({ success: true });
    } catch (error: any) {
      console.error("Erro ao atualizar ID Pagar.me do perfil:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  });

  // Rota de Explorer do Panda (Pastas e Vídeos Hierárquicos)
  app.get('/api/panda-explorer', async (req, res) => {
    try {
      const apiKey = process.env.PANDA_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ success: false, error: "PANDA_API_KEY não configurada no ambiente." });
      }
      const folderId = req.query.folderId as string | undefined;
      const isRoot = !folderId || folderId === 'root' || folderId === 'null' || folderId === '';

      const foldersUrl = 'https://api-v2.pandavideo.com.br/folders';
      let videosUrl = 'https://api-v2.pandavideo.com.br/videos?limit=1000';

      if (!isRoot && folderId) {
        videosUrl += `&folder_id=${encodeURIComponent(folderId)}`;
      }

      const headers = {
        'Authorization': apiKey,
        'Accept': 'application/json'
      };

      const [foldersRes, videosRes] = await Promise.all([
        fetch(foldersUrl, { method: 'GET', headers }),
        fetch(videosUrl, { method: 'GET', headers })
      ]);

      if (!foldersRes.ok || !videosRes.ok) {
        throw new Error(`Erro na API do Panda: F:${foldersRes.status} V:${videosRes.status}`);
      }

      const foldersData = await foldersRes.json();
      const videosData = await videosRes.json();

      const foldersArray: PandaFolder[] = foldersData.folders || (Array.isArray(foldersData) ? foldersData : []);
      const videosArray: PandaVideo[] = [...(videosData.videos || (Array.isArray(videosData) ? videosData : []))];

      // Paginação defensiva caso a pasta tenha mais páginas de vídeos
      const totalPages = Number(videosData.pages || 1);
      if (!isRoot && folderId && totalPages > 1) {
        const maxPages = Math.min(totalPages, 10);
        const extraPromises: Promise<PandaVideo[]>[] = [];
        for (let page = 2; page <= maxPages; page++) {
          const pageUrl = `${videosUrl}&page=${page}`;
          extraPromises.push(
            fetch(pageUrl, { method: 'GET', headers })
              .then(r => (r.ok ? r.json() : { videos: [] }))
              .then(d => d.videos || (Array.isArray(d) ? d : []))
              .catch(() => [])
          );
        }
        const extraPages = await Promise.all(extraPromises);
        const seenIds = new Set(videosArray.map(v => v.id));
        for (const pageVideos of extraPages) {
          for (const v of pageVideos) {
            if (v?.id && !seenIds.has(v.id)) {
              seenIds.add(v.id);
              videosArray.push(v);
            }
          }
        }
      }

      const getParentId = (f: PandaFolder): string | null => {
        const raw = f.parent_folder_id || f.parent_id || f.parentId || null;
        if (!raw || raw === 'null' || raw === '') return null;
        return String(raw);
      };

      const folderMap = new Map<string, PandaFolder>();
      for (const f of foldersArray) {
        if (f?.id) folderMap.set(String(f.id), f);
      }

      let folderNotFound = false;
      let currentFolder: { id: string; name: string; parentId: string | null } | null = null;
      const breadcrumbs: Array<{ id: string; name: string }> = [];

      if (!isRoot && folderId) {
        const targetObj = folderMap.get(String(folderId));
        if (!targetObj) {
          folderNotFound = true;
        } else {
          currentFolder = {
            id: String(targetObj.id),
            name: targetObj.name || targetObj.title || 'Pasta sem nome',
            parentId: getParentId(targetObj)
          };
          const visited = new Set<string>();
          let cursor: PandaFolder | undefined = targetObj;
          while (cursor && !visited.has(String(cursor.id))) {
            visited.add(String(cursor.id));
            breadcrumbs.unshift({
              id: String(cursor.id),
              name: cursor.name || cursor.title || 'Pasta sem nome'
            });
            const pId = getParentId(cursor);
            cursor = pId ? folderMap.get(pId) : undefined;
          }
        }
      }

      const strictFolders = foldersArray.filter((folder: PandaFolder) => {
        const parentId = getParentId(folder);
        if (isRoot) {
          return !parentId;
        } else {
          return String(parentId) === String(folderId);
        }
      });

      strictFolders.sort((a, b) =>
        (a.name || a.title || '').localeCompare(b.name || b.title || '', 'pt-BR', { numeric: true, sensitivity: 'base' })
      );

      const folders = strictFolders.map((f) => ({
        id: f.id,
        name: f.name || f.title || 'Pasta sem nome',
        parentId: getParentId(f)
      }));

      // Filtro Rigoroso de Hierarquia para Vídeos (somente vídeos diretos da pasta selecionada)
      const strictVideos = videosArray.filter((video: PandaVideo) => {
        const rawFolderId = video.folder_id || video.folderId || null;
        const videoFolderId = !rawFolderId || rawFolderId === 'null' || rawFolderId === '' ? null : String(rawFolderId);
        if (isRoot) {
          return !videoFolderId;
        } else {
          return videoFolderId === String(folderId);
        }
      });

      strictVideos.sort((a, b) =>
        (a.title || a.name || '').localeCompare(b.title || b.name || '', 'pt-BR', { numeric: true, sensitivity: 'base' })
      );

      const videos = strictVideos.map((v: PandaVideo) => {
        const raw = v as unknown as Record<string, unknown>;
        return {
          id: v.id,
          video_id: v.video_id || v.id,
          panda_id: v.video_id || v.id,
          external_id: (raw.external_id as string) || (raw.video_external_id as string) || null,
          video_external_id: (raw.video_external_id as string) || (raw.external_id as string) || null,
          playback_id: (raw.playback_id as string) || null,
          title: v.title || v.name || 'Sem título',
          video_player: (raw.video_player as string) || null,
          video_player_url: v.video_player_url || v.embed_url || (raw.video_player as string) || null,
          length: v.length || (raw.duration as number) || 0,
          status: (raw.status as string) || null,
          created_at: (raw.created_at as string) || (raw.createdAt as string) || null,
          folder_id: v.folder_id || v.folderId || null
        };
      });

      return res.status(200).json({
        success: true,
        folders,
        videos,
        breadcrumbs,
        currentFolder,
        folderNotFound
      });
    } catch (error) {
      console.error("Erro no Explorer do Panda:", error);
      return res.status(500).json({ success: false, error: "Falha ao navegar no Panda Video." });
    }
  });

  // Rota de Webhook: /api/webhooks/ticto
  app.post('/api/webhooks/ticto', async (req, res) => {
    try {
      const payload = req.body || {};
      const incomingStatus = payload?.status;
      const incomingProductId = payload?.item?.product_id;
      const incomingToken = payload?.token;

      if (incomingStatus === 'waiting_payment' || incomingProductId === 1 || incomingProductId === '1') {
        return res.status(200).json({ received: true, message: "Teste Ticto Aprovado" });
      }

      const tictoToken = "Zbi2TLCWBPbYJU1Xz14JF7gt8LGm8LQ0tNfMzGcu0US35mR56ye4PFU44We9c5eHcYU6wDzNxNOkx13UDWsVd7FHzI1brmjRrt0i";
      if (incomingToken !== tictoToken) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const { status, customer, item } = payload;
      console.log(`Webhook de Venda Recebido - Status: ${status} | Email: ${customer?.email} | Produto ID: ${item?.product_id}`);

      if (status === 'approved' || status === 'paid' || status === 'authorized') {
        await provisionExternalPurchase(customer, String(item.product_id));
      } else if (['refunded', 'chargeback', 'canceled', 'overdue'].includes(status)) {
        await revokePurchase(customer?.email, String(item.product_id));
      } else {
        console.log(`Status '${status}' ignorado. Nenhuma ação de provisionamento necessária.`);
      }

      return res.status(200).json({ received: true });
    } catch (error) {
      console.error("Webhook Error:", error);
      return res.status(200).json({ received: true, error: "Internal Error" });
    }
  });

  // ==========================================
  // ROTA DE PAGAMENTO PAGAR.ME (RESET V5)
  // ==========================================
  app.post('/api/payments/pagarme/create', async (req, res) => {
    console.log(">>>> [VIBECODE V5] PROCESSANDO NOVO PEDIDDO <<<<");
    try {
      const { dbAdmin } = getAdminConfig();
      const body = req.body || {};
      const productId = body.productId || body.metadata?.courseId;

      const forwardedFor = req.headers['x-forwarded-for'];
      const rawClientIp = Array.isArray(forwardedFor)
        ? forwardedFor[0]
        : typeof forwardedFor === 'string'
          ? forwardedFor.split(',')[0]
          : req.socket?.remoteAddress || '';
      const rawUserAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';

      body.metadata = {
        ...(body.metadata && typeof body.metadata === 'object' ? body.metadata : {}),
        ...(rawClientIp ? { meta_client_ip: String(rawClientIp).trim().slice(0, 45) } : {}),
        ...(rawUserAgent ? { meta_user_agent: rawUserAgent.trim().slice(0, 250) } : {}),
      };

      // 1. Coleta de Coprodutores para o Split
      let coproducers: any[] = [];
      if (productId) {
        try {
          // Buscamos na coleção de coprodutores oficial do sistema
          const coproSnap = await dbAdmin.collection('coproducers')
            .where('courseId', '==', String(productId))
            .where('isActive', '==', true)
            .get();
          
          coproducers = coproSnap.docs.map(doc => {
            const data = doc.data();
            return {
              recipientId: data.pagarmeRecipientId || data.recipientId,
              percentage: Number(data.percentage) || 0
            };
          }).filter(c => c.recipientId && c.percentage > 0);
          
          console.log(`[Split] ${coproducers.length} coprodutores identificados.`);
        } catch (err) {
          console.error('Erro ao buscar coprodutores:', err);
        }
      }

      // 2. Execução via Service (onde o Payload V5 é montado com as Regras de Ouro)
      // O split será injetado em payments[0].pix.splits e payments[0].split
      const response = await createPagarmeOrder(body, coproducers);
      
      // VERIFICAÇÃO CRÍTICA: Se o pagamento falhou imediatamente (Cartão Recusado)
      if (response.status === 'failed' || response.status === 'refused') {
        return res.status(400).json({ 
          success: false, 
          message: "O pagamento foi recusado pela operadora do cartão.",
          status: response.status,
          payment: response 
        });
      }

      // 3. Resposta amigável para o Frontend (QR Code PIX)
      if (body.payment_method === 'pix' && response.status === 'pending') {
        const charge = response.charges?.[0];
        const lastTransaction = charge?.last_transaction;
        
        if (lastTransaction && lastTransaction.qr_code) {
          return res.status(200).json({ 
            success: true, 
            pix: {
              qr_code: lastTransaction.qr_code,
              qr_code_url: lastTransaction.qr_code_url,
              status: 'pending'
            },
            payment: response 
          });
        }
      }

      return res.status(200).json({ success: true, payment: response });
    } catch (error: any) {
      console.error("❌ Erro Crítico Pagarme Route:", error.response?.data || error.message);
      const friendlyMessage = formatPagarmeErrorMessage(error.response?.data) || error.message || "Erro ao processar pagamento na Pagar.me";
      return res.status(400).json({ 
        success: false, 
        message: friendlyMessage
      });
    }
  });

  // Rota de consulta de status Pagar.me para Polling do Frontend
  app.get('/api/payments/pagarme/status', async (req, res) => {
    try {
      const orderId = req.query.orderId as string;
      if (!orderId) {
        return res.status(400).json({ success: false, error: 'orderId e obrigatorio' });
      }
      const order = await getPagarmeOrderStatus(orderId);
      return res.status(200).json({ 
        success: true, 
        status: order.status, // 'paid', 'pending', 'canceled', etc.
        order 
      });
    } catch (error: any) {
      console.error("Erro ao consultar status Pagar.me:", error.message);
      return res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
  });

  // Rota para validar elegibilidade de oferta condicional
  app.post('/api/offers/validate-conditional', async (req, res) => {
    try {
      const { email, cpf, requiredProductId, requiredProductIds, exceptionList, offerId, productId } = req.body;
      const { dbAdmin } = getAdminConfig();

      if (!email || !cpf) {
        return res.status(400).json({ success: false, message: 'Dados insuficientes para validação.' });
      }

      const cleanCpf = cpf.replace(/\D/g, '');
      let isEligible = false;

      // 1. Verificar Lista de Exceção (Acesso Direto)
      if (exceptionList && Array.isArray(exceptionList)) {
        isEligible = exceptionList.some(exc => {
          const excCpf = (exc.cpf || '').replace(/\D/g, '');
          const excEmail = (exc.email || '').toLowerCase().trim();
          return excEmail === email.toLowerCase().trim() || excCpf === cleanCpf;
        });
      }

      // 2. Verificar se o usuário possui algum dos produtos requisitados
      if (!isEligible) {
        const allRequiredIds = [...(requiredProductIds || [])];
        if (requiredProductId) allRequiredIds.push(requiredProductId);

        if (allRequiredIds.length > 0) {
          // Busca matrículas ativas para este usuário
          const [snapEmail, snapCpf] = await Promise.all([
            dbAdmin.collection('enrollments')
              .where('userEmail', '==', email)
              .where('status', '==', 'active')
              .get(),
            dbAdmin.collection('enrollments')
              .where('userCpf', '==', cleanCpf)
              .where('status', '==', 'active')
              .get()
          ]);

          const userProductIds = new Set([
            ...snapEmail.docs.map(doc => doc.data().productId),
            ...snapCpf.docs.map(doc => doc.data().productId)
          ]);

          isEligible = allRequiredIds.some(id => userProductIds.has(id));
        } else {
          // Se não houver produtos requisitados e não estiver na exceção, não é elegível
          // (a menos que a oferta não tenha restrições, mas aqui estamos no contexto condicional)
          isEligible = false;
        }
      }

      if (!isEligible) {
        return res.json({ 
          success: false, 
          message: 'Você não atende aos requisitos para liberar esta oferta especial.' 
        });
      }

      // 3. Verificar se já usou ESTA oferta (uniqueness check)
      if (offerId) {
        const usedOfferQuery = await dbAdmin.collection('enrollments')
          .where('offerId', '==', offerId)
          .get();

        const hasUsedOffer = usedOfferQuery.docs.some(doc => {
          const data = doc.data();
          const docCpf = (data.userCpf || data.cpf || '').replace(/\D/g, '');
          const docEmail = (data.userEmail || data.email || '').toLowerCase().trim();
          return docEmail === email.toLowerCase().trim() || docCpf === cleanCpf;
        });

        if (hasUsedOffer) {
          return res.json({ 
            success: false, 
            message: 'Você já utilizou esta oferta especial. Cada oferta condicional só pode ser usada uma única vez.' 
          });
        }
      }

      // 4. Verificar se já possui o produto que está tentando comprar
      if (productId) {
        const [targetSnapEmail, targetSnapCpf] = await Promise.all([
          dbAdmin.collection('enrollments')
            .where('productId', '==', productId)
            .where('userEmail', '==', email)
            .where('status', '==', 'active')
            .limit(1)
            .get(),
          dbAdmin.collection('enrollments')
            .where('productId', '==', productId)
            .where('userCpf', '==', cleanCpf)
            .where('status', '==', 'active')
            .limit(1)
            .get()
        ]);

        if (!targetSnapEmail.empty || !targetSnapCpf.empty) {
          return res.json({ 
            success: false, 
            message: 'Você já possui acesso a este produto.' 
          });
        }
      }

      return res.json({ success: true, message: 'Oferta liberada!' });
    } catch (error) {
      console.error('Erro ao validar oferta condicional:', error);
      res.status(500).json({ success: false, message: 'Erro interno ao validar oferta.' });
    }
  });

  // Diagnostic route to list recipients
  app.get('/api/payments/pagarme/recipients', async (req, res) => {
    try {
      const data = await getPagarmeRecipients();
      return res.status(200).json({ success: true, recipients: data.data || data });
    } catch (error: any) {
      console.error("Erro ao listar recebedores Pagar.me:", error.message);
      return res.status(500).json({ success: false, error: error.message });
    }
  });

  const handleRecipientBalanceRoute = async (req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    try {
      const rawParam = Array.isArray(req.query.recipientId)
        ? req.query.recipientId[0]
        : req.query.recipientId;
      let recipientId = String(rawParam || '')
        .replace(/['"\s\u200B-\u200D\uFEFF]/g, '')
        .trim();

      if (!recipientId || recipientId.toLowerCase() === 'master' || recipientId.toLowerCase() === 'default') {
        const envMaster = (process.env.PAGARME_MASTER_RECIPIENT_ID || '')
          .replace(/['"\s\u200B-\u200D\uFEFF]/g, '')
          .trim();
        recipientId = (envMaster && envMaster.startsWith('re_')) ? envMaster : MASTER_RECIPIENT_ID;
      }

      if (!/^[a-zA-Z0-9_-]{4,80}$/.test(recipientId)) {
        return res.status(400).json({ success: false, error: 'ID de recebedor Pagar.me inválido.' });
      }

      // Consultando saldo real na Pagar.me
      const balance = await getPagarmeRecipientBalance(recipientId);
      return res.status(200).json({ success: true, balance });
    } catch (error: any) {
      console.error("Erro ao consultar saldo Pagar.me:", error.message);
      const statusCode = error.response?.status && error.response.status >= 400 && error.response.status < 600
        ? error.response.status
        : 500;
      return res.status(statusCode).json({
        success: false,
        error: error.response?.data?.message || 'Erro ao consultar saldo Pagar.me'
      });
    }
  };

  // Rotas de consulta de saldo Pagar.me (principal + rota direta sem index.ts para compatibilidade total)
  app.get('/api/payments/pagarme/balance', handleRecipientBalanceRoute);
  app.get('/api/payments/pagarme/recipient-balance', handleRecipientBalanceRoute);

  // Rota de consulta de saldo MASTER Pagar.me
  app.get('/api/payments/pagarme/balance/master', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    try {
      const currentMasterId = (process.env.PAGARME_MASTER_RECIPIENT_ID || MASTER_RECIPIENT_ID).trim();
      console.log(`[MASTER_BALANCE] Consultando saldo da Empresa Master. ID: ${currentMasterId}`);
      
      const balance = await getPagarmeRecipientBalance(currentMasterId);
      return res.status(200).json({ success: true, balance });
    } catch (error: any) {
      console.error("[MASTER_BALANCE] Erro ao consultar saldo MASTER Pagar.me:", error.message);
      return res.status(500).json({ success: false, error: 'Erro ao consultar saldo MASTER Pagar.me' });
    }
  });

  // Rota de solicitação de saque Pagar.me
  app.post('/api/payments/pagarme/request-payout', async (req, res) => {
    try {
      const { recipientId, amount } = req.body;
      
      if (!recipientId || !amount) {
        return res.status(400).json({ success: false, error: 'recipientId e amount são obrigatórios' });
      }

      const transfer = await requestPagarmeTransfer(recipientId, amount);
      return res.status(200).json({ success: true, transfer });
    } catch (error: any) {
      console.error("Erro ao solicitar saque Pagar.me:", error.message);
      return res.status(500).json({ success: false, error: error.message || 'Erro interno no servidor' });
    }
  });

  // Rota de Webhook Pagar.me
  app.post('/api/webhooks/pagarme', async (req, res) => {
    const signature = req.headers['x-pagarme-signature'] as string;
    console.log('✅ [Webhook Pagar.me] Recebido:', req.body.type, '| Signature:', signature ? 'Presente' : 'Ausente');
    
    try {
      // No Vercel/Serverless, DEVEMOS esperar o processamento antes de responder,
      // caso contrário o processo é congelado e o fulfillment (e-mail/banco) não termina.
      await handlePagarmeWebhook(req.body, signature);
      
      return res.status(200).json({ 
        success: true, 
        message: 'Webhook processed successfully' 
      });
    } catch (error) {
      console.error("❌ Erro no Fulfillment do Webhook Pagar.me:", error);
      // Retornamos 200 mesmo em erro para o Pagar.me não ficar tentando infinitamente
      // se for um erro lógico, mas logamos pesado para auditoria.
      return res.status(200).json({ 
        success: false, 
        error: "Fulfillment failed but webhook acknowledged" 
      });
    }
  });

  // ==================== INTEGRAÇÃO AUTENTIQUE (TURMAS PRESENCIAIS) ====================
  app.get('/api/admin/autentique/folders', async (_req, res) => {
    try {
      const result = await listAutentiqueFolders();
      return res.status(200).json({
        success: true,
        configured: result.configured,
        folders: result.folders,
        warning: result.error || null,
      });
    } catch (error: any) {
      console.error('[Autentique] Erro na rota /folders:', error);
      return res.status(500).json({
        success: false,
        error: error?.message || 'Erro interno ao listar pastas do Autentique.',
      });
    }
  });

  app.all('/api/admin/autentique/sync', async (req, res) => {
    if (req.method !== 'POST' && req.method !== 'GET') {
      return res.status(405).json({ success: false, error: 'Método não permitido' });
    }
    try {
      const action = String(req.body?.action || '').trim();

      if (req.method === 'POST' && action === 'resend') {
        const logId = String(req.body?.logId || '').trim();
        if (!logId) {
          return res.status(400).json({ success: false, error: 'ID do registro é obrigatório.' });
        }
        const outcome = await resendAutentiqueContractEmail(logId);
        return res.status(200).json({ success: true, ...outcome });
      }

      if (req.method === 'POST' && action === 'resend_failed') {
        const classId = String(req.body?.classId || '').trim();
        if (!classId) {
          return res.status(400).json({ success: false, error: 'ID da turma é obrigatório.' });
        }
        const outcome = await resendFailedClassContractEmails(classId, 20);
        return res.status(200).json({ success: true, ...outcome });
      }

      if (req.method === 'POST' && action === 'revoke') {
        const logId = String(req.body?.logId || '').trim();
        const blockFutureEmail = Boolean(req.body?.blockFutureEmail);
        const reason =
          req.body?.reason === 'CONTRACT_REMOVED_FROM_FOLDER'
            ? 'CONTRACT_REMOVED_FROM_FOLDER'
            : 'MANUAL_ADMIN';
        if (!logId) {
          return res.status(400).json({ success: false, error: 'ID do registro é obrigatório.' });
        }
        const outcome = await revokeAutentiqueContractEnrollment(logId, {
          blockFutureEmail,
          reason,
        });
        return res.status(200).json({ success: true, ...outcome });
      }

      if (!isAutentiqueConfigured()) {
        return res.status(400).json({
          success: false,
          error: 'AUTENTIQUE_API_TOKEN não está configurado nas variáveis de ambiente do servidor.',
        });
      }

      const classId = String(req.body?.classId || req.query?.classId || '').trim();
      const maxNewProvisions = Number(req.body?.maxNewProvisions) || 25;

      if (classId) {
        const singleResult = await syncClassAutentiqueFolder(classId, 'MANUAL_SYNC', maxNewProvisions);
        return res.status(200).json({ success: true, results: [singleResult] });
      }
      const results = await syncAllActiveAutentiqueClasses(
        req.method === 'GET' ? 'CRON' : 'MANUAL_SYNC',
        maxNewProvisions
      );
      return res.status(200).json({ success: true, results });
    } catch (error: any) {
      console.error('[Autentique] Erro na rota /sync:', error);
      return res.status(500).json({
        success: false,
        error: error?.message || 'Erro interno ao sincronizar pastas do Autentique.',
      });
    }
  });

  app.get('/api/admin/autentique/logs', async (req, res) => {
    try {
      const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : undefined;
      const logs = await getAutentiqueSyncLogs(classId || undefined);
      return res.status(200).json({ success: true, logs });
    } catch (error: any) {
      console.error('[Autentique] Erro na rota /logs:', error);
      return res.status(500).json({
        success: false,
        error: error?.message || 'Erro interno ao buscar histórico do Autentique.',
      });
    }
  });

  app.post('/api/webhooks/autentique', async (req, res) => {
    const signature =
      (req.headers['x-autentique-signature'] as string) ||
      (req.headers['x-webhook-signature'] as string) ||
      (req.headers['signature'] as string) ||
      '';
    const authorization = (req.headers['authorization'] as string) || '';
    try {
      const outcome = await handleAutentiqueWebhook(
        req.body,
        signature || undefined,
        authorization || undefined
      );
      return res.status(200).json({ success: true, ...outcome });
    } catch (error: any) {
      console.error('[Webhook Autentique] Erro:', error);
      return res.status(200).json({
        success: false,
        error: error?.message || 'Erro ao processar webhook Autentique',
      });
    }
  });

  // Rota de Migração Temporária para Sincronizar Dados de Afiliados (Follow-up) - VERSÃO ROBUSTA
  app.get('/api/admin/migrations/sync-commissions', async (req, res) => {
    try {
      const { dbAdmin } = getAdminConfig();
      // Buscamos todos para garantir que nada ficou para trás
      const snapshot = await dbAdmin.collection('affiliate_commissions').get();
      const docs = snapshot.docs;

      console.log(`[Migration] Iniciando varredura total em ${docs.length} documentos.`);

      let updatedCount = 0;
      let skippedCount = 0;
      let failedCount = 0;

      for (const doc of docs) {
        const docData = doc.data();
        
        // Se já tem dados válidos, podemos optar por pular para economizar processamento
        if (docData.customerEmail && docData.customerEmail !== 'N/A' && docData.customerName && docData.customerPhone && docData.customerPhone !== 'N/A') {
          skippedCount++;
          continue;
        }

        const orderId = docData.orderId;
        if (!orderId) {
          failedCount++;
          continue;
        }

        console.log(`[Migration] Sincronizando Pedido: ${orderId}...`);
        let customerInfo: any = null;

        // --- FONTE 1: Coleção local 'orders' ---
        try {
          const orderDoc = await dbAdmin.collection('orders').doc(orderId).get();
          if (orderDoc.exists) {
            const data = orderDoc.data();
            customerInfo = data?.customer || data?.payer || data;
          } else {
             const orderQuery = await dbAdmin.collection('orders').where('orderId', '==', orderId).limit(1).get();
             if (!orderQuery.empty) {
               const data = orderQuery.docs[0].data();
               customerInfo = data?.customer || data?.payer || data;
             }
          }
        } catch (e) { /* ignore */ }

        // --- FONTE 2: Pagar.me API ---
        if (!customerInfo) {
          try {
            const orderDetails = await getPagarmeOrderStatus(orderId);
            if (orderDetails && orderDetails.customer) {
              customerInfo = orderDetails.customer;
            }
          } catch (e) { /* ignore */ }
        }

        // --- FONTE 3: Coleção 'users' ---
        if (!customerInfo) {
          try {
            // Tenta buscar usuário que tenha este orderId vinculado (seja em metadata ou no email)
            const userByEmail = await dbAdmin.collection('users').where('email', '==', docData.customerEmail).limit(1).get();
            if (!userByEmail.empty) {
              customerInfo = userByEmail.docs[0].data();
            }
          } catch (e) { /* ignore */ }
        }

        if (customerInfo) {
          const name = customerInfo.name || customerInfo.userName || customerInfo.displayName || 'Cliente';
          const email = customerInfo.email || customerInfo.userEmail || 'N/A';
          
          let phone = customerInfo.phone || customerInfo.userPhone || customerInfo.whatsapp || customerInfo.contact || 'N/A';
          if (customerInfo.phones?.mobile_phone) {
            const mp = customerInfo.phones.mobile_phone;
            phone = `+${mp.country_code}${mp.area_code}${mp.number}`;
          }

          await doc.ref.update({
            customerName: name,
            customerEmail: email,
            customerPhone: phone
          });

          console.log(`[Migration] ✅ Sincronizado: Pedido ${orderId} -> Cliente ${name}`);
          updatedCount++;
        } else {
          console.warn(`[Migration] ❌ Dados nao encontrados para o pedido ${orderId}`);
          failedCount++;
        }
      }

      return res.status(200).json({ 
        success: true, 
        message: 'Migração de follow-up concluída com multi-fonte',
        total: docs.length,
        updated: updatedCount,
        skipped: skippedCount,
        failed: failedCount
      });
    } catch (error) {
      console.error("Erro na migração:", error);
      return res.status(500).json({ success: false, error: "Erro interno na migração." });
    }
  });

// Função auxiliar extractPandaId
function extractPandaId(url: string): string | null {
    try {
      if (!url) return null;
      if (!url.includes('http')) return url.split('?v=')[1] || url.split('/embed/')[1] || url.split('/video/')[1] || url;
      
      const urlObj = new URL(url);
      const v = urlObj.searchParams.get('v');
      if (v) return v;

      const pathParts = urlObj.pathname.split('/').filter(Boolean);
      // Se a URL for do tipo .../embed/ID ou .../video/ID
      if (url.includes('/embed/') || url.includes('/video/')) {
        return pathParts[pathParts.length - 1];
      }
      
      return pathParts[pathParts.length - 1] || url;
    } catch {
      return url;
    }
  }

// Error handler global
app.use((err: any, req: any, res: any, next: any) => {
  if (process.env.NODE_ENV !== 'production') {
    console.error(`>>>> [ERRO-GLOBAL] ${err.message} <<<<`);
  }
  res.status(500).json({ success: false, error: 'Erro interno no servidor' });
});

async function cleanupExistingDuplicates() {
  try {
    const { dbAdmin } = getAdminConfig();
    const snapshot = await dbAdmin.collection('coproduction_commissions').get();
    
    const seen = new Set<string>();
    let deleteCount = 0;

    for (const doc of snapshot.docs) {
      const data = doc.data();
      const key = `${data.orderId}_${data.coproducerId}`;
      
      if (seen.has(key)) {
        await doc.ref.delete();
        deleteCount++;
      } else {
        seen.add(key);
      }
    }
    if (deleteCount > 0) {
      console.log(`[CLEANUP] Removidos ${deleteCount} registros de comissão de coprodução duplicados para restabelecer integridade.`);
    } else {
      console.log(`[CLEANUP] Nenhum registro duplicado em coproduction_commissions encontrado.`);
    }
  } catch (err: any) {
    console.error('[CLEANUP ERROR] Falha ao limpar duplicatas do banco:', err.message);
  }
}

async function startServer() {
  try {
    process.stdout.write(">>>> [BOOT] SINAL DE VIDA RECEBIDO <<<<\n");
    process.stdout.write(`>>>> [BOOT] NODE_ENV: ${process.env.NODE_ENV}\n`);
    process.stdout.write(`>>>> [BOOT] Pagarme API Key presente: ${!!process.env.PAGARME_SECRET_KEY}\n`);
    process.stdout.write(`>>>> [BOOT] Frontend URL: ${process.env.FRONTEND_URL || 'NÃO DEFINIDA'}\n`);

    await setupVite(app);
    
    if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
      app.listen(PORT, '0.0.0.0', () => {
        process.stdout.write(`>>>> [SISTEMA] SERVIDOR RODANDO NA PORTA ${PORT} <<<<\n`);
        console.log(`Server running on http://localhost:${PORT}`);
        
        // Inicializar listeners de segundo plano após o servidor estar pronto
        try {
          initOrderNotificationListener();
          initStudyReminderCron();
          initAutentiqueSyncCron();
          // cleanupExistingDuplicates(); // Comentado por ser potencialmente lento no boot
        } catch (bgError) {
          console.error("Erro ao inicializar tarefas de segundo plano:", bgError);
        }
      });
    } else if (process.env.VERCEL) {
        process.stdout.write(">>>> [SISTEMA] SERVIDOR RODANDO EM MODO VERCEL (SERVERLESS) <<<<\n");
    }
  } catch (error) {
    const errorMsg = `>>>> [FATAL-ERROR] FALHA CRÍTICA NA INICIALIZAÇÃO: ${error instanceof Error ? error.stack : String(error)} <<<<\n`;
    process.stderr.write(errorMsg);
    // Não terminamos o processo para permitir que a Vercel/Ambiente tente reportar o erro
  }
}

// Start the server if we're not being imported as a module (simple check)
if (!process.env.VERCEL) {
  startServer().then(() => {
    /* 
    setTimeout(async () => {
      console.log('Fetching backfill endpoint...');
      try {
        const fetch = (await import('node-fetch')).default;
        const res = await fetch('http://localhost:3000/api/admin/backfill-sales');
        const text = await res.text();
        console.log('BACKFILL RESULT:', text);
      } catch (e) {
        console.error('BACKFILL ERROR:', e);
      }
    }, 5000);
    */
  });
}

export default app;
