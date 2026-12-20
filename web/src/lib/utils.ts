import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * shadcn/ui's class merger: clsx for conditionals, tailwind-merge so a
 * caller's className overrides a primitive's default utility of the same group.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
