import type { PortalTourStep } from "./PortalTour";

type PortalRole = "learner" | "coach" | "therapist" | "creator" | "admin" | "judge" | "support";

const navStep = (title: string, description: string, section: string): PortalTourStep => ({
  title,
  description,
  target: `portal-nav-${section}`,
  fallbackTarget: "portal-navigation",
});

export const getPortalTourSteps = (role: PortalRole): PortalTourStep[] => {
  switch (role) {
    case "learner":
      return [
        navStep("Your learning home", "Check your learning overview and jump back into your courses from here.", "dashboard"),
        navStep("Your bookings", "Review upcoming sessions, check booking details, and keep track of your appointments here.", "bookings"),
        navStep("Your courses", "Open your course library and continue learning at your own pace.", "videos"),
        navStep("Messages", "Continue conversations with your coaches and other providers here.", "messages"),
        navStep("Your account", "Update your profile and personal preferences from settings.", "settings"),
      ];
    case "coach":
      return [
        navStep("Your coaching overview", "See a summary of your coaching activity and shortcuts to your work.", "dashboard"),
        navStep("Your bookings", "Review session requests and manage your upcoming coaching appointments here.", "bookings"),
        navStep("Your clients", "Find client details and keep track of the people you work with.", "clients"),
        navStep("Your services", "Review the coaching services you offer and manage their details here.", "services"),
        navStep("Messages", "Keep up with conversations from your clients in this section.", "messages"),
      ];
    case "therapist":
      return [
        navStep("Your practice overview", "See a summary of your practice and get to your main tools from here.", "dashboard"),
        navStep("Your bookings", "Review appointment requests and keep track of upcoming sessions here.", "bookings"),
        navStep("Your clients", "Find patient details and manage your client relationships in this section.", "clients"),
        navStep("Your services", "Review your services and manage the details clients use when booking.", "services"),
        navStep("Messages", "Continue conversations with your clients here.", "messages"),
      ];
    case "creator":
      return [
        navStep("Your creator overview", "Get a snapshot of your content and creator activity from this page.", "dashboard"),
        navStep("Your courses", "Create, update, and organize the learning materials you share with students.", "courses"),
        navStep("Your students", "See who is learning from your courses and keep track of their activity.", "students"),
        navStep("Your analytics", "Review student activity and see how your content is performing.", "analytics"),
        navStep("Messages", "Read and respond to conversations related to your learning community.", "messages"),
        navStep("Your account", "Update your creator profile and account preferences in settings.", "settings"),
      ];
    case "admin":
      return [
        navStep("Admin overview", "Start here for a snapshot of platform activity and key admin tools.", "dashboard"),
        navStep("Manage users", "Find user accounts and review their platform access from this section.", "users"),
        navStep("Payments and transfers", "Review platform payment activity and provider transfers here.", "payments"),
        navStep("Manage content", "Review courses and other content published on the platform.", "content"),
        navStep("Reports", "Open platform reporting tools to review activity and trends.", "reports"),
      ];
    case "judge":
      return [
        navStep("Judge overview", "Start here to see your assigned work and recent case activity.", "judge-dashboard"),
        navStep("Your cases", "Open your case list to review the details and evidence for each matter.", "judge-cases"),
        navStep("Review guide", "Use the guide to understand the review process and expectations.", "judge-guidelines"),
        navStep("Your profile", "Manage your judge profile and account details here.", "judge-profile"),
      ];
    case "support":
      return [
        {
          title: "Your conversation queue",
          description: "Find incoming support requests and open a conversation to help a user.",
          target: "support-conversations",
        },
        {
          title: "Filter the queue",
          description: "Narrow the list by status or department so you can focus on the right requests.",
          target: "support-filters",
        },
        {
          title: "Review the conversation",
          description: "Read the conversation and reply to the user from the support workspace.",
          target: "support-conversation-detail",
        },
      ];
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
