import React, { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  ArrowLeft,
  ChartNoAxesColumn,
  ChevronsUpDown,
  Ellipsis,
  House,
  Landmark,
  Link2,
  ListFilter,
  LogOut,
  PieChart,
  ReceiptText,
  Repeat,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { transactionAPI } from "../../services/api";
import { cn } from "@/lib/utils";
import { onReviewCountChange } from "@/lib/reviewCount";
import { Hint } from '@/components/shared/Hint';
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

interface SidebarLayoutProps {
  children: React.ReactNode;
  title: string;
  /** Buttons at the right of the page title. */
  actions?: React.ReactNode;
  /** A page below another one (Review, Close month) shows an arrow to its parent. */
  back?: { to: string; label: string };
}

type NavItem = { to: string; label: string; short?: string; icon: LucideIcon; phone?: boolean };

// `phone` marks the four tabs of the phone tab bar; everything else is under More there.
const MAIN: NavItem[] = [
  { to: "/overview", label: "Dashboard", short: "Home", icon: House, phone: true },
  { to: "/transactions", label: "Transactions", icon: ReceiptText, phone: true },
  { to: "/budgets", label: "Budgets", icon: PieChart, phone: true },
  { to: "/net-worth", label: "Accounts", icon: Landmark, phone: true },
  { to: "/recurring", label: "Recurring", icon: Repeat },
  { to: "/insights", label: "Reports", icon: ChartNoAxesColumn },
];
const MANAGE: NavItem[] = [
  { to: "/rules", label: "Rules", icon: ListFilter },
  { to: "/connections", label: "Connections", icon: Link2 },
  { to: "/settings", label: "Settings", icon: Settings },
];
const TABS = MAIN.filter((item) => item.phone);
const MORE = [...MAIN, ...MANAGE].filter((item) => !item.phone);

// Each page draws its own shell, so the last answers are kept here: the marks do not blink on a page change.
let lastReviewCount = 0;
let lastNeedsLogin = false;

function useReviewCount() {
  const [count, setCount] = useState(lastReviewCount);
  const [edits, setEdits] = useState(0);
  const { pathname } = useLocation();

  useEffect(() => onReviewCountChange(() => setEdits(value => value + 1)), []);

  // Refetch on navigation and after every saved edit, so the badge matches the list beside it.
  useEffect(() => {
    let active = true;
    // Promise.resolve first: a missing or throwing API (tests, offline) must not break the page.
    Promise.resolve()
      .then(() => transactionAPI.getReviewCount())
      .then((r: { count?: number }) => active && setCount(r?.count ?? 0))
      .catch(() => active && setCount(0));
    return () => {
      active = false;
    };
  }, [pathname, edits]);

  useEffect(() => { lastReviewCount = count; }, [count]);

  return count;
}

function useBankNeedsLogin() {
  const [needsLogin, setNeedsLogin] = useState(lastNeedsLogin);
  const { pathname } = useLocation();

  // Check on mount and navigation; do not poll.
  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => transactionAPI.getSyncStatus?.())
      .then((r: { status?: string } | undefined) => active && setNeedsLogin(r?.status === "TOKEN_EXPIRED"))
      .catch(() => active && setNeedsLogin(false));
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => { lastNeedsLogin = needsLogin; }, [needsLogin]);

  return needsLogin;
}

const LoginDot: React.FC<{ className?: string }> = ({ className }) => (
  <span className={cn("size-2.5 shrink-0 rounded-full bg-negative ring-2 ring-card", className)}>
    <span className="sr-only">A bank needs you to log in again</span>
  </span>
);

const ReviewBadge: React.FC<{ count: number; className?: string }> = ({ count, className }) =>
  count > 0 ? (
    <span
      className={cn(
        "inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold leading-5 text-white",
        className
      )}
      aria-label={`${count} transactions need review`}
    >
      {count > 99 ? "99+" : count}
    </span>
  ) : null;

const Avatar: React.FC<{ name?: string }> = ({ name }) => (
  <span
    aria-hidden
    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-tint text-sm font-semibold text-primary"
  >
    {name?.trim().charAt(0).toUpperCase() || "?"}
  </span>
);

