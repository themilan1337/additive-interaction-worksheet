import { cn } from '@/lib/utils'

/** A Hugeicons icon, drawn by the Iconify Tailwind plugin at build time (no runtime fetch). `name` is the part after
 *  "hugeicons--"; find names at https://icon-sets.iconify.design/hugeicons/. Decorative: the label belongs on the
 *  button or text beside it. Tailwind must see the full class, so every name is a literal in a lookup, never built
 *  from a variable. */
const ICONS = {
  moon: 'icon-[hugeicons--moon-02]',
  sun: 'icon-[hugeicons--sun-03]',
  info: 'icon-[hugeicons--information-circle]',
  warning: 'icon-[hugeicons--alert-02]',
  minus: 'icon-[hugeicons--minus-sign]',
  plus: 'icon-[hugeicons--add-01]',
  copy: 'icon-[hugeicons--copy-01]',
  check: 'icon-[hugeicons--tick-02]',
  close: 'icon-[hugeicons--cancel-01]',
} as const

export type IconName = keyof typeof ICONS

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return <span aria-hidden="true" className={cn('inline-block shrink-0', ICONS[name], className)} />
}
