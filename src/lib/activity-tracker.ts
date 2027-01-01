import { useEffect, useRef } from 'react';
import { apiFetch } from './api-client';

const HEARTBEAT_INTERVAL_MS = 45 * 1000;
const IDLE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

export type ClientActivityEventType = 'whatsapp_opened' | 'call_clicked' | 'message_logged';

/**
 * Sends a lightweight metadata-only activity event inside the app.
 * Never sends message bodies, passwords, tokens, or external activity.
 */
export function trackActivityEvent(params: {
  eventType: ClientActivityEventType;
  merchantId?: string;
  merchantName?: string;
  channel?: string;
  page?: string;
}) {
  try {
    void apiFetch('/api/activity/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventType: params.eventType,
        ...(params.merchantId ? { merchantId: params.merchantId } : {}),
        ...(params.merchantName ? { merchantName: params.merchantName.slice(0, 120) } : {}),
        ...(params.channel ? { channel: params.channel.slice(0, 32) } : {}),
        ...(params.page ? { page: params.page.slice(0, 40) } : {}),
      }),
    }).catch(() => {});
  } catch {
    // Non-blocking telemetry strictly inside app
  }
}

/**
 * Tracks strictly in-app activity via periodic heartbeats.
 * - Stops counting active duration after 5 minutes of no interaction or when tab is hidden.
 * - Does not record keystrokes, clipboard, message contents, or anything outside this app.
 */
export function useActivityHeartbeat(params: { enabled: boolean; page: string }) {
  const lastInteractionRef = useRef<number>(Date.now());
  const wasIdleRef = useRef<boolean>(false);
  const pageRef = useRef<string>(params.page);
  pageRef.current = params.page;

  useEffect(() => {
    if (!params.enabled || typeof window === 'undefined') return;

    const markActive = () => {
      lastInteractionRef.current = Date.now();
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'scroll',
      'touchstart',
      'click',
    ];
    for (const ev of events) {
      window.addEventListener(ev, markActive, { passive: true });
    }

    const sendHeartbeat = () => {
      const hidden = document.visibilityState === 'hidden';
      const idleMs = Date.now() - lastInteractionRef.current;
      const isIdle = hidden || idleMs >= IDLE_THRESHOLD_MS;

      // Only notify once when entering idle state, then stay quiet until active again
      if (isIdle && wasIdleRef.current) return;
      wasIdleRef.current = isIdle;

      void apiFetch('/api/activity/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idle: isIdle,
          idleSeconds: Math.floor(idleMs / 1000),
          page: pageRef.current,
        }),
      }).catch(() => {});
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        sendHeartbeat();
      } else {
        markActive();
        wasIdleRef.current = false;
        sendHeartbeat();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    // Initial heartbeat shortly after session mount
    const initTimer = window.setTimeout(sendHeartbeat, 2000);
    const interval = window.setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);

    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      for (const ev of events) {
        window.removeEventListener(ev, markActive);
      }
    };
  }, [params.enabled]);
}
