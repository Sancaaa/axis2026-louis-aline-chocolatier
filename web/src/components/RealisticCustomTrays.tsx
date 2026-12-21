import type { ReactNode } from 'react';
import { Fragment } from 'react';
import { cupPralineRotation } from '../lib/format';
import type { SkuItem } from '../types';

const DARK_FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2 focus-visible:ring-offset-primary';

/**
 * Shared dark walnut rigid box shell matching BoxCanvasEngine's frame bevel,
 * recessed interior lip, and wall-cast inner shadows.
 */
export function WalnutRigidBoxShell({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`relative p-3 sm:p-4 rounded-[3px] select-none ${className}`}
      style={{
        backgroundColor: '#3A2319',
        backgroundImage:
          "linear-gradient(135deg, rgba(255,232,205,0.16) 0%, rgba(255,232,205,0.03) 18%, rgba(20,10,6,0.22) 85%, rgba(0,0,0,0.45) 100%), url('/assets/inserts/classic.jpg')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        boxShadow:
          '0 26px 56px -8px rgba(18, 8, 5, 0.48), 0 10px 24px -6px rgba(12, 6, 4, 0.34), inset 0 1px 0 rgba(255, 232, 205, 0.24), inset 0 -2px 7px rgba(0, 0, 0, 0.56)',
        border: '1px solid rgba(18, 10, 6, 0.78)',
      }}
    >
      <div
        className="relative overflow-hidden rounded-[1px]"
        style={{
          background: 'linear-gradient(145deg, #251A15 0%, #1D1410 55%, #120B08 100%)',
          boxShadow:
            '0 0 0 2px #120B08, inset 0 16px 26px rgba(0,0,0,0.68), inset 12px 0 18px rgba(0,0,0,0.42), inset -6px -6px 16px rgba(0,0,0,0.34)',
        }}
      >
        {children}
      </div>
    </div>
  );
}

function FoldedParchmentEdge({ position }: { position: 'top' | 'bottom' }) {
  return (
    <div
      aria-hidden="true"
      className={`h-3.5 sm:h-4 flex items-center justify-around px-6 select-none ${
        position === 'top' ? 'border-b border-black/25' : 'border-t border-black/25'
      }`}
      style={{
        background:
          position === 'top'
            ? 'linear-gradient(180deg, #FAF8F4 0%, #F1ECE4 68%, #CEC5B9 100%)'
            : 'linear-gradient(0deg, #FAF8F4 0%, #F1ECE4 68%, #CEC5B9 100%)',
      }}
    >
      <span className="font-display italic text-[9.5px] sm:text-[10.5px] tracking-wide text-[#2F140D]/18">
        Louis-Aline
      </span>
      <span className="font-display italic text-[9.5px] sm:text-[10.5px] tracking-wide text-[#2F140D]/18">
        Chocolatier
      </span>
    </div>
  );
}

export interface NamaFlavourLite {
  id: string;
  name: string;
}

