
import { db, storage } from './firebase';
import { sanitizeData, deepCloneSafe, toPlainObject } from './firestoreUtils';
import { 
  collection, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  getDocs, 
  getDoc,
  query, 
  orderBy, 
  where,
  limit,
  writeBatch,
  increment,
  setDoc,
  serverTimestamp,
  getCountFromServer,
  deleteField,
  arrayUnion,
  arrayRemove
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject, getBlob } from 'firebase/storage';
import { OnlineCourse, CourseFormData, CourseSection, CourseModule, CourseModuleGroup, CourseSubModule, CourseLesson, CourseContent, CourseStructureModule, CourseStructureFolder } from '../types/course';
import { CourseEditalStructure } from '../types/courseEdital';
import { extractPandaIdFromEmbedUrl } from '../utils/pandaUtils';

const COLLECTION_NAME = 'online_courses';
const SECTIONS_COLLECTION = 'course_sections';
const MODULES_COLLECTION = 'course_modules';
const MODULE_GROUPS_COLLECTION = 'course_module_groups';
const SUBMODULES_COLLECTION = 'course_submodules';
const GROUPS_COLLECTION = 'course_groups';
const LESSONS_COLLECTION = 'course_lessons';
const CONTENTS_COLLECTION = 'course_contents';
const EDITAL_COLLECTION = 'course_edital'; 

// Limite seguro para armazenamento inline no Firestore (máximo rígido do Firestore é 1.048.576 bytes / 1 MiB)
const MAX_INLINE_INTERACTIVE_MAP_BYTES = 700_000;

const getUtf8ByteSize = (text: string): number => {
  try {
    return new TextEncoder().encode(text).length;
  } catch {
    return new Blob([text]).size;
  }
};

const normalizeInteractiveMapString = (rawMap: unknown): string | null => {
  if (!rawMap) return null;
  if (typeof rawMap === 'object') {
    return JSON.stringify(rawMap);
  }
  if (typeof rawMap === 'string') {
    const trimmed = rawMap.trim();
    if (!trimmed) return null;
    try {
      // Minifica o JSON para remover espaços/indentação desnecessários
      return JSON.stringify(JSON.parse(trimmed));
    } catch {
      return trimmed;
    }
  }
  return null;
};

