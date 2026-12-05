import { createContext, useContext, useEffect, useState } from "react";
import { authService } from "./../services/auth/auth.service";
import { useNavigate } from "react-router-dom";

const AuthContext = createContext(undefined);

/** Restores the session saved in localStorage (token + user) on first render. */
function getInitialUser() {
  const token = authService.getStoredToken();
  const storedUser = authService.getStoredUser();
  return token && storedUser ? storedUser : null;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getInitialUser);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const login = async (credentials) => {
    setLoading(true);
    try {
      const { user } = await authService.login(credentials);
      setUser(user);
      return { success: true };
    } finally {
      setLoading(false);
    }
  };

  async function register(userData) {
    setLoading(true);
    try {
      const { user: registeredUser } = await authService.register(userData);
      return { success: true, user: registeredUser };
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    authService.logout();
    setUser(null);
    navigate("/auth");
  }

  useEffect(() => {
    if (!authService.getStoredToken()) return;

    authService
      .getCurrentUser()
      .then((liveUser) => {
        if (!liveUser) return;
        setUser(liveUser);
        localStorage.setItem("user", JSON.stringify(liveUser));
      })
      .catch(() => {});
  }, []);

  // Refresh the stored user role from the backend whenever an authenticated session is restored.

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// The hook lives next to its provider by design; fast refresh still works for the provider.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);

  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
