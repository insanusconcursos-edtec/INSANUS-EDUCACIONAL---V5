import { getAdminConfig } from './firebaseAdmin.js';
import { sendWelcomeEmail, sendAccessNotificationEmail, sendPresentialEventTicketEmail } from './emailService.js';
import crypto from 'crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { PresentialEvent } from '../../../types/presentialEvent.js';

interface CustomerData {
  email: string;
  name: string;
  document_number?: string;
  cpf?: string;
  phone?: string | { ddi?: string; ddd?: string; number?: string };
  phone_number?: string;
  cellphone?: string;
  full_phone?: string;
  contact?: {
    phone?: string;
    phone_number?: string;
    cellphone?: string;
  };
}

interface UserAccess {
  id: string;
  type: string;
  targetId: string;
  externalId: string;
  title: string;
  days: number;
  diaInicio: Timestamp | FieldValue;
  diaFim: Timestamp | FieldValue;
  startDate?: Timestamp | FieldValue;
  endDate?: Timestamp | FieldValue;
  isActive: boolean;
  resources?: {
    plans?: string[];
    onlineCourses?: string[];
    presentialClasses?: string[];
    simulated?: string[];
    liveEvents?: string[];
  };
  orderIndex?: number;
  revokedAt?: Date;
  sourceProductId?: string; // ID do documento de acesso do Produto que gerou estes sub-recursos
  nexusProjetosIds?: number[];
  nexusTargetResources?: {
    plans?: string[];
    onlineCourses?: string[];
    presentialClasses?: string[];
  };
}

interface Resources {
  plans?: string[];
  onlineCourses?: string[];
  presentialClasses?: string[];
  simulated?: string[];
  liveEvents?: string[];
}

interface NexusAccessGrantRecord {
  id: string;
  resourceType: 'course' | 'plan' | 'presential_class' | 'product';
  resourceId: string;
  resourceTitle: string;
  origin: 'upsell_purchase' | 'admin_courtesy' | 'free_pass';
  isLifetime: boolean;
  days: number | null;
  grantedAt: Timestamp;
  expiresAt: Timestamp | null;
  isActive: boolean;
  productId?: string | null;
  offerId?: string | null;
  sourceProductAccessId?: string | null;
  nexusProjetosIds?: number[];
  nexusTargetResources?: {
    plans?: string[];
    onlineCourses?: string[];
    presentialClasses?: string[];
  };
  revokedAt?: Timestamp | Date | null;
}

