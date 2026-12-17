// The notice a candidate reads before applying. Its version is stored with the consent; the application
// service refuses a version it doesn't know, so change both together.
export const CONSENT_VERSION = "2026-12-ai-processing-v1";

export const NOTICE = {
  title: "How Hirevine uses AI on your application",
  points: [
    "What we collect: your resume and the answers on this form. Your name, contact details, address and other personal details are removed before any AI reads your resume.",
    "Which steps use AI: resume analysis now, and any take-home, assessment or AI interview you're invited to later. Each score quotes the part of your work it came from.",
    "Why: to give the hiring team an evidence-backed summary. People make every decision; the AI never rejects anyone.",
    "Your current and expected CTC, notice period and city go to the hiring team only. They are never used to score you.",
    "You can withdraw this application, and your consent with it, at any time from My applications.",
  ],
};
