import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { SessionProvider, useSession } from "./lib/session";
import { BillDetail } from "./pages/BillDetail";
import { Bills } from "./pages/Bills";
import { Extras } from "./pages/Extras";
import { LeasePage, TenantLease } from "./pages/Lease";
import { Login } from "./pages/Login";
import { Notifications } from "./pages/Notifications";
import { Overview } from "./pages/Overview";
import { Properties } from "./pages/Properties";
import { Requests } from "./pages/Requests";
import { SlipDetail } from "./pages/SlipDetail";
import { TenantHome } from "./pages/TenantHome";
import { Tenants } from "./pages/Tenants";

function Routed() {
  const { profile, ready } = useSession();
  if (!ready) {
    return (
      <div className="grid min-h-[100dvh] place-items-center" aria-busy="true">
        <span className="grid size-9 place-items-center rounded-[9px] bg-ink text-[15px] font-bold text-on-ink">B</span>
      </div>
    );
  }
  if (!profile) return <Login />;
  const owner = profile.role === "owner";

  return (
    <Shell>
      <Routes>
        <Route path="/" element={owner ? <Overview /> : <TenantHome />} />
        <Route path="/bills" element={<Bills />} />
        <Route path="/bills/:id" element={<BillDetail />} />
        <Route path="/slips/:id" element={<SlipDetail />} />
        <Route path="/requests" element={<Requests />} />
        <Route path="/notifications" element={<Notifications />} />
        {owner ? (
          <>
            <Route path="/tenants" element={<Tenants />} />
            <Route path="/tenants/:id" element={<LeasePage />} />
            <Route path="/properties" element={<Properties />} />
          </>
        ) : (
          <>
            <Route path="/extras" element={<Extras />} />
            <Route path="/lease" element={<TenantLease />} />
          </>
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}

export function App() {
  return (
    <HashRouter>
      <SessionProvider>
        <Routed />
      </SessionProvider>
    </HashRouter>
  );
}