export function NamaInteractiveBox({
  namaSplit,
  namaSections,
  selectedSection,
  flavourById,
  onSelectSection,
  onDropFlavour,
}: {
  namaSplit: 1 | 2 | 5;
  namaSections: Array<string | null>;
  selectedSection: number;
  flavourById: Record<string, NamaFlavourLite>;
  onSelectSection: (idx: number) => void;
  onDropFlavour: (idx: number, flavourId: string) => void;
}) {
  const colsInSection = 10 / namaSplit;
  const cubeCount = 5 * colsInSection;

  return (
    <WalnutRigidBoxShell>
      <FoldedParchmentEdge position="top" />

      <div className="flex items-stretch bg-[#170E0A] px-0.5 py-[2px]">
        {Array.from({ length: namaSplit }, (_, secIdx) => {
          const flId = namaSections[secIdx];
          const fl = flId ? flavourById[flId] : null;
          const isSelected = selectedSection === secIdx;

          return (
            <Fragment key={secIdx}>
              {secIdx > 0 && (
                <div
                  aria-hidden="true"
                  className="w-[3px] shrink-0 z-10 shadow-[0_0_5px_rgba(0,0,0,0.65)]"
                  style={{
                    background:
                      'linear-gradient(90deg, #9B9288 0%, #F4F0EA 48%, #8F867D 100%)',
                  }}
                />
              )}

              <button
                type="button"
                data-keep-slot="true"
                aria-label={
                  fl
                    ? `Section ${secIdx + 1} of ${namaSplit}: ${fl.name} (${cubeCount} cubes)`
                    : `Section ${secIdx + 1} of ${namaSplit}: Empty (${cubeCount} cubes)`
                }
                onClick={() => onSelectSection(isSelected ? -1 : secIdx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const droppedId =
                    e.dataTransfer.getData('text/x-nama') ||
                    e.dataTransfer.getData('text/plain') ||
                    (window as unknown as { __dragNama?: string }).__dragNama;
                  if (droppedId && flavourById[droppedId]) {
                    onDropFlavour(secIdx, droppedId);
                  }
                }}
                className={`relative flex-1 min-w-0 p-[2px] transition-all cursor-pointer ${DARK_FOCUS_RING} ${
                  isSelected
                    ? 'ring-2 ring-inset ring-[#DDA83C] bg-[#281812]'
                    : 'bg-[#170E0A] hover:bg-[#22140F]'
                }`}
              >
                <div
                  className={`grid gap-[1px] w-full ${
                    colsInSection === 10
                      ? 'grid-cols-10'
                      : colsInSection === 5
                        ? 'grid-cols-5'
                        : 'grid-cols-2'
                  }`}
                >
                  {Array.from({ length: cubeCount }, (_, cIdx) => (
                    <span
                      key={cIdx}
                      className="aspect-square w-full flex items-center justify-center overflow-hidden"
                    >
                      {fl ? (
                        <img
                          src={`/assets/Nama/top/${fl.id}.png`}
                          alt=""
                          aria-hidden="true"
                          draggable={false}
                          className="w-full h-full object-cover drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] select-none"
                          style={{
                            transform: `rotate(${((secIdx * 7 + cIdx * 3) % 4) * 90}deg)`,
                          }}
                        />
                      ) : (
                        <span
                          className="w-full h-full bg-[#221510]/90 block"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  ))}
                </div>

                {!fl && (
                  <span
                    className="pointer-events-none absolute inset-0 flex items-center justify-center text-[#DDA83C]/75 text-[22px] font-light"
                    aria-hidden="true"
                  >
                    +
                  </span>
                )}
              </button>
            </Fragment>
          );
        })}
      </div>

      <FoldedParchmentEdge position="bottom" />
    </WalnutRigidBoxShell>
  );
}

function SculptedCoinSlot({
  selected,
  ariaLabel,
  title,
  draggable,
  onClick,
  onDoubleClick,
  onDragStart,
  onDragEnd,
  onDrop,
  coinImage,
  plusSizeClass = 'text-[18px]',
  cupBackdrop = false,
}: {
  selected: boolean;
  ariaLabel: string;
  title: string;
  draggable: boolean;
  onClick: () => void;
  onDoubleClick: () => void;
  onDragStart: (e: React.DragEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
  onDrop: (e: React.DragEvent<HTMLButtonElement>) => void;
  coinImage: string | null;
  plusSizeClass?: string;
  cupBackdrop?: boolean;
}) {
  return (
    <button
      type="button"
      data-keep-slot="true"
      draggable={draggable}
      aria-label={ariaLabel}
      title={title}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onDragStart={(e) => {
        const img = e.currentTarget.querySelector('img');
        if (img) {
          e.dataTransfer.setDragImage(img, img.clientWidth / 2, img.clientHeight / 2);
        }
        onDragStart(e);
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop(e);
      }}
      className={`relative aspect-square rounded-full flex items-center justify-center transition-all cursor-pointer ${DARK_FOCUS_RING} ${
        selected ? 'ring-2 ring-[#DDA83C] ring-offset-2 ring-offset-[#1A110D]' : ''
      }`}
      style={{
        background: cupBackdrop
          ? 'repeating-conic-gradient(from 0deg, #281D18 0deg 7deg, #100B08 7deg 14deg)'
          : selected
            ? 'radial-gradient(circle at 38% 34%, #2F1F18 0%, #19100C 74%, #0E0806 100%)'
            : 'radial-gradient(circle at 38% 34%, #251914 0%, #130C09 74%, #0A0605 100%)',
        boxShadow: cupBackdrop
          ? 'inset 0 0 0 3px rgba(12,7,5,0.84), inset 0 8px 14px rgba(0,0,0,0.86), 0 4px 10px rgba(0,0,0,0.55)'
          : 'inset 0 6px 12px rgba(0,0,0,0.84), 0 1px 0 rgba(255,232,205,0.09)',
      }}
    >
      {coinImage ? (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-[14%] rounded-full bg-black/78 blur-[6px] translate-x-[2px] translate-y-[6px] scale-x-[0.94] scale-y-[0.76]"
          />
          <img
            src={coinImage}
            alt=""
            aria-hidden="true"
            draggable={false}
            decoding="sync"
            className="relative z-10 w-[98%] h-[98%] object-contain select-none"
            style={{
              filter:
                'drop-shadow(3px 7px 8px rgba(0,0,0,0.75)) drop-shadow(1px 2px 3px rgba(0,0,0,0.86))',
            }}
          />
        </>
      ) : (
        <span
          className={`text-[#B9A496]/55 ${plusSizeClass} font-light leading-none select-none`}
          aria-hidden="true"
        >
          +
        </span>
      )}
    </button>
  );
}

function FlutedPaperCupSlot({
  selected,
  ariaLabel,
  title,
  draggable,
  onClick,
  onDoubleClick,
  onDragStart,
  onDragEnd,
  onDrop,
  pralineImage,
  rotation = 0,
  onImageError,
}: {
  selected: boolean;
  ariaLabel: string;
  title: string;
  draggable: boolean;
  onClick: () => void;
  onDoubleClick: () => void;
  onDragStart: (e: React.DragEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
  onDrop: (e: React.DragEvent<HTMLButtonElement>) => void;
  pralineImage: string | null;
  rotation?: number;
  onImageError?: () => void;
}) {
  return (
    <button
      type="button"
      data-keep-slot="true"
      draggable={draggable}
      aria-label={ariaLabel}
      title={title}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onDragStart={(e) => {
        const img = e.currentTarget.querySelector('img');
        if (img) {
          e.dataTransfer.setDragImage(img, img.clientWidth / 2, img.clientHeight / 2);
        }
        onDragStart(e);
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop(e);
      }}
      className={`relative aspect-square rounded-full flex items-center justify-center p-1 sm:p-1.5 transition-all cursor-pointer ${DARK_FOCUS_RING} ${
        selected ? 'ring-2 ring-[#DDA83C] ring-offset-2 ring-offset-[#1A110D]' : ''
      }`}
      style={{
        background:
          'repeating-conic-gradient(from 0deg, #2B201A 0deg 7deg, #100B08 7deg 14deg)',
        boxShadow:
          'inset 0 0 0 3px rgba(12,7,5,0.85), inset 0 8px 15px rgba(0,0,0,0.88), 0 4px 10px rgba(0,0,0,0.52), 0 1px 0 rgba(255,232,205,0.08)',
      }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[9%] rounded-full bg-[#0E0907] shadow-[inset_0_5px_11px_rgba(0,0,0,0.92)]"
      />
      {pralineImage ? (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-[18%] rounded-full bg-black/75 blur-[5px] translate-x-[2px] translate-y-[5px]"
          />
          <img
            src={pralineImage}
            alt={title}
            draggable={false}
            onError={onImageError}
            className="relative z-10 w-[86%] h-[86%] object-contain select-none"
            style={{
              transform: `rotate(${rotation}deg)`,
              filter:
                'drop-shadow(3px 6px 7px rgba(0,0,0,0.74)) drop-shadow(1px 2px 2px rgba(0,0,0,0.88))',
            }}
          />
        </>
      ) : (
        <span
          className="relative z-10 text-[#B9A496]/55 text-[16px] font-light leading-none select-none"
          aria-hidden="true"
        >
          +
        </span>
      )}
    </button>
  );
}

export function MendiantsInteractiveBox({
  slots,
  selectedSlot,
  skusById,
  topImageById,
  dragSlot,
  setDragSlot,
  onSelectSlot,
  onClearSlot,
  onSwapSlots,
  onPlaceCoin,
}: {
  slots: Array<string | null>;
  selectedSlot: number;
  skusById: Record<string, SkuItem>;
  topImageById: Record<string, string>;
  dragSlot: number | null;
  setDragSlot: (idx: number | null) => void;
  onSelectSlot: (idx: number) => void;
  onClearSlot: (idx: number) => void;
  onSwapSlots: (fromIdx: number, toIdx: number) => void;
  onPlaceCoin: (slotIdx: number, coinId: string) => void;
}) {
  return (
    <WalnutRigidBoxShell>
      <div className="p-3.5 sm:p-5 grid grid-cols-5 gap-2 sm:gap-3">
        {Array.from({ length: 10 }, (_, idx) => {
          const coinId = slots[idx];
          const coin = coinId ? skusById[coinId] : null;
          return (
            <SculptedCoinSlot
              key={idx}
              selected={selectedSlot === idx}
              draggable={Boolean(coin)}
              ariaLabel={
                coin
                  ? `Coin ${idx + 1}: ${coin.name}. Click to select, double-click to remove.`
                  : `Coin ${idx + 1}: Empty`
              }
              title={coin ? coin.name : `Coin ${idx + 1}`}
              coinImage={
                coin
                  ? topImageById[coin.id] || '/assets/Mendiant/34-cut/mendiant-dark-orange.png'
                  : null
              }
              onClick={() => onSelectSlot(idx)}
              onDoubleClick={() => {
                if (coin) onClearSlot(idx);
              }}
              onDragStart={(e) => {
                if (!coin) return;
                setDragSlot(idx);
                e.dataTransfer.setData('text/x-mendiant-slot', String(idx));
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => setDragSlot(null)}
              onDrop={(e) => {
                const fromRaw = e.dataTransfer.getData('text/x-mendiant-slot');
                if (fromRaw !== '') {
                  const fromIdx = Number(fromRaw);
                  if (!Number.isNaN(fromIdx)) onSwapSlots(fromIdx, idx);
                  setDragSlot(null);
                  return;
                }
                if (dragSlot !== null) {
                  onSwapSlots(dragSlot, idx);
                  setDragSlot(null);
                  return;
                }
                const droppedCoin =
                  e.dataTransfer.getData('text/x-mendiant-coin') ||
                  (window as unknown as { __dragMendiant?: string }).__dragMendiant;
                if (droppedCoin && droppedCoin.startsWith('mendiant-')) {
                  onPlaceCoin(idx, droppedCoin);
                }
              }}
            />
          );
        })}
      </div>
    </WalnutRigidBoxShell>
  );
}

export function MixHamperInteractiveBox({
  pralineSlots,
  mendiantSlots,
  selectedTarget,
  skusById,
  topImageById,
  brokenImages,
  thumbs,
  dragPralineSlot,
  setDragPralineSlot,
  dragMendiantSlot,
  setDragMendiantSlot,
  onSelectTarget,
  onClearPralineSlot,
  onClearMendiantSlot,
  onSwapPralineSlots,
  onSwapMendiantSlots,
  onPlacePraline,
  onPlaceMendiant,
  onBrokenImage,
  onStatus,
}: {
  pralineSlots: Array<string | null>;
  mendiantSlots: Array<string | null>;
  selectedTarget: { kind: 'praline' | 'mendiant'; index: number } | null;
  skusById: Record<string, SkuItem>;
  topImageById: Record<string, string>;
  brokenImages: Record<string, boolean>;
  thumbs: Record<string, string>;
  dragPralineSlot: number | null;
  setDragPralineSlot: (idx: number | null) => void;
  dragMendiantSlot: number | null;
  setDragMendiantSlot: (idx: number | null) => void;
  onSelectTarget: (kind: 'praline' | 'mendiant', index: number) => void;
  onClearPralineSlot: (idx: number) => void;
  onClearMendiantSlot: (idx: number) => void;
  onSwapPralineSlots: (fromIdx: number, toIdx: number) => void;
  onSwapMendiantSlots: (fromIdx: number, toIdx: number) => void;
  onPlacePraline: (idx: number, flavorId: string) => void;
  onPlaceMendiant: (idx: number, coinId: string) => void;
  onBrokenImage: (skuId: string) => void;
  onStatus: (msg: string) => void;
}) {
  const renderPralineAt = (idx: number) => {
    const skuId = pralineSlots[idx];
    const sku = skuId ? skusById[skuId] : null;
    const isSelected = selectedTarget?.kind === 'praline' && selectedTarget.index === idx;
    const imgSrc = sku
      ? brokenImages[sku.id]
        ? thumbs[sku.id]
        : `/assets/Praline/top/${sku.id}.png`
      : null;

    return (
      <FlutedPaperCupSlot
        key={`p-${idx}`}
        selected={isSelected}
        draggable={Boolean(sku)}
        rotation={sku ? cupPralineRotation(sku.id, sku.shape, idx) : 0}
        ariaLabel={
          sku
            ? `Praline P${idx + 1}: ${sku.name}. Click to select, double-click to remove.`
            : `Praline P${idx + 1}: Empty`
        }
        title={sku ? sku.name : `Praline P${idx + 1}`}
        pralineImage={imgSrc}
        onImageError={() => {
          if (sku && !brokenImages[sku.id]) onBrokenImage(sku.id);
        }}
        onClick={() => onSelectTarget('praline', idx)}
        onDoubleClick={() => {
          if (sku) onClearPralineSlot(idx);
        }}
        onDragStart={(e) => {
          if (!sku) return;
          setDragPralineSlot(idx);
          e.dataTransfer.setData('text/x-mix-praline-slot', String(idx));
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => setDragPralineSlot(null)}
        onDrop={(e) => {
          const fromRaw = e.dataTransfer.getData('text/x-mix-praline-slot');
          if (fromRaw !== '') {
            const fromIdx = Number(fromRaw);
            if (!Number.isNaN(fromIdx)) onSwapPralineSlots(fromIdx, idx);
            setDragPralineSlot(null);
            return;
          }
          if (dragPralineSlot !== null) {
            onSwapPralineSlots(dragPralineSlot, idx);
            setDragPralineSlot(null);
            return;
          }
          const mendiantDropped =
            e.dataTransfer.getData('text/x-mendiant-coin') ||
            (window as unknown as { __dragMendiant?: string }).__dragMendiant;
          if (mendiantDropped) {
            onStatus('Drop Mendiant coins onto the center 2 columns.');
            return;
          }
          const fid =
            e.dataTransfer.getData('text/plain') ||
            (window as unknown as { __dragFlavor?: string }).__dragFlavor;
          if (fid && !fid.startsWith('mendiant-')) onPlacePraline(idx, fid);
        }}
      />
    );
  };

  const renderCoinAt = (idx: number) => {
    const coinId = mendiantSlots[idx];
    const coin = coinId ? skusById[coinId] : null;
    const isSelected = selectedTarget?.kind === 'mendiant' && selectedTarget.index === idx;

    return (
      <SculptedCoinSlot
        key={`m-${idx}`}
        selected={isSelected}
        draggable={Boolean(coin)}
        cupBackdrop
        ariaLabel={
          coin
            ? `Coin M${idx + 1}: ${coin.name}. Click to select, double-click to remove.`
            : `Coin M${idx + 1}: Empty`
        }
        title={coin ? coin.name : `Coin M${idx + 1}`}
        plusSizeClass="text-[16px]"
        coinImage={
          coin
            ? topImageById[coin.id] || '/assets/Mendiant/34-cut/mendiant-dark-orange.png'
            : null
        }
        onClick={() => onSelectTarget('mendiant', idx)}
        onDoubleClick={() => {
          if (coin) onClearMendiantSlot(idx);
        }}
        onDragStart={(e) => {
          if (!coin) return;
          setDragMendiantSlot(idx);
          e.dataTransfer.setData('text/x-mix-mendiant-slot', String(idx));
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => setDragMendiantSlot(null)}
        onDrop={(e) => {
          const fromRaw = e.dataTransfer.getData('text/x-mix-mendiant-slot');
          if (fromRaw !== '') {
            const fromIdx = Number(fromRaw);
            if (!Number.isNaN(fromIdx)) onSwapMendiantSlots(fromIdx, idx);
            setDragMendiantSlot(null);
            return;
          }
          if (dragMendiantSlot !== null) {
            onSwapMendiantSlots(dragMendiantSlot, idx);
            setDragMendiantSlot(null);
            return;
          }
          const coinDropped =
            e.dataTransfer.getData('text/x-mendiant-coin') ||
            (window as unknown as { __dragMendiant?: string }).__dragMendiant;
          if (coinDropped && coinDropped.startsWith('mendiant-')) {
            onPlaceMendiant(idx, coinDropped);
            return;
          }
          const pralineDropped =
            e.dataTransfer.getData('text/plain') ||
            (window as unknown as { __dragFlavor?: string }).__dragFlavor;
          if (pralineDropped) {
            onStatus('Drop pralines onto the outer left or right spaces.');
          }
        }}
      />
    );
  };

  return (
    <WalnutRigidBoxShell>
      <div className="p-3 sm:p-4 grid grid-cols-6 gap-2 sm:gap-2.5 items-center">
        {[0, 1, 2, 3].map((row) => (
          <Fragment key={row}>
            {renderPralineAt(row * 2)}
            {renderPralineAt(row * 2 + 1)}
            {renderCoinAt(row * 2)}
            {renderCoinAt(row * 2 + 1)}
            {renderPralineAt(8 + row * 2)}
            {renderPralineAt(8 + row * 2 + 1)}
          </Fragment>
        ))}
      </div>
    </WalnutRigidBoxShell>
  );
}
