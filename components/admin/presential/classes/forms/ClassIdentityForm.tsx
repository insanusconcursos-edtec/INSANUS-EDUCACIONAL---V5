import React, { useRef, useEffect, useState } from 'react';
import { Upload, Video, FileText, Type, X, Filter, Layers, Building2, Image as ImageIcon, Smartphone, Monitor, GitMerge, GitBranch, Calendar } from 'lucide-react';
import { Class } from '../../../../../types/class';
import { classMetadataService, MetadataItem } from '../../../../../services/classMetadataService';
import { getSimulatedClasses, SimulatedClass } from '../../../../../services/simulatedService';
import { classService } from '../../../../../services/classService';
import { courseService } from '../../../../../services/courseService';
import { OnlineCourse } from '../../../../../types/course';
import { AutentiqueIntegrationFields } from './AutentiqueIntegrationFields';
import { NexusIntegrationFields } from '../../../nexus/NexusIntegrationFields';
import { MentoriaTabConfigCard } from '../../../nexus/MentoriaTabConfigCard';
import {
  DEFAULT_NEXUS_MENTORIA_TAB_NAME,
  getNexusMentoriaTabLabel,
} from '../../../../../services/nexusService';

interface ClassIdentityFormProps {
  data: Partial<Class>;
  onChange: (updates: Partial<Class>) => void;
  onBannerDesktopChange?: (file: File) => void;
  onBannerTabletChange?: (file: File) => void;
  onBannerMobileChange?: (file: File) => void;
}

