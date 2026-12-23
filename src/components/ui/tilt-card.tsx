/**
 * Tilt Card — adaptado do Spell UI (https://spell.sh/docs/tilt-card).
 * MIT License, Copyright (c) 2025 Spell UI.
 * Ajustes: ignora toque (para não brigar com a rolagem no celular) e respeita
 * "reduzir movimento" do sistema.
 */
import { useCallback, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface TiltCardProps {
  /** Inclinação máxima em graus */
  tiltLimit?: number;
  scale?: number;
  perspective?: number;
  /** "gravitate" segue o cursor, "evade" foge dele */
  effect?: 'gravitate' | 'evade';
  spotlight?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

export function TiltCard({
  tiltLimit = 15,
  scale = 1.05,
  perspective = 1200,
  effect = 'evade',
  spotlight = true,
  className,
  style,
  children,
}: TiltCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const rest = `perspective(${perspective}px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)`;
  const [transform, setTransform] = useState(rest);
  const [spot, setSpot] = useState({ x: 50, y: 50 });
  const [hovered, setHovered] = useState(false);
  const dir = effect === 'evade' ? -1 : 1;

  const handleMove = useCallback((e: PointerEvent) => {
    const el = cardRef.current;
    if (!el || e.pointerType === 'touch') return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setHovered(true);
    setSpot({ x: px * 100, y: py * 100 });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const xRot = (py - 0.5) * (tiltLimit * 2) * dir;
    const yRot = (px - 0.5) * -(tiltLimit * 2) * dir;
    setTransform(`perspective(${perspective}px) rotateX(${xRot}deg) rotateY(${yRot}deg) scale3d(${scale}, ${scale}, ${scale})`);
  }, [tiltLimit, scale, perspective, dir]);

  const handleLeave = useCallback(() => {
    setTransform(rest);
    setHovered(false);
  }, [rest]);

  return (
    <div
      ref={cardRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={cn('relative overflow-hidden will-change-transform', className)}
      style={{ transform, transition: 'transform 0.2s ease-out', transformStyle: 'preserve-3d', ...style }}
    >
      {children}
      {spotlight && (
        <div
          className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
          style={{ opacity: hovered ? 1 : 0, transition: 'opacity 0.3s' }}
          aria-hidden
        >
          <div
            className="absolute h-[200%] w-[200%] rounded-full"
            style={{
              left: `${spot.x}%`,
              top: `${spot.y}%`,
              transform: 'translate(-50%, -50%)',
              background: 'radial-gradient(circle, rgba(255,255,255,0.22) 0%, transparent 40%)',
            }}
          />
        </div>
      )}
    </div>
  );
}
