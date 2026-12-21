import React, { useState } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { DayPicker } from 'react-day-picker';
import { format, isValid, parse } from 'date-fns';
import { Calendar as CalendarIcon } from 'lucide-react';

import { cn } from '../../lib/utils';
import { ADMIN_SELECT_TRIGGER } from './select';

/** Parse a stored YYYY-MM-DD string as a local calendar date (never UTC midnight). */
export function parseIsoDate(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = parse(value, 'yyyy-MM-dd', new Date());
  return isValid(date) ? date : undefined;
}

/** Format a local calendar date as YYYY-MM-DD for the ledger filters. */
export function toIsoDate(date: Date | undefined): string {
  return date ? format(date, 'yyyy-MM-dd') : '';
}

export interface DatePickerProps {
  id?: string;
  /** YYYY-MM-DD, or an empty string when unset. */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  /** Optional lower bound for selectable days (YYYY-MM-DD). */
  from?: string;
  /** Optional upper bound for selectable days (YYYY-MM-DD). */
  to?: string;
}

/**
 * shadcn-style Date Picker: Popover + Calendar trigger with the same field look as the
 * native inputs (#9B867B border, 44px minimum height, #2F140D focus ring) and a
 * "Clear" action so a filter can be emptied without typing.
 */
export function DatePicker({
  id,
  value,
  onChange,
  placeholder = 'Pick a date',
  disabled,
  className,
  ariaLabel,
  from,
  to,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const selected = parseIsoDate(value);
  const fromDate = from ? parseIsoDate(from) : undefined;
  const toDate = to ? parseIsoDate(to) : undefined;

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        className={cn(ADMIN_SELECT_TRIGGER, !selected && 'text-[#6E5851]', className)}
      >
        <span className={cn('min-w-0 truncate', selected && 'tabular-price')}>
          {selected ? format(selected, 'd MMM yyyy') : placeholder}
        </span>
        <CalendarIcon className="w-4 h-4 shrink-0 text-[#5C4640]" aria-hidden="true" />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-[60] rounded-[6px] border border-[#E6DDD6] bg-white p-3 shadow-[0_12px_32px_rgba(47,20,13,0.14)] select-pop origin-[var(--radix-popover-content-transform-origin)]"
        >
          <DayPicker
            mode="single"
            selected={selected}
            defaultMonth={selected ?? fromDate ?? new Date()}
            onSelect={(day) => {
              onChange(toIsoDate(day));
              setOpen(false);
            }}
            disabled={[
              ...(fromDate ? [{ before: fromDate }] : []),
              ...(toDate ? [{ after: toDate }] : []),
            ]}
            showOutsideDays
            classNames={DAY_PICKER_CLASSES}
          />
          <div className="mt-2 pt-2 border-t border-[#E6DDD6] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
              disabled={!selected}
              className="min-h-[44px] px-2 text-sm font-medium text-[#5C4640] hover:text-[#2F140D] rounded-[6px] underline decoration-[#9E6E24] underline-offset-4 disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2 cursor-pointer"
            >
              Clear
            </button>
            <span className="text-xs text-[#5C4640] tabular-price pr-1">
              {format(new Date(), 'd MMM yyyy')}
            </span>
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/**
 * react-day-picker v9 class map (function form so state data-attributes are wrapped
 * with Tailwind variants and no external rdp stylesheet is needed).
 * Row/day cells are 44px targets; selected day is espresso with white text; today gets
 * a gold rule underneath; outside days are muted.
 */
export const DAY_PICKER_CLASSES = {
  root: 'rdp-root text-sm text-[#2F140D] [&_.rdp-chevron]:w-4 [&_.rdp-chevron]:h-4',
  months: 'flex',
  month: 'space-y-2',
  month_caption: 'flex items-center justify-center h-11 px-10',
  caption_label: 'text-sm font-medium text-[#2F140D]',
  nav: 'absolute inset-x-0 top-0 flex items-center justify-between h-11 pointer-events-none',
  button_previous:
    'pointer-events-auto inline-flex items-center justify-center w-11 h-11 rounded-[6px] text-[#2F140D] hover:bg-[#F5EFEA] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2',
  button_next:
    'pointer-events-auto inline-flex items-center justify-center w-11 h-11 rounded-[6px] text-[#2F140D] hover:bg-[#F5EFEA] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2',
  month_grid: 'border-collapse',
  weekdays: 'flex',
  weekday: 'w-11 h-9 inline-flex items-center justify-center text-xs font-medium text-[#5C4640]',
  weeks: 'space-y-0.5',
  week: 'flex',
  day: 'w-11 h-11 p-0 relative',
  day_button:
    'w-11 h-11 inline-flex items-center justify-center rounded-[6px] text-sm tabular-price text-[#2F140D] hover:bg-[#F5EFEA] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F140D] focus-visible:ring-offset-2',
  selected: '[&>button]:bg-[#2F140D] [&>button]:text-white [&>button]:font-medium [&>button]:hover:bg-[#421E14]',
  today: '[&>button]:font-semibold [&>button]:underline [&>button]:decoration-[#9E6E24] [&>button]:decoration-2 [&>button]:underline-offset-4',
  outside: '[&>button]:text-[#6E5851]',
  disabled: '[&>button]:opacity-40 [&>button]:cursor-not-allowed [&>button]:hover:bg-transparent',
  hidden: 'invisible',
} as const;
