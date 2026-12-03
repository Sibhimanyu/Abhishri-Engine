const q = new URLSearchParams(location.search);
const role = q.get('role') || 'admin';
const userData = role === 'admin'
  ? { isAdmin: true, permissions: true }
  : { role, permissions: { student_directory: { view: true, manage: role === 'pro' } } };
export const useAuth = () => ({ userData, user: { uid: 'x' } });
