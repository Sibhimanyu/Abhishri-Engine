import { CenteredSpinner } from './Spinner';
import React, { useState, useEffect } from 'react';
import { ref, onValue, update } from 'firebase/database';
import { rtdb } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../utils/auditLog';
import { LayoutGrid, EyeOff, Eye, Search, CheckSquare } from 'lucide-react';
import { notify } from '../ui/dialogs';
import Button from '../ui/Button';
import { EmptyState } from '../ui/Layout';
import { controlClass } from '../ui/styles';

export default function AdminEntities() {
  const { currentUser } = useAuth();
  const [areas, setAreas] = useState({});
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedItems, setSelectedItems] = useState(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const dbRef = ref(rtdb, 'modules/smart_campus/areas');
    const unsubscribe = onValue(dbRef, (snap) => {
      setAreas(snap.val() || {});
      setLoading(false);
    }, (error) => {
      console.error(error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const toggleSelection = (uniqueId) => {
    const newSelection = new Set(selectedItems);
    if (newSelection.has(uniqueId)) {
      newSelection.delete(uniqueId);
    } else {
      newSelection.add(uniqueId);
    }
    setSelectedItems(newSelection);
  };

  const toggleSelectAll = () => {
    if (selectedItems.size === filteredDevices.length && filteredDevices.length > 0) {
      setSelectedItems(new Set());
    } else {
      const newSelection = new Set(filteredDevices.map(d => d.uniqueId));
      setSelectedItems(newSelection);
    }
  };

  const updateVisibility = async (hide) => {
    if (selectedItems.size === 0) return;

    const updates = {};
    const affectedNames = [];
    selectedItems.forEach(uniqueId => {
      const [areaId, devKey] = uniqueId.split('|||');
      updates[`modules/smart_campus/areas/${areaId}/devices/${devKey}/hidden`] = hide ? true : null;
      affectedNames.push(areas[areaId]?.devices?.[devKey]?.name || devKey);
    });

    try {
      await update(ref(rtdb), updates);
      logAudit({
        action: hide ? 'ENTITIES_HIDDEN' : 'ENTITIES_UNHIDDEN',
        module: 'smart_campus',
        targetId: null,
        targetName: `${affectedNames.length} device(s)`,
        performedBy: currentUser?.email,
        details: { devices: affectedNames }
      });
      setSelectedItems(new Set());
    } catch (err) {
      console.error("Failed to update visibility", err);
      notify("Failed to update visibility.", 'error');
    }
  };

  // Process data
  let allDevices = [];
  Object.keys(areas).forEach(areaId => {
    if (areaId === 'no_area' || !areas[areaId].devices) return;
    const areaName = areas[areaId].name || areaId;

    Object.keys(areas[areaId].devices).forEach(deviceId => {
      const device = areas[areaId].devices[deviceId];
      allDevices.push({ 
        areaId, 
        areaName, 
        deviceId, 
        uniqueId: `${areaId}|||${deviceId}`,
        ...device 
      });
    });
  });

  const filteredDevices = allDevices.filter(d => {
    const text = `${d.name} ${d.areaName} ${d.domain}`.toLowerCase();
    return text.includes(searchTerm.toLowerCase());
  }).sort((a, b) => a.areaName.localeCompare(b.areaName) || a.name.localeCompare(b.name));


  if (loading) {
    return (
      <CenteredSpinner />
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-brand-bg border border-brand-card-border rounded-xl p-4 flex flex-col md:flex-row gap-4 justify-between items-center">
        <div className="relative w-full md:w-auto">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={16} />
          <input 
            type="text" 
            placeholder="Search entities..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className={`w-full md:w-64 ${controlClass} pl-9`}
          />
        </div>
        
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full md:w-auto">
          <Button icon={CheckSquare} onClick={toggleSelectAll}>
            {selectedItems.size === filteredDevices.length && filteredDevices.length > 0 ? 'Deselect All' : 'Select All'}
          </Button>
          <Button variant="danger" icon={EyeOff} onClick={() => updateVisibility(true)} disabled={selectedItems.size === 0}>
            Hide
          </Button>
          <Button icon={Eye} onClick={() => updateVisibility(false)} disabled={selectedItems.size === 0} className="text-green-600! dark:text-green-500!">
            Unhide
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredDevices.map(d => {
          const isSelected = selectedItems.has(d.uniqueId);
          const isHidden = !!d.hidden;
          
          return (
            <div 
              key={d.uniqueId} 
              onClick={() => toggleSelection(d.uniqueId)}
              className={`p-4 rounded-xl border transition-all cursor-pointer flex gap-3 ${
                isSelected 
                  ? 'bg-brand-primary/10 border-brand-primary/50' 
                  : isHidden 
                    ? 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-900/30 opacity-70' 
                    : 'bg-brand-card border-brand-card-border hover:border-brand-primary/30'
              }`}
            >
              <div className="mt-1">
                <div className={`w-5 h-5 rounded border flex items-center justify-center ${isSelected ? 'bg-brand-primary border-brand-primary text-white' : 'border-brand-card-border'}`}>
                  {isSelected && <CheckSquare size={14} />}
                </div>
              </div>
              <div>
                <div className="font-bold text-brand-text leading-tight">{d.name} <span className="text-xs font-normal text-brand-text-dim">({d.domain})</span></div>
                <div className="text-sm text-brand-text-dim mt-1 flex items-center gap-1">
                  <LayoutGrid size={12} /> {d.areaName}
                </div>
                {isHidden && (
                  <div className="text-xs font-bold text-red-500 mt-2 uppercase tracking-wide">Hidden</div>
                )}
              </div>
            </div>
          );
        })}
        {filteredDevices.length === 0 && (
          <div className="col-span-full">
            <EmptyState title="No entities found matching your search." />
          </div>
        )}
      </div>
    </div>
  );
}
