import { cn } from '../lib/cn.js';

export interface LogoProps {
  className?: string;
  label?: 'Speaking' | 'Writing';
}

export function Logo({ className, label = 'Speaking' }: LogoProps) {
  return (
    <span className={cn('flex items-baseline gap-1.5 select-none', className)}>
      <span className="text-xl font-bold tracking-tight text-white">{label}</span>
    </span>
  );
}
