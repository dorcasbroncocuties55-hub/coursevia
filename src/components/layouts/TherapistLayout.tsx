import { type ReactNode } from "react";
import TherapistSidebar from "./TherapistSidebar";
import PortalTour from "@/components/onboarding/PortalTour";
import { getPortalTourSteps } from "@/components/onboarding/portalTourSteps";
import "./ProviderPortalResponsive.css";

interface Props { children: ReactNode; }

export default function TherapistLayout({ children }: Props) {
  return (
    <div className="flex min-h-screen" style={{ background: "#F9F8F6" }}>
      <TherapistSidebar />
      <main data-tour="portal-workspace" className="provider-portal-main flex-1 overflow-y-auto" style={{ WebkitOverflowScrolling: "touch" }}>
        <div className="provider-portal-content p-4 pt-20 lg:p-8 min-h-screen">
          {children}
        </div>
      </main>
      <PortalTour tourId="portal-therapist" steps={getPortalTourSteps("therapist")} />
    </div>
  );
}
