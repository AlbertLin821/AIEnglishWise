import { Children, forwardRef, isValidElement, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Button as AstryxButton } from '@astryxdesign/core/Button';

import { cn } from '../lib/cn.js';

export type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger' | 'record';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS = { primary: 'primary', outline: 'secondary', ghost: 'ghost', danger: 'destructive', record: 'secondary' } as const;

function labelText(children: ReactNode): string {
  return Children.toArray(children).map((child): string => {
    if (typeof child === 'string' || typeof child === 'number') return String(child);
    if (isValidElement<{ children?: ReactNode }>(child)) return labelText(child.props.children);
    return '';
  }).join('');
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-sm gap-1.5',
  md: 'h-11 px-4 text-sm gap-2',
  lg: 'h-12 px-5 text-base gap-2',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** 圖示或文字前的小元素。 */
  icon?: ReactNode;
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    icon,
    fullWidth,
    className,
    children,
    disabled,
    type = 'button',
    ...rest
  },
  ref,
) {
  return (
    <AstryxButton
      {...rest}
      ref={ref}
      type={type}
      data-variant={variant}
      label={rest['aria-label'] ?? labelText(children)}
      variant={VARIANTS[variant]}
      size={size}
      isDisabled={disabled}
      icon={icon}
      width={fullWidth ? '100%' : undefined}
      className={cn(
        'sw-astryx-button',
        SIZES[size],
        fullWidth && 'w-full',
        className,
      )}
    >
      {children}
    </AstryxButton>
  );
});
