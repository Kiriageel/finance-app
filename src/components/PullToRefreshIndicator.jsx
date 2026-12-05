import React, { useState, useEffect, useRef } from 'react';
import { RefreshCw } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

export default function PullToRefreshIndicator({ onRefresh, isRefreshing = false }) {
  const [pullY, setPullY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startYRef = useRef(0);
  const isPullingRef = useRef(false);
  const thresholdPassedRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    function handleTouchStart(e) {
      // Non attivare il refresh mentre si scorre dentro un modale / pannello in sovrimpressione
      if (e.target instanceof Element && e.target.closest('.fixed')) return;
      if (window.scrollY === 0 && e.touches.length === 1) {
        startYRef.current = e.touches[0].clientY;
        isPullingRef.current = true;
        thresholdPassedRef.current = false;
      }
    }

    function handleTouchMove(e) {
      if (!isPullingRef.current || window.scrollY > 0) return;
      const currentY = e.touches[0].clientY;
      const diff = currentY - startYRef.current;
      if (diff > 0) {
        // Applica resistenza esponenziale
        const distance = Math.min(diff * 0.45, 75);
        setPullY(distance);

        if (distance >= 50 && !thresholdPassedRef.current) {
          thresholdPassedRef.current = true;
          triggerHaptic('light');
        } else if (distance < 50 && thresholdPassedRef.current) {
          thresholdPassedRef.current = false;
        }
      }
    }

    async function handleTouchEnd() {
      if (!isPullingRef.current) return;
      isPullingRef.current = false;

      if (thresholdPassedRef.current) {
        setRefreshing(true);
        setPullY(50);
        triggerHaptic('medium');
        try {
          if (onRefresh) await onRefresh();
        } finally {
          setTimeout(() => {
            setRefreshing(false);
            setPullY(0);
            thresholdPassedRef.current = false;
          }, 400);
        }
      } else {
        setPullY(0);
        thresholdPassedRef.current = false;
      }
    }

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [onRefresh]);

  if (pullY === 0 && !refreshing && !isRefreshing) return null;

  const progress = Math.min(pullY / 50, 1);
  const rotation = progress * 360;

  return (
    <div
      className="md:hidden fixed top-0 inset-x-0 z-40 flex justify-center pointer-events-none transition-transform duration-100 ease-out"
      style={{ transform: `translateY(${Math.max(pullY - 10, 10)}px)` }}
    >
      <div className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-700/80 shadow-2xl flex items-center justify-center text-blue-400">
        <RefreshCw
          className={`w-5 h-5 ${refreshing || isRefreshing ? 'animate-spin' : ''}`}
          style={{ transform: !refreshing && !isRefreshing ? `rotate(${rotation}deg)` : undefined }}
        />
      </div>
    </div>
  );
}
