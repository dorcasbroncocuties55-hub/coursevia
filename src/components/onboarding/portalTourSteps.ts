import type { PortalTourStep } from "./PortalTour";

type PortalRole = "learner" | "coach" | "therapist" | "creator" | "admin" | "judge" | "support";

const navStep = (title: string, description: string, section: string): PortalTourStep => ({
  title,
  description,
  target: `portal-nav-${section}`,
  fallbackTarget: "portal-navigation",
});

const sectionStep = (title: string, description: string, target: string): PortalTourStep => ({
  title,
  description,
  target,
});

export const getPortalTourSteps = (role: PortalRole): PortalTourStep[] => {
  switch (role) {
    case "learner":
      return [
        sectionStep("Welcome to your dashboard", "This overview greets you and gives you a quick summary of what is coming up.", "learner-welcome"),
        sectionStep("Quick actions", "Use these shortcuts to book a session, explore courses, or open your messages.", "learner-quick-actions"),
        sectionStep("Your learning progress", "These totals show your courses in progress, learning time, and earned certificates.", "learner-stats"),
        sectionStep("Recent activity", "Look here for updates about your courses, sessions, and certificates.", "learner-recent-activity"),
        sectionStep("Upcoming sessions", "Your next appointments and their joining details appear in this section.", "learner-upcoming-sessions"),
        navStep("Dashboard", "Return here for your learning overview, quick actions, and upcoming sessions.", "dashboard"),
        navStep("Bookings", "Review your sessions, booking details, and appointment schedule here.", "bookings"),
        navStep("Court Room", "Open your case workspace to follow updates and review case information.", "court-room"),
        navStep("Video courses", "Browse your learning library and continue with your courses here.", "videos"),
        navStep("Payments", "Review payment methods and related account activity in this section.", "payment-methods"),
        navStep("Messages", "Continue conversations with your coaches and providers here.", "messages"),
        navStep("Subscription", "Review your current plan and subscription options here.", "subscription"),
        navStep("Settings", "Update your profile and personal account preferences here.", "settings"),
      ];
    case "coach":
      return [
        sectionStep("Your coaching overview", "This dashboard brings together today's sessions, clients, availability, and recent messages.", "coach-overview-welcome"),
        sectionStep("Today's sessions", "Check today's appointments, session formats, and links to start or chart the session.", "coach-overview-bookings"),
        sectionStep("Recent clients", "Quickly see recent clients and the dates of their past and upcoming sessions.", "coach-overview-clients"),
        sectionStep("Weekly availability", "Review your week and see how many sessions are scheduled each day.", "coach-overview-availability"),
        sectionStep("Recent messages", "See recent conversations and open the full message area from here.", "coach-overview-messages"),
        navStep("Dashboard", "Return to your daily coaching overview and shortcuts.", "dashboard"),
        navStep("Clients", "View the people you work with and their session details.", "clients"),
        navStep("Services", "Manage the coaching services and booking options you offer.", "services"),
        navStep("Bookings", "Review and manage current and upcoming session bookings.", "bookings"),
        navStep("Session notes", "Open your session records and notes for client appointments.", "sessions"),
        navStep("Messages", "Read and respond to client conversations.", "messages"),
        navStep("Wallet", "Check your available balance and account earnings.", "wallet"),
        navStep("Payouts", "Review payout activity and manage withdrawals.", "withdrawals"),
        navStep("Refunds", "Review refund requests and their status.", "refunds"),
        navStep("Settings", "Manage your coach account preferences.", "settings"),
      ];
    case "therapist":
      return [
        sectionStep("Your practice overview", "This dashboard brings together today's appointments, patients, availability, and recent messages.", "therapist-overview-welcome"),
        sectionStep("Today's appointments", "Check today's sessions, appointment details, and available session actions.", "therapist-overview-bookings"),
        sectionStep("Recent patients", "Quickly see recent patients and their previous or upcoming appointments.", "therapist-overview-clients"),
        sectionStep("Weekly availability", "Review your week and see how many appointments are scheduled each day.", "therapist-overview-availability"),
        sectionStep("Recent messages", "See recent conversations and open the full message area from here.", "therapist-overview-messages"),
        navStep("Dashboard", "Return to your practice overview and today's schedule.", "dashboard"),
        navStep("Patients", "View patient details and manage your client relationships.", "clients"),
        navStep("Services", "Manage the services and appointment options available to clients.", "services"),
        navStep("Bookings", "Review and manage current and upcoming appointments.", "bookings"),
        navStep("Session notes", "Open your session records and notes for patient appointments.", "sessions"),
        navStep("Messages", "Read and respond to client conversations.", "messages"),
        navStep("Wallet", "Check your available balance and account earnings.", "wallet"),
        navStep("Payouts", "Review payout activity and manage withdrawals.", "withdrawals"),
        navStep("Refunds", "Review refund requests and their status.", "refunds"),
        navStep("Settings", "Manage your therapist account preferences.", "settings"),
      ];
    case "creator":
      return [
        sectionStep("Your creator overview", "This page summarizes your course activity, enrollments, and top-performing courses.", "creator-overview-welcome"),
        sectionStep("Creator statistics", "Review your course count, student activity, revenue, and course ratings.", "creator-overview-stats"),
        sectionStep("Recent enrollments", "See the latest students who joined your courses.", "creator-overview-enrollments"),
        sectionStep("Top courses", "Compare course enrollment, revenue, and ratings in this list.", "creator-overview-courses"),
        navStep("Dashboard", "Return to your creator overview and performance summary.", "dashboard"),
        navStep("My courses", "Manage the courses you have created and published.", "courses"),
        navStep("Create course", "Start building a new course for your students.", "create-course"),
        navStep("Students", "See student activity related to your courses.", "students"),
        navStep("Analytics", "Explore detailed performance and enrollment insights.", "analytics"),
        navStep("Revenue", "Review income generated by your creator content.", "revenue"),
        navStep("Messages", "Read and respond to conversations from your learning community.", "messages"),
        navStep("Settings", "Update your creator profile and account preferences.", "settings"),
      ];
    case "admin":
      return [
        sectionStep("Admin overview", "This page summarizes platform activity and provides shortcuts to common tasks.", "admin-overview-welcome"),
        sectionStep("Platform totals", "Review account, payment, verification, course, and video totals here.", "admin-overview-stats"),
        sectionStep("Recent payments", "Check the latest platform payment activity in this list.", "admin-overview-payments"),
        sectionStep("Recent users", "See recently created user accounts and their roles.", "admin-overview-users"),
        sectionStep("Quick actions", "Use these shortcuts for common verification, payment, user, and wallet tasks.", "admin-overview-actions"),
        navStep("Dashboard", "Return to the platform overview and administration shortcuts.", "dashboard"),
        navStep("Users", "Search and manage platform user accounts.", "users"),
        navStep("Coaches", "Review and manage coach accounts.", "coaches"),
        navStep("Creators", "Review and manage creator accounts.", "creators"),
        navStep("Payments", "Review and manage learner and provider payments.", "payments"),
        navStep("Wallet", "Review platform wallet balances and related activity.", "wallet"),
        navStep("Bank accounts", "Review bank account details used for provider payouts.", "bank-accounts"),
        navStep("Transfers", "Review provider withdrawals and transfer requests.", "withdrawals"),
        navStep("Transactions", "Browse payment and transaction records.", "transactions"),
        navStep("Refunds", "Review and manage refund requests.", "refunds"),
        navStep("Judges", "Manage judge access and review assignments.", "judges"),
        navStep("Reports", "Open platform reporting and activity insights.", "reports"),
        navStep("Content", "Review courses and other platform content.", "content"),
        navStep("Categories", "Manage the categories used to organize platform content.", "categories"),
        navStep("Settings", "Manage administrative and platform preferences.", "settings"),
      ];
    case "judge":
      return [
        sectionStep("Your judge overview", "This page summarizes your workload and provides a shortcut to your case queue.", "judge-overview-welcome"),
        sectionStep("Case workload", "See how many cases are active, ready for review, or waiting on evidence.", "judge-overview-workload"),
        sectionStep("Your case queue", "Open an assigned case here to review its discussion and evidence.", "judge-overview-queue"),
        sectionStep("Review guide shortcut", "Use this reminder to revisit the guidance on impartial reviews and decisions.", "judge-overview-guide"),
        navStep("Overview", "Return here to see your workload and active case queue.", "judge-dashboard"),
        navStep("My cases", "Open your full case list and review individual assignments.", "judge-cases"),
        navStep("Review guide", "Read the process and expectations for reviewing cases.", "judge-guidelines"),
        navStep("Profile", "Manage your judge profile and account details.", "judge-profile"),
      ];
    case "support":
      return [
        {
          title: "Support dashboard",
          description: "Use this workspace to handle user conversations, review account context, and track support activity.",
          target: "portal-navigation",
        },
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
        {
          title: "Reply to the user",
          description: "Write a response here, use a suggested reply if appropriate, and send it to the user.",
          target: "support-reply",
          fallbackTarget: "support-conversation-detail",
        },
        {
          title: "Conversation tools",
          description: "Switch between the conversation, user details, payments, refunds, and support statistics.",
          target: "support-tools",
          fallbackTarget: "support-conversation-detail",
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

export const newBookingActivitySteps: PortalTourStep[] = [
  {
    title: "Your new session",
    description: "Your booked session appears here with the provider, date, time, and session details.",
    target: "learner-new-booking-card",
    fallbackTarget: "learner-bookings-list",
  },
  {
    title: "Manage your session",
    description: "Use the session actions to reschedule or cancel. The join option becomes available shortly before an online session.",
    target: "learner-new-booking-actions",
    fallbackTarget: "learner-bookings-list",
  },
  {
    title: "Find bookings by date",
    description: "Booked dates are marked on this calendar. Select a date to filter the session list.",
    target: "learner-bookings-calendar",
  },
  {
    title: "Switch booking status",
    description: "Use Upcoming, Past, and Cancelled to find sessions by their current status.",
    target: "learner-bookings-tabs",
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
