import type { PortalTourStep } from "./PortalTour";

type PortalRole = "learner" | "coach" | "therapist" | "creator" | "admin" | "judge" | "support";

const commonSteps = (workTitle: string, workDescription: string): PortalTourStep[] => [
  {
    title: "Welcome to your Coursevia portal",
    description: "Here’s a quick look at where to find the tools you’ll use most. You can skip this tour or replay it later.",
    target: "portal-workspace",
  },
  {
    title: "Move around your portal",
    description: "Use the navigation to switch between your key sections. On mobile, open the menu to see all available pages.",
    target: "portal-navigation",
  },
  {
    title: workTitle,
    description: workDescription,
    target: "portal-workspace",
  },
];

export const getPortalTourSteps = (role: PortalRole): PortalTourStep[] => {
  switch (role) {
    case "learner":
      return commonSteps("Learn and manage bookings", "Your dashboard brings together your learning, upcoming sessions, messages, and account activity.");
    case "coach":
      return commonSteps("Manage your sessions", "Use your bookings, calendar, clients, and messages to keep your coaching work organized.");
    case "therapist":
      return commonSteps("Manage your client sessions", "Your bookings, calendar, patient list, and messages help you stay on top of your practice.");
    case "creator":
      return commonSteps("Build your learning content", "Create and manage courses, check student activity, and follow your content performance.");
    case "admin":
      return commonSteps("Keep the platform running", "Use the admin sections to manage people, payments, content, reports, and judge access.");
    case "judge":
      return commonSteps("Review cases fairly", "Your assigned case queue, evidence, and review guide are available in the judge portal.");
    case "support":
      return commonSteps("Support Coursevia users", "Find conversations, review the user context, and reply from the support workspace.");
  }
};

export const bookingTourSteps: PortalTourStep[] = [
  {
    title: "Choose a session time",
    description: "Select an available date and time that works for you. Check the session details before continuing.",
    target: "booking-schedule",
  },
  {
    title: "Add a note if helpful",
    description: "Share any questions or context the coach should know before your session.",
    target: "booking-notes",
  },
  {
    title: "Review payment and confirm",
    description: "Choose a saved card or add a new one, then confirm the amount to place your booking.",
    target: "booking-payment",
  },
];

export const coachBookingTourSteps: PortalTourStep[] = [
  {
    title: "Choose a session time",
    description: "Select the date and time that works for you.",
    target: "coach-booking-schedule",
  },
  {
    title: "Add a note if helpful",
    description: "Share any questions or context the coach should know before your session.",
    target: "coach-booking-notes",
  },
  {
    title: "Review and confirm",
    description: "Check the session duration and price, then confirm your booking.",
    target: "coach-booking-confirm",
  },
];

export const courtTourSteps = (role: "learner" | "provider" | "judge"): PortalTourStep[] => [
  {
    title: "Welcome to the Court Room",
    description: role === "judge"
      ? "This is your private case workspace. You can review the record and communicate your decision here."
      : "This is the shared workspace for your case. Updates and evidence added here become part of the case record.",
    target: "court-case-summary",
  },
  {
    title: "Follow the case progress",
    description: "The case status and timeline show where the review stands and what stage comes next.",
    target: "court-case-progress",
  },
  {
    title: "Use the case tabs",
    description: "Open the discussion, evidence, and case details here. Judges also have a decision tab when the case is ready.",
    target: "court-tabs",
  },
  {
    title: role === "judge" ? "Review before deciding" : "Keep the record clear",
    description: role === "judge"
      ? "Read both sides and the submitted evidence before recording a clear, impartial decision."
      : "Keep your messages respectful and add relevant evidence so everyone involved can follow the case.",
    target: role === "judge" ? "court-tabs" : "court-tabs",
  },
];
