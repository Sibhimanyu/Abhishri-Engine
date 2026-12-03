import { useId } from 'react';
import { formatPhones } from '../../../functions/src/shared/phone.mjs';
import { phoneProblem } from '../utils/phoneFields';

/**
 * The one phone input. Free typing (spaces, 0 or +91 prefixes, two numbers when `multiple`);
 * tidies to "+91 98765 43210" when you leave the field and says what to fix if something can't
 * be read. Saving goes through storePhoneFields (utils/phoneFields.js).
 */
export default function PhoneField({ label, value, onChange, multiple = false, required = false, className = '', inputClassName = '', labelClassName = '', placeholder }) {
  const id = useId();
  const problem = value ? phoneProblem(value, { multiple }) : null;
  const tidy = () => { if (value && !problem) onChange(formatPhones(value)); };
  return (
    <div className={className}>
      {label && <label htmlFor={id} className={labelClassName || 'block text-sm font-medium text-brand-text-dim mb-1'}>{label}{required && ' *'}</label>}
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        onBlur={tidy}
        required={required}
        placeholder={placeholder ?? (multiple ? '+91 98765 43210, …' : '+91 98765 43210')}
        aria-invalid={problem ? 'true' : undefined}
        aria-describedby={problem ? `${id}-problem` : undefined}
        className={`${inputClassName || 'w-full bg-brand-bg border border-brand-card-border rounded-lg px-3 py-2 text-sm text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/40'} ${problem ? 'border-red-500/60' : ''}`}
      />
      {problem && <p id={`${id}-problem`} className="mt-1 text-xs text-red-600 dark:text-red-400">{problem}</p>}
      {multiple && !problem && <p className="mt-1 text-[11px] text-brand-text-dim">Separate two numbers with a comma.</p>}
    </div>
  );
}
