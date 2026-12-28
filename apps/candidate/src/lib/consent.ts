// The notice a candidate reads before applying. Its version is stored with the consent; the application
// service refuses a version it doesn't know, so change both together.
export const CONSENT_VERSION = "2026-12-ai-processing-v1";

export const NOTICE = {
  title: "How Hirevine uses AI on your application",
  points: [
    "Information collected: your resume and your answers on this form. Your name, contact details, address and other personal details are removed before any AI processes your resume.",
    "Use of AI: your resume is analysed now, followed by any take-home assignment, assessment or AI interview you are invited to. Each score cites the part of your work it is based on.",
    "Why: to give the hiring team an evidence-backed summary. People make every decision; the AI never rejects anyone.",
    "Your current and expected CTC, notice period and city are shared only with the hiring team and are never used in scoring.",
    "You can withdraw this application, together with your consent, at any time from My applications.",
  ],
};
