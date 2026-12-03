// The page drawn by the ui-harness: every building block in src/ui.
import { useState } from 'react';
import { Plus, Save, Trash2, Pencil, X, Users, Settings, CalendarDays, Search } from 'lucide-react';
import Button from '../../src/ui/Button';
import { Field, TextInput, Select, Textarea } from '../../src/ui/Field';
import Modal from '../../src/ui/Modal';
import Alert from '../../src/ui/Alert';
import Segmented from '../../src/ui/Segmented';
import PhoneField from '../../src/ui/PhoneField';
import { SectionCard, EmptyState, PageHeader } from '../../src/ui/Layout';

const q = new URLSearchParams(location.search);

export default function Gallery() {
  const [tab, setTab] = useState('preschool');
  const [name, setName] = useState('Aarav');
  const [cls, setCls] = useState('LKG');
  const [phone, setPhone] = useState('98765 4321');
  const [modal, setModal] = useState(q.get('modal'));
  return (
    <div className="min-h-dvh bg-brand-bg text-brand-text p-4 md:p-8 space-y-6">
      <PageHeader title="Building blocks" subtitle="Every shared piece in src/ui" icon={Settings}
        actions={<><Button icon={Search}>Find</Button><Button variant="primary" icon={Plus}>Add student</Button></>} />

      <SectionCard title="Buttons" subtitle="primary / secondary / ghost / danger · md / sm / icon · loading" padded>
        <div className="flex flex-wrap gap-2 items-center">
          <Button variant="primary" icon={Save}>Save</Button>
          <Button icon={Pencil}>Edit</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="danger" icon={Trash2}>Delete</Button>
          <Button variant="primary" loading>Saving…</Button>
          <Button disabled>Disabled</Button>
        </div>
        <div className="flex flex-wrap gap-2 items-center mt-3">
          <Button variant="primary" size="sm" icon={Plus}>Add</Button>
          <Button size="sm">Small</Button>
          <Button variant="ghost" size="sm">Ghost</Button>
          <Button variant="danger" size="sm">Remove</Button>
          <Button size="icon" icon={Pencil} aria-label="Edit" />
          <Button variant="ghost" size="icon" icon={X} aria-label="Close" />
          <Button variant="danger" size="icon" icon={Trash2} aria-label="Delete" />
          <Button variant="primary" size="icon" icon={Plus} aria-label="Add" loading />
        </div>
      </SectionCard>

      <SectionCard title="Fields" padded>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Field label="Student name" required><TextInput value={name} onChange={setName} className="w-full" /></Field>
          <Field label="Class" look="form"><Select value={cls} onChange={setCls} options={[{ value: 'LKG', label: 'LKG' }, { value: 'UKG', label: 'UKG' }]} /></Field>
          <Field label="Amount" hint="In rupees, no paise." look="form"><input className="w-full bg-brand-bg border border-brand-card-border rounded-lg px-3 py-2 text-sm" defaultValue="4500" /></Field>
          <Field label="Reason" error="Please say why." look="form"><TextInput value="" onChange={() => {}} /></Field>
          <PhoneField label="Father's phone" value={phone} onChange={setPhone} multiple />
          <Field label="Notes" look="form" className="sm:col-span-2 lg:col-span-3"><Textarea value="Prefers the morning batch." onChange={() => {}} /></Field>
        </div>
      </SectionCard>

      <SectionCard title="Alerts" padded>
        <div className="space-y-3">
          <Alert tone="error">Failed to record the payment: network error</Alert>
          <Alert tone="warning" title="Two numbers can't be read">Fix them on the student's profile before sending.</Alert>
          <Alert tone="info" onDismiss={() => {}}>Templates are checked by Arattai before they can be used.</Alert>
          <Alert tone="success" action={<Button size="sm">Undo</Button>}>Saved. Parents will see it tomorrow.</Alert>
        </div>
      </SectionCard>

      <SectionCard title="Segmented">
        <div className="p-4 md:p-6 space-y-4">
          <Segmented ariaLabel="Who to mark" value={tab} onChange={setTab} fill options={[
            { value: 'preschool', label: 'Preschool' }, { value: 'tuition', label: 'Tuition' }, { value: 'staff', label: 'Staff' }]} />
          <Segmented ariaLabel="Settings pages" value="users" options={[
            { value: 'users', label: 'Users and roles', icon: Users, to: '/a' },
            { value: 'att', label: 'Attendance location', icon: CalendarDays, to: '/b' },
            { value: 'tpl', label: 'Templates', icon: Settings, to: '/c', badge: 3, badgeTitle: '3 waiting' },
            { value: 'log', label: 'Notification log', to: '/d' }]} />
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <SectionCard title="Empty state"><EmptyState title="No students found" hint="Try a different name or class." action={<Button variant="primary" size="sm" icon={Plus}>Add student</Button>} /></SectionCard>
        <SectionCard title="Compact empty state" actions={<Button size="sm">Refresh</Button>}><EmptyState compact title="No remarks yet" /></SectionCard>
      </div>

      <div className="flex gap-2">
        <Button onClick={() => setModal('form')}>Open form modal</Button>
        <Button onClick={() => setModal('long')}>Open long modal</Button>
      </div>

      {modal === 'form' && (
        <Modal title="Edit fee plan" subtitle="Changes apply to new invoices." icon={Pencil} onClose={() => setModal(null)} dirty
          onSubmit={() => setModal(null)}
          footer={<><Button variant="ghost" onClick={() => setModal(null)}>Cancel</Button><Button type="submit" variant="primary" icon={Save}>Save plan</Button></>}>
          <div className="space-y-4">
            <Field label="Plan name" look="form"><TextInput value="Preschool 2026-27" onChange={() => {}} className="w-full" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Term fee" look="form"><TextInput value="18000" onChange={() => {}} /></Field>
              <Field label="Terms" look="form"><Select value="3" onChange={() => {}} options={[{ value: '3', label: '3 terms' }]} /></Field>
            </div>
            <Alert tone="warning">12 students are on this plan.</Alert>
          </div>
        </Modal>
      )}
      {modal === 'long' && (
        <Modal title="Audit log entry with a long title that wraps onto two lines" onClose={() => setModal(null)} size="lg"
          footer={<Button onClick={() => setModal(null)}>Close</Button>}>
          {Array.from({ length: 40 }, (_, i) => <p key={i} className="py-1.5 border-b border-brand-card-border text-sm">Row {i + 1}: changed amount from ₹4,500 to ₹5,000</p>)}
        </Modal>
      )}
    </div>
  );
}
