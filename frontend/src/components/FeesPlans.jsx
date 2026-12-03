import { CenteredSpinner } from './Spinner';
import React, { useState, useEffect } from 'react';
import { collection, doc, addDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { getDocs } from '../utils/firestoreRead';
import { firestore } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Search, Plus, Edit2, Trash2, IndianRupee } from 'lucide-react';
import { logAudit } from '../utils/auditLog';
import { notify, confirm } from '../ui/dialogs';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { Field } from '../ui/Field';
import { EmptyState } from '../ui/Layout';
import { controlClass } from '../ui/styles';

export default function FeesPlans() {
  const { currentUser, userData } = useAuth();
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [saving, setSaving] = useState(false);
  // The package as it was when the editor opened, to tell whether anything was typed.
  const [planAtOpen, setPlanAtOpen] = useState(null);

  const isMaster = userData?.isAdmin || userData?.role === 'admin' || userData?.permissions === true;
  const perms = userData?.permissions?.fees_accounting || {};
  const canEdit = isMaster || perms.config === true;

  const loadPlans = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(firestore, 'fee_plans'));
      const data = [];
      snap.forEach(d => {
        data.push({ id: d.id, ...d.data() });
      });
      
      data.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setPlans(data);
    } catch (err) {
      console.error("Failed to load plans", err);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadPlans();
  }, []);

  const openNewPlan = () => {
    const fresh = {
      id: null,
      name: '',
      billingCycle: 12,
      startMonth: 5,
      components: [
        { uid: `comp_${Date.now()}_1`, name: '', frequency: 'monthly', amount: 0 }
      ]
    };
    setEditingPlan(fresh);
    setPlanAtOpen(fresh);
    setIsModalOpen(true);
  };

  const openEditPlan = (plan) => {
    setEditingPlan({ ...plan });
    setPlanAtOpen({ ...plan });
    setIsModalOpen(true);
  };

  const handleAddComponent = () => {
    setEditingPlan(prev => ({
      ...prev,
      components: [
        ...prev.components,
        { uid: `comp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`, name: '', frequency: 'monthly', amount: 0 }
      ]
    }));
  };

  const handleRemoveComponent = (uid) => {
    setEditingPlan(prev => ({
      ...prev,
      components: prev.components.filter(c => c.uid !== uid)
    }));
  };

  const handleComponentChange = (uid, field, value) => {
    setEditingPlan(prev => ({
      ...prev,
      components: prev.components.map(c => 
        c.uid === uid ? { ...c, [field]: value } : c
      )
    }));
  };

  const handleSave = async () => {
    if (!editingPlan.name.trim()) return notify("Plan name is required.", 'error');
    
    // Clean up empty components
    const cleanComponents = editingPlan.components.filter(c => c.name.trim() !== '');
    
    setSaving(true);
    try {
      const payload = {
        name: editingPlan.name.trim(),
        billingCycle: parseInt(editingPlan.billingCycle) || 12,
        startMonth: parseInt(editingPlan.startMonth) || 5,
        components: cleanComponents.map(c => ({
          uid: c.uid,
          name: c.name,
          amount: parseFloat(c.amount) || 0,
          frequency: c.frequency,
          type: 'academic'
        })),
        updatedAt: serverTimestamp(),
        updatedBy: currentUser?.email || null
      };

      const plansRef = collection(firestore, 'fee_plans');

      if (editingPlan.id) {
        await updateDoc(doc(plansRef, editingPlan.id), payload);
        logAudit({
          action: 'FEE_PLAN_UPDATED',
          module: 'fees_accounting',
          targetId: editingPlan.id,
          targetName: payload.name,
          performedBy: currentUser?.email,
          details: { billingCycle: payload.billingCycle, componentCount: payload.components.length }
        });
      } else {
        const newPlanRef = await addDoc(plansRef, payload);
        logAudit({
          action: 'FEE_PLAN_CREATED',
          module: 'fees_accounting',
          targetId: newPlanRef.id,
          targetName: payload.name,
          performedBy: currentUser?.email,
          details: { billingCycle: payload.billingCycle, componentCount: payload.components.length }
        });
      }

      setIsModalOpen(false);
      loadPlans();
    } catch (err) {
      console.error("Failed to save plan", err);
      notify("Failed to save the fee package.", 'error');
    }
    setSaving(false);
  };

  const handleDelete = async (planId, planName) => {
    if (await confirm({ message: `Are you sure you want to delete the package "${planName}"? This action cannot be undone.`, confirmLabel: 'Delete', danger: true })) {
      try {
        await deleteDoc(doc(firestore, 'fee_plans', planId));
        logAudit({
          action: 'FEE_PLAN_DELETED',
          module: 'fees_accounting',
          targetId: planId,
          targetName: planName,
          performedBy: currentUser?.email,
          details: {}
        });
        loadPlans();
      } catch (err) {
        console.error("Failed to delete plan", err);
        notify("Failed to delete the fee package.", 'error');
      }
    }
  };

  if (loading && plans.length === 0) {
    return (
      <CenteredSpinner />
    );
  }

  const filtered = plans.filter(p => 
    (p.name || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="bg-brand-card border border-brand-card-border rounded-xl shadow-sm overflow-hidden relative">
      <div className="p-4 md:p-6 border-b border-brand-card-border flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-black/5 dark:bg-white/5">
        <div className="relative w-full sm:w-auto">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={16} />
          <input 
            type="text" placeholder="Search fee packages..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
            aria-label="Search fee packages"
            className={`${controlClass} pl-9 w-full sm:w-64`}
          />
        </div>
        {canEdit && (
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <Button variant="primary" icon={Plus} onClick={openNewPlan} className="w-full sm:w-auto">
              New Package
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 p-6">
        {filtered.length === 0 ? (
          <div className="col-span-full border-2 border-dashed border-brand-card-border rounded-xl">
            <EmptyState title="No fee packages found." />
          </div>
        ) : (
          filtered.map(p => {
            const monthlyTotal = (p.components || []).filter(c => c.frequency === 'monthly').reduce((acc, c) => acc + c.amount, 0);
            const oneTimeTotal = (p.components || []).filter(c => c.frequency === 'onetime').reduce((acc, c) => acc + c.amount, 0);
            
            const billingCycle = p.billingCycle || 12;
            const annualTotal = (monthlyTotal * billingCycle) + oneTimeTotal;

            return (
              <div key={p.id} className="border border-brand-card-border rounded-xl p-5 hover:border-brand-primary/50 hover:shadow-md transition-all bg-brand-bg dark:bg-black/20 group relative">
                <h3 className="font-bold text-lg text-brand-text mb-1 pr-16">{p.name}</h3>
                <div className="text-xs text-brand-text-dim mb-4 uppercase tracking-wider font-semibold">
                  {p.wing || 'All Wings'}
                </div>

                <div className="space-y-3 mb-6">
                  <div className="flex justify-between items-center pb-2 border-b border-brand-card-border border-dashed">
                    <span className="text-sm text-brand-text-dim">Monthly Base</span>
                    <span className="font-bold text-brand-text">₹ {monthlyTotal.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center pb-2 border-b border-brand-card-border border-dashed">
                    <span className="text-sm text-brand-text-dim">One Time (Admission)</span>
                    <span className="font-bold text-brand-text">₹ {oneTimeTotal.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-brand-text-dim font-bold">Annual Total <span className="font-normal opacity-70">({billingCycle} mo)</span></span>
                    <span className="font-black text-brand-primary text-lg">₹ {annualTotal.toLocaleString()}</span>
                  </div>
                </div>

                {canEdit && (
                  <div className="absolute top-3 right-3 flex gap-1 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100">
                    <Button variant="ghost" size="icon" icon={Edit2} aria-label={`Edit ${p.name}`} onClick={() => openEditPlan(p)} className="hover:text-brand-primary" />
                    <Button variant="ghost" size="icon" icon={Trash2} aria-label={`Delete ${p.name}`} onClick={() => handleDelete(p.id, p.name)} className="hover:text-red-500 hover:bg-red-500/10" />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {isModalOpen && editingPlan && (
        <Modal
          size="xl"
          title={editingPlan.id ? 'Edit Fee Package' : 'Create Fee Package'}
          onClose={() => setIsModalOpen(false)}
          dirty={JSON.stringify(editingPlan) !== JSON.stringify(planAtOpen)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setIsModalOpen(false)}>Cancel</Button>
              <Button variant="primary" onClick={handleSave} loading={saving}>{saving ? 'Saving...' : 'Save Package'}</Button>
            </>
          }
        >

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                
                {/* Left Col: Setup */}
                <div className="space-y-6">
                  <Field label="Package Name" labelClassName="block text-sm font-medium text-brand-text-dim mb-1">
                    <input 
                      type="text" 
                      value={editingPlan.name} 
                      onChange={(e) => setEditingPlan({...editingPlan, name: e.target.value})}
                      className={`w-full ${controlClass}`}
                      placeholder="e.g. Nursery Regular 2024"
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Billing Cycle" labelClassName="block text-sm font-medium text-brand-text-dim mb-1">
                      <input 
                        type="number" min="1" max="12"
                        value={editingPlan.billingCycle} 
                        onChange={(e) => setEditingPlan({...editingPlan, billingCycle: e.target.value})}
                        className={`w-full ${controlClass}`}
                      />
                    </Field>
                    <Field label="Start Month" labelClassName="block text-sm font-medium text-brand-text-dim mb-1">
                      <select 
                        value={editingPlan.startMonth} 
                        onChange={(e) => setEditingPlan({...editingPlan, startMonth: e.target.value})}
                        className={`w-full ${controlClass}`}
                      >
                        {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m, i) => (
                          <option key={i} value={i}>{m}</option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  <div className="bg-brand-bg border border-brand-card-border rounded-xl p-5 mt-6">
                    <h4 className="text-xs font-bold text-brand-text-dim uppercase tracking-wider mb-2">Estimated Annual Revenue</h4>
                    <div className="text-3xl font-black text-brand-primary flex items-center gap-1">
                      <IndianRupee size={24} className="opacity-70" />
                      {(
                        (editingPlan.components.filter(c => c.frequency === 'monthly').reduce((sum, c) => sum + (parseFloat(c.amount) || 0), 0) * (parseInt(editingPlan.billingCycle) || 12)) +
                        editingPlan.components.filter(c => c.frequency === 'onetime').reduce((sum, c) => sum + (parseFloat(c.amount) || 0), 0)
                      ).toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Right Col: Components */}
                <div className="lg:col-span-2">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-bold text-brand-text">Fee Components</h3>
                    <Button variant="ghost" size="sm" icon={Plus} onClick={handleAddComponent} className="text-brand-primary hover:text-brand-primary-hover">
                      Add Item
                    </Button>
                  </div>
                  
                  <div className="space-y-3">
                    {editingPlan.components.map((comp, idx) => (
                      <div key={comp.uid} className="flex flex-wrap sm:flex-nowrap items-center gap-3 bg-black/5 dark:bg-white/5 p-3 rounded-lg border border-brand-card-border/50">
                        <div className="basis-full sm:basis-auto sm:flex-1">
                          <input 
                            type="text" value={comp.name} aria-label="Fee item name" placeholder="Fee Item Name (e.g. Tuition Fee)"
                            onChange={(e) => handleComponentChange(comp.uid, 'name', e.target.value)}
                            className={`w-full ${controlClass}`}
                          />
                        </div>
                        <div className="flex-1 min-w-0 sm:flex-none sm:w-32">
                          <select 
                            value={comp.frequency}
                            onChange={(e) => handleComponentChange(comp.uid, 'frequency', e.target.value)}
                            aria-label="How often"
                            className={`w-full ${controlClass}`}
                          >
                            <option value="monthly">Monthly</option>
                            <option value="onetime">One-Time</option>
                          </select>
                        </div>
                        <div className="flex-1 min-w-0 sm:flex-none sm:w-32">
                          <input 
                            type="number" value={comp.amount} placeholder="Amount" aria-label="Amount"
                            onChange={(e) => handleComponentChange(comp.uid, 'amount', e.target.value)}
                            className={`w-full ${controlClass}`}
                          />
                        </div>
                        <Button variant="ghost" size="icon" icon={Trash2} aria-label="Remove item" onClick={() => handleRemoveComponent(comp.uid)} className="text-red-500 hover:text-red-500 hover:bg-red-500/10" />
                      </div>
                    ))}
                    
                    {editingPlan.components.length === 0 && (
                      <div className="border-2 border-dashed border-brand-card-border rounded-xl">
                        <EmptyState compact title='No components added. Click "Add Item" to start.' />
                      </div>
                    )}
                  </div>
                </div>

              </div>
        </Modal>
      )}
    </div>
  );
}
