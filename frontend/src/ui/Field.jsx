import { Children, cloneElement, createContext, isValidElement, useContext, useId } from 'react';
import { controlClass } from './styles';

// A label above one control, linked to it (useId → htmlFor/id) so tapping the label focuses the
// field and screen readers read the label. TextInput / Select / Textarea pick the id up from
// context; a raw <input>, <select>, <textarea> or <button> passed as the only child gets it
// cloned in.

const FieldContext = createContext(null);

const LABEL_LOOKS = {
  // Reports and filter bars: small capitals.
  caps: 'mb-1 text-[10px] font-bold uppercase tracking-wider text-brand-text-dim',
  // Forms: plain small label.
  form: 'mb-1 text-xs font-medium text-brand-text-dim',
};

const LINKABLE = new Set(['input', 'select', 'textarea', 'button']);

export function Field({ label, hint, error, required = false, look = 'caps', className = '', labelClassName, children }) {
  const id = useId();
  const only = Children.count(children) === 1 && isValidElement(children) ? children : null;
  const ownId = only?.props?.id;
  const controlId = ownId || id;
  const described = [hint && `${controlId}-hint`, error && `${controlId}-error`].filter(Boolean).join(' ') || undefined;
  const linked = only && typeof only.type === 'string' && LINKABLE.has(only.type) && !ownId
    ? cloneElement(only, { id: controlId, 'aria-describedby': only.props['aria-describedby'] || described, 'aria-invalid': only.props['aria-invalid'] ?? (error ? true : undefined) })
    : children;
  return (
    <FieldContext.Provider value={{ id: controlId, describedBy: described, invalid: !!error }}>
      <div className={`flex flex-col ${className}`}>
        {label && (
          <label htmlFor={controlId} className={labelClassName || LABEL_LOOKS[look] || LABEL_LOOKS.caps}>
            {label}{required && <span aria-hidden="true"> *</span>}
          </label>
        )}
        {linked}
        {hint && !error && <p id={`${controlId}-hint`} className="mt-1 text-[11px] text-brand-text-dim leading-snug">{hint}</p>}
        {error && <p id={`${controlId}-error`} className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </FieldContext.Provider>
  );
}

/** Props that tie a control to the Field around it (if any). Explicit props win. */
function useFieldProps(rest) {
  const field = useContext(FieldContext);
  if (!field) return {};
  return {
    id: rest.id ?? field.id,
    'aria-describedby': rest['aria-describedby'] ?? field.describedBy,
    'aria-invalid': rest['aria-invalid'] ?? (field.invalid || undefined),
  };
}

/** onChange gets the value first (the event second), as reports have always used it. */
export function TextInput({ value, onChange, placeholder, type = 'text', className = '', ref, ...rest }) {
  const linked = useFieldProps(rest);
  return (
    <input
      ref={ref}
      type={type} value={value ?? ''} placeholder={placeholder}
      onChange={(e) => onChange?.(e.target.value, e)}
      className={`${controlClass} ${className}`}
      {...rest}
      {...linked}
    />
  );
}

export function Textarea({ value, onChange, rows = 3, className = '', ref, ...rest }) {
  const linked = useFieldProps(rest);
  return (
    <textarea
      ref={ref}
      rows={rows} value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value, e)}
      className={`${controlClass} ${className}`}
      {...rest}
      {...linked}
    />
  );
}

/** `options` = [{ id | value, label }]; or pass <option> children instead. */
export function Select({ value, onChange, options, className = '', children, ref, ...rest }) {
  const linked = useFieldProps(rest);
  return (
    <select
      ref={ref}
      value={value}
      onChange={(e) => onChange?.(e.target.value, e)}
      className={`${className.includes('bg-transparent') ? '' : controlClass} ${className}`}
      {...rest}
      {...linked}
    >
      {options ? options.map(o => <option key={o.id ?? o.value} value={o.id ?? o.value} disabled={o.disabled}>{o.label}</option>) : children}
    </select>
  );
}

/** A value shown read-only, laid out like a Field (same label look), for view mode. */
export function FieldValue({ label, children, empty = 'N/A', className = '' }) {
  const has = children !== undefined && children !== null && children !== '' && children !== false;
  return (
    <div className={`flex flex-col ${className}`}>
      <p className={LABEL_LOOKS.form}>{label}</p>
      <div className="text-sm font-semibold text-brand-text leading-snug whitespace-pre-line break-words">{has ? children : <span className="font-normal text-brand-text-dim">{empty}</span>}</div>
    </div>
  );
}
