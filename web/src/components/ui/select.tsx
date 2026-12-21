import React from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';

import { cn } from '../../lib/utils';

/**
 * shadcn-style Select (Radix Select) restyled to DESIGN.md:
 * white trigger with the #9B867B border, 44px minimum height, #2F140D focus ring,
 * white popover with --shadow-overlay, espresso check on the chosen item.
 */
export interface SelectOption {
  value: string;
  label: string;
}

export interface AdminSelectProps {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** Accessible name when no visible <label htmlFor> points at the trigger. */
  ariaLabel?: string;
  /** Id of helper or error text describing the selected value. */
  ariaDescribedBy?: string;
  /** Marks the trigger invalid for assistive tech when validation fails. */
  ariaInvalid?: boolean;
}

/** Sentinel so an empty string ("All Types") can be a real Radix Select option. */
const EMPTY_VALUE = '__empty__';

export const ADMIN_SELECT_TRIGGER =
  'w-full min-h-[44px] px-3.5 py-2.5 rounded-[6px] border border-[#9B867B] bg-white text-sm text-[#2F140D] ' +
  'inline-flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ' +
  'hover:border-[#2F140D] data-[placeholder]:text-[#6E5851] ' +
  'data-[state=open]:border-[#2F140D] disabled:opacity-60 disabled:cursor-not-allowed ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2';

export const ADMIN_SELECT_CONTENT =
  'z-[60] min-w-[var(--radix-select-trigger-width)] max-h-[min(320px,var(--radix-select-content-available-height))] ' +
  'overflow-y-auto rounded-[6px] border border-[#E6DDD6] bg-white p-1 shadow-[0_12px_32px_rgba(47,20,13,0.14)] ' +
  'text-[#2F140D] select-pop origin-[var(--radix-select-content-transform-origin)]';

export function AdminSelect({
  id,
  value,
  onValueChange,
  options,
  placeholder = 'Select',
  disabled,
  className,
  ariaLabel,
  ariaDescribedBy,
  ariaInvalid,
}: AdminSelectProps) {
  // Radix treats "" as no selection, so the "all" option carries a sentinel internally.
  const hasEmpty = options.some((opt) => opt.value === '');
  const internalValue = value === '' ? EMPTY_VALUE : value;
  return (
    <SelectPrimitive.Root
      value={internalValue}
      onValueChange={(v) => onValueChange(v === EMPTY_VALUE ? '' : v)}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid || undefined}
        className={cn(ADMIN_SELECT_TRIGGER, className)}
      >
        <span className="min-w-0 truncate">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown className="w-4 h-4 shrink-0 text-[#5C4640]" aria-hidden="true" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content position="popper" sideOffset={6} collisionPadding={12} className={ADMIN_SELECT_CONTENT}>
          <SelectPrimitive.Viewport className="p-0">
            {options.map((opt) => (
              <SelectPrimitive.Item
                key={opt.value || EMPTY_VALUE}
                value={opt.value === '' && hasEmpty ? EMPTY_VALUE : opt.value}
                className={cn(
                  'relative flex min-h-[44px] w-full cursor-pointer select-none items-center rounded-[4px] py-2 pl-3 pr-9',
                  'text-sm text-[#2F140D] outline-none transition-colors',
                  'data-[highlighted]:bg-[#F5EFEA] data-[state=checked]:font-medium'
                )}
              >
                <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator className="absolute right-2.5 inline-flex items-center">
                  <Check className="w-4 h-4 text-[#2F140D]" aria-hidden="true" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
