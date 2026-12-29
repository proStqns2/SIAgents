import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'ghost';
  children: ReactNode;
}

export function Button({ variant = 'default', className = '', children, ...props }: ButtonProps) {
  return (
    <button className={`nexus-button nexus-button-${variant} ${className}`.trim()} {...props}>
      {children}
    </button>
  );
}
