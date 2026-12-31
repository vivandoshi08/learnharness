// The tutor writes one complete, replaceable reading for a concept. Discussion,
// corrections, and evidence stay on the original turns.
export type Reference = {
  definition: string;
  intuition: string;
  sections: { title: string; text: string; code?: string; diagram?: string }[];
  recall: string[];
};

function record(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).every((k) => keys.includes(k))
  );
}

function string(value: unknown, max: number): value is string {
  return (
    typeof value === "string" &&
    value.length <= max &&
    !!value.trim() &&
    !/[\p{Cs}]/u.test(value) &&
    !value.includes("\0") &&
    !/<!--\s*learner:/i.test(value)
  );
}

export function validReference(v: unknown): v is Reference {
  return (
    record(v, ["definition", "intuition", "sections", "recall"]) &&
    string(v.definition, 800) &&
    string(v.intuition, 1200) &&
    Array.isArray(v.sections) &&
    v.sections.length >= 1 &&
    v.sections.length <= 5 &&
    v.sections.every(
      (s) =>
        record(s, ["title", "text", "code", "diagram"]) &&
        string(s.title, 90) &&
        !/[\r\n]/.test(s.title) &&
        string(s.text, 1600) &&
        (s.code === undefined || string(s.code, 1600)) &&
        (s.diagram === undefined || string(s.diagram, 1200)),
    ) &&
    Array.isArray(v.recall) &&
    v.recall.length >= 1 &&
    v.recall.length <= 3 &&
    v.recall.every((q) => string(q, 400)) &&
    JSON.stringify(v).length <= 7000
  );
}
