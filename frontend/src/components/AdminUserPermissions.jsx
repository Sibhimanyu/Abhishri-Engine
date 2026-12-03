import { CenteredSpinner } from './Spinner';
import React, { useState, useEffect } from 'react';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, orderBy } from 'firebase/firestore';
import { firestore, auth, functions, emailLinkSettings } from '../firebase';
import { sendPasswordResetEmail } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../utils/auditLog';
import { ShieldCheck, Search, UserPlus, Check, AlertCircle, Clock, UserMinus, Mail } from 'lucide-react';
import { notify, confirm } from '../ui/dialogs';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { Field } from '../ui/Field';
import { controlClass } from '../ui/styles';

// Addresses that are certainly Google accounts sign in with the Google button and need no
// password. Anything else (e.g. @abhishriacademy.in on Zoho Mail) needs one.
const isGmail = (email) => /@(gmail|googlemail)\.com$/i.test(email || '');

// Being given access creates no sign-in account. This makes one for the address (if it's
// on the access list and has none) and has Firebase email the "Set your password" link,
// which lands on AuthAction. Sending it doesn't affect the admin's own session.
async function sendPasswordSetupEmail(email) {
  await httpsCallable(functions, 'prepareStaffPasswordSetup')({ email });
  await sendPasswordResetEmail(auth, email, emailLinkSettings);
}

// A user's role badge and access summary, shared by the table (wide screens) and the
// cards (phones).
function describeAccess(user) {
  const roleLabel = user.isAdmin ? 'Admin' : (user.role === 'pro' ? 'PRO' : (user.role || 'Staff'));
  const roleClass = user.isAdmin
    ? 'bg-brand-primary/10 text-brand-primary text-xs font-semibold px-2.5 py-1 rounded-md border border-brand-primary/20'
    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 capitalize';
  const accessLabel = user.isAdmin ? 'Full Access (Super Admin)' : `${user.role === 'pro' ? 'PRO' : (user.role || '')} Access`;
  return { roleLabel, roleClass, accessLabel };
}