export const courseService = {
  // --- AUXILIARES ---
  
  cloneStorageFile: async (url?: string): Promise<string | undefined> => {
    if (!url || !url.includes('firebasestorage.googleapis.com')) return url;
    try {
      console.log(`[STORAGE_SAFE] Tentando clonar arquivo de storage: ${url}`);
      let blob: Blob;
      try {
        const sourceRef = ref(storage, url);
        blob = await getBlob(sourceRef);
      } catch (sdkError) {
        console.warn("[STORAGE_SAFE] Falha ao clonar via SDK, tentando fetch...", sdkError);
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        blob = await response.blob();
      }

      // Determinar pasta de destino com base no tipo
      let folder = 'course_pdfs';
      if (url.includes('/course_covers/')) folder = 'course_covers';
      else if (url.includes('/course_banners/')) folder = 'course_banners';

      // Extrair nome original se possível
      let originalName = 'file';
      try {
        const decodedUrl = decodeURIComponent(url);
        const urlParts = decodedUrl.split('/');
        const lastPart = urlParts[urlParts.length - 1].split('?')[0];
        if (lastPart.includes('_')) {
          originalName = lastPart.substring(lastPart.indexOf('_') + 1);
        } else {
          originalName = lastPart;
        }
      } catch (e) {
        console.warn("[STORAGE_SAFE] Não foi possível decodificar o nome original do arquivo:", e);
      }

      const targetPath = `${folder}/dup_${Date.now()}_${originalName}`;
      const targetRef = ref(storage, targetPath);
      
      const snapshot = await uploadBytes(targetRef, blob);
      const newUrl = await getDownloadURL(snapshot.ref);
      console.log(`[STORAGE_SAFE] Arquivo clonado com sucesso para: ${newUrl}`);
      return newUrl;
    } catch (error) {
      console.error("[STORAGE_SAFE] Falha ao duplicar o arquivo físico no storage, mantendo link original como fallback:", error);
      return url;
    }
  },
  
  safeDeleteStorageFile: async (url?: string) => {
    if (!url || !url.includes('firebasestorage.googleapis.com')) return;
    try {
      const fileRef = ref(storage, url);
      await deleteObject(fileRef);
      console.log("[STORAGE_SAFE] Arquivo físico deletado do Storage com sucesso:", url);
    } catch (error: any) {
      if (error.code === 'storage/object-not-found') return;
      console.warn("Erro ao deletar arquivo do storage:", error);
    }
  },

  // --- GRUPOS ---

  createGroup: async (data: Omit<CourseGroup, 'id'>) => {
    try {
      const q = query(
        collection(db, GROUPS_COLLECTION), 
        where('moduleId', '==', data.moduleId),
        orderBy('order', 'desc')
      );
      const snapshot = await getDocs(q);
      const lastOrder = snapshot.docs.length > 0 ? snapshot.docs[0].data().order : 0;

      const docRef = await addDoc(collection(db, GROUPS_COLLECTION), {
        ...data,
        order: lastOrder + 1
      });
      return docRef.id;
    } catch (error) {
      console.error("Erro ao criar grupo:", error);
      throw error;
    }
  },

  getGroup: async (id: string): Promise<CourseGroup | null> => {
    try {
      const docRef = doc(db, GROUPS_COLLECTION, id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() } as CourseGroup;
      return null;
    } catch (error) {
      console.error("Erro ao buscar grupo:", error);
      return null;
    }
  },

  getGroups: async (moduleId: string): Promise<CourseGroup[]> => {
    try {
      const q = query(
        collection(db, GROUPS_COLLECTION),
        where('moduleId', '==', moduleId),
        orderBy('order', 'asc')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as CourseGroup));
    } catch (error) {
      console.error("Erro ao buscar grupos:", error);
      throw error;
    }
  },

  updateGroup: async (id: string, data: Partial<CourseGroup>) => {
    await updateDoc(doc(db, GROUPS_COLLECTION, id), data);
  },

  deleteGroup: async (id: string) => {
    await deleteDoc(doc(db, GROUPS_COLLECTION, id));
  },

  reorderGroups: async (groups: CourseGroup[]) => {
    try {
      const batch = writeBatch(db);
      groups.forEach((group, index) => {
        const docRef = doc(db, GROUPS_COLLECTION, group.id);
        batch.update(docRef, { order: index + 1 });
      });
      await batch.commit();
    } catch (error) {
      console.error("Erro ao reordenar grupos:", error);
      throw error;
    }
  },

  // Helper para upload de Banner
  uploadBanner: async (file: File): Promise<string> => {
    try {
      const storageRef = ref(storage, `course_banners/${Date.now()}_${file.name}`);
      const snapshot = await uploadBytes(storageRef, file);
      return await getDownloadURL(snapshot.ref);
    } catch (error) {
      console.error("Erro upload banner:", error);
      throw error;
    }
  },

  // Criar novo curso
  createCourse: async (data: CourseFormData, bannerDesktopFile?: File, bannerMobileFile?: File): Promise<string> => {
    try {
      const finalData: Partial<OnlineCourse> = { ...data };

      if (bannerDesktopFile) {
        finalData.bannerUrlDesktop = await courseService.uploadBanner(bannerDesktopFile);
      }
      if (bannerMobileFile) {
        finalData.bannerUrlMobile = await courseService.uploadBanner(bannerMobileFile);
      }

      const docRef = await addDoc(collection(db, COLLECTION_NAME), sanitizeData({
        ...finalData,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        active: true
      }));
      return docRef.id;
    } catch (error) {
      console.error("Erro ao criar curso:", error);
      throw error;
    }
  },

  // Listar cursos
  getCourses: async (): Promise<OnlineCourse[]> => {
    try {
      const q = query(collection(db, COLLECTION_NAME), orderBy('createdAt', 'desc'));
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as OnlineCourse));
    } catch (error) {
      console.error("Erro ao buscar cursos:", error);
      throw error;
    }
  },

  // Buscar curso por ID
  getCourse: async (id: string): Promise<OnlineCourse | null> => {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() } as OnlineCourse;
      return null;
    } catch (error) {
      console.error("Erro ao buscar curso:", error);
      return null;
    }
  },

  // Atualizar curso
  updateCourse: async (id: string, data: Partial<CourseFormData>, bannerDesktopFile?: File, bannerMobileFile?: File) => {
    try {
      const finalData: Partial<OnlineCourse> = { ...data };

      if (bannerDesktopFile) {
        finalData.bannerUrlDesktop = await courseService.uploadBanner(bannerDesktopFile);
      }
      if (bannerMobileFile) {
        finalData.bannerUrlMobile = await courseService.uploadBanner(bannerMobileFile);
      }

      const docRef = doc(db, COLLECTION_NAME, id);
      await updateDoc(docRef, sanitizeData({
        ...finalData,
        updatedAt: new Date().toISOString()
      }));
    } catch (error) {
      console.error("Erro ao atualizar curso:", error);
      throw error;
    }
  },

  // Excluir curso
  deleteCourse: async (id: string) => {
    try {
      // 1. Deletar módulos do curso
      const modulesQuery = query(collection(db, MODULES_COLLECTION), where('courseId', '==', id));
      const modulesSnap = await getDocs(modulesQuery);
      const deleteModulesPromises = modulesSnap.docs.map(d => courseService.deleteModule(d.id));
      await Promise.all(deleteModulesPromises);

      // 1.1 Deletar blocos/grupos de módulos do curso
      const groupsQuery = query(collection(db, MODULE_GROUPS_COLLECTION), where('courseId', '==', id));
      const groupsSnap = await getDocs(groupsQuery);
      const deleteGroupsPromises = groupsSnap.docs.map(async (d) => {
        const groupData = d.data() as CourseModuleGroup;
        if (groupData.coverUrl) await courseService.safeDeleteStorageFile(groupData.coverUrl);
        await deleteDoc(d.ref);
      });
      await Promise.all(deleteGroupsPromises);

      // 1.2 Deletar sessões do curso
      const sectionsQuery = query(collection(db, SECTIONS_COLLECTION), where('courseId', '==', id));
      const sectionsSnap = await getDocs(sectionsQuery);
      const deleteSectionsPromises = sectionsSnap.docs.map(d => deleteDoc(d.ref));
      await Promise.all(deleteSectionsPromises);

      // 2. Deletar ativos do curso (capas, banners)
      const courseSnap = await getDoc(doc(db, COLLECTION_NAME, id));
      if (courseSnap.exists()) {
        const course = courseSnap.data() as OnlineCourse;
        if (course.coverUrl) await courseService.safeDeleteStorageFile(course.coverUrl);
        if (course.bannerUrlDesktop) await courseService.safeDeleteStorageFile(course.bannerUrlDesktop);
        if (course.bannerUrlTablet) await courseService.safeDeleteStorageFile(course.bannerUrlTablet);
        if (course.bannerUrlMobile) await courseService.safeDeleteStorageFile(course.bannerUrlMobile);
        if (course.welcomeVideoUrl) await courseService.safeDeleteStorageFile(course.welcomeVideoUrl);
      }

      await deleteDoc(doc(db, COLLECTION_NAME, id));
    } catch (error) {
      console.error("Erro ao excluir curso:", error);
      throw error;
    }
  },

  // Duplicar curso (Deep Copy)
  duplicateCourse: async (originalCourse: OnlineCourse) => {
    try {
      console.log(`[DUPLICATE] Iniciando duplicação do curso: ${originalCourse.title}`);
      const operations: { ref: any, data: object }[] = [];

      // 1. Criar novo curso (Metadata) com clonagem fidedigna de mídias para isolamento absoluto no Storage
      const [clonedCover, clonedBannerD, clonedBannerT, clonedBannerM, clonedWelcomeV] = await Promise.all([
        courseService.cloneStorageFile(originalCourse.coverUrl),
        courseService.cloneStorageFile(originalCourse.bannerUrlDesktop),
        courseService.cloneStorageFile(originalCourse.bannerUrlTablet),
        courseService.cloneStorageFile(originalCourse.bannerUrlMobile),
        courseService.cloneStorageFile(originalCourse.welcomeVideoUrl)
      ]);

      const newCourseRef = doc(collection(db, COLLECTION_NAME));
      const newCourseData: any = {
        ...originalCourse,
        title: `${originalCourse.title} - Cópia`,
        coverUrl: clonedCover || '',
        bannerUrlDesktop: clonedBannerD || '',
        bannerUrlTablet: clonedBannerT || '',
        bannerUrlMobile: clonedBannerM || '',
        welcomeVideoUrl: clonedWelcomeV || '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        active: true,
        // Sanitização de acessos (Zerar base de alunos)
        allowedUsers: [],
        enrolledStudents: [],
        studentsCount: 0
      };
      delete newCourseData.id;
      operations.push({ ref: newCourseRef, data: newCourseData });

      // Mapeamentos para manter integridade referencial
      const sectionMapping: Record<string, string> = {};
      const moduleGroupMapping: Record<string, string> = {};
      const moduleMapping: Record<string, string> = {};
      const subModuleMapping: Record<string, string> = {};
      const lessonMapping: Record<string, string> = {};

      // 1.0 Sessões do Curso
      const sections = await courseService.getCourseSections(originalCourse.id);
      sections.forEach(sec => {
        const newSecRef = doc(collection(db, SECTIONS_COLLECTION));
        sectionMapping[sec.id] = newSecRef.id;
        const newSecData = {
          ...sec,
          courseId: newCourseRef.id,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        delete (newSecData as any).id;
        operations.push({ ref: newSecRef, data: newSecData });
      });

      // 1.1 Grupos/Blocos de Módulos
      const moduleGroups = await courseService.getModuleGroups(originalCourse.id);
      await Promise.all(moduleGroups.map(async (group) => {
        const newGroupRef = doc(collection(db, MODULE_GROUPS_COLLECTION));
        moduleGroupMapping[group.id] = newGroupRef.id;

        const clonedCover = await courseService.cloneStorageFile(group.coverUrl);
        const newGroupData: any = {
          ...group,
          courseId: newCourseRef.id,
          sectionId: group.sectionId ? (sectionMapping[group.sectionId] || null) : null,
          coverUrl: clonedCover || '',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        delete newGroupData.id;
        operations.push({ ref: newGroupRef, data: newGroupData });
      }));

      // 2. Módulos
      const modules = await courseService.getModules(originalCourse.id);
      console.log(`[DUPLICATE] ${modules.length} módulos encontrados.`);

      // Processamento em paralelo de módulos
      await Promise.all(modules.map(async (mod) => {
        const newModRef = doc(collection(db, MODULES_COLLECTION));
        moduleMapping[mod.id] = newModRef.id;
        
        const [clonedModCover, clonedModBanner] = await Promise.all([
          courseService.cloneStorageFile(mod.coverUrl),
          courseService.cloneStorageFile((mod as any).bannerUrl)
        ]);

        const newModData: any = {
          ...mod,
          courseId: newCourseRef.id,
          sectionId: mod.sectionId ? (sectionMapping[mod.sectionId] || null) : null,
          groupId: mod.groupId ? (moduleGroupMapping[mod.groupId] || null) : null,
          coverUrl: clonedModCover || '',
          bannerUrl: clonedModBanner || ''
        };
        delete newModData.id;
        operations.push({ ref: newModRef, data: newModData });

        // 3. Submódulos (Pastas) e Aulas em paralelo
        const [subModules, lessons] = await Promise.all([
          courseService.getSubModules(mod.id),
          courseService.getLessons(mod.id)
        ]);

        // Processar Submódulos
        subModules.forEach(sub => {
          const newSubRef = doc(collection(db, SUBMODULES_COLLECTION));
          subModuleMapping[sub.id] = newSubRef.id;
          
          const newSubData: any = {
            ...sub,
            moduleId: newModRef.id
          };
          delete newSubData.id;
          operations.push({ ref: newSubRef, data: newSubData });
        });

        // Processar Aulas e seus conteúdos
        await Promise.all(lessons.map(async (lesson) => {
          const newLessonRef = doc(collection(db, LESSONS_COLLECTION));
          lessonMapping[lesson.id] = newLessonRef.id;
          
          const clonedLessonCover = await courseService.cloneStorageFile(lesson.coverUrl);

          const newLessonData: any = {
            ...lesson,
            moduleId: newModRef.id,
            coverUrl: clonedLessonCover || '',
            // O subModuleId será atualizado depois se necessário, ou aqui se já tivermos o mapeamento
            // Como estamos processando subModules de forma síncrona acima, o mapeamento já existe
            subModuleId: lesson.subModuleId ? subModuleMapping[lesson.subModuleId] : null
          };
          delete newLessonData.id;
          operations.push({ ref: newLessonRef, data: newLessonData });

          // 5. Conteúdos da Aula
          const contents = await courseService.getContents(lesson.id);
          await Promise.all(contents.map(async (content) => {
            const newContentRef = doc(collection(db, CONTENTS_COLLECTION));
            
            let clonedFileUrl = content.fileUrl;
            if (content.type === 'pdf' && content.fileUrl) {
              clonedFileUrl = await courseService.cloneStorageFile(content.fileUrl);
            }
            let clonedCommentedKeyUrl = content.commentedAnswerKeyUrl;
            if (content.commentedAnswerKeyUrl) {
              clonedCommentedKeyUrl = await courseService.cloneStorageFile(content.commentedAnswerKeyUrl);
            }
            let clonedInteractiveMapUrl = content.interactiveMapUrl;
            if (content.type === 'interactive_map' && content.interactiveMapUrl) {
              clonedInteractiveMapUrl = await courseService.cloneStorageFile(content.interactiveMapUrl);
            }

            const newContentData: any = {
              ...content,
              fileUrl: clonedFileUrl || null,
              commentedAnswerKeyUrl: clonedCommentedKeyUrl || null,
              lessonId: newLessonRef.id
            };
            if (content.type === 'interactive_map') {
              newContentData.interactiveMapUrl = clonedInteractiveMapUrl || null;
              await courseService.prepareInteractiveMapPayload(newContentData, newLessonRef.id);
            }
            delete newContentData.id;
            operations.push({ ref: newContentRef, data: newContentData });
          }));
        }));
      }));

        // 6. Edital Verticalizado
        const edital = await courseService.getCourseEdital(originalCourse.id);
        if (edital) {
            console.log(`[DUPLICATE] Edital encontrado, processando...`);
            const newEditalRef = doc(db, EDITAL_COLLECTION, newCourseRef.id);
            
            // Clonagem profunda do edital
            const newEditalData: CourseEditalStructure = deepCloneSafe(edital);
            newEditalData.courseId = newCourseRef.id;
            newEditalData.updatedAt = serverTimestamp();

            newEditalData.disciplines.forEach(discipline => {
                // 1. Novos IDs para Disciplinas
                discipline.id = crypto.randomUUID();

                // 2. Mapeamento de Grupos
                const groupMapping: Record<string, string> = {};
                if (discipline.topicGroups) {
                    discipline.topicGroups.forEach(group => {
                        const oldGroupId = group.id;
                        group.id = crypto.randomUUID();
                        groupMapping[oldGroupId] = group.id;
                    });
                }

                // 3. Função recursiva para tópicos e sub-referências
                const updateTopicsRecursive = (topics: any[]) => {
                    topics.forEach(topic => {
                        // Novo ID de Tópico (FUNDAMENTAL para isolar progresso)
                        topic.id = crypto.randomUUID();
                        
                        // Remapear Grupo
                        if (topic.groupId && groupMapping[topic.groupId]) {
                            topic.groupId = groupMapping[topic.groupId];
                        }

                        // Remapear Aulas Vinculadas (Usando lessonMapping já criado)
                        if (topic.linkedLessons) {
                            topic.linkedLessons = topic.linkedLessons.map((ll: any) => ({
                                ...ll,
                                id: lessonMapping[ll.id] || ll.id,
                                moduleId: moduleMapping[ll.moduleId] || ll.moduleId
                            }));
                        }

                        // Recursão para sub-tópicos
                        if (topic.subtopics && topic.subtopics.length > 0) {
                            updateTopicsRecursive(topic.subtopics);
                        }
                    });
                };

                updateTopicsRecursive(discipline.topics);
            });

            operations.push({ ref: newEditalRef, data: newEditalData });
        }

      console.log(`[DUPLICATE] Total de operações preparadas: ${operations.length}. Iniciando gravação em lotes.`);

      // 7. Execução em Lotes (Chunked Batches)
      const MAX_BATCH_SIZE = 400;
      let batch = writeBatch(db);
      let operationCounter = 0;
      const commitPromises: Promise<void>[] = [];

      const addOperationToBatch = () => {
        operationCounter++;
        if (operationCounter === MAX_BATCH_SIZE) {
          commitPromises.push(batch.commit());
          batch = writeBatch(db);
          operationCounter = 0;
        }
      };

      for (const op of operations) {
        batch.set(op.ref, sanitizeData(op.data));
        addOperationToBatch();
      }

      if (operationCounter > 0) {
        commitPromises.push(batch.commit());
      }

      await Promise.all(commitPromises);
      console.log(`[DUPLICATE] Duplicação concluída com sucesso! Novo ID: ${newCourseRef.id}`);

      return newCourseRef.id;
    } catch (error) {
      console.error("Erro ao duplicar curso:", error);
      throw error;
    }
  },

  // Copiar Módulo (Disciplina) com Integridade Total de Imagens e Estrutura
  copyModule: async (sourceModuleId: string, targetCourseId: string) => {
    try {
      console.log(`[COPY_MODULE] Iniciando cópia fidedigna do módulo: ${sourceModuleId}`);
      
      const sourceModuleDoc = await getDoc(doc(db, MODULES_COLLECTION, sourceModuleId));
      if (!sourceModuleDoc.exists()) throw new Error("Módulo de origem não encontrado");
      const sourceData = toPlainObject(sourceModuleDoc.data());

      // 1. Determinar próxima ordem
      const qModules = query(
        collection(db, MODULES_COLLECTION), 
        where('courseId', '==', targetCourseId),
        orderBy('order', 'desc'),
        limit(1)
      );
      const snapshotModules = await getDocs(qModules);
      const lastOrder = snapshotModules.docs.length > 0 ? snapshotModules.docs[0].data().order : 0;

      // 2. Criar novo módulo (Cópia profunda e isolada)
      const newModuleRef = doc(collection(db, MODULES_COLLECTION));
      const newModuleData: any = {
        ...sourceData,
        courseId: targetCourseId,
        order: lastOrder + 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      
      // Clonagem fidedigna de imagens (Capa e Banner) para evitar problemas de exclusão compartilhada (Orphaned Files)
      if (sourceData.coverUrl) {
        newModuleData.coverUrl = await courseService.cloneStorageFile(sourceData.coverUrl);
      }
      if (sourceData.bannerUrl) {
        newModuleData.bannerUrl = await courseService.cloneStorageFile(sourceData.bannerUrl);
      }
      
      // Removemos o ID para não salvar o ID antigo dentro dos campos do novo documento
      delete newModuleData.id;
      
      const groupMap: Record<string, string> = {};
      const subMap: Record<string, string> = {};
      const operations: { ref: any, data: any }[] = [{ ref: newModuleRef, data: newModuleData }];

      // 3. Coleta de Estrutura vinculada
      const [groupsSnap, subsSnap, lessonsSnap] = await Promise.all([
        getDocs(query(collection(db, GROUPS_COLLECTION), where('moduleId', '==', sourceModuleId))),
        getDocs(query(collection(db, SUBMODULES_COLLECTION), where('moduleId', '==', sourceModuleId))),
        getDocs(query(collection(db, LESSONS_COLLECTION), where('moduleId', '==', sourceModuleId)))
      ]);

      // 4. Mapear Grupos
      groupsSnap.docs.forEach(d => {
        const newRef = doc(collection(db, GROUPS_COLLECTION));
        groupMap[d.id] = newRef.id;
        const data = toPlainObject(d.data());
        const newData = { ...data, moduleId: newModuleRef.id };
        delete (newData as any).id;
        operations.push({ ref: newRef, data: newData });
      });

      // 5. Mapear Submódulos (Pastas) com Hierarquia
      // Ordenamos para garantir que os pais sejam criados/mapeados antes dos filhos
      const sortedSubs = subsSnap.docs
        .map(d => ({ id: d.id, data: toPlainObject(d.data()) }))
        .sort((a, b) => {
            if (!a.data.parentId && b.data.parentId) return -1;
            if (a.data.parentId && !b.data.parentId) return 1;
            return 0;
        });

      sortedSubs.forEach(item => {
        const newRef = doc(collection(db, SUBMODULES_COLLECTION));
        subMap[item.id] = newRef.id;
        
        const newData = {
          ...item.data,
          moduleId: newModuleRef.id,
          groupId: item.data.groupId ? (groupMap[item.data.groupId] || null) : null,
          parentId: item.data.parentId ? (subMap[item.data.parentId] || null) : null
        };
        delete (newData as any).id;
        operations.push({ ref: newRef, data: newData });
      });

      // 6. Mapear Aulas (Com filtro rigoroso contra aulas fantasmas)
      for (const lessonDoc of lessonsSnap.docs) {
        const lessonData = toPlainObject(lessonDoc.data());
        const oldGroupId = lessonData.groupId;
        const oldSubId = lessonData.subModuleId;

        // FILTRO ANTI-FANTASMA: Se a aula original tinha um pai (grupo ou pasta), 
        // mas esse pai não pertence a este módulo ou não foi encontrado, nós NÃO copiamos a aula.
        if (oldGroupId && !groupMap[oldGroupId]) continue;
        if (oldSubId && !subMap[oldSubId]) continue;

        const newLessonRef = doc(collection(db, LESSONS_COLLECTION));
        const newLessonData: any = {
          ...lessonData,
          moduleId: newModuleRef.id,
          groupId: oldGroupId ? groupMap[oldGroupId] : null,
          subModuleId: oldSubId ? subMap[oldSubId] : null
        };

        // Preservação explícita da capa da aula (clonagem para segurança)
        if (lessonData.coverUrl) {
          newLessonData.coverUrl = await courseService.cloneStorageFile(lessonData.coverUrl);
        }
        delete newLessonData.id;

        operations.push({ ref: newLessonRef, data: newLessonData });

        // Conteúdos vinculados
        const contents = await courseService.getContents(lessonDoc.id);
        for (const content of contents) {
          const contentRef = doc(collection(db, CONTENTS_COLLECTION));
          
          let clonedFileUrl = content.fileUrl;
          if (content.type === 'pdf' && content.fileUrl) {
            clonedFileUrl = await courseService.cloneStorageFile(content.fileUrl);
          }
          let clonedCommentedKeyUrl = content.commentedAnswerKeyUrl;
          if (content.commentedAnswerKeyUrl) {
            clonedCommentedKeyUrl = await courseService.cloneStorageFile(content.commentedAnswerKeyUrl);
          }
          let clonedInteractiveMapUrl = content.interactiveMapUrl;
          if (content.type === 'interactive_map' && content.interactiveMapUrl) {
            clonedInteractiveMapUrl = await courseService.cloneStorageFile(content.interactiveMapUrl);
          }

          const newContentData: any = { 
            ...toPlainObject(content), 
            fileUrl: clonedFileUrl || null,
            commentedAnswerKeyUrl: clonedCommentedKeyUrl || null,
            lessonId: newLessonRef.id 
          };
          if (content.type === 'interactive_map') {
            newContentData.interactiveMapUrl = clonedInteractiveMapUrl || null;
            await courseService.prepareInteractiveMapPayload(newContentData, newLessonRef.id);
          }
          delete newContentData.id;
          operations.push({ ref: contentRef, data: newContentData });
        }
      }

      // 7. Persistência Atômica por Lotes
      const BATCH_LIMIT = 450;
      for (let i = 0; i < operations.length; i += BATCH_LIMIT) {
        const batch = writeBatch(db);
        const chunk = operations.slice(i, i + BATCH_LIMIT);
        chunk.forEach(op => batch.set(op.ref, op.data));
        await batch.commit();
      }

      return newModuleRef.id;
    } catch (error) {
      console.error("[COPY_MODULE_ERROR]", error);
      throw error;
    }
  },

  // Copiar Pasta (Submódulo) para outra disciplina
  copySubModule: async (sourceSubModuleId: string, targetModuleId: string) => {
    try {
      console.log(`[COPY_SUBMODULE] Iniciando cópia da pasta: ${sourceSubModuleId} para módulo: ${targetModuleId}`);
      
      // 1. Obter dados da pasta de origem
      const sourceSubDoc = await getDoc(doc(db, SUBMODULES_COLLECTION, sourceSubModuleId));
      if (!sourceSubDoc.exists()) throw new Error("Pasta de origem não encontrada");
      const sourceData = toPlainObject(sourceSubDoc.data());
      const sourceModuleId = sourceData.moduleId;

      // 2. Determinar próxima ordem na disciplina de destino (na raiz, fora de grupos)
      const qSubs = query(
        collection(db, SUBMODULES_COLLECTION), 
        where('moduleId', '==', targetModuleId),
        where('groupId', '==', null),
        where('parentId', '==', null),
        orderBy('order', 'desc'),
        limit(1)
      );
      const snapshotSubs = await getDocs(qSubs);
      const lastOrder = snapshotSubs.docs.length > 0 ? snapshotSubs.docs[0].data().order : 0;

      // 3. Mapeamentos de IDs
      const subMap: Record<string, string> = {};
      const operations: { ref: any, data: any }[] = [];

      // 4. Coleta recursiva de toda a estrutura (Sub-pastas e Aulas)
      const allSubsSnap = await getDocs(query(collection(db, SUBMODULES_COLLECTION), where('moduleId', '==', sourceModuleId)));
      const allLessonsSnap = await getDocs(query(collection(db, LESSONS_COLLECTION), where('moduleId', '==', sourceModuleId)));

      const getDescendantSubs = (parentId: string, allSubs: any[]): any[] => {
        const direct = allSubs.filter(s => s.parentId === parentId);
        let children: any[] = [...direct];
        direct.forEach(d => {
          children = [...children, ...getDescendantSubs(d.id, allSubs)];
        });
        return children;
      };

      const sourceSubsList = allSubsSnap.docs.map(d => ({ id: d.id, ...toPlainObject(d.data()) }));
      const descendantSubs = getDescendantSubs(sourceSubModuleId, sourceSubsList);
      const targetSubsToCopy = [{ id: sourceSubModuleId, ...sourceData }, ...descendantSubs];

      // 5. Pre-gerar IDs para Submódulos e Criar Operações
      // Ordenamos para garantir pais antes de filhos
      const sortedSubs = [...targetSubsToCopy].sort((a, b) => {
          if (a.id === sourceSubModuleId) return -1;
          if (b.id === sourceSubModuleId) return 1;
          return 0;
      });

      sortedSubs.forEach(sub => {
        const newRef = doc(collection(db, SUBMODULES_COLLECTION));
        subMap[sub.id] = newRef.id;
        
        const isRoot = sub.id === sourceSubModuleId;
        const newData = {
          ...sub,
          moduleId: targetModuleId,
          order: isRoot ? lastOrder + 1 : sub.order,
          groupId: null, // Força raiz se for a pasta principal copiada
          parentId: sub.parentId ? (subMap[sub.parentId] || null) : null
        };
        delete (newData as any).id;
        operations.push({ ref: newRef, data: newData });
      });

      // 6. Filtrar e Mapear Aulas vinculadas a estas pastas
      const subIdsSet = new Set(targetSubsToCopy.map(s => s.id));
      const lessonsToCopy = allLessonsSnap.docs
        .map(d => ({ id: d.id, ...toPlainObject(d.data()) }))
        .filter(l => l.subModuleId && subIdsSet.has(l.subModuleId));

      for (const lesson of lessonsToCopy) {
        const newLessonRef = doc(collection(db, LESSONS_COLLECTION));
        const newLessonData: any = {
          ...lesson,
          moduleId: targetModuleId,
          groupId: null, 
          subModuleId: subMap[lesson.subModuleId]
        };
        
        // Preservação explícita da capa (clonagem para segurança)
        if (lesson.coverUrl) {
          newLessonData.coverUrl = await courseService.cloneStorageFile(lesson.coverUrl);
        }
        delete newLessonData.id;
        
        operations.push({ ref: newLessonRef, data: newLessonData });

        // Conteúdos vinculados
        const contents = await courseService.getContents(lesson.id);
        for (const content of contents) {
          const contentRef = doc(collection(db, CONTENTS_COLLECTION));
          
          let clonedFileUrl = content.fileUrl;
          if (content.type === 'pdf' && content.fileUrl) {
            clonedFileUrl = await courseService.cloneStorageFile(content.fileUrl);
          }
          let clonedCommentedKeyUrl = content.commentedAnswerKeyUrl;
          if (content.commentedAnswerKeyUrl) {
            clonedCommentedKeyUrl = await courseService.cloneStorageFile(content.commentedAnswerKeyUrl);
          }
          let clonedInteractiveMapUrl = content.interactiveMapUrl;
          if (content.type === 'interactive_map' && content.interactiveMapUrl) {
            clonedInteractiveMapUrl = await courseService.cloneStorageFile(content.interactiveMapUrl);
          }

          const newContentData: any = { 
            ...toPlainObject(content), 
            fileUrl: clonedFileUrl || null,
            commentedAnswerKeyUrl: clonedCommentedKeyUrl || null,
            lessonId: newLessonRef.id 
          };
          if (content.type === 'interactive_map') {
            newContentData.interactiveMapUrl = clonedInteractiveMapUrl || null;
            await courseService.prepareInteractiveMapPayload(newContentData, newLessonRef.id);
          }
          delete newContentData.id;
          operations.push({ ref: contentRef, data: newContentData });
        }
      }

      // 7. Persistência em Lote
      const BATCH_LIMIT = 450;
      for (let i = 0; i < operations.length; i += BATCH_LIMIT) {
        const batch = writeBatch(db);
        const chunk = operations.slice(i, i + BATCH_LIMIT);
        chunk.forEach(op => batch.set(op.ref, op.data));
        await batch.commit();
      }

      return subMap[sourceSubModuleId];
    } catch (error) {
      console.error("[COPY_SUBMODULE_ERROR]", error);
      throw error;
    }
  },

  // Upload de Capa
  uploadCover: async (file: File): Promise<string> => {
    try {
      const storageRef = ref(storage, `course_covers/${Date.now()}_${file.name}`);
      const snapshot = await uploadBytes(storageRef, file);
      const downloadURL = await getDownloadURL(snapshot.ref);
      return downloadURL;
    } catch (error) {
      console.error("Erro ao fazer upload da capa:", error);
      throw error;
    }
  },

  // --- SESSÕES / LINHAS TEMÁTICAS ---

  createCourseSection: async (data: Omit<CourseSection, 'id'>): Promise<string> => {
    try {
      const q = query(
        collection(db, SECTIONS_COLLECTION),
        where('courseId', '==', data.courseId)
      );
      const snapshot = await getDocs(q);
      const existingOrders = snapshot.docs.map(d => Number(d.data().order) || 0);
      const lastOrder = existingOrders.length > 0 ? Math.max(...existingOrders) : 0;

      const docRef = await addDoc(collection(db, SECTIONS_COLLECTION), sanitizeData({
        ...data,
        order: lastOrder + 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }));
      return docRef.id;
    } catch (error) {
      console.error("Erro ao criar sessão do curso:", error);
      throw error;
    }
  },

  getCourseSections: async (courseId: string): Promise<CourseSection[]> => {
    try {
      const q = query(
        collection(db, SECTIONS_COLLECTION),
        where('courseId', '==', courseId)
      );
      const snapshot = await getDocs(q);
      const list = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as CourseSection));
      return list.sort((a, b) => (a.order || 0) - (b.order || 0));
    } catch (error) {
      console.error("Erro ao buscar sessões do curso:", error);
      throw error;
    }
  },

  updateCourseSection: async (id: string, data: Partial<CourseSection>) => {
    try {
      const docRef = doc(db, SECTIONS_COLLECTION, id);
      await updateDoc(docRef, sanitizeData({
        ...data,
        updatedAt: new Date().toISOString()
      }));
    } catch (error) {
      console.error("Erro ao atualizar sessão do curso:", error);
      throw error;
    }
  },

  deleteCourseSection: async (sectionId: string) => {
    try {
      // 1. Desvincular módulos desta sessão (voltam para a sessão padrão/raiz)
      const modulesQuery = query(collection(db, MODULES_COLLECTION), where('sectionId', '==', sectionId));
      const modulesSnap = await getDocs(modulesQuery);
      const unlinkModules = modulesSnap.docs.map(d => updateDoc(d.ref, { sectionId: null }));
      await Promise.all(unlinkModules);

      // 2. Desvincular blocos desta sessão (voltam para a sessão padrão/raiz)
      const groupsQuery = query(collection(db, MODULE_GROUPS_COLLECTION), where('sectionId', '==', sectionId));
      const groupsSnap = await getDocs(groupsQuery);
      const unlinkGroups = groupsSnap.docs.map(d => updateDoc(d.ref, { sectionId: null }));
      await Promise.all(unlinkGroups);

      // 3. Deletar documento da sessão
      await deleteDoc(doc(db, SECTIONS_COLLECTION, sectionId));
    } catch (error) {
      console.error("Erro ao excluir sessão do curso:", error);
      throw error;
    }
  },

  reorderCourseSections: async (sections: CourseSection[]) => {
    try {
      const batch = writeBatch(db);
      sections.forEach((sec, index) => {
        const docRef = doc(db, SECTIONS_COLLECTION, sec.id);
        batch.update(docRef, { order: index + 1 });
      });
      await batch.commit();
    } catch (error) {
      console.error("Erro ao reordenar sessões:", error);
      throw error;
    }
  },

  reorderUnifiedItems: async (items: { id: string; isGroup: boolean }[]) => {
    try {
      const batch = writeBatch(db);
      items.forEach((item, index) => {
        const coll = item.isGroup ? MODULE_GROUPS_COLLECTION : MODULES_COLLECTION;
        const docRef = doc(db, coll, item.id);
        batch.update(docRef, { order: index + 1 });
      });
      await batch.commit();
    } catch (error) {
      console.error("Erro ao reordenar itens da sessão:", error);
      throw error;
    }
  },

  // --- GRUPOS / BLOCOS DE MÓDULOS (Estilo Netflix) ---

  createModuleGroup: async (data: Omit<CourseModuleGroup, 'id'>): Promise<string> => {
    try {
      // Query apenas por courseId para NÃO exigir índice composto no Firestore
      const q = query(
        collection(db, MODULE_GROUPS_COLLECTION),
        where('courseId', '==', data.courseId)
      );
      const snapshot = await getDocs(q);
      const existingOrders = snapshot.docs.map(d => Number(d.data().order) || 0);
      const lastOrder = existingOrders.length > 0 ? Math.max(...existingOrders) : 0;

      const docRef = await addDoc(collection(db, MODULE_GROUPS_COLLECTION), sanitizeData({
        ...data,
        order: lastOrder + 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }));
      return docRef.id;
    } catch (error) {
      console.error("Erro ao criar bloco de módulos:", error);
      throw error;
    }
  },

  getModuleGroups: async (courseId: string): Promise<CourseModuleGroup[]> => {
    try {
      // Query apenas por courseId e ordenação em memória para NÃO exigir índice composto no Firestore
      const q = query(
        collection(db, MODULE_GROUPS_COLLECTION),
        where('courseId', '==', courseId)
      );
      const snapshot = await getDocs(q);
      const list = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as CourseModuleGroup));
      return list.sort((a, b) => (a.order || 0) - (b.order || 0));
    } catch (error) {
      console.error("Erro ao buscar blocos de módulos:", error);
      throw error;
    }
  },

  getModuleGroup: async (id: string): Promise<CourseModuleGroup | null> => {
    try {
      const docRef = doc(db, MODULE_GROUPS_COLLECTION, id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() } as CourseModuleGroup;
      return null;
    } catch (error) {
      console.error("Erro ao buscar bloco de módulos:", error);
      return null;
    }
  },

  updateModuleGroup: async (id: string, data: Partial<CourseModuleGroup>) => {
    try {
      const docRef = doc(db, MODULE_GROUPS_COLLECTION, id);
      await updateDoc(docRef, sanitizeData({
        ...data,
        updatedAt: new Date().toISOString()
      }));
    } catch (error) {
      console.error("Erro ao atualizar bloco de módulos:", error);
      throw error;
    }
  },

  deleteModuleGroup: async (id: string) => {
    try {
      // 1. Desvincular módulos que pertencem a esse grupo (retornam para a raiz)
      const modulesQuery = query(collection(db, MODULES_COLLECTION), where('groupId', '==', id));
      const modulesSnap = await getDocs(modulesQuery);
      const unlinkPromises = modulesSnap.docs.map(d => updateDoc(d.ref, { groupId: null }));
      await Promise.all(unlinkPromises);

      // 2. Apagar capa do storage se existir
      const groupSnap = await getDoc(doc(db, MODULE_GROUPS_COLLECTION, id));
      if (groupSnap.exists()) {
        const groupData = groupSnap.data() as CourseModuleGroup;
        if (groupData.coverUrl) await courseService.safeDeleteStorageFile(groupData.coverUrl);
      }

      // 3. Excluir documento do grupo
      await deleteDoc(doc(db, MODULE_GROUPS_COLLECTION, id));
    } catch (error) {
      console.error("Erro ao excluir bloco de módulos:", error);
      throw error;
    }
  },

  reorderModuleGroups: async (groups: CourseModuleGroup[]) => {
    try {
      const batch = writeBatch(db);
      groups.forEach((group, index) => {
        const docRef = doc(db, MODULE_GROUPS_COLLECTION, group.id);
        batch.update(docRef, { order: index + 1 });
      });
      await batch.commit();
    } catch (error) {
      console.error("Erro ao reordenar blocos de módulos:", error);
      throw error;
    }
  },

  // --- MÓDULOS ---

  createModule: async (moduleData: Omit<CourseModule, 'id'>) => {
    try {
      const q = query(
        collection(db, MODULES_COLLECTION), 
        where('courseId', '==', moduleData.courseId),
        orderBy('order', 'desc')
      );
      const snapshot = await getDocs(q);
      const lastOrder = snapshot.docs.length > 0 ? snapshot.docs[0].data().order : 0;

      const docRef = await addDoc(collection(db, MODULES_COLLECTION), {
        ...moduleData,
        order: lastOrder + 1
      });
      return docRef.id;
    } catch (error) {
      console.error("Erro ao criar módulo:", error);
      throw error;
    }
  },

  getModule: async (id: string): Promise<CourseModule | null> => {
    try {
      const docRef = doc(db, MODULES_COLLECTION, id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() } as CourseModule;
      return null;
    } catch (error) {
      console.error("Erro ao buscar módulo:", error);
      return null;
    }
  },

  getModules: async (courseId: string): Promise<CourseModule[]> => {
    try {
      const q = query(
        collection(db, MODULES_COLLECTION),
        where('courseId', '==', courseId),
        orderBy('order', 'asc')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as CourseModule));
    } catch (error) {
      console.error("Erro ao buscar módulos:", error);
      throw error;
    }
  },

  updateModule: async (moduleId: string, data: Partial<CourseModule>) => {
    try {
      const docRef = doc(db, MODULES_COLLECTION, moduleId);
      await updateDoc(docRef, data);
    } catch (error) {
      console.error("Erro ao atualizar módulo:", error);
      throw error;
    }
  },

  deleteModule: async (moduleId: string) => {
    try {
      // 1. Deletar pastas (submódulos) deste módulo
      const subModulesQuery = query(collection(db, SUBMODULES_COLLECTION), where('moduleId', '==', moduleId));
      const subModulesSnap = await getDocs(subModulesQuery);
      const deleteSubModulesPromises = subModulesSnap.docs.map(d => courseService.deleteSubModule(d.id));
      await Promise.all(deleteSubModulesPromises);

      // 2. Deletar aulas soltas (sem pasta) deste módulo
      const looseLessonsQuery = query(
        collection(db, LESSONS_COLLECTION), 
        where('moduleId', '==', moduleId),
        where('subModuleId', '==', null)
      );
      const looseLessonsSnap = await getDocs(looseLessonsQuery);
      const deleteLooseLessonsPromises = looseLessonsSnap.docs.map(d => courseService.deleteLesson(d.id));
      await Promise.all(deleteLooseLessonsPromises);

      // 3. Deletar capa do módulo
      const modSnap = await getDoc(doc(db, MODULES_COLLECTION, moduleId));
      if (modSnap.exists()) {
        const mod = modSnap.data() as CourseModule;
        if (mod.coverUrl) await courseService.safeDeleteStorageFile(mod.coverUrl);
      }

      await deleteDoc(doc(db, MODULES_COLLECTION, moduleId));
    } catch (error) {
      console.error("Erro ao excluir módulo:", error);
      throw error;
    }
  },

  reorderModules: async (modules: CourseModule[]) => {
    try {
      const batch = writeBatch(db);
      modules.forEach((mod, index) => {
        const docRef = doc(db, MODULES_COLLECTION, mod.id);
        batch.update(docRef, { order: index + 1 });
      });
      await batch.commit();
    } catch (error) {
      console.error("Erro ao reordenar módulos:", error);
      throw error;
    }
  },

  // --- PASTAS (SUBMÓDULOS) ---

  createSubModule: async (data: Omit<CourseSubModule, 'id'>) => {
    try {
      const q = query(
        collection(db, SUBMODULES_COLLECTION), 
        where('moduleId', '==', data.moduleId),
        orderBy('order', 'desc')
      );
      const snapshot = await getDocs(q);
      const lastOrder = snapshot.docs.length > 0 ? snapshot.docs[0].data().order : 0;

      const docRef = await addDoc(collection(db, SUBMODULES_COLLECTION), {
        ...data,
        order: lastOrder + 1
      });
      return docRef.id;
    } catch (error) {
      console.error("Erro ao criar pasta:", error);
      throw error;
    }
  },

  getSubModules: async (moduleId: string): Promise<CourseSubModule[]> => {
    try {
      const q = query(
        collection(db, SUBMODULES_COLLECTION),
        where('moduleId', '==', moduleId),
        orderBy('order', 'asc')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as CourseSubModule));
    } catch (error) {
      console.error("Erro ao buscar pastas:", error);
      throw error;
    }
  },

  updateSubModule: async (id: string, data: Partial<CourseSubModule>) => {
    await updateDoc(doc(db, SUBMODULES_COLLECTION, id), data);
  },

  deleteSubModule: async (id: string) => {
    try {
      // 1. Deletar aulas dentro desta pasta
      const lessonsQuery = query(collection(db, LESSONS_COLLECTION), where('subModuleId', '==', id));
      const lessonsSnap = await getDocs(lessonsQuery);
      const deleteLessonsPromises = lessonsSnap.docs.map(d => courseService.deleteLesson(d.id));
      await Promise.all(deleteLessonsPromises);

      // 2. Deletar subpastas recursivamente
      const subFoldersQuery = query(collection(db, SUBMODULES_COLLECTION), where('parentId', '==', id));
      const subFoldersSnap = await getDocs(subFoldersQuery);
      const deleteSubFoldersPromises = subFoldersSnap.docs.map(d => courseService.deleteSubModule(d.id));
      await Promise.all(deleteSubFoldersPromises);

      // 3. Deletar o documento da pasta
      await deleteDoc(doc(db, SUBMODULES_COLLECTION, id));
    } catch (error) {
      console.error("Erro ao excluir pasta:", error);
      throw error;
    }
  },

  reorderSubModules: async (subModules: CourseSubModule[]) => {
    try {
      const batch = writeBatch(db);
      subModules.forEach((sub, index) => {
        const docRef = doc(db, SUBMODULES_COLLECTION, sub.id);
        batch.update(docRef, { order: index + 1 });
      });
      await batch.commit();
    } catch (error) {
      console.error("Erro ao reordenar pastas:", error);
      throw error;
    }
  },

  // --- AULAS ---

  createLesson: async (data: Omit<CourseLesson, 'id'>) => {
    try {
      let q;
      if (data.subModuleId) {
        q = query(
          collection(db, LESSONS_COLLECTION),
          where('moduleId', '==', data.moduleId),
          where('subModuleId', '==', data.subModuleId),
          orderBy('order', 'desc')
        );
      } else {
        q = query(
          collection(db, LESSONS_COLLECTION),
          where('moduleId', '==', data.moduleId),
          where('subModuleId', '==', null),
          orderBy('order', 'desc')
        );
      }
      
      const snapshot = await getDocs(q);
      const lastOrder = snapshot.docs.length > 0 ? snapshot.docs[0].data().order : 0;

      const docRef = await addDoc(collection(db, LESSONS_COLLECTION), {
        ...data,
        order: lastOrder + 1
      });
      return docRef.id;
    } catch (error) {
      console.error("Erro ao criar aula:", error);
      throw error;
    }
  },

  getLessons: async (moduleId: string): Promise<CourseLesson[]> => {
    try {
      const q = query(
        collection(db, LESSONS_COLLECTION),
        where('moduleId', '==', moduleId),
        orderBy('order', 'asc')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as CourseLesson));
    } catch (error) {
      console.error("Erro ao buscar aulas:", error);
      throw error;
    }
  },

  updateLesson: async (id: string, data: Partial<CourseLesson>) => {
    await updateDoc(doc(db, LESSONS_COLLECTION, id), data);
  },

  deleteLesson: async (id: string) => {
    try {
      // Deletar conteúdos vinculados (PDFs, Vídeos, etc)
      const q = query(collection(db, CONTENTS_COLLECTION), where('lessonId', '==', id));
      const snapshot = await getDocs(q);
      
      const deletePromises = snapshot.docs.map(doc => courseService.deleteContent(doc.id));
      await Promise.all(deletePromises);

      // Deletar capa se houver
      const lessonSnap = await getDoc(doc(db, LESSONS_COLLECTION, id));
      if (lessonSnap.exists()) {
        const lesson = lessonSnap.data() as CourseLesson;
        if (lesson.coverUrl) await courseService.safeDeleteStorageFile(lesson.coverUrl);
      }

      await deleteDoc(doc(db, LESSONS_COLLECTION, id));
    } catch (error) {
      console.error("Erro ao excluir aula:", error);
      throw error;
    }
  },
  
  moveLesson: async (lessonId: string, targetSubModuleId: string | null) => {
     await updateDoc(doc(db, LESSONS_COLLECTION, lessonId), {
         subModuleId: targetSubModuleId
     });
  },

  moveSubModule: async (subModuleId: string, targetParentId: string | null) => {
    await updateDoc(doc(db, SUBMODULES_COLLECTION, subModuleId), {
        parentId: targetParentId
    });
  },

  reorderLessons: async (lessons: CourseLesson[]) => {
    try {
      const batch = writeBatch(db);
      lessons.forEach((lesson, index) => {
        const docRef = doc(db, LESSONS_COLLECTION, lesson.id);
        batch.update(docRef, { order: index + 1 });
      });
      await batch.commit();
    } catch (error) {
      console.error("Erro ao reordenar aulas:", error);
      throw error;
    }
  },

  reorderMixedContent: async (items: { type: 'folder' | 'lesson', id: string }[]) => {
    try {
      const batch = writeBatch(db);
      items.forEach((item, index) => {
        const collectionName = item.type === 'folder' ? SUBMODULES_COLLECTION : LESSONS_COLLECTION;
        const docRef = doc(db, collectionName, item.id);
        batch.update(docRef, { order: index + 1 });
      });
      await batch.commit();
    } catch (error) {
      console.error("Erro ao reordenar conteúdo misto:", error);
      throw error;
    }
  },

  // --- MIGRAÇÃO DE ESTRUTURA (NOVO) ---

  migrateModuleToGroup: async (sourceModuleId: string, targetModuleId: string) => {
    try {
      const sourceModule = await courseService.getModule(sourceModuleId);
      if (!sourceModule) throw new Error("Módulo de origem não encontrado");

      // 1. Criar novo grupo no módulo de destino
      const newGroupId = await courseService.createGroup({
        moduleId: targetModuleId,
        title: sourceModule.title
      });

      const batch = writeBatch(db);

      // 2. Mover Pastas (Submódulos)
      const subModulesRef = collection(db, SUBMODULES_COLLECTION);
      const qSub = query(subModulesRef, where('moduleId', '==', sourceModuleId));
      const subSnap = await getDocs(qSub);
      
      subSnap.docs.forEach(d => {
        batch.update(d.ref, { 
          moduleId: targetModuleId,
          groupId: newGroupId 
        });
      });

      // 3. Mover Aulas
      const lessonsRef = collection(db, LESSONS_COLLECTION);
      const qLessons = query(lessonsRef, where('moduleId', '==', sourceModuleId));
      const lessonsSnap = await getDocs(qLessons);

      lessonsSnap.docs.forEach(d => {
        batch.update(d.ref, {
          moduleId: targetModuleId,
          groupId: newGroupId
        });
      });

      await batch.commit();

      // 4. Deletar módulo de origem (Sem deletar os filhos agora, pois já os movemos)
      // Mas o deleteModule original deleta os filhos. Precisamos de um deleteModule shallow ou ajustar.
      // Vou usar um deleteDoc direto para o módulo.
      await deleteDoc(doc(db, MODULES_COLLECTION, sourceModuleId));
      
      // Deletar capa do módulo se houver
      if (sourceModule.coverUrl) {
          await courseService.safeDeleteStorageFile(sourceModule.coverUrl);
      }

    } catch (error) {
      console.error("Erro na migração de módulo para grupo:", error);
      throw error;
    }
  },

  migrateGroupToStandaloneModule: async (groupId: string) => {
    try {
      const group = await courseService.getGroup(groupId);
      if (!group) throw new Error("Grupo não encontrado");

      const parentModule = await courseService.getModule(group.moduleId);
      if (!parentModule) throw new Error("Módulo pai não encontrado");

      // 1. Criar novo módulo (Disciplina)
      // Sem imagem de capa por padrão como solicitado
      const newModuleId = await courseService.createModule({
        courseId: parentModule.courseId,
        title: group.title,
        coverUrl: '', // Sem capa inicial
        isLocked: false,
        order: 999 // Será o último (createModule já lida com ordem se passarmos certo, mas vamos forçar)
      });

      const batch = writeBatch(db);

      // 2. Mover Pastas do Grupo
      const subModulesRef = collection(db, SUBMODULES_COLLECTION);
      const qSub = query(subModulesRef, where('groupId', '==', groupId));
      const subSnap = await getDocs(qSub);

      subSnap.docs.forEach(d => {
        batch.update(d.ref, {
          moduleId: newModuleId,
          groupId: null // Sai do grupo
        });
      });

      // 3. Mover Aulas do Grupo
      const lessonsRef = collection(db, LESSONS_COLLECTION);
      const qLessons = query(lessonsRef, where('groupId', '==', groupId));
      const lessonsSnap = await getDocs(qLessons);

      lessonsSnap.docs.forEach(d => {
        batch.update(d.ref, {
          moduleId: newModuleId,
          groupId: null // Sai do grupo
        });
      });

      await batch.commit();

      // 4. Deletar o grupo
      await courseService.deleteGroup(groupId);

      return newModuleId;
    } catch (error) {
      console.error("Erro na migração de grupo para disciplina:", error);
      throw error;
    }
  },

  // --- CONTEÚDOS ---

  uploadInteractiveMapJson: async (
    jsonString: string,
    lessonId: string,
    fileName?: string | null
  ): Promise<string> => {
    const timestamp = Date.now();
    const rawName = (fileName || 'mapa_interativo.json').trim() || 'mapa_interativo.json';
    const baseName = rawName.toLowerCase().endsWith('.json') ? rawName : `${rawName}.json`;
    const safeFileName = baseName.replace(/[/\\#?%]/g, '_');
    const jsonBlob = new Blob([jsonString], { type: 'application/json' });

    const candidatePaths = [
      `course_pdfs/interactive_map_${lessonId}_${timestamp}_${safeFileName}`,
      `class-materials/modules/interactive_map_${lessonId}_${timestamp}_${safeFileName}`
    ];

    let lastError: unknown = null;
    for (const path of candidatePaths) {
      try {
        const storageRef = ref(storage, path);
        const snapshot = await uploadBytes(storageRef, jsonBlob, { contentType: 'application/json' });
        return await getDownloadURL(snapshot.ref);
      } catch (err: unknown) {
        lastError = err;
        const code = (err as { code?: string })?.code || '';
        if (code !== 'storage/unauthorized' && code !== 'storage/permission-denied') {
          throw err;
        }
      }
    }

    throw lastError || new Error('Não foi possível enviar o arquivo .JSON para o armazenamento.');
  },

  prepareInteractiveMapPayload: async (
    cleanData: Record<string, any>,
    lessonId?: string
  ): Promise<void> => {
    const isInteractiveMap =
      cleanData.type === 'interactive_map' ||
      'interactiveMapJson' in cleanData ||
      'interactiveMapData' in cleanData;

    if (!isInteractiveMap) return;

    const rawMap = cleanData.interactiveMapJson ?? cleanData.interactiveMapData;
    const normalizedJson = normalizeInteractiveMapString(rawMap);

    if (normalizedJson) {
      const byteSize = getUtf8ByteSize(normalizedJson);
      // Nunca duplica o JSON em dois campos no mesmo documento do Firestore
      cleanData.interactiveMapData = null;

      if (byteSize > MAX_INLINE_INTERACTIVE_MAP_BYTES) {
        const uploadedUrl = await courseService.uploadInteractiveMapJson(
          normalizedJson,
          lessonId || cleanData.lessonId || 'course',
          cleanData.interactiveMapFileName
        );
        cleanData.interactiveMapUrl = uploadedUrl;
        cleanData.interactiveMapJson = null;
        cleanData.interactiveMapData = null;
      } else {
        cleanData.interactiveMapJson = normalizedJson;
        cleanData.interactiveMapData = null;
        cleanData.interactiveMapUrl = null;
      }
    } else if (cleanData.interactiveMapUrl) {
      // Mapa hospedado no Storage sem alteração no arquivo JSON (ex.: edição apenas de título)
      cleanData.interactiveMapJson = null;
      cleanData.interactiveMapData = null;
    }

    Object.keys(cleanData).forEach((key) => {
      if (cleanData[key] === undefined) {
        delete cleanData[key];
      }
    });
  },

  createContent: async (data: Omit<CourseContent, 'id'>) => {
    try {
      const q = query(
        collection(db, CONTENTS_COLLECTION), 
        where('lessonId', '==', data.lessonId),
        orderBy('order', 'desc')
      );
      const snapshot = await getDocs(q);
      const lastOrder = snapshot.docs.length > 0 ? snapshot.docs[0].data().order : 0;

      const cleanData: any = { ...data };
      await courseService.prepareInteractiveMapPayload(cleanData, data.lessonId);

      const docRef = await addDoc(collection(db, CONTENTS_COLLECTION), {
        ...cleanData,
        order: lastOrder + 1
      });

      const lessonRef = doc(db, LESSONS_COLLECTION, data.lessonId);
      if (data.type === 'video') await updateDoc(lessonRef, { videoCount: increment(1) });
      else if (data.type === 'pdf') await updateDoc(lessonRef, { pdfCount: increment(1) });

      return docRef.id;
    } catch (error) {
      console.error("Erro ao criar conteúdo:", error);
      throw error;
    }
  },

  getContents: async (lessonId: string): Promise<CourseContent[]> => {
    try {
      const q = query(
        collection(db, CONTENTS_COLLECTION),
        where('lessonId', '==', lessonId),
        orderBy('order', 'asc')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => {
        const item = { id: doc.id, ...doc.data() } as CourseContent;
        if (item.type === 'interactive_map') {
          const raw = item.interactiveMapJson || item.interactiveMapData;
          if (typeof raw === 'string') {
            try {
              item.interactiveMapData = JSON.parse(raw);
            } catch (e) {
              console.warn('[courseService] Falha ao parsear interactiveMapJson:', e);
            }
          }
        }
        return item;
      });
    } catch (error) {
      console.error("Erro ao buscar conteúdos:", error);
      throw error;
    }
  },

  updateContent: async (id: string, data: Partial<CourseContent>) => {
    const cleanData: any = { ...data };
    await courseService.prepareInteractiveMapPayload(cleanData, data.lessonId);
    await updateDoc(doc(db, CONTENTS_COLLECTION, id), cleanData);
  },

  deleteContent: async (id: string) => {
    try {
      const contentRef = doc(db, CONTENTS_COLLECTION, id);
      const contentSnap = await getDoc(contentRef);

      if (contentSnap.exists()) {
        const content = contentSnap.data() as CourseContent;
        const lessonRef = doc(db, LESSONS_COLLECTION, content.lessonId);

        // Atualizar contadores
        if (content.type === 'video') await updateDoc(lessonRef, { videoCount: increment(-1) });
        else if (content.type === 'pdf') await updateDoc(lessonRef, { pdfCount: increment(-1) });

        // DELEÇÃO DE ARQUIVO FÍSICO (Storage) - ATIVADA COM SEGURANÇA (Arquivos agora duplicados de forma isolada)
        if (content.fileUrl) {
            await courseService.safeDeleteStorageFile(content.fileUrl);
        }

        if (content.commentedAnswerKeyUrl) {
            await courseService.safeDeleteStorageFile(content.commentedAnswerKeyUrl);
        }

        if (content.interactiveMapUrl) {
            await courseService.safeDeleteStorageFile(content.interactiveMapUrl);
        }
        
        if (content.videoUrl && content.videoPlatform !== 'panda' && content.videoPlatform !== 'youtube') {
            await courseService.safeDeleteStorageFile(content.videoUrl);
        }

        await deleteDoc(contentRef);
      }
    } catch (error) {
      console.error("Erro ao excluir conteúdo:", error);
      throw error;
    }
  },

  reorderContents: async (contents: CourseContent[]) => {
    try {
      const batch = writeBatch(db);
      contents.forEach((item, index) => {
        const docRef = doc(db, CONTENTS_COLLECTION, item.id);
        batch.update(docRef, { order: index + 1 });
      });
      await batch.commit();
    } catch (error) {
      console.error("Erro ao reordenar conteúdos:", error);
      throw error;
    }
  },

  uploadPDF: async (file: File): Promise<string> => {
    try {
      const storageRef = ref(storage, `course_pdfs/${Date.now()}_${file.name}`);
      const snapshot = await uploadBytes(storageRef, file);
      return await getDownloadURL(snapshot.ref);
    } catch (error) {
      console.error("Erro ao fazer upload do PDF:", error);
      throw error;
    }
  },

  // --- PROGRESSO ---
  
  toggleLessonCompletion: async (userId: string, courseId: string, lessonId: string, isCompleted: boolean) => {
    try {
        const docRef = doc(db, 'users', userId, 'course_progress', courseId);
        const docSnap = await getDoc(docRef);
        
        let lessonProgress: Record<string, any> = {};
        let completedLessons: string[] = [];

        if (docSnap.exists()) {
            const data = docSnap.data();
            lessonProgress = data.lessonProgress || {};
            completedLessons = data.completedLessons || [];
            
            // Migração/Compatibilidade
            if (!data.lessonProgress && data.completedLessons) {
                data.completedLessons.forEach((id: string) => {
                    lessonProgress[id] = { completedAt: new Date().toISOString() };
                });
            }
        }

        if (isCompleted) {
            // Marcar como concluído
            lessonProgress[lessonId] = { completedAt: new Date().toISOString() };
            if (!completedLessons.includes(lessonId)) {
                completedLessons.push(lessonId);
            }
        } else {
            // Desmarcar: Usar deleteField() para garantir remoção no merge
            lessonProgress[lessonId] = deleteField();
            completedLessons = completedLessons.filter(id => id !== lessonId);
        }

        await setDoc(docRef, {
            completedLessons,
            lessonProgress,
            lastUpdated: serverTimestamp()
        }, { merge: true });
        return true;
    } catch (error) {
        console.error("Erro ao salvar progresso:", error);
        throw error;
    }
  },

  getCompletedLessons: async (userId: string, courseId: string): Promise<string[]> => {
    try {
        const docRef = doc(db, 'users', userId, 'course_progress', courseId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) return docSnap.data().completedLessons || [];
        return [];
    } catch {
        return [];
    }
  },

  getDetailedProgress: async (userId: string, courseId: string): Promise<Record<string, { completedAt: string }>> => {
    try {
        const docRef = doc(db, 'users', userId, 'course_progress', courseId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
            const data = docSnap.data();
            if (data.lessonProgress) return data.lessonProgress;
            
            // Fallback para dados legados
            if (data.completedLessons) {
                const mockProgress: Record<string, { completedAt: string }> = {};
                data.completedLessons.forEach((id: string) => {
                    mockProgress[id] = { completedAt: new Date(0).toISOString() };
                });
                return mockProgress;
            }
        }
        return {};
    } catch {
        return {};
    }
  },

  // --- NOVAS FUNÇÕES PARA O PROGRESSO DO EDITAL VERTICALIZADO ---
  
  getCompletedTopics: async (userId: string, courseId: string) => {
    try {
      // Cria um documento único para o progresso do edital do aluno neste curso
      const progressRef = doc(db, 'course_edital_progress', `${userId}_${courseId}`);
      const snap = await getDoc(progressRef);
      if (snap.exists() && snap.data().completedTopics) {
        return snap.data().completedTopics;
      }
      return [];
    } catch (error) {
      console.error("Erro ao buscar tópicos concluídos:", error);
      return [];
    }
  },

  toggleTopicCompletion: async (userId: string, courseId: string, topicId: string, isCompleted: boolean) => {
    try {
      const progressRef = doc(db, 'course_edital_progress', `${userId}_${courseId}`);
      
      // Usa arrayUnion para adicionar ou arrayRemove para tirar o ID do tópico
      if (isCompleted) {
        await setDoc(progressRef, { completedTopics: arrayUnion(topicId) }, { merge: true });
      } else {
        await setDoc(progressRef, { completedTopics: arrayRemove(topicId) }, { merge: true });
      }
    } catch (error) {
      console.error("Erro ao alternar conclusão do tópico:", error);
    }
  },

  getCourseStats: async (courseId: string) => {
    try {
      const modules = await courseService.getModules(courseId);
      const moduleIds = modules.map(m => m.id);
      if (moduleIds.length === 0) return { totalLessons: 0 };
      
      let totalLessons = 0;
      const lessonsRef = collection(db, LESSONS_COLLECTION);
      for (const modId of moduleIds) {
          const q = query(lessonsRef, where('moduleId', '==', modId));
          const snapshot = await getCountFromServer(q);
          totalLessons += snapshot.data().count;
      }
      return { totalLessons };
    } catch {
      return { totalLessons: 0 };
    }
  },

  // --- EDITAL VERTICALIZADO ---
  
  getCourseEdital: async (courseId: string): Promise<CourseEditalStructure | null> => {
    try {
      const docRef = doc(db, EDITAL_COLLECTION, courseId);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return docSnap.data() as CourseEditalStructure;
      }
      return null;
    } catch {
      return null;
    }
  },

  saveCourseEdital: async (data: CourseEditalStructure) => {
    try {
      const docRef = doc(db, EDITAL_COLLECTION, data.courseId);
      
      // SANITIZAÇÃO: Remove campos 'undefined' que quebram o Firestore
      // Usamos sanitizeData em vez de JSON.stringify para evitar erros de estrutura circular
      const sanitizedData = sanitizeData(data);

      await setDoc(docRef, {
        ...sanitizedData,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      console.error("Erro ao salvar edital:", error);
      throw error;
    }
  },

  // --- NOVOS MÉTODOS PARA VINCULAÇÃO E UPLOAD DO EDITAL ---

  // Retorna estrutura completa do curso (Módulos + Pastas + Aulas) para o modal de vinculação
  getCourseStructure: async (courseId: string): Promise<CourseStructureModule[]> => {
    try {
      // 1. Busca Módulos
      const modulesRef = collection(db, MODULES_COLLECTION);
      const qModules = query(modulesRef, where('courseId', '==', courseId), orderBy('order', 'asc'));
      const modulesSnap = await getDocs(qModules);

      const structure: CourseStructureModule[] = [];

      // Função Auxiliar para montar árvore de pastas recursivamente
      const buildFolderTree = (allFolders: CourseSubModule[], allLessons: CourseLesson[], parentId: string | null = null): CourseStructureFolder[] => {
        return allFolders
          .filter(f => (f.parentId || null) === parentId)
          .sort((a, b) => (a.order || 0) - (b.order || 0))
          .map(folder => ({
            ...folder,
            lessons: allLessons
              .filter(l => l.subModuleId === folder.id)
              .sort((a, b) => (a.order || 0) - (b.order || 0)),
            subfolders: buildFolderTree(allFolders, allLessons, folder.id)
          }));
      };

      // 2. Para cada módulo, busca pastas e aulas
      for (const modDoc of modulesSnap.docs) {
        const mod = { id: modDoc.id, ...modDoc.data() } as CourseModule;

        // Busca TODAS as pastas deste módulo
        const subRef = collection(db, SUBMODULES_COLLECTION);
        const qSub = query(subRef, where('moduleId', '==', mod.id));
        const subSnap = await getDocs(qSub);
        const allSubModules = subSnap.docs.map(d => ({ id: d.id, ...d.data() } as CourseSubModule));

        // Busca TODAS as aulas deste módulo
        const lessonsRef = collection(db, LESSONS_COLLECTION);
        const qLessons = query(lessonsRef, where('moduleId', '==', mod.id));
        const lessonsSnap = await getDocs(qLessons);
        const allLessons = lessonsSnap.docs.map(d => ({ id: d.id, ...d.data() } as CourseLesson));

        // Monta a árvore relacional
        structure.push({
          ...mod,
          folders: buildFolderTree(allSubModules, allLessons, null),
          // Aulas que estão soltas no módulo (sem pasta)
          looseLessons: allLessons
            .filter(l => !l.subModuleId)
            .sort((a, b) => (a.order || 0) - (b.order || 0))
        });
      }
      
      return structure;
    } catch (error) {
      console.error("Erro ao buscar estrutura do curso:", error);
      return [];
    }
  },

  // Upload de Material Específico do Edital
  uploadEditalFile: async (file: File, courseId: string, topicId: string): Promise<{url: string, path: string}> => {
      try {
        const uniqueName = `${Date.now()}_${file.name}`;
        // Path organizado por curso e tópico
        const path = `courses/${courseId}/edital_pdfs/${topicId}/${uniqueName}`;
        const storageRef = ref(storage, path);
        
        const snapshot = await uploadBytes(storageRef, file);
        const url = await getDownloadURL(snapshot.ref);
        
        return { url, path };
      } catch (error) {
        console.error("Erro upload PDF edital:", error);
        throw error;
      }
  },

  /**
   * Deleta todos os dados de progresso e revisões dos alunos vinculados a um tópico (ou lista de IDs).
   * Isso evita lixo no banco de dados e inconsistências na agenda do aluno.
   */
  cleanupStudentTopicData: async (courseId: string, topicIds: string[]) => {
    if (!courseId || topicIds.length === 0) return;

    try {
      // 1. Buscar o curso para pegar a lista de alunos matriculados
      const courseSnap = await getDoc(doc(db, COLLECTION_NAME, courseId));
      if (!courseSnap.exists()) return;
      
      const enrolledStudents = (courseSnap.data().enrolledStudents || []) as string[];
      if (enrolledStudents.length === 0) return;

      console.log(`[Cleanup] Iniciando limpeza de ${topicIds.length} tópicos para ${enrolledStudents.length} alunos.`);

      // 2. Processar alunos em lotes grandes (para evitar muitos commits individuais)
      let batch = writeBatch(db);
      let batchCount = 0;
      const BATCH_LIMIT = 450;

      for (const userId of enrolledStudents) {
        // A. Limpar progresso (completedTopics array)
        const progressRef = doc(db, 'course_edital_progress', `${userId}_${courseId}`);
        const progressSnap = await getDoc(progressRef);
        if (progressSnap.exists()) {
          const currentTopics = (progressSnap.data().completedTopics || []) as string[];
          const filteredTopics = currentTopics.filter(id => !topicIds.includes(id));
          if (filteredTopics.length !== currentTopics.length) {
            batch.update(progressRef, { completedTopics: filteredTopics });
            batchCount++;
          }
        }

        // B. Limpar revisões (Subcoleção users/userId/course_reviews)
        // O Firestore limita a cláusula 'in' a 10 valores. Processamos em fatias.
        const reviewsRef = collection(db, 'users', userId, 'course_reviews');
        
        for (let i = 0; i < topicIds.length; i += 10) {
          const chunk = topicIds.slice(i, i + 10);
          const qReviews = query(reviewsRef, where('topicId', 'in', chunk));
          const revSnap = await getDocs(qReviews);
          
          revSnap.docs.forEach(d => {
            batch.delete(d.ref);
            batchCount++;
          });

          // Verificar se o batch atingiu o limite dentro do loop de tópicos
          if (batchCount >= BATCH_LIMIT) {
            await batch.commit();
            batch = writeBatch(db);
            batchCount = 0;
          }
        }
      }

      // Commit final se sobrar algo
      if (batchCount > 0) {
        await batch.commit();
      }
      
      console.log(`[Cleanup] Limpeza de dados dos alunos concluída.`);
    } catch (error) {
      console.error("Erro ao limpar dados dos alunos após exclusão de tópico:", error);
    }
  },

  /**
   * Deleta recursivamente todos os recursos físicos (PDFs) de um tópico 
   * e de todos os seus subtópicos. Retorna a lista de todos os IDs de tópicos removidos.
   */
  deleteTopicResourcesRecursively: async (topic: any): Promise<string[]> => {
    let removedIds = [topic.id];

    // 1. Deletar PDFs deste tópico
    if (topic.materialPdfs && topic.materialPdfs.length > 0) {
      const deletePromises = topic.materialPdfs.map((pdf: any) => courseService.safeDeleteStorageFile(pdf.url));
      await Promise.all(deletePromises);
    }

    // 2. Recursividade para subtópicos
    if (topic.subtopics && topic.subtopics.length > 0) {
      for (const sub of topic.subtopics) {
        const subIds = await courseService.deleteTopicResourcesRecursively(sub);
        removedIds = [...removedIds, ...subIds];
      }
    }

    return removedIds;
  },

  // --- CADASTRAMENTO EM LOTE PANDA VÍDEO ---

  getExistingPandaVideoKeys: async (
    moduleId: string,
    subModuleId: string | null
  ): Promise<{ videoIds: string[]; playbackIds: string[] }> => {
    try {
      const qLessons = query(
        collection(db, LESSONS_COLLECTION),
        where('moduleId', '==', moduleId)
      );
      const lessonsSnap = await getDocs(qLessons);
      const targetSubId = subModuleId || null;
      const lessonIds = lessonsSnap.docs
        .filter((d) => (d.data().subModuleId || null) === targetSubId)
        .map((d) => d.id);

      const videoIds = new Set<string>();
      const playbackIds = new Set<string>();

      // Consultar conteúdos em fatias de 10 (limite seguro da cláusula 'in' no Firestore)
      for (let i = 0; i < lessonIds.length; i += 10) {
        const chunk = lessonIds.slice(i, i + 10);
        const qContents = query(
          collection(db, CONTENTS_COLLECTION),
          where('lessonId', 'in', chunk)
        );
        const contentsSnap = await getDocs(qContents);
        contentsSnap.docs.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.pandaVideoId && typeof data.pandaVideoId === 'string') {
            videoIds.add(data.pandaVideoId);
          }
          if (data.type === 'video' && typeof data.videoUrl === 'string') {
            const extracted = extractPandaIdFromEmbedUrl(data.videoUrl);
            if (extracted) {
              playbackIds.add(extracted);
            }
          }
        });
      }

      return {
        videoIds: Array.from(videoIds),
        playbackIds: Array.from(playbackIds)
      };
    } catch (error) {
      console.error('Erro ao verificar vídeos Panda já cadastrados na pasta:', error);
      return { videoIds: [], playbackIds: [] };
    }
  },

  createPandaLessonsBatch: async (params: {
    moduleId: string;
    subModuleId: string | null;
    groupId: string | null;
    startingOrder: number;
    items: Array<{
      title: string;
      videoUrl: string;
      pandaVideoId: string;
    }>;
    linkPandaFolder?: {
      subModuleId: string;
      pandaFolderId: string | null;
      pandaFolderName: string | null;
      pandaFolderPath: string | null;
    } | null;
  }): Promise<CourseLesson[]> => {
    try {
      const createdLessons: CourseLesson[] = [];
      const CHUNK_SIZE = 150; // 150 aulas * 2 docs = 300 ops (< 500 limite do Firestore writeBatch)

      for (let i = 0; i < params.items.length; i += CHUNK_SIZE) {
        const slice = params.items.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);

        slice.forEach((item, offset) => {
          const currentOrder = params.startingOrder + i + offset;
          const lessonRef = doc(collection(db, LESSONS_COLLECTION));
          const contentRef = doc(collection(db, CONTENTS_COLLECTION));

          const lessonPayload = {
            moduleId: params.moduleId,
            subModuleId: params.subModuleId || null,
            groupId: params.groupId || null,
            title: item.title,
            coverUrl: '',
            order: currentOrder,
            type: 'video' as const,
            videoCount: 1,
            pdfCount: 0,
            isProduction: false
          };

          batch.set(lessonRef, lessonPayload);

          batch.set(contentRef, {
            lessonId: lessonRef.id,
            title: item.title,
            type: 'video' as const,
            order: 1,
            videoUrl: item.videoUrl,
            videoPlatform: 'panda' as const,
            pandaVideoId: item.pandaVideoId || null
          });

          createdLessons.push({
            id: lessonRef.id,
            ...lessonPayload
          });
        });

        // No último lote, se houver vínculo de pasta Panda, persiste junto atomicamente
        if (i + CHUNK_SIZE >= params.items.length && params.linkPandaFolder?.subModuleId) {
          const folderRef = doc(db, SUBMODULES_COLLECTION, params.linkPandaFolder.subModuleId);
          batch.update(folderRef, {
            pandaFolderId: params.linkPandaFolder.pandaFolderId || null,
            pandaFolderName: params.linkPandaFolder.pandaFolderName || null,
            pandaFolderPath: params.linkPandaFolder.pandaFolderPath || null
          });
        }

        await batch.commit();
      }

      return createdLessons;
    } catch (error) {
      console.error('Erro ao criar aulas em lote do Panda Vídeo:', error);
      throw error;
    }
  }
};

export const getAllOnlineCourses = async () => {
  try {
    const coursesRef = collection(db, 'online_courses');
    const q = query(coursesRef, orderBy('title', 'asc'));
    const snapshot = await getDocs(q);
    
    const courses = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    // Para cada curso, buscamos sua estrutura (módulos e pastas)
    const coursesWithStructure = await Promise.all(courses.map(async (course: { id: string } & Partial<OnlineCourse>) => {
      const structure = await courseService.getCourseStructure(course.id);
      return {
        ...course,
        modules: structure
      };
    }));
    
    return coursesWithStructure;
  } catch (_error) {
    console.error("Erro ao buscar todos os cursos online:", _error);
    throw _error;
  }
};