export const ClassIdentityForm: React.FC<ClassIdentityFormProps> = ({ 
  data, 
  onChange,
  onBannerDesktopChange,
  onBannerTabletChange,
  onBannerMobileChange
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bannerDesktopRef = useRef<HTMLInputElement>(null);
  const bannerTabletRef = useRef<HTMLInputElement>(null);
  const bannerMobileRef = useRef<HTMLInputElement>(null);

  const [categories, setCategories] = useState<MetadataItem[]>([]);
  const [subcategories, setSubcategories] = useState<MetadataItem[]>([]);
  const [organizations, setOrganizations] = useState<MetadataItem[]>([]);
  const [simulatedClasses, setSimulatedClasses] = useState<SimulatedClass[]>([]);
  const [masterClasses, setMasterClasses] = useState<Class[]>([]);
  const [onlineCourses, setOnlineCourses] = useState<OnlineCourse[]>([]);

  useEffect(() => {
    const fetchMetadata = async () => {
      try {
        const [cats, subs, orgs, simClasses, allClasses, courses] = await Promise.all([
          classMetadataService.getCategories(),
          classMetadataService.getSubcategories(),
          classMetadataService.getOrganizations(),
          getSimulatedClasses(),
          classService.getClasses(),
          courseService.getCourses()
        ]);
        setCategories(cats);
        setSubcategories(subs);
        setOrganizations(orgs);
        setSimulatedClasses(simClasses);
        setMasterClasses(allClasses.filter(c => c.isMasterClass && c.id !== data.id));
        setOnlineCourses(courses);
      } catch (error) {
        console.error("Error fetching metadata:", error);
      }
    };
    fetchMetadata();
  }, [data.id]);

  // Handle inheritance when masterClassId changes
  useEffect(() => {
    if (data.masterClassId && masterClasses.length > 0) {
      const master = masterClasses.find(c => c.id === data.masterClassId);
      if (master) {
        // Inherit identity and metadata fields as requested
        onChange({
          coverImage: master.coverImage,
          bannerUrlDesktop: master.bannerUrlDesktop,
          bannerUrlMobile: master.bannerUrlMobile,
          bannerUrlTablet: master.bannerUrlTablet,
          type: master.type,
          modality: master.modality,
          concursoStatus: master.concursoStatus,
          bancaName: master.bancaName,
          examDate: master.examDate,
          examShift: master.examShift,
          category: master.category,
          subcategory: master.subcategory,
          organization: master.organization,
          linkedSimulatedId: master.linkedSimulatedId,
          hasRecordings: master.hasRecordings
        });
      }
    }
  }, [data.masterClassId, masterClasses]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        onChange({ coverImage: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleBannerDesktopUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (onBannerDesktopChange) onBannerDesktopChange(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        onChange({ bannerUrlDesktop: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleBannerMobileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (onBannerMobileChange) onBannerMobileChange(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        onChange({ bannerUrlMobile: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleBannerTabletUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (onBannerTabletChange) onBannerTabletChange(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        onChange({ bannerUrlTablet: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange({ coverImage: '' });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveBannerDesktop = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange({ bannerUrlDesktop: '' });
    if (onBannerDesktopChange) onBannerDesktopChange(undefined as any);
    if (bannerDesktopRef.current) bannerDesktopRef.current.value = '';
  };

  const handleRemoveBannerTablet = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange({ bannerUrlTablet: '' });
    if (onBannerTabletChange) onBannerTabletChange(undefined as any);
    if (bannerTabletRef.current) bannerTabletRef.current.value = '';
  };

  const handleRemoveBannerMobile = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange({ bannerUrlMobile: '' });
    if (onBannerMobileChange) onBannerMobileChange(undefined as any);
    if (bannerMobileRef.current) bannerMobileRef.current.value = '';
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-left-4 duration-500">
      <div className="flex items-center gap-2 mb-4 pb-2 border-b border-zinc-800">
        <FileText className="w-5 h-5 text-brand-red" />
        <h3 className="text-lg font-bold text-white uppercase">Identidade da Turma</h3>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Nome da Turma */}
        <div className="col-span-2">
          <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Nome da Turma *</label>
          <input
            type="text"
            value={data.name || ''}
            onChange={(e) => onChange({ name: e.target.value })}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-brand-red transition-colors placeholder-zinc-600"
            placeholder="Ex: Turma Elite PC-AC 2026"
          />
        </div>

        {/* Configuração de Hierarquia */}
        <div className="col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-zinc-800">
          <div>
            <label className="block text-xs font-bold text-zinc-400 uppercase mb-2 flex items-center gap-2">
              <GitMerge className="w-4 h-4 text-brand-red" />
              Esta é uma Turma Mãe?
            </label>
            <div 
              onClick={() => onChange({ isMasterClass: !data.isMasterClass, masterClassId: undefined })}
              className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-all ${
                data.isMasterClass 
                  ? 'bg-brand-red/10 border-brand-red/30' 
                  : 'bg-zinc-800 border-zinc-700 hover:border-zinc-600'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className={`p-1.5 rounded-md ${data.isMasterClass ? 'bg-brand-red text-white' : 'bg-zinc-700 text-zinc-400'}`}>
                  <GitMerge className="w-4 h-4" />
                </div>
                <div>
                  <span className={`block text-xs font-bold uppercase ${data.isMasterClass ? 'text-white' : 'text-zinc-300'}`}>
                    {data.isMasterClass ? 'Sim, é Turma Mãe' : 'Não, é Turma Normal/Filha'}
                  </span>
                </div>
              </div>
              <div className={`w-10 h-5 rounded-full p-1 transition-colors ${data.isMasterClass ? 'bg-brand-red' : 'bg-zinc-600'}`}>
                <div className={`w-3 h-3 bg-white rounded-full shadow-sm transition-transform ${data.isMasterClass ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </div>
            <p className="text-[10px] text-zinc-500 mt-1 uppercase">
              Turmas mãe servem como base de conteúdo para outras turmas.
            </p>
          </div>

          {!data.isMasterClass && (
            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-2 flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-blue-500" />
                Vincular a uma Turma Mãe
              </label>
              <select
                value={data.masterClassId || ''}
                onChange={(e) => onChange({ masterClassId: e.target.value || undefined })}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-red transition-colors appearance-none"
              >
                <option value="">Nenhuma (Turma Independente)</option>
                {masterClasses.map((master) => (
                  <option key={master.id} value={master.id}>{master.name}</option>
                ))}
              </select>
              <p className="text-[10px] text-zinc-500 mt-1 uppercase">
                A turma filha compartilhará o ambiente de ensino da turma mãe selecionada.
              </p>
            </div>
          )}
        </div>

        {/* Ativar Estudo Guiado */}
        <div className="col-span-2 p-4 bg-amber-950/20 border border-amber-500/30 rounded-xl flex items-center justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-amber-400 font-bold text-sm uppercase">
              🎯 Ativar Estudo Guiado nesta Turma
            </div>
            <p className="text-xs text-zinc-400">
              Desbloqueia a inclusão de metas (aulas Panda, PDFs, questões, lei seca, flashcards IA e resumos) diretamente no cronograma de estudos da turma presencial.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChange({ isGuidedStudyEnabled: !data.isGuidedStudyEnabled })}
            className={`w-12 h-6 rounded-full p-1 transition-colors shrink-0 ml-4 ${data.isGuidedStudyEnabled ? 'bg-amber-500' : 'bg-zinc-700'}`}
          >
            <div className={`w-4 h-4 bg-white rounded-full shadow-md transition-transform ${data.isGuidedStudyEnabled ? 'translate-x-6' : 'translate-x-0'}`} />
          </button>
        </div>

        {/* Capa da Turma */}
        <div className="col-span-2">
          <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Imagem de Capa (474x1000)</label>
          <div 
            onClick={() => fileInputRef.current?.click()}
            className={`relative border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center transition-all cursor-pointer group overflow-hidden ${
              data.coverImage 
                ? 'border-brand-red/50 bg-zinc-900' 
                : 'border-zinc-700 text-zinc-500 hover:border-brand-red/50 hover:bg-zinc-800/50'
            }`}
            style={{ minHeight: '200px' }}
          >
            {data.coverImage ? (
              <>
                <img 
                  src={data.coverImage} 
                  alt="Capa da Turma" 
                  className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:opacity-30 transition-opacity"
                />
                <div className="relative z-10 flex flex-col items-center">
                  <button 
                    onClick={handleRemoveImage}
                    className="mb-2 p-2 bg-red-500/20 text-red-500 rounded-full hover:bg-red-500 hover:text-white transition-colors"
                  >
                    <X className="w-6 h-6" />
                  </button>
                  <span className="text-xs font-bold text-white uppercase tracking-wider">Alterar Imagem</span>
                </div>
              </>
            ) : (
              <>
                <Upload className="w-8 h-8 mb-2 group-hover:text-brand-red transition-colors" />
                <span className="text-xs font-medium">Clique para fazer upload ou arraste a imagem</span>
                <span className="text-[10px] mt-1 text-zinc-600">Formatos: JPG, PNG (Max 2MB)</span>
              </>
            )}
            <input 
              type="file" 
              accept="image/*" 
              className="hidden" 
              ref={fileInputRef} 
              onChange={handleImageUpload} 
            />
          </div>
        </div>

        {/* Banners Section */}
        <div className="col-span-2 grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-zinc-800">
           {/* Banner Desktop */}
           <div>
            <label className="block text-xs font-bold text-zinc-400 uppercase mb-1 flex items-center gap-2">
              <Monitor className="w-4 h-4" />
              Banner Desktop (Horizontal)
            </label>
            <div 
              onClick={() => bannerDesktopRef.current?.click()}
              className={`relative border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center transition-all cursor-pointer group overflow-hidden h-40 ${
                data.bannerUrlDesktop 
                  ? 'border-brand-red/50 bg-zinc-900' 
                  : 'border-zinc-700 text-zinc-500 hover:border-brand-red/50 hover:bg-zinc-800/50'
              }`}
            >
              {data.bannerUrlDesktop ? (
                <>
                  <img 
                    src={data.bannerUrlDesktop} 
                    alt="Banner Desktop" 
                    className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:opacity-30 transition-opacity"
                  />
                  <div className="relative z-10 flex flex-col items-center">
                    <button 
                      onClick={handleRemoveBannerDesktop}
                      className="mb-1 p-1.5 bg-red-500/20 text-red-500 rounded-full hover:bg-red-500 hover:text-white transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <span className="text-[10px] font-bold text-white uppercase tracking-wider">Alterar</span>
                  </div>
                </>
              ) : (
                <>
                  <ImageIcon className="w-6 h-6 mb-2 group-hover:text-brand-red transition-colors" />
                  <span className="text-[10px] font-medium text-center">Upload Banner Horizontal</span>
                  <span className="text-[9px] text-zinc-600 mt-1 uppercase font-bold">Recomendado: 1920x1080 (16:9)</span>
                </>
              )}
              <input 
                type="file" 
                accept="image/*" 
                className="hidden" 
                ref={bannerDesktopRef} 
                onChange={handleBannerDesktopUpload} 
              />
            </div>
          </div>

          {/* Banner Tablet */}
          <div>
            <label className="block text-xs font-bold text-zinc-400 uppercase mb-1 flex items-center gap-2">
              <Monitor className="w-4 h-4" />
              Banner Tablet (Horizontal)
            </label>
            <div 
              onClick={() => bannerTabletRef.current?.click()}
              className={`relative border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center transition-all cursor-pointer group overflow-hidden h-40 ${
                data.bannerUrlTablet 
                  ? 'border-brand-red/50 bg-zinc-900' 
                  : 'border-zinc-700 text-zinc-500 hover:border-brand-red/50 hover:bg-zinc-800/50'
              }`}
            >
              {data.bannerUrlTablet ? (
                <>
                  <img 
                    src={data.bannerUrlTablet} 
                    alt="Banner Tablet" 
                    className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:opacity-30 transition-opacity"
                  />
                  <div className="relative z-10 flex flex-col items-center">
                    <button 
                      onClick={handleRemoveBannerTablet}
                      className="mb-1 p-1.5 bg-red-500/20 text-red-500 rounded-full hover:bg-red-500 hover:text-white transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <span className="text-[10px] font-bold text-white uppercase tracking-wider">Alterar</span>
                  </div>
                </>
              ) : (
                <>
                  <ImageIcon className="w-6 h-6 mb-2 group-hover:text-brand-red transition-colors" />
                  <span className="text-[10px] font-medium text-center">Upload Banner Tablet</span>
                  <span className="text-[9px] text-zinc-600 mt-1 uppercase font-bold">Recomendado: 1920x1080 (16:9)</span>
                </>
              )}
              <input 
                type="file" 
                accept="image/*" 
                className="hidden" 
                ref={bannerTabletRef} 
                onChange={handleBannerTabletUpload} 
              />
            </div>
          </div>

          {/* Banner Mobile */}
          <div>
            <label className="block text-xs font-bold text-zinc-400 uppercase mb-1 flex items-center gap-2">
              <Smartphone className="w-4 h-4" />
              Banner Mobile (Vertical)
            </label>
            <div 
              onClick={() => bannerMobileRef.current?.click()}
              className={`relative border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center transition-all cursor-pointer group overflow-hidden h-40 ${
                data.bannerUrlMobile 
                  ? 'border-brand-red/50 bg-zinc-900' 
                  : 'border-zinc-700 text-zinc-500 hover:border-brand-red/50 hover:bg-zinc-800/50'
              }`}
            >
              {data.bannerUrlMobile ? (
                <>
                  <img 
                    src={data.bannerUrlMobile} 
                    alt="Banner Mobile" 
                    className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:opacity-30 transition-opacity"
                  />
                  <div className="relative z-10 flex flex-col items-center">
                    <button 
                      onClick={handleRemoveBannerMobile}
                      className="mb-1 p-1.5 bg-red-500/20 text-red-500 rounded-full hover:bg-red-500 hover:text-white transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <span className="text-[10px] font-bold text-white uppercase tracking-wider">Alterar</span>
                  </div>
                </>
              ) : (
                <>
                  <ImageIcon className="w-6 h-6 mb-2 group-hover:text-brand-red transition-colors" />
                  <span className="text-[10px] font-medium text-center">Upload Banner Vertical</span>
                  <span className="text-[9px] text-zinc-600 mt-1 uppercase font-bold">Recomendado: 1080x1350 (4:5)</span>
                </>
              )}
              <input 
                type="file" 
                accept="image/*" 
                className="hidden" 
                ref={bannerMobileRef} 
                onChange={handleBannerMobileUpload} 
              />
            </div>
          </div>
        </div>

        {/* Tipo da Turma */}
        <div>
          <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Tipo da Turma *</label>
          <div className="grid grid-cols-2 gap-2 bg-zinc-800 p-1 rounded-lg border border-zinc-700">
            <button
              type="button"
              onClick={() => onChange({ type: 'PRE_EDITAL' })}
              className={`py-2 px-4 rounded-md text-xs font-bold uppercase transition-all ${
                data.type === 'PRE_EDITAL'
                  ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-700'
              }`}
            >
              Pré-Edital
            </button>
            <button
              type="button"
              onClick={() => onChange({ type: 'POS_EDITAL' })}
              className={`py-2 px-4 rounded-md text-xs font-bold uppercase transition-all ${
                data.type === 'POS_EDITAL'
                  ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-700'
              }`}
            >
              Pós-Edital
            </button>
          </div>
        </div>

        {/* Modalidade */}
        <div>
          <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Modalidade *</label>
          <div className="grid grid-cols-2 gap-2 bg-zinc-800 p-1 rounded-lg border border-zinc-700">
            <button
              type="button"
              onClick={() => onChange({ modality: 'REGULAR' })}
              className={`py-2 px-4 rounded-md text-xs font-bold uppercase transition-all ${
                data.modality === 'REGULAR'
                  ? 'bg-zinc-600 text-white shadow-lg'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-700'
              }`}
            >
              Regular
            </button>
            <button
              type="button"
              onClick={() => onChange({ modality: 'INTENSIVO' })}
              className={`py-2 px-4 rounded-md text-xs font-bold uppercase transition-all ${
                data.modality === 'INTENSIVO'
                  ? 'bg-brand-red text-white shadow-lg shadow-red-900/20'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-700'
              }`}
            >
              Intensivo
            </button>
          </div>
        </div>

        {/* Status do Concurso */}
        <div className="col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-zinc-800 pt-6 mt-2">
          <div className="col-span-2 md:col-span-1">
            <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Status do Concurso</label>
            <select 
              value={data.concursoStatus || 'SEM_PREVISAO'} 
              onChange={(e) => {
                const newStatus = e.target.value as any;
                const updates: Partial<Class> = { concursoStatus: newStatus };
                
                // Limpar dados residuais
                if (newStatus !== 'BANCA_CONTRATADA') {
                  updates.bancaName = '';
                }
                if (newStatus !== 'EDITAL_ABERTO') {
                  updates.examDate = '';
                  updates.examShift = undefined;
                }
                
                onChange(updates);
              }}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-red transition-colors appearance-none"
            >
              <option value="SEM_PREVISAO">Sem Previsão</option>
              <option value="COMISSAO_FORMADA">Comissão Formada</option>
              <option value="AUTORIZADO">Autorizado</option>
              <option value="BANCA_CONTRATADA">Banca Contratada</option>
              <option value="EDITAL_ABERTO">Edital Aberto</option>
              <option value="CONCURSO_SUSPENSO">Concurso Suspenso</option>
            </select>
          </div>

          {data.concursoStatus === 'BANCA_CONTRATADA' && (
            <div className="col-span-2 md:col-span-1">
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Nome da Banca</label>
              <input 
                type="text" 
                placeholder="Ex: CEBRASPE, FGV..."
                value={data.bancaName || ''}
                onChange={(e) => onChange({ bancaName: e.target.value })}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-red transition-colors placeholder-zinc-600"
              />
            </div>
          )}

          {data.concursoStatus === 'EDITAL_ABERTO' && (
            <div className="col-span-2 md:col-span-1 grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Data da Prova</label>
                <input 
                  type="date" 
                  value={data.examDate || ''}
                  onChange={(e) => onChange({ examDate: e.target.value })}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-red transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">Turno da Prova</label>
                <select 
                  value={data.examShift || 'MANHÃ'}
                  onChange={(e) => onChange({ examShift: e.target.value as any })}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-red transition-colors appearance-none"
                >
                  <option value="MANHÃ">Manhã</option>
                  <option value="TARDE">Tarde</option>
                  <option value="NOITE">Noite</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Classificação da Turma */}
        <div className="col-span-2 grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-zinc-800 pt-6 mt-2">
          {/* Categoria */}
          <div>
            <label className="block text-xs font-bold text-zinc-400 uppercase mb-1 flex items-center gap-1">
              <Filter className="w-3 h-3" /> Categoria
            </label>
            <select
              value={data.category || ''}
              onChange={(e) => onChange({ category: e.target.value })}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-red transition-colors appearance-none"
            >
              <option value="">Selecione...</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.name}>{cat.name}</option>
              ))}
            </select>
          </div>

          {/* Subcategoria */}
          <div>
            <label className="block text-xs font-bold text-zinc-400 uppercase mb-1 flex items-center gap-1">
              <Layers className="w-3 h-3" /> Subcategoria
            </label>
            <select
              value={data.subcategory || ''}
              onChange={(e) => onChange({ subcategory: e.target.value })}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-red transition-colors appearance-none"
            >
              <option value="">Selecione...</option>
              {subcategories.map((sub) => (
                <option key={sub.id} value={sub.name}>{sub.name}</option>
              ))}
            </select>
          </div>

          {/* Órgão */}
          <div>
            <label className="block text-xs font-bold text-zinc-400 uppercase mb-1 flex items-center gap-1">
              <Building2 className="w-3 h-3" /> Órgão
            </label>
            <select
              value={data.organization || ''}
              onChange={(e) => onChange({ organization: e.target.value })}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-red transition-colors appearance-none"
            >
              <option value="">Selecione...</option>
              {organizations.map((org) => (
                <option key={org.id} value={org.name}>{org.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Gravações */}
        <div className="col-span-2">
          <div 
            onClick={() => onChange({ hasRecordings: !data.hasRecordings })}
            className={`flex items-center justify-between p-4 rounded-xl border cursor-pointer transition-all ${
              data.hasRecordings 
                ? 'bg-brand-red/10 border-brand-red/30' 
                : 'bg-zinc-800 border-zinc-700 hover:border-zinc-600'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg ${data.hasRecordings ? 'bg-brand-red text-white' : 'bg-zinc-700 text-zinc-400'}`}>
                <Video className="w-5 h-5" />
              </div>
              <div>
                <span className={`block text-sm font-bold uppercase ${data.hasRecordings ? 'text-white' : 'text-zinc-300'}`}>
                  Gravações da Sala de Aula
                </span>
                <span className="text-xs text-zinc-500">
                  Habilita pagamento de comissão extra para professores
                </span>
              </div>
            </div>
            <div className={`w-12 h-6 rounded-full p-1 transition-colors ${data.hasRecordings ? 'bg-brand-red' : 'bg-zinc-600'}`}>
              <div className={`w-4 h-4 bg-white rounded-full shadow-sm transition-transform ${data.hasRecordings ? 'translate-x-6' : 'translate-x-0'}`} />
            </div>
          </div>
        </div>

        {/* Turma de FINAL DE SEMANA */}
        <div className="col-span-2">
          <div 
            onClick={() => onChange({ isWeekendOnly: !data.isWeekendOnly })}
            className={`flex items-center justify-between p-4 rounded-xl border cursor-pointer transition-all ${
              data.isWeekendOnly 
                ? 'bg-brand-red/10 border-brand-red/30' 
                : 'bg-zinc-800 border-zinc-700 hover:border-zinc-600'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg ${data.isWeekendOnly ? 'bg-brand-red text-white' : 'bg-zinc-700 text-zinc-400'}`}>
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <span className={`block text-sm font-bold uppercase ${data.isWeekendOnly ? 'text-white' : 'text-zinc-300'}`}>
                  Turma de FINAL DE SEMANA
                </span>
                <span className="text-xs text-zinc-500">
                  Habilita o calendário e cronograma exclusivo focado apenas nos finais de semana
                </span>
              </div>
            </div>
            <div className={`w-12 h-6 rounded-full p-1 transition-colors ${data.isWeekendOnly ? 'bg-brand-red' : 'bg-zinc-600'}`}>
              <div className={`w-4 h-4 bg-white rounded-full shadow-sm transition-transform ${data.isWeekendOnly ? 'translate-x-6' : 'translate-x-0'}`} />
            </div>
          </div>
        </div>

        {/* Cruzamento de Produtos */}
        <div className="col-span-2 border-t border-zinc-800 pt-6">
          <label className="block text-xs font-bold text-zinc-400 uppercase mb-1 flex items-center gap-2">
            <Layers className="w-4 h-4 text-yellow-500" />
            Turma de Simulados Vinculada
          </label>
          <select
            value={data.linkedSimulatedId || ''}
            onChange={(e) => onChange({ linkedSimulatedId: e.target.value || null })}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-red transition-colors appearance-none"
          >
            <option value="">Nenhum simulado vinculado</option>
            {simulatedClasses.map((cls) => (
              <option key={cls.id} value={cls.id}>{cls.title}</option>
            ))}
          </select>
          <p className="text-[10px] text-zinc-500 mt-1 uppercase">
            Ao vincular, uma aba &quot;SIMULADOS&quot; será ativada na área do aluno desta turma.
          </p>
        </div>

        {/* Curso Online Vinculado */}
        <div className="col-span-2 border-t border-zinc-800 pt-6">
          <label className="block text-xs font-bold text-zinc-400 uppercase mb-1 flex items-center gap-2">
            <Video className="w-4 h-4 text-brand-red" />
            Vincular Curso Online
          </label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <select
                value={data.linkedCourseId || ''}
                onChange={(e) => onChange({ linkedCourseId: e.target.value || null })}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-red transition-colors appearance-none"
              >
                <option value="">Nenhum curso vinculado</option>
                {onlineCourses.map((course) => (
                  <option key={course.id} value={course.id}>{course.title}</option>
                ))}
              </select>
            </div>
            {data.linkedCourseId && (
              <div>
                <input 
                  type="text"
                  placeholder="Nome Principal do Curso (Ex: CURSO ONLINE)"
                  value={data.linkedCourseTabLabel || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const currentTabs = data.linkedCourseSharedTabs || {};
                    onChange({ 
                      linkedCourseTabLabel: val,
                      linkedCourseSharedTabs: {
                        ...currentTabs,
                        modules: {
                          enabled: currentTabs.modules?.enabled !== false,
                          label: val
                        }
                      }
                    });
                  }}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-red transition-colors placeholder-zinc-600 uppercase font-bold"
                />
              </div>
            )}
          </div>
          
          {data.linkedCourseId && (
            <div className="mt-4 bg-zinc-900/40 border border-zinc-800 rounded-xl p-4 space-y-4">
              <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider block">
                Escolha quais abas compartilhar e defina os nomes de exibição na área do aluno:
              </span>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Módulos do Curso */}
                <div className="space-y-2 p-3 bg-zinc-900/60 rounded-lg border border-zinc-800">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox"
                      checked={data.linkedCourseSharedTabs?.modules?.enabled !== false}
                      onChange={(e) => {
                        const currentTabs = data.linkedCourseSharedTabs || {};
                        onChange({
                          linkedCourseSharedTabs: {
                            ...currentTabs,
                            modules: {
                              enabled: e.target.checked,
                              label: currentTabs.modules?.label || data.linkedCourseTabLabel || 'MÓDULOS DO CURSO'
                            }
                          }
                        });
                      }}
                      className="rounded border-zinc-700 bg-zinc-800 text-brand-red focus:ring-brand-red h-4 w-4"
                    />
                    <span className="text-xs font-bold text-white uppercase">Módulos do Curso</span>
                  </label>
                  <input 
                    type="text"
                    placeholder="Nome da Aba"
                    value={data.linkedCourseSharedTabs?.modules?.label ?? data.linkedCourseTabLabel ?? 'MÓDULOS DO CURSO'}
                    onChange={(e) => {
                      const currentTabs = data.linkedCourseSharedTabs || {};
                      const val = e.target.value;
                      onChange({
                        linkedCourseTabLabel: val,
                        linkedCourseSharedTabs: {
                          ...currentTabs,
                          modules: {
                            enabled: currentTabs.modules?.enabled !== false,
                            label: val
                          }
                        }
                      });
                    }}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-brand-red transition-colors placeholder-zinc-600 uppercase font-bold"
                  />
                </div>

                {/* Edital Verticalizado */}
                <div className="space-y-2 p-3 bg-zinc-900/60 rounded-lg border border-zinc-800">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox"
                      checked={!!data.linkedCourseSharedTabs?.edital?.enabled}
                      onChange={(e) => {
                        const currentTabs = data.linkedCourseSharedTabs || {};
                        onChange({
                          linkedCourseSharedTabs: {
                            ...currentTabs,
                            edital: {
                              enabled: e.target.checked,
                              label: currentTabs.edital?.label || 'EDITAL VERTICALIZADO'
                            }
                          }
                        });
                      }}
                      className="rounded border-zinc-700 bg-zinc-800 text-brand-red focus:ring-brand-red h-4 w-4"
                    />
                    <span className="text-xs font-bold text-white uppercase">Edital Verticalizado</span>
                  </label>
                  <input 
                    type="text"
                    placeholder="Nome da Aba"
                    value={data.linkedCourseSharedTabs?.edital?.label || 'EDITAL VERTICALIZADO'}
                    onChange={(e) => {
                      const currentTabs = data.linkedCourseSharedTabs || {};
                      onChange({
                        linkedCourseSharedTabs: {
                          ...currentTabs,
                          edital: {
                            enabled: !!currentTabs.edital?.enabled,
                            label: e.target.value
                          }
                        }
                      });
                    }}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-brand-red transition-colors placeholder-zinc-600 uppercase font-bold"
                  />
                </div>

                {/* Eventos ao Vivo */}
                <div className="space-y-2 p-3 bg-zinc-900/60 rounded-lg border border-zinc-800">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox"
                      checked={!!data.linkedCourseSharedTabs?.live?.enabled}
                      onChange={(e) => {
                        const currentTabs = data.linkedCourseSharedTabs || {};
                        onChange({
                          linkedCourseSharedTabs: {
                            ...currentTabs,
                            live: {
                              enabled: e.target.checked,
                              label: currentTabs.live?.label || 'EVENTOS AO VIVO'
                            }
                          }
                        });
                      }}
                      className="rounded border-zinc-700 bg-zinc-800 text-brand-red focus:ring-brand-red h-4 w-4"
                    />
                    <span className="text-xs font-bold text-white uppercase">Eventos ao Vivo</span>
                  </label>
                  <input 
                    type="text"
                    placeholder="Nome da Aba"
                    value={data.linkedCourseSharedTabs?.live?.label || 'EVENTOS AO VIVO'}
                    onChange={(e) => {
                      const currentTabs = data.linkedCourseSharedTabs || {};
                      onChange({
                        linkedCourseSharedTabs: {
                          ...currentTabs,
                          live: {
                            enabled: !!currentTabs.live?.enabled,
                            label: e.target.value
                          }
                        }
                      });
                    }}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-brand-red transition-colors placeholder-zinc-600 uppercase font-bold"
                  />
                </div>
              </div>
            </div>
          )}

          <p className="text-[10px] text-zinc-500 mt-1 uppercase">
            Ao vincular, as abas selecionadas serão ativadas na área do aluno desta turma com o conteúdo do curso selecionado.
          </p>
        </div>

        {/* Automação de Contratos (Autentique) */}
        <AutentiqueIntegrationFields data={data} onChange={onChange} />

        {/* Integração Assistente NEXUS */}
        <div className="col-span-2 space-y-4">
          <NexusIntegrationFields
            acessoNexus={data.acesso_nexus}
            nexusProjetosIds={data.nexus_projetos_ids}
            turmaSimuladosNexusId={data.turma_simulados_nexus_id}
            nexusAccessMode={data.nexusAccessMode}
            nexusUpsellProductId={data.nexusUpsellProductId}
            nexusExcludeFromFreePass={data.nexusExcludeFromFreePass}
            nexusVslPandaUrl={data.nexusVslPandaUrl}
            simulatedClasses={simulatedClasses}
            onChange={(nexusUpdates) =>
              onChange({
                ...nexusUpdates,
                ...(nexusUpdates.acesso_nexus === false ? { mentoriaTabEnabled: false } : {}),
              })
            }
          />

          {/* Visibilidade das Abas Nativas & Prévia das Abas */}
          <div className="rounded-xl bg-[#0C0D10] border border-white/[0.08] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="z-kicker">VISIBILIDADE DAS ABAS NATIVAS &amp; PRÉVIA DAS ABAS</span>
            </div>

            {/* Prévia das Abas da Turma */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 z-scrollbar">
              {[
                { key: 'schedule', label: 'CRONOGRAMA', nexus: false },
                { key: 'planning', label: 'PLANEJAMENTO', nexus: false },
                { key: 'teaching', label: 'ÁREA DE ENSINO', nexus: false },
                ...(data.acesso_nexus && data.mentoriaTabEnabled
                  ? [
                      {
                        key: 'mentoria',
                        label: getNexusMentoriaTabLabel(data),
                        nexus: true,
                      },
                    ]
                  : []),
                { key: 'live', label: 'EVENTOS AO VIVO', nexus: false },
                ...(data.linkedSimulatedId
                  ? [{ key: 'simulados', label: 'SIMULADOS', nexus: false }]
                  : []),
              ].map((tab) => (
                <div
                  key={tab.key}
                  className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider whitespace-nowrap border flex items-center gap-1.5 shrink-0 ${
                    tab.nexus
                      ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                      : 'bg-[#12141A] border-white/[0.08] text-[#A1A1AA]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.nexus && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[8px] font-black">
                      NEXUS
                    </span>
                  )}
                </div>
              ))}
            </div>

            <MentoriaTabConfigCard
              acessoNexus={Boolean(data.acesso_nexus)}
              enabled={Boolean(data.mentoriaTabEnabled)}
              tabName={data.mentoriaTabName || DEFAULT_NEXUS_MENTORIA_TAB_NAME}
              onChange={(updates) => onChange(updates)}
              compact
            />
          </div>
        </div>

        {/* SEGURANÇA E FREE PASS */}
        <div className="col-span-2 bg-[#1a1d24] p-4 rounded-xl border border-zinc-800 space-y-4">
          <h3 className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Segurança, Rascunho e Passe Livre (Free Pass)</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Status de Publicação</label>
              <select
                value={data.isBlocked ? 'blocked' : (data.published !== false ? 'published' : 'draft')}
                onChange={e => {
                  const val = e.target.value;
                  if (val === 'blocked') {
                    onChange({ published: true, isBlocked: true });
                  } else if (val === 'published') {
                    onChange({ published: true, isBlocked: false });
                  } else {
                    onChange({ published: false, isBlocked: false });
                  }
                }}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-xs text-white focus:border-brand-red outline-none uppercase font-bold cursor-pointer"
              >
                <option value="published">PUBLICADO (Visível para alunos)</option>
                <option value="draft">RASCUNHO (Oculto / Teste)</option>
                <option value="blocked">BLOQUEADO (Em produção - Exibe cadeado)</option>
              </select>
            </div>

            {data.isBlocked && (
              <div className="col-span-full mt-2">
                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Data de Liberação / Desbloqueio (Opcional)</label>
                <input
                  type="date"
                  value={data.unlockDate || ''}
                  onChange={e => onChange({ unlockDate: e.target.value })}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-xs text-white focus:border-brand-red outline-none"
                />
                <p className="text-[9px] text-zinc-500 mt-1">Data exibida junto ao card bloqueado para informar os alunos quando será liberado.</p>
              </div>
            )}

            <div className="flex items-center pt-5">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!data.excludeFromFreePass}
                  onChange={e => onChange({ excludeFromFreePass: e.target.checked })}
                  className="w-4 h-4 rounded border-zinc-700 bg-zinc-950 text-brand-red focus:ring-brand-red"
                />
                <span className="text-[10px] font-bold text-white uppercase tracking-wider">Excluir do Free Pass (Passe Livre)</span>
              </label>
            </div>

            <div className="col-span-full">
              <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Lista Branca de E-mails para Rascunho (Whitelist)</label>
              <input
                type="text"
                value={Array.isArray(data.draftWhitelist) ? data.draftWhitelist.join(', ') : ''}
                onChange={e => onChange({ draftWhitelist: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-xs text-white focus:border-brand-red outline-none font-medium"
                placeholder="email1@teste.com, email2@teste.com"
              />
              <p className="text-[9px] text-zinc-500 mt-1">E-mails separados por vírgula que poderão visualizar esta turma mesmo estando em modo Rascunho.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
