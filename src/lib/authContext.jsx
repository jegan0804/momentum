import { createContext, useContext, useEffect, useState } from "react";

const API_URL = "/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const storedUser = localStorage.getItem("momentum_user");

    if (storedUser) {
      try {
        setUser(JSON.parse(storedUser));
      } catch (error) {
        console.error("Failed to restore user:", error);
        localStorage.removeItem("momentum_user");
      }
    }

    setLoading(false);
  }, []);

  async function signUp(username, email, password) {
    const response = await fetch(API_URL + "/auth/signup", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        username: username,
        email: email,
        password: password,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Signup failed");
    }

    localStorage.setItem("momentum_token", data.token);
    localStorage.setItem(
      "momentum_user",
      JSON.stringify(data.user)
    );

    setUser(data.user);

    return data;
  }

  async function signIn(username, password) {
    const response = await fetch(API_URL + "/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        username: username,
        password: password,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Login failed");
    }

    localStorage.setItem("momentum_token", data.token);
    localStorage.setItem(
      "momentum_user",
      JSON.stringify(data.user)
    );

    setUser(data.user);

    return data;
  }

  function signOut() {
    localStorage.removeItem("momentum_token");
    localStorage.removeItem("momentum_user");

    setUser(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signUp,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}