import React, { useEffect, useState } from 'react';
import { Outlet, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import StudentHeader from './Student/StudentHeader';
import StudentNavbar from './Student/StudentNavbar';
import PlanUpdateManager from '../student/PlanUpdateManager';
import { SupportFloatingButton } from '../student/support/SupportFloatingButton';
import { ChatNotificationToast } from '../student/chat/ChatNotificationToast';
import { ChristmasSnowOverlay } from '../common/ChristmasSnowOverlay';
import { useAuth } from '../../contexts/AuthContext';
import { useStudyContext } from '../../contexts/StudyContext';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { Plan } from '../../types/plan';
import {
  isCurrentPlanLocationAllowed,
  getDefaultPlanLandingPath
} from '../../utils/planNavigation';
import { getPlanThemeContrast } from '../../utils/colorContrast';

const StudentLayout: React.FC = () => {
  const { userData } = useAuth();
  const { currentProduct, setCurrentProduct } = useStudyContext();
  const [themeColor, setThemeColor] = useState('#EF4444');
  const [planTitle, setPlanTitle] = useState('Meu Plano de Estudos');
  const [activePlanData, setActivePlanData] = useState<Plan | null>(null);
  const [loadedPlanId, setLoadedPlanId] = useState<string | null>(null);
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const activeTabParam = searchParams.get('tab');

  const isCourseArea = location.pathname.includes('/app/courses') || location.pathname.includes('/app/presential') || location.pathname.includes('/app/eventos-ao-vivo');

  const isLiveRoom = location.pathname.includes('/app/eventos-ao-vivo/sala/');

  useEffect(() => {
    const planId = userData?.activePlanId || userData?.currentPlanId;
    if (!planId) {
      setActivePlanData(null);
      setLoadedPlanId(null);
      return;
    }

    const unsub = onSnapshot(doc(db, 'plans', planId), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as Plan;
        const title = data.title || 'Meu Plano de Estudos';
        setThemeColor(data.themeColor || '#EF4444');
        setPlanTitle(title);
        setActivePlanData({ id: docSnap.id, ...data });
        setLoadedPlanId(planId);
      } else {
        setActivePlanData(null);
        setLoadedPlanId(planId);
      }
    });

    return () => unsub();
  }, [userData?.activePlanId, userData?.currentPlanId]);

  // Lógica de Detecção Automática de Produto Baseado na Rota
  useEffect(() => {
    const planId = userData?.activePlanId || userData?.currentPlanId;
    const path = location.pathname;

    // Se estiver em uma área de produto específica, deixamos a própria página definir o setCurrentProduct
    // Para evitar flashes e sobrescritas erradas, aqui só definimos o padrão para o Plano se estiver no Dashboard/Home
    if (path === '/app/home' || path.startsWith('/app/dashboard') || path.startsWith('/app/calendar') || path.startsWith('/app/edict') || path.startsWith('/app/edital')) {
      if (planId) {
        setCurrentProduct({
          type: 'plano',
          id: planId,
          name: planTitle
        });
      }
    } else if (path === '/app/presential' || path === '/app/courses' || path === '/app/eventos-ao-vivo' || path === '/app/simulated') {
      setCurrentProduct(null);
    } else if (!isCourseArea && !path.includes('/app/simulated/') && !path.includes('/app/presential/') && !path.includes('/app/courses/')) {
      // Se não for Dashboard nem uma área de produto específica, oculta o botão
      setCurrentProduct(null);
    }
    // Note: Detail pages like /app/presential/:id will call setCurrentProduct themselves with the correct name
  }, [location.pathname, userData?.activePlanId, userData?.currentPlanId, planTitle, setCurrentProduct]);

  const themeContrast = getPlanThemeContrast(themeColor);

  const currentPlanId = userData?.activePlanId || userData?.currentPlanId;
  const shouldRedirectRestrictedRoute = Boolean(
    currentPlanId &&
      loadedPlanId === currentPlanId &&
      activePlanData &&
      !isCurrentPlanLocationAllowed(activePlanData, location.pathname, activeTabParam)
  );

  return (
    <div 
        className="flex flex-col h-screen bg-brand-black text-white font-sans overflow-hidden selection:bg-[var(--plan-theme)] selection:text-[var(--plan-theme-fg)]"
        style={{ 
          '--plan-theme': themeContrast.hex,
          '--plan-theme-rgb': themeContrast.rgb,
          '--plan-theme-fg': themeContrast.foreground,
          '--plan-theme-fg-muted': themeContrast.mutedForeground
        } as React.CSSProperties}
    >
      {/* Update Listener (Global) */}
      <PlanUpdateManager />

      {/* Notificações In-App (Popups) */}
      <ChatNotificationToast />

      {/* Top Header Strip */}
      {!isLiveRoom && <StudentHeader />}
      {!isLiveRoom && <ChristmasSnowOverlay />}

      {/* Navigation & Timers Strip - Hide in Course Area */}
      {!isCourseArea && <StudentNavbar />}

      {/* Main Content Area */}
      <main className={`flex-1 ${isLiveRoom ? 'overflow-hidden' : 'overflow-y-auto'} bg-zinc-950 scrollbar-hide relative`}>
        {/* Subtle Grid Background for Content Area */}
        <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(to_right,#18181b_1px,transparent_1px),linear-gradient(to_bottom,#18181b_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-20"></div>
        
        <div className={
          // Remove padding and max-width for Presential Details, Courses, and Live Event Room to allow full-width banner
          location.pathname.includes('/app/presential/') || location.pathname.includes('/app/courses') || location.pathname.includes('/app/eventos-ao-vivo/sala/') || location.pathname.includes('/app/dashboard') || location.pathname.includes('/app/calendar') || location.pathname.includes('/app/edict') || location.pathname.includes('/app/edital')
            ? "w-full p-0 relative z-10"
            : "max-w-[1600px] mx-auto p-6 md:p-8 relative z-10"
        }>
          {shouldRedirectRestrictedRoute ? (
            <Navigate to={getDefaultPlanLandingPath(activePlanData)} replace />
          ) : (
            <Outlet />
          )}
        </div>
      </main>

      {currentProduct && (
        <SupportFloatingButton 
          productInfo={currentProduct}
        />
      )}
      
      <style>{`
        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
      `}</style>
    </div>
  );
};

export default StudentLayout;