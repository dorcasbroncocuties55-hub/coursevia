import { type ReactNode } from "react";
import TherapistSidebar from "./TherapistSidebar";
import "./ProviderPortalResponsive.css";

interface Props { children: ReactNode; }

export default function TherapistLayout({ children }: Props) {
  return (
    <div className="flex min-h-screen" style={{ background: "#F9F8F6" }}>
      <TherapistSidebar />
      <main className="provider-portal-main flex-1 overflow-y-auto" style={{ WebkitOverflowScrolling: "touch" }}>
        <div className="provider-portal-content p-6 lg:p-8 pb-24 lg:pb-8 min-h-screen">
          {children}
        </div>
      </main>
    </div>
  );
}
