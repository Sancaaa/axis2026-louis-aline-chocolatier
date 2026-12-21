import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { BoxCanvasEngine, CanvasCallbacks, CanvasRenderProps } from '../canvas/BoxCanvasEngine';

export interface BoxCanvasStageHandle {
  getEngine: () => BoxCanvasEngine | null;
  showHint: (flavorId: string | null) => void;
}

interface Props extends CanvasRenderProps {
  onSelectSlot: (index: number) => void;
  onClearSlot: (index: number) => void;
  onMoveSlot: (fromIndex: number, toIndex: number) => void;
  onDropFlavor: (slotIndex: number, flavorId: string) => void;
  className?: string;
}

export const BoxCanvasStage = forwardRef<BoxCanvasStageHandle, Props>(function BoxCanvasStage(
  {
    box,
    theme,
    toppers,
    flavorsById,
    design,
    selectedSlot,
    readOnly = false,
    onSelectSlot,
    onClearSlot,
    onMoveSlot,
    onDropFlavor,
    className = '',
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BoxCanvasEngine | null>(null);
  const cbRef = useRef<CanvasCallbacks>({ onSelectSlot, onClearSlot, onMoveSlot, onDropFlavor });
  cbRef.current = { onSelectSlot, onClearSlot, onMoveSlot, onDropFlavor };

  useImperativeHandle(ref, () => ({
    getEngine: () => engineRef.current,
    showHint: (flavorId) => engineRef.current?.showHint(flavorId),
  }));

  useEffect(() => {
    if (!containerRef.current) return;
    const engine = new BoxCanvasEngine(
      containerRef.current,
      { box, theme, toppers, flavorsById, design, selectedSlot, readOnly },
      {
        onSelectSlot: (i) => cbRef.current.onSelectSlot(i),
        onClearSlot: (i) => cbRef.current.onClearSlot(i),
        onMoveSlot: (a, b) => cbRef.current.onMoveSlot(a, b),
        onDropFlavor: (s, f) => cbRef.current.onDropFlavor(s, f),
      }
    );
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // Mount once per container instance; updates handled cleanly below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.update({ box, theme, toppers, flavorsById, design, selectedSlot, readOnly });
  }, [box, theme, toppers, flavorsById, design, selectedSlot, readOnly]);

  return (
    <div
      ref={containerRef}
      className={`w-full h-full select-none ${className}`}
      aria-label={`Interactive ${box.name} chocolate canvas`}
    />
  );
});
