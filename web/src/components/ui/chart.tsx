import React from 'react';
import { cn } from '../../lib/utils';

export interface AdminChartTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string | number;
    value?: number | string;
    color?: string;
    payload?: Record<string, unknown>;
  }>;
  label?: string | number;
  /** Formats the value row; defaults to the raw value with tabular numerals. */
  valueFormatter?: (value: number | string, name?: string | number) => string;
}

function formatTooltipValue(
  value: number | string | undefined,
  name: string | number | undefined,
  valueFormatter?: (value: number | string, name?: string | number) => string
): string {
  if (value === undefined) return '';
  if (valueFormatter) return valueFormatter(value, name);
  return typeof value === 'number' ? value.toLocaleString('en-US') : String(value);
}

/**
 * Styled Recharts tooltip content (shadcn chart pattern: a plain React
 * component handed to `<Tooltip content={<AdminChartTooltip />} />`).
 *
 * Recharts' `contentStyle` only styles the wrapper; by default the label and
 * value rows inherit white-on-white text. This renders the white surface
 * itself, with #2F140D label and #5C4640 series names.
 */
export function AdminChartTooltip({
  active,
  payload,
  label,
  valueFormatter,
}: AdminChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div
      role="status"
      className={cn(
        'rounded-[6px] border border-[#E6DDD6] bg-white px-3 py-2',
        'shadow-overlay text-[13px] leading-snug text-[#2F140D]',
        'font-sans tabular-nums'
      )}
    >
      {label !== undefined && label !== '' && (
        <div className="mb-1 font-medium text-[#2F140D]">{label}</div>
      )}
      <div className="space-y-1">
        {(payload ?? []).map((entry, idx) => (
          <div key={`${entry.name ?? 'series'}-${idx}`} className="flex items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: entry.color ?? '#9E6E24' }}
              aria-hidden="true"
            />
            {entry.name !== undefined && (
              <span className="text-[#5C4640]">{entry.name}</span>
            )}
            <span className="ml-auto pl-3 font-medium text-[#2F140D]">
              {formatTooltipValue(entry.value, entry.name, valueFormatter)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
