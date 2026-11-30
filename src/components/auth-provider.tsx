'use client';

import {
  useState,
  useEffect,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { SidebarProvider, SidebarInset } from './ui/sidebar';
import { AppSidebar } from './layout/app-sidebar';
import { AuthContext, type AuthContextType, type UserRole } from '@/context/auth-context';
import { clearServerLogin } from '@/app/actions';

const AUTH_KEY = 'mph_auth_status';
const ROLE_KEY = 'mph_user_role';
const PERSONAL_ID_KEY = 'mph_personal_id';
const NOTIFICATION_VIEWER_KEY = 'mph_notification_viewer_id';
const SERVER_AUTH_KEY = 'mph_server_auth_v1';

function createNotificationViewerId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [role, setRole] = useState<UserRole | null>(null);
  const [user, setUser] = useState<AuthContextType['user']>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    try {
      const authStatus = sessionStorage.getItem(AUTH_KEY);
      const savedRole = sessionStorage.getItem(ROLE_KEY) as UserRole | null;
      let personalId = localStorage.getItem(PERSONAL_ID_KEY);
      let notificationViewerId = sessionStorage.getItem(NOTIFICATION_VIEWER_KEY);
      
      if (!personalId) {
        personalId = Math.floor(100000 + Math.random() * 900000).toString();
        localStorage.setItem(PERSONAL_ID_KEY, personalId);
      }
      if (!notificationViewerId) {
        notificationViewerId = createNotificationViewerId();
        sessionStorage.setItem(NOTIFICATION_VIEWER_KEY, notificationViewerId);
      }

      if (authStatus === 'true' && savedRole && sessionStorage.getItem(SERVER_AUTH_KEY) === 'true') {
        setIsAuthenticated(true);
        setRole(savedRole);
        setUser({
          name: savedRole === 'admin' ? 'Administrator' : 'Staff Member',
          email: savedRole === 'admin' ? 'admin@mph.com' : 'staff@mph.com',
          personalId,
          notificationViewerId,
        });
      } else if (authStatus === 'true') {
        sessionStorage.removeItem(AUTH_KEY);
        sessionStorage.removeItem(ROLE_KEY);
        sessionStorage.removeItem(SERVER_AUTH_KEY);
        sessionStorage.removeItem(NOTIFICATION_VIEWER_KEY);
      }
    } catch (error) {
      // Storage not available
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated && pathname !== '/login' && pathname !== '/admin') {
      router.push('/login');
    } else if (isAuthenticated && pathname === '/login') {
      router.push('/dashboard');
    }
  }, [isAuthenticated, isLoading, pathname, router]);

  const login = (selectedRole: UserRole) => {
    let personalId = localStorage.getItem(PERSONAL_ID_KEY);
    if (!personalId) {
        personalId = Math.floor(100000 + Math.random() * 900000).toString();
        localStorage.setItem(PERSONAL_ID_KEY, personalId);
    }

    sessionStorage.setItem(AUTH_KEY, 'true');
    sessionStorage.setItem(ROLE_KEY, selectedRole);
    sessionStorage.setItem(SERVER_AUTH_KEY, 'true');
    const notificationViewerId = createNotificationViewerId();
    sessionStorage.setItem(NOTIFICATION_VIEWER_KEY, notificationViewerId);
    
    setIsAuthenticated(true);
    setRole(selectedRole);
    setUser({
      name: selectedRole === 'admin' ? 'Administrator' : 'Staff Member',
      email: selectedRole === 'admin' ? 'admin@mph.com' : 'staff@mph.com',
      personalId,
      notificationViewerId,
    });
  };

  const logout = () => {
    void clearServerLogin().catch(() => undefined);
    sessionStorage.removeItem(AUTH_KEY);
    sessionStorage.removeItem(ROLE_KEY);
    sessionStorage.removeItem(SERVER_AUTH_KEY);
    sessionStorage.removeItem(NOTIFICATION_VIEWER_KEY);
    setIsAuthenticated(false);
    setRole(null);
    setUser(null);
    router.push('/login');
  };

  const isLoginPage = pathname === '/login';
  const isAdminEntryPage = pathname === '/admin';

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="relative">
          <div className="h-16 w-16 rounded-full border-4 border-primary/20 border-t-primary animate-spin"></div>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="h-3 w-3 bg-primary rounded-full animate-ping"></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ isAuthenticated, role, user, login, logout }}>
      {!isAuthenticated ? (
        isLoginPage || isAdminEntryPage ? children : null
      ) : (
        <SidebarProvider defaultOpen={true}>
          <AppSidebar />
          <SidebarInset className="bg-background/50">
            {isLoginPage ? null : children}
          </SidebarInset>
        </SidebarProvider>
      )}
    </AuthContext.Provider>
  );
}
