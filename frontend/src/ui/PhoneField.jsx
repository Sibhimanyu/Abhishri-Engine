import { Field } from './Field';
import { controlClass } from './styles';
import { formatPhones } from '../../../functions/src/shared/phone.mjs';
import { phoneProblem } from '../utils/phoneFields';

/**
 * The one phone input. Free typing (spaces, 0 or +91 prefixes, two numbers when `multiple`);
 * tidies to "+91 98765 43210" when you leave the field and says what to fix if something can't
 * be read. Saving goes through storePhoneFields (utils/phoneFields.js).
 */
export default function PhoneField({ label, value, onChange, multiple = false, required = false, className = '', inputClassName = '', labelClassName = '', look, placeholder }) {
  const problem = value ? phoneProblem(value, { multiple }) : null;
  const tidy = () => { if (value && !problem) onChange(formatPhones(value)); };
  return (
    <Field
      label={label}
      required={required}
      error={problem}
      hint={multiple ? 'Separate two numbers with a comma.' : null}
      className={className}
      look={look}
      labelClassName={labelClassName || (look ? undefined : 'block text-sm font-medium text-brand-text-dim mb-1')}
    >
      <input
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        onBlur={tidy}
        required={required}
        placeholder={placeholder ?? (multiple ? '+91 98765 43210, …' : '+91 98765 43210')}
        className={`${inputClassName || `w-full ${controlClass}`} ${problem ? 'border-red-500/60' : ''}`}
      />
    </Field>
  );
}
