// Global Meta Pixel (Facebook Pixel) client helper with CAPI deduplication support

type FbqCommand = 'init' | 'track' | 'trackCustom';

interface FbqFunction {
  (command: FbqCommand, eventOrPixelId: string, params?: Record<string, unknown>, options?: { eventID?: string }): void;
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[][];
  push?: (...args: unknown[]) => void;
  loaded?: boolean;
  version?: string;
}

declare global {
  interface Window {
    fbq?: FbqFunction;
    _fbq?: FbqFunction;
  }
}

const META_PIXEL_ID_REGEX = /^\d{5,25}$/;
const META_SCRIPT_SRC = 'https://connect.facebook.net/en_US/fbevents.js';

let initializedPixelId: string | null = null;
const trackedPurchaseOrderIds = new Set<string>();

export const getMetaPixelId = (): string | null => {
  const raw = (import.meta.env.VITE_META_PIXEL_ID || '').trim();
  if (!raw || !META_PIXEL_ID_REGEX.test(raw)) {
    return null;
  }
  return raw;
};

export const isMetaPixelConfigured = (): boolean => Boolean(getMetaPixelId());

export const initMetaPixel = (): boolean => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;

  const pixelId = getMetaPixelId();
  if (!pixelId) return false;

  if (initializedPixelId === pixelId && typeof window.fbq === 'function') {
    return true;
  }

  if (!window.fbq) {
    const fbqStub: FbqFunction = function (...args: unknown[]) {
      if (fbqStub.callMethod) {
        fbqStub.callMethod(...args);
      } else {
        fbqStub.queue?.push(args);
      }
    };
    fbqStub.queue = [];
    fbqStub.loaded = true;
    fbqStub.version = '2.0';
    fbqStub.push = (...args: unknown[]) => fbqStub.queue?.push(args);

    window.fbq = fbqStub;
    if (!window._fbq) {
      window._fbq = fbqStub;
    }

    if (!document.querySelector(`script[src="${META_SCRIPT_SRC}"]`)) {
      const script = document.createElement('script');
      script.async = true;
      script.src = META_SCRIPT_SRC;
      const firstScript = document.getElementsByTagName('script')[0];
      if (firstScript?.parentNode) {
        firstScript.parentNode.insertBefore(script, firstScript);
      } else {
        document.head.appendChild(script);
      }
    }
  }

  window.fbq('init', pixelId);
  initializedPixelId = pixelId;
  return true;
};

export const trackMetaPageView = (): void => {
  if (!initMetaPixel() || !window.fbq) return;
  window.fbq('track', 'PageView');
};

export interface MetaCheckoutEventParams {
  value: number;
  contentIds: string[];
  contentName: string;
  numItems?: number;
  paymentMethod?: string;
}

export const trackMetaInitiateCheckout = (params: MetaCheckoutEventParams): void => {
  if (!initMetaPixel() || !window.fbq) return;
  window.fbq('track', 'InitiateCheckout', {
    currency: 'BRL',
    value: Number(Number(params.value || 0).toFixed(2)),
    content_ids: params.contentIds,
    content_name: params.contentName,
    content_type: 'product',
    num_items: params.numItems || 1,
  });
};

export const trackMetaAddPaymentInfo = (params: MetaCheckoutEventParams): void => {
  if (!initMetaPixel() || !window.fbq) return;
  window.fbq('track', 'AddPaymentInfo', {
    currency: 'BRL',
    value: Number(Number(params.value || 0).toFixed(2)),
    content_ids: params.contentIds,
    content_name: params.contentName,
    content_type: 'product',
    ...(params.paymentMethod ? { payment_method: params.paymentMethod } : {}),
  });
};

export interface MetaPurchaseEventParams extends MetaCheckoutEventParams {
  eventId?: string | null;
}

export const trackMetaPurchase = (params: MetaPurchaseEventParams): void => {
  if (!initMetaPixel() || !window.fbq) return;

  const cleanEventId = params.eventId ? String(params.eventId).trim() : '';
  if (cleanEventId) {
    if (trackedPurchaseOrderIds.has(cleanEventId)) return;
    trackedPurchaseOrderIds.add(cleanEventId);
  }

  const payload: Record<string, unknown> = {
    currency: 'BRL',
    value: Number(Number(params.value || 0).toFixed(2)),
    content_ids: params.contentIds,
    content_name: params.contentName,
    content_type: 'product',
    num_items: params.numItems || 1,
  };

  if (cleanEventId) {
    window.fbq('track', 'Purchase', payload, { eventID: cleanEventId });
  } else {
    window.fbq('track', 'Purchase', payload);
  }
};

const readCookie = (name: string): string => {
  if (typeof document === 'undefined' || !document.cookie) return '';
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
};

/**
 * Extracts Meta attribution cookies (_fbp, _fbc / fbclid) and page URL
 * to attach to Pagar.me order metadata for server-side Conversions API matching.
 */
export const getMetaTrackingMetadata = (): Record<string, string> => {
  if (typeof window === 'undefined') return {};

  const metadata: Record<string, string> = {};
  const fbp = readCookie('_fbp').trim();
  let fbc = readCookie('_fbc').trim();

  if (!fbc) {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const fbclid = (urlParams.get('fbclid') || '').trim();
      if (fbclid && /^[A-Za-z0-9._-]{5,200}$/.test(fbclid)) {
        fbc = `fb.1.${Date.now()}.${fbclid}`;
      }
    } catch {
      // Ignore malformed search params
    }
  }

  if (fbp) metadata.meta_fbp = fbp.slice(0, 200);
  if (fbc) metadata.meta_fbc = fbc.slice(0, 250);

  const currentUrl = window.location.href || '';
  if (currentUrl.startsWith('http://') || currentUrl.startsWith('https://')) {
    metadata.meta_source_url = currentUrl.slice(0, 250);
  }

  return metadata;
};
