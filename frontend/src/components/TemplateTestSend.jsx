import { useState } from 'react';
import { Send } from 'lucide-react';
import { TEST_NUMBERS } from '../../../functions/src/shared/staffMessages.mjs';
import { formatPhone } from '../../../functions/src/shared/phone.mjs';
import Button from '../ui/Button';

// "Send a test" on an approved staff template's page: pick one of the test numbers and send
// the template with the sample values shown on the page. The server only accepts these numbers.
export default function TemplateTestSend({ approved, onSend }) {
  const [phone, setPhone] = useState(TEST_NUMBERS[0]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const send = async () => {
    setBusy(true);
    setResult(null);
    try {
      const mode = await onSend(phone);
      setResult({ ok: true, text: mode === 'live' ? `Sent to ${formatPhone(phone)}. It should arrive on Arattai in a few seconds.` : 'Sandbox: nothing was really sent.' });
    } catch (err) {
      setResult({ ok: false, text: err?.message || 'Couldn\'t send the test.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="test-send-title" className="mt-4 rounded-2xl border border-brand-card-border bg-brand-card p-4">
      <h3 id="test-send-title" className="text-xs font-semibold uppercase tracking-wide text-brand-text-dim">Send a test</h3>
      {approved ? (
        <>
          <p className="text-xs text-brand-text-dim mt-1">Sends this template with the sample values, to one of the test numbers.</p>
          <fieldset className="mt-3 space-y-1.5">
            <legend className="sr-only">Test number</legend>
            {TEST_NUMBERS.map((n) => (
              <label key={n} className="flex items-center gap-2 min-h-9 px-2 rounded-lg cursor-pointer text-sm text-brand-text hover:bg-black/5 dark:hover:bg-white/5">
                <input type="radio" name="test-number" value={n} checked={phone === n} onChange={() => setPhone(n)} className="accent-brand-primary" />
                {formatPhone(n)}
              </label>
            ))}
          </fieldset>
          <Button className="mt-3 w-full" icon={Send} loading={busy} onClick={send}>Send test</Button>
          {result && <p role="status" className={`text-xs font-medium mt-2 ${result.ok ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>{result.text}</p>}
        </>
      ) : (
        <p className="text-xs text-brand-text-dim mt-1">Available once Arattai approves this template.</p>
      )}
    </section>
  );
}
