import React from 'react';

interface FormFieldProps {
  label: string;
  required?: boolean;
  children: React.ReactNode;
  hint?: string;
}

export const FormField: React.FC<FormFieldProps> = ({ label, required, children, hint }) => (
  <div className="mb-4">
    <label className="block text-sm text-muted mb-1">
      {label}{required && <span className="text-red-400 ml-1">*</span>}
    </label>
    {children}
    {hint && <p className="text-xs text-muted mt-1">{hint}</p>}
  </div>
);

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

export const Input: React.FC<InputProps> = ({ style, className, ...props }) => (
  <input
    style={style}
    {...props}
    className={`
      ${style ? '' : 'w-full'} px-3 py-2 rounded-md border border-border
      bg-bg text-primary text-sm
      focus:outline-none focus:ring-2 focus:ring-accent
      ${className ?? ''}
    `}
  />
);

interface TextAreaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

export const TextArea: React.FC<TextAreaProps> = (props) => (
  <textarea
    {...props}
    className={`
      w-full px-3 py-2 rounded-md border border-border
      bg-bg text-primary text-sm resize-none
      focus:outline-none focus:ring-2 focus:ring-accent
      ${props.className ?? ''}
    `}
  />
);

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  children: React.ReactNode;
}

export const Select: React.FC<SelectProps> = ({ children, ...props }) => (
  <select
    {...props}
    className={`
      w-full px-3 py-2 rounded-md border border-border
      bg-bg text-primary text-sm
      focus:outline-none focus:ring-2 focus:ring-accent
      ${props.className ?? ''}
    `}
  >
    {children}
  </select>
);

interface BtnProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger';
  size?: 'sm' | 'md';
}

export const Btn: React.FC<BtnProps> = ({ variant = 'primary', size = 'md', children, ...props }) => {
  const variantClass = {
    primary: 'bg-accent hover:bg-accent-hover text-white',
    secondary: 'border border-border text-muted hover:text-primary hover:border-accent',
    danger: 'bg-red-600 hover:bg-red-700 text-white',
  }[variant];
  const sizeClass = size === 'sm' ? 'px-3 py-1 text-xs' : 'px-4 py-2 text-sm';

  return (
    <button
      {...props}
      className={`
        rounded-md font-medium transition-colors
        disabled:opacity-50 disabled:cursor-not-allowed
        ${variantClass} ${sizeClass}
        ${props.className ?? ''}
      `}
    >
      {children}
    </button>
  );
};
