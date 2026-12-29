import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'default' | 'primary' | 'rim' | 'ghost' | 'toggle' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  children: ReactNode;
}

export function Button({ variant = 'default', className = '', type = 'button', children, ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={`nexus-button nexus-button-${variant} ${className}`.trim()}
      data-variant={variant}
      {...props}
    >
      {children}
    </button>
  );
}

export function ButtonPrimary(props: Omit<ButtonProps, 'variant'>) {
  return <Button variant="primary" {...props} />;
}

export function ButtonRim(props: Omit<ButtonProps, 'variant'>) {
  return <Button variant="rim" {...props} />;
}

export function ButtonGhost(props: Omit<ButtonProps, 'variant'>) {
  return <Button variant="ghost" {...props} />;
}

export function ButtonToggle(props: Omit<ButtonProps, 'variant' | 'aria-pressed'> & { pressed?: boolean }) {
  const { pressed = false, ...buttonProps } = props;
  return <Button variant="toggle" aria-pressed={pressed} {...buttonProps} />;
}

export function ButtonDanger(props: Omit<ButtonProps, 'variant'>) {
  return <Button variant="danger" {...props} />;
}
