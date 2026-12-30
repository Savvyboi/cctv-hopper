import { useCallback, useEffect, useRef, useState } from 'react';

interface DeviceOrientationEventWithWebkit extends DeviceOrientationEvent {
  readonly webkitCompassHeading?: number;
}

interface DeviceOrientationEventConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export interface DeviceCompassState {
  heading: number | null;
  isActive: boolean;
  isSupported: boolean;
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
}

function normalizeDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

function extractCompassHeading(
  event: DeviceOrientationEventWithWebkit,
  isAbsoluteEvent: boolean,
): number | null {
  if (
    typeof event.webkitCompassHeading === 'number' &&
    Number.isFinite(event.webkitCompassHeading)
  ) {
    return normalizeDegrees(event.webkitCompassHeading);
  }

  if (
    (isAbsoluteEvent || event.absolute === true) &&
    event.alpha !== null &&
    Number.isFinite(event.alpha)
  ) {
    return normalizeDegrees(360 - event.alpha);
  }

  return null;
}

function checkIsSupported(): boolean {
  return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
}

export function useDeviceCompass(): DeviceCompassState {
  const [heading, setHeading] = useState<number | null>(null);
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSupported = checkIsSupported();

  const absoluteListenerRef = useRef<((event: Event) => void) | null>(null);
  const orientationListenerRef = useRef<((event: Event) => void) | null>(null);

  const detachListeners = useCallback((): void => {
    if (typeof window === 'undefined') {
      return;
    }

    if (absoluteListenerRef.current) {
      window.removeEventListener('deviceorientationabsolute', absoluteListenerRef.current);
      absoluteListenerRef.current = null;
    }

    if (orientationListenerRef.current) {
      window.removeEventListener('deviceorientation', orientationListenerRef.current);
      orientationListenerRef.current = null;
    }
  }, []);

  const stop = useCallback((): void => {
    detachListeners();
    setIsActive(false);
    setHeading(null);
  }, [detachListeners]);

  const start = useCallback(async (): Promise<void> => {
    if (!checkIsSupported()) {
      setError('Device compass is not supported on this browser or device.');
      return;
    }

    setError(null);

    const orientationCtor =
      window.DeviceOrientationEvent as unknown as DeviceOrientationEventConstructorWithPermission;

    if (typeof orientationCtor.requestPermission === 'function') {
      try {
        const permission = await orientationCtor.requestPermission();
        if (permission !== 'granted') {
          setError('Compass permission was denied.');
          setIsActive(false);
          return;
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to request compass permission.',
        );
        setIsActive(false);
        return;
      }
    }

    detachListeners();

    const handleAbsolute = (event: Event): void => {
      const next = extractCompassHeading(event as DeviceOrientationEventWithWebkit, true);
      if (next !== null) {
        setHeading(next);
      }
    };

    const handleOrientation = (event: Event): void => {
      const next = extractCompassHeading(event as DeviceOrientationEventWithWebkit, false);
      if (next !== null) {
        setHeading(next);
      }
    };

    absoluteListenerRef.current = handleAbsolute;
    orientationListenerRef.current = handleOrientation;

    window.addEventListener('deviceorientationabsolute', handleAbsolute);
    window.addEventListener('deviceorientation', handleOrientation);
    setIsActive(true);
  }, [detachListeners]);

  useEffect(() => {
    return () => {
      detachListeners();
    };
  }, [detachListeners]);

  return {
    heading,
    isActive,
    isSupported,
    error,
    start,
    stop,
  };
}