export const provisionPurchase = async (customerData: CustomerData, targetId: string, origin: 'ticto' | 'mp' | 'pagarme' = 'pagarme', metadata: any = {}) => {
  const { dbAdmin, authAdmin } = getAdminConfig();
  try {
    const safeTargetId = String(targetId);
    const cpf = customerData.document_number || customerData.cpf || '';
    
    const getPhone = (data: CustomerData) => {
      const p = data.phone || data.phone_number || data.cellphone || data.full_phone || 
                (data.contact && (data.contact.phone || data.contact.phone_number || data.contact.cellphone));
      if (!p) return '';
      if (typeof p === 'object') {
        return `${p.ddi || ''}${p.ddd || ''}${p.number || ''}`.replace(/\D/g, '');
      }
      return String(p).replace(/\D/g, '');
    };
    const phone = getPhone(customerData);

    console.log(`Iniciando provisionamento (${origin}) para: ${customerData.email}`);

    let accessDays = 365;
    let productName = 'Conteúdo Digital';
    let linkedResources: Resources = {
      plans: [],
      onlineCourses: [],
      presentialClasses: [],
      simulated: [],
      liveEvents: []
    };
    let productType: string = 'DIGITAL';
    let productDocId = '';
    let productNexusProjetosIds: number[] = [];
    let productNexusTargetResources: {
      plans?: string[];
      onlineCourses?: string[];
      presentialClasses?: string[];
    } | null = null;

    if (origin === 'ticto' || origin === 'mp' || origin === 'pagarme') {
      console.log(`[PROVISIONING] 🔍 Buscando produto para ID: ${safeTargetId}`);
      
      // 1. Tentar na coleção unificada 'products' (por externalId)
      const productsSnapshot = await dbAdmin.collection('products')
        .where('externalId', '==', safeTargetId)
        .limit(1)
        .get();
      
      const parseAccessDays = (productData: any, matchingOffer?: any) => {
        if (matchingOffer) {
          if (matchingOffer.accessType === 'indeterminate' || matchingOffer.accessDays === null) {
            return -1;
          }
          if (matchingOffer.accessDays !== undefined && matchingOffer.accessDays !== null) {
            return Number(matchingOffer.accessDays);
          }
        }
        const defaultOffer = (productData.offers || []).find((o: any) => o.isDefault) || (productData.offers || [])[0];
        if (defaultOffer) {
          if (defaultOffer.accessType === 'indeterminate' || defaultOffer.accessDays === null) {
            return -1;
          }
          if (defaultOffer.accessDays !== undefined && defaultOffer.accessDays !== null) {
            return Number(defaultOffer.accessDays);
          }
        }
        return Number(productData.accessDays || productData.validity || 365);
      };

      const extractNexusAddonMeta = (data: any) => {
        const rawIds = Array.isArray(data?.nexus_projetos_ids) ? data.nexus_projetos_ids : [];
        productNexusProjetosIds = Array.from(
          new Set(
            rawIds
              .map((id: unknown) => Number(id))
              .filter((id: number) => Number.isInteger(id) && id > 0)
          )
        );
        if (data?.nexusTargetResources && typeof data.nexusTargetResources === 'object') {
          productNexusTargetResources = {
            plans: Array.isArray(data.nexusTargetResources.plans) ? data.nexusTargetResources.plans : [],
            onlineCourses: Array.isArray(data.nexusTargetResources.onlineCourses) ? data.nexusTargetResources.onlineCourses : [],
            presentialClasses: Array.isArray(data.nexusTargetResources.presentialClasses) ? data.nexusTargetResources.presentialClasses : [],
          };
        } else {
          productNexusTargetResources = null;
        }
      };

      const findOfferFromMetadata = (data: any) => {
        if (!metadata?.offerId || !Array.isArray(data?.offers)) return undefined;
        return data.offers.find((o: any) => String(o.id) === String(metadata.offerId));
      };

      const setProductData = (data: any, id: string, matchingOffer?: any) => {
        const resolvedOffer = matchingOffer || findOfferFromMetadata(data);
        productDocId = id;
        productName = resolvedOffer?.name || data.name;
        accessDays = parseAccessDays(data, resolvedOffer);
        linkedResources = data.linkedResources || linkedResources;
        productType = data.type || 'DIGITAL';
        extractNexusAddonMeta(data);
      };

      if (!productsSnapshot.empty) {
        const productDoc = productsSnapshot.docs[0];
        setProductData(productDoc.data(), productDoc.id);
        console.log(`[PROVISIONING] ✅ Produto encontrado em 'products': ${productName}`);
      } else {
        // 2. Tentar na coleção 'ticto_products' (Principal) - Por ID de Documento
        const tictoProductSnap = await dbAdmin.collection('ticto_products').doc(safeTargetId).get();
        if (tictoProductSnap.exists) {
          const productData = tictoProductSnap.data();
          const matchedOffer = findOfferFromMetadata(productData);
          productDocId = tictoProductSnap.id;
          productName = productData?.name || productData?.title || 'Produto';
          accessDays = parseAccessDays(productData, matchedOffer);
          productType = productData?.type || 'DIGITAL';
          extractNexusAddonMeta(productData);
          
          if (productData?.linkedResources) {
            linkedResources = productData.linkedResources;
          } else if (productType !== 'ADDON_NEXUS') {
            linkedResources.onlineCourses.push(safeTargetId);
          }
          console.log(`[PROVISIONING] ✅ Produto encontrado em 'ticto_products': ${productName}`);
        } else {
          // 2.1 Tentar buscar se o safeTargetId é um 'offerId' dentro de algum documento de 'ticto_products'
          const offerSearchSnap = await dbAdmin.collection('ticto_products').get();
          let foundByOffer = false;
          
          for (const doc of offerSearchSnap.docs) {
            const data = doc.data();
            const offers = data.offers || [];
            const matchingOffer = offers.find((o: any) => String(o.id) === safeTargetId);
            
            if (matchingOffer) {
              productDocId = doc.id;
              productName = matchingOffer.name || matchingOffer.title || data.name || 'Produto via Oferta';
              accessDays = parseAccessDays(data, matchingOffer);
              productType = data.type || 'DIGITAL';
              extractNexusAddonMeta(data);
              linkedResources = data.linkedResources || (productType === 'ADDON_NEXUS' ? linkedResources : { onlineCourses: [doc.id] });
              foundByOffer = true;
              console.log(`[PROVISIONING] ✅ Produto encontrado via Oferta (${safeTargetId}) em 'ticto_products': ${productName}`);
              break;
            }
          }

          if (!foundByOffer) {
            // 3. Fallback para coleções diretas (online_courses)
            const courseSnap = await dbAdmin.collection('online_courses').doc(safeTargetId).get();
            if (courseSnap.exists) {
              const courseData = courseSnap.data();
              productName = courseData?.title || 'Curso Online';
              linkedResources.onlineCourses.push(safeTargetId);
              console.log(`[PROVISIONING] ✅ Curso encontrado em 'online_courses': ${productName}`);
            } else {
              // 4. Fallback final: Tentar ID direto na coleção products
              const directProductSnap = await dbAdmin.collection('products').doc(safeTargetId).get();
              if (directProductSnap.exists) {
                const productData = directProductSnap.data();
                setProductData(productData, directProductSnap.id);
                console.log(`[PROVISIONING] ✅ Produto encontrado via ID em 'products': ${productName}`);
              } else {
                console.warn(`[PROVISIONING] ⚠️ AVISO: Alvo ${safeTargetId} não localizado em NENHUMA coleção. Access array ficará vazio.`);
              }
            }
          }
        }
      }
    }

    // --- LÓGICA ESPECIAL PARA EVENTO PRESENCIAL ---
    if (productType === 'EVENTO_PRESENCIAL') {
      console.log(`[PROVISIONING] 🎟️ Tratando Produto de Evento Presencial: ${productName}`);
      
      const eventIds = (linkedResources as any).presentialEvents || [];
      if (eventIds.length > 0) {
        for (const eventId of eventIds) {
          const eventSnap = await dbAdmin.collection('presential_events').doc(eventId).get();
          if (eventSnap.exists) {
            const event = { id: eventSnap.id, ...eventSnap.data() } as PresentialEvent;
            
            // 1. Registrar o aluno no evento
            await dbAdmin.collection('presential_event_registrations').add({
              eventId: eventId,
              userName: customerData.name,
              userEmail: customerData.email,
              userCpf: cpf,
              userPhone: phone,
              type: 'PAYING',
              registeredAt: FieldValue.serverTimestamp()
            });
            console.log(`[PROVISIONING] ✅ Aluno registrado no Evento Presencial: ${eventId}`);

            // 2. Enviar e-mail de ticket
            await sendPresentialEventTicketEmail(customerData.name, customerData.email, cpf, productName, event);
            console.log(`[PROVISIONING] ✅ E-mail de Ticket enviado para: ${customerData.email}`);
          }
        }
      }

      // Se for APENAS evento presencial, podemos parar por aqui?
      // O usuário disse: "não é necessário criar usuário de acesso"
      // Mas para manter o histórico de compras unificado, talvez seja melhor criar o usuário anyway?
      // "não é necessário criar usuário" -> I'll skip the user creation part if it's strictly a presential event product.
      // However, the system might expect a user for other things. 
      // Let's follow the user's wish: skip welcome email and access email if it's an event.
      // I'll return early if it's ONLY an event.
      
      // Check if it has OTHER resources
      const hasOtherResources = 
        (linkedResources.plans?.length || 0) > 0 || 
        (linkedResources.onlineCourses?.length || 0) > 0 ||
        (linkedResources.simulated?.length || 0) > 0 ||
        (linkedResources.presentialClasses?.length || 0) > 0 ||
        (linkedResources.liveEvents?.length || 0) > 0;

      if (!hasOtherResources) {
        // Registrar a venda em 'enrollments' para histórico
        await dbAdmin.collection('enrollments').add({
          userEmail: customerData.email,
          userName: customerData.name,
          productId: productDocId || safeTargetId,
          productName: productName,
          productType: 'EVENTO_PRESENCIAL',
          origin: origin,
          createdAt: FieldValue.serverTimestamp(),
          status: 'completed'
        });
        
        return { success: true, message: 'Presential event registration completed.' };
      }
    }
    // --- FIM DA LÓGICA ESPECIAL ---

    // Calcular data de expiração
    const expirationDate = new Date();
    if (accessDays === -1 || accessDays === null || accessDays === undefined) {
      expirationDate.setFullYear(expirationDate.getFullYear() + 100); // 100 years for indeterminate / lifetime
    } else {
      expirationDate.setDate(expirationDate.getDate() + accessDays);
    }

    // Preparar array de acessos
    const accessesToGrant: UserAccess[] = [];
    let productAccessId = '';

    // Se for um produto (combo), adiciona o cabeçalho do produto
    if (productDocId) {
      productAccessId = crypto.randomUUID();
      accessesToGrant.push({
        id: productAccessId,
        type: 'product',
        targetId: productDocId,
        externalId: origin === 'ticto' ? safeTargetId : '',
        title: productName,
        days: accessDays,
        diaInicio: Timestamp.now(),
        diaFim: Timestamp.fromDate(expirationDate),
        isActive: true,
        resources: linkedResources
      });
    }

    // Se for um Adicional Assistente Nexus (ADDON_NEXUS), concede registro explícito de desbloqueio
    // e registra em users/{uid}.nexusAccesses com data de expiração 100% independente da turma
    const nexusAccessesToGrant: NexusAccessGrantRecord[] = [];
    if (productType === 'ADDON_NEXUS') {
      const addonTargetId = productDocId || safeTargetId;
      const isLifetimeAddon = accessDays === -1 || accessDays === null || accessDays === undefined;
      const addonDays = isLifetimeAddon ? null : Math.max(1, Math.floor(Number(accessDays)));
      const nowTimestamp = Timestamp.now();
      const addonExpiresAt = isLifetimeAddon ? null : Timestamp.fromDate(expirationDate);
      const offerIdStr = metadata?.offerId ? String(metadata.offerId) : null;

      accessesToGrant.push({
        id: crypto.randomUUID(),
        type: 'addon_nexus',
        targetId: addonTargetId,
        externalId: origin === 'ticto' ? safeTargetId : '',
        title: productName,
        days: accessDays,
        diaInicio: nowTimestamp,
        diaFim: Timestamp.fromDate(expirationDate),
        startDate: nowTimestamp,
        endDate: Timestamp.fromDate(expirationDate),
        isActive: true,
        sourceProductId: productAccessId || undefined,
        nexusProjetosIds: productNexusProjetosIds,
        ...(productNexusTargetResources ? { nexusTargetResources: productNexusTargetResources } : {})
      });

      // Resolver recursos desbloqueados pelo ADDON_NEXUS (tanto vinculados no produto quanto via nexusUpsellProductId no recurso)
      const resolvedTargets = new Map<string, {
        resourceType: 'course' | 'plan' | 'presential_class';
        resourceId: string;
        resourceTitle: string;
        nexusProjetosIds: number[];
      }>();

      const mergeProjectIds = (existing: number[], incoming: unknown): number[] => {
        const extra = Array.isArray(incoming)
          ? incoming.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0)
          : [];
        return Array.from(new Set([...existing, ...extra]));
      };

      const addTarget = (
        resourceType: 'course' | 'plan' | 'presential_class',
        resourceId: string,
        resourceTitle: string,
        extraProjIds?: unknown
      ) => {
        if (!resourceId) return;
        const key = `${resourceType}:${resourceId}`;
        const prev = resolvedTargets.get(key);
        const mergedProjects = mergeProjectIds(
          prev ? prev.nexusProjetosIds : [...productNexusProjetosIds],
          extraProjIds
        );
        resolvedTargets.set(key, {
          resourceType,
          resourceId,
          resourceTitle: resourceTitle || prev?.resourceTitle || productName,
          nexusProjetosIds: mergedProjects
        });
      };

      // A) Recursos explicitamente listados no produto ADDON_NEXUS
      const directTargetSources: Array<{
        ids: string[];
        resourceType: 'course' | 'plan' | 'presential_class';
        collectionName: string;
        fallbackTitle: string;
      }> = [
        {
          ids: productNexusTargetResources?.onlineCourses || [],
          resourceType: 'course',
          collectionName: 'online_courses',
          fallbackTitle: 'Curso Online'
        },
        {
          ids: productNexusTargetResources?.plans || [],
          resourceType: 'plan',
          collectionName: 'plans',
          fallbackTitle: 'Plano de Estudos'
        },
        {
          ids: productNexusTargetResources?.presentialClasses || [],
          resourceType: 'presential_class',
          collectionName: 'classes',
          fallbackTitle: 'Turma Presencial'
        }
      ];

      for (const source of directTargetSources) {
        for (const resId of source.ids) {
          let title = source.fallbackTitle;
          let resProjIds: unknown = [];
          try {
            const snap = await dbAdmin.collection(source.collectionName).doc(resId).get();
            if (snap.exists) {
              const d = snap.data();
              title = d?.title || d?.name || title;
              resProjIds = d?.nexus_projetos_ids || [];
            }
          } catch (err) {
            console.error(`[PROVISIONING] Erro ao consultar ${source.collectionName}/${resId} para ADDON_NEXUS:`, err);
          }
          addTarget(source.resourceType, resId, title, resProjIds);
        }
      }

      // B) Recursos que apontam para este produto via nexusUpsellProductId
      const reverseLookupCollections: Array<{
        collectionName: string;
        resourceType: 'course' | 'plan' | 'presential_class';
        fallbackTitle: string;
      }> = [
        { collectionName: 'online_courses', resourceType: 'course', fallbackTitle: 'Curso Online' },
        { collectionName: 'plans', resourceType: 'plan', fallbackTitle: 'Plano de Estudos' },
        { collectionName: 'classes', resourceType: 'presential_class', fallbackTitle: 'Turma Presencial' }
      ];

      for (const col of reverseLookupCollections) {
        try {
          const linkedSnap = await dbAdmin
            .collection(col.collectionName)
            .where('nexusUpsellProductId', '==', addonTargetId)
            .get();

          linkedSnap.docs.forEach((d) => {
            const data = d.data();
            addTarget(
              col.resourceType,
              d.id,
              data?.title || data?.name || col.fallbackTitle,
              data?.nexus_projetos_ids
            );
          });
        } catch (err) {
          console.error(`[PROVISIONING] Erro no reverse lookup de ${col.collectionName} para ADDON_NEXUS:`, err);
        }
      }

      if (resolvedTargets.size > 0) {
        resolvedTargets.forEach((target) => {
          nexusAccessesToGrant.push({
            id: crypto.randomUUID(),
            resourceType: target.resourceType,
            resourceId: target.resourceId,
            resourceTitle: target.resourceTitle,
            origin: 'upsell_purchase',
            isLifetime: isLifetimeAddon,
            days: addonDays,
            grantedAt: nowTimestamp,
            expiresAt: addonExpiresAt,
            isActive: true,
            productId: addonTargetId,
            offerId: offerIdStr,
            sourceProductAccessId: productAccessId || null,
            nexusProjetosIds: target.nexusProjetosIds,
            revokedAt: null
          });
        });
      } else {
        // Fallback garantido quando o produto ADDON_NEXUS libera projetos diretos sem recurso específico vinculado
        nexusAccessesToGrant.push({
          id: crypto.randomUUID(),
          resourceType: 'product',
          resourceId: addonTargetId,
          resourceTitle: productName,
          origin: 'upsell_purchase',
          isLifetime: isLifetimeAddon,
          days: addonDays,
          grantedAt: nowTimestamp,
          expiresAt: addonExpiresAt,
          isActive: true,
          productId: addonTargetId,
          offerId: offerIdStr,
          sourceProductAccessId: productAccessId || null,
          nexusProjetosIds: productNexusProjetosIds,
          ...(productNexusTargetResources ? { nexusTargetResources: productNexusTargetResources } : {}),
          revokedAt: null
        });
      }

      console.log(
        `[PROVISIONING] ✅ Adicional Assistente Nexus preparado para liberação: ${productName} ` +
        `(prazo: ${isLifetimeAddon ? 'vitalício' : `${addonDays}d`}, registros nexusAccesses: ${nexusAccessesToGrant.length})`
      );
    }

    // ACHATAMENTO (Flattening)
    const resourcesArray: { id: string; type: string }[] = [];
    if (linkedResources.plans) linkedResources.plans.forEach((id: string) => resourcesArray.push({ id, type: 'plan' }));
    if (linkedResources.onlineCourses) linkedResources.onlineCourses.forEach((id: string) => resourcesArray.push({ id, type: 'course' }));
    if (linkedResources.simulated) linkedResources.simulated.forEach((id: string) => resourcesArray.push({ id, type: 'simulated_class' }));
    if (linkedResources.presentialClasses) linkedResources.presentialClasses.forEach((id: string) => resourcesArray.push({ id, type: 'presential_class' }));
    if (linkedResources.liveEvents) linkedResources.liveEvents.forEach((id: string) => resourcesArray.push({ id, type: 'live_event' }));

    for (let index = 0; index < resourcesArray.length; index++) {
      const res = resourcesArray[index];
      let realName = 'Acesso Liberado';
      let collectionName = '';
      
      switch(res.type) {
        case 'course': collectionName = 'online_courses'; break;
        case 'plan': collectionName = 'plans'; break;
        case 'simulated_class': collectionName = 'simulatedClasses'; break;
        case 'presential_class': collectionName = 'classes'; break;
        case 'live_event': collectionName = 'live_events'; break;
      }

      if (collectionName) {
        try {
          const docSnap = await dbAdmin.collection(collectionName).doc(res.id).get();
          if (docSnap.exists) {
            const data = docSnap.data();
            realName = data?.title || data?.name || realName;
          }
        } catch (err) {
          console.error(`Erro ao buscar nome do recurso:`, err);
        }
      }

      accessesToGrant.push({
        id: crypto.randomUUID(),
        targetId: res.id,
        type: res.type,
        title: realName,
        days: accessDays,
        isActive: true,
        externalId: origin === 'ticto' ? safeTargetId : '',
        diaInicio: Timestamp.now(),
        diaFim: Timestamp.fromDate(expirationDate),
        startDate: Timestamp.now(),
        endDate: Timestamp.fromDate(expirationDate),
        orderIndex: index,
        sourceProductId: productAccessId // Vincula ao produto pai se existir
      });
    }

    // Lógica de usuário (Novo vs Existente) - REAPROVEITADA
    let userRecord;
    let isNewUser = false;

    try {
      userRecord = await authAdmin.getUserByEmail(customerData.email);
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err.code === 'auth/user-not-found') isNewUser = true;
      else throw error;
    }

    if (isNewUser) {
      // Gerar senha temporária alfanumérica de 8 caracteres
      const charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      let generatedPassword = '';
      for (let i = 0; i < 8; i++) {
        generatedPassword += charset.charAt(Math.floor(Math.random() * charset.length));
      }

      userRecord = await authAdmin.createUser({
        email: customerData.email,
        password: generatedPassword,
        displayName: customerData.name,
      });

      console.log(`[PROVISIONING] ✅ Conta criada com sucesso para: ${customerData.email}`);

      const productsToGrant = accessesToGrant.filter(a => a.type === 'product');
      const regularAccessToGrant = accessesToGrant.filter(a => a.type !== 'product');

      const newUserDoc: Record<string, any> = {
        uid: userRecord.uid,
        name: customerData.name,
        email: customerData.email,
        cpf: cpf,
        contact: phone,
        role: 'student',
        status: 'active',
        createdAt: FieldValue.serverTimestamp(),
        access: regularAccessToGrant,
        products: productsToGrant
      };

      if (nexusAccessesToGrant.length > 0) {
        newUserDoc.nexusAccesses = nexusAccessesToGrant;
      }

      await dbAdmin.collection('users').doc(userRecord.uid).set(newUserDoc);
      await sendWelcomeEmail(customerData.name, customerData.email, generatedPassword, productName);
      console.log(`[PROVISIONING] ✅ E-mail de Boas-vindas enviado para: ${customerData.email}`);
    } else {
      const userRef = dbAdmin.collection('users').doc(userRecord.uid);
      const userDoc = await userRef.get();
      const userData = userDoc.data() || {};
      
      const productsToGrant = accessesToGrant.filter(a => a.type === 'product');
      const regularAccessToGrant = accessesToGrant.filter(a => a.type !== 'product');
      
      const updateData: Record<string, any> = { 
        status: 'active'
      };

      if (regularAccessToGrant.length > 0) {
        updateData.access = FieldValue.arrayUnion(...regularAccessToGrant);
      }
      
      if (productsToGrant.length > 0) {
        updateData.products = FieldValue.arrayUnion(...productsToGrant);
      }

      if (nexusAccessesToGrant.length > 0) {
        updateData.nexusAccesses = FieldValue.arrayUnion(...nexusAccessesToGrant);
      }
      
      if (!userData.cpf && cpf) updateData.cpf = cpf;
      if (!userData.contact && phone) updateData.contact = phone;

      await userRef.update(updateData);
      console.log(`[PROVISIONING] ✅ Acesso atualizado para aluno antigo: ${customerData.email}`);
      await sendAccessNotificationEmail(userData.name || customerData.name, customerData.email, productName);
      console.log(`[PROVISIONING] ✅ E-mail de Nova Compra enviado para: ${customerData.email}`);
    }

    // 4. CRIAR REGISTRO NA COLEÇÃO 'enrollments' (HISTÓRICO DE LIBERAÇÃO)
    try {
      const enrollmentData = {
        userId: userRecord.uid,
        userName: customerData.name,
        userEmail: customerData.email,
        productId: productDocId || safeTargetId,
        productName: productName,
        origin: origin,
        startDate: Timestamp.now(),
        endDate: Timestamp.fromDate(expirationDate),
        status: 'active',
        createdAt: FieldValue.serverTimestamp(),
        accessDetails: accessesToGrant, // Cópia dos acessos específicos liberados
        offerId: metadata?.offerId || null
      };

      await dbAdmin.collection('enrollments').add(enrollmentData);
      console.log(`[PROVISIONING] ✅ Registro criado na coleção 'enrollments' para ${customerData.email}`);

      // Também criar na coleção 'user_courses' para compatibilidade direta se for um curso
      const courseAccesses = accessesToGrant.filter(a => a.type === 'course');
      for (const courseAcc of courseAccesses) {
        await dbAdmin.collection('user_courses').add({
          userId: userRecord.uid,
          userEmail: customerData.email,
          courseId: courseAcc.targetId,
          courseName: courseAcc.title,
          startDate: courseAcc.diaInicio,
          endDate: courseAcc.diaFim,
          isActive: true,
          enrolledAt: FieldValue.serverTimestamp()
        });
      }
      if (courseAccesses.length > 0) {
        console.log(`[PROVISIONING] ✅ Registros criados na coleção 'user_courses' (${courseAccesses.length})`);
      }
    } catch (enrollErr) {
      console.error('[PROVISIONING] ⚠️ Erro ao criar registros extras (enrollments/user_courses):', enrollErr);
    }

    return { success: true };
  } catch (error) {
    console.error('Erro no provisionamento geral:', error);
    throw error;
  }
};

