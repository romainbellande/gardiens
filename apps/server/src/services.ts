import { createAuth } from "@gardiens/auth";
import { createDb } from "@gardiens/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);
