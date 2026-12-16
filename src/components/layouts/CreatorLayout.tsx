import { type ReactNode } from "react";
import CreatorSidebar from "./CreatorSidebar";
import "./ProviderPortalResponsive.css";

interface Props { children: ReactNode; }

export default function CreatorLayout({ children }: Props) {
  return (
    <div className="flex min-h-screen" style={{ background: "#F8FAFC" }}>
      <CreatorSidebar />
      <main className="provider-portal-main flex-1 overflow-y-auto" style={{ WebkitOverflowScrolling: "touch" }}>
        <div className="provider-portal-content p-4 pt-20 lg:p-8 min-h-screen">
          {children}
        </div>
      </main>
    </div>
  );
}
