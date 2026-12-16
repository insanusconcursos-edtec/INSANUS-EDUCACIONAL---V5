import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
  DocumentReference,
} from 'firebase/firestore';
import { db } from './firebase';
import { courseService } from './courseService';
import { sanitizeData, toPlainObject } from './firestoreUtils';
import {
  CourseSection,
  CourseModuleGroup,
  CourseModule,
} from '../types/course';

export type MentoriaResourceType = 'course' | 'plan' | 'presential_class';

const SECTIONS_COLLECTION = 'course_sections';
const MODULE_GROUPS_COLLECTION = 'course_module_groups';
const MODULES_COLLECTION = 'course_modules';
const GROUPS_COLLECTION = 'course_groups';
const SUBMODULES_COLLECTION = 'course_submodules';
const LESSONS_COLLECTION = 'course_lessons';
const CONTENTS_COLLECTION = 'course_contents';

const RESOURCE_PREFIX: Record<MentoriaResourceType, string> = {
  course: 'mentoria_course_',
  plan: 'mentoria_plan_',
  presential_class: 'mentoria_class_',
};

export const MENTORIA_RESOURCE_TYPE_LABELS: Record<MentoriaResourceType, string> = {
  course: 'Curso Online',
  plan: 'Plano de Estudos',
  presential_class: 'Turma Presencial',
};

/**
 * Container determinístico e 100% isolado para armazenar a estrutura hierárquica da aba Mentoria
 * (Sessões -> Blocos -> Módulos -> Pastas -> Aulas -> Conteúdos) sem jamais colidir com
 * os módulos regulares do recurso ou com o progresso regular do aluno.
 */
export const getMentoriaStorageId = (
  resourceType: MentoriaResourceType,
  resourceId: string
): string => {
  return `${RESOURCE_PREFIX[resourceType]}${resourceId}`;
};

export interface MentoriaHierarchyData {
  storageId: string;
  sections: CourseSection[];
  moduleGroups: CourseModuleGroup[];
  modules: CourseModule[];
}

export interface ImportableMentoriaResource {
  resourceType: MentoriaResourceType;
  resourceId: string;
  storageId: string;
  title: string;
  tabName?: string;
  sectionsCount: number;
  groupsCount: number;
  modulesCount: number;
}

export interface ImportMentoriaParams {
  sourceType: MentoriaResourceType;
  sourceId: string;
  targetType: MentoriaResourceType;
  targetId: string;
  mode: 'append' | 'replace';
}

export interface ImportMentoriaSummary {
  sectionsImported: number;
  groupsImported: number;
  modulesImported: number;
  lessonsImported: number;
}

const commitOperationsInBatches = async (
  operations: { ref: DocumentReference; data: Record<string, unknown> }[]
) => {
  const MAX_BATCH_SIZE = 400;
  let batch = writeBatch(db);
  let count = 0;
  const promises: Promise<void>[] = [];

  for (const op of operations) {
    batch.set(op.ref, sanitizeData(op.data));
    count += 1;
    if (count === MAX_BATCH_SIZE) {
      promises.push(batch.commit());
      batch = writeBatch(db);
      count = 0;
    }
  }

  if (count > 0) {
    promises.push(batch.commit());
  }

  await Promise.all(promises);
};

