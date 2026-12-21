import React from 'react';

import { cn } from '../../lib/utils';

export const ADMIN_CANVAS_CLASS = 'admin-surface';

/** Focus ring shared by every interactive admin control (DESIGN.md §6.G). */
export const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2';

/** Focus ring on the #2F140D sidebar (gold ring, survives dark surfaces). */
export const FOCUS_RING_DARK =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDA83C] focus-visible:ring-offset-2 focus-visible:ring-offset-[#2F140D]';

/** Primary button: #2F140D fill, white text, 6px radius, hover #421E14. */
export const ADMIN_PRIMARY_BUTTON =
  'bg-[#2F140D] hover:bg-[#421E14] text-white text-sm font-medium rounded-[6px] min-h-[44px] sm:min-h-[48px] transition-colors ' +
  FOCUS_RING;

/** Secondary (outline) button: transparent, 1px #2F140D border, hover #F5EFEA. */
export const ADMIN_SECONDARY_BUTTON =
  'bg-transparent hover:bg-[#F5EFEA] text-[#2F140D] border border-[#2F140D] text-sm font-medium rounded-[6px] min-h-[44px] sm:min-h-[48px] transition-colors ' +
  FOCUS_RING;

/** Input / select: white surface, 1px #9B867B border, 6px radius. */
export const ADMIN_INPUT =
  'w-full min-h-[44px] px-3.5 py-2.5 rounded-[6px] border border-[#9B867B] bg-white text-sm text-[#2F140D] placeholder:text-[#6E5851] disabled:opacity-60 ' +
  FOCUS_RING;

/** Table header cell shared by admin tables (sentence case, never uppercase). */
export const ADMIN_TH =
  'py-3 px-3 text-left text-[13px] font-medium text-[#5C4640] whitespace-nowrap';

export interface AdminPageHeaderProps {
  title: string;
  description?: React.ReactNode;
  /** Right-hand actions (date range, search, export button). */
  actions?: React.ReactNode;
}

/** Page H1 + one-line subtitle + optional actions, closed by a #E6DDD6 hairline. */
export function AdminPageHeader({ title, description, actions }: AdminPageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 pb-6 border-b border-[#E6DDD6] sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        <h1 className="font-semibold text-[#2F140D]">{title}</h1>
        {description ? (
          <p className="text-sm sm:text-[15px] text-[#5C4640] max-w-[64ch]">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-3 shrink-0">{actions}</div> : null}
    </div>
  );
}

export interface UnderlineTabsProps<T extends string | number> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: React.ReactNode }>;
  /** Optional aria-controls for tab panels. */
  panelId?: string;
}

/** Underline-only tabs: border-b, active border-b-2 border-[#2F140D] (never boxed pills). */
export function UnderlineTabs<T extends string | number>({
  label,
  value,
  onChange,
  options,
  panelId,
}: UnderlineTabsProps<T>) {
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-1 border-b border-[#E6DDD6] -mt-px">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={panelId}
            onClick={() => onChange(opt.value)}
            className={`px-3 pb-3 pt-1 text-sm whitespace-nowrap border-b-2 -mb-px min-h-[44px] min-w-[44px] transition-colors cursor-pointer rounded-none ${
              active
                ? 'border-[#2F140D] text-[#2F140D] font-medium'
                : 'border-transparent text-[#5C4640] hover:text-[#2F140D]'
            } ${FOCUS_RING}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
