import React, { type ReactNode } from 'react';
import { X } from 'lucide-react';

// ─── ボタン ───────────────────────────────────────
interface BtnProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger';
  size?: 'sm' | 'md';
}

export const Btn: React.FC<BtnProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}) => {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
  const sizes = size === 'sm' ? 'text-xs px-2.5 py-1.5' : 'text-sm px-4 py-2';
  const variants: Record<string, string> = {
    primary: 'bg-accent text-white hover:bg-accent-hover',
    secondary: 'bg-surface text-primary border border-border hover:border-muted',
    danger: 'bg-transparent text-red-400 border border-red-400/40 hover:bg-red-400/10',
  };
  return (
    <button className={`${base} ${sizes} ${variants[variant]} ${className}`} {...rest}>
      {children}
    </button>
  );
};

// ─── テキスト入力 ─────────────────────────────────
interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export const Input: React.FC<InputProps> = ({ label, className = '', ...rest }) => (
  <label className="block">
    {label && <span className="block text-xs text-muted mb-1">{label}</span>}
    <input
      className={`w-full bg-bg border border-border rounded-md px-3 py-2 text-sm text-primary
        outline-none focus:border-accent transition-colors ${className}`}
      {...rest}
    />
  </label>
);

// ─── セレクト ─────────────────────────────────────
interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}

export const Select: React.FC<SelectProps> = ({ label, className = '', children, ...rest }) => (
  <label className="block">
    {label && <span className="block text-xs text-muted mb-1">{label}</span>}
    <select
      className={`w-full bg-bg border border-border rounded-md px-3 py-2 text-sm text-primary
        outline-none focus:border-accent transition-colors ${className}`}
      {...rest}
    >
      {children}
    </select>
  </label>
);

// ─── モーダル ─────────────────────────────────────
interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export const Modal: React.FC<ModalProps> = ({ open, title, onClose, children }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-surface border border-border rounded-xl shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <h3 className="font-bold text-primary text-sm">{title}</h3>
          <button
            onClick={onClose}
            className="text-muted hover:text-primary transition-colors"
            aria-label="閉じる"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
};