export default function AdminUserPermissions() {
  const { currentUser, userData } = useAuth();
  const [users, setUsers] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  // The user as it was when the editor opened, to tell whether anything was changed.
  const [userAtOpen, setUserAtOpen] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null); // { ok, text }

  useEffect(() => {
    let usersLoaded = false;
    let pendingLoaded = false;
    const checkLoading = () => { if (usersLoaded && pendingLoaded) setLoading(false); };

    const usersRef = collection(firestore, 'allowed_users');
    const unsubscribeUsers = onSnapshot(query(usersRef), (snap) => {
      const usersData = [];
      snap.forEach((doc) => {
        usersData.push({ id: doc.id, ...doc.data() });
      });
      setUsers(usersData);
      usersLoaded = true;
      checkLoading();
    }, (err) => {
      console.warn('Failed to fetch allowed_users:', err);
      usersLoaded = true;
      checkLoading();
    });

    const pendingRef = collection(firestore, 'unauthorized_logins');
    const unsubscribePending = onSnapshot(query(pendingRef, orderBy('timestamp', 'desc')), (snap) => {
      const pendingData = [];
      snap.forEach((doc) => {
        pendingData.push({ id: doc.id, ...doc.data() });
      });
      setPendingRequests(pendingData);
      pendingLoaded = true;
      checkLoading();
    }, (err) => {
      console.warn('Failed to fetch unauthorized logins:', err);
      pendingLoaded = true;
      checkLoading();
    });

    return () => {
      unsubscribeUsers();
      unsubscribePending();
    };
  }, []);

  if (loading) {
    return (
      <CenteredSpinner />
    );
  }

  const filteredUsers = users.filter(user => 
    user.email?.toLowerCase().includes(searchTerm.toLowerCase()) || 
    user.displayName?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const openAddModal = () => {
    const fresh = {
      email: '', 
      displayName: '', 
      role: 'teacher', 
      isAdmin: false
    };
    setEditingUser(fresh);
    setUserAtOpen(fresh);
    setIsModalOpen(true);
  };

  const openEditModal = (user) => {
    setEditingUser({ ...JSON.parse(JSON.stringify(user)) });
    setUserAtOpen(JSON.parse(JSON.stringify(user)));
    setIsModalOpen(true);
  };

  const handleSaveUser = async () => {
    if (!editingUser?.email) return notify('Email is required', 'error');
    setSaving(true);
    const emailKey = editingUser.email.toLowerCase().trim();
    const existingUser = users.find(u => u.id === emailKey || u.email?.toLowerCase() === emailKey);
    const newRole = editingUser.role || 'staff';
    const newIsAdmin = !!editingUser.isAdmin;
    try {
      await setDoc(doc(firestore, 'allowed_users', emailKey), {
        email: emailKey,
        displayName: editingUser.displayName || '',
        role: newRole,
        isAdmin: newIsAdmin,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      // This is the privilege-escalation surface — log every access-level change with an
      // explicit before/after on role and isAdmin, not just "something was edited".
      logAudit({
        action: existingUser ? 'USER_ACCESS_UPDATED' : 'USER_ACCESS_CREATED',
        module: 'staff_directory',
        targetId: emailKey,
        targetName: editingUser.displayName || emailKey,
        performedBy: currentUser?.email,
        details: {
          role: { from: existingUser?.role ?? null, to: newRole },
          isAdmin: { from: existingUser?.isAdmin ?? false, to: newIsAdmin }
        }
      });

      setIsModalOpen(false);
      setEditingUser(null);

      // A new non-Gmail address can't sign in until it has a password, so send the link
      // now rather than leaving them to find "First time here?" on the sign-in page.
      if (!existingUser && !isGmail(emailKey)) {
        sendPasswordSetupEmail(emailKey)
          .then(() => setNotice({ ok: true, text: `Access saved. We emailed ${emailKey} a link to set their password; they'll be signed straight in after.` }))
          .catch((err) => {
            console.error('Password setup email failed', err);
            setNotice({ ok: false, text: `Access saved, but the password email to ${emailKey} didn't send. Use "Email password link" in Edit Access to try again.` });
          });
      } else {
        setNotice(null);
      }
    } catch (err) {
      console.error('Error saving user:', err);
      notify('Failed to save user permissions.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Who may remove someone matches the delete rule on allowed_users: admins, or holders of
  // staff_directory.delete for non-admins. Nobody removes themselves (no self-lockout).
  const isSelf = (user) => !!user?.email && user.email.toLowerCase() === currentUser?.email?.toLowerCase();
  const canRemove = (user) => {
    if (!user?.id || isSelf(user)) return false;
    if (userData?.isAdmin || userData?.role === 'admin') return true;
    const targetIsAdmin = user.isAdmin === true || user.role === 'admin';
    return !targetIsAdmin && userData?.permissions?.staff_directory?.delete === true;
  };

  const handleSendSetupEmail = async () => {
    const email = (editingUser?.email || '').toLowerCase().trim();
    if (!email) return;
    setSaving(true);
    try {
      await sendPasswordSetupEmail(email);
      setNotice({ ok: true, text: `We emailed ${email} a link to set a new password.` });
      setIsModalOpen(false);
      setEditingUser(null);
    } catch (err) {
      console.error('Password setup email failed', err);
      notify("Couldn't send the email. Try again in a few minutes.", 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveUser = async () => {
    const user = editingUser;
    if (!canRemove(user)) return;
    const name = user.displayName || user.email;
    if (!(await confirm({ title: `Remove ${name}'s access?`, message: "They'll be signed out of the workspace straight away. You can add them again later.", confirmLabel: 'Remove', danger: true }))) return;
    setSaving(true);
    try {
      const emailKey = (user.email || user.id).toLowerCase();
      // Every record for this person: the email-keyed one, plus any older uid-keyed copy.
      const ids = users.filter(u => u.id === user.id || u.id === emailKey || u.email?.toLowerCase() === emailKey).map(u => u.id);
      await Promise.all([...new Set(ids)].map(id => deleteDoc(doc(firestore, 'allowed_users', id))));
      logAudit({
        action: 'USER_ACCESS_REMOVED',
        module: 'staff_directory',
        targetId: emailKey,
        targetName: name,
        performedBy: currentUser?.email,
        details: {
          role: { from: user.role ?? null, to: null },
          isAdmin: { from: user.isAdmin ?? false, to: false }
        }
      });
      setIsModalOpen(false);
      setEditingUser(null);
    } catch (err) {
      console.error('Error removing user:', err);
      notify("Couldn't remove this user's access.", 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePermChange = (module, perm, value) => {
    setEditingUser(prev => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [module]: {
          ...(prev.permissions[module] || {}),
          [perm]: value
        }
      }
    }));
  };

  const dismissRequest = async (email) => {
    try {
      await deleteDoc(doc(firestore, 'unauthorized_logins', email));
    } catch (err) {
      console.error('Failed to dismiss request:', err);
    }
  };

  const approveRequest = (req) => {
    openAddModal();
    setEditingUser(prev => ({ ...prev, email: req.email, displayName: req.displayName }));
    dismissRequest(req.email);
  };

  const filteredPending = pendingRequests.filter(req => 
    !users.some(u => u.email === req.email)
  );

  return (
    <div className="space-y-6">

      {notice && (
        <Alert tone={notice.ok ? 'success' : 'error'} icon={notice.ok ? Mail : undefined} onDismiss={() => setNotice(null)}>{notice.text}</Alert>
      )}

      {/* Pending Requests Alert Block */}
      {filteredPending.length > 0 && (
        <div className="bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-xl shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-4">
          <div className="p-4 border-b border-orange-200 dark:border-orange-800/50 flex items-center gap-2 bg-orange-100/50 dark:bg-orange-900/30 text-orange-800 dark:text-orange-200 font-bold">
            <AlertCircle size={18} className="text-orange-600 dark:text-orange-400" />
            Pending Access Requests ({filteredPending.length})
          </div>
          <div className="divide-y divide-orange-200/50 dark:divide-orange-800/30">
            {filteredPending.map(req => {
              const date = req.timestamp?.toDate ? req.timestamp.toDate() : new Date();
              return (
                <div key={req.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-orange-100/20 dark:hover:bg-orange-900/10 transition-colors">
                  <div className="flex items-center gap-3">
                    {req.photoURL ? (
                      <img src={req.photoURL} alt="Avatar" className="w-10 h-10 rounded-full shadow-sm" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-orange-200 dark:bg-orange-800/50 flex items-center justify-center text-orange-700 dark:text-orange-300 font-bold">
                        {req.email?.[0]?.toUpperCase() || '?'}
                      </div>
                    )}
                    <div className="flex flex-col">
                      <span className="font-bold text-brand-text">{req.displayName || 'Unknown User'}</span>
                      <span className="text-sm text-brand-text-dim">{req.email}</span>
                      <span className="text-xs text-brand-text-dim flex items-center gap-1 mt-0.5">
                        <Clock size={12} /> {date.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" onClick={() => dismissRequest(req.email)}>
                      Dismiss
                    </Button>
                    <Button variant="primary" icon={UserPlus} onClick={() => approveRequest(req)}>
                      Add User
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="border border-brand-card-border rounded-xl overflow-hidden">
        
        {/* Header Actions */}
        <div className="p-4 border-b border-brand-card-border flex flex-col sm:flex-row sm:items-center justify-end gap-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={16} />
              <input 
                type="text" 
                placeholder="Search staff by email..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Search staff by email"
                className={`${controlClass} pl-9 w-full sm:w-64`}
              />
            </div>
            <Button variant="primary" icon={UserPlus} onClick={openAddModal}>
              Add User
            </Button>
          </div>
        </div>
        
        {/* Users Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left text-brand-text-dim">
            <thead className="text-xs uppercase bg-black/5 dark:bg-white/5 text-brand-text">
              <tr>
                <th className="px-6 py-4">User</th>
                <th className="px-6 py-4">Role</th>
                <th className="px-6 py-4">Key Permissions</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan="4" className="px-6 py-12 text-center text-brand-text-dim">
                    No users found matching your search.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const { roleLabel, roleClass, accessLabel } = describeAccess(user);
                  return (
                    <tr key={user.id} className="border-b border-brand-card-border hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          {user.photoURL ? (
                            <img src={user.photoURL} alt="Avatar" className="w-8 h-8 rounded-full shadow-sm" />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-brand-secondary/20 flex items-center justify-center text-brand-secondary font-bold">
                              {user.email?.[0]?.toUpperCase() || 'U'}
                            </div>
                          )}
                          <div className="flex flex-col">
                            <span className="font-medium text-brand-text">{user.displayName || 'Unknown Name'}</span>
                            <span className="text-xs text-brand-text-dim">{user.email}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={roleClass}>{roleLabel}</span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap gap-2">
                          <span className={`text-xs text-brand-text-dim font-medium italic ${user.isAdmin ? '' : 'capitalize'}`}>{accessLabel}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button onClick={() => openEditModal(user)} className="text-brand-primary hover:text-brand-primary-hover font-medium text-sm transition-colors">
                          Edit Access
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Phones: one card per user. */}
        <div className="md:hidden divide-y divide-brand-card-border">
          {filteredUsers.length === 0 ? (
            <div className="px-4 py-12 text-center text-brand-text-dim text-sm">No users found matching your search.</div>
          ) : filteredUsers.map((user) => {
            const { roleLabel, roleClass, accessLabel } = describeAccess(user);
            return (
              <div key={user.id} className="px-4 py-3 flex items-start gap-3">
                {user.photoURL ? (
                  <img src={user.photoURL} alt="Avatar" className="w-8 h-8 rounded-full shadow-sm shrink-0 mt-0.5" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-brand-secondary/20 flex items-center justify-center text-brand-secondary font-bold shrink-0 mt-0.5">
                    {user.email?.[0]?.toUpperCase() || 'U'}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="font-medium text-brand-text text-sm leading-snug min-w-0 break-words">{user.displayName || 'Unknown Name'}</div>
                    <span className={`${roleClass} shrink-0 whitespace-nowrap`}>{roleLabel}</span>
                  </div>
                  <div className="text-xs text-brand-text-dim mt-0.5 break-words">{user.email}</div>
                  <div className="flex items-center justify-between gap-3 mt-1">
                    <span className={`text-xs text-brand-text-dim font-medium italic min-w-0 break-words ${user.isAdmin ? '' : 'capitalize'}`}>{accessLabel}</span>
                    <button onClick={() => openEditModal(user)} className="min-h-[40px] shrink-0 text-brand-primary hover:text-brand-primary-hover font-medium text-sm transition-colors">
                      Edit Access
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add/Edit User Modal */}
      {isModalOpen && editingUser && (
        <Modal
          size="lg"
          icon={ShieldCheck}
          title={editingUser.id ? 'Edit User Access' : 'Add New User'}
          onClose={() => setIsModalOpen(false)}
          dirty={JSON.stringify(editingUser) !== JSON.stringify(userAtOpen)}
          footer={<>
              {canRemove(editingUser) && (
                <Button variant="danger" icon={UserMinus} onClick={handleRemoveUser} disabled={saving} className="sm:mr-auto">
                  Remove access
                </Button>
              )}
              {editingUser.id && !isGmail(editingUser.email) && (
                <Button icon={Mail} onClick={handleSendSetupEmail} disabled={saving} title="Emails a link to set (or reset) their password">
                  Email password link
                </Button>
              )}
              <Button variant="ghost" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" icon={Check} onClick={handleSaveUser} loading={saving} className="sm:min-w-[180px]">
                {saving ? 'Saving...' : 'Save Permissions'}
              </Button>
            </>}
        >
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Email Address" labelClassName="block text-sm font-medium text-brand-text-dim mb-1" required>
                  <input 
                    type="email" 
                    value={editingUser.email} 
                    onChange={e => setEditingUser({...editingUser, email: e.target.value})}
                    disabled={!!editingUser.id}
                    className={`w-full ${controlClass}`}
                    placeholder="staff@school.com"
                  />
                </Field>
                <Field label="Display Name" labelClassName="block text-sm font-medium text-brand-text-dim mb-1">
                  <input 
                    type="text" 
                    value={editingUser.displayName || ''} 
                    onChange={e => setEditingUser({...editingUser, displayName: e.target.value})}
                    className={`w-full ${controlClass}`}
                    placeholder="John Doe"
                  />
                </Field>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 border-b border-brand-card-border pb-6">
                <Field label="Role" labelClassName="block text-sm font-medium text-brand-text-dim mb-1" className="w-full sm:w-auto">
                  <select 
                    value={editingUser.role} 
                    onChange={e => setEditingUser({...editingUser, role: e.target.value})}
                    className={`w-full sm:w-auto ${controlClass}`}
                  >
                    <option value="teacher">Teacher</option>
                    <option value="pro">PRO</option>
                    <option value="admin">Admin</option>
                  </select>
                </Field>
                <div className="hidden sm:block flex-1"></div>
                <label className="flex items-center gap-2 cursor-pointer bg-red-50 dark:bg-red-900/10 text-red-600 dark:text-red-400 px-4 py-2 rounded-lg border border-red-200 dark:border-red-900/30 w-full sm:w-auto">
                  <input 
                    type="checkbox" 
                    checked={editingUser.isAdmin} 
                    onChange={e => setEditingUser({...editingUser, isAdmin: e.target.checked})}
                    className="w-4 h-4 rounded text-red-600 focus:ring-red-500 cursor-pointer"
                  />
                  <span className="font-bold text-sm sm:text-base">Super Admin Access</span>
                </label>
              </div>
              <div className="text-sm text-brand-text-dim space-y-2">
                <p className="font-bold text-brand-text">Active Role Permissions:</p>
                <div className="bg-black/5 dark:bg-white/5 p-4 rounded-xl border border-brand-card-border">
                  {editingUser.isAdmin || editingUser.role === 'admin' ? (
                    <ul className="list-disc pl-5 space-y-1">
                      <li><span className="font-medium text-brand-text">Admin:</span> Full bypass access to all modules, settings, directories, and ledgers.</li>
                    </ul>
                  ) : editingUser.role === 'pro' ? (
                    <ul className="list-disc pl-5 space-y-1">
                      <li><span className="font-medium text-brand-text">Directories:</span> Full access to View and Manage Student and Staff directories</li>
                      <li><span className="font-medium text-brand-text">Attendance:</span> Full access to mark and edit past attendance</li>
                      <li><span className="font-medium text-brand-text">Fees & Accounting:</span> Can log monthly fee payments and void entries (no totals, reports or settings), and log and view their own personal expenses</li>
                      <li><span className="font-medium text-brand-text">Communications:</span> No access to WhatsApp Broadcasts</li>
                      <li><span className="font-medium text-brand-text">Smart Campus:</span> Full access to view and control areas</li>
                    </ul>
                  ) : editingUser.role === 'teacher' ? (
                    <ul className="list-disc pl-5 space-y-1">
                      <li><span className="font-medium text-brand-text">Attendance:</span> Can mark student attendance and view reports (not staff attendance)</li>
                      <li><span className="font-medium text-brand-text">Directories:</span> View-only access to the Student directory; no Staff directory</li>
                      <li><span className="font-medium text-brand-text">Fees & Accounting:</span> No access</li>
                    </ul>
                  ) : (
                    <ul className="list-disc pl-5 space-y-1">
                      <li><span className="font-medium text-brand-text">General Staff:</span> View-only access</li>
                    </ul>
                  )}
                </div>
              </div>
            </div>
        </Modal>
      )}
    </div>
  );
}