export const mentoriaNexusService = {
  getStorageId: getMentoriaStorageId,

  getMentoriaData: async (
    resourceType: MentoriaResourceType,
    resourceId: string
  ): Promise<MentoriaHierarchyData> => {
    const storageId = getMentoriaStorageId(resourceType, resourceId);
    const [sections, moduleGroups, modules] = await Promise.all([
      courseService.getCourseSections(storageId),
      courseService.getModuleGroups(storageId),
      courseService.getModules(storageId),
    ]);
    return {
      storageId,
      sections,
      moduleGroups,
      modules,
    };
  },

  /**
   * Lista todos os Cursos Online, Planos e Turmas Presenciais que possuem estrutura de Mentoria
   * cadastrada, para uso no botão "Importar Mentoria de outro Recurso".
   */
  listImportableResources: async (
    excludeType: MentoriaResourceType,
    excludeId: string
  ): Promise<ImportableMentoriaResource[]> => {
    const [coursesSnap, plansSnap, classesSnap] = await Promise.all([
      getDocs(collection(db, 'online_courses')),
      getDocs(collection(db, 'plans')),
      getDocs(collection(db, 'classes')),
    ]);

    type Candidate = {
      resourceType: MentoriaResourceType;
      resourceId: string;
      storageId: string;
      title: string;
      tabName?: string;
    };

    const candidates: Candidate[] = [];

    coursesSnap.docs.forEach((d) => {
      const data = d.data();
      if (excludeType === 'course' && d.id === excludeId) return;
      if (!data.acesso_nexus && !data.mentoriaTabEnabled) return;
      candidates.push({
        resourceType: 'course',
        resourceId: d.id,
        storageId: getMentoriaStorageId('course', d.id),
        title: String(data.title || 'Curso sem título'),
        tabName: typeof data.mentoriaTabName === 'string' ? data.mentoriaTabName : undefined,
      });
    });

    plansSnap.docs.forEach((d) => {
      const data = d.data();
      if (excludeType === 'plan' && d.id === excludeId) return;
      if (!data.acesso_nexus && !data.mentoriaTabEnabled) return;
      candidates.push({
        resourceType: 'plan',
        resourceId: d.id,
        storageId: getMentoriaStorageId('plan', d.id),
        title: String(data.title || 'Plano sem título'),
        tabName: typeof data.mentoriaTabName === 'string' ? data.mentoriaTabName : undefined,
      });
    });

    classesSnap.docs.forEach((d) => {
      const data = d.data();
      if (excludeType === 'presential_class' && d.id === excludeId) return;
      if (!data.acesso_nexus && !data.mentoriaTabEnabled) return;
      candidates.push({
        resourceType: 'presential_class',
        resourceId: d.id,
        storageId: getMentoriaStorageId('presential_class', d.id),
        title: String(data.name || 'Turma sem título'),
        tabName: typeof data.mentoriaTabName === 'string' ? data.mentoriaTabName : undefined,
      });
    });

    const enriched = await Promise.all(
      candidates.map(async (item) => {
        const [sections, moduleGroups, modules] = await Promise.all([
          courseService.getCourseSections(item.storageId).catch(() => []),
          courseService.getModuleGroups(item.storageId).catch(() => []),
          courseService.getModules(item.storageId).catch(() => []),
        ]);

        return {
          ...item,
          sectionsCount: sections.length,
          groupsCount: moduleGroups.length,
          modulesCount: modules.length,
        };
      })
    );

    return enriched
      .filter((item) => item.sectionsCount > 0 || item.groupsCount > 0 || item.modulesCount > 0)
      .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  },

  /**
   * Limpa todos os documentos de Mentoria de um container (usado no modo "Substituir estrutura atual").
   */
  clearMentoriaContainer: async (storageId: string): Promise<void> => {
    const [modulesSnap, groupsSnap, sectionsSnap] = await Promise.all([
      getDocs(query(collection(db, MODULES_COLLECTION), where('courseId', '==', storageId))),
      getDocs(query(collection(db, MODULE_GROUPS_COLLECTION), where('courseId', '==', storageId))),
      getDocs(query(collection(db, SECTIONS_COLLECTION), where('courseId', '==', storageId))),
    ]);

    await Promise.all(modulesSnap.docs.map((d) => courseService.deleteModule(d.id)));

    await Promise.all(
      groupsSnap.docs.map(async (d) => {
        const groupData = d.data() as CourseModuleGroup;
        if (groupData.coverUrl) {
          await courseService.safeDeleteStorageFile(groupData.coverUrl);
        }
        await deleteDoc(d.ref);
      })
    );

    await Promise.all(sectionsSnap.docs.map((d) => deleteDoc(d.ref)));
  },

  /**
   * Clona profundamente Sessões, Blocos, Módulos, Grupos internos, Pastas (com subpastas aninhadas),
   * Aulas e Conteúdos de Mentoria de outro Recurso para o Recurso atual.
   */
  importFromResource: async ({
    sourceType,
    sourceId,
    targetType,
    targetId,
    mode,
  }: ImportMentoriaParams): Promise<ImportMentoriaSummary> => {
    const sourceStorageId = getMentoriaStorageId(sourceType, sourceId);
    const targetStorageId = getMentoriaStorageId(targetType, targetId);

    if (sourceStorageId === targetStorageId) {
      throw new Error('Selecione um recurso diferente do recurso atual para importar.');
    }

    const [sourceSections, sourceModuleGroups, sourceModules] = await Promise.all([
      courseService.getCourseSections(sourceStorageId),
      courseService.getModuleGroups(sourceStorageId),
      courseService.getModules(sourceStorageId),
    ]);

    if (
      sourceSections.length === 0 &&
      sourceModuleGroups.length === 0 &&
      sourceModules.length === 0
    ) {
      throw new Error('O recurso selecionado não possui conteúdos de Mentoria cadastrados.');
    }

    let sectionOrderOffset = 0;
    let groupOrderOffset = 0;
    let moduleOrderOffset = 0;

    if (mode === 'replace') {
      await mentoriaNexusService.clearMentoriaContainer(targetStorageId);
    } else {
      const [existingSections, existingGroups, existingModules] = await Promise.all([
        courseService.getCourseSections(targetStorageId),
        courseService.getModuleGroups(targetStorageId),
        courseService.getModules(targetStorageId),
      ]);
      sectionOrderOffset = existingSections.reduce((max, s) => Math.max(max, s.order || 0), 0);
      groupOrderOffset = existingGroups.reduce((max, g) => Math.max(max, g.order || 0), 0);
      moduleOrderOffset = existingModules.reduce((max, m) => Math.max(max, m.order || 0), 0);
    }

    const operations: { ref: DocumentReference; data: Record<string, unknown> }[] = [];
    const sectionMapping: Record<string, string> = {};
    const moduleGroupMapping: Record<string, string> = {};
    const nowIso = new Date().toISOString();

    let totalLessonsImported = 0;

    // 1. Clonar Sessões
    sourceSections.forEach((sec, idx) => {
      const newSecRef = doc(collection(db, SECTIONS_COLLECTION));
      sectionMapping[sec.id] = newSecRef.id;
      const plainSec = toPlainObject(sec) as Record<string, unknown>;
      delete plainSec.id;
      operations.push({
        ref: newSecRef,
        data: {
          ...plainSec,
          courseId: targetStorageId,
          order: sectionOrderOffset + (sec.order || idx + 1),
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      });
    });

    // 2. Clonar Blocos de Módulos
    await Promise.all(
      sourceModuleGroups.map(async (group, idx) => {
        const newGroupRef = doc(collection(db, MODULE_GROUPS_COLLECTION));
        moduleGroupMapping[group.id] = newGroupRef.id;

        const clonedCover = await courseService.cloneStorageFile(group.coverUrl);
        const plainGroup = toPlainObject(group) as Record<string, unknown>;
        delete plainGroup.id;

        operations.push({
          ref: newGroupRef,
          data: {
            ...plainGroup,
            courseId: targetStorageId,
            sectionId: group.sectionId ? sectionMapping[group.sectionId] || null : null,
            coverUrl: clonedCover || '',
            order: groupOrderOffset + (group.order || idx + 1),
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        });
      })
    );

    // 3. Clonar Módulos + Grupos internos + Pastas (aninhadas) + Aulas + Conteúdos
    await Promise.all(
      sourceModules.map(async (mod, idx) => {
        const newModRef = doc(collection(db, MODULES_COLLECTION));

        const [clonedModCover, clonedModBanner] = await Promise.all([
          courseService.cloneStorageFile(mod.coverUrl),
          courseService.cloneStorageFile((mod as CourseModule & { bannerUrl?: string }).bannerUrl),
        ]);

        const plainMod = toPlainObject(mod) as Record<string, unknown>;
        delete plainMod.id;

        operations.push({
          ref: newModRef,
          data: {
            ...plainMod,
            courseId: targetStorageId,
            sectionId: mod.sectionId ? sectionMapping[mod.sectionId] || null : null,
            groupId: mod.groupId ? moduleGroupMapping[mod.groupId] || null : null,
            coverUrl: clonedModCover || '',
            bannerUrl: clonedModBanner || '',
            order: moduleOrderOffset + (mod.order || idx + 1),
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        });

        const [internalGroupsSnap, subModulesSnap, lessonsSnap] = await Promise.all([
          getDocs(query(collection(db, GROUPS_COLLECTION), where('moduleId', '==', mod.id))),
          getDocs(query(collection(db, SUBMODULES_COLLECTION), where('moduleId', '==', mod.id))),
          getDocs(query(collection(db, LESSONS_COLLECTION), where('moduleId', '==', mod.id))),
        ]);

        // 3.1 Grupos internos (agrupadores de pastas/aulas)
        const internalGroupMap: Record<string, string> = {};
        internalGroupsSnap.docs.forEach((gDoc) => {
          const newInternalGroupRef = doc(collection(db, GROUPS_COLLECTION));
          internalGroupMap[gDoc.id] = newInternalGroupRef.id;
          const gData = toPlainObject(gDoc.data()) as Record<string, unknown>;
          delete gData.id;
          operations.push({
            ref: newInternalGroupRef,
            data: {
              ...gData,
              moduleId: newModRef.id,
            },
          });
        });

        // 3.2 Pastas (SubMódulos) - Passo 1: reservar novos IDs para suportar parentId aninhado
        const subModuleMap: Record<string, string> = {};
        const subRefEntries = subModulesSnap.docs.map((sDoc) => {
          const newSubRef = doc(collection(db, SUBMODULES_COLLECTION));
          subModuleMap[sDoc.id] = newSubRef.id;
          return { oldDoc: sDoc, newRef: newSubRef };
        });

        // Passo 2: gravar pastas com parentId e groupId remapeados
        subRefEntries.forEach(({ oldDoc, newRef }) => {
          const sData = toPlainObject(oldDoc.data()) as Record<string, unknown>;
          delete sData.id;
          const oldGroupId = typeof sData.groupId === 'string' ? sData.groupId : null;
          const oldParentId = typeof sData.parentId === 'string' ? sData.parentId : null;
          operations.push({
            ref: newRef,
            data: {
              ...sData,
              moduleId: newModRef.id,
              groupId: oldGroupId ? internalGroupMap[oldGroupId] || null : null,
              parentId: oldParentId ? subModuleMap[oldParentId] || null : null,
            },
          });
        });

        // 3.3 Aulas e Conteúdos
        await Promise.all(
          lessonsSnap.docs.map(async (lDoc) => {
            totalLessonsImported += 1;
            const lData = toPlainObject(lDoc.data()) as Record<string, unknown>;
            delete lData.id;

            const newLessonRef = doc(collection(db, LESSONS_COLLECTION));
            const clonedLessonCover =
              typeof lData.coverUrl === 'string' && lData.coverUrl
                ? await courseService.cloneStorageFile(lData.coverUrl)
                : '';

            const oldSubId = typeof lData.subModuleId === 'string' ? lData.subModuleId : null;
            const oldGroupId = typeof lData.groupId === 'string' ? lData.groupId : null;

            operations.push({
              ref: newLessonRef,
              data: {
                ...lData,
                moduleId: newModRef.id,
                subModuleId: oldSubId ? subModuleMap[oldSubId] || null : null,
                groupId: oldGroupId ? internalGroupMap[oldGroupId] || null : null,
                coverUrl: clonedLessonCover || '',
              },
            });

            const contents = await courseService.getContents(lDoc.id);
            await Promise.all(
              contents.map(async (content) => {
                const newContentRef = doc(collection(db, CONTENTS_COLLECTION));

                let clonedFileUrl = content.fileUrl;
                if (content.type === 'pdf' && content.fileUrl) {
                  clonedFileUrl = await courseService.cloneStorageFile(content.fileUrl);
                }
                let clonedCommentedKeyUrl = content.commentedAnswerKeyUrl;
                if (content.commentedAnswerKeyUrl) {
                  clonedCommentedKeyUrl = await courseService.cloneStorageFile(
                    content.commentedAnswerKeyUrl
                  );
                }
                let clonedInteractiveMapUrl = content.interactiveMapUrl;
                if (content.type === 'interactive_map' && content.interactiveMapUrl) {
                  clonedInteractiveMapUrl = await courseService.cloneStorageFile(
                    content.interactiveMapUrl
                  );
                }

                const cData = toPlainObject(content) as Record<string, unknown>;
                delete cData.id;

                const newContentData: Record<string, unknown> = {
                  ...cData,
                  fileUrl: clonedFileUrl || null,
                  commentedAnswerKeyUrl: clonedCommentedKeyUrl || null,
                  lessonId: newLessonRef.id,
                };

                if (content.type === 'interactive_map') {
                  newContentData.interactiveMapUrl = clonedInteractiveMapUrl || null;
                  await courseService.prepareInteractiveMapPayload(
                    newContentData,
                    newLessonRef.id
                  );
                }

                operations.push({
                  ref: newContentRef,
                  data: newContentData,
                });
              })
            );
          })
        );
      })
    );

    await commitOperationsInBatches(operations);

    return {
      sectionsImported: sourceSections.length,
      groupsImported: sourceModuleGroups.length,
      modulesImported: sourceModules.length,
      lessonsImported: totalLessonsImported,
    };
  },
};
