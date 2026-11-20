"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { ClerkProvider, useClerk, useUser } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { Check, LogOut, X } from "lucide-react";
import { api } from "@/lib/client";
import { CLERK_ENABLED, DEMO } from "@/lib/config";
import type { Profile, Role } from "@/lib/types";
type AppContext = {
  user: Profile | null;
  signedIn: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
  switchRole: (role: Role) => void;
  toast: (message: string, error?: boolean) => void;
};
const Context = createContext<AppContext>(null!);
export const useApp = () => useContext(Context);
function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [notice, setNotice] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const pathname = usePathname();
  useEffect(() => {
    if (!DEMO) {
      try {
        localStorage.removeItem("invigilo-demo-v1");
      } catch {
        // Some browsers disable local storage; live accounts do not depend on it.
      }
    }
  }, []);
  const refresh = useCallback(async () => {
    try {
      const result = await api<{ profile: Profile | null }>("/api/session");
      setUser(result.profile);
      setSignedIn(true);
    } catch {
      setUser(null);
      setSignedIn(false);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (
      ["/workspace", "/join/", "/exam/", "/feedback/"].some((prefix) =>
        pathname.startsWith(prefix),
      )
    )
      void refresh();
    else setLoading(false);
  }, [refresh, pathname]);
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(null), 5500);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  const toast = useCallback(
    (message: string, error = false) => setNotice({ message, error }),
    [],
  );
  return (
    <Context.Provider
      value={{
        user,
        signedIn,
        loading,
        refresh,
        switchRole: async (role) => {
          if (DEMO) {
            const { setDemoRole } = await import("@/lib/demo");
            setUser(setDemoRole(role));
          }
        },
        toast,
      }}
    >
      {children}
      {notice && (
        <div
          className={`toast ${notice.error ? "error" : ""}`}
          role={notice.error ? "alert" : "status"}
        >
          {notice.error ? <X size={18} /> : <Check size={18} />}
          <span>{notice.message}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => setNotice(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </Context.Provider>
  );
}
export function Providers({ children }: { children: React.ReactNode }) {
  const content = <AppProvider>{children}</AppProvider>;
  return CLERK_ENABLED ? (
    <ClerkProvider prefetchUI={false}>{content}</ClerkProvider>
  ) : (
    content
  );
}
export function AccountButton() {
  const { user } = useApp();
  return CLERK_ENABLED ? (
    <LiveAccountButton />
  ) : (
    <span className="avatar" title={user?.name || "Demo account"}>
      {user?.name
        .split(" ")
        .map((n) => n[0])
        .join("") || "SW"}
    </span>
  );
}
function LiveAccountButton() {
  const { user: profile } = useApp();
  const { user } = useUser();
  const { signOut } = useClerk();
  const [open, setOpen] = useState(false);
  const name =
    profile?.name ||
    user?.fullName ||
    String(user?.unsafeMetadata?.displayName || "My account");
  return (
    <div className="account-menu">
      <button
        className="avatar"
        aria-label="Open account menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {name
          .split(" ")
          .map((n) => n[0])
          .slice(0, 2)
          .join("")}
      </button>
      {open && (
        <>
          <button
            className="account-dismiss"
            aria-label="Close account menu"
            onClick={() => setOpen(false)}
          />
          <div className="account-popover">
            <b>{name}</b>
            <small>
              {profile?.email || user?.primaryEmailAddress?.emailAddress}
            </small>
            <button onClick={() => signOut({ redirectUrl: "/" })}>
              <LogOut size={16} />
              Sign out
            </button>
          </div>
        </>
      )}
    </div>
  );
}
