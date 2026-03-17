import React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Package,
  Users,
  Bell,
  Settings,
} from "lucide-react";

const NAV_ITEMS = [
  { label: "Dashboard",   href: "/",            icon: LayoutDashboard },
  { label: "Products",    href: "/products",     icon: Package },
  { label: "Competitors", href: "/competitors",  icon: Users },
  { label: "Alerts",      href: "/alerts",       icon: Bell },
  { label: "Settings",    href: "/settings",     icon: Settings },
];

export const Sidebar = () => {
  const location = useLocation();

  return (
    <aside className="w-[240px] shrink-0 flex flex-col min-h-screen"
      style={{ background: "var(--color-sidebar)" }}>

      {/* Logo */}
      <div className="h-16 flex items-center gap-3 px-5"
        style={{ borderBottom: "1px solid var(--color-sidebar-border)" }}>
        <div className="w-8 h-8 rounded-lg flex items-center justify-center"
          style={{ background: "var(--color-gold-muted)" }}>
          <span className="text-sm font-bold" style={{ color: "var(--color-gold)" }}>P</span>
        </div>
        <div>
          <span className="font-semibold text-[15px] text-white tracking-tight">PriceWatch</span>
          <p className="text-[10px] leading-none mt-0.5" style={{ color: "var(--color-sidebar-text)" }}>
            Price Intelligence
          </p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 py-4 px-3 space-y-0.5">
        {NAV_ITEMS.map(({ label, href, icon: Icon }) => {
          const isActive =
            href === "/"
              ? location.pathname === "/"
              : location.pathname.startsWith(href);

          return (
            <Link
              key={href}
              to={href}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-all duration-150"
              style={{
                background: isActive ? "var(--color-sidebar-active)" : "transparent",
                color: isActive ? "var(--color-sidebar-text-active)" : "var(--color-sidebar-text)",
              }}
              onMouseEnter={(e) => {
                if (!isActive) e.currentTarget.style.background = "var(--color-sidebar-hover)";
              }}
              onMouseLeave={(e) => {
                if (!isActive) e.currentTarget.style.background = "transparent";
              }}
            >
              <Icon className="w-[18px] h-[18px]" style={isActive ? { color: "var(--color-gold)" } : undefined} />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="px-5 py-4" style={{ borderTop: "1px solid var(--color-sidebar-border)" }}>
        <p className="text-[10px] uppercase tracking-[0.15em]" style={{ color: "var(--color-sidebar-text)", opacity: 0.5 }}>
          Precious Metals Monitor
        </p>
      </div>
    </aside>
  );
};
