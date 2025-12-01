import React, { createContext, useState, useContext, useEffect, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserRole } from '../types';
import { supabase } from '@/integrations/supabase/client';
import { Session } from '@supabase/supabase-js';

// User interface
export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  avatar?: string;
  company?: string;
  title?: string;
}

// Auth context interface
interface AuthContextType {
  currentUser: User | null;
  session: Session | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  isAuthenticated: boolean;
  isLoading: boolean;
}

// Create context
const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Provider component
interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const navigate = useNavigate();

  // Check if user is logged in on initial load
  useEffect(() => {
    const checkAuthStatus = async () => {
      try {
        // Get current session from Supabase
        const { data: { session } } = await supabase.auth.getSession();
        
        if (session?.user) {
          // Get user profile from database
          const { data: userProfile, error } = await supabase
            .from('user_profiles')
            .select('*')
            .eq('user_id', session.user.id)
            .single();

          if (error) {
            console.error('Error fetching user profile:', error);
            setIsLoading(false);
            return;
          }

          if (userProfile) {
            const user: User = {
              id: userProfile.user_id,
              email: userProfile.email,
              name: userProfile.full_name,
              role: userProfile.role as UserRole,
              avatar: userProfile.avatar_url || undefined,
              company: userProfile.organization || undefined,
              title: userProfile.title || undefined
            };
            setCurrentUser(user);
            localStorage.setItem('user', JSON.stringify(user));
          }
        }
      } catch (error) {
        console.error('Auth status check error:', error);
      } finally {
        setIsLoading(false);
      }
    };
    // Set up auth state listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        if (session?.user) {
          // Defer profile fetch to avoid deadlocks inside the auth callback
          setTimeout(() => {
            (async () => {
              try {
                const { data: profile } = await supabase
                  .from('user_profiles')
                  .select('*')
                  .eq('user_id', session.user!.id)
                  .single();
                if (profile) {
                  setCurrentUser({
                    id: session.user!.id,
                    email: session.user!.email || '',
                    name: profile.full_name,
                    role: profile.role as UserRole,
                    avatar: profile.avatar_url,
                  });
                }
              } finally {
                setIsLoading(false);
              }
            })();
          }, 0);
        } else {
          setCurrentUser(null);
          setIsLoading(false);
        }
      }
    );

    // Check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session?.user) {
        // Fetch user profile
        supabase
          .from('user_profiles')
          .select('*')
          .eq('user_id', session.user.id)
          .single()
          .then(({ data: profile }) => {
            if (profile) {
              setCurrentUser({
                id: session.user.id,
                email: session.user.email || '',
                name: profile.full_name,
                role: profile.role as UserRole,
                avatar: profile.avatar_url,
              });
            }
            setIsLoading(false);
          });
      } else {
        setIsLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Login function
  const login = async (email: string, password: string) => {
    setIsLoading(true);
    
    try {
      // Sign in with Supabase Auth
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authError) {
        throw new Error(authError.message);
      }

      if (!authData.user) {
        throw new Error("Failed to login");
      }

      // Get user profile from database
      const { data: userProfile, error: profileError } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('user_id', authData.user.id)
        .single();

      if (profileError) {
        throw new Error(`Failed to fetch user profile: ${profileError.message}`);
      }

      if (!userProfile) {
        throw new Error("User profile not found");
      }

      const user: User = {
        id: userProfile.user_id,
        email: userProfile.email,
        name: userProfile.full_name,
        role: userProfile.role as UserRole,
        avatar: userProfile.avatar_url || undefined,
        company: userProfile.organization || undefined,
        title: userProfile.title || undefined
      };

      setCurrentUser(user);
      localStorage.setItem('user', JSON.stringify(user));
      
      // Redirect based on user role
      if (user.role === 'client' || user.role === 'claimant') {
        navigate('/client/dashboard');
      } else {
        navigate('/dashboard');
      }
    } catch (error: any) {
      console.error('Login error:', error);
      throw new Error(error.message || "Failed to login");
    } finally {
      setIsLoading(false);
    }
  };

  // Logout function
  const logout = async () => {
    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      setCurrentUser(null);
      localStorage.removeItem('user');
      navigate('/login');
    }
  };

  const value = {
    currentUser,
    session,
    login,
    logout,
    isAuthenticated: !!currentUser,
    isLoading
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// Hook for using auth context
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export type { UserRole }; // Fix: Use 'export type' to re-export the type
