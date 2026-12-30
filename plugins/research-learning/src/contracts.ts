export type Dimension = "explain" | "derive" | "implement" | "transfer"
  | "retain" | "design" | "judge"
export type Level = 0 | 1 | 2 | 3 | 4 | 5
export type Help = 0 | 1 | 2 | 3 | 4
export type Verdict = "pass" | "partial" | "fail" | "ungraded" | "disputed"
export type Evidence = {
  version: 1
  id: string
  profileId: string
  courseId: string
  skillId: string
  dimension: Dimension
  graphRefs: string[]
  source: { sessionId?: string, anchor: string, artifactId?: string }
  attemptId: string
  itemId: string
  familyId: string
  occurredAt: string
  mode: "learn" | "practice" | "build" | "discover" | "assess"
  representation: "verbal" | "math" | "code" | "visual" | "empirical"
  helpAllowed: Help
  helpUsed: Help | "unknown"
  revealed: boolean
  uncued: boolean
  delayed: boolean
  confidence?: number
  verdict: Verdict
  evaluator: "test" | "reference" | "human" | "model"
  rubricVersion: string
  policyVersion: string
  observations: string[]
  supersedes?: string
  level: Level; edge?:boolean; teachBack?:boolean; provisional?:boolean; instructionAt?:string
}
export type Item = {
 id:string; family:string; dimension:Dimension; representation:Evidence["representation"]
 question:string; answer:string; hint:string; explanation:string
 tolerance?:number; aliases?:string[]; edge?:boolean
}
export type Unit = {
 final:Item[]; teachBack:{question:string,rubric:string}[]
 id:string; title:string; objective:string; prerequisites:string[]; required:Dimension[]
 diagnostic:Item[]; practice:Item[]; exam:Item[]; explanation:string; project:string
 discovery:string; reference:string; rubric:string; transfer:Item
}
