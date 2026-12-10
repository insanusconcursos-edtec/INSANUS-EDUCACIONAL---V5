import React, { useState } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { 
  LogOut, Maximize2, Layout, GraduationCap, PlayCircle, Home, Video, 
  ChevronDown, Map, ClipboardList, MonitorPlay, Users, Radio, Snowflake
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { SystemLogo } from '../../common/SystemLogo';
import { NotificationBell } from '../NotificationBell';
import { useChristmasTheme } from '../../common/ChristmasSnowOverlay';

const StudentHeader: React.FC = () => {
  const { logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { enabled: christmasEnabled, toggle: toggleChristmas } = useChristmasTheme();

  // Detect Context
  const isHomeContext = location.pathname.includes('/app/home');
  const isSimulatedContext = location.pathname.includes('/app/simulated');
  const isCoursesContext = location.pathname.includes('/app/courses');
  const isPresentialContext = location.pathname.includes('/app/presential');
  const isLiveEventsContext = location.pathname.includes('/app/eventos-ao-vivo');
  const isPlanContext = !isHomeContext && !isSimulatedContext && !isCoursesContext && !isPresentialContext && !isLiveEventsContext;

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((e) => console.log(e));
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  };

  const navItems = [
    { path: '/app/home', label: 'HOME', icon: Home, active: isHomeContext },
    { path: '/app/dashboard', label: 'PLANOS', icon: Layout, active: isPlanContext },
    { path: '/app/simulated', label: 'SIMULADOS', icon: GraduationCap, active: isSimulatedContext },
    { path: '/app/courses', label: 'CURSOS', icon: PlayCircle, active: isCoursesContext },
    { path: '/app/presential', label: 'PRESENCIAL', icon: GraduationCap, active: isPresentialContext },
    { path: '/app/eventos-ao-vivo', label: 'AO VIVO', icon: Video, active: isLiveEventsContext },
  ];

  return (
    <header className="h-auto lg:h-16 w-full bg-[#050507]/85 backdrop-blur-xl border-b border-white/[0.07] sticky top-0 z-50">
      
      {/* 1. LAYOUT DESKTOP (Uma linha integrada) */}
      <div className="hidden lg:flex w-full h-16 items-center justify-between gap-4 px-6">
        {/* ESQUERDA: LOGO */}
        <div className="flex items-center gap-2 select-none shrink-0">
          <SystemLogo />
        </div>

        {/* CENTRO: PÍLULA DE NAVEGAÇÃO DESKTOP */}
        <nav
          aria-label="Navegação principal"
          className="flex items-center gap-1 bg-[#0C0D10]/90 p-1 rounded-xl border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] mx-2"
        >
          {navItems.map((item, idx) => {
            const Icon = item.icon;
            return (
              <React.Fragment key={item.path}>
                {idx > 0 && <div className="w-px h-3.5 bg-white/[0.08]" />}
                <Link
                  to={item.path}
                  className={`
                    relative flex items-center gap-2 px-3.5 xl:px-4 h-8 rounded-lg text-[11px] uppercase tracking-[0.08em] transition-all duration-200 whitespace-nowrap
                    ${item.active
                      ? 'bg-red-600 text-white font-semibold shadow-sm'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.05] font-medium'}
                  `}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              </React.Fragment>
            );
          })}
        </nav>

        {/* DIREITA: UTILITÁRIOS ALINHADOS NA MESMA ALTURA (h-8) */}
        <div className="flex items-center gap-1.5 justify-end shrink-0">
          <button
            type="button"
            onClick={toggleChristmas}
            aria-label={christmasEnabled ? 'Desativar clima natalino' : 'Ativar clima natalino'}
            aria-pressed={christmasEnabled}
            title={christmasEnabled ? 'Clima natalino ativo (clique para desativar)' : 'Ativar clima natalino'}
            className={`z-btn-ghost !min-h-[32px] h-8 w-8 !p-0 rounded-lg transition-colors ${
              christmasEnabled
                ? '!text-zinc-100 !bg-white/[0.07] !border-white/[0.12]'
                : '!text-zinc-500 hover:!text-zinc-200'
            }`}
          >
            <Snowflake className="w-3.5 h-3.5" />
          </button>

          <NotificationBell />

          <button
            type="button"
            onClick={toggleFullScreen}
            className="z-btn-ghost !min-h-[32px] h-8 !px-2.5 rounded-lg !text-[11px] !font-semibold !text-zinc-400 hover:!text-white uppercase tracking-[0.06em] whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            <span className="whitespace-nowrap">Tela Cheia</span>
          </button>

          <div className="h-4 w-px bg-white/[0.08] mx-0.5" />

          <button
            type="button"
            onClick={logout}
            className="z-btn-ghost !min-h-[32px] h-8 !px-2.5 rounded-lg !text-[11px] !font-semibold !text-zinc-400 hover:!text-red-400 uppercase tracking-[0.06em] whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span className="whitespace-nowrap">Sair</span>
          </button>
        </div>
      </div>

      {/* 2. LAYOUT MOBILE & TABLET (Duas linhas dedicadas) */}
      <div className="flex flex-col lg:hidden w-full bg-[#050507]/90 backdrop-blur-xl">
        
        {/* LINHA SUPERIOR: LOGO E BOTÕES UTILITÁRIOS */}
        <div className="flex h-16 w-full items-center justify-between px-4 border-b border-white/[0.07]">
          {/* Logo Principal */}
          <div className="flex items-center select-none shrink-0">
            <SystemLogo />
          </div>

          {/* Botões Utilitários alinhados */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleChristmas}
              aria-label={christmasEnabled ? 'Desativar clima natalino' : 'Ativar clima natalino'}
              aria-pressed={christmasEnabled}
              title={christmasEnabled ? 'Desativar clima natalino' : 'Ativar clima natalino'}
              className={`z-btn-ghost !min-h-[32px] h-8 w-8 !p-0 rounded-lg ${
                christmasEnabled
                  ? '!text-zinc-100 !bg-white/[0.07] !border-white/[0.12]'
                  : '!text-zinc-500 hover:!text-zinc-200'
              }`}
            >
              <Snowflake className="w-4 h-4" />
            </button>

            <NotificationBell />

            {/* Tela Cheia */}
            <button
              type="button"
              onClick={toggleFullScreen}
              className="z-btn-ghost !min-h-[32px] h-8 w-8 !p-0 rounded-lg !text-zinc-400 hover:!text-white"
              title="Tela Cheia"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            
            {/* Sair */}
            <button
              type="button"
              onClick={logout}
              className="z-btn-ghost !min-h-[32px] h-8 w-8 !p-0 rounded-lg !text-zinc-400 hover:!text-red-400"
              title="Sair"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* LINHA INFERIOR: MENU SELECT DE ABAS */}
        <div className="w-full h-14 px-4 flex items-center bg-[#050507]/85 border-b border-white/[0.06]">
          <div className="relative w-full max-w-md mx-auto">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="w-full flex items-center justify-between bg-[#0C0D10] border border-white/[0.08] text-zinc-100 text-[11px] font-semibold uppercase tracking-[0.1em] rounded-xl py-2.5 px-4 hover:border-white/[0.16] outline-none transition-all active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 truncate">
                <div className="w-5 flex justify-center shrink-0">
                  {isHomeContext && <Home className="w-4 h-4 text-red-500" />}
                  {isPlanContext && <Map className="w-4 h-4 text-red-500" />}
                  {isSimulatedContext && <ClipboardList className="w-4 h-4 text-red-500" />}
                  {isCoursesContext && <MonitorPlay className="w-4 h-4 text-red-500" />}
                  {isPresentialContext && <Users className="w-4 h-4 text-red-500" />}
                  {isLiveEventsContext && <Radio className="w-4 h-4 text-red-500" />}
                </div>
                
                <span className="truncate">
                  {isHomeContext ? 'Home' : 
                   isPlanContext ? 'Planos' : 
                   isSimulatedContext ? 'Simulados' : 
                   isCoursesContext ? 'Cursos' : 
                   isPresentialContext ? 'Presencial' : 
                   isLiveEventsContext ? 'Ao Vivo' : 'Menu'}
                </span>
              </div>
              <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform duration-200 ${isMobileMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {/* Menu Flutuante */}
            {isMobileMenuOpen && (
              <>
                <div 
                  className="fixed inset-0 z-40" 
                  onClick={() => setIsMobileMenuOpen(false)}
                />
                <div className="absolute top-full left-0 w-full mt-2 bg-[#12141A]/95 backdrop-blur-xl border border-white/[0.12] rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="p-2 flex flex-col gap-1">
                    {[
                      { path: '/app/home', label: 'Home', icon: Home, active: isHomeContext },
                      { path: '/app/dashboard', label: 'Planos', icon: Map, active: isPlanContext },
                      { path: '/app/simulated', label: 'Simulados', icon: ClipboardList, active: isSimulatedContext },
                      { path: '/app/courses', label: 'Cursos', icon: MonitorPlay, active: isCoursesContext },
                      { path: '/app/presential', label: 'Presencial', icon: Users, active: isPresentialContext },
                      { path: '/app/eventos-ao-vivo', label: 'Ao Vivo', icon: Radio, active: isLiveEventsContext },
                    ].map((item) => (
                      <button
                        type="button"
                        key={item.path}
                        onClick={() => {
                          navigate(item.path);
                          setIsMobileMenuOpen(false);
                        }}
                        className={`
                          flex items-center gap-3.5 px-4 py-3 rounded-xl text-[11px] uppercase tracking-[0.08em] whitespace-nowrap transition-all
                          ${item.active 
                            ? 'bg-red-600 text-white font-semibold shadow-sm' 
                            : 'text-zinc-400 hover:bg-white/[0.05] hover:text-white font-medium'}
                        `}
                      >
                        <div className="w-5 flex justify-center shrink-0">
                          <item.icon className={`w-4 h-4 ${item.active ? 'text-white' : 'text-zinc-500'}`} />
                        </div>
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

export default StudentHeader;

