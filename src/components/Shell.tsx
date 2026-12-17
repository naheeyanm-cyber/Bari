import {
  Bell, Buildings, CarProfile, ChatCircleText, House, Receipt, SignOut, SquaresFour, UserList, Key,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useSession } from "../lib/session";
import { ErrorBoundary } from "./ErrorBoundary";
import { cx } from "./ui";

type Item = { to: string; label: string; icon: typeof House };

const tenantNav: Item[] = [
  { to: "/", label: "Home", icon: House },
  { to: "/bills", label: "Bills", icon: Receipt },
  { to: "/requests", label: "Requests", icon: ChatCircleText },
  { to: "/extras", label: "Extras", icon: CarProfile },
  { to: "/lease", label: "My lease", icon: Key },
];

const ownerNav: Item[] = [
  { to: "/", label: "Overview", icon: SquaresFour },
  { to: "/tenants", label: "Tenants", icon: UserList },
  { to: "/bills", label: "Billing", icon: Receipt },
  { to: "/requests", label: "Requests", icon: ChatCircleText },
  { to: "/properties", label: "Property", icon: Buildings },
];

export function Shell({ children }: { children: ReactNode }) {
  const { profile, unread, signOut, demo, toast } = useSession();
  const nav = profile?.role === "owner" ? ownerNav : tenantNav;
  const loc = useLocation();
  const isActive = (to: string) => (to === "/" ? loc.pathname === "/" : loc.pathname.startsWith(to));

  return (
    <div className="min-h-[100dvh] md:grid md:grid-cols-[248px_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-[100dvh] flex-col border-r border-line bg-canvas px-4 py-6 md:flex no-print">
        <Link to="/" className="mb-8 flex items-center gap-2.5 px-2">
          <span className="grid size-8 place-items-center rounded-[8px] bg-ink text-[15px] font-bold text-on-ink">B</span>
          <span className="text-[17px] font-semibold tracking-[-0.02em]">Bari</span>
          {demo ? <span className="ml-auto rounded-full border border-line px-2 text-[11px] font-medium text-muted">Demo</span> : null}
        </Link>
        <nav className="flex flex-col gap-0.5" aria-label="Main">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === "/"}
              className={cx("flex h-9 items-center gap-3 rounded-[6px] px-2.5 text-[14px] font-medium transition-colors",
                isActive(to) ? "bg-surface text-ink border border-line" : "text-muted hover:bg-sunken hover:text-ink border border-transparent")}>
              <Icon size={18} weight={isActive(to) ? "fill" : "regular"} />
              {label}
            </NavLink>
          ))}
          <NavLink to="/notifications"
            className={cx("mt-0.5 flex h-9 items-center gap-3 rounded-[6px] px-2.5 text-[14px] font-medium transition-colors",
              isActive("/notifications") ? "bg-surface text-ink border border-line" : "text-muted hover:bg-sunken hover:text-ink border border-transparent")}>
            <Bell size={18} weight={isActive("/notifications") ? "fill" : "regular"} />
            Notifications
            {unread ? <span className="num ml-auto rounded-full bg-ink px-1.5 text-[11px] leading-[18px] text-on-ink">{unread}</span> : null}
          </NavLink>
        </nav>
        <div className="mt-auto border-t border-line pt-4">
          <div className="px-2">
            <div className="truncate text-sm font-medium">{profile?.full_name}</div>
            <div className="text-[13px] text-muted">{profile?.role === "owner" ? "Homeowner" : "Tenant"}</div>
          </div>
          <button onClick={signOut} className="mt-3 flex h-9 w-full items-center gap-3 rounded-[6px] px-2.5 text-[14px] text-muted hover:bg-sunken hover:text-ink">
            <SignOut size={18} /> {demo ? "Leave demo" : "Sign out"}
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="pt-safe sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur-md md:hidden no-print">
        <div className="flex h-14 items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-[7px] bg-ink text-[13px] font-bold text-on-ink">B</span>
            <span className="font-semibold tracking-[-0.02em]">Bari</span>
            {demo ? <span className="rounded-full border border-line px-2 text-[11px] font-medium text-muted">Demo</span> : null}
          </Link>
          <div className="flex items-center gap-1">
            <Link to="/notifications" className="relative grid size-10 place-items-center rounded-[8px] text-ink-soft hover:bg-sunken" aria-label={`Notifications, ${unread} unread`}>
              <Bell size={21} />
              {unread ? <span className="num absolute right-1 top-1 min-w-[17px] rounded-full bg-ink px-1 text-center text-[10px] leading-[17px] text-on-ink">{unread}</span> : null}
            </Link>
            <button onClick={signOut} className="grid size-10 place-items-center rounded-[8px] text-ink-soft hover:bg-sunken" aria-label={demo ? "Leave demo" : "Sign out"}>
              <SignOut size={20} />
            </button>
          </div>
        </div>
      </header>

      <main className="min-w-0 px-4 pb-28 pt-6 sm:px-6 md:px-10 md:pb-16 md:pt-10">
        <div className="enter mx-auto max-w-5xl" key={loc.pathname}><ErrorBoundary resetKey={loc.pathname}>{children}</ErrorBoundary></div>
      </main>

      {/* Mobile bottom tabs */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/95 backdrop-blur-md md:hidden no-print" aria-label="Main">
        <div className="grid grid-cols-5">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === "/"} className={cx("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", isActive(to) ? "text-ink" : "text-muted")}>
              <Icon size={22} weight={isActive(to) ? "fill" : "regular"} />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>

      {toast ? (
        <div className="fade-in fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 md:bottom-8 no-print" role="status">
          <div className="flex items-center gap-2.5 rounded-[8px] bg-ink px-4 py-2.5 text-sm text-on-ink">
            <Bell size={16} weight="fill" /> {toast}
          </div>
        </div>
      ) : null}
    </div>
  );
}
