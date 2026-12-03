// A signed-in admin, for the screens harness.
const user = { userData: { isAdmin: true, role: 'admin', email: 'admin@example.com', displayName: 'Admin' }, user: { uid: 'x' }, currentUser: { uid: 'x', email: 'admin@example.com' } };
export const useAuth = () => user;
