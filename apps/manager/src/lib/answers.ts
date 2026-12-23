/** A person named in an answer. `note` is what the answer says about them on their line of a list. */
export type Mention = { id: string; name: string; note: string };
export type AnswerPart = { text: string } | { people: Mention[] };

const LINK = /\[([^\]]+)\]\(\/listings\/[^/)]+\/candidates\/([0-9a-f-]{36})\)/g;
const LINE = /^\s*(?:[-*]|\d+[.)])\s+(?:\*\*)?\[([^\]]+)\]\(\/listings\/[^/)]+\/candidates\/([0-9a-f-]{36})\)(?:\*\*)?\s*[:,–—-]*\s*(.*)$/;

/** Splits an answer into its text and its lists of people, so each list is shown as candidate rows. People
 *  named only in a sentence come as a last list, without a note. */
export function answerParts(answer: string): AnswerPart[] {
  const parts: AnswerPart[] = [];
  const listed = new Set<string>();
  let text: string[] = [];
  const flush = () => {
    if (text.join("").trim()) parts.push({ text: text.join("\n") });
    text = [];
  };
  for (const line of answer.split("\n")) {
    const m = LINE.exec(line);
    if (!m) {
      const last = parts.at(-1);
      // A blank line between two rows doesn't end the list.
      if (!line.trim() && !text.length && last && "people" in last) continue;
      text.push(line);
      continue;
    }
    flush();
    const person = { name: m[1]!, id: m[2]!, note: m[3]!.trim() };
    listed.add(person.id);
    const last = parts.at(-1);
    if (last && "people" in last) last.people.push(person);
    else parts.push({ people: [person] });
  }
  flush();
  const rest: Mention[] = [];
  for (const m of answer.matchAll(LINK)) {
    if (listed.has(m[2]!)) continue;
    listed.add(m[2]!);
    rest.push({ name: m[1]!, id: m[2]!, note: "" });
  }
  if (rest.length) parts.push({ people: rest });
  return parts;
}

/** Whether a note says more than the row beside it already does (the step, its status and the score). */
export function addsToRow(note: string): boolean {
  const left = note
    .toLowerCase()
    .replace(/resume analysis|take-home( assignment)?|online assessment|ai interview|outcome/g, "")
    .replace(/invited|not started|in progress|being scored|scored?|waiting|your decision|for|on you|you|threshold|advanced|stopped|withdr[ae]wn?|missed the deadline|needs|to|it by hand/g, "")
    .replace(/[^a-z]/g, "");
  return left.length > 8;
}