const UserMenu: React.FC = () => {
  const { user, logout } = useAuth();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex w-full items-center gap-2.5 rounded-md p-1.5 text-left hover:bg-muted max-lg:justify-center"
      >
        <Avatar name={user?.fullName} />
        <span className="sr-only">Account menu</span>{" "}
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink max-lg:hidden">{user?.fullName}</span>
        <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-muted-foreground max-lg:hidden" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-sm font-semibold text-ink">{user?.fullName}</div>
          <div className="truncate text-xs text-muted-foreground">{user?.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <NavLink to="/settings">
            <Settings /> Settings
          </NavLink>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={logout}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** A sidebar row: icon over a small label on a tablet, icon beside the label on a desktop. */
const SideLink: React.FC<{ item: NavItem; reviewCount: number; needsLogin: boolean }> = ({
  item,
  reviewCount,
  needsLogin,
}) => (
  <NavLink
    to={item.to}
    className={({ isActive }) =>
      cn(
        "relative flex flex-col items-center gap-1 rounded-md py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-ink lg:flex-row lg:gap-3 lg:px-3 lg:text-sm",
        isActive && "bg-primary-tint text-primary hover:bg-primary-tint hover:text-primary"
      )
    }
  >
    <item.icon className="size-5" strokeWidth={1.9} aria-hidden />
    {item.label}
    {item.to === "/transactions" && (
      <ReviewBadge count={reviewCount} className="max-lg:absolute max-lg:right-1 max-lg:top-0.5 lg:ml-auto" />
    )}
    {item.to === "/connections" && needsLogin && (
      <>
        {" "}
        <LoginDot className="max-lg:absolute max-lg:right-2.5 max-lg:top-1.5 lg:ml-auto" />
      </>
    )}
  </NavLink>
);

const SidebarLayout: React.FC<SidebarLayoutProps> = ({ children, title, actions, back }) => {
  const reviewCount = useReviewCount();
  const needsLogin = useBankNeedsLogin();
  const { user, logout } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const { pathname } = useLocation();
  const moreActive = MORE.some((item) => pathname.startsWith(item.to));

  useEffect(() => {
    document.title = `${title} · Mazzy Money`;
  }, [title]);

  return (
    <div className="min-h-dvh bg-canvas md:pl-[88px] lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[88px] flex-col overflow-y-auto border-r border-rule bg-card px-1.5 pb-3 md:flex lg:w-60 lg:px-3">
        <NavLink
          to="/overview"
          className="flex h-16 shrink-0 items-center gap-2.5 rounded-md text-lg font-semibold tracking-tight text-ink max-lg:justify-center lg:px-3"
          aria-label="Mazzy Money, go to the dashboard"
        >
          <img src="/favicon.svg" alt="" className="size-8" />
          <span className="max-lg:hidden">Mazzy Money</span>
        </NavLink>
        <nav aria-label="Sections" className="flex flex-1 flex-col gap-0.5">
          {MAIN.map((item) => (
            <SideLink key={item.to} item={item} reviewCount={reviewCount} needsLogin={needsLogin} />
          ))}
          <div className="mx-3 my-2 border-t border-rule" />
          {MANAGE.map((item) => (
            <SideLink key={item.to} item={item} reviewCount={reviewCount} needsLogin={needsLogin} />
          ))}
        </nav>
        <UserMenu />
      </aside>

      <header className="sticky top-0 z-20 border-b border-rule bg-canvas pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-2 px-4 md:h-16 md:px-8">
          {back && (
            <Hint label={back.label}>
              <Button asChild variant="ghost" size="icon" className="-ml-2.5 rounded-full">
                <Link to={back.to} aria-label={back.label}>
                  <ArrowLeft className="size-5" />
                </Link>
              </Button>
            </Hint>
          )}
          <h1 className="min-w-0 truncate text-title font-semibold text-ink">{title}</h1>
          {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-4 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-4 md:px-8 md:pb-16 md:pt-6">
        {children}
      </main>

      {/* Phone: four tabs for the daily loop, everything else under More. */}
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid h-16 grid-cols-5">
          {TABS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "relative flex flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground",
                  isActive && "font-semibold text-primary"
                )
              }
            >
              <item.icon className="size-6" strokeWidth={1.9} aria-hidden />
              {item.short ?? item.label}
              {item.to === "/transactions" && (
                <ReviewBadge count={reviewCount} className="absolute left-1/2 top-1 ml-1 ring-2 ring-card" />
              )}
            </NavLink>
          ))}
          <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
            <SheetTrigger
              className={cn(
                "relative flex flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground",
                moreActive && "font-semibold text-primary"
              )}
            >
              <Ellipsis className="size-6" strokeWidth={1.9} aria-hidden />
              More
              {needsLogin && (
                <>
                  {" "}
                  <LoginDot className="absolute left-1/2 top-2 ml-2" />
                </>
              )}
            </SheetTrigger>
            <SheetContent side="bottom" className="gap-0">
              <SheetHeader className="px-5 pb-3 pt-5 pr-14">
                <SheetTitle className="text-lg">More</SheetTitle>
                <SheetDescription className="truncate">{user?.email ?? "Your account and tools"}</SheetDescription>
              </SheetHeader>
              <div className="px-3 pb-3">
                {MORE.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMoreOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        "flex h-[52px] items-center gap-4 rounded-md px-3 text-base text-ink active:bg-muted",
                        isActive && "bg-primary-tint font-semibold text-primary"
                      )
                    }
                  >
                    <item.icon className="size-5" strokeWidth={1.9} aria-hidden />
                    {item.label}
                    {item.to === "/connections" && needsLogin && (
                      <>
                        {" "}
                        <LoginDot className="ml-auto" />
                      </>
                    )}
                  </NavLink>
                ))}
                <button
                  type="button"
                  onClick={logout}
                  className="mt-2 flex h-[52px] w-full items-center gap-4 rounded-md px-3 text-base text-ink active:bg-muted"
                >
                  <LogOut className="size-5" strokeWidth={1.9} aria-hidden />
                  Sign out
                </button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </div>
  );
};

export default SidebarLayout;
