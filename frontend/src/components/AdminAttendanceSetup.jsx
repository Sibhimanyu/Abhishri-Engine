import { CenteredSpinner } from './Spinner';
import React, { useState, useEffect } from 'react';
import { doc } from 'firebase/firestore';
import { getDoc } from '../utils/firestoreRead';
import { httpsCallable } from 'firebase/functions';
import { firestore, functions } from '../firebase';
import { Crosshair, Save } from 'lucide-react';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { Field } from '../ui/Field';
import { controlClass } from '../ui/styles';

export default function AdminAttendanceSetup() {
  const [config, setConfig] = useState({
    schoolLatitude: '',
    schoolLongitude: '',
    allowedRadiusMeters: 100,
    lateAfter: '',
    timezone: 'Asia/Kolkata'
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    async function loadConfig() {
      try {
        const snap = await getDoc(doc(firestore, 'configs', 'attendance'));
        if (snap.exists()) {
          setConfig({ ...config, ...snap.data() });
        }
      } catch (err) {
        console.warn('Could not load attendance config:', err);
      } finally {
        setLoading(false);
      }
    }
    loadConfig();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');

    const payload = {
      schoolLatitude: parseFloat(config.schoolLatitude),
      schoolLongitude: parseFloat(config.schoolLongitude),
      allowedRadiusMeters: parseFloat(config.allowedRadiusMeters) || 100,
      lateAfter: config.lateAfter || null,
      timezone: config.timezone || 'Asia/Kolkata'
    };

    if (!Number.isFinite(payload.schoolLatitude) || !Number.isFinite(payload.schoolLongitude)) {
      setMessage('School coordinates are required and must be valid numbers.');
      setSaving(false);
      return;
    }

    try {
      const updateStaffAttendanceConfig = httpsCallable(functions, 'updateStaffAttendanceConfig');
      await updateStaffAttendanceConfig(payload);
      setMessage('Attendance settings saved successfully.');
    } catch (err) {
      setMessage('Failed to save: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const fillCurrentLocation = () => {
    if (!navigator.geolocation) {
      setMessage('Location is not available on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setConfig(prev => ({
          ...prev,
          schoolLatitude: pos.coords.latitude.toFixed(7),
          schoolLongitude: pos.coords.longitude.toFixed(7)
        }));
        setMessage('Filled from current location.');
      },
      (err) => {
        setMessage(err.message || 'Could not get location.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  if (loading) {
    return (
      <CenteredSpinner />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-brand-text-dim mb-8">
          Teachers can check in only when they are within the configured school location radius.
        </p>

        {message && (
          <Alert tone="success" className="mb-6">{message}</Alert>
        )}

        <form onSubmit={handleSave} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="School Latitude" labelClassName="text-sm font-medium text-brand-text mb-2">
              <input 
                type="number" 
                step="any"
                value={config.schoolLatitude}
                onChange={e => setConfig({...config, schoolLatitude: e.target.value})}
                placeholder="18.5204"
                className={`w-full ${controlClass}`}
              />
            </Field>
            <Field label="School Longitude" labelClassName="text-sm font-medium text-brand-text mb-2">
              <input 
                type="number" 
                step="any"
                value={config.schoolLongitude}
                onChange={e => setConfig({...config, schoolLongitude: e.target.value})}
                placeholder="73.8567"
                className={`w-full ${controlClass}`}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Late After" labelClassName="text-sm font-medium text-brand-text mb-2">
              <input 
                type="time" 
                value={config.lateAfter}
                onChange={e => setConfig({...config, lateAfter: e.target.value})}
                className={`w-full ${controlClass}`}
              />
            </Field>
            <Field label="Timezone" labelClassName="text-sm font-medium text-brand-text mb-2">
              <input 
                type="text" 
                value={config.timezone}
                onChange={e => setConfig({...config, timezone: e.target.value})}
                className={`w-full ${controlClass}`}
              />
            </Field>
          </div>

          <Field label="Allowed Radius (meters)" labelClassName="text-sm font-medium text-brand-text mb-2">
            <input 
              type="number" 
              value={config.allowedRadiusMeters}
              onChange={e => setConfig({...config, allowedRadiusMeters: e.target.value})}
              className={`w-full ${controlClass}`}
            />
          </Field>

          <div className="flex flex-wrap gap-4 pt-4">
            <Button icon={Crosshair} onClick={fillCurrentLocation}>
              Use This Device Location
            </Button>
            <Button type="submit" variant="primary" icon={Save} loading={saving}>
              {saving ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