export const provisionExternalPurchase = async (customerData: CustomerData, externalProductId: string) => {
  return provisionPurchase(customerData, externalProductId, 'ticto');
};

export const revokePurchase = async (email: string, externalProductId: string) => {
  const { dbAdmin, authAdmin } = getAdminConfig();
  try {
    const safeProductId = String(externalProductId);
    // 1. Busca o documento do produto na coleção products para saber quais recursos ele liberava
    const productsSnapshot = await dbAdmin.collection('products')
      .where('externalId', '==', safeProductId)
      .limit(1)
      .get();

    if (productsSnapshot.empty) {
      console.log(`[REVOGAÇÃO] Produto com externalId ${safeProductId} não encontrado.`);
    }

    // 2. Busca o utilizador na coleção users através do e-mail
    let userRecord;
    try {
      userRecord = await authAdmin.getUserByEmail(email);
    } catch (error: unknown) {
      const authError = error as { code: string };
      if (authError.code === 'auth/user-not-found') {
        console.log(`[REVOGAÇÃO] Usuário com e-mail ${email} não encontrado no Auth.`);
        return { success: false, message: 'Usuário não encontrado.' };
      }
      throw error;
    }

    const userRef = dbAdmin.collection('users').doc(userRecord.uid);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      console.log(`[REVOGAÇÃO] Documento do usuário ${email} não encontrado no Firestore.`);
      return { success: false, message: 'Documento do usuário não encontrado.' };
    }

    const userData = userDoc.data() || {};
    const currentAccess = (userData.access || []) as UserAccess[];
    const currentProducts = (userData.products || []) as UserAccess[];
    const currentNexusAccesses = (userData.nexusAccesses || []) as NexusAccessGrantRecord[];

    // 3. Percorre o array access, products e nexusAccesses do utilizador.
    let hasAccessChanges = false;
    let hasProductsChanges = false;
    let hasNexusChanges = false;

    // Identificar os IDs dos registros de acesso do produto principal (em access e products)
    const matchingProductAccessItems = [...currentAccess, ...currentProducts].filter(
      acc =>
        acc.type === 'product' &&
        (acc.externalId === safeProductId || acc.targetId === safeProductId)
    );
    const productAccessIds = matchingProductAccessItems.map(p => p.id);

    const updatedAccess = currentAccess.map((acc: UserAccess) => {
      const isDirectMatch =
        acc.externalId === safeProductId ||
        (acc.type === 'addon_nexus' && acc.targetId === safeProductId);
      const isChildMatch = Boolean(acc.sourceProductId && productAccessIds.includes(acc.sourceProductId));

      if ((isDirectMatch || isChildMatch) && acc.isActive !== false) {
        hasAccessChanges = true;
        return { ...acc, isActive: false, revokedAt: new Date() };
      }
      return acc;
    });

    const updatedProducts = currentProducts.map((acc: UserAccess) => {
      const isMatch = acc.externalId === safeProductId || acc.targetId === safeProductId;
      if (isMatch && acc.isActive !== false) {
        hasProductsChanges = true;
        return { ...acc, isActive: false, revokedAt: new Date() };
      }
      return acc;
    });

    // Revogar apenas acessos Nexus originados de compra upsell deste produto (preservando cortesias manuais)
    const updatedNexusAccesses = currentNexusAccesses.map((grant: NexusAccessGrantRecord) => {
      if (grant.origin !== 'upsell_purchase') return grant;
      const isProductMatch = grant.productId === safeProductId || grant.resourceId === safeProductId;
      const isSourceMatch = Boolean(
        grant.sourceProductAccessId && productAccessIds.includes(grant.sourceProductAccessId)
      );

      if ((isProductMatch || isSourceMatch) && grant.isActive !== false) {
        hasNexusChanges = true;
        return { ...grant, isActive: false, revokedAt: Timestamp.now() };
      }
      return grant;
    });

    if (hasAccessChanges || hasProductsChanges || hasNexusChanges) {
      const updatePayload: Record<string, any> = {};
      if (hasAccessChanges) updatePayload.access = updatedAccess;
      if (hasProductsChanges) updatePayload.products = updatedProducts;
      if (hasNexusChanges) updatePayload.nexusAccesses = updatedNexusAccesses;

      await userRef.update(updatePayload);
      console.log(`[REVOGAÇÃO] Acessos revogados para o usuário ${email} referente ao produto ${safeProductId}`);
    } else {
      console.log(`[REVOGAÇÃO] Nenhum acesso ativo encontrado para revogar do usuário ${email} referente ao produto ${safeProductId}`);
    }

    return { success: true, message: 'Revogação concluída com sucesso.' };

  } catch (error) {
    console.error('Erro na revogação:', error);
    throw error;
  }
};
