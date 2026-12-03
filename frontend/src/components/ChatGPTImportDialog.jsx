import { useId, useRef, useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { notify } from '../ui/dialogs';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { controlClass } from '../ui/styles';

/**
 * "Import from ChatGPT": shows format instructions to copy into ChatGPT and a box for
 * its reply. `onImport(text)` fills the editor and throws (with a message to show) if
 * the text can't be used; the dialog stays open until it succeeds.
 *
 * With `ownText` (the daily report) people paste their own text first; the ChatGPT
 * instructions become an optional step for tidying it up. `ownText` is
 * { title, hint, placeholder }.
 */
export default function ChatGPTImportDialog({ prompt, what, fillLabel, onImport, onClose, ownText }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const promptRef = useRef(null);
  const promptId = useId();
  const pasteId = useId();

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      // Older WKWebViews lack the async clipboard API; fall back to selecting the text.
      promptRef.current?.select();
      if (!document.execCommand('copy')) {
        notify('Could not copy automatically. Select the instructions and copy them manually.', 'error');
        return;
      }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const submit = async () => {
    try {
      await onImport(text);
    } catch (err) {
      setError(err.message);
    }
  };

  const promptBox = (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <label htmlFor={promptId} className="text-xs font-bold text-brand-text-dim uppercase tracking-wider">{ownText ? 'Give ChatGPT these instructions with your notes' : `1. Give ChatGPT these instructions with your ${what}`}</label>
        <Button size="sm" icon={copied ? Check : Copy} onClick={copyPrompt}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <textarea
        ref={promptRef}
        id={promptId}
        readOnly
        value={prompt}
        rows={6}
        className="w-full bg-brand-bg border border-brand-card-border rounded-lg py-2 px-3 text-xs font-mono text-brand-text-dim focus:outline-none"
      />
    </div>
  );

  const pasteBox = (
    <div>
      <label htmlFor={pasteId} className="block text-xs font-bold text-brand-text-dim uppercase tracking-wider mb-2">{ownText ? `Paste your ${what}` : "2. Paste ChatGPT's reply"}</label>
      {ownText?.hint && <p className="text-xs text-brand-text-dim mb-2">{ownText.hint}</p>}
      <textarea
        id={pasteId}
        value={text}
        onChange={(e) => { setText(e.target.value); setError(''); }}
        rows={ownText ? 10 : 8}
        placeholder={ownText?.placeholder || 'Paste the whole reply here'}
        className={`w-full ${controlClass} ${ownText ? '' : 'font-mono'}`}
      />
      {error && <Alert tone="error" className="mt-2">{error}</Alert>}
    </div>
  );

  return (
    <Modal
      size="lg"
      title={ownText?.title || 'Import from ChatGPT'}
      onClose={onClose}
      dirty={!!text.trim()}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={!text.trim()}>{fillLabel}</Button>
        </>
      }
    >
        <div className="space-y-5">
          {ownText ? (
            <>
              {pasteBox}
              <details className="group rounded-lg border border-brand-card-border p-3">
                <summary className="cursor-pointer text-sm font-medium text-brand-text">Want ChatGPT to tidy your notes first? (optional)</summary>
                <div className="mt-3 space-y-2">
                  {promptBox}
                  <p className="text-xs text-brand-text-dim">Then paste ChatGPT's reply in the box above instead.</p>
                </div>
              </details>
            </>
          ) : (
            <>
              {promptBox}
              {pasteBox}
            </>
          )}

        </div>
    </Modal>
  );
}
