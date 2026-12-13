import type { Session } from "@gardiens/auth";
import type { Database } from "@gardiens/db";

export type Context = {
  session: Session | null;
  db: Database;
};
