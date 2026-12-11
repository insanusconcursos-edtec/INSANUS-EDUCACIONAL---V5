import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { initMetaPixel, trackMetaPageView } from '../../utils/metaPixel';

export const MetaPixelTracker: React.FC = () => {
  const location = useLocation();
  const lastTrackedPathRef = useRef<string | null>(null);

  useEffect(() => {
    initMetaPixel();
  }, []);

  useEffect(() => {
    const currentPath = `${location.pathname}${location.search}`;
    if (lastTrackedPathRef.current === currentPath) return;
    lastTrackedPathRef.current = currentPath;
    trackMetaPageView();
  }, [location.pathname, location.search]);

  return null;
};
