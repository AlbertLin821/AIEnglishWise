import { cn } from '../lib/cn.js';

export interface LogoProps {
  className?: string;
  label?: 'Speaking' | 'Writing';
}

export function Logo({ className, label = 'Speaking' }: LogoProps) {
  return (
    <span className={cn('aew-logo flex items-center gap-2.5 select-none', className)}>
      <span className="aew-logo__mark" aria-hidden="true" />
      <span className="aew-logo__text">
        <strong>AIEnglishWise</strong>
        <small>{label}</small>
      </span>
    </span>
  );
}
